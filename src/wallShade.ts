import * as THREE from 'three'
import type { World } from './scene.ts'

// The compiler integrated the terrain and roof horizon at foot level.
// Probe beyond the wall, not inside the house. An isolated facade already
// hides nearly half of that sky, so only darken enclosed streets and courts.
export function wallShade(world: World) {
  const { x0, z0, cols, rows } = world.field.info
  const sky = new Uint8Array(world.skylight)
  function access(x: number, z: number) {
    const u = x-x0, v = z-z0, c = Math.floor(u), r = Math.floor(v)
    if (c < 0 || r < 0 || c+1 >= cols || r+1 >= rows) return 1
    const k = r*cols+c
    const a = THREE.MathUtils.lerp(sky[k],sky[k+1],u-c)
    const b = THREE.MathUtils.lerp(sky[k+cols],sky[k+cols+1],u-c)
    return THREE.MathUtils.lerp(a,b,v-r)/255
  }
  return (x: number, z: number, nx: number, nz: number, width: number) => {
    const probe = (u: number) => {
      const px = x+nz*u, pz = z-nx*u
      return .65*access(px+nx*1.14,pz+nz*1.14) + .35*access(px+nx*2.15,pz+nz*2.15)
    }
    const mid = probe(width*.5), end = Math.min(1.2,width*.2)
    const shade = (u: number) => 1-THREE.MathUtils.smoothstep(.67*probe(u)+.33*mid,.085,.625)
    return [shade(end),shade(width-end)]
  }
}
