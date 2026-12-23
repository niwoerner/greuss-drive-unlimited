import { expect, test } from 'bun:test'
import { Texture } from 'three'
import { parkedCar } from '../../src/parked.ts'
import type { World } from '../../src/scene.ts'
import { Heightfield } from '../../src/world/heightfield.ts'
import { parking, vehicleDimensions } from '../../src/world/parking.ts'

// Empty surroundings isolate the mesh from the local reflection map.
const field = new Heightfield({ cols: 1, rows: 1, x0: 0, z0: 0 }, new Float32Array(1))
const world = { field, triangles: new Float32Array(), roofFloats: 0 } as World
const fleet = parking.map(([x, z, , paint, model]) => {
  const build = () => parkedCar(new Texture(), paint, world, [x, z], model)
  return { model, build, car: build() }
})

for (const { model, build, car } of fleet) {
  const { width, length, halfTrack, halfBase } = vehicleDimensions[model]
  const g = car.geometry, p = g.getAttribute('position')

  test(`${model} fits its collision rectangle and contacts all four tyre sites`, () => {
    g.computeBoundingBox()
    const { min, max } = g.boundingBox!
    expect(Math.max(-min.x, max.x)).toBeLessThanOrEqual(width / 2 + 1e-6)
    expect(Math.max(-min.z, max.z)).toBeLessThanOrEqual(length / 2 + 1e-6)
    expect(min.y).toBeGreaterThanOrEqual(-.01)

    // On a flat surface the tread must straddle the centre of each contact shadow.
    for (const x of [-halfTrack, halfTrack]) for (const z of [-halfBase, halfBase]) {
      const tread: number[] = []
      for (let i = 0; i < p.count; i++) {
        if (p.getY(i) <= .001 && Math.abs(p.getZ(i) - z) < .05 && Math.abs(p.getX(i) - x) < .12) {
          tread.push(p.getX(i))
        }
      }
      expect(Math.min(...tread)).toBeLessThan(x)
      expect(Math.max(...tread)).toBeGreaterThan(x)
    }
  })

  test(`${model} stays within one opaque draw per pass and the mesh budget`, () => {
    expect(car.children).toHaveLength(0)
    expect(!Array.isArray(car.material) && !car.material.transparent).toBe(true)
    expect(g.index!.count / 3).toBeLessThanOrEqual(5300)
    expect(p.count).toBeLessThanOrEqual(4800)
  })

  test(`${model} rebuilds identical indexed geometry`, () => {
    const next = build().geometry
    expect(next.index!.array).toEqual(g.index!.array)
    for (const [name, attribute] of Object.entries(g.attributes)) {
      expect(attribute.array.every(Number.isFinite)).toBe(true)
      expect(next.getAttribute(name).array).toEqual(attribute.array)
    }
  })
}

test('the upright city roof extends farther than the swept compact roof after scaling', () => {
  const profiles = Object.fromEntries(fleet.map(({ model, car }) => {
    const g = car.geometry, p = g.getAttribute('position')
    g.computeBoundingBox()
    const roof: number[] = []
    for (let i = 0; i < p.count; i++) {
      if (p.getY(i) > .94 * g.boundingBox!.max.y) roof.push(p.getZ(i))
    }
    return [model, (Math.max(...roof) - Math.min(...roof)) / vehicleDimensions[model].length]
  }))
  // At least four percentage points of body length between neighbouring profiles.
  expect(profiles.city - profiles.red).toBeGreaterThan(.04)
  expect(profiles.red - profiles.compact).toBeGreaterThan(.04)
})
