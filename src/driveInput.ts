import { drivingKeys } from './keyboard.ts'
import { previewPedals } from './pedals.ts'
import { advance, steerWheels, step, type Car } from './sim/car.ts'
import type { Heightfield } from './world/heightfield.ts'
import type { Obstacles } from './sim/obstacles.ts'
import type { RoadSurface } from './sim/roadSurface.ts'

// DOM key events and requestAnimationFrame share the same millisecond clock.
// Resolve key transitions at the start of each fixed step so a whole tap can
// land between two renders. Keep rendering and audio at the display cadence.
export function driveInput(car: Car, field: Heightfield, assisted: boolean, solids?: Obstacles, surface?: RoadSurface) {
  const keys = drivingKeys()
  const held = new Set<string>()
  const pending: { code: string, down: boolean, time: number }[] = []
  let previous: number | undefined, carry = 0
  let braking = false, accelerating = false

  return {
    press(code: string, time: number) {
      if (held.has(code)) return
      held.add(code)
      pending.push({ code, down: true, time })
    },
    release(code: string, time: number) {
      if (!held.delete(code)) return false
      pending.push({ code, down: false, time })
      return true
    },
    clear() {
      keys.clear()
      held.clear()
      pending.length = 0
      previous = undefined
      carry = 0
      braking = accelerating = false
    },
    frame(now: number) {
      // After a stall, fold older events into the current held state. Never
      // run more than 100 ms of physics to catch up with a delayed frame.
      const from = previous ?? pending[0]?.time ?? now
      const dt = Math.max(0, Math.min(.1, (now - from) / 1000))
      previous = now
      carry += dt
      let changed = false
      while (carry >= step - 1e-12) {
        const start = now - carry * 1000
        while (pending.length && pending[0].time <= start + 1e-6) {
          const event = pending.shift()!
          if (event.down) keys.press(event.code)
          else keys.release(event.code)
          changed = true
        }
        const state = keys.read(car.u, step)
        const { steer, forward, reverse } = state
        braking = state.braking
        accelerating = state.accelerating
        if (accelerating || Math.hypot(car.u, car.v) > .1) {
          const { throttle, brake } = previewPedals(car.u, forward, reverse, braking)
          advance(car, { steer, digital: true, assisted, throttle, brake }, step, 0, field, undefined, solids, surface)
          changed = true
        } else {
          // Still allow steering lock before moving off on a slope.
          if (car.u || car.v) changed = true
          car.u = car.v = car.r = car.ax = 0
          const last = car.delta
          steerWheels(car, { steer, digital: true, assisted, throttle: 0, brake: 1 })
          if (car.delta !== last) changed = true
        }
        carry -= step
      }
      return { changed, dt, braking, accelerating }
    }
  }
}
