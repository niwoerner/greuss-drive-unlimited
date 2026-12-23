import { expect, test } from 'bun:test'
import { instruments } from '../src/motor.ts'
import { createCar } from '../src/sim/car.ts'
import { Heightfield } from '../src/world/heightfield.ts'

test('inferred shifts unload briefly, hold gear and reset on respawn', () => {
  const display = instruments()
  const flat = new Heightfield({ cols: 2, rows: 2, x0: 0, z0: 0 },new Float32Array(4))
  const car = createCar(flat,0,0,0)
  expect(display(car,false,.1).gear).toBe('1')
  car.u = 16
  car.ticks = 130
  const up = display(car,true,.1)
  expect(up.gear).toBe('2')
  expect(up.load).toBeLessThan(1)
  expect(display(car,true,.2).load).toBe(1)
  car.u = -3
  expect(display(car,false,.1).gear).toBe('R')
  expect(display(createCar(flat,0,0,0),false,.1)).toEqual({ gear: '1', rpm: 830, load: 0 })
})
