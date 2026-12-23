import { apron, beds, planes } from './meadowShader/dorfplatz.ts'
import type { roadSurface, RoadSurface } from './sim/roadSurface.ts'
import type { HeightfieldInfo } from './world/heightfield.ts'
import type { terrainMesh } from './world/terrainMesh.ts'

type Terrain = ReturnType<typeof terrainMesh>
const court = apron.map(planes), islands = beds.map(planes)

function distance(rings: typeof court, x: number, z: number) {
  let nearest = Infinity
  for (const ring of rings) {
    let edge = -Infinity
    for (const [a,b,c] of ring) edge = Math.max(edge, a*x+b*z+c)
    nearest = Math.min(nearest, edge)
  }
  return nearest
}

function smooth(a: number, b: number, x: number) {
  const t = Math.min(1, Math.max(0, (x-a)/(b-a)))
  return t*t*(3-2*t)
}

// Interpolate vertex normals over the same terrain triangles as the
// parking material, including the refined strip behind the shelter.
function up(mesh: Terrain, normals: ArrayLike<number>, u: number, v: number, x: number, z: number) {
  const col = Math.floor(u/mesh.stride), row = Math.floor(v/mesh.stride)
  const cell = row*mesh.nc+col
  const fan = mesh.bankCells?.get(cell)
  const faces = fan ?? mesh.indices, start = fan ? 0 : (cell-row)*6
  const p = mesh.positions
  for (let i=start; i<start+(fan?.length ?? 6); i+=3) {
    const a=3*faces[i], b=3*faces[i+1], c=3*faces[i+2]
    const dx=x-p[a], dz=z-p[a+2]
    const bx=p[b]-p[a], bz=p[b+2]-p[a+2], cx=p[c]-p[a], cz=p[c+2]-p[a+2]
    const det=bx*cz-bz*cx
    if (!det) continue
    const s=(dx*cz-dz*cx)/det, t=(dz*bx-dx*bz)/det
    if (s < -1e-8 || t < -1e-8 || s+t > 1+1e-8) continue
    const normal = (j: number) => normals[a+j]*(1-s-t)+normals[b+j]*s+normals[c+j]*t
    const y = normal(1)
    return Math.abs(y)/(Math.hypot(normal(0),y,normal(2)) || 1)
  }
  return 0
}

export function dorfGrip(road: ReturnType<typeof roadSurface>, origin: HeightfieldInfo,
                         mesh: Terrain, normals: ArrayLike<number>): RoadSurface {
  const {x0,z0,cols,rows} = origin
  if (x0 > -3 || z0 > -88 || x0+cols < -43 || z0+rows < -124) return road
  return (x,z) => {
    const grip = road(x,z)
    if (grip >= .84 || Math.abs(x+23) >= 20 || Math.abs(z+106) >= 18) return grip
    const parking = Math.max(distance(court,x,z), -distance(islands,x,z))
    if (parking >= 0) return grip
    const u = (x-x0)*2, v = (z-z0)*2, i = Math.floor(u), j = Math.floor(v)
    const stride = 2*cols
    if (i<0 || j<0 || i>=stride-1 || j>=2*rows-1) return grip
    const read = (a: Uint8Array, size: number, channel: number) => {
      const k = (j*stride+i)*size+channel, w = stride*size
      return (a[k]*(1-u+i)+a[k+size]*(u-i))*(1-v+j)
           + (a[k+w]*(1-u+i)+a[k+w+size]*(u-i))*(v-j)
    }
    const edge = (channel: number) => (read(road.grid,4,channel)-80)/20
    const walk = read(road.frontage,2,0)/255
    const clear = Math.min(edge(3), edge(2), read(road.grid,4,1)/16-.16, edge(0)-2.55*walk)
    if (clear <= 0) return grip
    const level = smooth(.88,.96,up(mesh,normals,u/2,v/2,x,z))
    // Use the existing dry paving coefficient. Feather 12 cm inside
    // the court only, independent of screen resolution and view angle.
    return grip + (.84-grip)*level*smooth(0,.12,Math.min(clear,-parking))
  }
}
