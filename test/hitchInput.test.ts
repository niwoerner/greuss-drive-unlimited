import { expect, test } from 'bun:test'
import { driveInput } from '../src/driveInput.ts'
import { createCar } from '../src/sim/car.ts'
import { Heightfield } from '../src/world/heightfield.ts'

const flat = new Heightfield({ cols: 2, rows: 2, x0: 0, z0: 0 }, new Float32Array(4))

function replay(gap: number, code: string, press: number, release: number, speed = 30, later?: string) {
  const car = createCar(flat, 0, 0, 0)
  car.u = speed / 3.6
  const keys = driveInput(car, flat, true)
  keys.frame(0)
  keys.press(code, press)
  keys.release(code, release)
  if (later) keys.press(later, gap - 50)
  keys.frame(gap)
  return car
}

test('brief frame hitches retain fully clipped steering and brake taps within 12 ticks', () => {
  for (const speed of [10, 20, 30, 40, 50])
    for (const code of ['KeyD', 'KeyA', 'ArrowRight', 'ArrowLeft', 'Space']) {
      const expected = replay(100, code, 0, 60, speed)
      const delayed = replay(200, code, 0, 60, speed)
      expect(delayed.ticks).toBe(12)
      expect(delayed).toEqual(expected)
    }
})

test('never delay a later control or revive stale throttle and steering', () => {
  expect(replay(200, 'KeyD', 0, 90, 30, 'KeyA')).toEqual(replay(100, 'KeyD', 0, 50, 30, 'KeyA'))
  expect(replay(200, 'KeyW', 10, 60, 0).ticks).toBe(0)
  expect(replay(200, 'KeyS', 10, 60, 0).ticks).toBe(0)
  expect(replay(1500, 'KeyA', 10, 60).delta).toBe(0)
  expect(replay(180, 'KeyA', -200, -140).heading).toBe(0)
  expect(replay(1500, 'Space', 10, 60)).toEqual(replay(100, 'Space', 0, 0))
})

test('a completed brake releases before the final hitch step with fractional carry', () => {
  for (const phase of [0, 1, 4, 8]) {
    const car = createCar(flat, 0, 0, 0)
    car.u = 12
    const keys = driveInput(car, flat, true)
    keys.frame(0)
    keys.frame(phase)
    keys.press('Space', phase + 1)
    keys.release('Space', phase + 121)
    expect(keys.frame(phase + 200).braking).toBe(false)
    expect(car.u).toBeLessThan(11)
    expect(keys.frame(phase + 209).braking).toBe(false)
  }
})

test('a hitch never joins separate corrections into a long hold', () => {
  for (const [first, second] of [['KeyA', 'KeyA'], ['KeyD', 'ArrowRight'], ['ArrowLeft', 'KeyA'], ['Space', 'Space']]) {
    const car = createCar(flat, 0, 0, 0)
    car.u = 10 / 3.6
    const keys = driveInput(car, flat, true)
    keys.frame(0)
    keys.press(first, 18)
    keys.release(first, 68)
    keys.press(second, 144)
    keys.release(second, 194)
    keys.frame(200)
    expect(car).toEqual(replay(100, second, 44, 94, 10))
  }
})

test('lifting the throttle mid-correction preserves clipped steering without replaying throttle', () => {
  function lift(gap: number, steer: string, throttle: string, during: boolean) {
    const car = createCar(flat, 0, 0, 0)
    car.u = 30 / 3.6
    const keys = driveInput(car, flat, true)
    keys.frame(0)
    keys.press(throttle, 0)
    keys.frame(25)
    if (!during) keys.release(throttle, 25)
    keys.press(steer, 26)
    if (during) keys.release(throttle, 56)
    keys.release(steer, 86)
    const result = keys.frame(25 + gap)
    expect(result.accelerating).toBe(false)
    expect(car.ticks).toBe(15)
    return car
  }
  for (const steer of ['KeyA', 'ArrowLeft', 'KeyD', 'ArrowRight'])
    for (const throttle of ['KeyW', 'ArrowUp']) {
      const expected = lift(100, steer, throttle, false)
      expect(Math.abs(expected.heading)).toBeGreaterThan(.005)
      for (const gap of [150, 200])
        expect(lift(gap, steer, throttle, true)).toEqual(lift(gap, steer, throttle, false))
      expect(lift(100, steer, throttle, true).u).toBeGreaterThan(expected.u)
    }
})
