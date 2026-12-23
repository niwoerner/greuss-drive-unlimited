import { expect, test } from 'bun:test'
import { roadLevels } from '../src/audio/road.ts'

const cruise = { u: 16, v: 0, r: 0, delta: 0, ax: 0, grip: 1 }

test('quiet at rest, rolling in either direction, bounded at high speed', () => {
  const parked = roadLevels({ ...cruise, u: 0, ax: -14, grip: .57, delta: .6 })
  expect([parked.rumble, parked.tread, parked.scuff, parked.squeal]).toEqual([0, 0, 0, 0])
  expect(roadLevels({ ...cruise, u: -16 })).toEqual(roadLevels(cruise))
  expect(roadLevels({ ...cruise, u: 30 })).toEqual(roadLevels({ ...cruise, u: 65 }))
  expect(roadLevels(cruise).tread).toBeGreaterThan(roadLevels({ ...cruise, u: 4 }).tread)
})

test('rough surfaces trade rubber squeal for rumble and scuff', () => {
  const skid = { ...cruise, v: 4 }
  const asphalt = roadLevels(skid)
  const setts = roadLevels({ ...skid, grip: .89 })
  const verge = roadLevels({ ...skid, grip: .57 })
  expect(verge.rumble).toBeGreaterThan(setts.rumble)
  expect(setts.rumble).toBeGreaterThan(asphalt.rumble)
  expect(verge.scuff).toBeGreaterThan(asphalt.scuff)
  expect(verge.squeal).toBeLessThan(asphalt.squeal * .2)
})

test('front scrub, rear slides and hard braking are audible without squeal while parking', () => {
  expect(roadLevels(cruise).scrub).toBe(0)
  expect(roadLevels({ ...cruise, delta: .14 }).scrub).toBeGreaterThan(0)
  expect(roadLevels({ ...cruise, v: -3, delta: -.18 }).scrub).toBe(1)
  expect(roadLevels({ ...cruise, ax: -11 }).scrub).toBeGreaterThan(0)
  expect(roadLevels({ ...cruise, u: -2, delta: .6, ax: 12 }).scrub).toBe(0)
})
