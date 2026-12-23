import { expect, test } from 'bun:test'
import { existsSync } from 'node:fs'
import { Heightfield } from '../../src/world/heightfield.ts'
import { meshHeight, terrainMesh } from '../../src/world/terrainMesh.ts'

test('the bank joins the coarse grid without cracks and samples the actual triangles', () => {
  const info = { x0: -39.5, z0: -119.5, cols: 13, rows: 13 }
  const heights = Float32Array.from({ length: 169 }, (_, i) =>
    Math.floor(i / 13) + i % 13 < 12 ? 25 : 22)
  const field = new Heightfield(info, heights)
  const mesh = terrainMesh(field)
  const { indices, positions: p, uvs, nc, nr } = mesh
  expect(p.length).toBeGreaterThan(nc * nr * 3)
  const edges = new Map<number, number>()
  let area = 0
  for (let i = 0; i < indices.length; i += 3) {
    const a = 3 * indices[i], b = 3 * indices[i + 1], c = 3 * indices[i + 2]
    const cross = (p[b + 2] - p[a + 2]) * (p[c] - p[a]) - (p[b] - p[a]) * (p[c + 2] - p[a + 2])
    expect(cross).toBePositive()
    area += cross / 2
    const mid = (k: number) => (p[a + k] + p[b + k] + p[c + k]) / 3
    expect(meshHeight(mesh, field, mid(0), mid(2))).toBeCloseTo(mid(1), 8)
    for (let j = 0; j < 3; j++) {
      const u = indices[i + j], v = indices[i + (j + 1) % 3]
      const x = (p[3 * u] + p[3 * v]) / 2 - info.x0, z = (p[3 * u + 2] + p[3 * v + 2]) / 2 - info.z0
      if (x === 0 || x === 12 || z === 0 || z === 12) continue
      const key = Math.min(u, v) * p.length + Math.max(u, v)
      edges.set(key, (edges.get(key) ?? 0) + 1)
    }
  }
  expect(area).toBe(144)
  expect([...edges.values()].every(n => n === 2)).toBeTrue()
  for (let v = nc * nr; v < p.length / 3; v++) {
    expect(uvs[2 * v]).toBeCloseTo((p[3 * v] - info.x0 + .5) / info.cols, 6)
    expect(uvs[2 * v + 1]).toBeCloseTo(1 - (p[3 * v + 2] - info.z0 + .5) / info.rows, 6)
  }
  expect(terrainMesh(field, 1).indices.length).toBe(12 * 12 * 6)
  expect(terrainMesh(new Heightfield({ ...info, z0: 0 }, heights)).indices.length).toBe(6 * 6 * 6)
})

for (const world of ['world', 'village']) {
  const dir = 'public/' + world + '/'
  test.skipIf(!existsSync(dir + 'manifest.json'))(world + ' retains the bank and clears the stop and road', async () => {
    const { terrain } = await Bun.file(dir + 'manifest.json').json()
    const field = new Heightfield(terrain, new Float32Array(await Bun.file(dir + 'terrain.bin').arrayBuffer()))
    const mesh = terrainMesh(field)
    const height = (x: number, z: number) => meshHeight(mesh, field, x, z)
    for (const z of [-112.5, -111.5]) expect(height(-32.5, z)).toBe(field.sample(-32.5, z))
    let squared = 0, peak = 0
    for (let x = -46.5; x <= -16.5; x++)
      for (let z = -124.5; z <= -105.5; z++) {
        const d = height(x, z) - field.sample(x, z)
        squared += d * d
        peak = Math.max(peak, Math.abs(d))
      }
    expect(Math.sqrt(squared / 620)).toBeLessThan(.04)
    expect(peak).toBeLessThan(.2)
    expect(mesh.indices.length / 3 - 2 * (mesh.nc - 1) * (mesh.nr - 1)).toBeLessThan(200)
    const coarse = { ...mesh, bankCells: undefined }
    const unchanged = (x: number, z: number) => expect(height(x, z)).toBe(meshHeight(coarse, field, x, z))
    unchanged(-22.98, -113.45)
    unchanged(-25.4, -112.89)
    unchanged(-35.99, -98.9)
    const roads = await Bun.file(dir + 'roads.json').json()
    const road = roads.find((r: { id: number }) => r.id === 37347219)
    for (let i = 1; i < road.points.length; i++) {
      const [x, , z] = road.points[i - 1], [endX, , endZ] = road.points[i]
      const dx = endX - x, dz = endZ - z, length = Math.hypot(dx, dz)
      for (let d = 0; d < length; d += .25)
        for (const offset of [0, -.8, .8, -road.width / 2, road.width / 2])
          unchanged(x + (dx * d + dz * offset) / length, z + (dz * d - dx * offset) / length)
    }
  })
}
