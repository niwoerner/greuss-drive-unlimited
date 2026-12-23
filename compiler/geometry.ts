import earcut from 'earcut'

export type Ring = number[][] // [x, y, z] game coords
export function triangulate(ring: Ring, out: number[], ids: number[], id: number) {
  const pts = ring.slice(0, -1) // GML rings repeat the first point
  if (pts.length < 3) return
  const n = [0, 0, 0] // Newell normal
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length]
    n[0] += (a[1] - b[1]) * (a[2] + b[2])
    n[1] += (a[2] - b[2]) * (a[0] + b[0])
    n[2] += (a[0] - b[0]) * (a[1] + b[1])
  }
  const drop = Math.abs(n[0]) > Math.abs(n[1]) ? (Math.abs(n[0]) > Math.abs(n[2]) ? 0 : 2) : Math.abs(n[1]) > Math.abs(n[2]) ? 1 : 2
  const [u, v] = [0, 1, 2].filter((k) => k !== drop)
  const tris = earcut(pts.flatMap((p) => [p[u], p[v]]))
  for (let t = 0; t < tris.length; t += 3) {
    let [a, b, c] = [pts[tris[t]], pts[tris[t + 1]], pts[tris[t + 2]]]
    const e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], e2 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]]
    const cross = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]]
    if (cross[0] * n[0] + cross[1] * n[1] + cross[2] * n[2] < 0) [b, c] = [c, b] // keep the ring's facing
    out.push(...a, ...b, ...c)
    ids.push(id)
  }
}

// Only 1% of ways carry a width tag, so widths come from this table (assumption, see docs/DATA.md).
export const roadWidths: Record<string, number> = {
  primary: 7, secondary: 6.5, tertiary: 6, unclassified: 5, residential: 5, living_street: 4.5,
  pedestrian: 4, service: 3.5, track: 3, footway: 1.5, path: 1.5, cycleway: 2, steps: 1.5
}
