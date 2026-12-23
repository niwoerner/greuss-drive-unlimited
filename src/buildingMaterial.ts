import * as THREE from 'three'
import { kirchplatzTrim } from './kirchplatzTrim.ts'
import type { World } from './scene.ts'

// Only the shell is surveyed. Derive metre coordinates on it without changing
// positions, topology or shadow geometry. All joinery and finishes are inferred.
export function buildingMaterial(geo: THREE.BufferGeometry, world: World) {
  const p = geo.getAttribute('position'), normals = geo.getAttribute('normal')
  const local = new THREE.BufferAttribute(new Float32Array(p.count * 3), 3)
  const face = new THREE.BufferAttribute(new Float32Array(p.count * 4), 4)
  const n = new THREE.Vector3(), next = new THREE.Vector3()
  const walls = world.roofFloats / 3
  // DEBY_LOD2_433949 is the only shell over 20 m in this slice. Identify it
  // by height rather than a transient triangle index or another world download.
  const low = new Float32Array(world.manifest.buildings.count).fill(Infinity)
  const high = new Float32Array(low.length).fill(-Infinity)
  const roofBase = new Float32Array(low.length).fill(Infinity)
  for (let i = 0; i < p.count; i++) {
    const id = world.ids[Math.floor(i / 3)]
    if (i < walls) roofBase[id] = Math.min(roofBase[id], p.getY(i))
    low[id] = Math.min(low[id], p.getY(i))
    high[id] = Math.max(high[id], p.getY(i))
  }
  for (let i = 0; i < walls; i += 3) {
    const id = world.ids[i / 3]
    n.fromBufferAttribute(normals, i)
    const slope = Math.hypot(n.x, n.z)
    for (let j = i; j < i + 3; j++) {
      face.setXYZ(j, high[id] - low[id] > 20 ? -1 : id, p.getY(j) - roofBase[id], n.z)
      // Across the pitch and up the slope; nearly flat roofs get zinc instead.
      if (slope < 0.12) local.setXYZ(j, p.getX(j), p.getZ(j), -1)
      else local.setXYZ(j, (n.z * p.getX(j) - n.x * p.getZ(j)) / slope, p.getY(j) / slope, 1)
    }
  }

  // The compiler emits each wall's triangles consecutively. Share a single
  // layout across coplanar triangles, including the triangle under the ridge.
  const nearby = []
  // Wall midpoints in local metres, independent of LoD2 triangle order.
  // Only these street-facing elevations need joinery outside Kirchplatz.
  const hauptstrasse = [
    [-25.09, 74.8, 'blue'], [-31.31, 70.64, 'blueSide'], [-22.84, 67.68, 'blueSide'],
    [-35.28, 76.15, 'balcony'], [-35.42, 79.29, 'return'], [-40.57, 79.36, 'garage'],
    [-46.06, 79.01, 'garage'], [-15.07, 84.3, 'cream'], [-10.05, 78.5, 'stairs'],
    [-44.39, 88.72, 'sage'], [-39.84, 95.81, 'sageSide'], [-32.5, 88.42, 'gate']
  ] as const
  for (let i = walls, end; i < p.count; i = end) {
    n.fromBufferAttribute(normals, i)
    const id = world.ids[i / 3]
    end = i + 3
    // Narrow triangles at eaves can have noisy normals. All three vertices must
    // lie within a centimetre of the wall or the opening mask stops at a diagonal.
    while (world.ids[end / 3] === id && n.dot(next.fromBufferAttribute(normals, end)) > 0.999) {
      let distance = 0
      for (let j = end; j < end + 3; j++) {
        distance = Math.max(distance, Math.abs(n.x * (p.getX(j) - p.getX(i)) + n.z * (p.getZ(j) - p.getZ(i))))
      }
      if (distance >= 0.01) break
      end += 3
    }
    if (high[id] - low[id] > 20) {
      for (let j = i; j < end; j++) {
        face.setW(j, -1)
        local.setXYZ(j, n.z * p.getX(j) - n.x * p.getZ(j), p.getY(j) - low[id], p.getY(j) - world.field.sample(p.getX(j), p.getZ(j)))
      }
      continue
    }

    let left = i, right = i, peak = i
    for (let j = i; j < end; j++) {
      const u = n.z * (p.getX(j) - p.getX(i)) - n.x * (p.getZ(j) - p.getZ(i))
      local.setX(j, u)
      if (u < local.getX(left)) left = j
      if (u > local.getX(right)) right = j
      if (p.getY(j) > p.getY(peak)) peak = j
    }
    const start = local.getX(left), width = local.getX(right) - start
    const a = world.field.sample(p.getX(left), p.getZ(left)), b = world.field.sample(p.getX(right), p.getZ(right))
    const base = (a + b) / 2
    let topLeft = -Infinity, topRight = -Infinity
    for (let j = i; j < end; j++) {
      if (local.getX(j) - start < 0.02) topLeft = Math.max(topLeft, p.getY(j))
      if (start + width - local.getX(j) < 0.02) topRight = Math.max(topRight, p.getY(j))
    }
    const eave = Math.min(topLeft, topRight)
    const apex = local.getX(peak) - start
    const ridge = p.getY(peak) - eave > 2.1 && Math.min(apex, width - apex) > 1.4 ? apex : -2
    const mx = (p.getX(left) + p.getX(right)) / 2, mz = (p.getZ(left) + p.getZ(right)) / 2
    const street = mz > 65 && mz < 97 && mx < 0 ? hauptstrasse.find(([x, z]) => Math.abs(mx - x) < 0.3 && Math.abs(mz - z) < 0.3)?.[2] : undefined
    if (width > 1.5 && eave - base > 1.8 && (Math.hypot(mx, mz) < 70 || street)) {
      nearby.push({ i, end, left, topLeft, topRight, base, peak: p.getY(peak), apex, street })
    }
    for (let j = i; j < end; j++) {
      const x = local.getX(j) - start
      local.setXYZ(j, x, p.getY(j) - base, (b - a) / (width || 1))
      face.setXYZW(j, width, eave - base, ridge, id + 1)
    }
  }
  geo.setAttribute('surface', local)
  geo.setAttribute('facade', face)
  // Preserve the existing curtain seeds, which depend on the opening row.
  nearby.sort((a, b) => Number(!!a.street) - Number(!!b.street))
  const { trim, openings } = kirchplatzTrim(geo, world, nearby)
  // Filter the fine aggregate out at distance instead of sampling an aliased
  // hash in each fragment. Reuse the same noise at metre and centimetre scales.
  const samples = new Uint8Array(128 * 128)
  for (let i = 0, seed = 17; i < samples.length; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    samples[i] = seed >>> 24
  }
  const plaster = new THREE.DataTexture(samples, 128, 128, THREE.RedFormat)
  plaster.wrapS = plaster.wrapT = THREE.RepeatWrapping
  plaster.magFilter = THREE.LinearFilter
  plaster.minFilter = THREE.LinearMipmapLinearFilter
  plaster.generateMipmaps = true
  plaster.needsUpdate = true
  const { clay, clayNormal, stucco, stuccoNormal } = world
  clay.colorSpace = stucco.colorSpace = THREE.SRGBColorSpace
  for (const map of [clay, clayNormal, stucco, stuccoNormal]) {
    map.wrapS = map.wrapT = THREE.RepeatWrapping
    map.anisotropy = 4
  }
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, side: THREE.DoubleSide })
  material.onBeforeCompile = (shader) => {
    shader.uniforms.openings = { value: openings }
    shader.uniforms.plaster = { value: plaster }
    shader.uniforms.clay = { value: clay }
    shader.uniforms.clayNormal = { value: clayNormal }
    shader.uniforms.stucco = { value: stucco }
    shader.uniforms.stuccoNormal = { value: stuccoNormal }
    const varyings = 'varying vec3 vSurface; varying vec4 vFacade;\n'
    shader.vertexShader = varyings + 'attribute vec3 surface; attribute vec4 facade;\n' + shader.vertexShader
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSurface = surface; vFacade = facade;')
    shader.fragmentShader = varyings + finishes + shader.fragmentShader.replace('#include <color_fragment>',
      '#include <color_fragment>\ndiffuseColor.rgb = finishSurface(diffuseColor.rgb);')
      .replace('#include <normal_fragment_maps>', `
        #include <normal_fragment_maps>
        // Local u runs along the eave and v climbs the wall or roof pitch.
        if (vFacade.w != 0. || (vSurface.z > 0. && vFacade.x >= 0.)) {
          vec3 across = normalize(cross(viewMatrix[1].xyz, normal));
          vec3 uphill = cross(normal, across);
          normal = normalize(normal + across * relief.x + uphill * relief.y);
        }`)
  }
  return { material, trim }
}

const finishes = /* glsl */ `
uniform highp sampler2D openings;
uniform sampler2D plaster, clay, clayNormal, stucco, stuccoNormal;
vec2 relief = vec2(0.);
float grain(vec2 p) {
  vec3 v = fract(vec3(p.xyx) * vec3(0.1031,0.11369,0.13787));
  v += dot(v, v.yzx + 19.19);
  return fract((v.x + v.y) * v.z) - 0.5;
}

float boxMask(vec2 p, vec2 size, vec2 aa) {
  vec2 edge = smoothstep(-aa, aa, size - abs(p));
  return edge.x * edge.y;
}

vec3 finishSurface(vec3 paint) {
  vec2 uv = vSurface.xy;
  vec2 aa = max(fwidth(uv) * 0.65, vec2(0.002));
  if (vFacade.w == 0.0) {
    if (vFacade.x < 0.) {
      vec2 slate = uv / vec2(.27,.18);
      slate.x += .5 * mod(floor(slate.y),2.);
      vec2 joint = smoothstep(vec2(.80),vec2(.99),fract(slate));
      float visible = 1. - smoothstep(.025,.12,max(aa.x,aa.y));
      float shade = .36*grain(floor(slate)) - dot(joint,vec2(.24,.42));
      float patina = texture2D(plaster,uv/106.0).r - 0.5;
      return vec3(.073,.089,.11) * (1. + shade*visible + .22*patina);
    }
    if (vSurface.z < 0.) {
      float seam = fract(uv.x / .55);
      float roll = .13*cos(6.283*seam) - .22*step(.91,seam);
      return vec3(.22,.23,.24) * (1. + roll * (1. - smoothstep(.04,.24,aa.x)));
    }
    // The scan has 12 tiles across and eight courses. Shuffle whole tile
    // widths per course without letting the offsets distort mip selection.
    vec2 scan = uv / 2.6;
    vec2 dx = dFdx(scan), dy = dFdy(scan);
    vec2 cell = floor(scan * vec2(12.,8.));
    float building = round(vFacade.x);
    scan.x += floor(12. * grain(vec2(cell.y,building))) / 12.;
    vec3 tile = textureGrad(clay,scan,dx,dy).rgb;
    relief = (textureGrad(clayNormal,scan,dx,dy).rg * 2. - 1.) * .85;
    float visible = 1. - smoothstep(.04,.16,max(aa.x,aa.y));
    float firing = grain(cell) * visible;

    // North-facing pitches dry slowly. Water collects near the eaves and
    // leaves narrow trails down the pitch, broken up by individual tiles.
    float age = .5 + grain(vec2(building,17.)) - .22*vFacade.z;
    float patchiness = texture2D(plaster,uv/245.).r - .5;
    float trails = texture2D(plaster,uv*vec2(.041,.004)).r - .5;
    float damp = smoothstep(.24,1.32,age + patchiness + .65*trails
                            + .54*exp(-vFacade.y*2.) - .25*firing);
    vec3 clayColor = paint * mix(vec3(1.),tile*vec3(3.45,9.,19.),.72);
    return clayColor * (.97 + .33*firing - vec3(.44,.30,.24)*damp);
  }

  vec2 p = uv + vFacade.w * vec2(0.93, 0.29);
  float cloud = texture2D(plaster, p / 29.0).r - 0.5;
  float wash = texture2D(plaster, (p + vec2(cloud,-cloud)*.28) / 164.0).r - 0.5;
  float runoff = texture2D(plaster, p * vec2(0.12,0.009)).r - 0.5;
  vec2 renderUV = p / 1.8 + .035*vec2(wash,cloud);
  float sand = texture2D(stucco,renderUV).g - .42;
  relief = (texture2D(stuccoNormal,renderUV).rg * 2. - 1.) * .52;
  float lime = .98 + .17*wash + .085*cloud + 1.27*sand;
  if (vFacade.w < 0.0 && vFacade.w > -1.5) {
    // Kirchplatz 4-002: broken grey margins near the foot of the limewash.
    float splash = vSurface.z - 0.82*wash - 0.49*cloud - 0.16*runoff - 0.18*sand;
    float worn = 1.0 - smoothstep(0.02,0.16,splash);
    vec3 ivory = mix(vec3(.92,.855,.737),vec3(.52,.46,.39),worn);
    return ivory * lime * (.72 + .28*smoothstep(.0,1.5,splash));
  }
  float width = vFacade.x, eave = vFacade.y;
  float style = vFacade.w < -1.5 ? vFacade.z : fract(vFacade.w * 0.618034);
  float grade = uv.y - vSurface.z * (uv.x - width * 0.5);
  float plinth = 0.42 + style * 0.24;
  vec3 stone = mix(vec3(0.31,0.24,0.18), vec3(0.42,0.38,0.34), style);
  vec3 wood = style < 0.4 ? vec3(0.08,0.143,0.115) : vec3(0.21,0.109,0.074);
  vec2 block = vec2(uv.x, plinth-uv.y) / vec2(0.72,0.27);
  block.x += floor(block.y) * 0.5;
  vec2 seam = abs(fract(block + 0.5) - 0.5) * vec2(0.72,0.27);
  float joint = boxMask(seam, vec2(0.36,0.006), aa) + boxMask(seam, vec2(0.006,0.135), aa);
  vec3 wall = mix(stone * (1.0 - 0.23*joint), paint, smoothstep(plinth-aa.y, plinth+aa.y, uv.y));
  // Splash follows the pavement. Rough patches retain more moisture after rain.
  float damp = smoothstep(-.15,.42, wash + .55*cloud + .32*runoff - .45*sand);
  float splash = damp * (1. - smoothstep(.04, .48 + .76*damp, grade));
  wall *= lime * (1. - .32*exp(-max(grade,0.)*6.) - vec3(.21,.23,.26)*splash);
  if (vFacade.w < -1.5) {
    // One texel per opening, shared with the geometry. Keep the original
    // LoD2 shell intact for geography, picking and the closed shadow caster.
    int face = int(round(-vFacade.w)) - 2;
    vec4 grid = texelFetch(openings, ivec2(0, face), 0);
    int col = min(9, int(uv.x / grid.x));
    int row = clamp(int(uv.y / abs(grid.y)), 0, 2);
    // Negative spacing marks two rows extending into a low gable.
    int cell = uv.y >= max(eave, -2.0*grid.y) ? 31 : 1 + row * 10 + col;
    vec4 cut = texelFetch(openings, ivec2(cell, face), 0);
    vec2 d = abs(uv - cut.xy) - cut.zw;
    if (max(d.x,d.y) < 0.0) discard;
    if (cut.z > 0.0) {
      vec2 shadow = abs(uv - cut.xy + vec2(0.035,0.065)) - cut.zw;
      wall *= 0.72 + 0.28*smoothstep(0.08,0.29,length(max(shadow,0.0)));
      // Water leaves the projecting sill at its ends, then fans out as it falls.
      float drop = cut.y - cut.w - uv.y;
      if (drop > 0.) {
        float edge = abs(d.x - .11 + .045*cloud);
        float streak = exp(-edge/(.045 + .075*drop) - 2.1*drop);
        wall *= 1. - (.08 + .32*damp)*streak;
      }
    }
    float roof = eave;
    if (grid.w > 0.0) roof += grid.w * min(uv.x/grid.z,(width-uv.x)/(width-grid.z));
    return wall * (0.47 + 0.53*smoothstep(0.0,0.65,roof-uv.y));
  }
  if (vFacade.z < 0.0) wall *= 0.6 + 0.4 * smoothstep(0.0, 0.38, abs(eave-uv.y));
  if (width < 2.1 || eave < 2.35) return wall;

  float floors = clamp(floor((eave + 0.48) / 2.8), 1.0, 3.0);
  float storey = min(3.4, eave / floors);
  float row = max(0.0, floor(uv.y / storey));
  float bays = max(1.0, floor(width / (2.55 + style * 0.85) + 0.45));
  float bay = width / bays;
  float col = floor(uv.x / bay);
  vec2 q = vec2(uv.x - (col + 0.5) * bay, uv.y - row * storey);
  bool attic = uv.y >= eave;
  if (attic) q = vec2(uv.x - vFacade.z, uv.y - eave);
  else if (row >= floors) return wall;
  // Sample the slope at the bay centre, keeping the lintel level on hills.
  float threshold = vSurface.z * ((col + 0.5) * bay - width * 0.5);
  bool door = !attic && row == 0.0 && col == floor(style * bays) && bays >= 2.0
    && abs(threshold) < 0.48 && threshold + 2.34 < storey;
  vec2 size = attic ? vec2(0.34,0.46) : vec2(0.51,0.65);
  q.y -= attic ? 0.96 : min(1.61, storey * 0.54);
  if (door) { size = vec2(0.59,1.25); q.y = uv.y - threshold - 0.93; }

  // Painted louvred shutters, sandstone reveals, a dark recess and a projecting sill.
  if (!door && !attic && style < 0.54 && bay > 2.45) {
    float shutter = boxMask(vec2(abs(q.x)-0.9,q.y), vec2(0.235,0.71), aa);
    float slat = sin(q.y * 90.0) * (1.0-smoothstep(0.012,0.04,aa.y));
    wall = mix(wall, wood * (1.0 + 0.16 * slat), shutter);
  }
  wall = mix(wall, mix(stone,paint,0.38)*lime, boxMask(q, size + 0.12, aa));
  wall = mix(wall, stone * (0.65 - 0.28*q.y), boxMask(q, size + 0.045, aa));
  if (door) {
    wall = mix(wall, wood * (0.82 + 0.12*cos(q.x*46.0)), boxMask(q,size,aa));
    wall = mix(wall, vec3(0.045,0.068,0.08), boxMask(q-vec2(0,0.77),vec2(0.39,0.27),aa));
    wall = mix(wall, vec3(0.68,0.49,0.22), boxMask(q-vec2(0.4,0.07),vec2(0.085,0.023),aa));
    return wall;
  }
  float light = fract(style * 7.0 + col * 0.37 + row * 0.71);
  float fold = cos(q.x*68.0)*(1.0-smoothstep(.01,.04,aa.x));
  float curtain = smoothstep(0.18,0.38,abs(q.x)+light*0.17) * (0.75+0.25*fold);
  vec3 glass = mix(vec3(0.029,0.034,0.035),vec3(0.19,0.25,0.29),0.21+0.24*q.y+0.43*light);
  glass += vec3(0.095,0.081,0.062)*curtain;
  vec2 bars = smoothstep(-aa, aa, abs(q-vec2(0.0,size.y*0.32))-0.032);
  float pane = boxMask(q, size - 0.066, aa) * bars.x * bars.y;
  wall = mix(wall, mix(vec3(0.55,0.51,0.43),glass,pane),boxMask(q,size,aa));
  return mix(wall, stone * 1.85, boxMask(q+vec2(0,size.y+0.09),vec2(size.x+0.19,0.05),aa));
}
`
