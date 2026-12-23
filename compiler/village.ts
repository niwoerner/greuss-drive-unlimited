// Optional world set. Run from the repository root after compile and survey:fetch.
import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fromArrayBuffer } from 'geotiff'
import { PNG } from 'pngjs'
import { obstacles } from '../src/sim/obstacles.ts'
import { slice, utmToGame, lonLatToUtm } from '../src/world/coords.ts'
import { Heightfield } from '../src/world/heightfield.ts'
import { dop, gml, osmPath, verifySources } from '../tools/survey/sources.ts'
import { terrainSampler, type Shell, type SurveyRoad } from '../tools/survey/municipality.ts'
import pins from '../data/survey/sources.json'
import { parseOsm } from './osm.ts'
import { roadWidths, triangulate, type Ring } from './geometry.ts'
import { groveSites } from '../src/groves.ts'
import { stitchGroves } from './stitchGroves.ts'
import { bakeSkylight } from './skylight.ts'

// Only the central box is contiguous. Auxiliary boxes include approaches to
// remote buildings on disjoint sheets. Keep every orthophoto <= 4096 px.
const regions: [string, string, number, number, number, number][] = [
  ['village', 'Greußenheim', -1472, -680, 576, 856],
  ['village-south', 'Südliche Flur', -1500, 650, -700, 1180],
  ['village-west', 'Westliche Flur', -2600, 320, -2040, 760],
  ['village-northwest', 'Nordwestliche Flur', -1800, -1180, -1060, -420],
  ['village-north', 'Nördliche Höfe', -1920, -3240, -1100, -2682],
  ['village-northeast', 'Nordöstliche Flur', 240, -1680, 940, -480],
  ['village-east', 'Östliche Flur', 380, -680, 1860, 318],
  ['village-southeast', 'Südöstliche Flur', 420, 180, 960, 760],
  ['village-estate', 'Östliches Gewerbegebiet', 1770, -680, 2940, 130],
  ['village-industrial', 'Nordöstliches Gewerbegebiet', 1980, -1620, 2940, -490]
]
const hash = (bytes: Uint8Array | string) => createHash('sha256').update(bytes).digest('hex')
const mm = (v: number) => Math.round(v * 1000) / 1000
const json = (path: string) => JSON.parse(readFileSync(path, 'utf8'))
const out = process.argv.includes('--out') ? process.argv[process.argv.indexOf('--out') + 1] : 'public'
const source = json('public/world/manifest.json')
const shells: Shell[] = json('data/survey/buildings.json').map(({ id, ground, roof, footprint }: Shell) => ({
  id,
  ground,
  roof,
  footprint
}))
// Preserve benchmark indices where possible for local architectural detail.
const order = new Map<string, number>((json('public/world/buildings.json') as Shell[]).map((b, i) => [b.id, i]))
shells.sort((a, b) => (order.get(a.id) ?? order.size) - (order.get(b.id) ?? order.size))
const all = new Set(shells.map((b) => b.id))
const covered = new Set<string>()

verifySources()
const sample = await terrainSampler()
const rings = new Map<string, { kind: string; ring: Ring }[]>()
for (const path of gml) {
  for (const chunk of readFileSync(path, 'utf8').split('<bldg:Building gml:id="').slice(1)) {
    const id = chunk.split('"', 1)[0]
    if (!all.has(id)) continue
    const faces = []
    for (const [, kind, text] of chunk.matchAll(/<bldg:(Wall|Roof)Surface[\s\S]*?<gml:posList>([^<]+)<\/gml:posList>/g)) {
      const coords = text.trim().split(/\s+/).map(Number)
      const ring: Ring = []
      for (let i = 0; i < coords.length; i += 3) ring.push(utmToGame(coords[i], coords[i + 1], coords[i + 2]))
      faces.push({ kind, ring })
    }
    if (!faces.length || rings.has(id)) throw Error('Bad shell ' + id)
    rings.set(id, faces)
  }
}
const { nodes, ways } = parseOsm(readFileSync(osmPath, 'utf8'))
const restricted = new Set(
  ways
    .filter(({ tags }) =>
      [tags.access, tags.motor_vehicle, tags.vehicle, tags.motorcar].some((v) =>
        ['private', 'no', 'agricultural', 'forestry', 'customers', 'delivery'].includes(v)
      )
    )
    .map((w) => w.id)
)
const points = new Map<number, number[]>()
for (const node of nodes.values()) points.set(node.id, utmToGame(...lonLatToUtm(node.lon, node.lat)))

async function aerial(x0: number, z0: number, cols: number, rows: number) {
  // DOP20 is 5 pixels per metre. Filter each whole metre to 2 × 2 pixels
  // with the central source row and column shared by the adjacent boxes.
  const width = cols * 2,
    height = rows * 2,
    data = Buffer.alloc(width * height * 3)
  let pixels = 0
  for (const file of dop) {
    // Reject non-intersecting kilometre sheets before reading ~60 MB each.
    const tile = /32(\d{3})_(\d{4})\.tif$/.exec(file)
    if (!tile) throw Error(file)
    const [left, , top] = utmToGame(Number(tile[1]) * 1000, (Number(tile[2]) + 1) * 1000)
    if (left >= x0 + cols || top >= z0 + rows || left + 1000 <= x0 || top + 1000 <= z0) continue
    const image = await (await fromArrayBuffer(await Bun.file(file).arrayBuffer())).getImage()
    const [e, n] = image.getOrigin(),
      [dx, dy] = image.getResolution()
    const keys = image.getGeoKeys()
    if (
      e !== Number(tile[1]) * 1000 ||
      n !== (Number(tile[2]) + 1) * 1000 ||
      keys?.ProjectedCSTypeGeoKey !== 25832 ||
      keys.GTRasterTypeGeoKey !== 1 ||
      dx !== 0.2 ||
      dy !== -0.2
    )
      throw Error(file)
    const [x, , z] = utmToGame(e, n)
    const l = Math.max(0, x0 - x),
      t = Math.max(0, z0 - z)
    const r = Math.min(image.getWidth() / 5, x0 + cols - x),
      b = Math.min(image.getHeight() / 5, z0 + rows - z)
    if (r <= l || b <= t) continue
    const rgb = await image.readRGB({ window: [l * 5, t * 5, r * 5, b * 5], interleave: true })
    const stride = (r - l) * 15
    for (let j = 0; j < (b - t) * 2; j++)
      for (let i = 0; i < (r - l) * 2; i++) {
        const k = (Math.floor(j / 2) * 5 + (j % 2) * 2) * stride + (Math.floor(i / 2) * 5 + (i % 2) * 2) * 3
        const d = ((2 * (z + t - z0) + j) * width + 2 * (x + l - x0) + i) * 3
        const u = i % 2,
          v = j % 2
        for (let c = 0; c < 3; c++) {
          let sum = 0
          for (let q = 0; q < 3; q++) {
            const a = k + c + q * stride
            sum += (q === (v ? 0 : 2) ? 1 : 2) * (rgb[a] * (u ? 1 : 2) + 2 * rgb[a + 3] + rgb[a + 6] * (u ? 2 : 1))
          }
          data[d + c] = Math.round(sum / 25)
        }
      }
    pixels += 4 * (r - l) * (b - t)
  }
  if (pixels !== width * height) throw Error('Incomplete aerial ' + [pixels, width * height])
  const png = PNG.sync.write({ width, height, data } as PNG, {
    inputColorType: 2,
    colorType: 2,
    deflateLevel: 0,
    filterType: 0
  })
  Bun.Image.backend = 'bun'
  return { bytes: await new Bun.Image(png).webp({ quality: 76 }).bytes(), width, height, data }
}

const worlds = []
const sheets = []
const manifests = []
for (const [id, name, west, north, east, south] of regions) {
  const cols = east - west,
    rows = south - north,
    heights = new Float32Array(cols * rows)
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++) {
      const y = sample(west + c + 0.5, north + r + 0.5)
      if (y === null || !Number.isFinite(y)) throw Error('Missing DGM1 ' + [id, c, r])
      heights[r * cols + c] = y
    }
  const field = new Heightfield({ x0: west + 0.5, z0: north + 0.5, cols, rows }, heights)
  const inside = (x: number, z: number) => x >= west && x < east && z >= north && z < south
  const list = shells.filter((b) => b.footprint.every(([x, z]) => inside(x, z)))
  const roof: number[] = [],
    wall: number[] = [],
    rid: number[] = [],
    wid: number[] = []
  list.forEach((b, index) => {
    covered.add(b.id)
    for (const { kind, ring } of rings.get(b.id)!) {
      if (kind === 'Roof') triangulate(ring, roof, rid, index)
      else triangulate(ring, wall, wid, index)
    }
  })
  const roads: SurveyRoad[] = []
  for (const way of ways) {
    const { highway, name, area } = way.tags
    if (!Object.hasOwn(roadWidths, highway) || area === 'yes') continue
    const width = parseFloat(way.tags.width) || roadWidths[highway]
    let run: number[][] = []
    function flush() {
      if (run.length > 1) roads.push({ id: way.id, highway, name, width, points: run })
      run = []
    }
    for (let i = 1; i < way.nodes.length; i++) {
      const [ax, , az] = points.get(way.nodes[i - 1])!,
        [bx, , bz] = points.get(way.nodes[i])!
      const n = Math.max(1, Math.ceil(Math.hypot(ax - bx, az - bz) / 2))
      for (let j = i === 1 ? 0 : 1; j <= n; j++) {
        const x = mm(ax + ((bx - ax) * j) / n),
          z = mm(az + ((bz - az) * j) / n)
        if (inside(x, z)) run.push([x, mm(field.sample(x, z)), z])
        else flush()
      }
    }
    flush()
  }
  const landmarks = []
  for (const { id, tags } of nodes.values()) {
    const [x, , z] = points.get(id)!
    if (tags.name && inside(x, z))
      landmarks.push({
        name: tags.name,
        kind: tags.amenity ?? tags.place ?? tags.shop ?? tags.tourism ?? 'named',
        x: mm(x),
        z: mm(z)
      })
  }
  const solids = obstacles(list)
  let spawn: number[] | null = null,
    best = Infinity
  for (const road of roads) {
    if (restricted.has(road.id) || ['footway', 'path', 'pedestrian', 'steps', 'cycleway'].includes(road.highway)) continue
    for (let i = 3; i < road.points.length - 3; i++) {
      const [x, , z] = road.points[i]
      const a = road.points[i - 2],
        b = road.points[i + 2]
      const h = Math.atan2(b[0] - a[0], a[2] - b[2])
      const cost =
        Math.hypot(x - (west + east) / 2, z - (north + south) / 2) +
        (road.highway === 'track' ? 500 : road.highway === 'service' ? 100 : 0)
      if (
        cost >= best ||
        Math.min(x - west, east - x, z - north, south - z) < 20 ||
        solids.blocked(x, z, h, 0.6) ||
        Math.hypot(...field.slope(x, z)) > 0.18
      )
        continue
      best = cost
      spawn = [x, z, mm(((h * 180) / Math.PI + 360) % 360)]
    }
  }
  if (id === 'village') spawn = [22, -34, 252]
  if (!spawn || solids.blocked(spawn[0], spawn[1], (spawn[2] * Math.PI) / 180)) throw Error('No safe start ' + id)
  const photo = await aerial(west, north, cols, rows)
  const triangles = new Float32Array(roof)
  let seed = 3517
  sheets.push(groveSites({ field, triangles, roofFloats: triangles.length, roads }, photo,
    () => (seed = seed * 16807 % 2147483647) / 2147483647, 3))
  const outputs: Record<string, Uint8Array | string> = {
    'terrain.bin': new Uint8Array(heights.buffer),
    'skylight.bin': bakeSkylight(field, new Float32Array(roof)),
    'terrain.webp': photo.bytes,
    'buildings.bin': new Uint8Array(new Float32Array([...roof, ...wall]).buffer),
    'buildings.ids.bin': new Uint8Array(new Uint16Array([...rid, ...wid]).buffer),
    'buildings.json': JSON.stringify(list),
    'roads.json': JSON.stringify(roads),
    'landmarks.json': JSON.stringify(landmarks)
  }
  for (const f of Object.keys(source.files))
    if (f.endsWith('.webp') && f !== 'terrain.webp') {
      const bytes = readFileSync(join('public/world', f))
      if (hash(bytes) !== source.files[f].sha256) throw Error('Recompile public/world')
      outputs[f] = bytes
    }
  const dir = join(out, id)
  mkdirSync(dir, { recursive: true })
  const files = Object.fromEntries(
    Object.entries(outputs).map(([k, v]) => {
      writeFileSync(join(dir, k), v)
      return [k, { sha256: hash(v), bytes: typeof v === 'string' ? Buffer.byteLength(v) : v.length }]
    })
  )
  const bounds = {
    minE: slice.origin.e + west,
    maxE: slice.origin.e + east,
    minN: slice.origin.n - south,
    maxN: slice.origin.n - north
  }
  const manifest = {
    slice: { ...slice, name: id, bounds },
    terrain: field.info,
    buildings: { count: list.length, ids: list.map((b) => b.id), roofFloats: roof.length, wallFloats: wall.length },
    roads: { count: roads.length, nodes: roads.reduce((s, r) => s + r.points.length, 0) },
    sources: [
      ...source.sources.filter((s: { id: string }) => s.id !== 'osm-greussenheim'),
      ...pins.datasets
        .filter((d) => d.product !== 'dom20')
        .flatMap((d) =>
          d.tiles.map((t) => ({ id: t.file, sha256: t.sha256, license: d.license, attribution: d.attribution }))
        ),
      { id: 'osm-village', sha256: pins.osm.canonicalSha256, license: pins.osm.license, attribution: pins.osm.attribution }
    ],
    files,
    worldHash: hash(
      Object.values(files)
        .map((f) => f.sha256)
        .join('')
    )
  }
  manifests.push(manifest)
  worlds.push({ id, name, west, north, east, south, spawn })
}
for (const [i, trees] of stitchGroves(sheets).entries()) {
  const manifest = manifests[i], id = worlds[i].id, dir = join(out,id)
  if (trees.bounds.length) {
    const payload = JSON.stringify(trees)
    writeFileSync(join(dir, 'groves.json'), payload)
    manifest.files['groves.json'] = { sha256: hash(payload), bytes: payload.length }
    manifest.worldHash = hash(Object.values(manifest.files).map(f => f.sha256).join(''))
  }
  writeFileSync(join(dir, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n')
  console.log(id, trees.trees.length, 'shared trees', manifest.worldHash.slice(0,12))
}
if (covered.size !== all.size) throw Error('Missing buildings ' + [...all].filter((id) => !covered.has(id)).join())
writeFileSync(join(out, 'village-index.json'), JSON.stringify({ worlds }, null, 2) + '\n')
