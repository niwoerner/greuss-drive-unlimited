import { expect, test } from 'bun:test'
import * as THREE from 'three'
import { roofFrames } from '../src/roofFrames.ts'
import { observed, observedWalls } from '../src/observedFinishes.ts'
import type { World } from '../src/scene.ts'

test('roof texture frames follow the largest facet without crossing ridges or building boundaries', () => {
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute([
    0,0,0, 0,1.001,1, 1,0,0,
    0,0,0, 0,2,2, 2,0,0,
    0,0,0, 0,-1,1, 1,0,0,
    0,0,0, 0,1,1, 1,0,0
  ], 3))
  geo.computeVertexNormals()
  const normals = geo.getAttribute('normal').array.slice()
  expect([...roofFrames(geo, new Uint16Array([0,0,0,1]), 4)]).toEqual([3,3,6,9])
  expect(geo.getAttribute('normal').array).toEqual(normals)
})

test('wall finishes use local building indices and never share a legacy fallback key', () => {
  const table = (buildings: object) => observedWalls({ manifest: { buildings,
    worldHash: 'dac424a7718bae606fca489ed894e590d34cafe36cfc82a4214e332ba9093df5'
  } } as World)
  expect(table({}).has(-1)).toBe(false)
  const ids = [...new Set(observed.map(([key]) => key.split('-')[0]))].reverse()
  const mapped = table({ ids })
  expect(new Set(observed.map(([key]) => key)).size).toBe(observed.length)
  expect(ids.flatMap((id, i) => mapped.get(i)?.filter(([key]) => key.startsWith(id+'-')) ?? [])).toHaveLength(observed.length)
  expect(table({ ids: ['unknown'] }).size).toBe(0)
})
