import { test, expect } from 'bun:test'
import { readEvidence } from './architecture'
import { inSlice } from './capture-view'
import type { SurveyBuilding, Facade } from './geo'
import type { Review } from './model'
import type { GameLayout } from './qa-layout'

if (process.env.SURVEY_INTEGRATION === '1') {
  test('each manual finding points to exactly one credited photographic observation and a capturable wall', async () => {
    const read = (file: string) => Bun.file('data/survey/' + file + '.json').json()
    const buildings: SurveyBuilding[] = await read('buildings')
    const facades: Facade[] = await read('facades')
    const { worldHash } = await read('qa')
    const review: Review = await read('comparisons')
    const masks: GameLayout = await read('game-openings')
    expect(review.rendererRevision).toMatch(/^[a-f0-9]{40}$/)
    expect(masks.rendererRevision).toBe(review.rendererRevision)
    expect(masks.worldHash).toBe(worldHash)
    expect(review.worldHash).toBe(worldHash)
    const game = new Set(buildings.filter(b => b.inWorld).map(b => b.id))
    const views = new Map(facades.filter(f => game.has(f.buildingId)).map(f => [f.id, f]))
    const groups = readEvidence()
    const sources = new Set(groups.flatMap(g => Object.keys(g.sources)))
    const evidence = groups.flatMap(g => g.observations)
    const checked = new Set<string>()
    for (const c of review.comparisons) {
      const key = JSON.stringify([c.facadeId, c.source, c.attribute])
      expect(checked.has(key), key).toBeFalse()
      checked.add(key)
      const view = views.get(c.facadeId)
      expect(view && inSlice(view.camera.x, view.camera.z), key).toBeTrue()
      expect(sources.has(c.source), key).toBeTrue()
      const rows = evidence.filter(o => o.source === c.source && o.attribute === c.attribute && o.facadeId === c.facadeId)
      expect(rows, key).toHaveLength(1)
      expect(typeof rows[0].value, key).toBe('string')
      expect(rows[0].confidence === 'low' ? ['low'] : ['low','medium'], key).toContain(c.confidence)
      expect(c.game.trim().length, key).toBeGreaterThan(0)
    }
    for (const [id, wall] of Object.entries(masks.facades)) {
      const f = views.get(id)
      expect(f, id).toBeDefined()
      for (const box of wall.openings) {
        expect(Object.values(box).every(Number.isFinite), id).toBeTrue()
        expect(box.centerM >= 0 && box.centerM <= f!.widthM + 0.001, id).toBeTrue()
        expect(box.widthM > 0 && box.heightM > 0, id).toBeTrue()
      }
    }
  })
}
