import { expect, test } from 'bun:test'
import { streetFurniture } from '../../src/furniture.ts'
import type { World } from '../../src/scene.ts'
import { Heightfield } from '../../src/world/heightfield.ts'
import { terrainMesh } from '../../src/world/terrainMesh.ts'
import { benches, shelters, roadsideSolids } from '../../src/world/solids.ts'

// Geometry only. Atlas painting is covered by the browser captures.
function furniture(field: Heightfield) {
  const prior = Object.getOwnPropertyDescriptor(globalThis, 'document')
  const context = new Proxy({}, { get: () => () => {} })
  const canvas = { getContext: () => context }
  Object.defineProperty(globalThis, 'document', { configurable: true, value: { createElement: () => canvas } })
  try {
    return streetFurniture({ field } as World, terrainMesh(field))
  } finally {
    if (prior) Object.defineProperty(globalThis, 'document', prior)
    else Reflect.deleteProperty(globalThis, 'document')
  }
}

test('furniture stays in one batch without doubled triangles', () => {
  const field = new Heightfield({ cols: 3, rows: 3, x0: 0, z0: 0 }, new Float32Array(9))
  const mesh = furniture(field)
  expect(mesh.children).toHaveLength(0)
  expect(Array.isArray(mesh.material)).toBe(false)
  const p = mesh.geometry.getAttribute('position').array
  const triangles = new Set<string>()
  for (let i = 0; i < p.length; i += 9) {
    const corners = [i, i + 3, i + 6].map(j => p.slice(j, j + 3).join(','))
    triangles.add(corners.sort().join('|'))
  }
  expect(triangles.size).toBe(p.length / 9)
})

test('seat and shelter footings meet sloped ground and stay inside their collision rings', () => {
  const cols = 801, rows = 601
  const grade = (x: number) => x * 0.12
  const heights = new Float32Array(cols * rows)
  for (let i = 0; i < heights.length; i++) heights[i] = grade(i % cols - 400)
  const field = new Heightfield({ cols, rows, x0: -400, z0: -300 }, heights)
  const p = furniture(field).geometry.getAttribute('position')
  const rings = roadsideSolids([])
  for (const [index, [x, z, bearing]] of [...shelters, ...benches].entries()) {
    const angle = bearing * Math.PI / 180
    const c = -Math.cos(angle), s = Math.sin(angle)
    const right = (dx: number, dz: number) => dx * c - dz * s
    const front = (dx: number, dz: number) => dz * c + dx * s
    const [cx, cz] = rings[index].footprint[0]
    const w = Math.abs(right(cx - x, cz - z)), d = Math.abs(front(cx - x, cz - z))
    const buried = new Set<string>()
    const footHeights = [-Infinity, -Infinity]
    let excess = -Infinity
    for (let i = 0; i < p.count; i++) {
      const dx = p.getX(i) - x, dz = p.getZ(i) - z
      // Exclude the roof overhang and neighbouring stop poles.
      if (Math.hypot(dx, dz) > 1.95 || p.getY(i) - grade(x) > 2.1) continue
      const u = right(dx, dz), v = front(dx, dz)
      // Outer corners of each concrete seat plinth, clear of the seat boards.
      if (rings[index].low && Math.abs(u) > 0.8 && p.getY(i) - grade(x) < 0.3) {
        const side = u < 0 ? 0 : 1
        footHeights[side] = Math.max(footHeights[side], p.getY(i) - grade(x + Math.sign(u) * 0.71 * c))
      }
      excess = Math.max(excess, Math.abs(u) - w, Math.abs(v) - d)
      if (p.getY(i) < grade(p.getX(i)) && Math.abs(u) > w / 2 && Math.abs(v) > d / 2)
        buried.add([Math.sign(u), Math.sign(v)].join())
    }
    expect(excess).toBeLessThan(0.00005) // Float32 positions in world metres
    expect(buried.size).toBe(4)
    if (rings[index].low) for (const height of footHeights) expect(height).toBeCloseTo(0.096, 3)
  }
})
