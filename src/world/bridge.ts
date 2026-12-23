import type { Heightfield } from './heightfield.ts'

type Footprint = { id: string; footprint: number[][] }
type Road = { id: number; highway: string; width: number; points: number[][] }

// The pinned OSM asphalt bridge (layer 1) crosses the low LoD2 object
// below. DOP20 shows the pale lane; DOM20 agrees with its planar top to
// 15 cm median absolute error. DGM1 is bare earth under the bridge.
const bridgeId = 'DEBY_LOD2_107643414'
const west = -980.226,
  east = -968.099
const grade = 0.198 / (east - west)
export const deckY = (x: number) => -7.999 + grade * (x - west) + 0.025

export function bridgeSupport(field: Heightfield, roads: Road[], buildingIds?: string[]) {
  if (!buildingIds?.includes(bridgeId)) return
  const road = roads.find((r) => r.id === 38913580 && r.highway === 'service')
  if (!road || road.width !== 3.5 || road.points.length < 2) return
  const [x0, , z0] = road.points[0],
    [x1, , z1] = road.points.at(-1)!
  // Fail closed on a changed or clipped alignment. No heuristic exemption
  // for other buildings, tracks or private drives.
  if (Math.hypot(x0 + 978.501, z0 - 741.672) > 0.02 || Math.hypot(x1 + 969.186, z1 - 741.957) > 0.02) return
  const axis = (x: number) => z0 + ((z1 - z0) * (x - x0)) / (x1 - x0)
  if (road.points.some(([x, , z]) => Math.abs(z - axis(x)) > .02)) return
  const half = road.width / 2
  const { x0: gx, z0: gz, cols, rows } = field.info
  if (gx > west - 3 || gx + cols < east + 3 || gz > 735 || gz + rows < 749) return
  // Raise the shared in-memory driving and render grids. Include both
  // adjacent 2 m mesh rows for the tyres, taper through the abutments,
  // and leave all compiled terrain samples untouched on disk.
  for (let col = Math.ceil(west - 3 - gx); col <= east + 2 - gx; col++) {
    const x = gx + col
    const weight = Math.min(1, (x - west + 3) / 1.5, (east + 2 - x) / 1.5)
    for (let row = Math.ceil(738.5 - gz); row <= 746.5 - gz; row++) {
      const index = row * cols + col
      const old = field.heights[index]
      field.heights[index] = old + Math.max(0, deckY(x) - old) * weight
    }
  }

  // Redrape only local road vertices. Shared end points must agree.
  for (const { points } of roads)
    for (const p of points) {
      if (p[0] >= west - 4 && p[0] <= east + 4 && p[2] >= 737.5 && p[2] <= 747.5) p[1] = field.sample(p[0], p[2])
    }

  // Clip the footprint along the two lane edges to keep both shoulders solid.
  function sides(record: Footprint): Footprint[] {
    if (record.id !== bridgeId) return [record]
    const { id, footprint } = record
    return [-1, 1].map((side) => {
      const clipped: number[][] = []
      for (let i = 0; i < footprint.length; i++) {
        const [ax, az] = footprint[i],
          [bx, bz] = footprint[(i + 1) % footprint.length]
        const a = (az - axis(ax)) * side - half,
          b = (bz - axis(bx)) * side - half
        if (a >= 0) clipped.push([ax, az])
        if ((a >= 0) !== (b >= 0)) {
          const t = a / (a - b)
          clipped.push([ax + (bx - ax) * t, az + (bz - az) * t])
        }
      }
      return { id, footprint: clipped }
    })
  }
  return { west, east, axis, half, sides }
}
