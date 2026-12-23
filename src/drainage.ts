import * as THREE from 'three'
import type { World } from './scene.ts'
import { terrainStride } from './world/terrainMesh.ts'

// A metre-square decal in plan. Bake fine ironwork and a shallow height map
// once so the tyre-scale detail can use mip filtering at grazing angles.
function serviceCover() {
  const size = 256, rgba = new Uint8Array(size * size * 4), heights = new Uint8Array(size * size)
  const { smoothstep } = THREE.MathUtils
  let seed = 891
  for (let i = 0; i < heights.length; i++) {
    const x = (i % size + .5) / size - .5, y = (Math.floor(i / size) + .5) / size - .5
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    const grain = seed / 4294967296 - .5
    const r = Math.hypot(x, y), angle = Math.atan2(y, x)
    const course = (angle / (2 * Math.PI) + .5) * 16
    const joint = Math.abs(course - Math.round(course))
    const rib = Math.max(Math.abs(Math.sin(82*(x+y))), Math.abs(Math.sin(82*(x-y))))
    let tone = 76 + 21*grain, relief = .5
    if (r > .354) {
      // Radial stone collar with recessed mortar and a ragged bitumen seam.
      const stone = smoothstep(joint, .016, .06) * smoothstep(r, .355, .366) * (1 - smoothstep(r, .43, .445))
      tone = 43 + stone * (82 + 14*Math.cos(Math.floor(course)*12.3)) + 37*grain
      relief = .25 + .64*stone
    } else if (r > .274) {
      const gap = 1 - smoothstep(Math.abs(r-.311), .004, .011)
      tone += 28 - 82*gap
      relief = .8 - .65*gap
    } else if (r > .208) {
      const slot = 1 - smoothstep(Math.hypot((r-.241)*1.6, joint*.135), .018, .025)
      tone += 14 - 78*slot
      relief = .77 - .74*slot
    } else {
      const raised = (1-smoothstep(rib,.68,.94)) * smoothstep(r,.057,.068)
      const lip = 1-smoothstep(Math.min(Math.abs(r-.05), Math.abs(r-.202)),.001,.007)
      tone += 38*raised + 30*lip
      relief += .4*raised + .28*lip
    }
    rgba.set([tone*1.05, tone, tone*.91, r < .452 + .016*grain ? 255 : 0], i*4)
    heights[i] = Math.round(255*relief)
  }
  const map = new THREE.DataTexture(rgba, size, size)
  map.colorSpace = THREE.SRGBColorSpace
  const bumpMap = new THREE.DataTexture(heights, size, size, THREE.RedFormat)
  for (const texture of [map, bumpMap]) {
    texture.generateMipmaps = true
    texture.minFilter = THREE.LinearMipmapLinearFilter
    texture.magFilter = THREE.LinearFilter
    texture.anisotropy = 4
    texture.needsUpdate = true
  }
  return new THREE.MeshStandardMaterial({ map, bumpMap, bumpScale: .002, roughness: .77,
    alphaTest: .5, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 })
}

export function drainage({ field, roads }: World): THREE.Object3D {
  const { x0, z0 } = field.info
  const pos: number[] = [], uv: number[] = [], index: number[] = []
  const stride = terrainStride
  // Copy just the underlying triangles, including their NW–SE diagonal. The
  // collar then lies flush even across a pronounced change of street grade.
  function place(x: number, z: number) {
    for (let r = Math.floor((z-z0-.5)/stride); r <= Math.floor((z-z0+.5)/stride); r++) {
      for (let c = Math.floor((x-x0-.5)/stride); c <= Math.floor((x-x0+.5)/stride); c++) {
        const a = pos.length / 3
        for (const row of [r, r+1]) for (const col of [c, c+1]) {
          const east = x0+col*stride, south = z0+row*stride
          pos.push(east, field.at(col*stride,row*stride), south)
          uv.push(east-x+.5, south-z+.5)
        }
        index.push(a,a+2,a+3,a,a+3,a+1)
      }
    }
  }

  // Estimated locations, slightly offset from the centre of the carriageway.
  // Leave the church terrace, the existing cover and the repaired trench clear.
  for (const { name, points } of roads) {
    if (!name || !['Würzburger Straße','Birkenfelder Straße','Hauptstraße'].includes(name)) continue
    let remaining = 8
    for (let i = 1; i < points.length; i++) {
      const [ax,,az] = points[i-1], [bx,,bz] = points[i]
      const dx = bx-ax, dz = bz-az, length = Math.hypot(dx,dz)
      if (length && remaining <= length) {
        const x = ax+(remaining*dx-.61*dz)/length, z = az+(remaining*dz+.61*dx)/length
        if (Math.hypot(x,z) > 48 && Math.hypot(x+30,z-83) > 6) place(x,z)
        remaining += 43
      }
      remaining -= length
    }
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(pos,3))
  geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2))
  geometry.setIndex(index)
  geometry.computeVertexNormals()
  const covers = new THREE.Mesh(geometry, serviceCover())
  covers.name = 'street service covers'
  covers.receiveShadow = true
  return covers
}
