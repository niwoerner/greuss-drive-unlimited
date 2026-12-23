import { expect, test } from 'bun:test'
import { createCar, idle, step, stepCar } from '../src/sim/car.ts'
import { Heightfield } from '../src/world/heightfield.ts'

const flat = new Heightfield({ cols: 2, rows: 2, x0: 0, z0: 0 }, new Float32Array(4))
const keys = { ...idle, digital: true }

test('a left-right or right-left correction reverses yaw within 200 ms at road speeds', () => {
  for (const speed of [30, 50, 80]) for (const side of [-1, 1]) {
    const car = createCar(flat, 0, 0, 0)
    car.u = speed / 3.6
    for (let i = 0; i < 60; i++) stepCar(car, { ...keys, steer: side }, flat)
    expect(car.r * side).toBeGreaterThan(0)
    for (let i = 0; i < 24; i++) stepCar(car, { ...keys, steer: -side }, flat)
    expect(car.r * side).toBeLessThan(0)
  }
})

test('short turn at 50 km/h responds promptly and settles on release', () => {
  const car = createCar(flat, 0, 0, 0)
  car.u = 50 / 3.6
  for (let i = 0; i < 36; i++) stepCar(car, { ...keys, steer: 1 }, flat)
  const angle = car.heading
  expect(angle).toBeGreaterThan(2.8 * Math.PI / 180)
  for (let i = 0; i < 60; i++) stepCar(car, keys, flat)
  expect(car.heading - angle).toBeLessThan(3.4 * Math.PI / 180)
  expect(Math.abs(car.r)).toBeLessThan(.01)
})

test('assisted stops are shorter, surface dependent, and do not reverse', () => {
  function stop(grip: number, digital: boolean, sign: number) {
    const car = createCar(flat, 0, 0, 0)
    car.u = sign * 50 / 3.6
    while (car.u * sign > .1 && car.t < 5) {
      stepCar(car, { ...idle, digital, brake: 1 }, flat, undefined, () => grip)
    }
    expect(car.u * sign).toBeGreaterThanOrEqual(0)
    expect(car.u * sign).toBeLessThanOrEqual(.1)
    return -sign * car.z
  }
  for (const sign of [-1, 1]) {
    const road = stop(1, true, sign)
    expect(road).toBeLessThan(.92 * stop(1, false, sign))
    expect(stop(.57, true, sign)).toBeGreaterThan(road)
  }
})
