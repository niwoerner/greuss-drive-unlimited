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

// All sound is generated locally. A periodic firing pulse, intake harmonics
// and filtered noise follow the car, with a separate envelope for impacts.
export function motor(ctx: BaseAudioContext) {
  const master = ctx.createGain()
  master.gain.value = .38
  master.connect(ctx.destination)
  const noise = ctx.createBuffer(1,ctx.sampleRate*2,ctx.sampleRate)
  const data = noise.getChannelData(0)
  for (let i=0, seed=7; i<data.length; i++) {
    seed = (Math.imul(seed,1664525)+1013904223) >>> 0
    data[i] = seed / 2147483648 - 1
  }
  function channel(hz: number, q: number, wave?: number[]) {
    const filter = ctx.createBiquadFilter()
    filter.type = wave ? 'lowpass' : 'bandpass'
    filter.frequency.value = hz
    filter.Q.value = q
    const gain = ctx.createGain()
    gain.gain.value = 0
    filter.connect(gain).connect(master)
    if (!wave) {
      const source = ctx.createBufferSource()
      source.buffer = noise
      source.loop = true
      source.connect(filter)
      source.start()
      return { level: gain.gain, cutoff: filter.frequency }
    }
    const osc = ctx.createOscillator()
    osc.setPeriodicWave(ctx.createPeriodicWave(new Float32Array(wave.length),Float32Array.from(wave)))
    osc.frequency.value = 28
    osc.connect(filter)
    osc.start()
    return { level: gain.gain, cutoff: filter.frequency, frequency: osc.frequency }
  }
  const exhaust = channel(420,.5,[0,.82,.39,.18,.23,.09,.04,.14,.08])
  const intake = channel(900,.7,[0,.07,.5,.16,.3,.28,.19,.22,.07,.16,.11,.08,.04])
  const road = channel(550,.62)
  const tyres = channel(1750,4)
  const crunch = channel(860,.72)
  const thump = channel(115,.65,[0,1,.31,.14])
  let last: Car['impact'] = null
  return (car: Car, {rpm,load}: Readout, interior: boolean) => {
    const t = ctx.currentTime
    const speed = Math.min(1,Math.hypot(car.u,car.v)/29)
    const slip = Math.min(1,Math.max(0,Math.abs(car.v-1.4*car.r)-.42)*.7)
    const rough = 1 - car.grip
    const firing = rpm/30
    function ease(param: AudioParam, value: number, tau = .055) {
      param.setTargetAtTime(value,t,tau)
    }
    ease(exhaust.frequency!,firing)
    ease(exhaust.cutoff, 220 + load*700 + 3*firing)
    ease(exhaust.level,(interior ? .26 : .32)*(.35+load*.65))
    ease(intake.frequency!,firing*.5)
    ease(intake.level,(interior ? .14 : .21)*(.19+load*.81))
    ease(intake.cutoff, 560 + 7*firing)
    ease(road.level, Math.sqrt(speed)*(.19+.65*rough))
    ease(road.cutoff, 420+speed*550-360*rough)
    ease(tyres.level, speed*slip*.65)
    ease(tyres.cutoff, 1570+340*slip)
    if (car.impact && car.impact !== last && car.ticks - car.impact.tick <= 12) {
      const hit = Math.min(1,car.impact.speed/14)
      thump.frequency!.setValueAtTime(103,t)
      thump.frequency!.exponentialRampToValueAtTime(42,t+.13)
      for (const [param,level,duration] of [[thump.level,.8,.24],[crunch.level,1.3,.34]] as const) {
        param.cancelScheduledValues(t)
        param.setValueAtTime(hit*level,t)
        param.exponentialRampToValueAtTime(.0001,t+duration)
      }
    }
    last = car.impact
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
