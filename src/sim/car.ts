// Single-track (bicycle) car model on the real terrain. Pure and deterministic: no DOM, no Three.js,
// no randomness, fixed 120 Hz step. Ideas borrowed from Fuji Drift's driving.ts (MIT, pinned in
// references/refs.json): fixed step, tanh tires inside a friction circle, filtered load transfer,
// speed-dependent steering lock and a kinematic blend near rest. The code here is our own.
import type { Obstacles } from './obstacles.ts'
import type { Heightfield } from '../world/heightfield.ts'

export const step = 1 / 120
const g = 9.81

export const defaultParams = {
  mass: 1350, // kg
  yawInertia: 2200, // kg m²
  cgToFront: 1.2, // m
  cgToRear: 1.4, // m
  cgHeight: 0.5, // m
  mu: 1.0, // dry asphalt peak friction
  stiffnessFront: 8, // tanh gain per radian of slip, relative to axle load
  stiffnessRear: 12, // stiffer rear = stable understeer, like a road car
  power: 110_000, // W at the wheels
  maxDriveForce: 6500, // N, traction/gearing cap at low speed
  maxBrakeForce: 14_000, // N, both axles
  brakeFront: 0.65,
  dragArea: 0.72, // Cd * frontal area, m²
  rolling: 0.015,
  maxSteer: 0.6, // rad at the wheels, at rest
  steerRate: 2.5 // rad/s
}
export type CarParams = typeof defaultParams

// steer: -1 left .. +1 right; throttle -1/3 (reverse) .. 1; brake 0..1.
export type Input = { steer: number; throttle: number; brake: number }
export const idle: Input = { steer: 0, throttle: 0, brake: 0 }

// Heading turns clockwise from north (-z). Forward = (sin h, -cos h); right = (cos h, sin h).
// u: forward speed, v: rightward speed (m/s); r: yaw rate, clockwise positive (rad/s).
export function createCar(field: Heightfield, x: number, z: number, heading: number) {
  return { x, z, y: field.sample(x, z), heading, u: 0, v: 0, r: 0, delta: 0, ax: 0, t: 0, ticks: 0 }
}
export type Car = ReturnType<typeof createCar>

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

export function stepCar(car: Car, input: Input, field: Heightfield, p: CarParams = defaultParams) {
  const L = p.cgToFront + p.cgToRear
  const fx = Math.sin(car.heading), fz = -Math.cos(car.heading)
  const rx = Math.cos(car.heading), rz = Math.sin(car.heading)

  // Steering: less lock at speed so full input stays drivable.
  const speed = Math.hypot(car.u, car.v)
  const lock = p.maxSteer * (0.18 + 0.82 / (1 + (speed / 12) ** 2))
  const target = clamp(input.steer, -1, 1) * lock
  car.delta += clamp(target - car.delta, -p.steerRate * step, p.steerRate * step)

  // Gravity along the terrain, from the DGM1 gradient under the car.
  const [gx, gz] = field.slope(car.x, car.z)
  const gradeF = gx * fx + gz * fz, gradeR = gx * rx + gz * rz
  const slopeF = (-g * gradeF) / Math.sqrt(1 + gradeF * gradeF)
  const slopeR = (-g * gradeR) / Math.sqrt(1 + gradeR * gradeR)

  // Axle loads with longitudinal load transfer from last tick's acceleration.
  const transfer = (p.mass * car.ax * p.cgHeight) / L
  const loadF = Math.max(0, (p.mass * g * p.cgToRear) / L - transfer)
  const loadR = Math.max(0, (p.mass * g * p.cgToFront) / L + transfer)

  // Longitudinal forces: rear-wheel drive, power limited; brakes split front/rear.
  // Negative throttle is reverse gear, limited to a third of the drive force.
  const throttle = clamp(input.throttle, -1 / 3, 1), brake = clamp(input.brake, 0, 1)
  const driveR = throttle * Math.min(p.maxDriveForce, p.power / Math.max(1, Math.abs(car.u)))
  const dir = car.u > 0.05 ? 1 : car.u < -0.05 ? -1 : 0
  const brakeF = dir * Math.min(brake * p.maxBrakeForce * p.brakeFront, p.mu * loadF)
  const brakeR = dir * Math.min(brake * p.maxBrakeForce * (1 - p.brakeFront), p.mu * loadR)
  const fxF = -brakeF
  const fxR = clamp(driveR, -p.mu * loadR, p.mu * loadR) - brakeR

  // Lateral tire forces inside each axle's friction circle.
  // Reversing flips the steering contribution. Both axles still oppose sideways motion.
  const speedU = Math.max(1, Math.abs(car.u))
  const slipF = (car.u < 0 ? -car.delta : car.delta) - Math.atan2(car.v + p.cgToFront * car.r, speedU)
  const slipR = -Math.atan2(car.v - p.cgToRear * car.r, speedU)
  const capF = Math.sqrt(Math.max(0, (p.mu * loadF) ** 2 - fxF * fxF))
  const capR = Math.sqrt(Math.max(0, (p.mu * loadR) ** 2 - fxR * fxR))
  const fyF = capF * Math.tanh(p.stiffnessFront * slipF)
  const fyR = capR * Math.tanh(p.stiffnessRear * slipR)

  const cos = Math.cos(car.delta), sin = Math.sin(car.delta)
  const resist = 0.5 * 1.2 * p.dragArea * car.u * Math.abs(car.u) + (dir * p.rolling * p.mass * g)
  const dynamic = clamp((Math.abs(car.u) - 1.5) / 2.5, 0, 1)
  // Near rest the slip denominator is clamped. Its artificial steering drag can
  // overpower reverse gear, so blend it in with the dynamic model when backing up.
  const backing = car.u < 0 || (car.u === 0 && throttle < 0)
  const steerDrag = fyF * sin * (backing ? dynamic : 1)
  const accelU = (fxF * cos - steerDrag + fxR - resist) / p.mass + slopeF
  const accelV = (fxF * sin + fyF * cos + fyR) / p.mass + slopeR
  const accelR = (p.cgToFront * (fyF * cos + fxF * sin) - p.cgToRear * fyR) / p.yawInertia

  // Dynamic model at speed, kinematic rolling near rest where slip angles are ill-defined.
  let uNext = car.u + (accelU + car.v * car.r) * step
  if (dir !== 0 && Math.sign(uNext) !== dir && (brake > 0 || throttle === 0)) uNext = 0 // brakes and drag stop, never reverse
  const rKin = (uNext * Math.tan(car.delta)) / L
  car.r = dynamic * (car.r + accelR * step) + (1 - dynamic) * rKin
  car.v = dynamic * (car.v + (accelV - car.u * car.r) * step) + (1 - dynamic) * rKin * p.cgToRear
  car.ax = (uNext - car.u) / step - slopeF
  car.u = uNext

  car.heading += car.r * step
  const nfx = Math.sin(car.heading), nfz = -Math.cos(car.heading)
  const nrx = Math.cos(car.heading), nrz = Math.sin(car.heading)
  car.x += (nfx * car.u + nrx * car.v) * step
  car.z += (nfz * car.u + nrz * car.v) * step
  car.y = field.sample(car.x, car.z)
  car.t += step
  car.ticks++
}

// Advance by a variable frame time in fixed steps. Returns leftover time to carry to the next frame.
export function advance(car: Car, input: Input, frameDt: number, carry: number, field: Heightfield, p?: CarParams, solids?: Obstacles) {
  let t = carry + frameDt
  while (t >= step - 1e-12) {
    const { x, z, heading } = car
    stepCar(car, input, field, p)
    solids?.resolve(car, field, x, z, heading)
    t -= step
  }
  return t
}
