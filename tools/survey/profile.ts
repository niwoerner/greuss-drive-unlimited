import type { Sample, Vec3 } from './municipality'

const mm = (v: number) => Math.round(v * 1000) / 1000
type Run = { start: number[], end: number[], widthM: number }
export type Station = { uM: number, terrainY: number, topY: number | null }

// Project original wall boundaries (including gable tips) into a vertical
// plane along the frontage. A run can combine edges within 15 mm of a line.
// Endpoints of perpendicular walls must never provide an apparent roofline.
export function wallProfile(f: Run, rings: Vec3[][], sample: Sample): Station[] {
  const [x, z] = f.start
  const dx = f.end[0] - x, dz = f.end[1] - z, length = Math.hypot(dx, dz)
  if (length < 0.001 || Math.abs(length - f.widthM) > 0.001) throw Error('Invalid wall length')
  const tx = dx / length, tz = dz / length
  const stations = new Set<number>()
  const steps = Math.ceil(f.widthM)
  for (let i = 0; i <= steps; i++) stations.add(mm(f.widthM * i / steps))
  const spans: { u: number, v: number, a: number, b: number }[] = []
  for (const ring of rings) {
    for (let i = 1; i < ring.length; i++) {
      const [ax, a, az] = ring[i - 1], [bx, b, bz] = ring[i]
      if (Math.abs((ax - x) * tz - (az - z) * tx) > 0.017 ||
          Math.abs((bx - x) * tz - (bz - z) * tx) > 0.017) continue
      const u = mm((ax - x) * tx + (az - z) * tz)
      const v = mm((bx - x) * tx + (bz - z) * tz)
      if (u === v || Math.min(u, v) >= f.widthM || Math.max(u, v) <= 0) continue
      for (const p of [u, v]) if (p > 0 && p < f.widthM) stations.add(p)
      spans.push({ u, v, a, b })
    }
  }
  return [...stations].sort((a, b) => a - b).map(uM => {
    const y = sample(x + tx * uM, z + tz * uM)
    if (y === null) throw Error('No terrain at ' + [x, z])
    let top = -Infinity
    for (const { u, v, a, b } of spans) {
      if (uM >= Math.min(u, v) && uM <= Math.max(u, v))
        top = Math.max(top, a + (b - a) * (uM - u) / (v - u))
    }
    return { uM, terrainY: mm(y), topY: Number.isFinite(top) ? mm(top) : null }
  })
}
