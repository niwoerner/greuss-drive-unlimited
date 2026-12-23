import { expect, test } from 'bun:test'
import { Mesh } from 'three'
import { carObject, wheelAxles } from '../src/coupe.ts'
import { createLamps } from '../src/lamps.ts'
import { createWheelMotion } from '../src/wheelMotion.ts'
import { createCar } from '../src/sim/car.ts'
import { Heightfield } from '../src/world/heightfield.ts'

test('the coupé steers only the front wheels and rolls both axles without moving the body', () => {
  const mesh = carObject()
  mesh.position.y = -.01
  const car = createCar(new Heightfield({ cols: 2, rows: 2, x0: 0, z0: 0 }, new Float32Array(4)), 0, 0, 0)
  const update = createWheelMotion(mesh, () => 0)
  const batches = ['trim', 'metal'].map(name => {
    const geometry = (mesh.getObjectByName(name) as Mesh).geometry
    const position = geometry.getAttribute('position')
    return { position, start: geometry.userData.wheelStart, rest: position.array.slice() }
  })
  function check(front: boolean, rear: boolean) {
    for (const { position, start, rest } of batches) {
      expect(position.array.slice(0, 3 * start)).toEqual(rest.slice(0, 3 * start))
      const moved = new Set<number>()
      let halfWidth = 0
      for (let i = start; i < position.count; i++) {
        halfWidth = Math.max(halfWidth, Math.abs(position.getX(i)))
        if (Math.abs(position.getZ(i) - rest[3*i+2]) > .001) moved.add(Math.sign(rest[3*i+2]))
      }
      expect(halfWidth).toBeLessThan(1.04)
      expect(moved.has(-1)).toBe(front)
      expect(moved.has(1)).toBe(rear)
    }
  }
  car.delta = .6
  update(car, 0)
  check(true, false)
  car.delta = 0
  car.ticks++
  car.u = 8
  update(car, 1/60)
  check(true, true)
  car.ticks++
  car.u = -8
  update(car, 1/60)
  check(false, false)
  const { position, start } = batches[0]
  for (const { z } of wheelAxles) for (const side of [-1, 1]) {
    let bottom = Infinity
    for (let i = start; i < position.count; i++) {
      if (position.getX(i)*side > 0 && position.getZ(i)*z > 0) bottom = Math.min(bottom, position.getY(i))
    }
    expect(bottom).toBeCloseTo(0, 6)
  }
})

test('brake, reverse and headlamp masks stay on their own lenses', () => {
  const mesh = carObject()
  createLamps(mesh)
  const brake = (mesh.getObjectByName('lamp') as Mesh).geometry.getAttribute('lens').array
  const { guideStart, guideEnd, centreStart } = mesh.userData.lenses
  expect(guideEnd).toBeGreaterThan(guideStart)
  expect(centreStart).toBeLessThan(brake.length)
  expect(brake.slice(guideStart, guideEnd).every(x => x === 1)).toBe(true)
  expect(brake.slice(guideEnd, centreStart).every(x => x === 0)).toBe(true)
  expect(brake.slice(centreStart).every(x => x === 1)).toBe(true)
  const metal = (mesh.getObjectByName('metal') as Mesh).geometry
  const mask = metal.getAttribute('lens').array
  const { reverseStart, reverseEnd, beamStart, beamEnd, pilotEnd } = mesh.userData.lenses
  expect(reverseEnd).toBeGreaterThan(reverseStart)
  expect(beamEnd).toBeGreaterThan(beamStart)
  expect(mask.slice(reverseStart, reverseEnd).every(x => x === 1)).toBe(true)
  expect(mask.slice(beamStart, beamEnd).every(x => x === -1)).toBe(true)
  expect(pilotEnd).toBeLessThanOrEqual(metal.userData.wheelStart)
  expect(mask.slice(metal.userData.wheelStart).every(x => x === 0)).toBe(true)
})
