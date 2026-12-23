import type { Car } from '../sim/car.ts'

// Each strike gets short-lived sources so a second contact never resets a
// sounding oscillator or cuts off a decay. All times are on the audio clock.
function strike(ctx: BaseAudioContext, input: AudioNode, noise: AudioBuffer, hit: NonNullable<Car['impact']>) {
  const t = ctx.currentTime
  const force = Math.min(1, hit.speed / 15)
  const side = Math.abs(hit.right)
  function envelope(start: number, peak: number, duration: number) {
    const level = ctx.createGain()
    level.gain.setValueAtTime(0, start)
    level.gain.linearRampToValueAtTime(peak, start + .004)
    level.gain.exponentialRampToValueAtTime(.00001, start + duration)
    level.connect(input)
    return level
  }

  // Body flex followed by a shorter, higher panel vibration.
  function ring(start: number, hz: number, endHz: number, peak: number, duration: number) {
    const osc = ctx.createOscillator()
    osc.frequency.setValueAtTime(hz, start)
    osc.frequency.exponentialRampToValueAtTime(endHz, start + .09)
    osc.connect(envelope(start, peak, duration))
    osc.start(start)
    osc.stop(start + duration)
  }
  ring(t, 118 + 22*side, 48, .54*force, .39)
  ring(t + .017, 262 + 95*side, 203 + 62*side, .15*force, .24)

  // Harder contacts excite brighter, longer bursts of crumpling noise.
  const burst = ctx.createBufferSource()
  burst.buffer = noise
  const band = ctx.createBiquadFilter()
  band.type = 'bandpass'
  band.Q.value = .85
  band.frequency.setValueAtTime(620 + 1150*force, t)
  band.frequency.exponentialRampToValueAtTime(390, t + .14)
  const duration = .17 + .29*force
  burst.connect(band).connect(envelope(t, .7*force*force, duration))
  burst.start(t, (hit.tick % 120) / 120, duration)
}

export function cabin(ctx: BaseAudioContext, out: AudioNode, noise: AudioBuffer) {
  const input = ctx.createGain()
  const shell = ctx.createBiquadFilter()
  shell.type = 'highshelf'
  shell.frequency.value = 760
  shell.gain.value = 0
  const body = ctx.createBiquadFilter()
  body.type = 'peaking'
  body.frequency.value = 125
  body.Q.value = .85
  body.gain.value = 0
  input.connect(shell).connect(body).connect(out)

  let inside = false
  let last: Car['impact'] = null
  return {
    input,
    update({ impact, ticks }: Car, interior: boolean) {
      // Flat outside. Inside, keep the low body resonance while the
      // enclosure attenuates upper harmonics and road hiss.
      if (inside !== interior) {
        inside = interior
        const t = ctx.currentTime
        input.gain.setTargetAtTime(inside ? .76 : 1, t, .04)
        shell.gain.setTargetAtTime(inside ? -11 : 0, t, .04)
        body.gain.setTargetAtTime(inside ? 1.8 : 0, t, .04)
      }
      if (impact && impact !== last && ticks >= impact.tick && ticks - impact.tick <= 12) {
        strike(ctx, input, noise, impact)
      }
      last = impact
    }
  }
}
