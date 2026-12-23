import { cabin } from './audio/cabin.ts'
import { engine } from './audio/engine.ts'
import { road } from './audio/road.ts'
import type { Car } from './sim/car.ts'

// The single-track simulation models wheel torque directly. Infer revs and
// shift points for presentation without feeding torque changes back into it.
const ratios = [3.6, 2.19, 1.53, 1.15, .92, .76]
export function instruments() {
  let gear = 0, shift = 0, previous = -1
  return (car: Car, throttle: boolean, dt: number) => {
    const speed = Math.abs(car.u)
    if (!car.ticks || car.ticks < previous || speed < 1) {
      gear = 0
      shift = 0
    }
    previous = car.ticks
    const shaft = speed * 60 * 3.91 / (2*Math.PI*.327)
    shift = Math.max(0, shift - dt)
    if (shift === 0 && car.u > 0) {
      const current = shaft * ratios[gear]
      if (current > (throttle ? 6350 : 4700) && gear < ratios.length-1) {
        gear++
        shift = .19
      } else if (current < (throttle ? 2400 : 1700) && gear > 0) {
        gear--
        shift = .16
      }
    }
    const rpm = Math.max(throttle ? 1430 : 830, Math.min(7200, shaft*ratios[gear]))
    const load = Number(throttle) * (shift > .065 ? .15 : 1)
    return { rpm, load, gear: car.u < -.1 ? 'R' : String(gear+1) }
  }
}

type Readout = ReturnType<ReturnType<typeof instruments>>

// One seeded noise buffer feeds all voices. The cabin filters the whole
// mix, including impact tails that are still ringing when the view changes.
export function motor(ctx: BaseAudioContext) {
  const master = ctx.createGain()
  master.gain.value = .54
  master.connect(ctx.destination)
  const noise = ctx.createBuffer(1,ctx.sampleRate*5,ctx.sampleRate)
  const data = noise.getChannelData(0)
  for (let i=0, seed=7; i<data.length; i++) {
    seed = (Math.imul(seed,1664525)+1013904223) >>> 0
    data[i] = seed / 2147483648 - 1
  }
  const space = cabin(ctx, master, noise)
  const rev = engine(ctx, space.input, noise)
  const roll = road(ctx, space.input, noise)
  return (car: Car, data: Readout, interior: boolean) => {
    rev(data)
    roll(car)
    space.update(car, interior)
  }
}

// Construct only after a deliberate user gesture. Suspending the context
// also pauses its clock, so a hidden tab or the map never idles audibly.
export function previewSound() {
  let context: AudioContext | undefined
  let voice: ReturnType<typeof motor> | undefined
  let enabled = false
  let hidden = false
  function sync() {
    if (!context) return
    if (enabled && !hidden) void context.resume()
    else void context.suspend()
  }
  return {
    toggle() {
      if (!context) {
        context = new AudioContext()
        voice = motor(context)
      }
      enabled = !enabled
      sync()
      return enabled
    },
    suspend(value: boolean) {
      hidden = value
      sync()
    },
    update(car: Car, data: Readout, interior: boolean) {
      if (enabled && !hidden) voice?.(car,data,interior)
    }
  }
}
