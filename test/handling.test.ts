import { expect, test } from 'bun:test'
import { advance, createCar, idle, step, steerWheels } from '../src/sim/car.ts'
import { Heightfield } from '../src/world/heightfield.ts'

const flat = new Heightfield({ cols: 2, rows: 2, x0: 0, z0: 0 }, new Float32Array(4))
const right = { ...idle, digital: true, steer: 1 }

test('rack can turn before launch, unwind and countersteer', () => {
  const car = createCar(flat,0,0,0)
  for (let i=0; i<36; i++) steerWheels(car, right)
  expect(car.delta).toBeCloseTo(.6)
  expect(car.x).toBe(0)
  for (let i=0; i<36; i++) steerWheels(car, { ...right, steer: -1 })
  expect(car.delta).toBeLessThan(0)
  for (let i=0; i<24; i++) steerWheels(car, { ...right, steer: 0 })
  expect(car.delta).toBe(0)
})

test('turning with power or braking preserves directional control', () => {
  for (const speed of [30,50,80,100,150]) for (const mode of ['power','brake','coast','swerve']) {
    const car = createCar(flat,0,0,0)
    car.u = speed / 3.6
    let peak = 0
    for (let i=0; i<480; i++) {
      advance(car, { ...right, steer: mode === 'swerve' && i%120 < 60 ? -1 : 1,
        throttle: Number(mode === 'power'), brake: Number(mode === 'brake' && i > 60) },step,0,flat)
      if (car.u > 8) peak = Math.max(peak,Math.abs(Math.atan2(car.v,car.u)))
    }
    expect(peak).toBeLessThan(.2)
  }
})

test('keyboard inputs are repeatable across frame rates', () => {
  function run(fps: number) {
    const car = createCar(flat,0,0,0)
    car.u = 20
    let carry = 0
    for (let frame=0; frame<fps; frame++) {
      carry = advance(car,{ ...right, steer: frame < fps/3 ? 1 : 0 },1/fps,carry,flat)
    }
    return car
  }
  expect(run(30)).toEqual(run(144))
})
