import type { Entry } from './coverage'
import type { Facade } from './geo'
import type { Sightlines } from './geo-visibility'
import type { Station } from './profile'
import { project } from './capture-view'

export type FieldWall = Facade & { sightlines: Sightlines, profile: Station[] }

// Select a useful first inspection rather than treating a camera URL as
// photographic evidence. The two visibility checks are correlated, so take
// the lower fraction instead of multiplying them as independent probabilities.
function inspect(f: FieldWall) {
  const { surface, openFraction, nearWallM } = f.sightlines
  const clear = surface && surface.sampled
    ? (surface.sampled - surface.blocked - surface.unknown) / surface.sampled : null
  const clipped = f.profile.some(({uM, terrainY, topY}) => {
    const t = uM / f.widthM
    return [terrainY, topY].some(y => {
      if (y === null) return true
      const p = project(f.camera, f.start[0] * (1-t) + f.end[0] * t, y, f.start[1] * (1-t) + f.end[1] * t)
      return !p || p.u < 0 || p.u > 1 || p.v < 0 || p.v > 1
    })
  })
  const fraction = Math.min(f.visibleFraction, openFraction, clear ?? 0)
  const review = f.status === 'blocked' || fraction === 0 || nearWallM !== null
  const projectedM = f.widthM * fraction * Math.cos(f.incidenceDeg * Math.PI / 180)
  return { f, review, clipped, projectedM, clear }
}

export function fieldMap(rows: Entry[], fronts: FieldWall[], queue: string[]) {
  const walls = new Map(fronts.map(f => [f.id, f]))
  const buildings = new Map(rows.map(b => [b.id, b]))
  const features = queue.map((id, i) => {
    const b = buildings.get(id)!
    const choices = b.facadeIds.map(key => inspect(walls.get(key)!))
    choices.sort((a, b) => Number(a.review) - Number(b.review)
      || Number(a.clipped) - Number(b.clipped) || b.projectedM - a.projectedM)
    const best = choices[0]
    if (!best) throw Error('No survey camera for ' + id)
    const { f, clipped, clear, review } = best
    const bearing = new URL(f.streetViewUrl).searchParams.get('heading')
    if (!bearing || !Number.isFinite(+bearing)) throw Error('Missing compass bearing ' + f.id)
    return {
      type: 'Feature', id, geometry: { type: 'Point', coordinates: [f.camera.lon, f.camera.lat] },
      properties: {
        rank: i + 1, buildingId: id, facadeId: f.id, address: b.architecture.lod2.value.addresses.join(' / '),
        cameraRoad: f.street, primary: b.primaryFacadeId === f.id,
        headingTrueDeg: +bearing, pitchDeg: f.camera.pitch, horizontalFovDeg: f.camera.fov,
        distanceM: f.distanceM, incidenceDeg: f.incidenceDeg, visibility: f.status,
        unblockedPlanFraction: f.sightlines.openFraction, clearSurfaceFraction: clear === null ? null : +clear.toFixed(3),
        checkPosition: review, clipped, streetView: f.streetViewUrl,
        dashboard: 'http://127.0.0.1:5176/tools/survey/#' + f.id
      }
    }
  })
  return { type: 'FeatureCollection', features }
}
