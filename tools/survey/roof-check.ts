// Compare the actual LoD2 planes to a separate photogrammetric surface.
// A positive residual can also mean trees, a neighbour or a different epoch.
// Never create a chimney, dormer, storey or opening from this check.
import { gameToUtm } from '../../src/world/coords'
import { insideRoof } from './architecture-colour'
import { mm, type Sample, type Shell, type Vec3 } from './municipality'

function plane(ring: Vec3[]) {
  // Newell normal, with centring to distribute non-planarity over all vertices.
  let a = 0, b = 0, c = 0, offset = 0
  for (let i = 1; i < ring.length; i++) {
    const [x, y, z] = ring[i - 1], [u, v, w] = ring[i]
    a += (y - v) * (z + w)
    b += (z - w) * (x + u)
    c += (x - u) * (y + v)
  }
  if (Math.abs(b) < 1e-8) return
  const outline = ring.slice(0, -1).map(([x, y, z]) => {
    offset += a * x + b * y + c * z
    return [x, z]
  })
  offset /= outline.length
  const xs = outline.map(p => p[0]), zs = outline.map(p => p[1])
  const l = Math.min(...xs), r = Math.max(...xs), t = Math.min(...zs), d = Math.max(...zs)
  return (x: number, z: number) => {
    if (x < l || x > r || z < t || z > d || !insideRoof(outline, x, z, 0)) return -Infinity
    return (offset - a * x - c * z) / b
  }
}

function median(data: number[]) {
  data.sort((a, b) => a - b)
  const i = data.length >> 1
  return mm(data.length % 2 ? data[i] : (data[i - 1] + data[i]) / 2)
}

// Four-connected clusters in the native 20 cm grid. Report a representative
// actual sample (highest residual), not a centroid that could lie in a hole.
function clusters(grid: Map<number, number>, left: number, top: number, stride: number) {
  const regions = []
  while (grid.size) {
    const start = grid.keys().next().value!
    let peak = start, height = grid.get(start)!
    grid.delete(start)
    const queue = [start]
    for (let i = 0; i < queue.length; i++) {
      const current = queue[i]
      for (const n of [current - 1, current + 1, current - stride, current + stride]) {
        const h = grid.get(n)
        if (h === undefined) continue
        if (h > height) { peak = n; height = h }
        queue.push(n)
        grid.delete(n)
      }
    }
    if (queue.length < 15) continue
    const x = (left + peak % stride + 0.5) / 5
    const z = (top + Math.floor(peak / stride) + 0.5) / 5
    regions.push({ x, z, excessM: mm(height), areaM2: queue.length / 25 })
  }
  return regions.sort((a, b) => b.areaM2 - a.areaM2 || b.excessM - a.excessM)
}

export type RoofCheck = ReturnType<typeof checkRoof>
export function checkRoof(b: Shell, rings: Vec3[][], surface: Sample) {
  const planes = rings.map(plane).filter(p => p !== undefined)
  const xs = b.footprint.map(p => p[0]), zs = b.footprint.map(p => p[1])
  const l = Math.floor(Math.min(...xs) * 5), r = Math.ceil(Math.max(...xs) * 5)
  const t = Math.floor(Math.min(...zs) * 5), d = Math.ceil(Math.max(...zs) * 5)
  const errors: number[] = [], tiles = new Set<string>()
  const stride = r - l + 1 // one empty column prevents adjacency across rows
  const raised = new Map<number, number>()
  let interior = 0, outsideModel = 0, above = 0, below = 0
  for (let row = t; row < d; row++) for (let col = l; col < r; col++) {
    const x = (col + 0.5) / 5, z = (row + 0.5) / 5
    if (!insideRoof(b.footprint, x, z, 0.8)) continue
    interior++
    let top = -Infinity
    for (const y of planes) top = Math.max(top, y(x, z))
    if (top === -Infinity) {
      outsideModel++
      continue
    }
    const y = surface(x, z)
    if (y === null) continue
    const [e, n] = gameToUtm(x, 0, z)
    tiles.add('dom20-' + Math.floor(e / 1000) + '-' + Math.floor(n / 1000))
    const error = y - top
    errors.push(error)
    if (error >= 1) {
      above++
      raised.set((row - t) * stride + col - l, error)
    }
    if (error <= -1) below++
  }
  const samples = errors.length
  const source = [...tiles].sort().join('+')
  const good = samples >= 50 && samples >= 0.8 * interior
  const value = good ? {
    medianM: median(errors),
    medianAbsoluteM: median(errors.map(Math.abs)),
    aboveOneM: mm(above / samples),
    belowMinusOneM: mm(below / samples),
    raisedRegions: clusters(raised, l, t, stride)
  } : null
  return { source: source || null, confidence: good ? 'medium' as const : null,
    samples, interior, outsideModel, value }
}
