import { defaultParams, type Car } from '../sim/car.ts'

const unit = (value: number) => Math.max(0, Math.min(1, value))

export function roadLevels({ u, v, r, delta, ax, grip }: Pick<Car, 'u' | 'v' | 'r' | 'delta' | 'ax' | 'grip'>) {
  const speed = Math.hypot(u, v)
  const roll = Math.sqrt(unit(speed / 30))
  // The surface sampler blends four contacts from asphalt (1) to verge (.57).
  const rough = unit((1 - grip) / .43)

  // Velocity across each axle's tread. The front wheels turn with the rack.
  const front = (v + defaultParams.cgToFront * r) * Math.cos(delta) - u * Math.sin(delta)
  const rear = v - defaultParams.cgToRear * r
  const slide = unit((Math.max(Math.abs(front), Math.abs(rear)) - .38) / 2.4)
  // Assisted steering carries little sideslip. Include sustained cornering
  // and hard braking as cues, fading both out at parking speeds.
  const corner = unit((Math.abs(u * r) - 5) / 6)
  const brake = unit((-Math.sign(u) * ax - 6) / 6)
  const scrub = unit((speed - 2) / 10) * Math.max(slide, .6 * corner, .7 * brake)

  return {
    rumble: roll * (.49 + .54 * rough),
    tread: roll * (.16 + .14 * rough),
    scuff: scrub * (.36 + .23 * rough),
    squeal: scrub ** 2 * 2.45 * (1 - .86 * rough),
    roll, rough, scrub
  }
}

export function road(ctx: BaseAudioContext, out: AudioNode, noise: AudioBuffer) {
  const top = ctx.createBiquadFilter()
  top.type = 'lowpass'
  top.frequency.value = 3200
  top.connect(out)

  function band(q: number, offset: number) {
    const source = ctx.createBufferSource()
    source.buffer = noise
    source.loop = true
    const filter = ctx.createBiquadFilter()
    filter.type = 'bandpass'
    filter.Q.value = q
    const gain = ctx.createGain()
    gain.gain.value = 0
    source.connect(filter).connect(gain).connect(top)
    source.start(0, noise.duration * offset)
    return (t: number, hz: number, level: number) => {
      filter.frequency.setTargetAtTime(hz, t, .055)
      gain.gain.setTargetAtTime(level, t, .035)
    }
  }

  // Read different parts of the seeded loop so the resonances don't cancel.
  const rumble = band(.95, .11)
  const tread = band(1.1, .32)
  const scuff = band(2.4, .58)
  const squeal = band(16, .79)
  return (car: Car) => {
    const t = ctx.currentTime
    const levels = roadLevels(car)
    const { roll, rough, scrub } = levels
    rumble(t, 110 + 160 * roll - 45 * rough, levels.rumble)
    tread(t, 450 + 680 * roll - 310 * rough, levels.tread)
    scuff(t, 1050 + 500 * scrub - 510 * rough, levels.scuff)
    squeal(t, 820 + 340 * scrub + 220 * roll, levels.squeal)
  }
}
