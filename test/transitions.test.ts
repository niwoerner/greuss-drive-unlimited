import { expect, test } from 'bun:test'
import { createCar, idle, step, stepCar } from '../src/sim/car.ts'
import { Heightfield } from '../src/world/heightfield.ts'

const flat = new Heightfield({ cols: 2, rows: 2, x0: 0, z0: 0 }, new Float32Array(4))

test('unwinding the steering while braking keeps the rear axle tracking', () => {
  for (const speed of [15, 20, 30]) for (const grip of [1, .57]) {
    const car = createCar(flat, 0, 0, 0)
    car.u = speed
    let slip = 0
    for (let i = 0; i < 960 && car.u > 0; i++) {
      stepCar(car, { digital: true, steer: Number(i < 60), throttle: 0, brake: Number(i >= 36) },
        flat, undefined, () => grip)
      if (car.u > 5) slip = Math.max(slip, Math.abs(Math.atan2(car.v, car.u)))
    }
    expect(slip).toBeLessThan(.12)
    expect(car.heading).toBeGreaterThan(.04)
    expect(car.heading).toBeLessThan(.3)
    expect(car.u).toBe(0)
  }
})

test('parking turns and countersteering avoid abrupt lateral acceleration changes', () => {
  for (const speed of [-3, -2, 2, 3]) {
    const car = createCar(flat, 0, 0, 0)
    car.u = speed
    let previous = 0, peak = 0
    for (let i = 0; i < 240; i++) {
      const v = car.v
      stepCar(car, { ...idle, digital: true, steer: i < 60 ? 1 : i < 120 ? -1 : 0 }, flat)
      const lateral = (car.v - v) / step + car.u * car.r
      peak = Math.max(peak, Math.abs(lateral - previous))
      previous = lateral
      if (i === 59) expect(car.r * speed).toBeGreaterThan(0)
    }
    expect(peak).toBeLessThan(2)
    expect(Math.abs(car.r)).toBeLessThan(.001)
  }
})

test('a short accelerator tap meters torque and braking cuts it immediately', () => {
  const car = createCar(flat, 0, 0, 0)
  car.u = 20
  for (let i = 0; i < 6; i++) stepCar(car, { ...idle, digital: true, throttle: 1 }, flat)
  expect(car.u).toBeGreaterThan(20)
  expect(car.u).toBeLessThan(20.1)
  stepCar(car, { ...idle, digital: true, brake: 1 }, flat)
  expect(car.u).toBeLessThan(20)
})

test('taking up throttle on a hill does not roll back into the opposite gear', () => {
  const heights = Float32Array.from({ length: 128 }, (_, i) => -.3 * Math.floor(i / 2))
  const hill = new Heightfield({ cols: 2, rows: 64, x0: 0, z0: -60 }, heights)
  const car = createCar(hill, .5, 0, 0)
  for (let i = 0; i < 120; i++) {
    stepCar(car, { ...idle, digital: true, throttle: 1 }, hill)
    expect(car.u).toBeGreaterThan(-.001)
  }
  expect(car.u).toBeGreaterThan(1)
})
