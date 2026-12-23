import type { Heightfield } from '../src/world/heightfield.ts'

// Sky visibility at street level. Rasterize the LoD2 roof pitches onto the DGM
// grid, then integrate the cosine-weighted horizon around each ground sample.
export function bakeSkylight(field: Heightfield, roofs: Float32Array) {
  const { x0, z0, cols, rows } = field.info
  const top = field.heights.slice()
  for (let i = 0; i < roofs.length; i += 9) {
    const x = roofs[i] - x0, z = roofs[i+2] - z0
    const ux = roofs[i+3] - x0 - x, uz = roofs[i+5] - z0 - z
    const vx = roofs[i+6] - x0 - x, vz = roofs[i+8] - z0 - z
    const det = ux * vz - vx * uz
    if (Math.abs(det) < 1e-6) continue
    const left = Math.max(0, Math.ceil(x + Math.min(0, ux, vx)))
    const right = Math.min(cols - 1, Math.floor(x + Math.max(0, ux, vx)))
    const north = Math.max(0, Math.ceil(z + Math.min(0, uz, vz)))
    const south = Math.min(rows - 1, Math.floor(z + Math.max(0, uz, vz)))
    for (let r = north; r <= south; r++) for (let c = left; c <= right; c++) {
      const u = ((c-x)*vz - (r-z)*vx) / det, v = ((r-z)*ux - (c-x)*uz) / det
      if (u < 0 || v < 0 || u + v > 1) continue
      const k = r * cols + c
      top[k] = Math.max(top[k], (1-u-v)*roofs[i+1] + u*roofs[i+4] + v*roofs[i+7])
    }
  }

  const rays = Array.from({ length: 32 }, (_, i) => {
    const a = (i + .5) * Math.PI / 16
    return [1,2,3,4,5,7,9,12,16,21,28,36,45].map(distance => {
      const dx = Math.round(distance * Math.cos(a)), dz = Math.round(distance * Math.sin(a))
      return { dx, dz, inv: 1 / Math.hypot(dx, dz) }
    })
  })
  const sky = new Uint8Array(top.length)
  for (let r = 0, k = 0; r < rows; r++) for (let c = 0; c < cols; c++, k++) {
    const y = field.heights[k] + .18
    let visible = 0
    for (const ray of rays) {
      let slope = 0
      for (const { dx, dz, inv } of ray) {
        if (c+dx < 0 || c+dx >= cols || r+dz < 0 || r+dz >= rows) break
        slope = Math.max(slope, (top[k + dz*cols + dx] - y) * inv)
      }
      visible += 1 / (1 + slope * slope)
    }
    sky[k] = Math.round(255 * visible / rays.length)
  }
  return sky
}
