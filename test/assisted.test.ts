import { expect, test } from 'bun:test'
import { advance, createCar, idle, step, stepCar } from '../src/sim/car.ts'
import { Heightfield } from '../src/world/heightfield.ts'

const flat = new Heightfield({ cols: 2, rows: 2, x0: 0, z0: 0 }, new Float32Array(4))
const easy = { ...idle, digital: true, assisted: true }

test('assisted braking stops from 50 km/h in about 6.5 m and retains surface differences', () => {
  function stop(grip: number) {
    const car = createCar(flat, 0, 0, 0)
    car.u = 50 / 3.6
    advance(car, { ...easy, brake: 1 }, 2, 0, flat, undefined, undefined, () => grip)
    expect(car.u).toBe(0)
    return -car.z
  }
  expect(stop(1)).toBeCloseTo(6.5, 1)
  expect(stop(.57)).toBeGreaterThan(8)
})

test('lifting the throttle slows the car to a stop without reversing', () => {
  const car = createCar(flat, 0, 0, 0)
  car.u = 50 / 3.6
  advance(car, easy, 1, 0, flat)
  expect(car.u).toBeGreaterThan(9)
  expect(car.u).toBeLessThan(11)
  advance(car, easy, 4, 0, flat)
  expect(car.u).toBe(0)
})

test('quick steering corrections change direction in forward and reverse', () => {
  for (const speed of [-4, 6, 14, 30]) {
    const car = createCar(flat, 0, 0, 0)
    car.u = speed
    const input = { ...easy, throttle: speed < 0 ? -.1 : .6 }
    advance(car, { ...input, steer: 1 }, .4, 0, flat)
    expect(car.r * speed).toBeGreaterThan(0)
    advance(car, { ...input, steer: -1 }, .175, 0, flat)
    expect(car.r * speed).toBeLessThan(0)
    advance(car, input, .3, 0, flat)
    expect(Math.abs(car.r)).toBeLessThan(.02)
  }
})

test('sustained steering slows into a tight turn without spinning', () => {
  const car = createCar(flat, 0, 0, 0)
  car.u = 30
  let lateral = 0
  for (let i = 0; i < 8 / step; i++) {
    stepCar(car, { ...easy, steer: 1, throttle: 1 }, flat)
    lateral = Math.max(lateral, Math.abs(car.u * car.r))
  }
  expect(lateral).toBeLessThan(10)
  expect(car.u).toBeGreaterThan(6)
  expect(car.u / car.r).toBeLessThan(7)
})

test('a longer initial steering tap never adds opposite lock when parking', () => {
  for (const speed of [0, 1.5, -1.5]) for (const side of [-1, 1]) {
    const gap = speed ? 7 : 1
    function oppositeLock(ticks: number) {
      const car = createCar(flat, 0, 0, 0)
      car.u = speed
      for (let i = 0; i < 21 + gap + 15; i++) {
        const steer = i < 21 - ticks ? 0 : i < 21 ? side : i < 21 + gap ? 0 : -side
        stepCar(car, { ...easy, steer }, flat)
      }
      return -side * car.delta
    }
    const short = speed ? 12 : 1
    expect(oppositeLock(short + 1)).toBeLessThanOrEqual(oppositeLock(short) + 1e-10)
  }
})
