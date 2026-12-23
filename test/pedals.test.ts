import { expect, test } from 'bun:test'
import { advance, createCar } from '../src/sim/car.ts'
import { previewPedals } from '../src/pedals.ts'
import { Heightfield } from '../src/world/heightfield.ts'

test('reverse settles downhill without repeating full-brake pulses at low frame rates', () => {
  // North-facing car reversing down a 12% grade, with S held.
  const heights = Float32Array.from({ length: 256 }, (_, i) => -.12 * Math.floor(i / 2))
  const hill = new Heightfield({ cols: 2, rows: 128, x0: 0, z0: -2 }, heights)
  for (const fps of [10, 30, 120]) {
    const car = createCar(hill, .5, 0, 0)
    let carry = 0, peak = 0, drop = 0
    for (let frame = 0; frame < 6 * fps; frame++) {
      const u = car.u
      const input = { steer: 0, digital: true, ...previewPedals(u, false, true, false) }
      carry = advance(car, input, 1 / fps, carry, hill)
      peak = Math.max(peak, -car.u)
      drop = Math.max(drop, car.u - u)
    }
    expect(peak).toBeLessThan(5.1)
    expect(-car.u).toBeGreaterThan(4.85)
    expect(drop).toBeLessThan(.05)
  }
})

test('the reverse limiter leaves forward drive, launch and explicit braking alone', () => {
  expect(previewPedals(10, true, false, false)).toEqual({ throttle: 1, brake: 0 })
  expect(previewPedals(0, false, true, false)).toEqual({ throttle: -1 / 3, brake: 0 })
  expect(previewPedals(-4.8, false, true, true)).toEqual({ throttle: 0, brake: 1 })
})
