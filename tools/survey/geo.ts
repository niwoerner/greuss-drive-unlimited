// North-up plan coordinates, in metres relative to the compiled world's origin.
import { gameToUtm, lonLatToUtm, utmToLonLat } from '../../src/world/coords.ts'
import { captureViewport } from './capture-view.ts'
import { wallProfile, type Station } from './profile.ts'

export type Building = {
  id: string
  ground: number
  roof: number
  footprint: number[][]
  addressStreet?: string | null
  inWorld?: boolean
}
export type Road = { id: number; highway: string; name?: string; width: number; points: number[][] }
export type SurveyBuilding = Building & {
  street: string
  facadeIds: string[]
  primaryFacadeId: string | null
}
type Point = [number, number]
export type Facade = {
  id: string
  buildingId: string
  start: Point
  end: Point
  edges: number[]
  widthM: number
  street: string
  roadId: number
  camera: {
    x: number
    y: number
    z: number
    lat: number
    lon: number
    heading: number
    pitch: number
    fov: number
  }
  streetViewUrl: string
  distanceM: number
  visibleFraction: number
  incidenceDeg: number
  status: 'clear' | 'partial' | 'blocked'
  issues: string[]
}

// Side-lane photographs confirm these recessed walls behind the street line.
// The image position is off the compiled road network. Retain the best road
// comparison even if it is blocked, and never let it displace a primary view.
export const photoReviewWalls: ReadonlySet<string> = new Set([
  'DEBY_LOD2_433941-1', // Brunnengasse 15, Mapillary 746170359385241
  'DEBY_LOD2_433932-8', // Brunnengasse 19, Mapillary 945463679620808
])

const rad = Math.PI / 180
const round = (n: number, precision = 3) => Number(n.toFixed(precision))
const bearing = (angle: number) => round((angle + 360) % 360, 2) % 360
const drivable = new Set(['primary', 'secondary', 'tertiary', 'residential', 'living_street', 'unclassified', 'service'])
type Position = { x: number; y: number; z: number; road: Road; prev?: number[] }
type Wall = Pick<Facade, 'start' | 'end' | 'edges' | 'widthM'> & {
  x: number; z: number; nx: number; nz: number
}

// LoD2 often splits one straight wall at a ridge or a neighbouring corner.
// Join only consecutive, forward edges within 15 mm of the new chord, even
// across the ring seam. Preserve the edge indices for traceability.
export function wallRuns(footprint: number[][]): Wall[] {
  const count = footprint.length
  const area2 = footprint.reduce((sum, [x, z], i) => {
    const [ex, ez] = footprint[(i + 1) % count]
    return sum + x * ez - z * ex
  }, 0)
  if (!area2) throw new Error('Empty or degenerate footprint')
  const runs = footprint.map((_, i) => [i])
  for (let i = 0; runs.length > 3 && i < runs.length;) {
    const next = (i + 1) % runs.length
    const edges = runs[i].concat(runs[next])
    const [x, z] = footprint[edges[0]]
    const [ex, ez] = footprint[(edges.at(-1)! + 1) % count]
    const dx = ex - x, dz = ez - z
    const len = Math.hypot(dx, dz)
    let along = -1
    const straight = edges.every(index => {
      const [px, pz] = footprint[index]
      const dot = (px - x) * dx + (pz - z) * dz
      if (dot <= along || dot >= len * len) return false
      along = dot
      return Math.abs((px - x) * dz - (pz - z) * dx) <= 0.015 * len
    })
    if (!straight) {
      i++
      continue
    }
    runs[i] = edges
    runs.splice(next, 1)
    if (!next) i--
  }
  return runs.map(edges => {
    const start = footprint[edges[0]] as Point
    const end = footprint[(edges.at(-1)! + 1) % count] as Point
    const dx = end[0] - start[0], dz = end[1] - start[1]
    const widthM = Math.hypot(dx, dz)
    const normal = Math.sign(area2) / widthM
    return { start, end, edges, widthM, x: start[0] + dx / 2, z: start[1] + dz / 2,
      nx: dz * normal, nz: -dx * normal }
  })
}

function bounds({ footprint, id }: Building) {
  const xs = footprint.map(p => p[0]), zs = footprint.map(p => p[1])
  return { id, footprint, left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...zs), bottom: Math.max(...zs) }
}
type Block = ReturnType<typeof bounds>

// OSM road centre lines occasionally run through buildings.
function inside(x: number, z: number, block: Block) {
  const { footprint, left, right, top, bottom } = block
  if (x < left || x > right || z < top || z > bottom) return false
  let odd = false
  for (let i = 0, j = footprint.length - 1; i < footprint.length; j = i++) {
    const [ax, az] = footprint[i], [bx, bz] = footprint[j]
    if ((az > z) !== (bz > z) && x < (bx - ax) * (z - az) / (bz - az) + ax) odd = !odd
  }
  return odd
}

function observationPoints(roads: Road[], blocks: Block[]) {
  const points: Position[] = []
  for (const road of roads) {
    if (!drivable.has(road.highway) && road.highway !== 'track') continue
    for (const [i, [x, y, z]] of road.points.entries()) {
      if (!blocks.some(b => inside(x, z, b))) points.push({ x, y: y + 2.5, z, road, prev: road.points[i - 1] })
    }
  }
  if (!points.length) throw new Error('No viewpoints on roads outside buildings')
  return points
}

// Intersection of each plan ray with the original footprint edges. Include
// self-occlusion on concave buildings, excluding only the target wall run.
function clearRay(camera: Position, x: number, z: number, nearby: Block[], id: string, wall: Wall) {
  const rx = x - camera.x, rz = z - camera.z
  const x0 = Math.min(x, camera.x), x1 = Math.max(x, camera.x)
  const z0 = Math.min(z, camera.z), z1 = Math.max(z, camera.z)
  for (const b of nearby) {
    if (b.left > x1 || b.right < x0 || b.top > z1 || b.bottom < z0) continue
    const fp = b.footprint
    for (let i = 0; i < fp.length; i++) {
      if (b.id === id && wall.edges.includes(i)) continue
      const a = fp[i], end = fp[(i + 1) % fp.length]
      const sx = end[0] - a[0], sz = end[1] - a[1]
      const det = rx * sz - rz * sx
      if (Math.abs(det) < 1e-10) continue
      const ax = a[0] - camera.x, az = a[1] - camera.z
      const t = (ax * sz - az * sx) / det
      if (t <= 0 || t >= 1 - 1e-6) continue
      const u = (ax * rz - az * rx) / det
      if (u >= 0 && u <= 1) return false
    }
  }
  return true
}

function visibility(camera: Position, wall: Wall, nearby: Block[], id: string) {
  let clear = 0
  for (let i = 0; i < 9; i++) {
    const t = (i + 0.5) / 9
    const x = wall.start[0] + (wall.end[0] - wall.start[0]) * t
    const z = wall.start[1] + (wall.end[1] - wall.start[1]) * t
    if (clearRay(camera, x, z, nearby, id, wall)) clear++
  }
  return clear / 9
}

// Fit both terrain and roofline to the capture viewport. In oblique views
// each station has a different depth. Fallback to the shell envelope only
// when detailed walls or terrain are unavailable.
const aspect = captureViewport.width / captureViewport.height
const maxFov = 100
function frame(b: Building, wall: Wall, camera: Position, distance: number, cosine: number, profile: Station[]) {
  const dx = wall.end[0] - wall.start[0], dz = wall.end[1] - wall.start[1]
  const along = ((wall.x - camera.x) * dx + (wall.z - camera.z) * dz) / (wall.widthM * distance)
  let low = Infinity, high = -Infinity
  for (const { uM, terrainY, topY } of profile) {
    const forward = distance + (uM - wall.widthM / 2) * along
    if (forward <= 0.3) return { pitch: 0, fov: maxFov, needed: 180 }
    low = Math.min(low, Math.atan2(terrainY - camera.y, forward))
    high = Math.max(high, Math.atan2((topY ?? b.roof) - camera.y, forward))
  }
  const pitch = (low + high) / 2
  const sin = Math.sin(pitch), cos = Math.cos(pitch)
  let extent = Math.tan((high - low) / 2) * aspect
  for (const { uM, terrainY, topY } of profile) {
    const alongWall = uM - wall.widthM / 2
    const vertical = (pitch > 0 ? terrainY : topY ?? b.roof) - camera.y
    const depth = (distance + alongWall * along) * cos + vertical * sin
    extent = depth < 0.3 ? Infinity : Math.max(extent, Math.abs(alongWall) * cosine / depth)
  }
  const needed = 2 * Math.atan(extent) / rad
  const fov = Math.max(35, Math.min(maxFov, Math.ceil(2 * Math.atan(1.12 * extent) / rad)))
  return { pitch: round(pitch / rad, 2), fov, needed }
}

type View = {
  wall: Wall; camera: Position; distance: number; cosine: number
  visible: number; score: number; framing: ReturnType<typeof frame>
}

function bestView(b: Building, wall: Wall, points: Position[], nearby: Block[], limit: number,
  profile: Station[], sample?: (x: number, z: number) => number | null, angleLimit = 65) {
  let best: View | undefined
  function evaluate(camera: Position) {
    const dx = camera.x - wall.x, dz = camera.z - wall.z
    const distance = Math.hypot(dx, dz)
    if (distance < 1.5 || distance > limit) return
    const cosine = (dx * wall.nx + dz * wall.nz) / distance
    if (cosine < Math.cos(angleLimit * rad)) return
    const framing = frame(b, wall, camera, distance, cosine, profile)
    const visible = visibility(camera, wall, nearby, b.id)
    // Prefer a broad, unobstructed view near the normal. Address agreement
    // breaks close ties but never substitutes for an actual line of sight.
    const size = Math.min(1, wall.widthM / distance)
    const clipping = Math.max(0, framing.needed - maxFov)
    const score = visible * 6 + cosine * 2 + size + Math.min(1, wall.widthM / 6)
      - 0.04 * distance + (b.addressStreet && camera.road.name === b.addressStreet ? 0.6 : 0)
      - Math.min(2, 0.05 * clipping)
    if (!best || score > best.score) best = { wall, camera, distance, cosine, visible, score, framing }
  }
  for (const camera of points) {
    evaluate(camera)
    // Add a precisely perpendicular view between the sampled centreline
    // points wherever the outward normal intersects the road segment.
    const prev = camera.prev
    if (!prev) continue
    const dx = prev[0] - camera.x, dz = prev[2] - camera.z
    const det = dx * wall.nz - dz * wall.nx
    if (Math.abs(det) < 1e-8) continue
    const t = ((wall.x - camera.x) * wall.nz - (wall.z - camera.z) * wall.nx) / det
    if (t <= 0 || t >= 1) continue
    const x = round(camera.x + t * dx), z = round(camera.z + t * dz)
    if (nearby.some(block => inside(x, z, block))) continue
    const y = 2.5 + (sample?.(x, z) ?? (camera.y - 2.5 + t * (prev[1] + 2.5 - camera.y)))
    evaluate({ x, y, z, road: camera.road })
  }
  return best
}

function facade(b: Building, view: View): Facade {
  const { wall, camera: { x, y, z, road }, visible, distance, cosine } = view
  const [e, n] = gameToUtm(x, y, z)
  const [lon, lat] = utmToLonLat(e, n)
  const heading = bearing(Math.atan2(wall.x - x, z - wall.z) / rad)
  // Compass north and UTM grid north differ by about 0.58° here.
  const [ne, nn] = lonLatToUtm(lon, lat + 0.001)
  const compass = bearing(heading - Math.atan2(ne - e, nn - n) / rad)
  const { pitch, fov, needed } = view.framing
  const incidenceDeg = round(Math.acos(Math.min(1, cosine)) / rad, 2)
  const issues: string[] = []
  if (distance > 45) issues.push('distant')
  if (!road.name) issues.push('unnamed-road')
  if (road.highway === 'track') issues.push('uncertain-access')
  if (incidenceDeg > 55) issues.push('grazing')
  if (visible < 0.5) issues.push('mostly-hidden')
  if (needed > maxFov) issues.push('frame-limit')
  if (road.name && b.addressStreet && b.addressStreet !== road.name) issues.push('different-street')
  const camera = { x, y: round(y), z, lat: round(lat, 8), lon: round(lon, 8), heading, pitch, fov }
  const url = new URL('https://www.google.com/maps/@')
  url.search = new URLSearchParams({ api: '1', map_action: 'pano', viewpoint: camera.lat + ',' + camera.lon,
    heading: String(compass), pitch: String(pitch), fov: String(fov) }).toString()
  return {
    id: b.id + '-' + wall.edges[0], buildingId: b.id, start: wall.start, end: wall.end, edges: wall.edges,
    widthM: round(wall.widthM), street: road.name ?? 'Unnamed road', roadId: road.id, camera, streetViewUrl: url.href,
    distanceM: round(distance), visibleFraction: round(visible),
    incidenceDeg, issues,
    status: !visible ? 'blocked' : visible < 1 ? 'partial' : 'clear'
  }
}

export function surveyGeometry(
  buildings: Building[], roads: Road[],
  walls?: Map<string, [number, number, number][][]>,
  sample?: (x: number, z: number) => number | null
) {
  const blocks = buildings.map(bounds)
  const includingTracks = observationPoints(roads, blocks)
  const all = includingTracks.filter(p => p.road.highway !== 'track')
  const named = all.filter(p => p.road.name)
  const facades: Facade[] = []
  const surveyed: SurveyBuilding[] = buildings.map((b, index) => {
    const box = blocks[index]
    const x = (box.left + box.right) / 2, z = (box.top + box.bottom) / 2
    const radius = Math.hypot(box.right - box.left, box.bottom - box.top) / 2
    let nearest = Infinity
    for (const p of named) nearest = Math.min(nearest, Math.hypot(p.x - x, p.z - z))
    // Remote sites may only be reachable via an unnamed road. Suppress this
    // fallback in the centre where service spurs often lead into courtyards.
    let cameras = nearest <= 45 ? named : all
    if (cameras === all) {
      for (const p of all) nearest = Math.min(nearest, Math.hypot(p.x - x, p.z - z))
    }
    if (nearest > 150 && b.inWorld === false) {
      cameras = includingTracks
      for (const p of cameras) nearest = Math.min(nearest, Math.hypot(p.x - x, p.z - z))
    }
    if (!Number.isFinite(nearest)) throw new Error('No drivable road for ' + b.id)
    const limit = nearest + 20
    const candidates = cameras.filter(p => Math.hypot(p.x - x, p.z - z) <= limit + radius)
    const range = limit + radius
    const nearby = blocks.filter(b => b.left <= x + range && b.right >= x - range &&
      b.top <= z + range && b.bottom >= z - range)
    const runs = wallRuns(b.footprint).filter(w => w.widthM >= 1)
    function choose(w: Wall, angle = 65, points = candidates) {
      const rings = walls?.get(b.id)
      const profile = rings && sample
        ? wallProfile({ ...w, widthM: round(w.widthM) }, rings, sample)
        : [0, w.widthM].map(uM => ({ uM, terrainY: b.ground, topY: b.roof }))
      return bestView(b, w, points, nearby, limit, profile, sample, angle)
    }
    const views = runs.map(w => choose(w))
      .filter((v): v is View => !!v)
      .sort((a, b) => b.score - a.score)
    const selected = views.filter(v => v.visible > 0)
    if (!selected.length && views.length) selected.push(views[0])
    const rows = selected.map(v => facade(b, v))
    for (const w of runs) {
      const wallId = b.id + '-' + w.edges[0]
      if (!photoReviewWalls.has(wallId) || rows.some(f => f.id === wallId)) continue
      // Look through the lane mouth, even where no nine-ray target on
      // the wall survives. (155, 43) lies in the gap between #13 and #19.
      // Keep original road samples so interpolation cannot bypass this check.
      const mouth = candidates
        .filter(p => p.road.name === 'Brunnengasse' && clearRay(p, 155, 43, nearby, b.id, w))
        .map(p => ({ ...p, prev: undefined }))
      const review = choose(w, 85, mouth)
      if (!review) throw new Error('No road comparison for ' + wallId)
      const row = facade(b, review)
      row.issues.push('side-lane-review')
      rows.push(row)
    }
    facades.push(...rows)
    return { ...b, street: rows[0]?.street ?? '', facadeIds: rows.map(r => r.id), primaryFacadeId: rows[0]?.id ?? null }
  })
  return { buildings: surveyed, facades }
}
