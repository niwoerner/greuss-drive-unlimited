import { expect, test } from 'bun:test'
import { obstacles } from '../src/sim/obstacles.ts'
import { roadsideSolids, shelters, benches } from '../src/world/solids.ts'
import { advance, createCar, idle } from '../src/sim/car.ts'
import { Heightfield } from '../src/world/heightfield.ts'

test('solid shelters, seats and tree trunks use the scenery positions', () => {
  const flat = new Heightfield({ cols: 2, rows: 2, x0: 0, z0: 0 }, new Float32Array(4))
  const solids = obstacles(roadsideSolids([[0,-5,2]]))
  for (const [x,z] of [...shelters,...benches]) expect(solids.blocked(x,z,0)).toBe(true)
  const car = createCar(flat,0,0,0)
  expect(solids.chaseDistance(createCar(flat,0,0,Math.PI))).toBe(7)
  car.u = 33
  advance(car,idle,.25,0,flat,undefined,solids)
  expect(car.z).toBeCloseTo(-2.66,2)
  expect(car.impact!.speed).toBeGreaterThan(32)
})
