import { expect, test } from 'bun:test'
import { driveInput } from '../src/driveInput.ts'
import { createCar, step } from '../src/sim/car.ts'
import { Heightfield } from '../src/world/heightfield.ts'

const flat = new Heightfield({ cols: 2, rows: 2, x0: 0, z0: 0 }, new Float32Array(4))

test('an assisted village-speed tap gives early feedback and stops turning promptly', () => {
  for (const [speed, degrees] of [[20, 1.845], [30, 1.400], [40, .975], [50, .705], [60, .539]]) {
    for (const side of [-1, 1]) {
      const car = createCar(flat, 0, 0, 0)
      car.u = speed / 3.6
      const keys = driveInput(car, flat, true)
      const code = side > 0 ? 'KeyD' : 'KeyA'
      keys.frame(0)
      keys.press('KeyW', 0)
      keys.press(code, 0)
      keys.release(code, 100)
      let tick = 0
      const to = (n: number) => {
        while (tick < n) keys.frame(++tick * step * 1000)
      }
      to(12)
      const atRelease = side * car.heading, rate = side * car.r
      expect(rate).toBeGreaterThan(.1)
      to(24)
      expect(Math.abs(car.r)).toBeLessThan(rate * .10)
      to(72)
      // Preserve the original total heading change within 4%.
      expect(Math.abs(side * car.heading * 180 / Math.PI / degrees - 1)).toBeLessThan(.04)
      expect(atRelease / (side * car.heading)).toBeGreaterThan(speed === 20 ? .43 : .5)
    }
  }
})

test('alternating keys at 20–60 km/h reverses yaw without extra lock or lingering slip', () => {
  for (const speed of [20, 30, 40, 50, 60]) for (const grip of [1, .57]) {
    const car = createCar(flat, 0, 0, 0)
    car.u = speed / 3.6
    const keys = driveInput(car, flat, true, undefined, () => grip)
    keys.frame(0)
    keys.press('KeyW', 0)
    for (let tick = 0; tick < 240; tick++) {
      const side = Math.floor(tick / 36) % 2 ? -1 : 1
      if (tick % 36 === 0) {
        keys.release(side === 1 ? 'KeyA' : 'KeyD', tick * step * 1000)
        if (tick < 180) keys.press(side === 1 ? 'KeyD' : 'KeyA', tick * step * 1000)
      }
      keys.frame((tick + 1) * step * 1000)
      if (tick < 180 && tick % 36 === 14) expect(car.r * side).toBeGreaterThan(0)
      expect(Math.abs(car.u * car.r)).toBeLessThan(10)
    }
    expect(Math.abs(car.r)).toBeLessThan(.001)
    expect(Math.abs(car.v)).toBeLessThan(.001)
  }
})
