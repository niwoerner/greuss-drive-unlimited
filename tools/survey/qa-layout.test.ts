import { test, expect } from 'bun:test'
import type { Facade } from './geo'
import { matchLayout, nearestMask, type MaterialWall } from './qa-layout'

const wall: MaterialWall = {
  id: 'one', start: [0,0], end: [6,0], width: 6, base: 11,
  eave: 6, slope: 0, index: 1, ridge: -2, grid: [0,0,0,0], profile: [0,0,0,1]
}
const f = { buildingId: 'one', widthM: 6, start: [0,0], end: [6,0] } as Facade

test('joinery texture coordinates account for orientation and terrain offset', () => {
  const shape = { ...wall, cuts: [0,0,0,0, 1,2.5,0.5,0.75] }
  const game = matchLayout({...f, start: f.end, end: f.start}, 10, [shape])
  expect(game?.openings).toEqual([{centerM: 5, heightAboveGroundM: 3.5, widthM: 1, heightM: 1.5}])
  expect(nearestMask({ ...game!.openings[0], centerM: 4.7, heightAboveGroundM: 3.1 }, game!)).toBe(0.5)
})

test('split spans map each centre once and exclude the neighbour', () => {
  const left = {...wall, width: 3, end: [3,0]}
  const right = {...wall, width: 3, start: [3,0]}
  const adjacent = {...wall, start: [0,0.12], end: [6,0.12]}
  expect(matchLayout(f, 11, [right, left, left, adjacent])?.openings.map(o => o.centerM)).toEqual([1.5,1.5,4.5,4.5])
  expect(matchLayout(f, 11, [left, {...right, id: 'another'}])).toBeNull()
  expect(matchLayout(f, 11, [left, adjacent])).toBeNull()
})

test('gate, ordinary bay and low garage masks use distinct layouts', () => {
  const gate = matchLayout(f, 11, [{...wall, grid: [1.5,2.2,2.7,-3]}])
  expect(gate?.openings).toEqual([{centerM: 2.7, heightAboveGroundM: 1.81, widthM: 3, heightM: 4.4}])
  const ordinary = matchLayout(f, 11, [{...wall, grid: [0.5,0.6,2,1]}])
  expect(ordinary?.openings[1]).toEqual({centerM: 4.5, heightAboveGroundM: 0.93, widthM: 1.18, heightM: 2.5})
  const garage = matchLayout(f, 11, [{...wall, index: 2, eave: 2.8}])
  expect(garage?.openings).toEqual([{centerM: 3, heightAboveGroundM: 1.18, widthM: 2.92, heightM: 2.36}])
  expect(nearestMask(gate!.openings[0], {source: 'shader', openings: []})).toBeNull()
})

test('float32 boundaries preserve two garage bays and a second storey', () => {
  const narrow = Math.fround(2.1)
  const facade = matchLayout({ ...f, widthM: 2.1, end: [2.1,0] }, 11,
    [{ ...wall, width: narrow, end: [narrow,0] }])
  expect(facade?.openings.length).toBe(2)
  const width = Math.fround(7.2)
  const garage = matchLayout({ ...f, widthM: 7.2, end: [7.2,0] }, 11,
    [{ ...wall, width, end: [width,0], index: 2, eave: 2.8 }])
  expect(garage?.openings.map(o => o.centerM)).toEqual([1.8,5.4])
  const house = matchLayout(f, 11, [{ ...wall, eave: Math.fround(5.12) }])
  expect(house?.openings.map(o => o.centerM)).toEqual([1.5,4.5,1.5,4.5])
})

test('recess back mirrors the signed shader bay count', () => {
  const front = matchLayout(f, 11, [{ ...wall, grid: [.5,.6,2,1] }])
  const back = matchLayout(f, 11, [{ ...wall, grid: [.5,.6,-2,1] }])
  expect(back).toEqual(front)
})
