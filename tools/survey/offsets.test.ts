import { expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { fieldMap, type FieldWall } from './field'
import { coverage, type Entry } from './coverage'
import { compareCentres, offsets } from './offsets'

const point = (centerM: number, uncertaintyM = 0.6) => ({centerM, heightAboveGroundM: 2, uncertaintyM})

test('one nominal centre cannot explain two windows in one photo', () => {
  const pair = compareCentres([point(1), point(2)], [point(1.5)])
  expect(pair.compatiblePairs).toBe(1)
  expect(pair.nearest.map(n => n?.alongM)).toEqual([-0.5, 0.5])
})

test('a flexible measurement yields to a more constrained neighbour', () => {
  const pair = compareCentres([point(1.4), point(1)], [point(1), point(2)])
  expect(pair.compatiblePairs).toBe(2)
  expect(compareCentres([point(1)], [])).toEqual({nearest: [null], compatiblePairs: null})
  const far = compareCentres([point(1)], [{centerM: 1, heightAboveGroundM: 1}])
  expect(far.nearest[0]).toEqual({maskIndex: 0, distanceM: 1, alongM: 0, upM: 1, beyondUncertainty: true})
})

if (process.env.SURVEY_INTEGRATION) test('committed coverage and offsets account for the complete inventory', () => {
  const read = (file: string) => JSON.parse(readFileSync('data/survey/' + file + '.json', 'utf8'))
  const rows: Entry[] = read('buildings'), review = read('comparisons')
  const report = coverage(rows, read('facades'), review)
  expect(read('coverage')).toEqual(report)
  const audit = offsets(rows, read('game-openings'), review)
  expect(read('offsets')).toEqual(audit)
  expect(audit.summary.measured).toBe(report.all.calibratedOpenings)
  expect(report.all.differences).toBe(review.comparisons.length)
  expect(report.all.assignedAddress).toBe(Object.values(report.byAddressStreet).reduce((n, r) => n + r.structures, 0))
  const walls: FieldWall[] = read('facades')
  const map = fieldMap(rows, walls, report.needsPhoto)
  const saved = JSON.parse(readFileSync('data/survey/needs-photo.geojson', 'utf8'))
  expect(saved).toEqual(map)
  expect(map.features.map(f => f.id)).toEqual(report.needsPhoto)
  const lookup = new Map(walls.map(f => [f.id, f]))
  for (const {id, geometry, properties: p} of map.features) {
    const wall = lookup.get(p.facadeId)!
    expect(wall.buildingId).toBe(id)
    expect(geometry.coordinates).toEqual([wall.camera.lon, wall.camera.lat])
    if (!p.checkPosition) {
      expect(wall.status).not.toBe('blocked')
      expect(wall.sightlines.nearWallM).toBeNull()
      expect(p.clearSurfaceFraction ?? 0).toBeGreaterThan(0)
    }
  }
  const queue = new Set(report.needsPhoto)
  expect(queue.size).toBe(report.needsPhoto.length)
  expect(rows.filter(b => queue.has(b.id) && b.architecture.lod2.value.functionClass === 'residential').length)
    .toBe(report.all.residential - report.all.residentialWithPhotos)
})
