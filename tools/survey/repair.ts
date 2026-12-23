import { roofPlane, type Architecture } from './architecture'
import { checkRoof } from './roof-check'
import type { House, Vec3, Sample } from './municipality'

// The pinned source has one duplicate ground ring classified as RoofSurface.
// Treat this as a reviewed exception, never a generic rule for steep roofs.
// Surface indices are zero-based, in source order within each original class.
export const relabel = {
  buildingId: 'DEBY_LOD2_434083',
  wallToRoof: [0, 3, 5],
  roofToWall: [1, 2],
  ignoreDuplicateGround: [3],
  source: 'lod2-554-5518+dom20-554-5518',
  confidence: 'high'
} as const

export function repairSurfaces(
  buildings: House[], roofs: Map<string, Vec3[][]>, walls: Map<string, Vec3[][]>, sample: Sample
) {
  const b = buildings.find(b => b.id === relabel.buildingId)!
  const r = roofs.get(b.id)!, w = walls.get(b.id)!
  const replacement = [r[0], ...relabel.wallToRoof.map(i => w[i])]
  const vertical = [w[1], w[2], w[4], ...relabel.roofToWall.map(i => r[i])]
  const duplicate = r[relabel.ignoreDuplicateGround[0]]
  const pitch = (ring: Vec3[]) => roofPlane(ring.slice(0, -1)).pitchDeg
  if (r.length !== 4 || w.length !== 6 || !duplicate.every(p => p[1] === b.ground) ||
      JSON.stringify(duplicate.slice(0, -1).map(([x, , z]) => [x, z])) !== JSON.stringify(b.footprint) ||
      !replacement.every(ring => pitch(ring) < 60) || !vertical.every(ring => pitch(ring) >= 89.9))
    throw Error('Reinspect original surface labels for ' + b.id)
  const before = checkRoof(b, r, sample).value?.medianAbsoluteM
  const after = checkRoof(b, replacement, sample).value?.medianAbsoluteM
  if (before === undefined || after === undefined || before < 5 || after > 0.25)
    throw Error('DOM20 no longer corroborates the surface repair on ' + b.id)
  roofs.set(b.id, replacement)
  walls.set(b.id, vertical)
  return { ...relabel, originalMedianAbsoluteM: before, correctedMedianAbsoluteM: after }
}

export function updatePlanes(architecture: Architecture, rings: Vec3[][]) {
  architecture.lod2.value.planes = rings.map(ring => roofPlane(ring.slice(0, -1)))
}
