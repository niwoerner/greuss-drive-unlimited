import { expect, test } from 'bun:test'
import { advance, createCar, idle } from '../src/sim/car.ts'
import { Heightfield } from '../src/world/heightfield.ts'

test('straight keyboard launch keeps lateral grip across a bank on setts and loose ground', () => {
  // 12% cross slope, comparable to the steep side of Kirchplatz.
  const heights = Float32Array.from({ length: 256 }, (_, i) => .12 * (i % 128))
  const bank = new Heightfield({ cols: 128, rows: 2, x0: -64, z0: 0 }, heights)
  for (const grip of [.57, .70, .84, .89, 1]) {
    const car = createCar(bank, 0, 0, 0)
    advance(car, { ...idle, digital: true, throttle: 1 }, 3, 0, bank, undefined, undefined, () => grip)
    expect(car.u).toBeGreaterThan(6)
    expect(Math.abs(car.v)).toBeLessThan(.5)
    expect(Math.abs(car.heading)).toBeLessThan(.08)
  }
})
