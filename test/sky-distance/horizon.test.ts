import { expect, test } from 'bun:test'
import { Mesh, Texture } from 'three'
import { horizon } from '../../src/horizon.ts'
import type { World } from '../../src/scene.ts'
import { Heightfield } from '../../src/world/heightfield.ts'
import { terrainMesh } from '../../src/world/terrainMesh.ts'

// Skip texture painting in Bun. The browser check exercises real canvases.
function build(field: Heightfield) {
  const prior = Object.getOwnPropertyDescriptor(globalThis, 'document')
  const noop = () => ({ addColorStop() {} })
  const ctx = new Proxy({}, { get: () => noop })
  const canvas = { getContext: () => ctx }
  Object.defineProperty(globalThis, 'document', { configurable: true, value: { createElement: () => canvas } })
  try {
    return horizon({ field, roads: [], orthophoto: new Texture() } as unknown as World) as Mesh
  } finally {
    if (prior) Object.defineProperty(globalThis, 'document', prior)
    else Reflect.deleteProperty(globalThis, 'document')
  }
}

for (const info of [
  { x0: -349.5, z0: -299.5, cols: 700, rows: 600 },
  { x0: 3154.5, z0: -5228.5, cols: 319, rows: 802 },
  { x0: -4712.5, z0: 2190.5, cols: 1264, rows: 257 }
]) test(`landscape joins the terrain and stays outside it at ${info.x0}, ${info.z0}`, () => {
  const { cols, rows, x0, z0 } = info
  const heights = Float32Array.from({ length: cols * rows }, (_, i) => 50 + 4*Math.sin(i/23))
  const field = new Heightfield(info, heights)
  const { positions, uvs, nc, nr, stride } = terrainMesh(field)
  const x1 = x0 + (nc-1)*stride, z1 = z0 + (nr-1)*stride
  const land = build(field)
  const trees = land.children[0] as Mesh
  for (const mesh of [land, trees]) {
    const { attributes, index } = mesh.geometry
    expect(index!.count).toBeGreaterThan(0)
    for (const attr of Object.values(attributes)) expect(attr.array.every(Number.isFinite)).toBe(true)
    // Each face must lie entirely on the far side of at least one edge.
    // Checking vertices individually would miss a face cutting a corner.
    const p = attributes.position
    for (let i = 0; i < index!.count; i += 3) {
      const ids = [index!.getX(i), index!.getX(i+1), index!.getX(i+2)]
      if (ids.every(j => p.getX(j) <= x0) || ids.every(j => p.getX(j) >= x1) ||
          ids.every(j => p.getZ(j) <= z0) || ids.every(j => p.getZ(j) >= z1)) continue
      throw new Error(`${mesh.name} face ${i/3} overlaps terrain`)
    }
  }

  // Every consecutive pair on the surveyed rim must share a landscape edge,
  // with identical elevation and orthophoto coordinates on either side.
  const { position: p, uv } = land.geometry.attributes
  const rim = new Map<string, number>()
  for (let j = 0; j < p.count; j++)
    rim.set([p.getX(j), p.getY(j), p.getZ(j), uv.getX(j), uv.getY(j)].join(), j)
  const edges = new Set<number>()
  const idx = land.geometry.index!.array
  for (let i = 0; i < idx.length; i += 3)
    for (let j = 0; j < 3; j++) edges.add(idx[i+j]*p.count + idx[i+(j+1)%3])
  function vertex(i: number) {
    return rim.get([positions[3*i], positions[3*i+1], positions[3*i+2], uvs[2*i], uvs[2*i+1]].join())!
  }
  for (const [start, step, count] of [[0, 1, nc], [nc-1, nc, nr], [nc*nr-1, -1, nc], [nc*(nr-1), -nc, nr]])
    for (let i = start; i !== start + (count-1)*step; i += step)
      expect(edges.has(vertex(i)*p.count + vertex(i+step))).toBe(true)
})
