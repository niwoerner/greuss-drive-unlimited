import { expect, test } from 'bun:test'
import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { Mesh } from 'three'
import { parseOsm } from '../compiler/osm.ts'
import type { World } from '../src/scene.ts'
import { water } from '../src/water.ts'
import courses from '../src/water.json'
import { Heightfield } from '../src/world/heightfield.ts'
import { lonLatToUtm, utmToGame } from '../src/world/coords.ts'

// Exercise the complete mapped extent even on a checkout without compiled worlds.
const field = new Heightfield({ x0: -830, z0: 70, cols: 1100, rows: 400 }, new Float32Array(1100 * 400))
function mesh(roads: World['roads'] = [], grid = field, name = 'village') {
  const result = water({ field: grid, roads, manifest: { slice: { name } } } as World)
  if (!(result instanceof Mesh)) throw Error('Missing water surface')
  return result
}

// The raw stream triangles are whole terrain cells. Interpolate the shader's
// local coordinates to check actual wetted width and the rounded end caps.
function streamAt(surface: Mesh, x: number, z: number) {
  const { position: p, channel: c } = surface.geometry.attributes
  for (let i = 0; i < p.count; i += 3) {
    if (c.getZ(i) <= 0) continue
    const a = p.getX(i + 1) - p.getX(i),
      b = p.getZ(i + 1) - p.getZ(i)
    const d = p.getX(i + 2) - p.getX(i),
      e = p.getZ(i + 2) - p.getZ(i)
    const u = ((x - p.getX(i)) * e - (z - p.getZ(i)) * d) / (a * e - b * d)
    const v = ((z - p.getZ(i)) * a - (x - p.getX(i)) * b) / (a * e - b * d)
    if (u < 0 || v < 0 || u + v > 1) continue
    const along = c.getX(i) * (1 - u - v) + c.getX(i + 1) * u + c.getX(i + 2) * v
    const across = c.getY(i) * (1 - u - v) + c.getY(i + 1) * u + c.getY(i + 2) * v
    const end = Math.max(0, -along, along - c.getZ(i))
    if (Math.hypot(end, across) <= 0.38 + 0.05 * Math.sin(0.73 * x + 0.58 * z)) return true
  }
  return false
}

test('open reaches flank the Ziegelbach culvert, without bridging its buried span', () => {
  const surface = mesh()
  expect(streamAt(surface, -253, 171.47)).toBe(true)
  expect(streamAt(surface, -262, 172.89)).toBe(true)
  for (const t of [0.1, 0.25, 0.5, 0.75, 0.9]) expect(streamAt(surface, -254.96 - 6.02 * t, 171.43 + 1.25 * t)).toBe(false)
  expect(streamAt(surface, -253, 172.3)).toBe(false)
  const crossing = mesh([
    {
      id: 1,
      highway: 'residential',
      width: 5,
      points: [
        [-250, 0, 170],
        [-250, 0, 172],
        [-250, 0, 174]
      ]
    }
  ])
  expect(streamAt(surface, -250, 171.54)).toBe(true)
  expect(streamAt(crossing, -250, 171.54)).toBe(false)
  expect(streamAt(crossing, -245, 171.64)).toBe(true)
})

test('horizontal pond triangles exactly cover the two retained OSM rings', () => {
  const { position: p, channel: c } = mesh().geometry.attributes
  const ponds = courses.filter((w) => w.kind === 'water')
  expect(ponds.map((w) => w.id)).toEqual([37647575, 37647584])
  const areas = new Map<number, number>()
  for (let i = 0; i < p.count; i += 3) {
    if (c.getZ(i) >= 0) continue
    const level = p.getY(i)
    expect([p.getY(i + 1), p.getY(i + 2)]).toEqual([level, level])
    const area =
      ((p.getZ(i + 1) - p.getZ(i)) * (p.getX(i + 2) - p.getX(i)) -
        (p.getX(i + 1) - p.getX(i)) * (p.getZ(i + 2) - p.getZ(i))) /
      2
    expect(area).toBeGreaterThan(0)
    areas.set(level, (areas.get(level) ?? 0) + area)
  }
  expect(areas.size).toBe(2)
  ponds.forEach(({ points }, i) => {
    const area = points.slice(1).reduce((sum, [x, z], k) => sum + points[k][0] * z - points[k][1] * x, 0) / 2
    expect(areas.get(Math.fround([-1.42, 0.055][i]))!).toBeCloseTo(Math.abs(area), 2)
  })
})

const source = '.cache/data/osm_greussenheim.xml'
test.skipIf(!existsSync(source))(
  'open streams and both pond outlines match pinned OSM coordinates to the centimetre',
  async () => {
    const { nodes, ways } = parseOsm(await Bun.file(source).text())
    const streams = ways.filter((w) => w.tags.waterway === 'stream' && !w.tags.tunnel && Number(w.tags.layer ?? 0) >= 0)
    expect(
      courses
        .filter((c) => c.kind === 'stream')
        .map((c) => c.id)
        .sort()
    ).toEqual(streams.map((w) => w.id).sort())
    const surface = mesh()
    const buried = ways.filter((w) => w.tags.waterway === 'stream' && (w.tags.tunnel || Number(w.tags.layer ?? 0) < 0))
    expect(buried.length).toBe(8)
    for (const way of buried) {
      const [[x, , z], [ex, , ez]] = way.nodes.map((id) => {
        const { lon, lat } = nodes.get(id)!
        return utmToGame(...lonLatToUtm(lon, lat))
      })
      expect(streamAt(surface, (x + ex) / 2, (z + ez) / 2)).toBe(false)
    }
    for (const course of courses) {
      const way = ways.find((w) => w.id === course.id)!
      if (course.kind === 'water') expect(way.tags.natural).toBe('water')
      expect(course.points).toEqual(
        way.nodes.map((id) => {
          const { lon, lat } = nodes.get(id)!
          const [x, , z] = utmToGame(...lonLatToUtm(lon, lat))
          return [Math.round(x * 100) / 100, Math.round(z * 100) / 100]
        })
      )
    }
  }
)

function digest(root: Mesh) {
  const hash = createHash('sha256')
  root.traverse((node) => {
    if (!(node instanceof Mesh)) return
    for (const key of Object.keys(node.geometry.attributes).sort()) {
      const values = node.geometry.getAttribute(key).array
      expect(values.every(Number.isFinite)).toBe(true)
      hash.update(key).update(values)
    }
  })
  return hash.digest('hex')
}

for (const id of ['world', 'village']) {
  const base = 'public/' + id + '/'
  test.skipIf(!existsSync(base + 'manifest.json'))(id + ' water is deterministic and follows the terrain mesh', async () => {
    const manifest = await Bun.file(base + 'manifest.json').json()
    const roads = await Bun.file(base + 'roads.json').json()
    const grid = new Heightfield(manifest.terrain, new Float32Array(await Bun.file(base + 'terrain.bin').arrayBuffer()))
    const surface = mesh(roads, grid, manifest.slice.name)
    // Keep the rounded ends off both Kreuzwegstraße walks while
    // preserving the open Ziegelbach reaches beside the crossing.
    expect(streamAt(surface, -260.8, 172.6)).toBe(false)
    expect(streamAt(surface, -253.7, 171.54)).toBe(false)
    expect(streamAt(surface, -262.5, 173)).toBe(true)
    expect(streamAt(surface, -252.4, 171.5)).toBe(true)
    expect(digest(surface)).toEqual(digest(mesh(roads, grid, manifest.slice.name)))
    expect(surface.children.length).toBe(id === 'world' ? 0 : 1)
    const { position: p, channel: c, normal: n } = surface.geometry.attributes
    let error = 0,
      streams = 0
    for (let i = 0; i < p.count; i++)
      if (c.getZ(i) > 0) {
        streams++
        if (n.getY(i) <= 0) throw Error('Downward facing water')
        error = Math.max(error, Math.abs(p.getY(i) - grid.sample(p.getX(i), p.getZ(i)) - 0.018))
      }
    expect(streams).toBeGreaterThan(0)
    expect(error).toBeLessThan(0.00001)
  })
}
