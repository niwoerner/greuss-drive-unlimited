import * as THREE from 'three'
import type { World } from './scene.ts'

// Paint on the rendered ground itself: no lifted ribbons or terrain poking through on slopes.
export function paintStreets(world: World, material: THREE.MeshStandardMaterial) {
  const { cols, rows, x0, z0 } = world.field.info
  const width = cols * 2, height = rows * 2
  // Half-metre grid. Road, dirt and footpath edge distances use 5 cm steps with zero at byte 80.
  const data = new Uint8Array(width * height * 4).fill(255)
  function segment(ax: number, az: number, bx: number, bz: number, radius: number, channel: number) {
    const dx = bx - ax, dz = bz - az, length2 = dx * dx + dz * dz
    if (!length2) return
    const reach = radius + (channel === 0 ? 6 : 1)
    const left = Math.max(0, Math.floor((Math.min(ax, bx) - reach - x0) * 2))
    const right = Math.min(width - 1, Math.ceil((Math.max(ax, bx) + reach - x0) * 2))
    const top = Math.max(0, Math.floor((Math.min(az, bz) - reach - z0) * 2))
    const bottom = Math.min(height - 1, Math.ceil((Math.max(az, bz) + reach - z0) * 2))
    for (let j = top; j <= bottom; j++) {
      const z = z0 + j / 2 - az
      for (let i = left; i <= right; i++) {
        const x = x0 + i / 2 - ax
        const t = Math.max(0, Math.min(1, (x * dx + z * dz) / length2))
        const d = Math.sqrt((x - t * dx) ** 2 + (z - t * dz) ** 2) - radius
        // Union before shading, so even the gutter follows the outside of intersections.
        const k = (j * width + i) * 4 + channel
        const encoded = channel === 1 ? d * 16 : 80 + d * 20
        data[k] = Math.min(data[k], Math.max(0, Math.round(encoded)))
      }
    }
  }

  for (const { highway, points, width } of world.roads) {
    const channel = ['track', 'path'].includes(highway) ? 2 : ['footway', 'steps', 'cycleway'].includes(highway) ? 3 : 0
    for (let i = 1; i < points.length; i++) {
      const [ax, , az] = points[i - 1], [bx, , bz] = points[i]
      segment(ax, az, bx, bz, width / 2, channel)
    }
  }
  // A vertical wall triangle projects to a line. Its two edges from the first vertex cover it.
  const p = world.triangles
  for (let i = world.roofFloats; i < p.length; i += 9) {
    segment(p[i], p[i + 2], p[i + 3], p[i + 5], 0, 1)
    segment(p[i], p[i + 2], p[i + 6], p[i + 8], 0, 1)
  }
  // Spread wall proximity in two passes instead of searching 15 m around every triangle.
  // At 16 units/m a grid step costs 8 horizontally and about 11 diagonally.
  for (const step of [4, -4]) {
    const row = step * width
    for (let j = 1; j < height - 1; j++) {
      const y = step > 0 ? j : height - 1 - j
      const x = step > 0 ? 1 : width - 2
      let k = (y * width + x) * 4 + 1
      for (let i = 1; i < width - 1; i++, k += step) {
        data[k] = Math.min(data[k], data[k - step] + 8, data[k - row] + 8,
          data[k - row - 4] + 11, data[k - row + 4] + 11)
      }
    }
  }
  const distances = new THREE.DataTexture(data, width, height)
  distances.minFilter = distances.magFilter = THREE.LinearFilter
  distances.needsUpdate = true

  const previous = material.onBeforeCompile
  material.onBeforeCompile = function (shader, renderer) {
    previous.call(this, shader, renderer)
    shader.uniforms.streetDistances = { value: distances }
    shader.uniforms.streetGrid = { value: new THREE.Vector4(x0 - 0.25, z0 - 0.25, cols, rows) }
    shader.vertexShader = 'varying vec2 streetXZ;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>', '#include <begin_vertex>\nstreetXZ = position.xz;')
    shader.fragmentShader = `
      varying vec2 streetXZ;
      uniform sampler2D streetDistances;
      uniform vec4 streetGrid;
      float grain(vec2 p) {
        vec3 q = fract(vec3(p.xyx) * .1031);
        q += dot(q, q.yzx + 33.33);
        return fract((q.x + q.y) * q.z) - .5;
      }
    ` + shader.fragmentShader.replace('#include <color_fragment>', `
      #include <color_fragment>
      vec4 sampleGrid = texture2D(streetDistances, (streetXZ - streetGrid.xy) / streetGrid.zw);
      vec4 d = sampleGrid * 12.75 - 4.;
      float wall = sampleGrid.g * 255. / 16.;
      float aa = clamp(.5 * fwidth(d.r), .015, .45);
      float footprint = length(fwidth(streetXZ));
      float grit = grain(floor(streetXZ * 55.)) * (1. - smoothstep(.01,.06,footprint));
      vec3 ground = diffuseColor.rgb;
      ground = mix(ground, vec3(.27,.22,.135), 1. - smoothstep(-aa,aa,d.b));
      ground = mix(ground, vec3(.28,.255,.22), 1. - smoothstep(-aa,aa,d.a));

      // Only bridge short gaps between a road edge and a facade. Leave open verges alone.
      float village = 1. - smoothstep(12.,14.,wall);
      float apron = clamp(7.5 - wall * .7, 1.65, 5.);
      vec2 block = streetXZ * vec2(3.,6.);
      block.x += .5 * mod(floor(block.y),2.);
      vec2 joint = abs(fract(block) - .5);
      float seam = smoothstep(.45,.5,max(joint.x,joint.y)) * (1. - smoothstep(.01,.08,footprint));
      vec3 stone = vec3(.325,.295,.252) * (1. + .13 * grain(floor(block)) - .32 * seam + .16 * grit);
      stone *= .72 + .28 * smoothstep(0.,.65,wall);
      stone = mix(vec3(.43,.41,.37),stone,smoothstep(.25-aa,.25+aa,d.r));
      stone = mix(vec3(.095,.09,.085),stone,smoothstep(.095-aa,.095+aa,d.r));
      ground = mix(ground, stone, village * (1. - smoothstep(apron-aa,apron+aa,d.r)));
      vec3 asphalt = vec3(.091,.09,.092) * (1. + .36 * grit);
      asphalt *= 1. - .26 * smoothstep(-.48,0.,d.r);
      diffuseColor.rgb = mix(ground, asphalt, 1. - smoothstep(-aa,aa,d.r));
    `)
  }
}
