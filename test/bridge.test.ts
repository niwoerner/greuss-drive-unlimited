import { expect, test } from 'bun:test'
import { existsSync } from 'node:fs'
import { Heightfield } from '../src/world/heightfield.ts'
import { bridgeSupport, deckY } from '../src/world/bridge.ts'
import { meshHeight, terrainMesh } from '../src/world/terrainMesh.ts'
import { obstacles } from '../src/sim/obstacles.ts'
import { advance, createCar, step } from '../src/sim/car.ts'

const way = {
  id: 38913580,
  highway: 'service',
  width: 3.5,
  points: [
    [-978.501, -8.015, 741.672],
    [-969.186, -7.88, 741.957]
  ]
}
const shell = 'DEBY_LOD2_107643414'
const windowInfo = { x0: -1001.5, z0: 730.5, cols: 54, rows: 24 }
test('only the specifically matched bridge can alter the surface and collisions', () => {
  const field = new Heightfield(windowInfo, new Float32Array(54 * 24).fill(-10))
  expect(bridgeSupport(field, [way])).toBeUndefined()
  expect(bridgeSupport(field, [way], ['unknown'])).toBeUndefined()
  expect(bridgeSupport(field, [{ ...way, id: 1 }], [shell])).toBeUndefined()
  expect(bridgeSupport(field, [{ ...way, points: [...way.points].reverse() }], [shell])).toBeUndefined()
  expect(field.heights.every((v) => v === -10)).toBe(true)
  const deck = bridgeSupport(field, [structuredClone(way)], [shell])!
  const adjacent = {
    id: 'garage',
    footprint: [
      [-970, 730],
      [-965, 730],
      [-965, 735]
    ]
  }
  expect(deck.sides(adjacent)).toEqual([adjacent])
})

for (const id of ['village', 'village-south']) {
  const base = 'public/' + id + '/'
  test.skipIf(!existsSync(base + 'manifest.json'))(
    id + ' deck supports both directions and keeps shoulders solid',
    async () => {
      const manifest = await Bun.file(base + 'manifest.json').json()
      const roads = await Bun.file(base + 'roads.json').json()
      const houses = await Bun.file(base + 'buildings.json').json()
      const raw = new Heightfield(manifest.terrain, new Float32Array(await Bun.file(base + 'terrain.bin').arrayBuffer()))
      // Exactly aligned crop, preserving the original stride and diagonal.
      const { x0, z0, rows, cols } = windowInfo
      const field = new Heightfield(
        windowInfo,
        Float32Array.from({ length: cols * rows }, (_, i) =>
          raw.at(x0 - raw.info.x0 + (i % cols), z0 - raw.info.z0 + Math.floor(i / cols))
        )
      )
      const deck = bridgeSupport(field, roads, manifest.buildings.ids)!
      const mesh = terrainMesh(field)
      const solid = obstacles(houses.flatMap(deck.sides))
      const h = Math.atan2(9.315, -0.285)
      let error = 0,
        maxGrade = 0
      for (let x = -984; x < -964; x += 0.05) {
        const z = deck.axis(x)
        maxGrade = Math.max(maxGrade, Math.abs(field.slope(x, z)[0]))
        if (solid.blocked(x, z, h, 0.25)) throw Error('Bridge blocked at ' + x)
        if (x < deck.west || x > deck.east) continue
        for (const offset of [-0.79, 0.79]) {
          if (!solid.blocked(x, z + offset, h)) throw Error('Side exposed at ' + x)
          error = Math.max(error, Math.abs(meshHeight(mesh, field, x, z + offset) - deckY(x)))
        }
      }
      expect(error).toBeLessThan(0.02)
      expect(maxGrade).toBeLessThan(0.12)
      for (const assisted of [true, false])
        for (const direction of [1, -1]) {
          const x = direction === 1 ? -986 : -962
          const car = createCar(field, x, deck.axis(x), h + (direction < 0 ? Math.PI : 0))
          for (let i = 0; i < 600 && (car.x - x) * direction < 24; i++) {
            advance(car, { steer: 0, throttle: 0.75, brake: 0, assisted }, step, 0, field, undefined, solid)
          }
          expect((car.x - x) * direction).toBeGreaterThanOrEqual(24)
          expect(solid.contacts).toEqual(0)
        }
    }
  )
}
