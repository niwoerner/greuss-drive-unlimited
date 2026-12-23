import type { Architecture } from './architecture'
import { openingAttributes, type Observation, type SurveyWall } from './architecture-photo'
import type { SurveyBuilding } from './geo'
import type { repairSurfaces } from './repair'
import type { SurveyQA } from './qa'

type Input = SurveyBuilding & {
  architecture: Architecture
  qa: SurveyQA
  surfaceRepair?: ReturnType<typeof repairSurfaces>
}
export type Comparison = {
  facadeId: string, source: string, attribute: string, game: string, confidence: string
}
export type Review = { rendererRevision: string, worldHash: string, comparisons: Comparison[] }
export type Opening = {
  op: 'preview-opening'
  center: number[]
  normal: number[]
  sizeM: [number, number]
  uncertaintyM: number
  reviewGround: boolean
} & Observation

// Local +Z of a Three.js plane faces the exterior. Recover the outward
// direction from the original polygon winding, independent of the camera.
export function placement(b: Pick<Input, 'footprint' | 'ground'>, wall: SurveyWall, o: Observation): Opening {
  const box = o.value as Record<string, number>
  const { centerM: u, heightAboveGroundM: h, widthM, heightM, uncertaintyM } = box
  if (![u, h, widthM, heightM, uncertaintyM].every(Number.isFinite)) throw Error('Incomplete opening ' + wall.id)
  const [x, z] = wall.start
  const dx = wall.end[0] - x, dz = wall.end[1] - z
  const winding = Math.sign(b.footprint.reduce((sum, [a, c], i, ring) => {
    const [p, q] = ring[(i + 1) % ring.length]
    return sum + a * q - p * c
  }, 0))
  const length = Math.hypot(dx, dz)
  if (!winding || !length) throw Error('Degenerate opening plane ' + wall.id)
  const t = u / wall.widthM, y = b.ground + h
  const reviewGround = wall.profile.slice(1).some((p, i) => {
    const start = wall.profile[i]
    if (start.uM >= u + widthM / 2 || p.uM <= u - widthM / 2) return false
    return Math.max(p.terrainY, start.terrainY) > y - heightM / 2 + uncertaintyM
  })
  return {
    ...o, op: 'preview-opening',
    center: [x + t * dx, y, z + t * dz].map(v => +v.toFixed(3)),
    normal: [dz * winding / length, 0, -dx * winding / length].map(v => +v.toFixed(6) || 0),
    sizeM: [widthM, heightM], uncertaintyM, reviewGround
  }
}

// No observation ever authorizes deleting a feature on another wall.
export function modelling(buildings: Input[], facades: SurveyWall[], review: Review) {
  const fronts = new Map(facades.map(f => [f.id, f]))
  const byId = new Map(buildings.map(b => [b.id, b]))
  const differences = new Map<string, Comparison[]>()
  for (const comparison of review.comparisons) {
    const f = fronts.get(comparison.facadeId)
    const b = f && byId.get(f.buildingId)
    if (!b?.inWorld || !b.architecture.observations.some(o =>
      o.facadeId === comparison.facadeId && o.attribute === comparison.attribute && o.source === comparison.source))
      throw Error('Unmatched comparison on ' + comparison.facadeId)
    const items = differences.get(b.id) ?? []
    items.push(comparison)
    differences.set(b.id, items)
  }
  return Object.fromEntries(buildings.map(b => {
    const { lod2, observations, roofColour } = b.architecture
    const site = b.inWorld ? 'retain-shell' : 'load-source-shell'
    const actions: object[] = [{
      op: site, source: lod2.source, confidence: lod2.confidence,
      groundY: b.ground, roofY: b.roof, eavesY: lod2.value.eavesY
    }]
    if (b.surfaceRepair) actions.push({ op: 'reclassify-surfaces', ...b.surfaceRepair })
    for (const facadeId of b.facadeIds) actions.push({ op: 'fit-wall-profile', facadeId })
    if (roofColour) actions.push({
      op: 'preview-roof-colour', srgb: roofColour.value.hex,
      confidence: roofColour.confidence, source: roofColour.source
    })
    for (const o of observations) {
      const wall = fronts.get(o.facadeId)
      if (!wall || wall.buildingId !== b.id) throw Error('Unlinked observation on ' + b.id)
      actions.push(openingAttributes.includes(o.attribute)
        ? placement(b, wall, o)
        : { op: 'review-observation', ...o })
    }
    for (const diff of differences.get(b.id) ?? [])
      actions.push({ op: 'review-discrepancy', rendererRevision: review.rendererRevision, ...diff })
    return [b.id, { actions, review: b.qa.flags, preserveUnobserved: true }]
  }))
}
