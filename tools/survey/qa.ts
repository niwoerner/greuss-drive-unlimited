import { loadWorld, r3 } from '../../evals/lib.ts'
import { lonLatToUtm, utmToGame } from '../../src/world/coords.ts'
import type { RoofCheck } from './roof-check'
import type { Architecture } from './architecture.ts'
import type { Road, SurveyBuilding, Facade } from './geo.ts'
import type { Sightlines } from './geo-visibility.ts'
import type { Sample } from './municipality.ts'
import type { Station } from './profile.ts'
import { inSlice, priority, project } from './capture-view.ts'
import { aerialReview, excludeNeighbours } from './qa-review.ts'
import { missingCandidates, spatialChecks, surfaceEvidence } from './qa-geometry.ts'

type Context = { sample: Sample, surface?: Sample, roads: Road[], osmXml: string }
type Entry = SurveyBuilding & { architecture: Architecture, roofCheck?: RoofCheck }
type Front = Facade & { profile?: Station[], sightlines?: Sightlines }
export type SurveyQA = {
  importance: number
  quality: number
  flags: string[]
  groundGapM: number | null
  roadInsideM: number
  osmCoverage: number | null
}

const comparable = new Set(['flat', 'skillion', 'hipped', 'half-hipped', 'gabled', 'mansard', 'pyramidal'])
export function architecturalConflicts(b: Entry) {
  const shape = b.architecture.lod2.value.roofShape
  const tags = b.architecture.osm?.value.tags
  const conflicts: string[] = []
  if (!tags) return conflicts
  const other = tags['roof:shape']
  if (shape !== other && comparable.has(shape) && comparable.has(other)) conflicts.push('roof-shape-disagreement')
  const metres = /^(\d+(?:\.\d+)?)\s*m?$/.exec(tags.height ?? '')
  if (metres && Math.abs(+metres[1] - (b.roof - b.ground)) > 2) conflicts.push('height-disagreement')
  return conflicts
}

// Ranking heuristics, not probabilities. Prioritise the streets requested for
// review and how much of the field of view the visible wall can occupy.
function visualImportance(b: Entry, views: Front[]) {
  let best = 0
  for (const f of views) {
    const frontage = f.widthM * Math.cos(f.incidenceDeg * Math.PI / 180)
    const size = Math.min(1, 2 * Math.atan(frontage / (2 * f.distanceM)) * 180 / Math.PI / 100)
    const height = Math.min(1, 2 * Math.atan((b.roof - b.ground) / (2 * f.distanceM)) * 180 / Math.PI / 80)
    const open = f.sightlines?.openFraction ?? f.visibleFraction
    const rays = f.sightlines?.surface
    const visibility = rays?.sampled ? Math.min(open, 1 - rays.blocked / rays.sampled) : open
    const road = [40, 35, 30, 25, 10][priority(f.street)]
    best = Math.max(best, road + (40 * size + 20 * height) * visibility)
  }
  return Math.round(best)
}

export function scoreBuildings(buildings: Entry[], facades: Front[], { sample, roads, osmXml }: Context) {
  const checks = spatialChecks(roads, osmXml)
  const lookup = new Map(facades.map(f => [f.id, f]))
  const scores: Record<string, SurveyQA> = {}
  for (const b of buildings) {
    const views = b.facadeIds.map(id => {
      const f = lookup.get(id)
      if (!f || f.buildingId !== b.id) throw Error('Invalid surveyed wall ' + id)
      return f
    })
    const { roadInsideM, osmCoverage } = checks(b.footprint)
    const terrain = b.footprint.map(([x, z]) => sample(x, z)).filter((v): v is number => v !== null).sort((a, b) => a - b)
    const groundGapM = terrain.length === b.footprint.length ? r3(b.ground - terrain[Math.floor(terrain.length / 2)]) : null
    const flags = architecturalConflicts(b)
    if (b.roofCheck?.value && b.roofCheck.value.medianAbsoluteM >= 1) flags.push('roof-surface-offset')
    if (groundGapM === null) flags.push('terrain-unknown')
    else if (groundGapM < -1) flags.push('buried-base')
    else if (groundGapM > 1) flags.push('floating-base')
    if (roadInsideM > 0) flags.push('road-intersection')
    if (!osmCoverage) flags.push('no-osm-overlap')
    else if (osmCoverage < 0.5) flags.push('low-osm-overlap')
    if (!views.length) flags.push('no-road-view')
    else if (views.every(v => v.status === 'blocked')) flags.push('blocked-view')

    const quality = evidenceQuality(b, { groundGapM, roadInsideM, osmCoverage, flags })
    scores[b.id] = { importance: visualImportance(b, views), quality, flags, groundGapM, roadInsideM, osmCoverage }
  }
  return scores
}

export function evidenceQuality(b: Entry, { groundGapM, roadInsideM, osmCoverage, flags }: Pick<SurveyQA,
  'groundGapM' | 'roadInsideM' | 'osmCoverage' | 'flags'>) {
  const { roofColour, observations } = b.architecture
  // At most one observation per attribute per façade can count. An unreviewed
  // side gets no photo credit even when the adjoining elevation is well documented.
  let support = 0
  for (const facadeId of b.facadeIds) {
    const weights = new Map<string, number>()
    for (const o of observations) if (o.facadeId === facadeId && o.source !== b.architecture.osm?.source) {
      const weight = { low: 0.25, medium: 0.6, high: 1 }[o.confidence]
      weights.set(o.attribute, Math.max(weight, weights.get(o.attribute) ?? 0))
    }
    support += Math.min(1, [...weights.values()].reduce((s, n) => s + n, 0) / 12)
  }
  return Math.round(25 + (groundGapM !== null && Math.abs(groundGapM) <= 1 ? 10 : 0)
    + (!roadInsideM ? 10 : 0) + 10 * (osmCoverage ?? 0)
    + (roofColour?.confidence === 'medium' ? 10 : roofColour ? 5 : 0)
    + (b.architecture.osm && !flags.some(flag => flag.endsWith('-disagreement')) ? 5 : 0)
    + 30 * support / Math.max(1, b.facadeIds.length))
}

export function qaReport(buildings: (Entry & {qa: SurveyQA})[], facades: Front[], {sample, surface, osmXml}: Context) {
  const world = loadWorld()
  const byId = new Map(buildings.map(b => [b.id, b]))
  const fronts = new Map(facades.map(f => [f.id, f]))
  if (byId.size !== buildings.length || fronts.size !== facades.length) throw Error('Duplicate survey identifiers')
  const compiled = new Set(world.buildings.map(b => b.id))
  for (const b of world.buildings) {
    const entry = byId.get(b.id)
    if (!entry || entry.ground !== b.ground || entry.roof !== b.roof ||
      JSON.stringify(entry.footprint) !== JSON.stringify(b.footprint)) throw Error('World mismatch ' + b.id)
  }
  const flags: Record<string, number> = {}
  for (const b of buildings) {
    if (compiled.has(b.id) !== !!b.inWorld) throw Error('Incorrect inWorld status ' + b.id)
    if (new Set(b.facadeIds).size !== b.facadeIds.length || (b.facadeIds[0] ?? null) !== b.primaryFacadeId
      || b.facadeIds.some(id => fronts.get(id)?.buildingId !== b.id)) throw Error('Bad façade reference ' + b.id)
    for (const flag of b.qa.flags) flags[flag] = (flags[flag] ?? 0) + 1
  }
  let maxCameraErrorM = 0, maxHeadingErrorDeg = 0, eligible = 0, clipped = 0, clippedPrimary = 0
  for (const f of facades) {
    const b = byId.get(f.buildingId)
    if (!b?.facadeIds.includes(f.id)) throw Error('Unlinked façade ' + f.id)
    const { x, z, lat, lon, heading } = f.camera
    const [ex, , ez] = utmToGame(...lonLatToUtm(lon, lat))
    const dx = (f.start[0] + f.end[0]) / 2 - x, dz = (f.start[1] + f.end[1]) / 2 - z
    const headingError = Math.abs((Math.atan2(dx, -dz) * 180 / Math.PI - heading + 540) % 360 - 180)
    maxHeadingErrorDeg = Math.max(maxHeadingErrorDeg, headingError)
    maxCameraErrorM = Math.max(maxCameraErrorM, Math.hypot(x - ex, z - ez))
    if (b.inWorld && inSlice(x, z)) eligible++
    if (f.profile?.some(({uM, terrainY, topY}) => {
      const t = uM / f.widthM
      const x = f.start[0] * (1 - t) + f.end[0] * t, z = f.start[1] * (1 - t) + f.end[1] * t
      return [terrainY, topY].some(y => {
        if (y === null) return false
        const p = project(f.camera, x, y, z)
        return !p || p.u < 0 || p.u > 1 || p.v < 0 || p.v > 1
      })
    })) {
      clipped++
      if (f.id === b.primaryFacadeId) clippedPrimary++
    }
  }
  if (!(maxCameraErrorM <= 0.01 && maxHeadingErrorDeg <= 0.01)) throw Error('Camera coordinates or heading drift')
  const {retained, rejected} = excludeNeighbours(missingCandidates(buildings, osmXml))
  const missing = retained.map(m => ({
    ...m, aerialReview: aerialReview(m), surface: surface ? surfaceEvidence(m.footprint, sample, surface) : null
  }))
  return {
    worldHash: world.manifest.worldHash as string,
    counts: { buildings: buildings.length, inWorld: compiled.size, facades: facades.length, eligible,
      clipped, clippedPrimary, missingCandidates: missing.length },
    alignment: { maxCameraErrorM: r3(maxCameraErrorM), maxHeadingErrorDeg: r3(maxHeadingErrorDeg) },
    flags, missing, neighbouringMunicipalities: rejected
  }
}
