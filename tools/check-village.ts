// Run after bun run compile:village. No browser or downloads required.
import { strict as assert } from 'node:assert'
import { createHash } from 'node:crypto'
import { obstacles } from '../src/sim/obstacles.ts'
import { Heightfield } from '../src/world/heightfield.ts'

type Building = { id: string, footprint: number[][], addressStreet?: string }
const buildings: Building[] = await Bun.file('data/survey/buildings.json').json()
const expected = new Map(buildings.map(b => [b.id, b]))
const seen = new Set<string>()
const index = await Bun.file('public/village-index.json').json()
const original = new Float32Array(await Bun.file('public/world/terrain.bin').arrayBuffer())
const old = (await Bun.file('public/world/manifest.json').json()).terrain
for (const { id, spawn, west, north, east, south } of index.worlds) {
  const file = (name: string) => Bun.file('public/' + id + '/' + name)
  const manifest = await file('manifest.json').json()
  for (const [name, info] of Object.entries(manifest.files) as [string, { sha256: string }][]) {
    assert.equal(createHash('sha256').update(await file(name).bytes()).digest('hex'), info.sha256, id + '/' + name)
  }
  const field = new Heightfield(manifest.terrain, new Float32Array(await file('terrain.bin').arrayBuffer()))
  const { cols, rows, x0, z0 } = field.info
  assert.deepEqual([x0,z0,cols,rows], [west+.5,north+.5,east-west,south-north])
  assert.equal(field.heights.length, rows*cols)
  assert(field.heights.every(Number.isFinite))
  const list: Building[] = await file('buildings.json').json()
  assert.deepEqual(list.map(b => b.id), manifest.buildings.ids)
  for (const b of list) {
    assert.deepEqual(b.footprint,expected.get(b.id)?.footprint)
    seen.add(b.id)
  }
  const [x,z,heading] = spawn
  assert(x > west && x < east && z > north && z < south)
  assert(!obstacles(list).blocked(x,z,heading*Math.PI/180))
  if (id === 'village') {
    const ids = new Set(list.map(b => b.id))
    assert(buildings.filter(b => b.addressStreet).every(b => ids.has(b.id)))
    for (let i=0; i<original.length; i++) {
      assert.equal(field.at(old.x0-x0+i%old.cols, old.z0-z0+Math.floor(i/old.cols)), original[i])
    }
  }
  console.log(id, list.length, 'buildings, clear spawn')
}
assert.deepEqual(seen, new Set(expected.keys()))
console.log('Verified', seen.size, 'unique buildings and', original.length, 'shared terrain samples')
