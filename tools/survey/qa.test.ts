import { test, expect } from 'bun:test'
import { box, coverage, lengthInside } from './qa-geometry.ts'
import { captureViewport, gameView, project, frameFile, frameKey } from './capture-view.ts'
import type { Facade } from './geo.ts'

const ring = [[0, 0], [10, 0], [10, 4], [0, 4]]

test('union coverage handles split shells and does not double-count overlaps', () => {
  const left = box([[0, 0], [5, 0], [5, 4], [0, 4]])
  const right = box([[8, 0], [5, 0], [5, 4], [8, 4]])
  expect(coverage(box(ring), [left, right, right])).toBe(0.8)
  expect(coverage(box(ring), [])).toBe(0)
  expect(coverage(box(ring), [box([...ring].reverse())])).toBe(1)
})

test('crossing lengths exclude walls and include short passages and concavities', () => {
  const notch = [[0, 0], [10, 0], [10, 4], [7, 4], [7, 1], [3, 1], [3, 4], [0, 4]]
  expect(lengthInside([-1, 2], [11, 2], notch)).toBeCloseTo(6, 8)
  expect(lengthInside([1, 0], [11, 0], ring)).toBe(0)
  expect(lengthInside([-1, 0], [0, 1], ring)).toBe(0)
  expect(lengthInside([11, 0.1], [9.9, 0.1], ring)).toBeCloseTo(0.1, 8)
  expect(lengthInside([1, 1], [2, 2], ring)).toBeCloseTo(Math.SQRT2, 8)
  expect(lengthInside([2, 2], [2, 2], ring)).toBe(0)
})

const camera = { x: 2, y: 3, z: 1, lat: 49.8, lon: 9.7, heading: 90, pitch: 0, fov: 90 }
test('grid-east camera and vertical game FoV agree with a horizontal 90° view', () => {
  const aspect = captureViewport.width / captureViewport.height
  expect(Math.tan(gameView(camera).fov * Math.PI / 360) * aspect).toBeCloseTo(1, 8)
  expect(project(camera, 12, 3, 1)?.u).toBeCloseTo(0.5, 8)
  expect(project(camera, 12, 3, 11)?.u).toBeCloseTo(1, 8)
  expect(project(camera, 12, 3 + 10 / aspect, 1)?.v).toBeCloseTo(0, 8)
  expect(project({...camera, pitch: 45}, 12, 13, 1)?.v).toBeCloseTo(0.5, 8)
  expect(project(camera, 1, 3, 1)).toBeNull()
})

test('cached captures are pose-specific and stay inside their output folder', () => {
  const f = { id: 'DEBY_LOD2_1-0', camera } as Facade
  expect(frameKey(f)).not.toBe(frameKey({...f, camera: {...camera, pitch: 1}}))
  expect(frameFile(f)).toEndWith('/DEBY_LOD2_1-0.webp')
  expect(() => frameFile({...f, id: '../escape'})).toThrow()
})

test('surface heights subtract terrain, ignore unknown cells and exclude the edge', async () => {
  const { surfaceEvidence } = await import('./qa-geometry.ts')
  expect(surfaceEvidence(ring, () => 10, () => null)).toBeNull()
  const valid = surfaceEvidence(ring, x => x, x => x < 0.6 ? 500 : x + 3.2)
  expect(valid?.medianHeightM).toBe(3.2)
  expect(valid?.aboveTwoMFraction).toBe(1)
  expect(valid?.unknown).toBe(0)
})
