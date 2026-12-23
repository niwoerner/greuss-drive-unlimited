import { expect, test } from 'bun:test'
import { advance, createCar, idle, step } from '../src/sim/car.ts'
import { halfLength, halfWidth, obstacles } from '../src/sim/obstacles.ts'
import { Heightfield } from '../src/world/heightfield.ts'

const flat = new Heightfield({ cols: 2, rows: 2, x0: 0, z0: 0 }, new Float32Array(4))

function sideWall(side: number) {
  const x = 3*side
  return obstacles([{ footprint: [[x,-80],[x,80],[x+.05*side,80],[x+.05*side,-80]] }])
}

test('a scrape costs speed and turns the leading corner away on either side, in either gear', () => {
  for (const side of [-1,1]) for (const direction of [-1,1]) {
    const wall = sideWall(side)
    const car = createCar(flat,0,0,side*direction*Math.PI/12)
    car.u = 20*direction
    for (let i = 0; i < 120 && !car.impact; i++) advance(car,idle,step,0,flat,undefined,wall)
    expect(car.impact?.speed).toBeGreaterThan(4)
    const speed = Math.hypot(car.u,car.v)
    expect(speed).toBeLessThan(19)
    expect(speed).toBeGreaterThan(17)
    expect(car.r*side*direction).toBeLessThan(-.2)
    expect(Math.abs(car.r)).toBeLessThan(1)
    expect(wall.blocked(car.x,car.z,car.heading)).toBe(false)
  }
})

test('coasting after a 15 degree hit aligns the car with the wall without sticking', () => {
  const wall = sideWall(1)
  const car = createCar(flat,0,0,Math.PI/12)
  car.u = 20
  for (let i = 0; i < 150; i++) {
    advance(car,idle,step,0,flat,undefined,wall)
    expect(wall.blocked(car.x,car.z,car.heading)).toBe(false)
  }
  expect(car.z).toBeLessThan(-20)
  expect(Math.abs(car.heading)).toBeLessThan(.05)
  expect(Math.abs(car.v)).toBeLessThan(.25)
})

test('a pinned front corner rolls back under steering lock without a speed boost', () => {
  for (const side of [-1,1]) for (const angle of [0, Math.PI/36]) {
    const wall = sideWall(side)
    const reach = halfWidth*Math.cos(angle) + halfLength*Math.sin(angle)
    const car = createCar(flat,(3-reach-.001)*side,0,side*angle)
    const back = { ...idle, steer: -side, throttle: -1/3, digital: true }
    for (let i = 0; i < 240; i++) {
      advance(car,back,step,0,flat,undefined,wall)
      expect(wall.blocked(car.x,car.z,car.heading)).toBe(false)
    }
    // Full reverse torque on the flat gives at most 1.61 m/s² from rest.
    expect(car.z).toBeGreaterThan(2)
    expect(car.z).toBeLessThan(3.23)
  }
})
