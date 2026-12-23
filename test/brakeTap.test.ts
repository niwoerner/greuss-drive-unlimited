import { expect, test } from 'bun:test'
import { driveInput } from '../src/driveInput.ts'
import { createCar } from '../src/sim/car.ts'
import { Heightfield } from '../src/world/heightfield.ts'

const flat = new Heightfield({ cols: 2, rows: 2, x0: 0, z0: 0 }, new Float32Array(4))

test('a completed Space tap lights one draw without extending the brakes', () => {
  for (const speed of [0, 8, -3]) for (const gap of [83, 100, 150, 200]) {
    const car = createCar(flat, 0, 0, 0)
    car.u = speed
    const input = driveInput(car, flat, true)
    input.frame(0)
    input.press('Space', 1)
    input.release('Space', 61)
    const frame = input.frame(gap)
    expect(frame.brakeTap).toBe(true)
    expect(frame.braking).toBe(false)
    expect(input.frame(gap + 1).brakeTap).toBe(false)
  }
})

test('normal releases, stale events and taps missed by physics do not flash', () => {
  const input = driveInput(createCar(flat, 0, 0, 0), flat, true)
  input.frame(0)
  input.press('Space', 1)
  expect(input.frame(30).braking).toBe(true)
  input.release('Space', 61)
  expect(input.frame(100).brakeTap).toBe(false)
  input.press('Space', 101)
  input.release('Space', 102)
  expect(input.frame(150).brakeTap).toBe(false)
  input.press('Space', 151)
  input.release('Space', 211)
  expect(input.frame(1500).brakeTap).toBe(false)
  input.press('Space', 1501)
  input.release('Space', 1561)
  input.clear()
  expect(input.frame(1600).brakeTap).toBe(false)
})
