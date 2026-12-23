import { pointInPolygon, r3 } from '../../evals/lib.ts'
import type { Road, SurveyBuilding } from './geo.ts'
import { insideRoof } from './architecture-colour.ts'
import type { Sample } from './municipality.ts'
import { readOsmBuildings } from './architecture-osm.ts'
import { inSlice } from './capture-view.ts'

type Ring = number[][]
export function box(footprint: Ring) {
  const x = footprint.map(p => p[0]), z = footprint.map(p => p[1])
  return { footprint, left: Math.min(...x), right: Math.max(...x), top: Math.min(...z), bottom: Math.max(...z) }
}
type Box = ReturnType<typeof box>

function overlaps(a: Box, b: Box) {
  return a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top
}

// Deliberately compare against the union. One OSM outline can describe several LoD2
// shells (and vice versa). Test 25 cm lattice centres, no double counting of overlaps.
export function coverage(a: Box, others: Box[]) {
  const candidates = others.filter(b => overlaps(a, b))
  if (!candidates.length) return 0
  let total = 0, matched = 0
  for (let x = (Math.floor(a.left * 4) + 0.5) / 4; x < a.right; x += 0.25) {
    for (let z = (Math.floor(a.top * 4) + 0.5) / 4; z < a.bottom; z += 0.25) {
      if (!pointInPolygon(x, z, a.footprint)) continue
      total++
      if (candidates.some(b => pointInPolygon(x, z, b.footprint))) matched++
    }
  }
  return total ? r3(matched / total) : null
}

// Split the segment at every boundary crossing, including non-convex cases.
// A parallel run exactly on a footprint boundary has no interior length.
export function lengthInside(a: number[], b: number[], poly: Ring) {
  const dx = b[0] - a[0], dz = b[1] - a[1]
  const len = Math.hypot(dx, dz)
  if (len === 0) return 0
  const splits = [0, 1]
  const boundary: number[][] = []
  for (let i = 0; i < poly.length; i++) {
    const [x, z] = poly[i], end = poly[(i + 1) % poly.length]
    const ex = end[0] - x, ez = end[1] - z, det = dx * ez - dz * ex
    const px = x - a[0], pz = z - a[1]
    if (Math.abs(det) < 1e-10) {
      if (Math.abs(px * dz - pz * dx) < 1e-10) {
        const s = (px * dx + pz * dz) / (len * len)
        const t = s + (ex * dx + ez * dz) / (len * len)
        boundary.push([Math.min(s, t), Math.max(s, t)])
        for (const f of [s, t]) if (f > 0 && f < 1) splits.push(f)
      }
      continue
    }
    const t = (px * ez - pz * ex) / det, u = (px * dz - pz * dx) / det
    if (t > 0 && t < 1 && u >= 0 && u <= 1) splits.push(t)
  }
  splits.sort((a, b) => a - b)
  let length = 0
  for (let i = 1; i < splits.length; i++) {
    const t = (splits[i - 1] + splits[i]) / 2
    if (boundary.some(([s, e]) => s <= t && t <= e)) continue
    if (pointInPolygon(a[0] + t * dx, a[1] + t * dz, poly)) length += len * (splits[i] - splits[i - 1])
  }
  return length
}

export function spatialChecks(roads: Road[], osmXml: string) {
  const osm = readOsmBuildings(osmXml).map(w => box(w.footprint))
  const segments = roads.flatMap(r => r.points.slice(1).map(([x, , z], i) => box([
    [r.points[i][0], r.points[i][2]], [x, z]
  ])))
  return (footprint: Ring) => {
    const bounds = box(footprint)
    let inside = 0
    for (const seg of segments) {
      if (overlaps(bounds, seg)) inside += lengthInside(seg.footprint[0], seg.footprint[1], footprint)
    }
    return { osmCoverage: coverage(bounds, osm), roadInsideM: r3(inside) }
  }
}

// A raised surface can be vegetation or infrastructure. Keep the measurements
// separate from any interpretation of the nearby orthophoto.
export function surfaceEvidence(footprint: Ring, ground: Sample, surface: Sample) {
  const b = box(footprint)
  const heights: number[] = []
  let unknown = 0
  for (let x = (Math.floor(b.left * 5) + .5) / 5; x < b.right; x += .4) {
    for (let z = (Math.floor(b.top * 5) + .5) / 5; z < b.bottom; z += .4) {
      if (!insideRoof(footprint, x, z, .6)) continue
      const base = ground(x, z), top = surface(x, z)
      if (base === null || top === null) unknown++
      else heights.push(top - base)
    }
  }
  if (heights.length < 10 || unknown > heights.length / 4) return null
  heights.sort((a, b) => a - b)
  return {
    samples: heights.length, unknown, medianHeightM: r3(heights[Math.floor(heights.length / 2)]),
    aboveTwoMFraction: r3(heights.filter(y => y >= 2).length / heights.length)
  }
}

// A different survey date, an incomplete map or a non-permanent structure can
// explain an unmatched polygon. Keep these out of the verified LoD2 ID space.
export function missingCandidates(buildings: SurveyBuilding[], osmXml: string) {
  const shells = buildings.map(b => ({...box(b.footprint), id: b.id}))
  const candidates = []
  for (const way of readOsmBuildings(osmXml)) {
    const ring = way.footprint, bounds = box(ring)
    const areaM2 = r3(Math.abs(ring.reduce((area, [x, z], i) => {
      const [u, v] = ring[(i + 1) % ring.length]
      return area + x * v - z * u
    }, 0)) / 2)
    if (areaM2 < 6) continue
    const x = (bounds.left + bounds.right) / 2, z = (bounds.top + bounds.bottom) / 2
    let nearestId = '', distance = Infinity
    for (const b of shells) {
      const d = ((b.left + b.right) / 2 - x) ** 2 + ((b.top + b.bottom) / 2 - z) ** 2
      if (d < distance) { distance = d; nearestId = b.id }
    }
    if (!inSlice(x, z) && distance > 30 ** 2) continue
    const lod2Coverage = coverage(bounds, shells)
    if (lod2Coverage === null || lod2Coverage >= 0.15) continue
    candidates.push({ wayId: way.id, building: way.tags.building, areaM2, lod2Coverage, nearestId,
      footprint: ring.map(([x, z]) => [r3(x), r3(z)]) })
  }
  return candidates.sort((a, b) => b.areaM2 - a.areaM2 || a.wayId - b.wayId)
}
