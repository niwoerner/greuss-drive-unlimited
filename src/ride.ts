import type { Group, Matrix4 } from 'three'
import type { Motion } from './impact.ts'
import type { Car } from './sim/car.ts'

// Exact critically damped spring for a constant target over one frame.
// Analytic decay keeps the response stable even on slow renderers.
function spring(frequencyHz: number) {
  const omega = 2 * Math.PI * frequencyHz
  let angle = 0, rate = 0
  return (target: number, dt: number, reset: boolean) => {
    if (reset) {
      angle = target
      rate = 0
    } else {
      const offset = angle - target
      const impulse = (rate + omega * offset) * dt
      const decay = Math.exp(-omega * dt)
      angle = target + (offset + impulse) * decay
      rate = (rate - omega * impulse) * decay
    }
    return angle
  }
}

// Project the bottom of each tyre into world space. A four-corner road
// surface can twist away from the single plane supporting the body.
export function tyreTravel(matrix: Matrix4, x: number, z: number, ground: (x: number,z: number) => number) {
  const m = matrix.elements
  const px = m[0]*x + m[8]*z + m[12], pz = m[2]*x + m[10]*z + m[14]
  const base = m[1]*x + m[9]*z + m[13]
  // Keep the 1 cm tread compression used by the static mesh. Limit travel
  // on retaining walls so a wheel cannot separate from the suspension.
  let travel = 0
  // On a bank the suspension axis tilts too. Resample at the shifted patch.
  for (let i=0; i<2; i++) {
    const road = ground(px+m[4]*travel, pz+m[6]*travel)
    travel = Math.max(-.09, Math.min(.075, (road-.01-base)/Math.max(.5,m[5])))
  }
  return travel
}

// Preview only. Call after placeCarMesh fits the chassis to the four tyre contacts.
// Limit normal suspension travel at any corner to 4 cm before impact effects.
export function createRide() {
  const pitch = spring(2.1), roll = spring(2.5)
  const bounce = spring(2.6)
  const glance = spring(3.6), headPitch = spring(3.3), headRoll = spring(3)
  let lastTick = -1, lastHeight = 0, lastX = 0, lastZ = 0, reference = 0
  return (car: Car, mesh: Group, dt: number, motion: Motion) => {
    const { x, z } = mesh.rotation
    // Respawns snap to the ground. Normal stops let the body settle.
    const reset = lastTick < 0 || car.ticks < lastTick || car.ticks === 0
    lastTick = car.ticks
    // Remove the rise along the road plane before damping vertical motion.
    // This lets the suspension absorb bumps without lagging up a steady hill.
    const dx = car.x-lastX, dz = car.z-lastZ
    const c = Math.cos(car.heading), s = Math.sin(car.heading)
    const rise = (dx*s-dz*c)*Math.tan(x) + (dx*c+dz*s)*Math.tan(z)
    reference = reset ? 0 : reference + mesh.position.y-lastHeight-rise
    lastHeight = mesh.position.y
    lastX = car.x
    lastZ = car.z
    const heave = Math.max(-.03,Math.min(.03,bounce(reference,dt,reset)-reference))
    // Positive X lifts the nose. Positive Z raises the right wheels in a right turn.
    // Approximate lateral acceleration by speed * yaw rate for smooth steering transients.
    const dive = pitch(x + (reset ? 0 : .0024 * car.ax), dt, reset) - x
    const lean = roll(z + (reset ? 0 : .004 * car.u * car.r), dt, reset) - z
    const travel = 1.4 * Math.abs(dive) + .79 * Math.abs(lean)
    const scale = travel > .04 ? .04 / travel : 1
    const pitchOffset = dive * scale + motion.pitch
    const rollOffset = lean * scale + motion.roll
    mesh.rotation.x = x + pitchOffset
    mesh.rotation.z = z + rollOffset
    mesh.position.y += heave + motion.heave

    // Look a fraction of a second along the actual curve. Suppress the
    // lead in reverse, while parking and during a collision yaw impulse.
    const blend = Math.max(0, Math.min(1, (car.u - 2) / 6))
    const speedWeight = blend * blend * (3 - 2 * blend)
    const turn = .55 * car.r + .45 * car.u * Math.tan(car.delta) / 2.6
    const lead = reset || motion.active ? 0 : .046 * Math.tanh(1.65 * turn) * speedWeight
    const look = glance(lead, dt, reset)

    // Stabilise the driver's head independently of wheel travel. Follow a
    // sustained grade fully, with less dive and roll than the sprung body.
    // Apply the original impact response after filtering to retain the jolt.
    const pitchView = headPitch(x + .62 * dive * scale, dt, reset)
    const rollView = headRoll(.34 * z + .26 * lean * scale, dt, reset)
    return { look, pitch: pitchView + motion.pitch, roll: rollView + .5 * motion.roll }
  }
}
