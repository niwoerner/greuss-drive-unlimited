import { readEvidence, type Architecture } from './architecture'
import { openingAttributes } from './architecture-photo'
import { inSlice, priority, streetOrder } from './capture-view'
import type { Facade, SurveyBuilding } from './geo'
import type { Review } from './model'
import type { SurveyQA } from './qa'

export type Entry = SurveyBuilding & {architecture: Architecture, qa: SurveyQA}
const photos = (b: Entry) => b.architecture.observations.filter(o => o.source !== b.architecture.osm?.source)
const residential = (b: Entry) => b.architecture.lod2.value.functionClass === 'residential'

// Never count a panorama link, synthetic game frame or OSM entrance as a photo.
// Street-level rates use the official address, not the nearest road or camera.
export function coverage(buildings: Entry[], facades: Facade[], review: Review) {
  // Different reviewers may cite the same frame under separate local keys.
  const keys = new Map(readEvidence().flatMap(e => Object.entries(e.sources).map(([id, s]) => {
    const frame = s.url && s.kind === 'mapillary' ? new URL(s.url).searchParams.get('pKey') : null
    return [id, frame ? 'mapillary/' + frame : s.url ? s.url + '@' + (s.frameSeconds ?? '') : id] as const
  })))
  const fronts = new Map(facades.map(f => [f.id, f]))
  function group(rows: Entry[]) {
    const evidence = rows.flatMap(photos)
    const views = rows.flatMap(b => b.facadeIds.map(id => fronts.get(id)!))
    const residentialRows = rows.filter(residential)
    const ids = new Set(views.map(f => f.id))
    const inWorld = new Set(rows.filter(b => b.inWorld).map(b => b.id))
    return {
      structures: rows.length, inWorld: inWorld.size,
      assignedAddress: rows.filter(b => b.addressStreet).length,
      residential: residentialRows.length,
      residentialWithPhotos: residentialRows.filter(b => photos(b).length).length,
      buildingsWithPhotos: rows.filter(b => photos(b).length).length,
      facades: views.length,
      facadesWithPhotos: new Set(evidence.map(o => o.facadeId)).size,
      gameViews: views.filter(f => inWorld.has(f.buildingId) && inSlice(f.camera.x, f.camera.z)).length,
      photos: new Set(evidence.map(o => keys.get(o.source) ?? o.source)).size,
      observations: evidence.length,
      calibratedOpenings: evidence.filter(o => openingAttributes.includes(o.attribute)).length,
      differences: review.comparisons.filter(c => ids.has(c.facadeId)).length,
      roofColour: rows.filter(b => b.architecture.roofColour).length,
      osmMatches: rows.filter(b => b.architecture.osm).length,
      blockedPrimary: rows.filter(b => b.primaryFacadeId && fronts.get(b.primaryFacadeId)?.status === 'blocked').length
    }
  }
  const streets = [...new Set(buildings.flatMap(b => b.addressStreet ? [b.addressStreet] : []))]
  streets.sort((a, b) => priority(a) - priority(b) || (a < b ? -1 : a > b ? 1 : 0))
  const byAddressStreet = Object.fromEntries(streets.map(street => [street, group(buildings.filter(b => b.addressStreet === street))]))
  const attributes: Record<string, number> = {}
  for (const o of buildings.flatMap(photos)) attributes[o.attribute] = (attributes[o.attribute] ?? 0) + 1
  const queue = buildings.filter(b => (residential(b) || b.addressStreet) && !photos(b).length)
    .sort((a, b) => priority(a.addressStreet || a.street) - priority(b.addressStreet || b.street)
      || b.qa.importance - a.qa.importance || (a.id < b.id ? -1 : 1))
    .map(b => b.id)
  return {
    worldHash: review.worldHash,
    all: group(buildings),
    priority: group(buildings.filter(b => b.addressStreet && streetOrder.includes(b.addressStreet))),
    byAddressStreet, photoAttributes: attributes, needsPhoto: queue
  }
}
