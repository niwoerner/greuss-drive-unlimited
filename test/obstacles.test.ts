import { expect, test } from 'bun:test'
import { advance, createCar, idle, step } from '../src/sim/car.ts'
import { halfLength, halfWidth, obstacles } from '../src/sim/obstacles.ts'
import { Heightfield } from '../src/world/heightfield.ts'
import { parkedFootprints, parking, vehicleDimensions } from '../src/world/parking.ts'

const flat = new Heightfield({ cols: 2, rows: 2, x0: 0, z0: 0 }, new Float32Array(4))
const wall = { footprint: [[-25,-5],[25,-5],[25,-5.05],[-25,-5.05]] }
const solid = obstacles([wall])
const forward = { ...idle, throttle: 1 }

test('front and rear stop at a 5 cm wall, even at 180 km/h, then drive away', () => {
  for (const sign of [-1,1]) {
    const car = createCar(flat,0,0,sign === 1 ? 0 : Math.PI)
    car.u = 50*sign
    advance(car,idle,.3,0,flat,undefined,solid)
    expect(car.z).toBeCloseTo(-5+halfLength,2)
    expect(Math.abs(car.u)).toBeLessThan(.001)
    advance(car,{ ...idle, throttle: sign > 0 ? -1/3 : 1 },1,0,flat,undefined,solid)
    expect(car.z).toBeGreaterThan(-2.2)
  }
})

test('glancing impact keeps tangential motion and stops in an inside corner', () => {
  const corner = obstacles([wall,{ footprint: [[6,-10],[6,10],[7,10],[7,-10]] }])
  const car = createCar(flat,0,0,Math.PI/4)
  car.u = 20
  for (let i = 0; i < 240; i++) {
    advance(car,forward,step,0,flat,undefined,corner)
    expect(corner.blocked(car.x,car.z,car.heading)).toBe(false)
  }
  expect(car.x).toBeGreaterThan(3.5)
  expect(car.z).toBeLessThan(-2.5)
})

test('concave courtyards, parked bodies, mirrors and camera arm respect clearance', () => {
  const courtyard = obstacles([{ footprint: [[0,0],[20,0],[20,4],[4,4],[4,20],[0,20]] },...parkedFootprints])
  expect(courtyard.blocked(10,10,0)).toBe(false)
  expect(courtyard.blocked(4+halfWidth-.01,10,0)).toBe(true)
  expect(courtyard.blocked(4+halfWidth+.01,10,0)).toBe(false)
  expect(courtyard.blocked(-28.6,77.55,0)).toBe(false)
  expect(courtyard.blocked(78.9,94.85,0)).toBe(false)
  for (const [index, [x,z,degrees,,model]] of parking.entries()) {
    const single = obstacles([parkedFootprints[index]])
    const h = degrees*Math.PI/180
    const front = halfLength + vehicleDimensions[model].length/2
    const blocked = (d: number) => single.blocked(x+d*Math.sin(h),z-d*Math.cos(h),h)
    expect(blocked(front-.01)).toBe(true)
    expect(blocked(front+.01)).toBe(false)
  }
  expect(solid.chaseDistance(createCar(flat,0,0,Math.PI))).toBeCloseTo(4.6)
  expect(solid.chaseDistance(createCar(flat,0,0,0))).toBe(7)
})

test('wall impacts repeat at different frame rates', () => {
  const paths = [30,60,144,47].map(fps => {
    const car = createCar(flat,0,0,.4)
    let carry = 0
    for (let i = 0; i < 3*fps; i++) carry = advance(car,forward,1/fps,carry,flat,undefined,solid)
    return car
  })
  for (const car of paths) expect(car).toEqual(paths[0])
})
