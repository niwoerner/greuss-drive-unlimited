import { expect, test } from 'bun:test'
import { wallProfile } from './profile'
import { municipality, terrainSampler, type Vec3 } from './municipality'
import { loadWorld } from '../../evals/lib'

test('gable tip survives sampling and perpendicular neighbours are ignored', () => {
  const ring: Vec3[] = [[0, 0, 0], [0, 4, 0], [1.25, 6, 0], [4, 4, 0], [4, 0, 0], [0, 0, 0]]
  const cross: Vec3[] = [[0, 0, 0], [0, 8, 0], [0, 9, 3], [0, 0, 0]]
  const wall = { start: [0, 0], end: [4, 0], widthM: 4 }
  const sample = (x: number) => 0.25 * x
  const forward = wallProfile(wall, [ring, cross], sample)
  expect(forward.map(p => p.uM)).toEqual([0, 1, 1.25, 2, 3, 4])
  expect(forward.map(p => p.topY)).toEqual([4, 5.6, 6, 5.455, 4.727, 4])
  expect(forward.at(-1)?.terrainY).toBe(1)
  const reverse = wallProfile({ ...wall, start: wall.end, end: wall.start }, [ring, cross], sample)
  expect(reverse.map(p => p.topY)).toEqual(forward.map(p => p.topY).reverse())
  expect(wallProfile(wall, [cross], sample).every(p => p.topY === null)).toBe(true)
  expect(() => wallProfile(wall, [ring], () => null)).toThrow('No terrain')
})

// The ordinary repository test loop doesn't require the extended tiles.
if (process.env.SURVEY_INTEGRATION === '1') {
  test('municipal inventory preserves all compiled coordinates and original IDs', () => {
    const { buildings, walls } = municipality()
    expect(walls.size).toBe(1744)
    expect(buildings.filter(b => b.inWorld)).toHaveLength(977)
    expect(buildings.filter(b => b.addressStreet)).toHaveLength(526)
  })
  test('all DGM centres and samples across the tile seam reproduce the compiler', async () => {
    const sample = await terrainSampler()
    const { field } = loadWorld()
    let max = 0
    for (let z = -299.5; z < 300; z++) for (let x = -349.5; x < 350; x++) {
      max = Math.max(max, Math.abs((sample(x, z) ?? NaN) - field.sample(x, z)))
    }
    expect(max).toBe(0)
    expect(sample(-23, 0)).toBeCloseTo(field.sample(-23, 0), 6)
    expect(sample(1e6, 1e6)).toBeNull()
  }, 60000)
}
