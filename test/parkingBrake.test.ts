import { obstacles, halfLength, halfWidth } from '../src/sim/obstacles.ts'
import { expect, test } from 'bun:test'
import { driveInput } from '../src/driveInput.ts'
import { createCar, step } from '../src/sim/car.ts'
import { Heightfield } from '../src/world/heightfield.ts'

const flat = new Heightfield({ cols: 2, rows: 2, x0: 0, z0: 0 }, new Float32Array(4))

test('assisted parking stops settle sideways speed while countersteering in either gear', () => {
  for (const gear of ['KeyW', 'KeyS']) for (const side of ['KeyA', 'KeyD']) {
    const car = createCar(flat, 0, 0, 0)
    const keys = driveInput(car, flat, true)
    keys.frame(0)
    keys.press(gear, 0)
    keys.press(side, 0)
    for (let tick = 1; tick <= 72; tick++) keys.frame(tick * step * 1000)
    expect(Math.abs(car.delta)).toBeGreaterThan(.6)
    expect(Math.abs(car.v)).toBeGreaterThan(.4)
    keys.press('Space', 600)
    keys.press(side === 'KeyA' ? 'KeyD' : 'KeyA', 600)
    keys.release(side, 620)
    let peak = 0
    for (let tick = 73; tick <= 108; tick++) {
      const previous = car.v
      keys.frame(tick * step * 1000)
      peak = Math.max(peak, Math.abs((car.v - previous) / step + car.u * car.r))
    }
    expect(car.u).toBe(0)
    expect(car.v).toBe(0)
    expect(car.r).toBe(0)
    expect(car.delta * (side === 'KeyA' ? 1 : -1)).toBeGreaterThan(.6)
    // A parking stop must not snap sideways harder than full longitudinal braking.
    expect(peak).toBeLessThan(15)
  }
})

test('braking out of a glancing reverse impact still allows a clean forward escape', () => {
  const field = new Heightfield({ cols: 2, rows: 2, x0: 0, z0: 0 }, new Float32Array(4))
  field.slope = () => [.05, .35]
  field.sample = (x, z) => .05 * x + .35 * z
  const wall = obstacles([{ footprint: [[-100,-3],[100,-3],[100,0],[-100,0]] }])
  const angle = 75 * Math.PI / 180
  const reach = halfLength * Math.cos(angle) + halfWidth * Math.sin(angle)
  const car = createCar(field, 0, reach + .009, Math.PI + angle)
  car.u = -4.4
  const keys = driveInput(car, field, true, wall, () => .57)
  let tick = 0
  const frame = () => keys.frame(++tick * step * 1000)
  keys.frame(0)
  keys.press('KeyS', 0)
  frame()
  expect(car.impact?.speed).toBeGreaterThan(1)
  keys.release('KeyS', tick * step * 1000)
  keys.press('Space', tick * step * 1000)
  keys.press('KeyA', tick * step * 1000)
  let peak = 0
  for (let i = 0; i < 120; i++) {
    const v = car.v
    frame()
    peak = Math.max(peak, Math.abs((car.v - v) / step + car.r * car.u))
  }
  expect(peak).toBeLessThan(45)
  expect(car.u).toBe(0)
  const z = car.z
  keys.release('KeyA', tick * step * 1000)
  for (let i = 0; i < 24; i++) frame()
  expect(car.z).toBe(z)
  keys.release('Space', tick * step * 1000)
  keys.press('KeyW', tick * step * 1000)
  for (let i = 0; i < 240; i++) frame()
  expect(car.z).toBeGreaterThan(z + .5)
  expect(wall.blocked(car.x, car.z, car.heading)).toBe(false)
})
