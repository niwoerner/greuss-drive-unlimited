import { expect, test } from 'bun:test'
import { Group } from 'three'
import { createRide } from '../src/ride.ts'
import { advance, createCar, idle } from '../src/sim/car.ts'
import { Heightfield } from '../src/world/heightfield.ts'
import { impactMotion } from '../src/impact.ts'

const flat = new Heightfield({ cols: 2, rows: 2, x0: 0, z0: 0 }, new Float32Array(4))

function rig(fps = 60) {
  const car = createCar(flat, 0, 0, 0)
  const mesh = new Group(), ride = createRide(), motion = impactMotion()
  const dt = 1 / fps
  function frame(pitch = 0, roll = 0) {
    mesh.position.y = 0
    mesh.rotation.set(pitch, -car.heading, roll, 'YXZ')
    const hit = motion(car, dt)
    const driver = ride(car, mesh, dt, hit)
    return { ...driver, hit }
  }
  frame()
  return { car, mesh, frame, dt }
}

test('driver looks into a turn, stays centred at parking speed and resets on teleport', () => {
  for (const fps of [10, 30, 60, 120]) for (const side of [-1, 1]) {
    const { car, frame, dt } = rig(fps)
    let look = 0
    for (const speed of [-4, 1, 12]) {
      car.u = speed
      car.r = side * .7
      car.delta = side * .15
      for (let i = 0; i < fps; i++) {
        car.ticks += 120 * dt
        look = frame().look
      }
      if (speed < 2) expect(look).toBe(0)
    }
    expect(look * side).toBeGreaterThan(.03)
    expect(Math.abs(look)).toBeLessThan(.046)
    car.ticks = 0
    const reset = frame(.1)
    expect(reset.look).toBe(0)
    expect(reset.pitch).toBe(.1)
  }
})

test('a hard stop attenuates driver pitch while retaining full suspension dive', () => {
  const { car, mesh, frame, dt } = rig()
  car.u = 50 / 3.6
  let body = 0, head = 0
  for (let i = 0; i < 80; i++) {
    advance(car, { ...idle, digital: true, assisted: true, brake: 1 }, dt, 0, flat)
    const view = frame()
    head = Math.max(head, -view.pitch)
    body = Math.max(body, -mesh.rotation.x)
  }
  expect(body).toBeGreaterThan(.027)
  expect(head).toBeGreaterThan(.015)
  expect(head).toBeLessThan(.019)
})

test('driver keeps the original impact jolt and ignores collision yaw', () => {
  const { car, frame } = rig()
  car.ticks = 120
  car.u = 10
  car.r = .8
  const control = rig()
  Object.assign(control.car, car)
  const normal = control.frame()
  car.impact = { tick: 120, speed: 15, forward: -.8, right: .6 }
  const view = frame()
  expect(view.hit.active).toBe(true)
  expect(view.pitch).toBe(normal.pitch + view.hit.pitch)
  expect(view.roll).toBe(normal.roll + view.hit.roll * .5)
  expect(view.look).toBe(0)
})
