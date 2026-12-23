import { expect, test } from 'bun:test'
import { createCar, idle, stepCar } from '../src/sim/car.ts'
import { Heightfield } from '../src/world/heightfield.ts'

const flat = new Heightfield({ cols: 2, rows: 2, x0: 0, z0: 0 }, new Float32Array(4))

test('lifting mid-turn cannot leave the car faster, and restoring power cannot slow it further', () => {
  for (const speed of [40, 50, 60]) for (const steer of [-1, 1]) {
    const held = createCar(flat, 0, 0, 0)
    held.u = speed / 3.6
    const lift = { ...held }, resume = { ...held }
    const turn = { ...idle, assisted: true, steer }
    const power = { ...turn, throttle: 1 }
    for (let i = 0; i < 120; i++) {
      stepCar(held, power, flat)
      stepCar(lift, i < 36 ? power : turn, flat)
      stepCar(resume, i < 36 || i >= 72 ? power : turn, flat)
      expect(lift.u).toBeLessThanOrEqual(resume.u + 1e-10)
      expect(resume.u).toBeLessThanOrEqual(held.u + 1e-10)
    }
    expect(held.u).toBeLessThan(speed / 3.6)
  }
})

test('in a turn on a grade, braking stays strongest and more throttle cannot add deceleration', () => {
  for (const slope of [-.25, 0, .25]) for (const grip of [.57, 1]) {
    const road = new Heightfield({ cols: 2, rows: 2, x0: 0, z0: 0 }, new Float32Array(4))
    road.slope = () => [0, slope]
    for (const rack of [.65, .85, 1]) {
      const speeds = [-1, -.1, 0, .05, .5, 1].map(pedal => {
        const car = createCar(road, 0, 0, 0)
        car.u = 14
        car.rack = rack
        car.pedal = Math.max(0, pedal)
        stepCar(car, { assisted: true, steer: rack, throttle: car.pedal, brake: Math.max(0, -pedal) }, road, undefined, () => grip)
        return car.u
      })
      expect(speeds[0]).toBeLessThan(speeds[1])
      for (let i = 1; i < speeds.length; i++) expect(speeds[i]).toBeGreaterThanOrEqual(speeds[i - 1] - 1e-10)
    }
  }
})
