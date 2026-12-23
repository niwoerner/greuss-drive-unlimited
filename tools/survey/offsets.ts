import { readFileSync, renameSync, writeFileSync } from 'node:fs'
import { openingAttributes } from './architecture-photo'
import type { Entry } from './coverage'
import type { GameLayout, Mask } from './qa-layout'

type Position = Pick<Mask, 'centerM' | 'heightAboveGroundM'>
type Measurement = Position & { uncertaintyM: number }
const round = (d: number) => +d.toFixed(3)

// A single photo can show two nearby windows where the shader has only one.
// Assign at most one measurement to each synthetic centre within tolerance.
// Different images may show the same window and are evaluated independently.
export function compareCentres(measured: Measurement[], game: Position[]) {
  const edges = measured.map(o => game.map((m, index) => {
    const du = o.centerM - m.centerM
    const dh = o.heightAboveGroundM - m.heightAboveGroundM
    return { index, du, dh, distance: Math.hypot(du, dh) }
  }).sort((a, b) => a.distance - b.distance || a.index - b.index))
  const owner = new Map<number, number>()
  // Augmenting paths maximize the number of compatible pairs. Correspondence
  // is ambiguous when several candidates fit, so only report the group bound.
  function assign(i: number, visited: Set<number>): boolean {
    for (const {index, distance} of edges[i]) {
      if (distance > measured[i].uncertaintyM + 1e-9) break
      if (visited.has(index)) continue
      visited.add(index)
      const other = owner.get(index)
      if (other !== undefined && !assign(other, visited)) continue
      owner.set(index, i)
      return true
    }
    return false
  }
  measured.forEach((_, i) => assign(i, new Set()))
  const nearest = edges.map(([e], i) => e ? {
    maskIndex: e.index, distanceM: round(e.distance), alongM: round(e.du), upM: round(e.dh),
    beyondUncertainty: e.distance > measured[i].uncertaintyM + 1e-9
  } : null)
  return { nearest, compatiblePairs: game.length ? owner.size : null }
}

export function offsets(rows: Entry[], game: GameLayout, review: {worldHash: string, rendererRevision: string}) {
  if (game.worldHash !== review.worldHash || game.rendererRevision !== review.rendererRevision)
    throw Error('Game layout and comparison revisions differ')
  const groups = rows.flatMap(b => {
    const openings = b.architecture.observations.filter(o => openingAttributes.includes(o.attribute))
    const keys = new Map(openings.map(o => [JSON.stringify([o.facadeId, o.source]), o]))
    return [...keys.values()].map(({facadeId, source}) => {
      const observed = openings.filter(o => o.facadeId === facadeId && o.source === source)
      const wall = game.facades[facadeId]
      const {nearest, compatiblePairs} = compareCentres(observed.map(o => o.value as Measurement), wall?.openings ?? [])
      const beyond = nearest.filter(n => n?.beyondUncertainty).length
      return {
        buildingId: b.id, facadeId, source, address: b.architecture.lod2.value.addresses[0] ?? null,
        importance: b.qa.importance, compatiblePairs,
        additionalConflicts: compatiblePairs === null ? null : observed.length - compatiblePairs - beyond,
        measurements: observed.map((o, i) => ({
          attribute: o.attribute, confidence: o.confidence, observed: o.value, nearest: nearest[i]
        }))
      }
    })
  })
  groups.sort((a, b) => b.importance - a.importance || a.facadeId.localeCompare(b.facadeId, 'en'))
  const measurements = groups.flatMap(g => g.measurements)
  return {
    rendererRevision: game.rendererRevision, worldHash: game.worldHash,
    description: 'QA only. Nearest nominal game centre per photo measurement. Positive alongM points towards facade end, upM towards roof. Null means no comparison possible. Never infer absence or move openings automatically.',
    summary: {
      measured: measurements.length, comparable: measurements.filter(m => m.nearest).length,
      beyond: measurements.filter(m => m.nearest?.beyondUncertainty).length,
      additionalConflicts: groups.reduce((s, g) => s + (g.additionalConflicts ?? 0), 0)
    },
    groups
  }
}

if (import.meta.main) {
  const read = (file: string) => JSON.parse(readFileSync('data/survey/' + file + '.json', 'utf8'))
  const result = offsets(read('buildings'), read('game-openings'), read('comparisons'))
  const file = 'data/survey/offsets.json'
  writeFileSync(file + '.partial', JSON.stringify(result, null, 2) + '\n')
  renameSync(file + '.partial', file)
  console.log(result.summary)
}
