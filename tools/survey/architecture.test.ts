import { expect, test } from 'bun:test'
import { roofPlane, shellProvenance } from './architecture'
import { insideRoof, sampleRoof } from './architecture-colour'
import { overlap, matchOsm } from './architecture-osm'
import { photoObservation, rectify, validateOpening, validatePhotoSource, wallTransform } from './architecture-photo'

const square = [[0, 0], [4, 0], [4, 4], [0, 4]]
const notch = [[0, 0], [4, 0], [4, 2], [2, 2], [2, 4], [0, 4]]
const tile = (id: string, x: number, colour: number[]) => ({
  id, x, z: 0, width: 10, height: 20, rgb: new Uint8Array(Array(200).fill(colour).flat()),
})

test('shell confidence distinguishes laser heights, rule-based roofs and unknown methods', () => {
  const source = (roof: string, method: string) => shellProvenance('1000', '1100', roof, method)
  expect(source('1000', '2000').confidence).toBe('high')
  expect(source('1000', '3100').confidence).toBe('low')
  expect(source('6000', '9999').confidence).toBe('medium')
  expect(source('6000', '9999').survey.method).toBe('9999')
})

test('roof pitch and downhill azimuth are independent of winding', () => {
  const east = [[0, 2, 0], [2, 0, 0], [2, 0, 3], [0, 2, 3]]
  const expected = {pitchDeg: 45, downhillDeg: 90, areaM2: 8.485}
  expect(roofPlane(east)).toEqual(expected)
  expect(roofPlane(east.toReversed())).toEqual(expected)
  expect(roofPlane(square.map(([x, z]) => [x, 2, z]))).toEqual({areaM2: 16, pitchDeg: 0})
  expect(() => roofPlane([])).toThrow()
})

test('DOP sampling spans seams and rejects incomplete, vegetated and dark footprints', () => {
  const a = tile('a', 0, [180, 90, 50]), b = tile('b', 2, [180, 90, 50])
  expect(sampleRoof([a, b], square)).toEqual({
    source: 'a+b', confidence: 'low', value: {hex: '#b45a32', samples: 144, interior: 144, spread: 0},
  })
  expect(sampleRoof([a], square)).toBeUndefined()
  for (const colour of [[30, 95, 10], [10, 10, 10], [255, 255, 255]])
    expect(sampleRoof([tile('a', 0, colour), tile('b', 2, colour)], square)).toBeUndefined()
  expect(insideRoof(notch, 1, 1)).toBe(true)
  expect(insideRoof(notch, 3, 3)).toBe(false)
  expect(insideRoof(notch, 1.5, 1.5)).toBe(false)
})

test('OSM matching handles concavity and refuses ambiguous, weak or reused footprints', () => {
  expect(overlap(square, notch.toReversed())).toBeCloseTo(0.75)
  expect(overlap(square, square.map(([x, z]) => [x + 2, z]))).toBeCloseTo(1 / 3)
  const way = {id: 42, tags: {building: 'house'}, footprint: notch, entrances: []}
  const house = {id: 'A', footprint: square}
  expect(matchOsm([house], [way]).get('A')?.iou).toBe(0.75)
  expect(matchOsm([house], [way, {...way, id: 43}]).size).toBe(0)
  expect(matchOsm([house, {...house, id: 'B'}], [way]).size).toBe(0)
})

const controls = [[0, 0, 4, 4], [200, 0, 0, 4], [300, 200, 0, 0], [0, 200, 4, 0]]
const corners = [[55, 40], [110, 40], [125, 100], [62.5, 100]]
const facade = {
  id: 'A-1', buildingId: 'A', start: [0, 0], end: [4, 0], widthM: 4,
  profile: [0, 1, 2, 3, 4].map(uM => ({uM, topY: uM === 2 ? 13 : 15, terrainY: 10})),
}

test('photo control points rectify a reversed wall and a perspective-distorted opening', () => {
  const project = wallTransform(controls)
  for (const p of controls) {
    expect(project(p)[0]).toBeCloseTo(p[2])
    expect(project(p)[1]).toBeCloseTo(p[3])
  }
  expect(rectify(controls, corners)).toEqual({centerM: 2.5, widthM: 1, heightM: 1.31, heightAboveGroundM: 2.25})
  expect(() => wallTransform(controls.map(p => [0, 0, ...p.slice(2)]))).toThrow()
  expect(() => rectify(controls, corners.slice(0, 3))).toThrow()
})

test('four points from an independent pinhole camera recover a known metric rectangle', () => {
  // 800 px focal length. Yaw the wall around its left edge so depth varies with u.
  function photograph([u, v]: number[]) {
    const magnification = 800 / (8 + 0.6 * u)
    return [640 + magnification * (2 - 0.8 * u), 360 + magnification * (1.5 - v)]
  }
  const control = [[0, 0], [4, 0], [4, 4], [0, 4]].map(p => [...photograph(p), ...p])
  const opening = [[1.1, 0.7], [2.4, 0.7], [2.4, 2.3], [1.1, 2.3]].map(photograph)
  expect(rectify(control, opening)).toEqual({centerM: 1.75, widthM: 1.3, heightM: 1.6, heightAboveGroundM: 1.5})
})

test('opening checks include interior roof breaks and refuse missing height data', () => {
  const box = {centerM: 2, widthM: 2, heightM: 1, heightAboveGroundM: 2}
  validateOpening(box, facade, 10)
  expect(() => validateOpening({...box, heightAboveGroundM: 3}, facade, 10)).toThrow()
  expect(() => validateOpening({...box, centerM: 0.9}, facade, 10)).toThrow()
  expect(() => validateOpening(box, {...facade, profile: facade.profile.map(p => ({...p, topY: null}))}, 10)).toThrow()
  expect(() => photoObservation({
    facadeId: 'A-1', attribute: 'window', confidence: 'low', source: 'owner', value: {}, controls, corners,
  }, facade, 10)).toThrow()
})

test('media references require provenance, valid dates and approved hosts', () => {
  const source = {kind: 'owner' as const, date: '2024-02-29', author: 'Owner', license: 'CC BY 4.0'}
  validatePhotoSource(source)
  expect(() => validatePhotoSource({...source, date: '2023-02-29'})).toThrow()
  expect(() => validatePhotoSource({...source, license: ''})).toThrow()
  expect(() => validatePhotoSource({...source, frameSeconds: -2})).toThrow()
  expect(() => validatePhotoSource({...source, kind: 'commons', url: 'https://www.google.com/maps/'})).toThrow()
})
