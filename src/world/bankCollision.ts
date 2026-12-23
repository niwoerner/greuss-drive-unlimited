import type { Heightfield } from './heightfield.ts'

// Paired DGM1 samples along the toe and crest of the steep Dorfplatz bank.
// A narrow terrain exclusion keeps the car from driving up or down the
// grade. It is not a surveyed wall and adds no visible structure.
const profile = [
  [-40.5, -107.5, -40.5, -110.5],
  [-38.5, -108.5, -38.5, -111.5],
  [-35.5, -110.5, -36.5, -112.5],
  [-32.5, -111.5, -32.5, -112.5],
  [-29.5, -112.5, -30.5, -113.5],
  [-27.5, -113.5, -28.5, -114.5],
  [-21.5, -119.5, -23.5, -120.5],
  [-20.5, -121.5, -22.5, -121.5],
  [-21.5, -123.5, -23.5, -122.5],
  [-23.5, -125.5, -25.5, -125.5]
]

export function bankCollision(field: Heightfield) {
  const { x0, z0, cols, rows } = field.info
  const inside = (x: number, z: number) => x >= x0 && z >= z0 && x <= x0 + cols - 1 && z <= z0 + rows - 1
  const toe: number[][] = [], crest: number[][] = []
  for (const [x, z, u, v] of profile) {
    if (!inside(x, z) || !inside(u, v)) return []
    if (!(field.sample(u, v) - field.sample(x, z) >= 1.5)) return []
    toe.push([x, z])
    crest.push([u, v])
  }
  return [{ footprint: toe.concat(crest.reverse()), low: true }]
}
