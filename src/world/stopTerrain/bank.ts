import type { Heightfield } from '../heightfield.ts'

// The curved yard edge behind Dorfplatz drops nearly 3 m in one DGM1
// interval. Retain the intermediate samples where the coarse mesh misses by over 20 cm.
export function bank(field: Heightfield, nc: number, nr: number) {
  const { x0, z0, cols, rows } = field.info
  // Check the five omitted DGM1 samples per cell, including the NW-SE
  // diagonal. A steep but planar slope needs no extra triangles.
  const cells = new Set<number>()
  const error = (a: number, b: number, mid: number) => Math.abs((a + b) / 2 - mid)
  for (let r = Math.max(0, Math.ceil((-128 - z0) / 2)); r < nr - 1 && z0 + 2 * r < -105; r++)
    for (let c = Math.max(0, Math.ceil((-48 - x0) / 2)); c < nc - 1 && x0 + 2 * c < -19; c++) {
      const h = (i: number, j: number) => field.at(2 * c + i, 2 * r + j)
      const a = h(0, 0), b = h(2, 0), d = h(0, 2), e = h(2, 2)
      const miss = Math.max(error(a, b, h(1, 0)), error(d, e, h(1, 2)),
        error(a, d, h(0, 1)), error(b, e, h(2, 1)), error(a, e, h(1, 1)))
      if (miss > .2) cells.add(r * nc + c)
    }
  if (!cells.size) return

  // Share all inserted vertices. At the perimeter use one unsplit
  // edge per coarse neighbour, avoiding T-junctions.
  const added = new Map<number, number>()
  const triangles = new Map<number, number[]>()
  const heights: number[] = []
  const first = nc * nr
  function vertex(i: number, j: number) {
    const key = j * cols + i
    const existing = added.get(key)
    if (existing !== undefined) return existing
    const index = first + added.size
    added.set(key, index)
    heights.push(field.at(i, j))
    return index
  }
  const y = (v: number) => v < first ? field.at(2 * (v % nc), 2 * Math.floor(v / nc)) : heights[v - first]
  let extraIndices = 0
  for (const cell of cells) {
    const i = 2 * (cell % nc), j = 2 * Math.floor(cell / nc)
    const ring = [cell]
    if (cells.has(cell - 1)) ring.push(vertex(i, j + 1))
    ring.push(cell + nc)
    if (cells.has(cell + nc)) ring.push(vertex(i + 1, j + 2))
    ring.push(cell + nc + 1)
    if (cells.has(cell + 1)) ring.push(vertex(i + 2, j + 1))
    ring.push(cell + 1)
    if (cells.has(cell - nc)) ring.push(vertex(i + 1, j))
    const center = vertex(i + 1, j + 1)
    // A unit square exists wherever both adjacent edges split.
    // Use its shorter 3D diagonal to follow the grade around bends.
    const faces: number[] = []
    const flip = ring.map((v, k) => {
      const a = ring[(k + ring.length - 1) % ring.length], b = ring[(k + 1) % ring.length]
      return v < first && a >= first && b >= first && Math.abs(y(a) - y(b)) < Math.abs(y(center) - y(v))
    })
    for (let k = 0; k < ring.length; k++) {
      const next = (k + 1) % ring.length
      if (flip[k]) {
        const a = ring[(k + ring.length - 1) % ring.length], b = ring[next]
        faces.push(a, ring[k], b, center, a, b)
      } else if (!flip[next]) faces.push(center, ring[k], ring[next])
    }
    triangles.set(cell, faces)
    extraIndices += faces.length - 6
  }

  function write(positions: Float32Array, uvs: Float32Array, indices: Uint32Array) {
    for (const [key, v] of added) {
      const i = key % cols, j = Math.floor(key / cols)
      positions.set([x0 + i, y(v), z0 + j], v * 3)
      uvs.set([(i + .5) / cols, 1 - (j + .5) / rows], v * 2)
    }
    // churchGrounds replaces cells using fixed row-major offsets.
    // Keep the first two triangles in place, append only the surplus.
    let tail = indices.length - extraIndices
    for (const [cell, faces] of triangles) {
      indices.set(faces.slice(0, 6), 6 * (cell - Math.floor(cell / nc)))
      indices.set(faces.slice(6), tail)
      tail += faces.length - 6
    }
  }

  return { vertices: added.size, extraIndices, write, triangles }
}

// Interpolate the actual fan, including the transitions to the 2 m grid.
export function bankHeight(p: Float32Array, faces: number[], x: number, z: number) {
  for (let i = 0; i < faces.length; i += 3) {
    const a = 3 * faces[i], b = 3 * faces[i + 1], c = 3 * faces[i + 2]
    const dx = x - p[a], dz = z - p[a + 2]
    const bx = p[b] - p[a], bz = p[b + 2] - p[a + 2], cx = p[c] - p[a], cz = p[c + 2] - p[a + 2]
    const det = bx * cz - bz * cx
    const u = (dx * cz - dz * cx) / det, v = (dz * bx - dx * bz) / det
    if (u >= 0 && v >= 0 && u + v <= 1) return p[a + 1] + u * (p[b + 1] - p[a + 1]) + v * (p[c + 1] - p[a + 1])
  }
}
