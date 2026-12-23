import { expect, test } from 'bun:test'
import { photoReviewWalls, surveyGeometry, wallRuns, type Building, type Road } from './geo.ts'
import { sightlines } from './geo-visibility.ts'
import { gameToUtm, lonLatToUtm, utmToLonLat } from '../../src/world/coords.ts'
import { project } from './capture-view.ts'

function shell(id: string, x: number, z: number, width: number, depth: number): Building {
  return { id, ground: 0, roof: 5, footprint: [[x, z], [x + width, z], [x + width, z + depth], [x, z + depth]] }
}

const home = shell('home', 0, 0, 10, 4)
const street: Road = { id: 1, name: 'Kirchplatz', highway: 'living_street', width: 5, points: [[4, 0, -10], [6, 0, -10]] }
const view = surveyGeometry([home], [street]).facades[0]
const front = { ...view, profile: [{ uM: 0, terrainY: 0, topY: 5 }, { uM: 10, terrainY: 0, topY: 5 }] }

test('wall merging handles the ring seam, preserves corners and conserves every edge', () => {
  const ring = [[5, 0.01], [10, 0], [10, 3], [10, 4], [0, 4], [0, 0]]
  const walls = wallRuns(ring)
  expect(walls).toHaveLength(4)
  expect(walls.find(w => w.edges.includes(0))?.edges).toEqual([5, 0])
  expect(walls.flatMap(w => w.edges).sort()).toEqual([0, 1, 2, 3, 4, 5])
  expect(wallRuns([[5, 0.02], ...ring.slice(1)])).toHaveLength(5)
  expect(() => wallRuns([[0, 0], [1, 0], [2, 0]])).toThrow('degenerate')
})

test('camera targets the exterior from a centreline interpolation in both windings', () => {
  expect(view).toMatchObject({ id: 'home-0', roadId: 1, status: 'clear', widthM: 10, incidenceDeg: 0, distanceM: 10 })
  expect(view.camera).toMatchObject({ x: 5, y: 2.5, z: -10, heading: 180, pitch: 0 })
  const reversed = surveyGeometry([{ ...home, footprint: home.footprint.toReversed() }], [street])
  expect(reversed.facades[0].camera).toEqual(view.camera)
  for (const x of [0, 10]) for (const y of [0, 5]) {
    const { u, v } = project(view.camera, x, y, 0)!
    expect(Math.max(Math.abs(u - 0.5), Math.abs(v - 0.5))).toBeLessThan(0.5)
  }
})

test('Street View URLs preserve a WGS84 pose and account for true vs grid north', () => {
  const url = new URL(view.streetViewUrl)
  expect(url.origin + url.pathname).toBe('https://www.google.com/maps/@')
  expect(url.searchParams.get('map_action')).toBe('pano')
  const [lat, lon] = url.searchParams.get('viewpoint')!.split(',').map(Number)
  const [e, n] = lonLatToUtm(lon, lat), [east, north] = gameToUtm(5, 0, -10)
  expect(Math.hypot(e - east, n - north)).toBeLessThan(0.001)
  expect(Number(url.searchParams.get('heading'))).toBeCloseTo(180.58, 2)
  expect(Number(url.searchParams.get('fov'))).toBe(view.camera.fov)
  expect(Number(url.searchParams.get('pitch'))).toBe(view.camera.pitch)
})

test('intervening shells block a view, while a camera inside a shell is rejected', () => {
  const garage = shell('garage', -1, -6, 12, 1)
  const s = surveyGeometry([home, garage], [street])
  expect(s.facades.find(f => f.buildingId === home.id)?.status).toBe('blocked')
  expect(() => surveyGeometry([home], [{ ...street, points: [[5, 0, 1]] }])).toThrow('outside buildings')
})

test('remote track fallback stays out of the game and is explicitly uncertain', () => {
  const far = { ...street, points: [[5, 0, -200]] }
  const track = { ...street, id: 2, name: undefined, highway: 'track' }
  const rural = surveyGeometry([{ ...home, inWorld: false }], [far, track])
  expect(rural.facades[0].roadId).toBe(track.id)
  expect(rural.facades[0].issues).toContain('uncertain-access')
  expect(rural.facades[0].issues).toContain('unnamed-road')
  const core = surveyGeometry([{ ...home, inWorld: true }], [far, track])
  expect(core.facades[0].roadId).toBe(far.id)
  expect(core.facades[0].issues).toContain('distant')
})

test('Brunnengasse lane reviews preserve primaries, occlusion warnings and the road constraint', async () => {
  const town: Building[] = await Bun.file('data/survey/buildings.json').json()
  const roads: Road[] = await Bun.file('data/survey/roads.json').json()
  const block = town.filter(b => b.footprint.some(([x, z]) => Math.hypot(x - 160, z - 40) < 45))
  const before = surveyGeometry(block.map(b => ({ ...b, id: 'plain-' + b.id })), roads)
  const after = surveyGeometry(block, roads)
  const extra = after.facades.filter(f => photoReviewWalls.has(f.id))
  expect(extra).toHaveLength(2)
  expect(extra.find(f => f.id.endsWith('433941-1'))?.status).toBe('blocked')
  expect(extra.find(f => f.id.endsWith('433932-8'))?.issues).toContain('grazing')
  for (const f of extra) {
    expect(f.issues).toContain('side-lane-review')
    expect(f.street).toBe('Brunnengasse')
    expect(f.incidenceDeg).toBeLessThanOrEqual(85)
    const b = after.buildings.find(b => b.id === f.buildingId)!
    const old = before.buildings.find(r => r.id === 'plain-' + b.id)!
    expect(b.facadeIds.slice(0, -1)).toEqual(old.facadeIds.map(id => id.slice(6)))
    expect(b.primaryFacadeId).toBe(old.primaryFacadeId?.slice(6) ?? null)
  }
})

test('projected shadows are clipped and unioned, including narrow blockers between sample rays', () => {
  // At half distance [3, 4] projects onto [1, 3]. The second obstruction
  // extends it to 4, while a 2 cm post casts a disjoint 4 cm shadow.
  const shed = shell('shed', 3, -5, 1, 1)
  const overlap = shell('overlap', 3.5, -5, 0.9, 1)
  const post = shell('post', 5.25, -5, 0.02, 0.01)
  const behind = shell('behind', 0, -15, 10, 2)
  const fn = sightlines([home, shed, overlap, post, behind])
  expect(fn(front).blockedM).toEqual([[1, 4], [5.499, 5.54]])
  expect(fn(front).openFraction).toBe(0.696)
  expect(sightlines([home, behind])(front).blockedM).toEqual([])
  expect(sightlines([shell('long', 0, -11, 4.8, 15)])(front).nearWallM).toBe(0.2)
})

test('surface checks distinguish missing data, partial-height blockage and isolated noise', () => {
  const count = (sample: (x: number, z: number) => number | null) => sightlines([home], sample)(front).surface
  expect(count(() => 0)).toEqual({ sampled: 30, blocked: 0, unknown: 0 })
  expect(count(() => null)).toEqual({ sampled: 30, blocked: 0, unknown: 30 })
  expect(count((_, z) => Math.abs(z + 5) < 0.05 ? 100 : 0)?.blocked).toBe(0)
  expect(count((_, z) => Math.abs(z + 5) < 1 ? 2.7 : 0)?.blocked).toBe(10)
  expect(count((_, z) => Math.abs(z + 5) < 1 ? 9 : 0)?.blocked).toBe(30)
  expect(sightlines([home], () => 0)({ ...front, profile: [] }).surface?.unknown).toBe(30)
})

// Validate committed cameras against the road geometry and an independent
// local ellipsoid tangent approximation to their true-north bearings.
if (process.env.SURVEY_INTEGRATION === '1') {
  test('every camera lies on its own OSM way and links to the wall midpoint', async () => {
    const roads: Road[] = await Bun.file('data/survey/roads.json').json()
    const fronts: Front[] = await Bun.file('data/survey/facades.json').json()
    const index = new Map<number, Road[]>()
    for (const r of roads) index.set(r.id, [...(index.get(r.id) ?? []), r])
    let maxRoad = 0, maxBearing = 0
    for (const f of fronts) {
      const { x, z, lat, lon } = f.camera
      let nearest = Infinity
      for (const r of index.get(f.roadId) ?? []) {
        for (let i = 1; i < r.points.length; i++) {
          const [a, , b] = r.points[i - 1]
          const dx = r.points[i][0] - a, dz = r.points[i][2] - b
          const t = Math.max(0, Math.min(1, ((x - a) * dx + (z - b) * dz) / (dx * dx + dz * dz || 1)))
          nearest = Math.min(nearest, Math.hypot(x - a - t * dx, z - b - t * dz))
        }
      }
      maxRoad = Math.max(maxRoad, nearest)
      const [e, n] = gameToUtm((f.start[0] + f.end[0]) / 2, 0, (f.start[1] + f.end[1]) / 2)
      const [lon2, lat2] = utmToLonLat(e, n)
      const phi = lat * Math.PI / 180, e2 = 0.00669437999
      const ratio = (1 - e2) / (1 - e2 * Math.sin(phi) ** 2)
      const expected = Math.atan2((lon2 - lon) * Math.cos(phi), (lat2 - lat) * ratio) * 180 / Math.PI
      const actual = Number(new URL(f.streetViewUrl).searchParams.get('heading'))
      maxBearing = Math.max(maxBearing, Math.abs((actual - expected + 540) % 360 - 180))
    }
    expect(fronts.length).toBeGreaterThan(0)
    expect(maxRoad).toBeLessThan(0.001)
    expect(maxBearing).toBeLessThan(0.03)
  })
}
type Front = typeof front
