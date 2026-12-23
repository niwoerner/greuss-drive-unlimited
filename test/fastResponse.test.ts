import { expect, test } from 'bun:test'
import { driveInput } from '../src/driveInput.ts'
import { createCar, step } from '../src/sim/car.ts'
import { Heightfield } from '../src/world/heightfield.ts'

const flat = new Heightfield({ cols: 2, rows: 2, x0: 0, z0: 0 }, new Float32Array(4))

test('assisted steering at 80 km/h responds promptly without extra correction angle', () => {
  for (const side of [-1, 1]) for (const mode of ['tap', 'release', 'reverse']) {
    const car = createCar(flat, 0, 0, 0)
    car.u = 80 / 3.6
    const keys = driveInput(car, flat, true)
    const turn = side > 0 ? 'KeyD' : 'KeyA'
    keys.frame(0)
    keys.press('KeyW', 0)
    keys.press(turn, 0)
    keys.release(turn, mode === 'tap' ? 100 : 300)
    if (mode === 'reverse') keys.press(side > 0 ? 'KeyA' : 'KeyD', 300)
    let tick = 0
    function to(target: number) {
      while (tick < target) keys.frame(++tick * step * 1000)
    }
    if (mode === 'tap') {
      to(12)
      const early = car.heading
      to(72)
      expect(side * car.heading * 180 / Math.PI).toBeCloseTo(.356, 2)
      expect(early / car.heading).toBeGreaterThan(.50)
    } else {
      to(36)
      const rate = side * car.r
      expect(rate).toBeGreaterThan(.3)
      to(50)
      if (mode === 'reverse') expect(side * car.r).toBeLessThan(0)
      else expect(Math.abs(car.r)).toBeLessThan(rate * .10)
    }
  }
})
