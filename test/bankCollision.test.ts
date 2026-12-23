import { expect, test } from 'bun:test'
import { existsSync } from 'node:fs'
import { driveInput } from '../src/driveInput.ts'
import { createCar } from '../src/sim/car.ts'
import { obstacles } from '../src/sim/obstacles.ts'
import { Heightfield } from '../src/world/heightfield.ts'
import { bankCollision } from '../src/world/bankCollision.ts'

test('no bank obstacle on flat or distant terrain', () => {
  for (const x0 of [-50.5, 800]) {
    const field = new Heightfield({ x0, z0: -130.5, cols: 40, rows: 40 }, new Float32Array(1600))
    expect(bankCollision(field)).toEqual([])
  }
})

for (const area of ['world', 'village']) {
  const dir = 'public/' + area
  test.skipIf(!existsSync(dir + '/terrain.bin'))(area + ' bank stops the climb, permits retreat and leaves the aisle clear', async () => {
    const { terrain } = await Bun.file(dir + '/manifest.json').json()
    const field = new Heightfield(terrain, new Float32Array(await Bun.file(dir + '/terrain.bin').arrayBuffer()))
    const solid = obstacles(bankCollision(field))
    const rad = Math.PI / 180
    for (let d = 0; d < 24; d += .25) {
      for (const angle of [45, 75, 105]) {
        expect(solid.blocked(-28.151 + d, -107.008 - .262*d, angle*rad, .25)).toBe(false)
      }
    }
    for (const [x, z, angle] of [[-28.151, -107.008, -3.28], [-26.282, -107.498, -30], [-32, -118, 165]]) {
      const car = createCar(field, x, z, angle*rad)
      const keys = driveInput(car, field, true, solid)
      let tick = 0
      keys.frame(0)
      function hold(code: string, steps: number) {
        keys.press(code, tick*1000/120)
        for (let i = 0; i < steps; i++) keys.frame(++tick*1000/120)
        keys.release(code, tick*1000/120)
      }
      hold('KeyW', 360)
      expect(solid.contacts).toBeGreaterThan(0)
      expect(Math.abs(car.y - field.sample(x, z))).toBeLessThan(1)
      hold('Space', 180)
      const start = [car.x, car.z]
      hold('KeyS', 150)
      expect(car.u).toBeLessThan(0)
      expect(Math.hypot(car.x - start[0], car.z - start[1])).toBeGreaterThan(1)
      expect(solid.blocked(car.x, car.z, car.heading)).toBe(false)
    }
  })
}
