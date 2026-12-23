import { expect, test } from 'bun:test'
import { Group, Vector3 } from 'three'
import { createRide, tyreTravel } from '../src/ride.ts'
import { createCar } from '../src/sim/car.ts'
import { Heightfield } from '../src/world/heightfield.ts'
import { impactMotion } from '../src/impact.ts'

test('independent travel follows twisted ground under pitch and roll, within axle stops', () => {
  const mesh = new Group()
  mesh.rotation.set(.019,.72,-.025,'YXZ')
  mesh.position.set(3,-.01,5)
  mesh.updateMatrix()
  const ground = (x: number,z: number) => .011*(x-3)*(z-5)
  for (const x of [-.79,.79]) for (const z of [-1.2,1.4]) {
    const lift = tyreTravel(mesh.matrix,x,z,ground)
    const p = new Vector3(x,lift,z).applyMatrix4(mesh.matrix)
    expect(p.y).toBeCloseTo(ground(p.x,p.z)-.01,6)
  }
  expect(tyreTravel(mesh.matrix,0,0,()=>1)).toBe(.075)
  expect(tyreTravel(mesh.matrix,0,0,()=>-1)).toBe(-.09)
})

test('body rides steady grade, absorbs a step, settles after braking and resets immediately', () => {
  const field = new Heightfield({ cols: 2, rows: 2, x0: 0, z0: 0 }, new Float32Array(4))
  const car = createCar(field,0,0,0)
  const mesh = new Group(), motion = impactMotion(), ride = createRide()
  const grade = Math.atan(.1)
  function frame(height: number) {
    mesh.position.y = height
    mesh.rotation.set(grade,0,0,'YXZ')
    ride(car,mesh,1/60,motion(car,1/60))
    car.ticks += 2
  }
  frame(0)
  car.z = -1
  frame(.1)
  expect(mesh.position.y).toBeCloseTo(.1,6)
  car.ax = -8
  frame(.13)
  expect(mesh.position.y).toBeLessThan(.11)
  for (let i=0;i<20;i++) frame(.13)
  expect(mesh.rotation.x).toBeLessThan(grade-.015)
  car.ax = 0
  frame(.13)
  expect(mesh.rotation.x).toBeLessThan(grade-.01)
  for (let i=0;i<40;i++) frame(.13)
  expect(mesh.position.y).toBeCloseTo(.13,5)
  expect(mesh.rotation.x).toBeCloseTo(grade,4)
  car.ticks = 0
  frame(12)
  expect(mesh.position.y).toBe(12)
})
