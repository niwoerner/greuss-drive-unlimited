import type { Group } from 'three'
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

// Preview only. Call after placeCarMesh fits the chassis to the four tyre contacts.
// The coupé has fixed wheels, so limit the apparent travel at any corner to 4 cm.
export function createRide() {
  const pitch = spring(2.1), roll = spring(2.5)
  let lastTick = -1
  return (car: Car, mesh: Group, dt: number) => {
    const { x, z } = mesh.rotation
    // The preview stops drawing at rest, including after a map jump or reset.
    const reset = lastTick < 0 || car.ticks < lastTick || car.ticks === 0 || Math.hypot(car.u, car.v) < .1
    lastTick = car.ticks
    // Positive X lifts the nose. Positive Z raises the right wheels in a right turn.
    // Approximate lateral acceleration by speed * yaw rate for smooth steering transients.
    const dive = pitch(x + (reset ? 0 : .0024 * car.ax), dt, reset) - x
    const lean = roll(z + (reset ? 0 : .004 * car.u * car.r), dt, reset) - z
    const travel = 1.4 * Math.abs(dive) + .79 * Math.abs(lean)
    const scale = travel > .04 ? .04 / travel : 1
    mesh.rotation.x = x + dive * scale
    mesh.rotation.z = z + lean * scale
  }
}
