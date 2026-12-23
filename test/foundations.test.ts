import { expect, test } from 'bun:test'
import * as THREE from 'three'
import { foundations } from '../src/foundations.ts'
import type { World } from '../src/scene.ts'
import { Heightfield } from '../src/world/heightfield.ts'
import { terrainMesh } from '../src/world/terrainMesh.ts'

function fixture() {
  const field = new Heightfield({x0:0,z0:0,cols:5,rows:5},new Float32Array(25))
  // One level wall whose ends touch the ground. A hollow opens halfway along.
  field.heights[12] = -.67
  const mesh = terrainMesh(field)
  const world = {
    manifest: {buildings:{ids:['test']}}, roads: [], ids:new Uint16Array([0]), roofFloats:0,
    field, triangles:new Float32Array([0,0,2, 4,0,2, 0,3,2]), stucco:new THREE.Texture()
  } as unknown as World
  return { world, mesh }
}

test('fill a hollow strictly beneath its existing edge without editing wall or grade', () => {
  const {world,mesh} = fixture()
  const original = world.triangles.slice(), terrain = mesh.positions.slice()
  const base = foundations(world,mesh)!
  const points = base.geometry.getAttribute('position')
  expect(points.count).toBe(4)
  expect(points.getY(0)).toBeLessThan(-.67)
  expect(points.getY(3)).toBe(0)
  expect([0,1,2,3].map(i=>points.getZ(i))).toEqual([2,2,2,2])
  expect(world.triangles).toEqual(original)
  expect(mesh.positions).toEqual(terrain)
  expect(base.castShadow).toBe(false)
})

test('skip road corridors, bridge, old benchmark and intact grade', () => {
  const {world,mesh} = fixture()
  world.roads.push({id:42,width:2,highway:'service',points:[[2,0,1],[2,0,3]]})
  expect(foundations(world,mesh)).toBeUndefined()
  world.roads.length=0
  world.manifest.buildings.ids=['DEBY_LOD2_107643414']
  expect(foundations(world,mesh)).toBeUndefined()
  delete world.manifest.buildings.ids
  expect(foundations(world,mesh)).toBeUndefined()
  world.manifest.buildings.ids=['test']
  world.field.heights.fill(0)
  expect(foundations(world,terrainMesh(world.field))).toBeUndefined()
})
