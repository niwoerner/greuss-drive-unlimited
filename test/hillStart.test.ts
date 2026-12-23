import { expect, test } from 'bun:test'
import { advance, createCar, idle } from '../src/sim/car.ts'
import { obstacles } from '../src/sim/obstacles.ts'
import { Heightfield } from '../src/world/heightfield.ts'

// Near Adam-Stegerwald-Straße a nose-first impact left an 18% climb behind
// the car. Reproduce the grade and loose shoulder without a world download.
const heights = Float32Array.from({ length: 128 }, (_, i) => .18 * Math.floor(i / 2))
const hill = new Heightfield({ cols: 2, rows: 64, x0: 0, z0: -4 }, heights)
const wall = obstacles([{ footprint: [[-4,-3],[4,-3],[4,-2.2],[-4,-2.2]] }])
const reverse = { ...idle, throttle: -1 / 3 }
const brake = { ...idle, brake: 1 }
const surface = () => .705

test('reverse can climb away from a downhill wall impact, then stop', () => {
  const car = createCar(hill, .5, 1.5, 0)
  advance(car, { ...idle, throttle: 1 }, 1.5, 0, hill, undefined, wall, surface)
  expect(car.impact).not.toBeNull()
  const atWall = car.z
  advance(car, brake, 1, 0, hill, undefined, wall, surface)
  expect(Math.abs(car.z - atWall)).toBeLessThan(.01)
  advance(car, reverse, 3, 0, hill, undefined, wall, surface)
  expect(car.z - atWall).toBeGreaterThan(1.5)
  expect(car.u).toBeLessThan(-1)
  advance(car, brake, 1, 0, hill, undefined, wall, surface)
  const stopped = car.z
  advance(car, brake, 2, 0, hill, undefined, wall, surface)
  expect(Math.abs(car.z - stopped)).toBeLessThan(.1)
  expect(Math.abs(car.u)).toBeLessThan(.08)
})

test('reverse hill start cannot bypass rear tyre traction', () => {
  const car = createCar(hill, .5, .03, 0)
  advance(car, reverse, 2, 0, hill, undefined, wall, () => .2)
  expect(car.z).toBeLessThanOrEqual(.03)
})
