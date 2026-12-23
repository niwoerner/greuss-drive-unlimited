import { expect, test } from 'bun:test'
import { cabin } from '../src/audio/cabin.ts'
import type { Car } from '../src/sim/car.ts'

// Inspect scheduling without an audio device. The browser render checks
// the actual waveforms and headroom.
function fixture() {
  const starts: number[] = [], stops: number[] = []
  const targets: number[][] = [], levels: number[][] = []
  function param() {
    return {
      value: 0,
      setTargetAtTime(...args: number[]) { targets.push(args) },
      setValueAtTime() {},
      linearRampToValueAtTime(...args: number[]) { levels.push(args) },
      exponentialRampToValueAtTime() {}
    }
  }
  function node() {
    return {
      gain: param(), frequency: param(), Q: param(),
      connect(to: AudioNode) { return to },
      start(time: number) { starts.push(time) },
      stop(time: number) { stops.push(time) }
    }
  }
  const clock = {
    currentTime: 2, createGain: node, createBiquadFilter: node,
    createBufferSource: node, createOscillator: node
  }
  const { update } = cabin(clock as unknown as BaseAudioContext, {} as AudioNode, {} as AudioBuffer)
  const car = { ticks: 120, impact: { tick: 119, speed: 15, forward: -1, right: 0 } } as Car
  return { update, clock, car, starts, stops, targets, levels }
}

test('interior changes ease once per transition, restoring a flat exterior', () => {
  const { car, update, targets, clock } = fixture()
  car.impact = null
  update(car, false)
  expect(targets).toHaveLength(0)
  update(car, true)
  update(car, true)
  expect(targets).toHaveLength(3)
  expect(targets[0][0]).toBeLessThan(1)
  expect(targets[1][0]).toBeLessThan(0)
  expect(targets[2][0]).toBeGreaterThan(0)
  clock.currentTime = 3
  update(car, false)
  expect(targets.slice(3).map(([v]) => v)).toEqual([1,0,0])
  for (const [,time,tau] of targets.slice(3)) {
    expect(time).toBe(3)
    expect(tau).toBeGreaterThan(0)
  }
})

test('fresh strikes attack once, decay independently and ignore stale contacts', () => {
  const { car, update, clock, starts, stops, levels } = fixture()
  update(car, false)
  update(car, false)
  expect(starts).toHaveLength(3)
  for (const [,time] of levels) expect(time).toBeGreaterThan(clock.currentTime)
  car.ticks += 13
  car.impact = { ...car.impact! }
  update(car, false)
  expect(starts).toHaveLength(3)
  clock.currentTime += .11
  car.impact = { ...car.impact, tick: car.ticks, speed: 4 }
  update(car, false)
  expect(starts).toHaveLength(6)
  expect(stops[0]).toBeGreaterThan(starts[3])
  expect(levels[3][0]).toBeLessThan(levels[0][0])
})
