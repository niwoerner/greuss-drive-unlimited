import { expect, test } from 'bun:test'
import { driveInput } from '../src/driveInput.ts'
import { createCar, step } from '../src/sim/car.ts'
import { Heightfield } from '../src/world/heightfield.ts'

const flat = new Heightfield({ cols: 2, rows: 2, x0: 0, z0: 0 }, new Float32Array(4))

test('assisted powered parking reversals stop turning the old way within 125 ms', () => {
  for (const speed of [-3, -1.5, 1.5, 3]) for (const side of [-1, 1]) {
    const car = createCar(flat, 0, 0, 0)
    car.u = speed
    const keys = driveInput(car, flat, true)
    const first = side > 0 ? 'KeyD' : 'KeyA', next = side > 0 ? 'KeyA' : 'KeyD'
    const direction = side * Math.sign(speed)
    keys.frame(0)
    keys.press(speed > 0 ? 'KeyW' : 'KeyS', 0)
    keys.press(first, 0)
    for (let i = 1; i <= 36; i++) keys.frame(i * step * 1000)
    expect(direction * car.r).toBeGreaterThan(.5)
    keys.press(next, 300)
    keys.release(first, 320)
    const heading = car.heading
    let overshoot = 0
    for (let i = 37; i <= 57; i++) {
      keys.frame(i * step * 1000)
      overshoot = Math.max(overshoot, (car.heading - heading) * direction)
      if (i === 51) expect(car.r * direction).toBeLessThan(0)
    }
    expect(car.v * direction).toBeLessThan(0)
    expect(overshoot).toBeLessThan(4 * Math.PI / 180)
  }
})
