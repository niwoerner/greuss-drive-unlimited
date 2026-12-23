type Readout = { rpm: number, load: number, gear: string }

// One cycle spans two crank revolutions. Four uneven pulses keep the
// firing order dominant while leaving some half-order rumble at idle.
export function engineTargets({ rpm, load, gear }: Readout, previous?: string) {
  const rev = rpm / 7200
  const change = Number(gear) - Number(previous)
  return {
    cycle: rpm / 120,
    exhaust: .095 + .17*load + .035*rev,
    cutoff: 230 + rpm*.088 + 790*load,
    intake: .016 + (.055 + .11*rev)*load,
    air: .028 + load*(.1 + .26*rev),
    // A reset can jump several gears. Reverse has no inferred shifts.
    shift: Math.abs(change) === 1 && rpm > 1430 ? (change > 0 ? .8 : .58) : 0
  }
}

export function engine(ctx: BaseAudioContext, out: AudioNode, noise: AudioBuffer) {
  const air = ctx.createBufferSource()
  air.buffer = noise
  air.loop = true
  air.start()

  function band(source: AudioNode, hz: number, q: number, type: BiquadFilterType = 'bandpass') {
    const filter = ctx.createBiquadFilter()
    filter.type = type
    filter.frequency.value = hz
    filter.Q.value = q
    const gain = ctx.createGain()
    gain.gain.value = 0
    source.connect(filter).connect(gain).connect(out)
    return { level: gain.gain, cutoff: filter.frequency }
  }

  // Slow, seeded combustion irregularity shared by both harmonic layers.
  const flutter = ctx.createBiquadFilter()
  flutter.frequency.value = 13
  const cents = ctx.createGain()
  cents.gain.value = 260
  air.connect(flutter).connect(cents)
  function pulse(partials: number[]) {
    const osc = ctx.createOscillator()
    osc.setPeriodicWave(ctx.createPeriodicWave(new Float32Array(partials.length), Float32Array.from(partials)))
    osc.frequency.value = 830/120
    cents.connect(osc.detune)
    osc.start()
    return osc
  }
  const pipe = pulse([0,.09,.38,.12,1,.07,.17,.1,.51,0,.12,0,.29,0,.08,0,.23,0,0,0,.12])
  const inlet = pulse([0,0,.08,0,.15,0,.12,0,.41,0,.16,0,.48,0,.17,0,.35,0,0,0,.27,0,0,0,.19])
  const exhaust = band(pipe,300,-2,'lowpass')
  const intake = band(inlet,820,1.3)
  const breath = band(air,1200,.9)
  const clutch = band(air,165,1.1)

  let previous: string | undefined
  return (data: Readout) => {
    const t = ctx.currentTime
    const target = engineTargets(data,previous)
    previous = data.gear
    for (const osc of [pipe,inlet]) osc.frequency.setTargetAtTime(target.cycle,t,.043)
    exhaust.cutoff.setTargetAtTime(target.cutoff,t,.035)
    exhaust.level.setTargetAtTime(target.exhaust,t,.024)
    intake.level.setTargetAtTime(target.intake,t,.032)
    breath.level.setTargetAtTime(target.air,t,.04)
    if (target.shift) {
      // Short mechanical knock. Its attack and release run on the audio
      // clock even when an entire shift falls between two render frames.
      clutch.level.setTargetAtTime(target.shift,t,.003)
      clutch.level.setTargetAtTime(0,t+.009,.027)
    }
  }
}
