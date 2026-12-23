import { expect, test } from 'bun:test'
import { driveInput } from '../src/driveInput.ts'
import { createCar } from '../src/sim/car.ts'
import { Heightfield } from '../src/world/heightfield.ts'

const flat = new Heightfield({ x0: 0, z0: 0, cols: 2, rows: 2 }, new Float32Array(4))

function tap(code: string, speed: number, throttle = false, gap = 200, duration = 60) {
  const car = createCar(flat, 0, 0, 0)
  car.u = speed
  const keys = driveInput(car, flat, true)
  keys.frame(0)
  if (throttle) keys.press('KeyW', 0)
  keys.press(code, 1)
  keys.release(code, 1 + duration)
  const frame = keys.frame(gap)
  return { car, keys, frame }
}

test('a forward S brake tap survives a short hitch exactly like Space, including the lamp pulse', () => {
  for (const speed of [10, 20, 30, 40, 50]) for (const code of ['KeyS', 'ArrowDown'])
    for (const throttle of [true, false]) for (const gap of [100, 150, 200]) {
      const { car, keys, frame } = tap(code, speed / 3.6, throttle, gap)
      const reference = tap('Space', speed / 3.6, throttle, gap)
      expect(car).toEqual(reference.car)
      expect(frame.brakeTap).toBe(true)
      expect(frame.braking).toBe(false)
      expect(keys.frame(gap + 9).brakeTap).toBe(false)
    }
})

test('a recovered brake tap can stop but never engage reverse', () => {
  for (const code of ['KeyS', 'ArrowDown']) {
    const { car, keys, frame } = tap(code, .101)
    expect(frame.brakeTap).toBe(true)
    for (let t = 210; t <= 700; t += 10) keys.frame(t)
    expect(car.u).toBe(0)
    expect(car.z).toBeLessThanOrEqual(0)
  }
})

test('clipped reverse, unsampled overlaps and stale taps cannot create phantom brakes', () => {
  for (const speed of [0, .1, -3]) for (const throttle of [true, false]) {
    const { car, frame } = tap('KeyS', speed, throttle)
    expect(frame.brakeTap).toBe(false)
    expect(car).toEqual(tap('KeyS', speed, throttle, 200, 0).car)
  }
  expect(tap('KeyS', 8, true, 100, 1).frame.brakeTap).toBe(false)
  expect(tap('ArrowDown', 8, false, 1500).frame.brakeTap).toBe(false)
  expect(tap('ArrowDown', 0, true, 100).frame.brakeTap).toBe(false)
  expect(tap('KeyS', -2, false, 100).frame.brakeTap).toBe(false)
})

test('held W after a missed S tap remains throttle only and W during reversing cannot flash a recovered lamp', () => {
  for (const speed of [0, -3, 10]) {
    const car = createCar(flat, 0, 0, 0)
    car.u = speed
    const keys = driveInput(car, flat, true)
    keys.frame(0)
    keys.press('KeyS', 1)
    keys.press('KeyW', 10)
    keys.release('KeyS', 50)
    const frame = keys.frame(200)
    expect(frame.brakeTap).toBe(false)
    expect(frame.braking).toBe(speed < 0)
    expect(keys.frame(210).brakeTap).toBe(false)
  }
})

test('switching from Space to S keeps the first brake tap during a hitch', () => {
  for (const gap of [150, 200]) {
    const replay = (code: string) => {
      const car = createCar(flat, 0, 0, 0)
      car.u = 8
      const keys = driveInput(car, flat, true)
      keys.frame(0)
      keys.press('Space', 1)
      keys.release('Space', 61)
      keys.press(code, gap - 30)
      keys.frame(gap)
      return car.u
    }
    expect(replay('KeyS')).toBeLessThan(replay('KeyW'))
    expect(replay('ArrowDown')).toEqual(replay('KeyS'))
  }
})
