import { expect, test } from 'bun:test'
import { dorfGrip } from '../src/dorfGrip.ts'
import { roadSurface } from '../src/sim/roadSurface.ts'
import { Heightfield } from '../src/world/heightfield.ts'
import { terrainMesh } from '../src/world/terrainMesh.ts'

function fixture() {
  const info = {cols:51, rows:51, x0:-49.5, z0:-129.5}
  const field = new Heightfield(info, new Float32Array(info.cols*info.rows))
  const mesh = terrainMesh(field)
  const normals = new Float32Array(mesh.positions.length)
  for (let i=1; i<normals.length; i+=3) normals[i] = 1
  const grid = new Uint8Array(16*info.cols*info.rows).fill(255)
  const front = new Uint8Array(grid.length/2)
  const road = roadSurface(info,grid,front)
  const grip = dorfGrip(road,info,mesh,normals)
  const at = (x:number,z:number) => (z-info.z0)*4*info.cols+(x-info.x0)*2
  return { grid, front, road, grip, at, normals }
}

test('existing Dorfplatz paving has dry sett grip inside the court only', () => {
  const {grip,road} = fixture()
  for (const [x,z] of [[-19,-102],[-16,-116],[-33,-101]]) {
    expect(road(x,z)).toBe(.57)
    expect(grip(x,z)).toBe(.84)
  }
  for (const [x,z] of [[-22,-97],[-10,-101],[-10,-120],[-37,-91],[-32.5,-111.5],[-5,-90]]) {
    expect(grip(x,z)).toBe(road(x,z))
  }
})

test('retain lane, walk margin, track, wall and steep bank classifications', () => {
  const {grid,front,road,grip,at,normals} = fixture()
  for (const [x,z,channel,value] of [
    [-19,-102,0,66], [-16,-116,0,119], [-33,-101,2,70], [-32,-100,1,1], [-30,-103,3,80]
  ]) {
    const k = at(x,z)
    grid[4*k+channel] = value
    if (channel === 0) front[2*k] = 255
    expect(grip(x,z)).toBe(road(x,z))
  }
  expect(grip(-19,-100)).toBe(.84)
  for (let i=0; i<normals.length; i+=3) {
    normals[i] = .8
    normals[i+1] = .6
  }
  expect(grip(-19,-100)).toBe(.57)
})
