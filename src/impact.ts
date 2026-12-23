import type { Car } from './sim/car.ts'

// The simulation records a contact once, even if several steps run between
// frames. Animate in presentation time so the springs settle after a full stop.
export function impactMotion() {
  let last: Car['impact'] = null
  let age = 1
  return (car: Car, dt: number) => {
    if (car.impact !== last) {
      last = car.impact
      age = last ? Math.min(.035, dt / 2) : 1
    } else age += dt
    const active = !!last && age < .85
    const gain = active ? Math.min(1, last!.speed / 16) : 0
    const surge = gain * Math.exp(-6 * age) * Math.sin(17 * age)
    const jolt = gain * Math.exp(-10 * age) * Math.sin(35 * age)
    const forward = last?.forward ?? 0, right = last?.right ?? 0
    return {
      active,
      pitch: .065 * surge * forward,
      roll: .082 * surge * right,
      heave: -.04 * Math.abs(jolt),
      cameraPitch: .052 * jolt * forward,
      cameraRoll: .061 * jolt * right,
      cameraTravel: -.34 * jolt * forward,
      cameraLift: -.09 * Math.abs(jolt)
    }
  }
}

export type Motion = ReturnType<ReturnType<typeof impactMotion>>
