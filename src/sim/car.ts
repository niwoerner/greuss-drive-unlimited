// Single-track (bicycle) car model on the real terrain. Pure and deterministic: no DOM, no Three.js,
// no randomness, fixed 120 Hz step. Ideas borrowed from Fuji Drift's driving.ts (MIT, pinned in
// references/refs.json): fixed step, tanh tires inside a friction circle, filtered load transfer,
// speed-dependent steering lock and a kinematic blend near rest. The code here is our own.
import { tyreGrip, type RoadSurface } from './roadSurface.ts'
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
export type Input = { steer: number; throttle: number; brake: number; digital?: boolean; assisted?: boolean }
export const idle: Input = { steer: 0, throttle: 0, brake: 0 }

// Heading turns clockwise from north (-z). Forward = (sin h, -cos h); right = (cos h, sin h).
// u: forward speed, v: rightward speed (m/s); r: yaw rate, clockwise positive (rad/s).
export function createCar(field: Heightfield, x: number, z: number, heading: number) {
  return { x, z, y: field.sample(x, z), heading, u: 0, v: 0, r: 0, delta: 0, rack: 0, wheelRate: 0, pedal: 0, grip: 1, ax: 0, t: 0, ticks: 0,
    impact: null as null | { tick: number, speed: number, forward: number, right: number } }
}
export type Car = ReturnType<typeof createCar>

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

// Driving preview only. Translate key duration to curvature. At walking
// speed the rack has full parking lock. At speed limit lateral acceleration
// instead, so a held key follows a predictable arc in either direction.
function assistedSteering(car: Car, input: Input, p: CarParams) {
  const intent = clamp(input.steer, -1, 1)
  const speed = Math.abs(car.u)
  const slow = 1 / (1 + (speed / 12) ** 2)
  // Only spend the fast return rate on travel back to centre. If a
  // reversal crosses zero mid-tick, wind on new lock at the usual rate.
  let remaining = step
  if (intent * car.rack < 0) {
    const returnRate = 14
    const toCentre = Math.abs(car.rack) / returnRate
    if (toCentre <= step) {
      car.rack = 0
      remaining -= toCentre
    } else {
      car.rack -= Math.sign(car.rack) * returnRate * step
      remaining = 0
    }
  }
  const travel = (intent ? 3.6 + 2.4 * slow : 11) * remaining
  car.rack += clamp(intent - car.rack, -travel, travel)
  const wheelbase = p.cgToFront + p.cgToRear
  const curvature = Math.tan(p.maxSteer * 1.13) / wheelbase
  const lateral = (8.5 + 2.4 * slow) * Math.sqrt(p.mu * car.grip)
  const limit = curvature / Math.hypot(1, curvature * speed * speed / Math.max(.1, lateral))
  const steer = car.rack * (.36 + .64 * Math.abs(car.rack))
  const target = Math.atan(wheelbase * limit * steer)
  // At parking speeds, let an explicit reversal unwind the wheels faster.
  // Leave ordinary turn-in and releasing both keys unchanged.
  const unwind = car.delta * intent < 0 ? 2 * clamp((6 - speed) / 3, 0, 1) : 0
  const travelLimit = (6 + unwind) * step
  car.delta += clamp(target - car.delta, -travelLimit, travelLimit)
  car.wheelRate = 0
}

// Opt-in arcade handling, independent of the tyre-force benchmark. Keep
// surface changes, hill grades, power limits and the shared collision solver.
function assistedStep(car: Car, input: Input, field: Heightfield, p: CarParams, slope: number) {
  const speed = Math.abs(car.u)
  const opposing = input.throttle * car.u < 0 && speed > .1
  const brake = opposing ? 1 : clamp(input.brake, 0, 1)
  const request = brake ? 0 : clamp(input.throttle, -1 / 3, 1)
  const grip = Math.sqrt(car.grip * p.mu)
  const direction = Math.sign(car.u)
  car.pedal = request > 0 ? Math.min(request, car.pedal + step * 10) : 0
  const available = Math.min(p.maxDriveForce, p.power / Math.max(1, speed)) / p.mass
  const drive = (request < 0 ? 7.8 * request : car.pedal * available) * grip
  const drag = p.rolling * g + .6 * p.dragArea * speed * speed / p.mass
  // Distinct off-throttle deceleration and emergency stop. Brake to zero
  // without crossing into the other gear, even on a downhill approach.
  const coast = request ? 0 : 2.7 + .05 * speed
  const stop = (coast + brake * (14.55 - coast)) * grip
  // Limit acceleration in a sustained bend independently of pedal position.
  // Lifting must never release the slowdown or reapplying power deepen it.
  // Include the change in grade assistance between coast and drive.
  const poweredGrade = clamp(slope, -1.6, 1.6)
  const grade = request ? poweredGrade : clamp(slope, -1, 1)
  const bend = clamp((Math.abs(car.rack) - .55) / .45, 0, 1)
  const corner = bend * clamp((car.u - 4.9) * 2, 0, 10.5)
  let force = drive - direction * (stop + drag)
  if (corner > 0) force = Math.min(force, available * grip - drag - corner + (poweredGrade - grade))
  const next = car.u + (force + grade) * step
  // Hold a stationary launch on a hill while the pedal builds pressure.
  // Leave a margin below the preview reverse limiter to avoid pulsing on slopes.
  if (!request) car.u = Math.sign(next) === direction ? next : 0
  else if (request < 0) car.u = clamp(next, -4.88, 0)
  else car.u = Math.max(0, next)
  car.ax += (force - car.ax) * (1 - Math.exp(-step / .07))
  // Rear-axle bicycle geometry for parking. Carry progressively less body
  // sideslip at speed and settle residual contact impulses in fixed time.
  // At parking speeds the filtered yaw and lateral velocity should slow
  // with the wheels. Otherwise the last brake tick cancels residual slip
  // in one step, especially when steering through centre in reverse.
  // Preserve the collision solver's yaw kick and side slip during recovery.
  const recovering = car.impact && car.ticks - car.impact.tick < .5 / step
  if (!recovering && speed > 0 && speed < 6 && Math.abs(car.u) < speed) {
    const ratio = 1 - (1 - Math.abs(car.u) / speed) * clamp((6 - speed) / 2, 0, 1)
    car.r *= ratio
    car.v *= ratio
  }
  const yaw = car.u * Math.tan(car.delta) / (p.cgToFront + p.cgToRear)
  // At village speeds let the body follow the rack sooner, so more of a
  // short tap is felt before release. Keep the rack travel and lock limits.
  // Fade back to the original response near parking and highway speeds.
  const recovery = car.impact ? clamp((car.ticks - car.impact.tick) * step * 5 - 2.5, 0, 1) : 1
  const road = clamp((car.u - 4.9) / 2.1, 0, 1) * clamp((22 - speed) / 4, 0, 1) * recovery
  const opposite = !recovering && car.r * car.u * input.steer < 0
  const parking = opposite ? clamp((6 - speed) / 3, 0, 1) : 0
  const yawTime = .036 - .014 * Math.max(parking, road)
  car.r += (yaw - car.r) * (1 - Math.exp(-step / yawTime))
  // A faster yaw response needs less of the low-speed lateral translation.
  const lateral = car.r * p.cgToRear * (1 - .28 * road) / (1 + (speed / 8) ** 2)
  car.v += (lateral - car.v) * (1 - Math.exp(-step / .045))
  if (!car.u) car.v = car.r = 0
  integratePose(car, field)
}

// Separate keyboard turn-in and return rates, inspired by Fuji Drift.
// Analogue inputs already have proportional control. Leave them unshaped.
export function steerWheels(car: Car, input: Input, p: CarParams = defaultParams) {
  // The preview also calls this while parked, without advancing physics.
  if (input.brake > 0) car.pedal = 0
  if (input.assisted) return assistedSteering(car, input, p)
  // Steering: less lock at speed so full input stays drivable.
  const speed = Math.hypot(car.u, car.v)
  const lock = p.maxSteer * (0.18 + 0.82 / (1 + (speed / 12) ** 2))
  const intent = clamp(input.steer, -1, 1)
  const speedRatio = 1 / (1 + (speed/10)**2)
  const change = intent - car.rack
  const returning = intent === 0 || intent*car.rack < 0
  // More initial authority at village speeds. Preserve the high-speed
  // lock limit and unwind promptly before changing steering direction.
  const agility = 1 / (1 + (speed / 14) ** 4)
  const rate = returning ? 17 : 2.6 + 2.8*speedRatio + .9*agility
  car.rack = input.digital ? car.rack + clamp(change, -step*rate, step*rate) : intent
  const limit = Math.min(lock, .034 + .59 / (1 + (speed/(7 + 1.4*agility))**2))
  const target = input.digital ? car.rack*(.66+.34*Math.abs(car.rack))*limit : intent*lock
  const error = target - car.delta
  if (!input.digital) {
    car.wheelRate = 0
    car.delta += clamp(error, -p.steerRate * step, p.steerRate * step)
    return
  }
  const unwinding = returning || error * car.delta < 0
  const wheelSpeed = p.steerRate * (car.u < 0 ? 1 : unwinding ? 1.45 : 1.1)
  const desired = clamp(error / step, -wheelSpeed, wheelSpeed)
  // Limit steering acceleration on digital input. Reduce angular velocity
  // as the remaining travel approaches the stopping distance.
  const acceleration = 62 + 42 * clamp((car.u - 4) / 5, 0, 1)
  const bound = Math.sqrt(2 * acceleration * Math.abs(error))
  // Stop winding on lock when the key is released before the rack catches up.
  const rateTarget = !intent && error*car.delta > 0 ? 0 : clamp(desired, -bound, bound)
  car.wheelRate += clamp(rateTarget - car.wheelRate, -acceleration * step, acceleration * step)
  if (Math.sign(error) === Math.sign(car.wheelRate) && Math.abs(error) <= Math.abs(car.wheelRate * step)) {
    car.delta = target
    car.wheelRate = 0
  } else car.delta += car.wheelRate * step
}

export function stepCar(car: Car, input: Input, field: Heightfield, p: CarParams = defaultParams, surface?: RoadSurface) {
  const L = p.cgToFront + p.cgToRear
  car.grip = surface ? tyreGrip(car, surface, p.cgToFront, p.cgToRear) : 1
  const mu = p.mu * car.grip
  const rolling = p.rolling + .105 * (1-car.grip)**1.5
  const fx = Math.sin(car.heading), fz = -Math.cos(car.heading)
  const rx = Math.cos(car.heading), rz = Math.sin(car.heading)

  const speed = Math.hypot(car.u, car.v)
  steerWheels(car, input, p)

  // Gravity along the terrain, from the DGM1 gradient under the car.
  const [gx, gz] = field.slope(car.x, car.z)
  const gradeF = gx * fx + gz * fz, gradeR = gx * rx + gz * rz
  const slopeF = (-g * gradeF) / Math.sqrt(1 + gradeF * gradeF)
  if (input.assisted) return assistedStep(car, input, field, p, slopeF)
  const slopeR = (-g * gradeR) / Math.sqrt(1 + gradeR * gradeR)

  // Axle loads with longitudinal load transfer from last tick's acceleration.
  const transfer = (p.mass * car.ax * p.cgHeight) / L
  const loadF = Math.max(0, (p.mass * g * p.cgToRear) / L - transfer)
  const loadR = Math.max(0, (p.mass * g * p.cgToFront) / L + transfer)

  // Longitudinal forces: rear-wheel drive, power limited; brakes split front/rear.
  // Negative throttle requests reverse. Normal reverse uses up to one third of the drive force.
  const request = clamp(input.throttle, -1 / 3, 1), brake = clamp(input.brake, 0, 1)
  const available = Math.min(p.maxDriveForce, p.power / Math.max(1, Math.abs(car.u)))
  // A short accelerator stroke gives a key tap part throttle. Release
  // immediately for braking or a gear change.
  if (!input.digital || brake || request < 0 || (!request && speed < .2)) car.pedal = 0
  else {
    // At launch take up enough throttle to resist rollback during pedal travel.
    const preload = speed < .5 ? clamp(-slopeF * p.mass / Math.max(1, available), 0, request) : 0
    car.pedal = Math.max(preload, car.pedal + clamp(request - car.pedal, -step * 16, step * 9))
  }
  const throttle = input.digital && !brake && request >= 0 ? car.pedal : request
  // Reverse hill start. Above a roughly 7% grade, allow extra torque at
  // low speed only while backing up under power. Keep normal drivetrain
  // and rear tyre limits, and leave the slope force itself unchanged.
  const launch = throttle < 0 && !brake && car.u <= .1 ? clamp((4 - speed) / 3, 0, 1) : 0
  const extra = launch * p.mass * Math.max(0, slopeF - .65)
  const driveR = throttle * Math.min(available + 3 * extra, 3 * available)
  const dir = car.u > 0.05 ? 1 : car.u < -0.05 ? -1 : 0
  // Reserve lateral grip when cornering under power or braking. Use the
  // requested curvature to taper longitudinal force before slip builds.
  const demand = Math.min(1, Math.abs(car.delta)*speed*speed/(mu*g*L + 1e-6))
  const grip = mu * loadR * (1 - .63*demand*demand)
  // Keep the rear axle tracking through a brake-and-release manoeuvre.
  // Steering angle alone goes to zero before the car stops rotating.
  const turning = input.digital ? clamp((Math.abs(car.v) + Math.abs(car.r) * L) * 2, 0, 1) : 0
  // Keyboard braking assist: extend the longitudinal axis of the tyre
  // friction ellipse by up to 18%, backing off in a turn to retain steering.
  // This is a gameplay assist, separate from the analogue car parameters.
  const assist = input.digital && !throttle ? 1 + .18 * brake * (1 - .5 * turning) : 1
  const brakeF = assist * dir * Math.min(brake * p.maxBrakeForce * p.brakeFront, mu * loadF * (1 - Math.max(.33*demand*demand, .095*turning)))
  const brakeR = assist * dir * Math.min(brake * p.maxBrakeForce * (1 - p.brakeFront), grip, mu * loadR * (1 - .31*turning))
  const fxF = -brakeF
  // Retain some lateral bite under full keyboard throttle on lower-grip
  // surfaces. Otherwise a cross slope alone can spin the car on setts.
  const limitR = input.digital && throttle > 0 && !brake ? Math.min(grip, .94 * mu * loadR) : grip
  const fxR = clamp(driveR - brakeR, -grip * assist, limitR * assist)

  // Lateral tire forces inside each axle's friction ellipse.
  // Reversing flips the steering contribution. Both axles still oppose sideways motion.
  const speedU = Math.max(1, Math.abs(car.u))
  const slipF = (car.u < 0 ? -car.delta : car.delta) - Math.atan2(car.v + p.cgToFront * car.r, speedU)
  const slipR = -Math.atan2(car.v - p.cgToRear * car.r, speedU)
  const capF = Math.sqrt(Math.max(0, (mu * loadF) ** 2 - (fxF / assist) ** 2))
  const capR = Math.sqrt(Math.max(0, (mu * loadR) ** 2 - (fxR / assist) ** 2))
  const fyF = capF * Math.tanh(p.stiffnessFront * slipF)
  const fyR = capR * Math.tanh(p.stiffnessRear * slipR)

  const cos = Math.cos(car.delta), sin = Math.sin(car.delta)
  const resist = 0.5 * 1.2 * p.dragArea * car.u * Math.abs(car.u) + (dir * rolling * p.mass * g)
  const dynamic = clamp((Math.abs(car.u) - 1.5) / 2.5, 0, 1)
  // Near rest the slip denominator is clamped. Its artificial steering drag can
  // overpower reverse gear. Blend lateral coupling and drag together.
  const steerDrag = fyF * sin * dynamic
  const accelU = (fxF * cos - steerDrag + fxR - resist) / p.mass + slopeF
  const accelV = (fxF * sin + fyF * cos + fyR) / p.mass + slopeR
  // Simplified stability assist. A bounded opposing yaw moment damps a
  // spin once yaw exceeds the lateral grip budget, especially on the brakes.
  const brakingYaw = input.digital ? .30 + .16 * clamp((speed-28)/10,0,1) : .30
  const yawLimit = mu*g * (.93 - brakingYaw*brake) / Math.max(2, speed)
  const excess = car.r - clamp(car.r,-yawLimit,yawLimit)
  // Dampen residual yaw as the player centres the wheel. Stronger while
  // actively countersteering. The bounded moment only opposes rotation.
  const damping = input.steer * car.r < 0 ? 10 : input.steer === 0 ? 3 : 0
  const counter = input.digital && (!brake || input.steer !== 0) ? clamp((car.u - 3) / 5, 0, 1) * damping : 0
  const correction = clamp(excess * 13 + counter * car.r, -1.7, 1.7)
  const accelR = (p.cgToFront * (fyF * cos + fxF * sin) - p.cgToRear * fyR) / p.yawInertia - correction

  // Dynamic model at speed, kinematic rolling near rest where slip angles are ill-defined.
  let uNext = car.u + (accelU + dynamic * car.v * car.r) * step
  if (dir !== 0 && Math.sign(uNext) !== dir && (brake > 0 || throttle === 0)) uNext = 0 // brakes and drag stop, never reverse
  // Once stopped, hold the bank using only the requested braking force
  // and available tyre friction. A released brake still allows rolling.
  if (input.digital && brake && !throttle && Math.abs(car.u) <= .05 &&
      Math.abs(slopeF) <= Math.min(mu*g, brake*p.maxBrakeForce/p.mass)) uNext = 0
  const rKin = (uNext * Math.tan(car.delta)) / L
  car.r = dynamic * (car.r + accelR * step) + (1 - dynamic) * rKin
  car.v = dynamic * (car.v + (accelV - car.u * car.r) * step) + (1 - dynamic) * rKin * p.cgToRear
  // Filter longitudinal force over 70 ms. Differentiating forward speed
  // directly would mistake body rotation at high slip for braking.
  car.ax += ((fxF * cos + fxR - resist)/p.mass - car.ax) * (1 - Math.exp(-step / .07))
  car.u = uNext
  integratePose(car, field)
}

function integratePose(car: Car, field: Heightfield) {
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
export function advance(car: Car, input: Input, frameDt: number, carry: number, field: Heightfield, p?: CarParams, solids?: Obstacles, surface?: RoadSurface) {
  let t = carry + frameDt
  while (t >= step - 1e-12) {
    const { x, z, heading } = car
    stepCar(car, input, field, p, surface)
    solids?.resolve(car, field, x, z, heading)
    t -= step
  }
  return t
}
