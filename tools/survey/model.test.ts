import { test, expect } from 'bun:test'
import type { Architecture } from './architecture'
import type { SurveyWall } from './architecture-photo'
import type { SurveyBuilding } from './geo'
import { modelling, placement, type Opening } from './model'
import type { SurveyQA } from './qa'

const b = { ground: 12, footprint: [[1, 0], [5, 0], [5, 3], [1, 3]] }
const f = {
  id: 'A-0', buildingId: 'A', widthM: 4, start: [1, 0], end: [5, 0],
  profile: [0, 1, 2, 3, 4].map(uM => ({ uM, terrainY: 12.1, topY: 18 }))
}
const o = {
  facadeId: f.id, attribute: 'window', source: 'test', confidence: 'low' as const,
  value: { centerM: 1, heightAboveGroundM: 2, widthM: 1, heightM: 1.6, uncertaintyM: 0.3 }
}

test('wall winding changes local offset direction, preserves point and exterior normal', () => {
  const opening = placement(b, f, o)
  expect(opening.center).toEqual([2, 14, 0])
  expect(opening.normal).toEqual([0, 0, -1])
  const reversed = placement({ ...b, footprint: b.footprint.toReversed() },
    { ...f, start: f.end, end: f.start }, { ...o, value: { ...o.value, centerM: 3 } })
  expect(reversed.center).toEqual(opening.center)
  expect(reversed.normal).toEqual(opening.normal)
  expect(opening.reviewGround).toBe(false)
  expect(placement(b, f, { ...o, value: { ...o.value, heightAboveGroundM: 0.5 } }).reviewGround).toBe(true)
})

if (process.env.SURVEY_INTEGRATION === '1') {
  test('every shell, comparison and measured opening round-trips into modelling instructions', async () => {
    const read = (file: string) => Bun.file('data/survey/' + file + '.json').json()
    const buildings: (SurveyBuilding & {architecture: Architecture, qa: SurveyQA})[] = await read('buildings')
    const walls: SurveyWall[] = await read('facades')
    const instructions = modelling(buildings, walls, await read('comparisons'))
    const saved = await read('modelling')
    expect(Object.keys(instructions)).toHaveLength(buildings.length)
    const byId = new Map(walls.map(w => [w.id, w]))
    let count = 0
    for (const [id, model] of Object.entries(instructions)) {
      expect(JSON.stringify(model)).toBe(JSON.stringify(saved[id]))
      for (const action of model.actions) {
        if ((action as Opening).op !== 'preview-opening') continue
        const { center, normal, facadeId, sizeM } = action as Opening
        const wall = byId.get(facadeId)!
        expect(wall.buildingId).toBe(id)
        expect(Math.hypot(...normal)).toBeCloseTo(1, 5)
        expect(Math.abs((center[0] - wall.start[0]) * normal[0] + (center[2] - wall.start[1]) * normal[2])).toBeLessThan(0.001)
        expect(sizeM.every(v => v > 0)).toBe(true)
        count++
      }
    }
    expect(count).toBeGreaterThan(0)
  })
}
