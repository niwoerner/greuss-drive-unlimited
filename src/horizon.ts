import * as THREE from 'three'
import type { World } from './scene.ts'
import { terrainStride } from './world/terrainMesh.ts'

// Visual estimate only. No added geography, collision surfaces or driving heights.
// The first ring uses every perimeter vertex of the rendered DGM mesh, including
// the last stride-aligned row and column (not the outer bounds of the GeoTIFF).
export function horizon({ field, orthophoto }: World): THREE.Object3D {
  const { cols, rows, x0, z0 } = field.info
  const nx = Math.floor((cols - 1) / terrainStride), nz = Math.floor((rows - 1) / terrainStride)
  const width = nx * terrainStride, depth = nz * terrainStride
  const position: number[] = [], uv: number[] = [], index: number[] = []
  const radii = [0, 8, 20, 38, 60, 90, 128, 172, 226, 290, 365, 455, 566, 705, 880, 1110, 1450, 1920]
  let previous: number[][] = []
  for (const distance of radii) {
    const ring: number[][] = []
    const first = position.length / 3
    for (let side = 0; side < 4; side++) {
      const count = distance === 0 ? (side % 2 ? nz : nx) : distance === 8 ? 90 : 48
      const edge: number[] = []
      for (let i = 0; i < count; i++) {
        const t = i / count
        const u = [t, 1, 1 - t, 0][side], v = [0, t, 1, 1 - t][side]
        const bx = x0 + width*u, bz = z0 + depth*v
        const dx = 2*u - 1, dz = 2*v - 1
        const x = bx + dx*distance, z = bz + dz*distance
        // Carry the local slope out of the survey, then blend into broad
        // farmland and ridges beyond the valley. Keep the northwest high.
        const h = field.sample(bx, bz)
        const grade = THREE.MathUtils.clamp((h - field.sample(bx - dx*24, bz - dz*24))/24, -.25, .25)
        const shoulder = h + grade*96*(1 - Math.exp(-distance/96))
        const hills = 48 - 18*Math.tanh((x + z)/580)
          + 18*Math.cos(x/221 - z/145) + 10*Math.sin(x/82 + z/183)
          + 5*Math.cos(x/68 - z/44) + 2*Math.sin(x/19 + z/31)
        const y = THREE.MathUtils.lerp(shoulder, hills, THREE.MathUtils.smoothstep(distance, 0, 570))
        edge.push(position.length / 3)
        position.push(x, y, z)
        uv.push((x - x0 + .5)/cols, 1 - (z - z0 + .5)/rows)
      }
      edge.push(side === 3 ? first : position.length / 3)
      ring.push(edge)
      if (!previous.length) continue

      // Stitch sides of unequal resolution by advancing whichever edge has
      // the next vertex along the side. Corners are shared across both strips.
      const inner = previous[side], n = inner.length - 1
      let i = 0, j = 0
      while (i < n || j < count) {
        if (j === count || (i < n && (i+1)*count <= (j+1)*n)) {
          index.push(inner[i], inner[i+1], edge[j])
          i++
        } else {
          index.push(inner[i], edge[j+1], edge[j])
          j++
        }
      }
    }
    previous = ring
  }

  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(position, 3))
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  geo.setIndex(index)
  geo.computeVertexNormals()

  // Use the photograph only for the join. Outside that band, simulate long
  // strips of cereal and pasture, with mixed woodland on the higher ground.
  // Standard lighting and fog track the same sun and haze as the village.
  const material = new THREE.MeshStandardMaterial({ map: orthophoto, roughness: .95 })
  material.onBeforeCompile = shader => {
    shader.uniforms.extent = { value: new THREE.Vector4(x0, z0, x0 + width, z0 + depth) }
    shader.vertexShader = 'varying vec3 landscape;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>', '#include <begin_vertex>\nlandscape = position;')
    shader.fragmentShader = `
      varying vec3 landscape;
      uniform vec4 extent;
      float crop(vec2 p) {
        vec3 a = fract(p.xyx * vec3(.1031,.11369,.13787));
        a += dot(a, a.yzx + 19.19);
        return fract((a.x + a.y) * a.z);
      }
      float patchwork(vec2 p) {
        vec2 i = floor(p), f = smoothstep(0.,1.,fract(p));
        return mix(mix(crop(i),crop(i+vec2(1,0)),f.x),
                   mix(crop(i+vec2(0,1)),crop(i+1.),f.x),f.y);
      }
    ` + shader.fragmentShader.replace('#include <map_fragment>', `
      #include <map_fragment>
      vec2 p = landscape.xz;
      vec2 beyond = max(extent.xy-p, p-extent.zw);
      float reach = max(beyond.x,beyond.y);
      float pixel = length(fwidth(p));
      float leaves = (patchwork(p/6.)-.5)*(1.-smoothstep(3.,13.,pixel));
      float grove = patchwork(p/138.) + .31*patchwork(p/37.) + .22*leaves;
      float wood = smoothstep(.91,1.02,grove+.002*landscape.y);
      vec2 parcel = mat2(.92,.39,-.39,.92)*p;
      parcel.y += 14.*sin(parcel.x/182.) + 2.*leaves;
      float band = floor(parcel.y/177.);
      parcel.x += 165.*crop(vec2(band,17.)) + parcel.y*.21;
      vec2 strip = parcel/vec2(53.,177.);
      float seed = crop(floor(strip));
      vec3 field = mix(vec3(.095,.153,.045),vec3(.31,.295,.12),seed);
      vec2 margin = abs(fract(strip)-.5)*vec2(53.,177.);
      float bank = min(26.5-margin.x,88.5-margin.y);
      field *= .71 + .29*smoothstep(0.,2.8,bank);
      vec3 forest = vec3(.034,.074,.028)*(.78+.36*grove+.85*leaves);
      vec3 farmland = mix(field*(1.+.18*leaves),forest,wood);
      diffuseColor.rgb = mix(diffuseColor.rgb,farmland,smoothstep(0.,19.+11.*leaves,reach));
    `)
  }
  const mesh = new THREE.Mesh(geo, material)
  mesh.name = 'Estimated landscape beyond DGM'
  return mesh
}
