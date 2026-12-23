import { test, expect } from 'bun:test'
import { checkRoof } from './roof-check'
import { municipality, type Vec3 } from './municipality'
import { relabel, repairSurfaces } from './repair'
import { surfaceSampler } from './surface'

const b = { id: 'test', ground: 0, roof: 8, footprint: [[0, 0], [8, 0], [8, 6], [0, 6]] }
const ring: Vec3[] = [[0, 4, 0], [8, 8, 0], [8, 8, 6], [0, 4, 6], [0, 4, 0]]
const sample = (x: number) => 4 + x / 2

test('roof plane residual follows slope and ignores boundary and missing data', () => {
  const match = checkRoof(b, [ring], (x, z) => z < 0.8 ? 100 : sample(x))
  expect(match.samples).toBe(32 * 22)
  expect(match.value?.medianAbsoluteM).toBe(0)
  expect(checkRoof(b, [ring.toReversed()], x => sample(x + 2)).value?.medianM).toBe(1)
  expect(checkRoof(b, [ring], () => null).value).toBeNull()
  expect(checkRoof(b, [ring], x => x > 2 ? null : sample(x)).value).toBeNull()
})

test('retain coherent raised areas without interpreting them as architecture', () => {
  const check = checkRoof(b, [ring], (x, z) =>
    sample(x) + (x > 2 && x < 3 && z > 1 && z < 2 ? 2 : x === 5.1 && z === 4.1 ? 3 : 0))
  expect(check.value?.raisedRegions).toHaveLength(1)
  expect(check.value?.raisedRegions[0].areaM2).toBe(1)
  expect(check.value?.raisedRegions[0].excessM).toBe(2)
})

if (process.env.SURVEY_INTEGRATION === '1') {
  test('reviewed surface reassignment improves DOM match with original vertices', async () => {
    const { buildings, roofs, walls } = municipality()
    const targets = buildings.filter(b => b.id === relabel.buildingId)
    const surface = await surfaceSampler(targets)
    const original = new Set([...roofs.get(relabel.buildingId)!, ...walls.get(relabel.buildingId)!])
    const result = repairSurfaces(targets, roofs, walls, surface)
    expect(result.originalMedianAbsoluteM).toBe(6.63)
    expect(result.correctedMedianAbsoluteM).toBe(0.101)
    const used = [...roofs.get(relabel.buildingId)!, ...walls.get(relabel.buildingId)!]
    expect(used.every(ring => original.has(ring))).toBe(true)
    expect(new Set(used).size).toBe(original.size - 1)
  }, 30000)
}
