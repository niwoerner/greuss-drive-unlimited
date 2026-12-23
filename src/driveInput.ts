import { drivingKeys } from './keyboard.ts'
import { previewPedals } from './pedals.ts'
import { advance, steerWheels, step, type Car } from './sim/car.ts'
import type { Heightfield } from './world/heightfield.ts'
import type { Obstacles } from './sim/obstacles.ts'
import type { RoadSurface } from './sim/roadSurface.ts'

function tapDirection(code: string, speed: number) {
  if (code === 'KeyA' || code === 'ArrowLeft') return -1
  if (code === 'KeyD' || code === 'ArrowRight') return 1
  // Match the forward braking threshold in drivingKeys. Never recover
  // a clipped S tap when it could launch from rest or add reverse drive.
  // Keep the reverse pedal distinct from Space so switching pedals
  // cannot discard a completed Space tap earlier in the same frame.
  if (code === 'Space') return 'space'
  if (speed > .1 && (code === 'KeyS' || code === 'ArrowDown')) return 'down'
}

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
      // A brief dropped frame can trim an entire steering or brake tap.
      // Fit a completed pair into the surviving window, without moving
      // any later input, replaying throttle or extending a long stall.
      if (assisted && now - from > 100 && now - from <= 200) {
        const start = now - carry * 1000
        for (let i = 0; i + 1 < pending.length && pending[i].time < start; i++) {
          const down = pending[i]
          if (!down.down || down.time < now - 200) continue
          // Never join repeated corrections into a longer hold, including
          // when a driver switches between letter keys and arrows.
          const direction = tapDirection(down.code, car.u)
          if (direction === undefined || (typeof direction === 'number' ? car.rack * direction > 0 : braking)) continue
          // Lifting off during a turn leaves the steering tap intact.
          // Keep the lift at its original time, even if it was clipped.
          let end = i + 1
          if (typeof direction === 'number') {
            while (end < pending.length && !pending[end].down &&
              (pending[end].code === 'KeyW' || pending[end].code === 'ArrowUp')) end++
          }
          const up = pending[end]
          if (!up || up.down || down.code !== up.code || up.time > now) continue
          if (pending.some((e, j) => j > end && e.down && tapDirection(e.code, car.u) === direction)) continue
          const ticks = Math.floor((start - down.time + 1e-6) / (step * 1000))
          // Leave a completed release visible in the final fixed step.
          // Fractional carry means the next step can start before now.
          const last = start + (dt - step) * 1000
          if (up.time < last) up.time = Math.min(last, pending[end + 1]?.time ?? now, up.time + ticks * step * 1000)
        }
      }
      let changed = false, tapped = false
      while (carry >= step - 1e-12) {
        const start = now - carry * 1000
        let spaceDown = false
        while (pending.length && pending[0].time <= start + 1e-6) {
          const event = pending.shift()!
          if (event.code === 'Space') spaceDown = event.down
          if (event.down) keys.press(event.code)
          else keys.release(event.code)
          changed = true
        }
        const state = keys.read(car.u, step)
        const { steer, forward, reverse } = state
        // Only a sampled brake can flash the lamps. Ignore S used as reverse.
        if (!braking && state.braking && (spaceDown || (reverse && car.u > .1))) tapped = true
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
      return { changed, dt, braking, accelerating, brakeTap: tapped && !braking }
    }
  }
}
