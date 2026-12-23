import * as THREE from 'three'
import type { World } from './scene.ts'
import { meshHeight, type terrainMesh } from './world/terrainMesh.ts'

// LoD2 bases are level. Where the ground drops below them, close the
// exposed strip on the wall plane without moving any surveyed vertices.
export function foundations(world: World, mesh: ReturnType<typeof terrainMesh>) {
  const keys = world.manifest.buildings.ids as string[] | undefined
  if (!keys) return
  const { triangles: p, ids, field, roofFloats } = world
  const floor = new Float32Array(keys.length).fill(Infinity)
  for (let i = roofFloats; i < p.length; i += 9) {
    const id = ids[i/9]
    floor[id] = Math.min(floor[id], p[i+1], p[i+4], p[i+7])
  }
  // Some existing shell boundaries touch a nominal road or path.
  // Leave them alone. Samples are 2 m apart or closer, before mm rounding.
  const buckets = new Map<number, {x: number; z: number; radius: number}[]>()
  for (const {points,width} of world.roads) {
    const radius = Math.hypot(width/2,1.01)
    for (const [x,,z] of points) {
      for (let k=Math.floor((x-radius)/10); k<=Math.floor((x+radius)/10); k++) {
        if (!buckets.has(k)) buckets.set(k,[])
        buckets.get(k)!.push({x,z,radius})
      }
    }
  }
  function blocked(x: number, z: number, dx: number, dz: number) {
    const north = Math.min(z,z+dz), south = Math.max(z,z+dz)
    for (let k=Math.floor(Math.min(x,x+dx)/10); k<=Math.floor(Math.max(x,x+dx)/10); k++) {
      for (const point of buckets.get(k) ?? []) {
        if (point.z+point.radius < north || point.z-point.radius > south) continue
        const u = point.x-x, v = point.z-z
        const t = Math.max(0, Math.min(1, (u*dx + v*dz)/(dx*dx + dz*dz)))
        if ((u-t*dx)**2 + (v-t*dz)**2 < point.radius**2) return true
      }
    }
    return false
  }
  const pos: number[] = [], uv: number[] = [], colors: number[] = [], index: number[] = []
  for (let i = roofFloats; i < p.length; i += 9) {
    const id = ids[i/9], top = floor[id]
    // The low bridge shell has a deliberately open road corridor.
    if (keys[id] === 'DEBY_LOD2_107643414') continue
    for (let j = 0; j < 3; j++) {
      const a = i + 3*j, b = i + 3*((j+1)%3)
      if (p[a+1] !== top || p[b+1] !== top || p[i+3*((j+2)%3)+1] <= top) continue
      const x = p[a], z = p[a+2], dx = p[b]-x, dz = p[b+2]-z
      const width = Math.hypot(dx,dz)
      if (!width) continue
      // The middle of a wall may bridge a hollow even if both ends
      // meet the terrain. Use the actual triangles, including local cuts.
      const steps = Math.ceil(width/.25)
      let bottom = top
      for (let k = 0; k <= steps; k++) {
        const t = k/steps
        bottom = Math.min(bottom, meshHeight(mesh,field,x+t*dx,z+t*dz))
      }
      if (top-bottom < .10 || blocked(x,z,dx,dz)) continue
      bottom -= .14
      const n = pos.length/3
      pos.push(x,bottom,z, p[b],bottom,p[b+2], p[b],top,p[b+2], x,top,z)
      uv.push(0,bottom, width,bottom, width,top, 0,top)
      colors.push(.071,.061,.052, .071,.061,.052, .28,.25,.22, .28,.25,.22)
      index.push(n,n+1,n+2, n,n+2,n+3)
    }
  }
  if (!index.length) return
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3))
  geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2))
  geo.setAttribute('color',new THREE.Float32BufferAttribute(colors,3))
  geo.setIndex(index)
  geo.computeVertexNormals()
  const base = new THREE.Mesh(geo,new THREE.MeshStandardMaterial({
    map: world.stucco, roughness: .95, vertexColors: true, side: THREE.DoubleSide
  }))
  base.receiveShadow = true
  base.name = 'Inferred foundations'
  return base
}
