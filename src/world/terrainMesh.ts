// Render mesh for the terrain: every `stride`-th DGM1 pixel centre, two triangles per cell
// split NW/SE except at the locally refined Dorfplatz bank. Shared by the renderer and the geography eval.
import { bank, bankHeight } from './stopTerrain/bank.ts'
import type { Heightfield } from './heightfield.ts'

export const terrainStride = 2

type TerrainMesh = {
  positions: Float32Array
  uvs: Float32Array
  indices: Uint32Array
  nc: number
  nr: number
  stride: number
  bankCells?: Map<number, number[]>
}

export function terrainMesh(field: Heightfield, stride = terrainStride): TerrainMesh {
  const { cols, rows, x0, z0 } = field.info
  const nc = Math.floor((cols - 1) / stride) + 1
  const nr = Math.floor((rows - 1) / stride) + 1
  const patch = stride === 2 ? bank(field, nc, nr) : undefined
  const vertices = nc * nr + (patch?.vertices ?? 0)
  const positions = new Float32Array(vertices * 3)
  const uvs = new Float32Array(vertices * 2)
  for (let r = 0; r < nr; r++)
    for (let c = 0; c < nc; c++) {
      // The photo spans pixel edges; DGM1 vertices sit on metre pixel centres.
      uvs[(r * nc + c) * 2] = (c * stride + 0.5) / cols
      uvs[(r * nc + c) * 2 + 1] = 1 - (r * stride + 0.5) / rows
      const i = (r * nc + c) * 3
      positions[i] = x0 + c * stride
      positions[i + 1] = field.at(c * stride, r * stride)
      positions[i + 2] = z0 + r * stride
    }
  const indices = new Uint32Array((nc - 1) * (nr - 1) * 6 + (patch?.extraIndices ?? 0))
  let k = 0
  for (let r = 0; r < nr - 1; r++)
    for (let c = 0; c < nc - 1; c++) {
      const a = r * nc + c, b = a + 1, d = a + nc, e = d + 1
      indices.set([a, d, e, a, e, b], k) // counter-clockwise seen from above (+y)
      k += 6
    }
  patch?.write(positions, uvs, indices)
  return { positions, uvs, indices, nc, nr, stride, bankCells: patch?.triangles }
}

// Height of the mesh surface at (x, z), matching the triangle split above.
export function meshHeight(mesh: ReturnType<typeof terrainMesh>, field: Heightfield, x: number, z: number) {
  const { x0, z0 } = field.info
  const fx = (x - x0) / mesh.stride, fz = (z - z0) / mesh.stride
  const c = Math.min(mesh.nc - 2, Math.max(0, Math.floor(fx))), r = Math.min(mesh.nr - 2, Math.max(0, Math.floor(fz)))
  const faces = mesh.bankCells?.get(r * mesh.nc + c)
  if (faces) {
    const y = bankHeight(mesh.positions, faces, x, z)
    if (y !== undefined) return y
  }
  const tx = fx - c, tz = fz - r
  const h = (cc: number, rr: number) => mesh.positions[(rr * mesh.nc + cc) * 3 + 1]
  const a = h(c, r), b = h(c + 1, r), d = h(c, r + 1), e = h(c + 1, r + 1)
  return tz >= tx ? a + (e - d) * tx + (d - a) * tz : a + (b - a) * tx + (e - b) * tz
}
