import { expect, test } from 'bun:test'
import { createCar, idle, stepCar } from '../src/sim/car.ts'
import { roadSurface, tyreGrip } from '../src/sim/roadSurface.ts'
import { Heightfield } from '../src/world/heightfield.ts'

const flat = new Heightfield({ cols: 2, rows: 2, x0: 0, z0: 0 }, new Float32Array(4))

test('distance channels distinguish asphalt, paving, driveways, tracks and soft ground', () => {
  const grid = new Uint8Array(4*8*8).fill(255)
  const front = new Uint8Array(2*8*8)
  grid[0] = 62
  grid[4] = 89
  grid[10] = 33
  grid[15] = 15
  front[9] = 190
  const sample = roadSurface({ cols:4, rows:4, x0:0, z0:0 },grid,front)
  expect([0,.5,1,1.5,2,2.5].map(x => sample(x,0))).toEqual([1,.84,.7,.84,.84,.57])
  expect(sample(.25,0)).toBeCloseTo(.92)
  expect(sample(-1,0)).toBe(.57)
})

test('straddling a verge shares grip across the contact patches', () => {
  const car = createCar(flat,0,0,0)
  expect(tyreGrip(car,x => x<0 ? 1 : .6,1.2,1.4)).toBeCloseTo(.8)
})

test('braking from 50 km/h takes longer off road', () => {
  function stop(grip: number) {
    const car = createCar(flat,0,0,0)
    car.u = 50/3.6
    while (car.u>.1 && car.t<10) stepCar(car, { ...idle, brake:1 }, flat, undefined, () => grip)
    expect(car.u).toBeLessThan(.11)
    return -car.z
  }
  expect(stop(1)).toBeCloseTo(9.935,2)
  expect(stop(.89)).toBeCloseTo(10.732,2)
  expect(stop(.57)).toBeCloseTo(15.857,2)
})
