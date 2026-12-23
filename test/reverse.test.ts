import { expect, test } from 'bun:test'
import { createCar, idle, step, stepCar } from '../src/sim/car.ts'
import { Heightfield } from '../src/world/heightfield.ts'

const flat = new Heightfield({ cols: 2, rows: 2, x0: 0, z0: 0 }, new Float32Array(4))

test('reverse launches from rest at full steering lock in either direction', () => {
  for (const steer of [-1, 1]) {
    const car = createCar(flat, 0, 0, 0)
    for (let i = 0; i < 2 / step; i++) stepCar(car, { ...idle, steer, throttle: -1 / 3 }, flat)
    expect(car.u).toBeLessThan(-2)
    expect(car.heading * steer).toBeLessThan(0)
  }
})

test('reverse turns opposite to steering and damps sideslip on release', () => {
  // Exercise kinematic, blended and dynamic tyre regimes.
  for (const speed of [1, 2.5, 3.8, 4, 5, 6, 8, 10]) {
    const car = createCar(flat, 0, 0, 0)
    car.u = -speed
    for (let i = 0; i < 1 / step; i++) stepCar(car, { ...idle, steer: .25 }, flat)
    expect(car.r).toBeLessThan(0)
    expect(car.heading).toBeLessThan(0)
    for (let i = 0; i < 2 / step; i++) stepCar(car, idle, flat)
    expect(car.u).toBeLessThan(0)
    expect(Math.abs(car.v)).toBeLessThan(.001)
    expect(Math.abs(car.r)).toBeLessThan(.001)
  }
})
