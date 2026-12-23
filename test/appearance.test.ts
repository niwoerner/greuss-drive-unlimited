import { expect, test } from 'bun:test'
import { existsSync } from 'node:fs'
import { appearanceSeeds } from '../src/appearanceSeeds.ts'

test('existing benchmark seeds remain local', () => {
  expect(appearanceSeeds(4)).toEqual([0,1,2,3])
})

test.skipIf(!existsSync('public/village-index.json'))('shared buildings agree without aliasing reflection rows', async () => {
  const { worlds } = await Bun.file('public/village-index.json').json()
  const seen = new Map<string,number>()
  let overlaps = 0
  for (const { id } of worlds) {
    const { buildings } = await Bun.file('public/'+id+'/manifest.json').json()
    const seeds = appearanceSeeds(buildings.count, buildings.ids)
    expect(new Set(seeds).size).toBe(buildings.count)
    if (id === 'village' || id === 'village-industrial') expect(seeds).toEqual(appearanceSeeds(buildings.count))
    for (const [i,key] of buildings.ids.entries()) {
      if (seen.has(key)) {
        overlaps++
        expect(seeds[i]).toBe(seen.get(key)!)
      }
      seen.set(key,seeds[i])
    }
  }
  expect(overlaps).toBe(37)
})
