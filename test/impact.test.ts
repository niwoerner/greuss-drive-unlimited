import { expect, test } from 'bun:test'
import { createCar, advance, idle } from '../src/sim/car.ts'
import { obstacles } from '../src/sim/obstacles.ts'
import { Heightfield } from '../src/world/heightfield.ts'
import { impactMotion } from '../src/impact.ts'

const flat = new Heightfield({ cols: 2, rows: 2, x0: 0, z0: 0 }, new Float32Array(4))
const wall = obstacles([{ footprint: [[-25,-5],[25,-5],[25,-6],[-25,-6]] }])

test('head-on hit dips the nose, rebounds and settles while stopped', () => {
  const animate = impactMotion()
  const car = createCar(flat,0,0,0)
  advance(car,idle,.2,0,flat,undefined,wall)
  expect(animate(car,.02).active).toBe(false)
  car.u = 20
  advance(car,idle,.2,0,flat,undefined,wall)
  const hit = car.impact
  expect(hit!.speed).toBeGreaterThan(19)
  expect(animate(car,.05).pitch).toBeLessThan(0)
  advance(car,{ ...idle, throttle: 1 },1,0,flat,undefined,wall)
  expect(car.impact).toBe(hit)
  expect(animate(car,.2).pitch).toBeGreaterThan(0)
  expect(animate(car,.7).active).toBe(false)
})

test('oblique impacts lean in opposite directions and reset on respawn', () => {
  for (const sign of [-1,1]) {
    const animate = impactMotion()
    const car = createCar(flat,0,0,sign*.55)
    car.u = 14
    advance(car,idle,.3,0,flat,undefined,wall)
    expect(animate(car,.03).roll * sign).toBeGreaterThan(0)
    expect(animate(createCar(flat,0,0,0),.03).active).toBe(false)
  }
})
