import { expect, test } from 'bun:test'
import { drivingKeys } from '../src/keyboard.ts'

test('overlapping direction keys switch immediately and resume in order', () => {
  const keys = drivingKeys()
  for (const [code, dir] of [['KeyD',1],['ArrowLeft',-1],['ArrowRight',1]] as const) {
    keys.press(code)
    expect(keys.read(8,.01).steer).toBe(dir)
  }
  keys.release('ArrowRight')
  expect(keys.read(8,.01).steer).toBe(-1)
  keys.clear()
  expect(keys.read(8,.01).steer).toBe(0)
})

test('S brakes first, then holds at rest before reversing unless pressed again', () => {
  for (const fps of [10,30,60,120]) {
    const keys = drivingKeys()
    keys.press('KeyS')
    expect(keys.read(8,1/fps).braking).toBe(true)
    for (let i=0; i<.3*fps; i++) expect(keys.read(0,1/fps).braking).toBe(true)
    expect(keys.read(0,1/fps).braking).toBe(false)
    keys.read(8,1/fps)
    keys.release('KeyS')
    keys.press('ArrowDown')
    expect(keys.read(0,1/fps).accelerating).toBe(true)
    keys.press('Space')
    expect(keys.read(-2,1/fps).braking).toBe(true)
  }
})
