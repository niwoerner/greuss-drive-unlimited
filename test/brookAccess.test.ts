import { expect, test } from 'bun:test'
import { crossesBrook } from '../src/brookAccess.ts'

test('two projected driveways cross the open Ziegelbach west of Raiffeisenstraße', () => {
  // LoD2 wall midpoints and lane intersections, to the nearest cm.
  expect(crossesBrook(41.10, 173.36, 40.65, 167.63)).toBe(true)
  expect(crossesBrook(31.97, 176.33, 31.44, 169.60)).toBe(true)
})

test('retain same-bank entrances and crossings beyond this open reach', () => {
  expect(crossesBrook(33.12, 154.82, 35.38, 165.33)).toBe(false)
  expect(crossesBrook(47.99, 174.42, 50.22, 174.72)).toBe(false)
  expect(crossesBrook(52.5, 173, 52.5, 166)).toBe(false)
  expect(crossesBrook(41.10, 173.36, 41.10, 171.5)).toBe(false)
  expect(crossesBrook(41.10, 173.36, 41.10, 173.36)).toBe(false)
})
