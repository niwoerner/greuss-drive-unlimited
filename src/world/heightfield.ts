// Bare-earth heights on the original DGM1 pixel centres, in game coordinates.
// Row 0 is the northern edge; rows run south (+z), columns run east (+x), 1 m apart.
export type HeightfieldInfo = { cols: number; rows: number; x0: number; z0: number }

export class Heightfield {
  constructor(
    readonly info: HeightfieldInfo,
    readonly heights: Float32Array
  ) {}

  at(col: number, row: number) {
    const { cols, rows } = this.info
    col = Math.min(cols - 1, Math.max(0, col))
    row = Math.min(rows - 1, Math.max(0, row))
    return this.heights[row * cols + col]
  }

  // Bilinear between pixel centres; positions outside the slice use the nearest edge.
  sample(x: number, z: number) {
    const fx = x - this.info.x0
    const fz = z - this.info.z0
    const c = Math.floor(fx)
    const r = Math.floor(fz)
    const tx = Math.min(1, Math.max(0, fx - c))
    const tz = Math.min(1, Math.max(0, fz - r))
    const a = this.at(c, r) + (this.at(c + 1, r) - this.at(c, r)) * tx
    const b = this.at(c, r + 1) + (this.at(c + 1, r + 1) - this.at(c, r + 1)) * tx
    return a + (b - a) * tz
  }

  // Height gradient (dy/dx, dy/dz) by central differences over 1 m.
  slope(x: number, z: number): [number, number] {
    return [(this.sample(x + 0.5, z) - this.sample(x - 0.5, z)), (this.sample(x, z + 0.5) - this.sample(x, z - 0.5))]
  }
}
