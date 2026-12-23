import { expect, test } from 'bun:test'
import { driveInput } from '../src/driveInput.ts'
import { createCar } from '../src/sim/car.ts'
import { Heightfield } from '../src/world/heightfield.ts'

const flat = new Heightfield({ cols: 2, rows: 2, x0: 0, z0: 0 }, new Float32Array(4))

type Event = [number, string, boolean]
function replay(fps: number, events: Event[], assisted = true) {
  const car = createCar(flat, 0, 0, 0)
  car.u = 50 / 3.6
  const keys = driveInput(car, flat, assisted)
  keys.frame(0)
  let index = 0
  for (let frame = 1; frame <= fps; frame++) {
    const now = 1000 * frame / fps
    while (index < events.length && events[index][0] <= now) {
      const [at, code, down] = events[index++]
      if (down) keys.press(code, at)
      else keys.release(code, at)
    }
    keys.frame(now)
  }
  return car
}

test('60 ms steering and brake taps between renders match a 120 Hz replay', () => {
  for (const code of ['KeyD', 'Space']) for (const phase of [0, 4, 17, 26, 39, 68, 96]) {
    const events: Event[] = [[0, 'KeyW', true], [200 + phase, code, true], [260 + phase, code, false]]
    const reference = replay(120, events)
    if (code === 'KeyD') expect(reference.x).toBeGreaterThan(.03)
    else expect(replay(120, events.slice(0, 1)).u - reference.u).toBeGreaterThan(1.2)
    for (const fps of [10, 15, 30, 60, 90, 144]) expect(replay(fps, events)).toEqual(reference)
  }
})

test('overlapping direction changes are independent of frame rate in both modes', () => {
  const events: Event[] = [
    [0, 'KeyW', true], [52, 'KeyA', true], [217, 'ArrowRight', true],
    [307, 'ArrowRight', false], [411, 'KeyA', false], [630, 'KeyW', false],
    [631, 'KeyS', true], [730, 'KeyS', false]
  ]
  for (const assisted of [true, false]) {
    const reference = replay(120, events, assisted)
    for (const fps of [10, 24, 60, 144]) expect(replay(fps, events, assisted)).toEqual(reference)
  }
})

test('clearing controls cancels held keys, queued taps and elapsed time', () => {
  const car = createCar(flat, 0, 0, 0)
  const keys = driveInput(car, flat, true)
  keys.frame(0)
  keys.press('Space', 1)
  expect(keys.frame(22).braking).toBe(true)
  keys.press('KeyW', 25)
  keys.press('KeyA', 29)
  keys.clear()
  expect(keys.frame(10000).dt).toBe(0)
  const state = keys.frame(10100)
  expect(state.braking || state.accelerating).toBe(false)
  expect(car.ticks).toBe(0)
  expect(car.delta).toBe(0)
})

test('stalled frames cap catch-up and discard expired taps without losing held controls', () => {
  const car = createCar(flat, 0, 0, 0)
  const keys = driveInput(car, flat, true)
  keys.frame(0)
  keys.press('KeyW', 10)
  keys.press('KeyD', 20)
  keys.release('KeyD', 80)
  expect(keys.frame(1500).dt).toBe(.1)
  expect(car.ticks).toBe(12)
  expect(car.u).toBeGreaterThan(0)
  expect(car.delta).toBe(0)
})
