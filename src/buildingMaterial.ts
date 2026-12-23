import * as THREE from 'three'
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
  for (let i = 0; i < p.count; i++) {
    const id = world.ids[Math.floor(i / 3)]
    low[id] = Math.min(low[id], p.getY(i))
    high[id] = Math.max(high[id], p.getY(i))
  }
  for (let i = 0; i < walls; i += 3) {
    const id = world.ids[i / 3]
    if (high[id] - low[id] > 20) continue
    n.fromBufferAttribute(normals, i)
    const slope = Math.hypot(n.x, n.z)
    for (let j = i; j < i + 3; j++) {
      // Across the pitch and up the slope; nearly flat roofs get zinc instead.
      if (slope < 0.12) local.setXYZ(j, p.getX(j), p.getZ(j), -1)
      else local.setXYZ(j, (n.z * p.getX(j) - n.x * p.getZ(j)) / slope, p.getY(j) / slope, 1)
    }
  }

  // The compiler emits each wall's triangles consecutively. Share a single
  // layout across coplanar triangles, including the triangle under the ridge.
  for (let i = walls, end; i < p.count; i = end) {
    n.fromBufferAttribute(normals, i)
    const id = world.ids[i / 3]
    end = i + 3
    while (world.ids[end / 3] === id && n.dot(next.fromBufferAttribute(normals, end)) > 0.99999 &&
      Math.abs(n.x * (p.getX(end) - p.getX(i)) + n.z * (p.getZ(end) - p.getZ(i))) < 0.01) end += 3
    if (high[id] - low[id] > 20) {
      for (let j = i; j < end; j++) face.setW(j, -1)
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
    for (let j = i; j < end; j++) {
      const x = local.getX(j) - start
      local.setXYZ(j, x, p.getY(j) - base, (b - a) / (width || 1))
      face.setXYZW(j, width, eave - base, ridge, id + 1)
    }
  }
  geo.setAttribute('surface', local)
  geo.setAttribute('facade', face)
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, side: THREE.DoubleSide })
  material.onBeforeCompile = (shader) => {
    const varyings = 'varying vec3 vSurface; varying vec4 vFacade;\n'
    shader.vertexShader = varyings + 'attribute vec3 surface; attribute vec4 facade;\n' + shader.vertexShader
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSurface = surface; vFacade = facade;')
    shader.fragmentShader = varyings + finishes + shader.fragmentShader.replace('#include <color_fragment>',
      '#include <color_fragment>\ndiffuseColor.rgb = finishSurface(diffuseColor.rgb);')
  }
  return material
}

const finishes = /* glsl */ `
float boxMask(vec2 p, vec2 size, vec2 aa) {
  vec2 edge = smoothstep(-aa, aa, size - abs(p));
  return edge.x * edge.y;
}

vec3 finishSurface(vec3 paint) {
  vec2 uv = vSurface.xy;
  vec2 aa = max(fwidth(uv) * 0.65, vec2(0.002));
  if (vFacade.w < 0.0) return vec3(0.92, 0.84, 0.68);
  if (vFacade.w == 0.0) {
    if (vSurface.z == 0.0) return vec3(0.073, 0.089, 0.11);
    bool zinc = vSurface.z < 0.0;
    vec2 tile = uv / (zinc ? vec2(0.55, 4.0) : vec2(0.21, 0.31));
    vec2 detail = 1.0 - smoothstep(vec2(0.1), vec2(0.65), fwidth(tile));
    vec2 t = fract(tile);
    float roll = 0.13 * cos(6.283 * t.x) - 0.22 * step(0.91, t.x);
    float course = 0.15 - 0.28 * t.y - 0.32 * step(0.89, t.y);
    if (zinc) return vec3(0.22, 0.23, 0.24) * (1.0 + roll * detail.x);
    return paint * (0.95 + roll * detail.x + course * detail.y);
  }

  float width = vFacade.x, eave = vFacade.y;
  float style = fract(vFacade.w * 0.618034);
  float grade = uv.y - vSurface.z * (uv.x - width * 0.5);
  float plinth = 0.42 + style * 0.24;
  vec3 stone = mix(vec3(0.31,0.24,0.18), vec3(0.42,0.38,0.34), style);
  vec3 wood = style < 0.4 ? vec3(0.047,0.115,0.085) : vec3(0.19,0.073,0.039);
  vec2 block = vec2(uv.x, plinth-uv.y) / vec2(0.72,0.27);
  block.x += floor(block.y) * 0.5;
  vec2 seam = abs(fract(block + 0.5) - 0.5) * vec2(0.72,0.27);
  float joint = boxMask(seam, vec2(0.36,0.006), aa) + boxMask(seam, vec2(0.006,0.135), aa);
  vec3 wall = mix(stone * (1.0 - 0.23*joint), paint, smoothstep(plinth-aa.y, plinth+aa.y, uv.y));
  wall *= 0.55 + 0.45 * smoothstep(0.0, 0.55, grade);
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
  wall = mix(wall, stone * 1.46, boxMask(q, size + 0.14, aa));
  wall = mix(wall, vec3(0.044,0.035,0.03), boxMask(q, size + 0.045, aa));
  if (door) {
    wall = mix(wall, wood * (0.82 + 0.12*cos(q.x*46.0)), boxMask(q,size,aa));
    wall = mix(wall, vec3(0.045,0.068,0.08), boxMask(q-vec2(0,0.77),vec2(0.39,0.27),aa));
    wall = mix(wall, vec3(0.68,0.49,0.22), boxMask(q-vec2(0.4,0.07),vec2(0.085,0.023),aa));
    return wall;
  }
  float light = fract(style * 7.0 + col * 0.37 + row * 0.71);
  vec3 glass = mix(vec3(0.025,0.035,0.043),vec3(0.16,0.23,0.28),0.44 + 0.37*q.y + 0.22*light);
  vec2 bars = smoothstep(-aa, aa, abs(q-vec2(0.0,size.y*0.32))-0.032);
  float pane = boxMask(q, size - 0.066, aa) * bars.x * bars.y;
  wall = mix(wall, mix(vec3(0.76,0.71,0.6),glass,pane),boxMask(q,size,aa));
  return mix(wall, stone * 1.85, boxMask(q+vec2(0,size.y+0.09),vec2(size.x+0.19,0.05),aa));
}
`
