// Independent review of the chosen camera, without changing its pose.
// Work in a local coordinate system along and perpendicular to the wall.
import type { Building, Facade } from './geo.ts'
import type { Station } from './profile.ts'
import type { Sample } from './municipality.ts'

type Span = [number, number]
type Front = Facade & { profile: Station[] }
type Footprint = Pick<Building, 'id' | 'footprint'>
export type Sightlines = {
  blockedM: Span[]
  openFraction: number
  nearWallM: number | null
  surface: { sampled: number; blocked: number; unknown: number } | null
}

const mm = (x: number) => Math.round(x * 1000) / 1000

// Test three heights in each metre-wide strip of a façade. DOM20 stores
// the upper surface, so it can also flag tree crowns and parked objects.
// A positive result is a review hint, never a classification of an object.
function surfaceCheck(f: Front, sample: Sample, normalDistance: number) {
  const { start, end, profile, camera, widthM } = f
  const strips = Math.ceil(widthM)
  let blocked = 0, unknown = 0, station = 1
  for (let i = 0; i < strips; i++) {
    const fraction = (i + 0.5) / strips
    const u = fraction * widthM
    while (station < profile.length && u > profile[station].uM) station++
    const a = profile[station - 1], b = profile[station]
    if (a?.topY == null || b?.topY == null || b.uM <= a.uM) {
      unknown += 3
      continue
    }
    const t = (u - a.uM) / (b.uM - a.uM)
    const base = a.terrainY + t * (b.terrainY - a.terrainY)
    const top = a.topY + t * (b.topY - a.topY)
    const dx = start[0] + fraction * (end[0] - start[0]) - camera.x
    const dz = start[1] + fraction * (end[1] - start[1]) - camera.z
    const distance = Math.hypot(dx, dz)
    // Skip the immediate camera neighbourhood and the final 0.8 m normal
    // to the wall, where projecting eaves can cause self-occlusion.
    const from = 0.6 / distance, to = 1 - 0.8 / normalDistance
    if (top <= base || (to - from) * distance < 0.4) {
      unknown += 3
      continue
    }
    const steps = Math.ceil((to - from) * distance / 0.2)
    let cutoff = -Infinity, prev = -Infinity, before = -Infinity, gap = false
    for (let j = 0; j <= steps; j++) {
      const along = from + (to - from) * j / steps
      const y = sample(camera.x + along * dx, camera.z + along * dz)
      if (y === null) gap = true
      // Project each height onto the wall. Three consecutive samples must
      // stand at least 0.4 m above the ray before calling it obstructed.
      const level = y === null ? -Infinity : camera.y + (y - camera.y - 0.4) / along
      cutoff = Math.max(cutoff, Math.min(level, prev, before))
      before = prev
      prev = level
    }
    for (const height of [0.25, 0.5, 0.75]) {
      if (base + (top - base) * height <= cutoff) blocked++
      else if (gap) unknown++
    }
  }
  return { sampled: 3 * strips, blocked, unknown }
}

export function sightlines(buildings: Footprint[], surface?: Sample) {
  const blocks = buildings.map(({ id, footprint }) => {
    const xs = footprint.map(p => p[0]), zs = footprint.map(p => p[1])
    return { id, footprint, left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...zs), bottom: Math.max(...zs) }
  })
  return (f: Front): Sightlines => {
    const { camera, start, end, widthM } = f
    const [x, z] = start
    const length = Math.hypot(end[0] - x, end[1] - z)
    const tx = (end[0] - x) / length, tz = (end[1] - z) / length
    const cx = camera.x - x, cz = camera.z - z
    const eye = tx * cx + tz * cz
    const signed = tz * cx - tx * cz
    const distance = Math.abs(signed)
    if (!length || !(distance > 0.001)) throw Error('Invalid camera plane for ' + f.id)
    const nx = Math.sign(signed) * tz, nz = -Math.sign(signed) * tx
    const left = Math.min(x, end[0], camera.x - 0.5), right = Math.max(x, end[0], camera.x + 0.5)
    const top = Math.min(z, end[1], camera.z - 0.5), bottom = Math.max(z, end[1], camera.z + 0.5)
    const spans: Span[] = []
    let clearance = Infinity
    for (const block of blocks) {
      if (block.right < left || block.left > right || block.bottom < top || block.top > bottom) continue
      const ring = block.footprint
      for (let i = 0; i < ring.length; i++) {
        const a = ring[i], b = ring[(i + 1) % ring.length]
        const dx = b[0] - a[0], dz = b[1] - a[1]
        const len2 = dx * dx + dz * dz
        if (!len2) continue
        const t = Math.max(0, Math.min(1, ((camera.x - a[0]) * dx + (camera.z - a[1]) * dz) / len2))
        clearance = Math.min(clearance, Math.hypot(a[0] + t * dx - camera.x, a[1] + t * dz - camera.z))
        if (block.id === f.buildingId && f.edges.includes(i)) continue

        // Clip each edge to the open slab between camera and wall. Perspective
        // maps its endpoints to a single blocked interval along the target.
        const h = (a[0] - x) * nx + (a[1] - z) * nz
        const dh = dx * nx + dz * nz
        let first = 0, last = 1
        if (Math.abs(dh) < 1e-10) {
          if (h <= 0.000001 || h >= distance - 0.000001) continue
        } else {
          const s = (0.000001 - h) / dh, e = (distance - 0.000001 - h) / dh
          first = Math.max(0, Math.min(s, e))
          last = Math.min(1, Math.max(s, e))
          if (last <= first) continue
        }
        const u = (a[0] - x) * tx + (a[1] - z) * tz, du = dx * tx + dz * tz
        const p = eye + (u + first * du - eye) * distance / (distance - h - first * dh)
        const q = eye + (u + last * du - eye) * distance / (distance - h - last * dh)
        const lo = mm(Math.max(0, Math.min(p, q))), hi = mm(Math.min(widthM, Math.max(p, q)))
        if (hi > lo) spans.push([lo, hi])
      }
    }
    const blockedM: Span[] = []
    for (const span of spans.sort((a, b) => a[0] - b[0])) {
      const prev = blockedM.at(-1)
      if (!prev || prev[1] < span[0]) blockedM.push(span)
      else prev[1] = Math.max(prev[1], span[1])
    }
    const blocked = blockedM.reduce((sum, [a, b]) => sum + b - a, 0)
    return {
      blockedM,
      openFraction: mm(1 - blocked / widthM),
      nearWallM: clearance < 0.5 ? mm(clearance) : null,
      surface: surface ? surfaceCheck(f, surface, distance) : null
    }
  }
}
