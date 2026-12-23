import { shoreline } from './shore.ts'
import * as THREE from 'three'
import earcut from 'earcut'
import type { World } from './scene.ts'
import { terrainStride as step } from './world/terrainMesh.ts'
import courses from './water.json'

// Derived from osm-greussenheim, © OpenStreetMap contributors (ODbL).
// Only open Ziegelbach reaches and the two ponds visible in DOP20. Exclude
// buried channels, ditches, dry or filled-in basins. Widths are estimates.
export function water({ field, roads, clouds, manifest, ripplePhase }: World): THREE.Object3D {
  const { cols, rows, x0, z0 } = field.info
  const positions: number[] = [],
    channel: number[] = []
  const right = x0 + cols - 2,
    bottom = z0 + rows - 2
  const inside = (x: number, z: number) => x >= x0 && z >= z0 && x <= right && z <= bottom
  if (x0 > 261 || right < -821 || z0 > 455 || bottom < 85) return new THREE.Group()

  // Roads have vertices at most 2 m apart. Leave clearance where mapping
  // is ambiguous at bridges and driveways, even for narrow crossings.
  const exclusions = new Map<number, number[][]>()
  const key = (x: number, z: number) => Math.floor(x / 10) * 10000 + Math.floor(z / 10)
  for (const road of roads) {
    // Match the public walk in paintStreets, then allow for a 55 cm
    // stream fringe including rounded endcaps. Pad the point radius
    // for the 1 m half-gap between road samples and stream sampling.
    const walk = road.highway === 'residential' || road.highway === 'secondary'
    const radius = walk ? Math.hypot(road.width * 0.5 + 1.38 + 0.55, 1) + 0.01 : road.width * 0.5 + 0.9
    for (const [x, , z] of road.points) {
      if (x < -830 || x > 270 || z < 75 || z > 465) continue
      for (let i = -1; i <= 1; i++)
        for (let j = -1; j <= 1; j++) {
          const k = key(x + i * 10, z + j * 10)
          if (!exclusions.has(k)) exclusions.set(k, [])
          exclusions.get(k)!.push([x, z, radius * radius])
        }
    }
  }

  const shore = manifest?.slice.name === 'village' ? shoreline(field) : null
  for (const { id, kind, points } of courses) {
    if (kind === 'water') {
      if (!points.every(([x, z]) => inside(x, z))) continue
      // Horizontal waterline just above the interior DGM returns. Raised
      // embankments cut the surface through the ordinary depth test.
      const level = id === 37647575 ? -1.42 : 0.055
      const ring = points.slice(0, -1)
      shore?.pond(ring, level)
      for (const index of earcut(ring.flat()).reverse()) {
        const [x, z] = ring[index]
        positions.push(x, level, z)
        channel.push(0, 0, -1)
      }
      continue
    }
    for (let i = 1; i < points.length; i++) {
      const [x, z] = points[i - 1],
        [ex, ez] = points[i]
      const length = Math.hypot(ex - x, ez - z),
        dx = (ex - x) / length,
        dz = (ez - z) / length
      // Emit only touched DGM cells, with the terrain's exact diagonal.
      // Clip each fragment by signed distance to the finite stream reach.
      function reach(start: number, end: number) {
        if (end - start < 0.5) return
        if (shore) {
          // Break up the sedge margin in colonies, leaving gaps at crossings.
          for (let t = start + 0.75; t < end - 0.75; t += 1.12) {
            const px = x + t * dx,
              pz = z + t * dz
            for (const side of [-1, 1]) {
              const seed = px * 1.46 - pz * 0.73 + side * 4.7
              const stand = Math.sin(px * 0.54 + pz * 0.81 + side * 1.3) + 0.7 * Math.cos(seed * 1.7)
              if (stand < 0.05) continue
              const offset = side * (0.54 + 0.09 * Math.cos(seed * 3.2))
              const along = 0.38 * Math.sin(seed * 4.2)
              const bx = px + dz * offset + dx * along,
                bz = pz - dx * offset + dz * along
              if (exclusions.get(key(bx, bz))?.some(([X, Z, r2]) => (X - bx) ** 2 + (Z - bz) ** 2 < r2)) continue
              shore.tuft(bx, shore.ground(bx, bz), bz, 0.28 + 0.23 * stand + 0.12 * Math.cos(seed * 1.9), seed, true)
            }
          }
        }
        const seen = new Set<number>()
        for (let s = start; s <= end + 0.5; s += 0.5) {
          const c = Math.floor((x + s * dx - x0) / step) * step,
            r = Math.floor((z + s * dz - z0) / step) * step
          for (let a = c - step; a <= c + step; a += step)
            for (let b = r - step; b <= r + step; b += step) {
              if (a < 0 || b < 0 || a + step >= cols || b + step >= rows || seen.has(a + b * cols)) continue
              seen.add(a + b * cols)
              const u = a + x0 - x + step * 0.5,
                v = b + z0 - z + step * 0.5
              const t = THREE.MathUtils.clamp(u * dx + v * dz, start, end)
              if (Math.hypot(u - dx * t, v - dz * t) > step * 0.71 + 0.55) continue
              for (const [p, q] of [
                [a, b],
                [a, b + step],
                [a + step, b + step],
                [a, b],
                [a + step, b + step],
                [a + step, b]
              ]) {
                positions.push(x0 + p, field.at(p, q) + 0.018, z0 + q)
                const px = x0 + p - x,
                  pz = z0 + q - z
                channel.push(px * dx + pz * dz - start, px * dz - pz * dx, end - start)
              }
            }
        }
      }
      let start = -1
      const n = Math.ceil(length * 2)
      for (let j = 0; j <= n; j++) {
        const s = (j * length) / n,
          px = x + s * dx,
          pz = z + s * dz
        const clear =
          inside(px, pz) && !exclusions.get(key(px, pz))?.some(([X, Z, r2]) => (X - px) ** 2 + (Z - pz) ** 2 < r2)
        if (clear && start < 0) start = s
        if (start >= 0 && (!clear || j === n)) {
          reach(start, clear ? s : s - length / n)
          start = -1
        }
      }
    }
  }
  if (!positions.length) return new THREE.Group()
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('channel', new THREE.Float32BufferAttribute(channel, 3))
  geometry.computeVertexNormals()
  const material = new THREE.MeshStandardMaterial({ color: 0x435648, roughness: 0.23 })
  material.onBeforeCompile = (shader) => {
    shader.uniforms.ripplePhase = ripplePhase
    shader.vertexShader =
      'attribute vec3 channel; varying vec3 course; varying vec2 waterXZ;\n' +
      shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\ncourse=channel; waterXZ=position.xz;')
    shader.fragmentShader =
      'uniform float ripplePhase; varying vec3 course; varying vec2 waterXZ;\n' +
      shader.fragmentShader
        .replace(
          '#include <color_fragment>',
          `
        float edge=0., bank=0., grain=0.;
        if(course.z>0.){
          float width=.38+.05*sin(dot(waterXZ,vec2(.73,.58)));
          edge=length(vec2(course.x-clamp(course.x,0.,course.z),course.y))/width;
          ${shore ? `
          // A narrow strip of silt on the same DGM cells, outside the
          // measured centreline's estimated wetted width. Keep within 55 cm.
          float d=edge*width;
          if(d>.55) discard;
          grain=sin(dot(waterXZ,vec2(23.,17.))) * sin(dot(waterXZ,vec2(7.,-34.)));
          float fringe=.504+.027*sin(dot(waterXZ,vec2(2.2,-4.8)))+.018*grain;
          float along=min(course.x,course.z-course.x);
          float seam=smoothstep(.04,.66,along);
          if(d>mix(width,fringe,seam)) discard;
          bank=smoothstep(width-.023+.024*grain,width+.025,d)*seam;
          ` : 'if(edge>1.) discard;'}
        }
        // Whole cycles close the loop. Shared world coordinates keep adjacent
        // stream reaches continuous, with quicker cross-ripples than the ponds.
        vec3 drift=ripplePhase*(course.z>0.?vec3(-3.,4.,14.):vec3(-5.,1.,7.));
        float ripple=sin(dot(waterXZ,vec2(4.,15.))+sin(waterXZ.x*6.+drift.y)+drift.x)
          +.55*sin(dot(waterXZ,vec2(9.,-24.))+drift.z);
        float detail=1.-smoothstep(.06,.32,length(fwidth(waterXZ)));
        diffuseColor.rgb*=1.+detail*.08*ripple-.52*smoothstep(.45,1.,edge);
      `
        )
        .replace(
          '#include <roughnessmap_fragment>',
          '#include <roughnessmap_fragment>\nroughnessFactor=mix(roughnessFactor,.94,bank);'
        )
        .replace(
          '#include <normal_fragment_maps>',
          `
        detail*=1.-bank;
        normal=normalize(normal+mat3(viewMatrix)*vec3(.026*ripple,0.,.042*sin(4.*ripple))*detail);
        diffuseColor.rgb+=vec3(.115,.155,.19)*pow(1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.),4.);
        vec3 silt=mix(vec3(.042,.031,.018),vec3(.11,.119,.036),smoothstep(1.,1.42,edge));
        diffuseColor.rgb=mix(diffuseColor.rgb,silt*(1.+.38*grain),bank);
      `
        )
  }
  const mesh = new THREE.Mesh(geometry, material)
  mesh.receiveShadow = true
  mesh.name = 'Ziegelbach'
  shore?.finish(mesh, clouds)
  return mesh
}
