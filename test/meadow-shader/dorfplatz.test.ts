import { expect, test } from 'bun:test'
import { apron, beds, planes } from '../../src/meadowShader/dorfplatz.ts'

function inside(rings: typeof apron, x: number, z: number) {
  return rings.some(ring => planes(ring).every(([a,b,c]) => a*x+b*z+c <= 1e-6))
}

test('Dorfplatz apron wraps the four planted pockets and stops below the bank', () => {
  for (const [x,z] of [[-22,-97],[-10,-101],[-10,-120],[-37,-91]]) {
    expect(inside(apron,x,z)).toBe(true)
    expect(inside(beds,x,z)).toBe(true)
  }
  for (const [x,z] of [[-33,-101],[-19,-102],[-16,-116],[-22.98,-113.45]]) {
    expect(inside(apron,x,z)).toBe(true)
    expect(inside(beds,x,z)).toBe(false)
  }
  for (const [x,z] of [[-32.5,-111.5],[-39.35,-95.9],[-42.6,-107.64]]) {
    expect(inside(apron,x,z)).toBe(false)
  }
})
