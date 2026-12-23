// Geography checks: the compiled world against the raw pinned sources, parsed again independently here.
// Usage: bun evals/geography.ts [--world dir]   prints metrics JSON
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fromArrayBuffer } from 'geotiff'
import { PNG } from 'pngjs'
import { parseOsm } from '../compiler/osm.ts'
import sources from '../data/sources.json'
import { gameToUtm, lonLatToUtm, utmToGame, utmToLonLat } from '../src/world/coords.ts'
import { meshHeight, terrainMesh } from '../src/world/terrainMesh.ts'
import { arg, loadWorld, type Metrics, pointInPolygon, r3, root } from './lib.ts'

const raw = (id: string) => join(root, '.cache/data', sources.datasets.find((d) => d.id === id)!.file)

export async function runGeography(worldDir?: string): Promise<Metrics> {
  const world = loadWorld(worldDir)
  const m: Metrics = {}

  // Coordinates: proj4 against independent pyproj control points, and game <-> UTM round trips.
  const cps = JSON.parse(readFileSync(join(root, 'data/control-points.json'), 'utf8')).points as { lon: number; lat: number; e: number; n: number }[]
  let coordErr = 0
  for (const p of cps) {
    const [e, n] = lonLatToUtm(p.lon, p.lat)
    const [lon, lat] = utmToLonLat(p.e, p.n)
    const [e2, n2] = lonLatToUtm(lon, lat)
    coordErr = Math.max(coordErr, Math.hypot(e - p.e, n - p.n), Math.hypot(e2 - p.e, n2 - p.n))
    const back = gameToUtm(...utmToGame(p.e, p.n, 300))
    coordErr = Math.max(coordErr, Math.hypot(back[0] - p.e, back[1] - p.n, back[2] - 300))
  }
  m['geo.coord_error_max_m'] = { value: r3(coordErr), unit: 'm', better: 'lower', tolerance: 0.01, target: { max: 0.1 } }

  // Buildings: every rendered vertex must coincide with a vertex of the source LoD2 surfaces.
  const gml = readFileSync(raw('lod2-554-5518'), 'utf8')
  const grid = new Map<string, number[][]>()
  const key = (x: number, z: number) => `${Math.floor(x / 4)},${Math.floor(z / 4)}`
  const groundCentroid = new Map<string, [number, number]>()
  for (const chunk of gml.split('<bldg:Building gml:id="').slice(1)) {
    const id = chunk.slice(0, chunk.indexOf('"'))
    for (const s of chunk.matchAll(/<bldg:(Ground|Roof|Wall)Surface[\s\S]*?<gml:posList>([^<]+)</g)) {
      const v = s[2].trim().split(/\s+/).map(Number)
      const pts: number[][] = []
      for (let i = 0; i < v.length; i += 3) pts.push(utmToGame(v[i], v[i + 1], v[i + 2]))
      for (const p of pts) {
        const k = key(p[0], p[2])
        if (!grid.has(k)) grid.set(k, [])
        grid.get(k)!.push(p)
      }
      if (s[1] === 'Ground') {
        const ring = pts.slice(0, -1)
        groundCentroid.set(id, [ring.reduce((a, p) => a + p[0], 0) / ring.length, ring.reduce((a, p) => a + p[2], 0) / ring.length])
      }
    }
  }
  let vertexErr = 0
  const t = world.triangles
  for (let i = 0; i < t.length; i += 3) {
    let best = Infinity
    const gx = Math.floor(t[i] / 4), gz = Math.floor(t[i + 2] / 4)
    for (let dx = -1; dx <= 1; dx++)
      for (let dz = -1; dz <= 1; dz++)
        for (const p of grid.get(`${gx + dx},${gz + dz}`) ?? []) best = Math.min(best, Math.hypot(p[0] - t[i], p[1] - t[i + 1], p[2] - t[i + 2]))
    vertexErr = Math.max(vertexErr, best)
  }
  m['geo.building_vertex_error_max_m'] = { value: r3(Math.min(vertexErr, 99)), unit: 'm', better: 'lower', tolerance: 0.05, target: { max: 0.05 }, note: 'Float32 game coords; 99 = no source vertex within 4 m' }
  let alignErr = 0
  for (const b of world.buildings) {
    const c = groundCentroid.get(b.id)
    const fx = b.footprint.reduce((a, p) => a + p[0], 0) / b.footprint.length, fz = b.footprint.reduce((a, p) => a + p[1], 0) / b.footprint.length
    alignErr = Math.max(alignErr, c ? Math.hypot(c[0] - fx, c[1] - fz) : 99)
  }
  m['geo.building_alignment_max_m'] = { value: r3(alignErr), unit: 'm', better: 'lower', tolerance: 0.05, target: { max: 0.5 } }
  m['geo.building_count'] = { value: world.buildings.length, unit: 'buildings', better: 'none', tolerance: 0 }

  // Building base vs DGM1 terrain: a real-data property of the sources, not of our code.
  const gaps = world.buildings.map((b) => {
    const terrain = b.footprint.map(([x, z]) => world.field.sample(x, z)).sort((a, c) => a - c)
    return b.ground - terrain[Math.floor(terrain.length / 2)]
  })
  m['geo.building_floating_count'] = { value: gaps.filter((g) => g > 1).length, unit: 'buildings', better: 'lower', tolerance: 0, note: 'LoD2 ground > 1 m above DGM1 at footprint median' }
  m['geo.building_buried_count'] = { value: gaps.filter((g) => g < -1).length, unit: 'buildings', better: 'lower', tolerance: 0, note: 'LoD2 ground > 1 m below DGM1 (slopes: uphill side is buried)' }
  m['geo.building_base_gap_median_abs_m'] = { value: r3(gaps.map(Math.abs).sort((a, c) => a - c)[Math.floor(gaps.length / 2)]), unit: 'm', better: 'lower', tolerance: 0.05 }

  // Terrain: the 2 m render mesh against every 1 m DGM1 pixel centre.
  const mesh = terrainMesh(world.field)
  const { cols, rows, x0, z0 } = world.field.info
  let sq = 0, max = 0
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++) {
      const d = meshHeight(mesh, world.field, x0 + c, z0 + r) - world.field.at(c, r)
      sq += d * d
      max = Math.max(max, Math.abs(d))
    }
  m['geo.terrain_mesh_rms_m'] = { value: r3(Math.sqrt(sq / (rows * cols))), unit: 'm', better: 'lower', tolerance: 0.01, target: { max: 0.25 } }
  m['geo.terrain_mesh_max_m'] = { value: r3(max), unit: 'm', better: 'lower', tolerance: 0.1, note: 'max at walls, kerbs and embankments' }

  // Compare the rendered UVs with independent UTM lookups in the raw green band.
  // Resampling and WebP change individual values, so measure average absolute error.
  Bun.Image.backend = 'bun'
  const photo = PNG.sync.read(await new Bun.Image(join(world.dir, 'terrain.webp')).png({ compressionLevel: 0 }).buffer())
  let error = 0, samples = 0
  for (const tile of sources.datasets.filter((d) => d.id.startsWith('dop20-'))) {
    const image = await (await fromArrayBuffer(await Bun.file(raw(tile.id)).arrayBuffer())).getImage()
    const [west, south, east, north] = image.getBoundingBox()
    const [green] = await image.readRasters({ samples: [1] })
    for (let i = 0; i < mesh.nc * mesh.nr; i++) {
      const [e, n] = gameToUtm(mesh.positions[3 * i], 0, mesh.positions[3 * i + 2])
      if (e < west || e >= east || n <= south || n > north) continue
      const source = Math.floor((north - n) * 5) * image.getWidth() + Math.floor((e - west) * 5)
      const x = Math.floor(mesh.uvs[2 * i] * photo.width), y = Math.floor((1 - mesh.uvs[2 * i + 1]) * photo.height)
      error += Math.abs(green[source] - photo.data[(y * photo.width + x) * 4 + 1])
      samples++
    }
  }
  if (samples !== mesh.nc * mesh.nr || !Number.isFinite(error)) throw new Error('incomplete DOP20 registration')
  m['geo.dop20_green_mae'] = { value: r3(error / samples), unit: 'levels', better: 'lower', tolerance: 0.5, target: { max: 12 } }

  // Roads: compiled centrelines against raw OSM node positions; heights against terrain.
  const osm = parseOsm(readFileSync(raw('osm-greussenheim'), 'utf8'))
  const byId = new Map<number, number[][][]>()
  for (const r of world.roads) byId.set(r.id, [...(byId.get(r.id) ?? []), r.points])
  let centreDev = 0, heightErr = 0
  for (const w of osm.ways) {
    const runs = byId.get(w.id)
    if (!runs) continue
    for (const id of w.nodes) {
      const nd = osm.nodes.get(id)!
      const [e, n] = lonLatToUtm(nd.lon, nd.lat)
      const { minE, maxE, minN, maxN } = sources.slice.bounds
      if (e < minE || e > maxE || n < minN || n > maxN) continue
      const [x, , z] = utmToGame(e, n)
      centreDev = Math.max(centreDev, Math.min(...runs.flat().map((p) => Math.hypot(p[0] - x, p[2] - z))))
    }
  }
  for (const r of world.roads) for (const p of r.points) heightErr = Math.max(heightErr, Math.abs(p[1] - world.field.sample(p[0], p[2])))
  m['geo.road_centreline_dev_max_m'] = { value: r3(centreDev), unit: 'm', better: 'lower', tolerance: 0.05, target: { max: 0.5 } }
  m['geo.road_height_error_max_m'] = { value: r3(heightErr), unit: 'm', better: 'lower', tolerance: 0.05, target: { max: 0.25 } }

  // Drivable centreline length running through building footprints (OSM vs LoD2 disagreement or passages).
  const drivable = new Set(['primary', 'secondary', 'tertiary', 'unclassified', 'residential', 'living_street', 'service'])
  let inside = 0
  for (const r of world.roads) {
    if (!drivable.has(r.highway)) continue
    for (let i = 1; i < r.points.length; i++) {
      const [ax, , az] = r.points[i - 1], [bx, , bz] = r.points[i]
      const mx = (ax + bx) / 2, mz = (az + bz) / 2
      if (world.buildings.some((b) => pointInPolygon(mx, mz, b.footprint))) inside += Math.hypot(bx - ax, bz - az)
    }
  }
  m['geo.road_inside_buildings_m'] = { value: r3(inside), unit: 'm', better: 'lower', tolerance: 1, note: 'source disagreement to review, not necessarily a bug' }
  return m
}

if (import.meta.main) console.log(JSON.stringify(await runGeography(arg('--world')), null, 2))
