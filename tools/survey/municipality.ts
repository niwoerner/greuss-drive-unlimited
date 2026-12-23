// Survey-only extension. Cross-check every compiled shell against its source
// before adding outlying buildings. Never add anything to public/world here.
import { readFileSync } from 'node:fs'
import { basename } from 'node:path'
import { fromArrayBuffer } from 'geotiff'
import { parseOsm } from '../../compiler/osm'
import { gameToUtm, lonLatToUtm, slice, utmToGame } from '../../src/world/coords'
import { Heightfield } from '../../src/world/heightfield'
import pins from '../../data/survey/sources.json'
import { dgm, gml, osmPath } from './sources'

export type Vec3 = [number, number, number]
export type Shell = { id: string, ground: number, roof: number, footprint: number[][] }
export type House = Shell & { inWorld: boolean, addressStreet: string | null, tile: string }
export const mm = (x: number) => Math.round(x * 1000) / 1000
export const readWorld = <T>(name: string): T => JSON.parse(readFileSync('public/world/' + name + '.json', 'utf8'))

export function municipality() {
  const world = readWorld<Shell[]>('buildings')
  const byId = new Map(world.map(b => [b.id, b]))
  const buildings: House[] = []
  const walls = new Map<string, Vec3[][]>()
  const roofs = new Map<string, Vec3[][]>()
  for (const file of gml) {
    const tile = basename(file).replace(/^lod2_/, '').replace('.gml', '')
    for (const chunk of readFileSync(file, 'utf8').split('<bldg:Building gml:id="').slice(1)) {
      if (chunk.match(/name="Gemeindeschluessel">\s*<gen:value>(\d+)</)?.[1] !== pins.municipality) continue
      const id = chunk.split('"', 1)[0]
      if (walls.has(id)) throw Error('Duplicate building ' + id)
      const rings: Vec3[][] = [], planes: Vec3[][] = []
      let footprint: number[][] = [], ground = Infinity, roof = -Infinity
      for (const [, kind, positions] of chunk.matchAll(/<bldg:(Ground|Roof|Wall)Surface[\s\S]*?<gml:posList>([^<]+)</g)) {
        const coords = positions.trim().split(/\s+/).map(Number)
        const ring: Vec3[] = []
        for (let i = 0; i < coords.length; i += 3) {
          const [x, y, z] = utmToGame(coords[i], coords[i + 1], coords[i + 2])
          ring.push([mm(x), mm(y), mm(z)])
          roof = Math.max(roof, mm(y))
        }
        if (kind === 'Wall') rings.push(ring)
        if (kind === 'Roof') planes.push(ring)
        if (kind === 'Ground') {
          if (footprint.length || ring[0].join() !== ring.at(-1)!.join()) throw Error('Unexpected ground ' + id)
          footprint = ring.slice(0, -1).map(([x, , z]) => [x, z])
          ground = Math.min(...ring.map(p => p[1]))
        }
      }
      if (!rings.length || footprint.length < 3 || !(roof > ground)) throw Error('Incomplete shell ' + id)
      const compiled = byId.get(id)
      const shell = { id, ground, roof, footprint }
      if (compiled && JSON.stringify(compiled) !== JSON.stringify(shell)) throw Error('World mismatch ' + id)
      const address = chunk.match(/<xAL:ThoroughfareName>([^<]+)/)?.[1]
      const addressStreet = address?.replace(/\s+\d.*$/, '') ?? null
      buildings.push({ ...shell, addressStreet, inWorld: !!compiled, tile })
      walls.set(id, rings)
      roofs.set(id, planes)
    }
  }
  if (world.some(b => !walls.has(b.id))) throw Error('Missing world ID')
  return { buildings: buildings.sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0), walls, roofs }
}

// Keep each original DGM grid in memory. Pixel indices are global to
// interpolate across tile boundaries instead of clamping at the seam.
export async function terrainSampler() {
  const tiles = new Map<number, Float32Array>()
  const key = (e: number, n: number) => Math.floor(e / 1000) * 10000 + Math.floor(n / 1000)
  for (const file of dgm) {
    const image = await (await fromArrayBuffer(await Bun.file(file).arrayBuffer())).getImage()
    const [e, n] = image.getOrigin(), [dx, dy] = image.getResolution()
    if (image.getWidth() !== 1000 || image.getHeight() !== 1000 || dx !== 1 || dy !== -1 ||
        e % 1000 || n % 1000 || !file.endsWith((e / 1000) + '_' + (n / 1000 - 1) + '.tif')) throw Error(file)
    tiles.set(key(e, n - 1), (await image.readRasters())[0] as Float32Array)
  }
  const grid = new Heightfield({ cols: 2, rows: 2, x0: 0, z0: 0 }, new Float32Array(4))
  return (x: number, z: number) => {
    const [e, n] = gameToUtm(x, 0, z)
    const col = Math.floor(e - 0.5), row = Math.floor(n - 0.5)
    for (let i = 0; i < 4; i++) {
      const c = col + i % 2, r = row + (i >> 1)
      const y = tiles.get(key(c, r))?.[(999 - r % 1000) * 1000 + c % 1000]
      if (y === undefined || !Number.isFinite(y) || y < -1000) return null
      grid.heights[i] = y - slice.baseHeight
    }
    // Local row indices here increase northward.
    return grid.sample(e - col - 0.5, n - row - 0.5)
  }
}

export type Sample = Awaited<ReturnType<typeof terrainSampler>>
export type SurveyRoad = { id: number, highway: string, name?: string, width: number, points: number[][] }
const widths: Record<string, number> = {
  primary: 7, secondary: 6.5, tertiary: 6, unclassified: 5, residential: 5, living_street: 4.5, service: 3.5, track: 3
}

export function extendedRoads(sample: Sample, buildings: House[]) {
  const { nodes, ways } = parseOsm(readFileSync(osmPath, 'utf8'))
  const roads: SurveyRoad[] = []
  const cells = new Set<string>()
  const cell = (x: number) => Math.floor(x / 100)
  for (const { footprint: [[x, z]] } of buildings) {
    for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) cells.add([cell(x) + i, cell(z) + j].join())
  }
  for (const way of ways.sort((a, b) => a.id - b.id)) {
    const { highway, name, area, access, motor_vehicle } = way.tags
    if (!Object.hasOwn(widths, highway) || area === 'yes' || [access, motor_vehicle, way.tags.motorcar, way.tags.vehicle].some(v =>
      ['private', 'no', 'agricultural', 'forestry', 'customers', 'delivery'].includes(v))) continue
    const width = parseFloat(way.tags.width) || widths[highway]
    let points: number[][] = []
    function flush() {
      if (points.length > 1) roads.push({ id: way.id, highway, name: name?.trim(), width, points })
      points = []
    }
    let prev: Vec3 | undefined
    for (const id of way.nodes) {
      const node = nodes.get(id)!
      const next = utmToGame(...lonLatToUtm(node.lon, node.lat))
      const [a, , b] = prev ?? next
      const dx = next[0] - a, dz = next[2] - b
      const steps = Math.max(1, Math.ceil(Math.hypot(dx, dz) / 2))
      for (let i = 1; i <= steps; i++) {
        const x = mm(a + dx * i / steps), z = mm(b + dz * i / steps)
        const y = cells.has([cell(x), cell(z)].join()) ? sample(x, z) : null
        if (y === null) flush()
        else points.push([x, mm(y), z])
      }
      prev = next
    }
    flush()
  }
  return roads
}
