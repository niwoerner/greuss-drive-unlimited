import { expect, test } from 'bun:test'
import { attachObservations, readEvidence, type Architecture } from './architecture'
import type { SurveyWall } from './architecture-photo'
import type { Entry } from './coverage'

if (process.env.SURVEY_INTEGRATION === '1') {
  test('all credited frames are used and repeated references agree on attribution', () => {
    const credits = new Map<string, string>()
    for (const {sources, observations} of readEvidence()) {
      const used = new Set(observations.map(o => o.source))
      expect([...used].sort()).toEqual(Object.keys(sources).sort())
      for (const [id, source] of Object.entries(sources)) {
        const {author, date, license, url, kind} = source
        if (!url) {
          expect(kind, id).toBe('owner')
          continue
        }
        const key = kind === 'mapillary' ? 'mapillary/' + new URL(url).searchParams.get('pKey') : url
        const credit = JSON.stringify([author, date, license])
        if (credits.has(key)) expect(credits.get(key), id).toBe(credit)
        credits.set(key, credit)
      }
    }
  })

  test('image controls face the exterior of each footprint', async () => {
    const rows: Entry[] = await Bun.file('data/survey/buildings.json').json()
    const signs = new Map(rows.map(b => [b.id, Math.sign(b.footprint.reduce((sum, [x,z], i, ring) => {
      const [a,c] = ring[(i+1) % ring.length]
      return sum + x*c - z*a
    }, 0))]))
    // For positive footprint winding, looking at the exterior reverses
    // horizontal station. Image y also increases downwards, preserving sign.
    for (const o of readEvidence().flatMap(e => e.observations)) {
      if (!o.controls) continue
      const [a,b,c] = o.controls
      const orientation = (i: number) => Math.sign(
        (b[i]-a[i]) * (c[i+1]-a[i+1]) - (c[i]-a[i]) * (b[i+1]-a[i+1]))
      expect(orientation(0) * orientation(2), o.facadeId).toBe(signs.get(o.facadeId.split('-')[0])!)
    }
  })

  test('every photo measurement and OSM entrance regenerates from the evidence', async () => {
    const rows: Entry[] = await Bun.file('data/survey/buildings.json').json()
    const walls: SurveyWall[] = await Bun.file('data/survey/facades.json').json()
    const extracted: Record<string, Architecture> = Object.fromEntries(rows.map(b =>
      [b.id, { ...b.architecture, observations: [] }]))
    attachObservations(extracted, rows, walls)
    for (const b of rows) {
      expect(extracted[b.id].observations, b.id).toEqual(b.architecture.observations)
    }
  })
}
