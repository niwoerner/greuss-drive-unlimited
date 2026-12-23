import { expect, test } from 'bun:test'
import { engineTargets } from '../src/audio/engine.ts'

test('four-cylinder firing rate tracks the readout even while unloaded', () => {
  const coasting = engineTargets({rpm: 3600, load: 0, gear: '3'})
  const pulling = engineTargets({rpm: 3600, load: 1, gear: '3'})
  expect(coasting.cycle * 4).toBe(120)
  expect(pulling.cycle).toBe(coasting.cycle)
  for (const key of ['exhaust','cutoff','intake','air'] as const) {
    expect(pulling[key]).toBeGreaterThan(coasting[key])
  }
})

test('only forward gear transitions trigger the clutch, once per shift', () => {
  const data = {rpm: 3900, load: .15, gear: '2'}
  expect(engineTargets(data, '1').shift).toBeGreaterThan(0)
  expect(engineTargets(data, '3').shift).toBeGreaterThan(0)
  for (const previous of [undefined, 'R', '2', '4']) {
    expect(engineTargets(data, previous).shift).toBe(0)
  }
  expect(engineTargets({...data, gear: '1', rpm: 830}, '2').shift).toBe(0)
  expect(engineTargets({...data, gear: 'R'}, '1').shift).toBe(0)
})
