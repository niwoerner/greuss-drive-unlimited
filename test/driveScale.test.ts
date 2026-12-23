import { expect, test } from 'bun:test'
import { driveScale } from '../src/driveScale.ts'

test('moving resolution ignores short stalls, responds to sustained load and restores parked detail', () => {
  const scale = driveScale()
  expect(scale(.1,true)).toBe(1)
  for (let i=0;i<60;i++) expect(scale(1/60,true)).toBe(1)
  for (let i=0;i<160;i++) scale(1/30,true)
  expect(scale(.03,true)).toBe(.68)
  for (let i=0;i<110;i++) scale(1/60,true)
  expect(scale(.016,true)).toBeGreaterThan(.68)
  for (let i=0;i<30;i++) scale(1/60,false)
  expect(scale(0,false)).toBe(1)
})

test('a stopped respawn restores native resolution on its only frame', () => {
  const scale = driveScale()
  for (let i=0;i<60;i++) scale(1/30,true)
  expect(scale(.03,true)).toBeLessThan(1)
  expect(scale(0,false,true)).toBe(1)
  expect(scale(.03,true)).toBe(1)
})
