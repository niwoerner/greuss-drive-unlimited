// Diagnostic data for the current renderer only. Never merge these inferred
// rectangles into observations or use a lack of masks as evidence of a blank wall.
import type { rectify } from './architecture-photo'
import type { Facade } from './geo'

export type Mask = ReturnType<typeof rectify>
export type GameWall = {
  source: 'joinery' | 'recess' | 'shader' | 'mixed'
  openings: Mask[]
}
export type GameLayout = {
  worldHash: string
  rendererRevision: string
  description: string
  facades: Record<string, GameWall>
}
export type MaterialWall = {
  id: string
  start: number[]
  end: number[]
  base: number
  width: number
  eave: number
  slope: number
  ridge: number
  index: number
  grid: number[]
  profile: number[]
  cuts?: number[]
}
const r = (x: number) => Math.round(x * 1000) / 1000
const fract = (x: number) => x - Math.floor(x)

// The material's per-wall joinery texture contains the exact cut extents.
// Other walls use facadeDetails' layoutGrid and the nominal front-plane
// formulas in buildingMaterial.ts. Regeneration is gated on their source hash.
function layout(w: MaterialWall): GameWall {
  const { grid, profile, cuts, index, width, eave, slope, ridge } = w
  const openings: Mask[] = []
  function add(centerM: number, heightAboveGroundM: number, widthM: number, heightM: number) {
    openings.push({ centerM, heightAboveGroundM, widthM, heightM })
  }
  if (cuts) {
    for (let i = 4; i < cuts.length; i += 4) {
      if (cuts[i + 2] > 0 && cuts[i + 3] > 0) add(cuts[i], cuts[i + 1], 2 * cuts[i + 2], 2 * cuts[i + 3])
    }
    return { source: 'joinery', openings }
  }
  if (grid[3] < -2.5) {
    add(Math.abs(grid[2]), 1.81, 2 * grid[0], 2 * grid[1])
    return { source: 'recess', openings }
  }
  const wall: GameWall = { source: grid[2] ? 'recess' : 'shader', openings }
  // Material attributes and GLSL operands are highp float. JS doubles can
  // cross a floor boundary even when the input is already a Float32 value.
  const fp = Math.fround
  if (width < fp(2.1) || eave < fp(2.15)) return wall
  const id = Math.round(index)
  const style = fract(fp(id * fp(0.618034)))
  const period = fract(fp(id * fp(0.75487767)))
  if (eave < 3.25 && width > fp(3.1) && Math.abs(slope) < fp(0.12) && period < fp(0.69)) {
    const n = Math.max(1, Math.floor(fp(width / fp(3.6))))
    const span = fp(width / n)
    for (let i = 0; i < n; i++) {
      const u = span * (i + 0.5)
      const foot = slope * (u - width / 2)
      const h = Math.min(2.36, eave - 0.21 - foot)
      if (h > 0) add(u, foot + h / 2, Math.min(2.92, span - 0.54), h)
    }
  } else {
    const floors = Math.min(3, Math.max(1, Math.floor(fp(fp(eave + fp(0.48)) / fp(2.8)))))
    const storey = Math.min(fp(3.4), fp(eave / floors))
    const pitch = fp(fp(2.55) + fp(style * fp(0.85)))
    const bays = Math.abs(grid[2]) || Math.max(1, Math.floor(fp(fp(width / pitch) + fp(0.45))))
    const bay = fp(width / bays)
    for (let row = 0; row < floors; row++) for (let col = 0; col < bays; col++) {
      const u = fp((col + 0.5) * bay), threshold = fp(slope * fp(u - width / 2))
      const door = grid[2] ? grid[3] === col : col === Math.floor(fp(style * bays)) && bays >= 2 &&
        profile[3] >= 0 && Math.abs(threshold) < fp(0.48) && fp(threshold + fp(2.34)) < storey
      const halfWidth = grid[2] ? grid[0] : Math.min(0.46 + 0.22 * period, bay * 0.32)
      const halfHeight = grid[2] ? grid[1] : 0.54 + 0.19 * style
      if (row === 0 && door) add(u, threshold + 0.93, 1.18, 2.5)
      else if (row === 1 && profile[2] > 0 && col === Math.floor((bays - 1) / 2)) add(u, storey + 1.16, halfWidth * 2, 2.16)
      else add(u, row * storey + Math.min(1.61, storey * 0.54), halfWidth * 2, halfHeight * 2)
    }
  }
  if (ridge > 0) add(ridge, eave + 0.96, 0.68, 0.92)
  return wall
}

// A frontage may merge several almost coplanar LoD2 edges. Require full
// coverage from the same building, with <8 cm deviations from that plane.
// Convert the material's grade-based y to the LoD2 base used in calibration.
export function matchLayout(f: Facade, ground: number, walls: MaterialWall[]): GameWall | null {
  const dx = (f.end[0] - f.start[0]) / f.widthM, dz = (f.end[1] - f.start[1]) / f.widthM
  const along = ([x,z]: number[]) => (x - f.start[0]) * dx + (z - f.start[1]) * dz
  const offset = ([x,z]: number[]) => (x - f.start[0]) * dz - (z - f.start[1]) * dx
  const spans = []
  for (const w of walls) {
    if (w.id !== f.buildingId || w.width < 0.1) continue
    const a = along(w.start), b = along(w.end)
    const error = Math.max(Math.abs(offset(w.start)), Math.abs(offset(w.end)))
    if (error >= 0.08 || Math.abs(a - b) < 0.995 * w.width) continue
    const left = Math.max(0, Math.min(a, b)), right = Math.min(f.widthM, Math.max(a, b))
    if (right - left > 0.08) spans.push({ w, a, b, error, left, right })
  }
  spans.sort((a,b) => a.left - b.left || a.error - b.error)
  const openings: Mask[] = []
  const sources = new Set<GameWall['source']>()
  let covered = 0
  while (covered < f.widthM - 0.08) {
    // Triangle normals can differ slightly on one renderer wall. Prefer the
    // span nearest the footprint and never count overlapping triangles twice.
    const span = spans.filter(s => s.left <= covered + 0.08 && s.left >= covered - 0.08 && s.right > covered)
      .sort((a,b) => a.error - b.error || b.right - a.right)[0]
    if (!span) return null
    const { w, a, b } = span
    covered = span.right
    const wall = layout(w)
    sources.add(wall.source)
    for (const o of wall.openings) {
      const centerM = a + (b - a) * o.centerM / w.width
      if (centerM < 0 || centerM > f.widthM) continue
      openings.push({
        centerM: r(centerM), heightAboveGroundM: r(w.base - ground + o.heightAboveGroundM),
        widthM: r(o.widthM), heightM: r(o.heightM)
      })
    }
  }
  return { source: sources.size === 1 ? [...sources][0] : 'mixed', openings }
}

// A conservative lower bound. If even the closest modelled opening is
// beyond the photo uncertainty, the observed location merits a second look.
// Matching centres alone cannot identify the type, size or number of openings.
export function nearestMask(box: Mask, wall: GameWall) {
  if (!wall.openings.length) return null
  return r(Math.min(...wall.openings.map(m => Math.hypot(
    m.centerM - box.centerM, m.heightAboveGroundM - box.heightAboveGroundM))))
}
