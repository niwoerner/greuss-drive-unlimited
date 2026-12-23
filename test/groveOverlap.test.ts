import { test, expect } from 'bun:test'
import { stitchGroves } from '../compiler/stitchGroves.ts'

const tree = (x: number, score: number) => ({
  x, z: 20, score, radius: 3, spread: 4, warmth: 0.3, shade: 0.2, y: 1
})
function sheet(x0: number, ...trees: ReturnType<typeof tree>[]) {
  return { info: {cols: 100, rows: 50, x0, z0: 0}, blocked: new Uint8Array(5000), trees }
}

test('overlapping sheets share the same tree and radius even if only one nominated it', () => {
  const a = sheet(0,tree(12,1),tree(54,4))
  const b = sheet(40,tree(56,8),tree(122,5))
  const c = sheet(46)
  const [left,right,middle] = stitchGroves([a,b,c]).map(s=>s.trees)
  expect(left.map(t=>t[0])).toEqual([56])
  expect(right.map(t=>t[0])).toEqual([56,122])
  expect(middle).toEqual(right)
  expect(left[0]).toEqual(right[0])
})

test('a reservation only present in the other sheet suppresses the crown in both', () => {
  const a = sheet(0,tree(52,1))
  const b = sheet(40)
  b.blocked[20*100+16]=1
  expect(stitchGroves([a,b]).map(s=>s.trees)).toEqual([[],[]])
})

test('disjoint sheets need no shared tree data', () => {
  const sheets = stitchGroves([sheet(0,tree(12,1)), sheet(100,tree(125,2))])
  expect(sheets).toEqual([{bounds:[],trees:[]},{bounds:[],trees:[]}])
})
