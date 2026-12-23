import * as THREE from 'three'
import type { World } from './scene.ts'
import { meshHeight, terrainMesh } from './world/terrainMesh.ts'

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

  // Filter aggregate at grazing angles instead of sparkling on every distant pixel.
  const pixels = new Uint8Array(512 * 512)
  let seed = 17
  for (let i = 0; i < pixels.length; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    pixels[i] = seed >>> 24
  }
  const noise = new THREE.DataTexture(pixels, 512, 512, THREE.RedFormat)
  noise.wrapS = noise.wrapT = THREE.RepeatWrapping
  noise.generateMipmaps = true
  noise.minFilter = THREE.LinearMipmapLinearFilter
  noise.magFilter = THREE.LinearFilter
  noise.needsUpdate = true

  const previous = material.onBeforeCompile
  material.onBeforeCompile = function (shader, renderer) {
    previous.call(this, shader, renderer)
    shader.uniforms.streetDistances = { value: distances }
    shader.uniforms.aggregate = { value: noise }
    shader.uniforms.streetGrid = { value: new THREE.Vector4(x0 - 0.25, z0 - 0.25, cols, rows) }
    shader.vertexShader = 'varying vec2 streetXZ;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>', '#include <begin_vertex>\nstreetXZ = position.xz;')
    shader.fragmentShader = `
      varying vec2 streetXZ;
      uniform sampler2D streetDistances;
      uniform sampler2D aggregate;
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
      // Replace the photographed crown shadows on the planted church bank.
      vec2 bank = (streetXZ - vec2(15.,-20.)) / vec2(7.6,10.);
      float lawn = 1. - smoothstep(.86,1.15,length(bank));
      float grass = texture2D(aggregate,streetXZ/29.).r + .5*texture2D(aggregate,streetXZ/220.).r;
      ground = mix(ground, vec3(.13,.195,.049)*(.38 + .83*grass + .33*grit), lawn);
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
      vec3 asphalt = vec3(.091,.09,.092) * (1. + .36 * grit);
      asphalt *= 1. - .26 * smoothstep(-.48,0.,d.r);
      float local = 1. - smoothstep(62.,72.,length(streetXZ));
      // DOP20: the living street west of Birkenfelder is pale stone, not tar.
      vec2 plaza = mat2(-.946,.324,.324,.946) * (streetXZ - vec2(22.098,-33.557));
      vec2 course = plaza * vec2(4.7,6.5);
      vec2 span = fwidth(course);
      if (local > 0. && d.r < 6.) {
        vec2 p = streetXZ;
        float chip = texture2D(aggregate,p / 5.1).r - .5;
        float sand = texture2D(aggregate,p / 18.).r - .5;
        float stain = texture2D(aggregate,p / 210.).r - .5;
        float repair = texture2D(aggregate,p / 1240.).r - .5;
        float fleck = texture2D(aggregate,p / 62.).r - .5;
        float wear = .76*chip + .35*sand + .24*fleck + .29*stain + .22*repair;
        float edge = d.r + .055*stain + .024*sand;
        float track = smoothstep(.12,.48,abs(edge + 1.42));
        vec3 tar = vec3(.099,.103,.106) * (.91 + wear + .09*track);
        float silt = (1. - smoothstep(.12,.78,abs(edge+.09) + .21*fleck))
                   * smoothstep(-.31,.32,stain + repair + .36*sand);
        tar *= 1. - .13 * smoothstep(.12,.24,repair + .15*stain + .06*sand);
        tar = mix(tar, vec3(.074,.061,.044), .53*silt);

        float square = smoothstep(2.55,2.68,plaza.x) * (1. - smoothstep(54.,54.2,plaza.x))
                     * (1. - smoothstep(5.,7.,abs(plaza.y)));
        // Staggered, uneven courses as in the Kirchplatz 4-002 photo.
        course += vec2(.28*stain + .08*sand, .16*repair + .09*fleck) + .025*chip;
        float row = floor(course.y);
        course.x *= 1. + .31*grain(vec2(row,3.));
        course.x += .5*mod(row,2.) + .38*grain(vec2(row));
        vec2 id = floor(course), f = fract(course) - .5;
        float tint = grain(id);
        // At a shallow angle the cross joints disappear before the long ones.
        vec2 clarity = 1. - smoothstep(vec2(.12),vec2(.93),span);
        vec2 gap = .5 - abs(f) - .022*tint - .029*sand;
        vec2 joints = (1. - smoothstep(vec2(0.),.042 + .36*span,gap)) * clarity / (1. + 5.*span);
        float mortar = max(joints.x,joints.y);
        float visible = sqrt(clarity.x * clarity.y);
        vec3 cobble = mix(vec3(.245,.241,.219),vec3(.326,.299,.257),.5 + tint*visible);
        cobble *= .87 + .08*grain(id+19.)*visible + wear*.69 - (.43+.29*stain)*mortar;
        cobble *= .66 + .34*smoothstep(.0,.7,wall);
        cobble *= 1. - .31*silt - .07*smoothstep(.55,1.2,-edge)*track;
        stone = mix(stone, cobble, local);
        asphalt = mix(asphalt, mix(tar, cobble * .89, square), local);
        // Flush iron cover with a stone collar, recessed rings and a diamond tread.
        vec2 lid = plaza - vec2(4.85,-.54);
        float r = length(lid);
        float filterWidth = clamp(footprint*.35,.003,.05);
        float rimGap = smoothstep(.008,.022,abs(r-.302));
        vec2 tread = fract(vec2(lid.x+lid.y,lid.x-lid.y)*16.) - .5;
        float stud = smoothstep(.22,.4,max(abs(tread.x),abs(tread.y)));
        vec3 iron = vec3(.078,.068,.058) * (.64 + .38*stud*visible + wear + .22*rimGap);
        iron *= .45 + .55*smoothstep(.002,.012,abs(r-.254));
        vec3 cover = mix(iron, vec3(.195,.182,.156)*(.9+wear), smoothstep(.32,.335,r));
        asphalt = mix(cover, asphalt, smoothstep(.37-filterWidth,.37+filterWidth,r));
      }
      ground = mix(ground, stone, village * (1. - smoothstep(apron-aa,apron+aa,d.r)));
      diffuseColor.rgb = mix(ground, asphalt, 1. - smoothstep(-aa,aa,d.r));
    `).replace('#include <aomap_fragment>', `
      #include <aomap_fragment>
      // Walls screen the diffuse sky. Keep direct sun separate so lit paving stays bright.
      reflectedLight.indirectDiffuse *= .42 + .58 * smoothstep(0., 4.5, wall);
    `)
  }
  return streetEdges(world, data, noise)
}

function streetEdges({ roads, field }: World, data: Uint8Array, noise: THREE.DataTexture) {
  const ground = terrainMesh(field)
  const { x0, z0, cols } = field.info
  const positions: number[] = [], colors: number[] = [], indices: number[] = [], uv: number[] = []
  const color = new THREE.Color()
  for (const road of roads) {
    if (!['residential', 'living_street', 'secondary'].includes(road.highway)) continue
    const p = road.points
    for (const side of [-1, 1]) {
      let nextDrain = side > 0 ? 6 : 14
      for (let i = 1; i < p.length; i++) {
        const [ax, , az] = p[i - 1], [bx, , bz] = p[i]
        if (Math.hypot(ax, az) > 70) continue
        const length = Math.hypot(bx - ax, bz - az)
        const n = Math.ceil(length) // kerbstones up to one metre long
        const a = p[Math.max(0, i - 2)], b = p[Math.min(p.length - 1, i + 1)]
        const na = new THREE.Vector2(a[2] - bz, bx - a[0]).normalize().multiplyScalar(side)
        const nb = new THREE.Vector2(az - b[2], b[0] - ax).normalize().multiplyScalar(side)
        for (let j = 0; j < n; j++) {
          const span = length / n
          nextDrain -= span
          // Test the outer lip against the same union as the shader. Leave side roads open.
          const clear = [-1, 0, .5, 1, 2].map(part => {
            const t = (j + part) / n
            const x = ax + (bx - ax) * t + (na.x + (nb.x - na.x) * t) * (road.width / 2 + .48)
            const z = az + (bz - az) * t + (na.y + (nb.y - na.y) * t) * (road.width / 2 + .48)
            const k = 4 * (Math.round((z - z0) * 2) * cols * 2 + Math.round((x - x0) * 2))
            return data[k] >= 82 && data[k + 1] <= 192 && data[k + 3] >= 85
          })
          if (!clear[1] || !clear[2] || !clear[3]) continue
          const drain = nextDrain <= 0 && span > .65
          if (drain) nextDrain = 24
          const variation = Math.sin(i * 67 + side * 37 + j * 7.8)
          const rise = (road.highway === 'living_street' ? .046 : .102) + .004 * variation
          // Each section follows the actual rendered triangle, including crossfall.
          const strip = (from: number, to: number, profile: number[][], finish: number) => {
            const start = positions.length / 3
            for (const s of [from, to]) {
              const t = (j + s / span) / n
              const ramp = (clear[0] ? 1 : s / span) * (clear[4] ? 1 : 1 - s / span)
              for (const [offset, lift, tone] of profile) {
                const x = ax + (bx - ax) * t + (na.x + (nb.x - na.x) * t) * (road.width / 2 + offset)
                const z = az + (bz - az) * t + (na.y + (nb.y - na.y) * t) * (road.width / 2 + offset)
                positions.push(x, meshHeight(ground, field, x, z) + (offset > 0 ? lift * ramp : lift), z)
                color.setHex(finish).multiplyScalar(tone * (1 + .13 * variation))
                colors.push(color.r, color.g, color.b)
                uv.push(drain ? -s : s, offset) // negative along-strip UV marks a drain bay
              }
            }
            for (let k = 1; k < profile.length; k++) {
              const u = start + k, v = u + profile.length
              indices.push(u - 1, u, v, u - 1, v, v - 1)
            }
          }
          strip(.005, span - .005, [
            [0, -.015, .22], [.008, rise - .018, .56], [.027, rise, 1.15],
            [.158, rise, 1], [.18, rise - .012, .7], [.19, -.01, .38]
          ], 0x99968c)
          if (drain) {
            // Keep ribs and slots on one surface so they cannot clip through each other on slopes.
            strip(0, span, [[-.35,.016,.8],[-.32,.016,.9],[-.31,.013,1],[-.04,.013,1],[-.03,.016,1],[0,.016,.9]], 0x594f45)
          } else {
            // Two courses of darker granite form the shallow drainage channel.
            strip(0, span, [
              [-.33,.005,.65],[-.18,.012,.91],[-.17,.004,.44],[-.16,.012,.85],[0,.006,.52]
            ], 0x989284)
          }
        }
      }
    }
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, map: noise })
  mat.onBeforeCompile = shader => {
    // Use continuous world coordinates for grime rather than restarting at each kerbstone.
    shader.vertexShader = 'varying vec2 kerbXZ;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>', '#include <begin_vertex>\nkerbXZ = position.xz;')
    shader.fragmentShader = 'varying vec2 kerbXZ;\n' + shader.fragmentShader.replace('#include <map_fragment>', `
      float size = length(fwidth(vMapUv));
      float grit = texture2D(map,kerbXZ/7.).r - .5;
      float stain = texture2D(map,kerbXZ/210.).r - .5;
      float silt = smoothstep(-.2,.42,stain + texture2D(map,kerbXZ/62.).r - .5 + grit*.4);
      float joint = abs(fract(vMapUv.x*4.5 + step(-.17,vMapUv.y)*.5 + .08*grit) - .5);
      float shade = smoothstep(.43,.5,joint) * (1. - smoothstep(.01,.08,size));
      diffuseColor.rgb *= 1. + .62*grit + .26*stain;
      diffuseColor.rgb *= mix(vec3(1.),vec3(.73,.70,.58),silt);
      if (vMapUv.x >= 0. && vMapUv.y < 0.) diffuseColor.rgb *= 1. - .32*shade;
      if (vMapUv.x < 0. && vMapUv.y < -.04 && vMapUv.y > -.31) {
        float slot = smoothstep(.17,.26,abs(fract(vMapUv.x*16.)-.5));
        diffuseColor.rgb *= mix(1.,.09,slot);
      }
    `)
  }
  const edges = new THREE.Mesh(geo, mat)
  edges.receiveShadow = true
  edges.name = 'kerbs and drainage'
  return edges
}
