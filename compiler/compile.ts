// Map compiler: pinned source files in .cache/data -> public/world (or --out <dir>).
// Deterministic: the same inputs give byte-identical outputs; manifest.json lists their sha256.
import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import earcut from 'earcut'
import { fromArrayBuffer } from 'geotiff'
import { PNG } from 'pngjs'
import sources from '../data/sources.json'
import { lonLatToUtm, slice, utmToGame } from '../src/world/coords.ts'
import { Heightfield } from '../src/world/heightfield.ts'
import { parseOsm } from './osm.ts'
import { bakeSkylight } from './skylight.ts'

const root = join(import.meta.dir, '..')
const dataDir = join(root, '.cache/data')
const outArg = process.argv.indexOf('--out')
const outDir = outArg > 0 ? process.argv[outArg + 1] : join(root, 'public/world')
const { minE, maxE, minN, maxN } = slice.bounds
const mm = (v: number) => Math.round(v * 1000) / 1000
const file = (id: string) => join(dataDir, sources.datasets.find((d) => d.id === id)!.file)

// ---------- Terrain: copy DGM1 pixels whose centres fall inside the slice (no resampling).
async function terrain() {
  const cols = maxE - minE
  const rows = maxN - minN
  const heights = new Float32Array(cols * rows).fill(Number.NaN)
  for (const id of ['dgm1-554-5518', 'dgm1-555-5518']) {
    const image = await (await fromArrayBuffer(readFileSync(file(id)).buffer as ArrayBuffer)).getImage()
    const [tileE, tileN] = image.getOrigin() // north-west corner, pixel-is-area, 1 m pixels
    const raster = (await image.readRasters())[0] as Float32Array
    for (let r = 0; r < rows; r++) {
      const tr = tileN - (maxN - r) // pixel row whose centre is at N = maxN - r - 0.5
      for (let c = 0; c < cols; c++) {
        const tc = minE + c - tileE
        if (tc < 0 || tc >= image.getWidth() || tr < 0 || tr >= image.getHeight()) continue
        heights[r * cols + c] = raster[tr * image.getWidth() + tc] - slice.baseHeight
      }
    }
  }
  if (heights.some((h) => Number.isNaN(h) || h < -1000)) throw new Error('terrain has gaps or nodata')
  const [x0, , z0] = utmToGame(minE + 0.5, maxN - 0.5)
  return new Heightfield({ cols, rows, x0, z0 }, heights)
}

// Stitch at native resolution before filtering so the tile boundary has no seam.
async function orthophoto() {
  const width = (maxE - minE) * 5, height = (maxN - minN) * 5
  const data = Buffer.alloc(width * height * 3)
  let covered = 0
  for (const id of ['dop20-554-5518', 'dop20-555-5518']) {
    const image = await (await fromArrayBuffer(await Bun.file(file(id)).arrayBuffer())).getImage()
    const [e, n] = image.getOrigin(), [dx, dy] = image.getResolution()
    const keys = image.getGeoKeys()
    if (keys?.ProjectedCSTypeGeoKey !== 25832 || keys.GTRasterTypeGeoKey !== 1 || dx !== 0.2 || dy !== -0.2)
      throw new Error(`${id}: expected north-up EPSG:25832 DOP20 pixels`)
    const left = Math.max(0, (minE - e) * 5), top = (n - maxN) * 5
    const right = Math.min(image.getWidth(), (maxE - e) * 5)
    if ((e - minE) * 5 + left !== covered || top < 0 || top + height > image.getHeight() || right <= left)
      throw new Error(`${id}: unexpected DOP20 coverage`)
    const rgb = await image.readRGB({ window: [left, top, right, top + height], interleave: true })
    const rowBytes = (right - left) * 3
    for (let r = 0; r < height; r++)
      data.set(rgb.subarray(r * rowBytes, (r + 1) * rowBytes), (r * width + covered) * 3)
    covered += right - left
  }
  if (covered !== width) throw new Error('incomplete DOP20 mosaic')
  // Bun.Image accepts encoded input. Use uncompressed RGB PNG in memory only.
  const png = PNG.sync.write({ width, height, data } as PNG, { inputColorType: 2, colorType: 2, deflateLevel: 0, filterType: 0 })
  Bun.Image.backend = 'bun'
  return new Bun.Image(png).resize(width / 2, height / 2).webp({ quality: 76 }).bytes()
}

// ---------- Buildings: LoD2 surfaces triangulated in their own plane.
type Ring = number[][] // [x, y, z] game coords
function triangulate(ring: Ring, out: number[], ids: number[], id: number) {
  const pts = ring.slice(0, -1) // GML rings repeat the first point
  if (pts.length < 3) return
  const n = [0, 0, 0] // Newell normal
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length]
    n[0] += (a[1] - b[1]) * (a[2] + b[2])
    n[1] += (a[2] - b[2]) * (a[0] + b[0])
    n[2] += (a[0] - b[0]) * (a[1] + b[1])
  }
  const drop = Math.abs(n[0]) > Math.abs(n[1]) ? (Math.abs(n[0]) > Math.abs(n[2]) ? 0 : 2) : Math.abs(n[1]) > Math.abs(n[2]) ? 1 : 2
  const [u, v] = [0, 1, 2].filter((k) => k !== drop)
  const tris = earcut(pts.flatMap((p) => [p[u], p[v]]))
  for (let t = 0; t < tris.length; t += 3) {
    let [a, b, c] = [pts[tris[t]], pts[tris[t + 1]], pts[tris[t + 2]]]
    const e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], e2 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]]
    const cross = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]]
    if (cross[0] * n[0] + cross[1] * n[1] + cross[2] * n[2] < 0) [b, c] = [c, b] // keep the ring's facing
    out.push(...a, ...b, ...c)
    ids.push(id)
  }
}

function buildings() {
  const gml = readFileSync(file('lod2-554-5518'), 'utf8')
  const roofs: number[] = [], walls: number[] = [], roofIds: number[] = [], wallIds: number[] = []
  const list: { id: string; ground: number; roof: number; footprint: number[][] }[] = []
  for (const chunk of gml.split('<bldg:Building gml:id="').slice(1)) {
    const id = chunk.slice(0, chunk.indexOf('"'))
    const surfaces = [...chunk.matchAll(/<bldg:(Ground|Roof|Wall)Surface[\s\S]*?<gml:posList>([^<]+)<\/gml:posList>/g)].map((m) => {
      const v = m[2].trim().split(/\s+/).map(Number)
      const ring: Ring = []
      for (let i = 0; i < v.length; i += 3) ring.push(utmToGame(v[i], v[i + 1], v[i + 2]))
      return { kind: m[1], ring }
    })
    const ground = surfaces.find((s) => s.kind === 'Ground')
    if (!ground) continue
    const fp = ground.ring.slice(0, -1)
    const [cx, , cz] = [fp.reduce((s, p) => s + p[0], 0) / fp.length, 0, fp.reduce((s, p) => s + p[2], 0) / fp.length]
    const [e, n] = [cx + slice.origin.e, slice.origin.n - cz]
    if (e < minE || e > maxE || n < minN || n > maxN) continue
    for (const s of surfaces)
      if (s.kind === 'Roof') triangulate(s.ring, roofs, roofIds, list.length)
      else if (s.kind === 'Wall') triangulate(s.ring, walls, wallIds, list.length)
    const ys = surfaces.flatMap((s) => s.ring.map((p) => p[1]))
    list.push({ id, ground: mm(Math.min(...ground.ring.map((p) => p[1]))), roof: mm(Math.max(...ys)), footprint: fp.map((p) => [mm(p[0]), mm(p[2])]) })
  }
  return { roofs: new Float32Array(roofs), walls: new Float32Array(walls), ids: new Uint16Array([...roofIds, ...wallIds]), list }
}

// ---------- Roads from OSM, densified to <= 2 m and draped on the terrain.
// Only 1% of ways carry a width tag, so widths come from this table (assumption, see docs/DATA.md).
export const roadWidths: Record<string, number> = {
  primary: 7, secondary: 6.5, tertiary: 6, unclassified: 5, residential: 5, living_street: 4.5,
  pedestrian: 4, service: 3.5, track: 3, footway: 1.5, path: 1.5, cycleway: 2, steps: 1.5
}

function osm(field: Heightfield) {
  const { nodes, ways } = parseOsm(readFileSync(file('osm-greussenheim'), 'utf8'))
  const toGame = (id: number) => {
    const nd = nodes.get(id)!
    const [e, n] = lonLatToUtm(nd.lon, nd.lat)
    return { e, n, p: utmToGame(e, n) }
  }
  const inside = (e: number, n: number) => e >= minE && e <= maxE && n >= minN && n <= maxN
  const roads: { id: number; highway: string; name?: string; width: number; points: number[][] }[] = []
  for (const w of ways) {
    const highway = w.tags.highway
    if (!highway || !(highway in roadWidths) || w.tags.area === 'yes') continue
    const width = Number.parseFloat(w.tags.width) || roadWidths[highway]
    let run: number[][] = []
    const flush = () => {
      if (run.length > 1) roads.push({ id: w.id, highway, name: w.tags.name, width, points: run })
      run = []
    }
    let prev: number[] | undefined
    for (const id of w.nodes) {
      const { e, n, p } = toGame(id)
      if (!inside(e, n)) {
        flush()
        prev = undefined
        continue
      }
      if (prev) {
        const steps = Math.ceil(Math.hypot(p[0] - prev[0], p[2] - prev[2]) / 2)
        for (let s = 1; s < steps; s++) {
          const x = prev[0] + ((p[0] - prev[0]) * s) / steps, z = prev[2] + ((p[2] - prev[2]) * s) / steps
          run.push([mm(x), mm(field.sample(x, z)), mm(z)])
        }
      }
      run.push([mm(p[0]), mm(field.sample(p[0], p[2])), mm(p[2])])
      prev = p
    }
    flush()
  }
  const landmarks: { name: string; kind: string; x: number; z: number }[] = []
  for (const nd of nodes.values()) {
    if (!nd.tags.name) continue
    const [e, n] = lonLatToUtm(nd.lon, nd.lat)
    if (!inside(e, n)) continue
    const p = utmToGame(e, n)
    landmarks.push({ name: nd.tags.name, kind: nd.tags.amenity ?? nd.tags.place ?? nd.tags.shop ?? nd.tags.tourism ?? 'named', x: mm(p[0]), z: mm(p[2]) })
  }
  landmarks.sort((a, b) => a.name.localeCompare(b.name))
  return { roads, landmarks }
}

const sha = (b: Uint8Array | string) => createHash('sha256').update(b).digest('hex')
const field = await terrain()
const b = buildings()
const o = osm(field)
// Keep just the sky above 2.8 degrees elevation, excluding the photographed landscape.
Bun.Image.backend = 'bun'
const panorama = PNG.sync.read(await new Bun.Image(file('kloofendal-sky')).resize(4096, 2048).png({ compressionLevel: 0 }).buffer())
panorama.height = 992
const clouds = PNG.sync.write(panorama, { deflateLevel: 0, filterType: 0 })
const outputs: Record<string, Uint8Array | string> = {
  'clouds.webp': await new Bun.Image(clouds).webp({ quality: 89 }).bytes(),
  'terrain.bin': new Uint8Array(field.heights.buffer),
  'skylight.bin': bakeSkylight(field, b.roofs),
  'terrain.webp': await orthophoto(),
  'buildings.bin': new Uint8Array(new Float32Array([...b.roofs, ...b.walls]).buffer),
  'buildings.ids.bin': new Uint8Array(b.ids.buffer), // building index per triangle, roofs then walls
  'buildings.json': JSON.stringify(b.list),
  'roads.json': JSON.stringify(o.roads),
  'landmarks.json': JSON.stringify(o.landmarks, null, 1)
}
for (const material of ['asphalt', 'pavers', 'clay', 'stucco']) {
  for (const id of [material, `${material}-normal`]) {
    const size = (id === material ? 1024 : 768) - (material === 'stucco' ? 256 : 0)
    outputs[`${id}.webp`] = await new Bun.Image(file(id)).resize(size, size).webp({ quality: 78 }).bytes()
  }
}
mkdirSync(outDir, { recursive: true })
for (const [name, bytes] of Object.entries(outputs)) writeFileSync(join(outDir, name), bytes)
const files = Object.fromEntries(Object.entries(outputs).map(([k, v]) => [k, { sha256: sha(v), bytes: typeof v === 'string' ? Buffer.byteLength(v) : v.byteLength }]))
const manifest = {
  slice,
  terrain: field.info,
  buildings: { count: b.list.length, roofFloats: b.roofs.length, wallFloats: b.walls.length },
  roads: { count: o.roads.length, nodes: o.roads.reduce((s, r) => s + r.points.length, 0) },
  sources: sources.datasets.map((d) => ({ id: d.id, sha256: d.sha256 ?? d.canonicalSha256, license: d.license, attribution: d.attribution })),
  files,
  worldHash: sha(Object.values(files).map((f) => f.sha256).join(''))
}
writeFileSync(join(outDir, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n')
console.log(`world ${manifest.worldHash.slice(0, 12)}: ${field.info.cols}x${field.info.rows} terrain, ${b.list.length} buildings, ${o.roads.length} road runs, ${o.landmarks.length} landmarks -> ${outDir}`)
