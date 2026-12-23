import { appearanceSeeds } from './appearanceSeeds.ts'
import { finishStyle, observedWalls, paintObserved } from './observedFinishes.ts'
import { roofFrames } from './roofFrames.ts'
import { roofTones } from './roofTones.ts'
import * as THREE from 'three'
import { windowStreet } from './windowStreet.ts'
import { villageTrim } from './villageTrim.ts'
import { facadeDetails } from './facadeDetails.ts'
import { wallShade } from './wallShade.ts'
import { kirchplatzTrim } from './kirchplatzTrim.ts'
import type { World } from './scene.ts'

// Only the shell is surveyed. Derive metre coordinates on it without changing
// positions, topology or shadow geometry. All joinery and finishes are inferred.
export function buildingMaterial(geo: THREE.BufferGeometry, world: World, photo: ImageData, sunlight: THREE.Vector3, seeds = appearanceSeeds(world.manifest.buildings.count, world.manifest.buildings.ids)) {
  const p = geo.getAttribute('position'), normals = geo.getAttribute('normal')
  const local = new THREE.BufferAttribute(new Float32Array(p.count * 3), 3)
  const profile = new THREE.BufferAttribute(new Float32Array(p.count * 4), 4)
  const face = new THREE.BufferAttribute(new Float32Array(p.count * 4), 4)
  const n = new THREE.Vector3(), next = new THREE.Vector3()
  const walls = world.roofFloats / 3
  // DEBY_LOD2_433949 is the only shell over 20 m in this slice. Identify it
  // by height rather than a transient triangle index or another world download.
  const low = new Float32Array(world.manifest.buildings.count).fill(Infinity)
  const table = observedWalls(world), roofs = new Map<number, number>()
  for (const [id, walls] of table) for (const row of walls) if (row[9]) roofs.set(id, row[9])
  const high = new Float32Array(low.length).fill(-Infinity)
  const roofBase = new Float32Array(low.length).fill(Infinity)
  for (let i = 0; i < p.count; i++) {
    const id = world.ids[Math.floor(i / 3)]
    if (i < walls) roofBase[id] = Math.min(roofBase[id], p.getY(i))
    low[id] = Math.min(low[id], p.getY(i))
    high[id] = Math.max(high[id], p.getY(i))
  }
  const tones = roofTones(world, photo), colors = geo.getAttribute('color')
  const tile = new THREE.Color()
  const frames = roofFrames(geo, world.ids, walls / 3)
  for (let i = 0; i < walls; i += 3) {
    const id = world.ids[i / 3]
    n.fromBufferAttribute(normals, frames[i/3])
    const slope = Math.hypot(n.x, n.z)
    const tone = tones[id]
    const roof = roofs.get(id)
    if ((tone || roof) && slope >= .12 && high[id]-low[id] <= 20) {
      if (roof) tile.setHex(roof)
      else tile.fromBufferAttribute(colors,i).lerp(tone!, .84)
      for (let j=i; j<i+3; j++) colors.setXYZ(j,tile.r,tile.g,tile.b)
    }
    for (let j = i; j < i + 3; j++) {
      face.setXYZ(j, high[id] - low[id] > 20 ? -1 : seeds[id], p.getY(j) - roofBase[id], n.z)
      // Across the pitch and up the slope; nearly flat roofs get zinc instead.
      if (slope < 0.12) local.setXYZ(j, p.getX(j), p.getZ(j), -1)
      else local.setXYZ(j, (n.z * p.getX(j) - n.x * p.getZ(j)) / slope, p.getY(j) / slope, 1)
    }
  }

  // The compiler emits each wall's triangles consecutively. Share a single
  // layout across coplanar triangles, including the triangle under the ridge.
  const exposure = wallShade(world)
  const shade = new THREE.BufferAttribute(new Uint8Array(p.count*2), 2, true)
  geo.setAttribute('wallShade', shade)
  const nearby = [], fronts = []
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
    // On the outlying LoD2 houses a return wall may leave several points
    // within a few centimetres of the same corner. Use its highest point.
    const exterior = Math.hypot(p.getX(left),p.getZ(left))>110
    const corner = exterior ? THREE.MathUtils.clamp(width*.12,.02,.13) : .02
    let topLeft = -Infinity, topRight = -Infinity
    for (let j = i; j < end; j++) {
      if (local.getX(j) - start < corner) topLeft = Math.max(topLeft, p.getY(j))
      if (start + width - local.getX(j) < corner) topRight = Math.max(topRight, p.getY(j))
    }
    const eave = Math.min(topLeft, topRight)
    const apex = local.getX(peak) - start
    const ridge = p.getY(peak) - eave > 2.1 && Math.min(apex, width - apex) > 1.4 ? apex : -2
    const mx = (p.getX(left) + p.getX(right)) / 2, mz = (p.getZ(left) + p.getZ(right)) / 2
    const street = mz > 65 && mz < 97 && mx < 0 ? hauptstrasse.find(([x, z]) => Math.abs(mx - x) < 0.3 && Math.abs(mz - z) < 0.3)?.[2] : undefined
    if (width > 1.5 && eave - base > 1.8 && (Math.hypot(mx, mz) < 70 || street)) {
      nearby.push({ i, end, left, topLeft, topRight, base, peak: p.getY(peak), apex, street })
    } else fronts.push({ i, end, left, base })
    const rise = p.getY(peak) - eave
    const gable = rise > .28 && apex > .3 && width-apex > .3
    const radius = Math.hypot(mx,mz)
    const [leftShade,rightShade] = exposure(p.getX(left), p.getZ(left), n.x, n.z, width)
    for (let j = i; j < end; j++) {
      const x = local.getX(j) - start
      shade.setXY(j, leftShade, rightShade)
      local.setXYZ(j, x, p.getY(j) - base, (b - a) / (width || 1))
      face.setXYZW(j, width, eave - base, ridge, seeds[id] + 1)
      // Measured ridge height and location for the verge shadow. Preserve
      // shallow pitches too, even where an attic window would not fit.
      profile.setXYZW(j,gable ? apex : -1,gable ? rise : topRight-topLeft,0,radius)
    }
  }
  geo.setAttribute('surface', local)
  geo.setAttribute('profile', profile)
  geo.setAttribute('facade', face)
  // Preserve the existing curtain seeds, which depend on the opening row.
  nearby.sort((a, b) => Number(!!a.street) - Number(!!b.street))
  // A sparse seed must not force tiny maps to allocate the central
  // reflection atlas. Reuse an idle byte only if no surveyed plinth
  // needs RGB. Both flat and recessed windows copy this attribute.
  const compact = seeds.length <= 256 && seeds.some((seed,i) => seed !== i)
    && !Array.from(table.values()).some(rows => rows.some(row => row[7]))
  const rows = compact ? seeds.length : seeds.reduce((n, seed) => Math.max(n, seed + 1), 0)
  const street = windowStreet(geo, Math.max(1, rows), fronts, compact ? world.ids : undefined)
  const { trim, openings } = kirchplatzTrim(geo, world, nearby)
  paintObserved(geo, world, table, [...nearby, ...fronts])
  if (compact) {
    const data = geo.getAttribute('observed')
    for (let j = walls; j < p.count; j++) data.setY(j, world.ids[Math.floor(j / 3)])
  }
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
  if (compact) material.defines = { ...material.defines, LOCAL_REFLECTION_ROWS: 1 }
  material.onBeforeCompile = (shader) => {
    shader.uniforms.windowWalls = { value: street }
    shader.uniforms.facadeSun = { value: sunlight }
    shader.uniforms.openings = { value: openings }
    shader.uniforms.plaster = { value: plaster }
    shader.uniforms.clay = { value: clay }
    shader.uniforms.clayNormal = { value: clayNormal }
    shader.uniforms.stucco = { value: stucco }
    shader.uniforms.stuccoNormal = { value: stuccoNormal }
    const varyings = 'flat varying vec4 vObserved; varying vec4 vWindowWorld; flat varying vec4 vProfile; flat varying vec4 vGrid; varying vec3 vSurface; varying vec4 vFacade;\n'
    shader.vertexShader = varyings + 'attribute vec2 wallShade; attribute vec4 observed; attribute vec4 profile; attribute vec4 layoutGrid; attribute vec3 surface; attribute vec4 facade;\n' + shader.vertexShader
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWindowWorld = vec4(position, mix(wallShade.x,wallShade.y,clamp(surface.x/max(facade.x,.01),0.,1.))); vObserved = observed; vProfile = profile; vGrid = layoutGrid; vSurface = surface; vFacade = facade;')
    shader.fragmentShader = varyings + finishes + shader.fragmentShader.replace('#include <color_fragment>',
      '#include <color_fragment>\ndiffuseColor.rgb = finishSurface(diffuseColor.rgb, normalize(vViewPosition), normalize(vNormal));')
      .replace('#include <roughnessmap_fragment>', `
        #include <roughnessmap_fragment>
        roughnessFactor = clamp(roughnessFactor + roughnessOffset, .58, .98);`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += glazing;')
      .replace('#include <lights_fragment_end>', `
        // Ease the static street-level occlusion toward open sky above
        // the first storey. Sun, reflections and lit rooms remain separate.
        float heightOverPaving = vSurface.y - vSurface.z*(vSurface.x - .5*vFacade.x);
        float blocked = vWindowWorld.w * (1.-.86*smoothstep(.25,5.6,heightOverPaving));
        irradiance *= 1.-vec3(.31,.355,.39)*blocked;
        #include <lights_fragment_end>`)
      .replace('#include <normal_fragment_maps>', `
        #include <normal_fragment_maps>
        // Local u runs along the eave and v climbs the wall or roof pitch.
        if (vGrid.w != -2. && (vFacade.w != 0. || (vSurface.z > 0. && vFacade.x >= 0.))) {
          vec3 across = normalize(cross(viewMatrix[1].xyz, normal));
          vec3 uphill = cross(normal, across);
          normal = normalize(normal + across * relief.x + uphill * relief.y);
        }`)
  }
  trim.add(facadeDetails(geo, world, fronts, material))
  trim.add(villageTrim(geo, world, fronts))
  return { material, trim }
}

const finishes = /* glsl */ `
uniform highp sampler2D openings, windowWalls;
uniform sampler2D plaster, clay, clayNormal, stucco, stuccoNormal;
uniform vec3 facadeSun;
vec3 glazing = vec3(0.);
vec2 relief = vec2(0.);
float roughnessOffset = 0.;
float grain(vec2 p) {
  vec3 v = fract(vec3(p.xyx) * vec3(0.1031,0.11369,0.13787));
  v += dot(v, v.yzx + 19.19);
  return fract((v.x + v.y) * v.z) - 0.5;
}

float boxMask(vec2 p, vec2 size, vec2 aa) {
  vec2 edge = smoothstep(-aa, aa, size - abs(p));
  return edge.x * edge.y;
}

// Intersect the reflected ray with the nearest visible span. Soften distant
// edges and infer bays from the width, avoiding another scene render.
vec3 streetReflection(vec3 ray, vec3 n, float id, float sky, float blur) {
  vec3 colour = mix(vec3(.066,.075,.081),vec3(.43,.58,.78),sky);
  int sector = abs(n.x)>abs(n.z) ? (n.x>0. ? 0 : 1) : (n.z>0. ? 2 : 3);
  float limit = 42.;
  for (int k=0;k<6;k++) {
    #ifdef LOCAL_REFLECTION_ROWS
      ivec2 at = ivec2(sector*12+2*k,int(vObserved.g));
    #else
      ivec2 at = ivec2(sector*12+2*k,int(id)-1);
    #endif
    vec4 plane = texelFetch(windowWalls,at,0);
    if (dot(plane.zw,plane.zw)<.5) break;
    float incidence = dot(plane.zw,ray.xz);
    if (incidence >= -.01) continue;
    float t = dot(plane.xy-vWindowWorld.xz,plane.zw)/incidence;
    if (t <= .35 || t >= limit) continue;
    vec4 span = texelFetch(windowWalls,at+ivec2(1,0),0);
    vec3 hit = vWindowWorld.xyz+t*ray;
    float u = dot(hit.xz-plane.xy,vec2(plane.w,-plane.z));
    float v = hit.y-span.y;
    float edge = min(u,span.x-u);
    float roof = span.z+span.w*2.*edge/span.x;
    float fade = clamp(t*.012+blur,.07,.55);
    if (edge < -fade || v<0. || v>roof+fade) continue;
    float bay = span.x/max(1.,round(span.x/3.));
    float storey = span.z/max(1.,round(span.z/2.9));
    vec2 grid = vec2(bay,storey);
    float pane = boxMask(mod(vec2(u,v),grid)-.5*grid,vec2(.55,.64),vec2(fade));
    vec3 wall = mix(vec3(.52,.49,.43),vec3(.044,.059,.074),pane);
    wall *= .28+.8*max(0.,dot(plane.zw,facadeSun.xz));
    wall = mix(wall,vec3(.13,.058,.034),smoothstep(span.z-.22,span.z,v));
    colour = mix(colour,wall,smoothstep(-fade,fade,min(edge,roof-v)));
    limit = t;
  }
  return colour;
}

vec3 finishSurface(vec3 paint, vec3 eye, vec3 normalView) {
  vec2 uv = vSurface.xy;
  vec2 aa = max(fwidth(uv) * 0.65, vec2(0.002));
  if (vGrid.w == -2.) return paint*(.82+.42*texture2D(plaster,uv/3.).r);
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
  // The trowel compresses some patches more tightly than others.
  // Vary the grain and reflected lobe together using the same two maps.
  float grit = smoothstep(-.29,.29,wash-.34*cloud+.21*runoff);
  relief = (texture2D(stuccoNormal,renderUV).rg * 2. - 1.) * mix(.40,.73,grit);
  roughnessOffset = mix(-.07,.11,grit) + .21*sand;
  float lime = .98 + .17*wash + .085*cloud + mix(1.02,1.51,grit)*sand;
  if (vFacade.w < 0.0 && vFacade.w > -1.5) {
    // Kirchplatz 4-002: broken grey margins near the foot of the limewash.
    float splash = vSurface.z - 0.82*wash - 0.49*cloud - 0.16*runoff - 0.18*sand;
    float worn = 1.0 - smoothstep(0.02,0.16,splash);
    vec3 ivory = mix(vec3(.92,.855,.737),vec3(.52,.46,.39),worn);
    return ivory * lime * (.72 + .28*smoothstep(.0,1.5,splash));
  }
  float width = max(vFacade.x,.001), eave = vFacade.y;
  float finish = vObserved.w;
  bool documented = finish > .5;
  bool roller = finish >= ${finishStyle.Roller}. && finish <= ${finishStyle.Partial}.;
  float style = vFacade.w < -1.5 ? vFacade.z : fract(round(vFacade.w) * 0.618034);
  float grade = uv.y - vSurface.z * (uv.x - width * 0.5);
  float plinth = 0.42 + style * 0.24;
  vec3 stone = mix(vec3(0.31,0.24,0.18), vec3(0.42,0.38,0.34), style);
  if (vObserved.r > 0.) stone = vObserved.rgb / 255.;
  vec3 wood = style < 0.4 ? vec3(0.08,0.143,0.115) : vec3(0.21,0.109,0.074);
  vec2 block = vec2(uv.x, plinth-uv.y) / vec2(0.72,0.27);
  block.x += floor(block.y) * 0.5;
  vec2 seam = abs(fract(block + 0.5) - 0.5) * vec2(0.72,0.27);
  float joint = boxMask(seam, vec2(0.36,0.006), aa) + boxMask(seam, vec2(0.006,0.135), aa);
  vec3 wall = mix(stone * (1.0 - 0.23*joint), paint, smoothstep(plinth-aa.y, plinth+aa.y, uv.y));
  // Splash follows the pavement. Rough patches retain more moisture after rain.
  float damp = smoothstep(-.15,.42, wash + .55*cloud + .32*runoff - .45*sand);
  float splash = damp * (1. - smoothstep(.04, .48 + .76*damp, grade));
  // The foot of a wall dries unevenly. Grade follows the terrain, while
  // capillary moisture rises in the masonry below the rendered finish.
  float north = .5 - .5*(normalView * mat3(viewMatrix)).z;
  float wear = smoothstep(.16,.88,.62*style + .38*north + .24*wash);
  float detail = 1. - smoothstep(.018,.11,max(aa.x,aa.y));
  float tide = grade - (.09+.35*wear + .39*wash + .23*cloud + .14*runoff + .47*sand);
  float wet = 1. - smoothstep(-.17,.13,tide);
  float salts = detail*(1.-smoothstep(.006,.071,abs(tide)))*wear;
  float contact = exp(-max(grade,0.)*5.7);
  float grime = (.10+.26*wear)*wet + .29*contact;
  vec3 weather = lime * (1. - vec3(.21,.23,.26)*splash - vec3(.87,.81,.94)*grime);
  weather += vec3(.21,.185,.16)*salts;
  wall *= weather;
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
  // The detailed trim, church and roofs have already returned. Keep the
  // remaining styles stable across all faces of a building, even at grazing angles.
  float id = round(vFacade.w);
  float period = fract(id * .75487767);
  float fine = 1. - smoothstep(.015,.085,max(aa.x,aa.y));
  float accent = fract(id*.392742);
  float setback = smoothstep(85.,140.,abs(vProfile.w));
  // Limewash and joinery belong to the whole building, including its
  // recessed window backs. Keep the two palettes independent.
  float stain = fract(id*.28371);
  wood = stain < .23 ? vec3(.076,.125,.099) : stain < .45 ? vec3(.093,.134,.167)
       : stain < .65 ? vec3(.221,.097,.058) : stain < .81 ? vec3(.188,.054,.035) : vec3(.094,.071,.05);
  bool pitched = vProfile.x > 0.;
  float rise = pitched
    ? vProfile.y * min(uv.x/vProfile.x,(width-uv.x)/(width-vProfile.x))
    : mix(max(-vProfile.y,0.),max(vProfile.y,0.),uv.x/width);
  float roofLine = eave + rise - uv.y;
  // Mineral pigments and tiled or rendered plinths vary by house. Keep
  // masonry courses horizontal on slopes, even when the pavement climbs.
  if (vProfile.w != 0.) {
    vec3 pigment = accent < .17 ? vec3(.94,.656,.523) : accent < .34 ? vec3(.657,.769,.657)
                 : accent < .53 ? vec3(.988,.845,.558) : accent < .69 ? vec3(.653,.773,.875)
                 : accent < .8 ? vec3(.83,.676,.614) : vec3(.958,.935,.871);
    vec3 render = documented ? paint : mix(paint,pigment,.50+.32*setback);
    if (finish == ${finishStyle.Brick}.) {
      vec2 units = uv / vec2(.255,.077);
      units.x += .5*mod(floor(units.y),2.);
      vec2 gap = abs(fract(units+.5)-.5)*vec2(.255,.077);
      float mortar = 1.-smoothstep(.003,.007+max(aa.x,aa.y),min(gap.x,gap.y));
      render *= 1.+grain(floor(units))*.28*fine;
      render = mix(render,vec3(.44,.326,.244),mortar*fine*.74);
    }
    wall = render * weather;
    // Flush painted corner strips or alternate sandstone blocks. Slightly
    // displaced lower shadows pick out each course without extra geometry.
    float corner = min(uv.x,width-uv.x);
    if (width > 3. && eave > 3.3 && period < .48) {
      float course = floor(uv.y/.325);
      float blocks = step(.35,period);
      float thickness = .222 + blocks*(.109+.116*mod(course,2.));
      float joint = abs(fract(uv.y/.325+.5)-.5)*.325;
      float pointing = blocks*(1.-smoothstep(.004,.004+aa.y,joint))*fine;
      float strip = 1.-smoothstep(thickness-aa.x,thickness+aa.x,corner);
      vec3 trim = mix(vec3(.94,.89,.788),vec3(.615,.469,.358),blocks);
      trim *= weather*(1.+blocks*.10*grain(vec2(course,id))-.43*pointing);
      wall = mix(wall,trim,strip);
      wall *= 1.-.2*exp(-abs(corner-thickness)*57.)*fine;
    }
    // A restrained string course between storeys on older plaster fronts.
    if (eave > 5.2 && style < .4 && width > 4.) {
      float y = uv.y-min(3.4,eave/floor((eave+.48)/2.8));
      float band = 1.-smoothstep(.072-aa.y,.072+aa.y,abs(y));
      wall = mix(wall,vec3(.81,.733,.629)*weather,band);
      wall *= 1.-.33*exp(-abs(y+.082)*21.)*fine;
    }
    float baseLine = plinth+.14*period;
    if (abs(vSurface.z)>.065) baseLine += floor(vSurface.z*(uv.x-width*.5)/.242+.5)*.242;
    float baseEdge = uv.y-baseLine;
    vec2 course = uv / vec2(.43,.242);
    vec2 dist = abs(fract(course)-.5)*vec2(.43,.242);
    float gap = 1.-smoothstep(.004,.004+max(aa.x,aa.y),min(dist.x,dist.y));
    vec3 dado = mix(vec3(.146,.119,.099),vec3(.31,.295,.266),period);
    if (vObserved.r > 0.) dado = stone;
    dado *= weather*(1.-.24*splash);
    if (accent<.6) dado *= 1.-.28*gap*fine+.076*grain(floor(course+.5)+id);
    wall = mix(dado,wall,smoothstep(-aa.y,aa.y,baseEdge));
    // A projecting stone cap collects a dirty line under the lip and
    // catches daylight along its rounded upper arris.
    float lip = 1.-smoothstep(.012-aa.y,.012+aa.y,abs(baseEdge+.012));
    wall *= 1.-.41*exp(-abs(baseEdge+.032)*28.)*fine;
    wall = mix(wall,stone*weather*(1.16+.2*cloud),lip*fine);
    // Water gathers under the gutter and drags grit along the render.
    float trail = smoothstep(.10,.39,runoff+.24*wash);
    wall *= 1.-(.08+.27*trail)*exp(-1.6*max(0.,roofLine))*wear;

    if (!documented && pitched && vProfile.y > 1.15 && (period < .35 || style > .74)) {
      // Narrow, partially faded timber boarding with a tucked metal apron.
      float panel = uv.x/.151;
      float tongue = smoothstep(.405,.495,abs(fract(panel)-.5))*fine;
      vec3 boards = mix(vec3(.139,.061,.031),vec3(.258,.149,.081),accent);
      boards *= .93 + .25*grain(vec2(floor(panel),id)) + .19*runoff - .47*tongue;
      float cutoff = uv.y-eave+.12;
      wall = mix(wall,boards,smoothstep(-aa.y,aa.y,cutoff));
      wall *= .53+.47*smoothstep(.03,.13,abs(cutoff));
    }
    // Where a hipped or stepped roof departs from the simple profile,
    // taper the inferred overhang rather than painting a whole triangle.
    float fascia = smoothstep(-.18,-.05,roofLine);
    wall *= 1.-.57*fascia*(1.-smoothstep(.03,.62,roofLine));
    float strip = fascia*(1.-smoothstep(.135-aa.y,.135+aa.y,roofLine));
    wall = mix(wall,vec3(.103,.057,.032)*(.87+.22*wash),strip);
    if (vProfile.z>0.) {
      float landing = min(3.4,eave/floor((eave+.48)/2.8))+.09;
      vec2 edge = abs(vec2(uv.x-width*.5,uv.y-landing+.46))-vec2(vProfile.z,.56);
      wall *= .57+.43*smoothstep(.0,.44,max(edge.x,edge.y));
    }
  }
  if (!pitched && abs(vProfile.y)<.22 && vProfile.w != 0.) {
    // Folded gutter and round zinc downpipe, modelled in the wall finish.
    float fall = eave - uv.y;
    float trough = boxMask(vec2(0.,fall-.095),vec2(1.,.075),aa);
    wall = mix(wall,vec3(.135,.125,.11)*(.78+.46*fine*cos(30.*(fall-.06))),trough);
    if (width > 3. && eave > 2.4 && fall > .15) {
      float pipe = uv.x - .155;
      float ring = 1.-smoothstep(.013,.013+aa.y,abs(fract((uv.y-.57)/1.9+.5)-.5)*1.9);
      wall *= .58 + .42*smoothstep(.03,.13,abs(pipe-.038));
      vec3 zinc = vec3(.19,.18,.16) * (.84+.56*fine*cos(52.*(pipe+.014))-.27*ring);
      wall = mix(wall,zinc,1.-smoothstep(.053-aa.x,.053+aa.x,abs(pipe)));
    }
  }
  // Weathered lime render over stone, with worn corners and a sliding
  // double plank gate. The iron running track projects over the opening.
  if (vGrid.w < -2.5) {
    vec2 g = uv-vec2(abs(vGrid.z),1.81);
    vec2 border = abs(g)-vGrid.xy;
    float edge = max(border.x,border.y);
    if (vGrid.z < 0.) {
      float plank = g.x/.137;
      float grainLine = texture2D(plaster,uv*vec2(.73,.006)).r-.5;
      float joint = smoothstep(.44,.49,abs(fract(plank)-.5))*fine;
      float age = .26*grain(vec2(floor(plank),id))+.41*grainLine+.25*wash;
      vec3 oak = mix(vec3(.10,.024,.014),vec3(.236,.066,.029),period);
      oak *= 1.+age-.52*joint;
      float batten = boxMask(vec2(0.,abs(g.y)-1.4),vec2(1.,.064),aa);
      oak = mix(oak,oak*.67,batten);
      float bolt = boxMask(vec2(abs(g.x)-vGrid.x+.15,abs(g.y)-1.4),vec2(.044,.045),aa);
      oak *= 1.-.7*bolt;
      oak *= .36+.64*smoothstep(0.,.32,-edge);
      oak *= .4+.6*smoothstep(.008,.025,abs(g.x));
      vec2 lock = vec2(abs(g.x)-.115,g.y+.72);
      return mix(oak,vec3(.04,.038,.034),boxMask(lock,vec2(.045,.15),aa));
    }
    if (edge < 0.) discard;
    vec3 limewash = vec3(.425,.393,.329)*lime*(1.+.32*wash-.56*splash);
    // Stagger the pale limestone courses. A thin dark bevel and lighter
    // mortar catch the light separately; filter the joint out in long views.
    if (period > .42) {
      vec2 moduleSize = vec2(.55,.245);
      vec2 blocks = (uv+.005*vec2(cloud,sand))/moduleSize;
      blocks.x += .5*mod(floor(blocks.y),2.);
      vec2 gap = abs(fract(blocks+.5)-.5)*moduleSize;
      float tint = grain(floor(blocks)+id);
      vec2 groove = 1.-smoothstep(.011-aa,.011+aa,gap);
      vec2 pointing = 1.-smoothstep(.005-aa,.005+aa,gap);
      limewash = vec3(.55,.49,.405)*lime*(1.+.21*tint+.12*wash-.42*splash);
      limewash *= 1.-.55*max(groove.x,groove.y)*fine;
      limewash = mix(limewash,vec3(.385,.355,.31)*lime,max(pointing.x,pointing.y)*fine);
    }
    float exposed = smoothstep(.14,.46,damp-.43*grade+.15*runoff);
    limewash = mix(limewash,stone*(.87+.28*cloud-.42*joint),exposed);
    limewash = mix(limewash,vec3(.39,.25,.16)*lime,1.-smoothstep(.19,.21,edge));
    float vents = boxMask(vec2(mod(g.x+.4,.8)-.4,g.y-3.),vec2(.08,.19),aa);
    if (period > .65) vents = boxMask(vec2(abs(g.x)-.87,g.y-3.1),vec2(.32,.43),aa);
    limewash *= 1.-.91*vents*(1.-smoothstep(1.7,1.9,abs(g.x)));
    return limewash*(.56+.44*smoothstep(0.,.26,edge))*(1.-.68*grime);
  }
  if (width < 2.1 || eave < 2.15) return wall;

  // Low outbuildings get sectional doors that meet the local grade.
  if (eave < 3.25 && width > 3.1 && abs(vSurface.z) < .12 && period < .69 && uv.y < eave) {
    float span = width / max(1.,floor(width/3.6));
    float u = mod(uv.x,span) - span*.5;
    float slope = vSurface.z * (uv.x-u-width*.5);
    float h = min(slope+2.36,eave-.21) - uv.y;
    float side = abs(u) - min(1.46,span*.5-.27);
    float edge = max(side,-h);
    float groove = (1.-smoothstep(.005,.005+aa.y,abs(fract(h/.36+.5)-.5)*.36))*fine;
    vec3 gate = mix(wood*.58,vec3(.33,.31,.275),smoothstep(.32,.44,style));
    if (accent < .38) {
      // Older double-leaf garage doors retain the vertical ribs and latch.
      float rib = .86+.16*abs(cos(u*39.))*fine;
      gate = mix(vec3(.15,.077,.038),vec3(.12,.154,.143),period) * rib;
      gate *= .23+.77*smoothstep(.005,.022,abs(u));
      gate = mix(gate,vec3(.033),boxMask(vec2(u+.11,h-1.28),vec2(.08,.027),aa));
    } else {
      float glass = boxMask(vec2(mod(u+.315,.63)-.315,h-.43),vec2(.214,.11),aa);
      if (period > .24 && abs(u)<1.17) gate = mix(gate,vec3(.074,.096,.112),glass);
    }
    gate *= (.9+.19*wash-.42*groove)*(.32+.68*smoothstep(0.,.21,-edge));
    if (accent > .56) {
      // Rolled ridges catch alternating highlights on sheet-steel doors.
      gate *= 1.+.118*fine*cos(h*106.)+.08*runoff;
      gate *= .76+.24*smoothstep(.04,.33,grade);
    }
    // Pressed panels and bevels follow the sectional door courses.
    if (accent >= .38 && h > .07 && edge < -.065) {
      float bay = min(1.46,span*.5-.27)*.5;
      vec2 cell = vec2(mod(u,bay)-bay*.5,mod(h,.36)-.18);
      vec2 halfPanel = vec2(bay*.5-.068,.119);
      float recess = boxMask(cell,halfPanel,aa);
      // A folded edge catches daylight across the bottom of each field.
      float ridge = boxMask(cell+vec2(.0,.017),halfPanel+.009,aa);
      float bevel = boxMask(cell-vec2(.009,-.018),halfPanel-.014,aa);
      gate *= 1.+.21*ridge-.65*recess+.36*bevel;
      if (period <= .24 && h > .64 && h < .82) {
        float vent = boxMask(vec2(cell.x,h-.73),vec2(.101,.044),aa);
        gate *= 1.-vent*(.63+.22*cos(h*177.)*fine);
      }
    }
    float handle = boxMask(vec2(u,h-1.42),vec2(.13,.04),aa);
    gate = mix(gate,vec3(.034,.031,.027),handle);
    float lever = boxMask(vec2(u+.043,h-1.42),vec2(.079,.014),aa);
    gate = mix(gate,vec3(.393,.384,.359),lever);
    float channel = boxMask(vec2(side+.036,0.),vec2(.017,1.),aa);
    gate = mix(gate,vec3(.145,.141,.129),channel);
    gate *= .65+.35*smoothstep(.04,.31,grade+.07*wash);
    gate *= 1.-.15*exp(-abs(side+.178)*10.)*damp;
    relief *= smoothstep(-.04,.04,edge);
    if (h < 0. && h > -.147 && side < .09)
      wall = mix(wall,vec3(.125,.122,.106),.44);
    wall *= .35+.65*smoothstep(.03,.16,edge);
    return mix(wall,gate,1.-smoothstep(-max(aa.x,aa.y),max(aa.x,aa.y),edge));
  }

  float floors = clamp(floor((eave + 0.48) / 2.8), 1.0, 3.0);
  float storey = min(3.4, eave / floors);
  float row = max(0.0, floor(uv.y / storey));
  float bays = max(1.0, floor(width / (2.55 + style * 0.85) + 0.45));
  if (vGrid.z != 0.) bays = abs(vGrid.z);
  float bay = width / bays;
  float col = floor(uv.x / bay);
  vec2 q = vec2(uv.x - (col + 0.5) * bay, uv.y - row * storey);
  bool attic = uv.y >= eave;
  if (attic) q = vec2(uv.x - vFacade.z, uv.y - eave);
  else if (row >= floors) return wall;
  // Sample the slope at the bay centre, keeping the lintel level on hills.
  float threshold = vSurface.z * ((col + 0.5) * bay - width * 0.5);
  bool door = !attic && row == 0.0 && col == floor(style * bays) && bays >= 2.0
    && vProfile.w >= 0. && abs(threshold) < 0.48 && threshold + 2.34 < storey;
  vec2 size = attic ? vec2(.34,.46) : vec2(min(.46+.22*period, bay*.32), .54+.19*style);
  if (vGrid.z != 0. && !attic) {
    size = vGrid.xy;
    door = row == 0. && col == vGrid.w;
  }
  q.y -= attic ? 0.96 : min(1.61, storey * 0.54);
  if (door) { size = vec2(0.59,1.25); q.y = uv.y - threshold - 0.93; }

  if (vProfile.z>0. && row==1. && col==floor((bays-1.)*.5) && !attic) {
    // French doors run down to the balcony slab.
    size.y=1.08;
    q.y=uv.y-storey-1.16;
  }
  if (!attic && vGrid.z > 0. && all(lessThan(abs(q),size))) discard;
  // Paired louvres with perimeter rails and a central crosspiece.
  if (!roller && !door && !attic && style < .44 && bay > 4.*size.x+.4) {
    vec2 leaf = vec2(abs(q.x)-1.5*size.x-.14,q.y);
    vec2 extent = vec2(.5*size.x,size.y+.08);
    float shutter = boxMask(leaf,extent,aa);
    float slats = boxMask(leaf,extent-.054,aa)*smoothstep(.024,.024+aa.y,abs(q.y));
    wall *= 1.-.33*boxMask(leaf+vec2(.04,.05),extent+.018,aa);
    // Sloping louvres, painted stile edges and paired wrought iron straps.
    float slat = fract(q.y/.068);
    float shadow = smoothstep(.48,.98,slat)*(1.-smoothstep(.012,.036,aa.y));
    vec3 shutterPaint = wood*(1.+.25*runoff+.11*cloud);
    shutterPaint *= 1.+slats*(fine*(.13-.66*shadow)-.17);
    vec2 gap = extent-abs(leaf);
    float rim = min(gap.x,gap.y);
    shutterPaint *= .64+.36*smoothstep(0.,.022,rim);
    vec2 hinge = vec2(leaf.x+extent.x-.057,abs(q.y)-extent.y+.124);
    float strap = max(boxMask(hinge,vec2(.072,.016),aa),boxMask(hinge+vec2(.049,0.),vec2(.019,.051),aa));
    shutterPaint = mix(shutterPaint,vec3(.025,.022,.018),strap*fine);
    wall = mix(wall,shutterPaint,shutter);
  }

  // Project the back of a shallow recess into the opening. Clip at the
  // front lip so the near jamb hides more of the sash as we drive past.
  vec3 up = viewMatrix[1].xyz;
  float facing = abs(dot(eye,normalView));
  vec2 sight = vec2(dot(eye,cross(up,normalView)),dot(eye,up));
  vec2 inset = vGrid.z < 0. ? q : q - sight * (.105 / max(.2,facing));
  float opening = boxMask(q,size,aa);
  vec2 margin = size - abs(q);
  float shade = .47+.53*smoothstep(.0,.24,min(margin.x,margin.y));
  vec3 surround = mix(stone,paint,period*.76)*lime;
  if (vGrid.z == 0. && !attic) {
    // A projecting surround darkens the render beneath it.
    vec2 shadow = abs(q+vec2(.055,.078))-size;
    wall *= .58+.42*smoothstep(.085,.24,max(shadow.x,shadow.y));
  }
  if (style < .34) surround = vec3(.388,.217,.138)*lime;
  if (door && vGrid.z > 0.) {
    wall *= 1.-.38*boxMask(q-vec2(.03,.94),vec2(.78,.45),aa+.15);
  }
  // A shallow stepped moulding catches a highlight above a darker drip.
  // Keep the bevel aligned to the physical reveals on street-facing walls.
  float rimDistance = max(-margin.x,-margin.y);
  float outer = 1.-smoothstep(.108,.108+max(aa.x,aa.y),rimDistance);
  // Round the lip of the stone casing so the sun can pick out either
  // jamb and the drip edge as it moves. Fade detail below a pixel.
  vec2 outward = margin.x < margin.y ? vec2(sign(q.x),0.) : vec2(0.,sign(q.y));
  float bevel = smoothstep(.061,.098,rimDistance) - smoothstep(.098,.115,rimDistance);
  float insetLip = 1.-smoothstep(.002,.029,abs(rimDistance-.016));
  float resolved = 1.-smoothstep(.009,.039,max(aa.x,aa.y));
  relief = mix(relief,.28*relief + outward*(.45*bevel-.28*insetLip)*resolved,outer);
  roughnessOffset = mix(roughnessOffset,-.055,outer);
  vec3 trim = mix(surround,vec3(.82,.77,.686)*weather,.28+.28*accent);
  if (finish == ${finishStyle.Stone}.) trim = vec3(.64,.467,.298)*lime;
  if (finish == ${finishStyle.RedStone}.) trim = vec3(.47,.185,.126)*lime;
  trim *= 1.+.09*cloud+.07*bevel*resolved;
  trim *= 1.-.29*exp(-36.*abs(rimDistance-.052))*fine;
  wall = mix(wall,trim,outer);
  wall = mix(wall,stone*(.44-.22*q.y),boxMask(q,size+.028,aa));
  relief *= 1.-opening;
  roughnessOffset = mix(roughnessOffset,0.,opening);
  float frame = opening * boxMask(inset,size,aa);
  if (door) {
    vec3 oak = wood*(.84+.28*runoff+.11*fine*cos(inset.x*74.));
    // Recessed lower panels, glazed transom and brass lever.
    vec2 panel = vec2(abs(inset.x)-.227,inset.y+.26);
    oak *= 1.-.44*boxMask(panel,vec2(.192,.61),aa)+.31*boxMask(panel,vec2(.16,.57),aa);
    oak = mix(oak,vec3(.068,.088,.10),boxMask(inset-vec2(0,.77),vec2(.39,.27),aa));
    oak = mix(oak,vec3(.68,.49,.22),boxMask(inset-vec2(.4,.07),vec2(.085,.023),aa));
    if (accent > .44) {
      // Offset narrow glazing and brushed metal pull on post-war entries.
      oak = mix(vec3(.073,.086,.084),wood,style)*(.83+.17*runoff+.11*fine*cos(inset.y*35.));
      vec2 side = inset-vec2(-.26,.19);
      oak = mix(oak,vec3(.38,.36,.33),boxMask(side,vec2(.132,.755),aa));
      oak = mix(oak,vec3(.086,.126,.159),boxMask(side,vec2(.11,.732),aa));
      oak = mix(oak,vec3(.54,.51,.47),boxMask(inset-vec2(.39,.17),vec2(.021,.33),aa));
    }
    // Bottom kick plate and a small lock cylinder below the handle.
    oak = mix(oak,vec3(.223,.199,.161),boxMask(inset+vec2(0.,.81),vec2(.512,.046),aa));
    oak *= 1.-.65*boxMask(inset-vec2(.392,-.023),vec2(.027,.043),aa);
    float jamb = boxMask(inset,size-.069,aa);
    oak = mix(wood*.33,oak,jamb);
    float letter = boxMask(q-vec2(.91,.19),vec2(.145,.195),aa);
    vec3 letterbox = mix(vec3(.094,.095,.092),vec3(.021),boxMask(q-vec2(.91,.27),vec2(.11,.022),aa));
    wall = mix(wall,letterbox,letter);
    wall *= 1.-.36*boxMask(q-vec2(.02,.91),vec2(.89,.43),aa+.22);
    // Doorbell and brushed metal nameplate.
    vec2 bell = q-vec2(-.84,.39);
    wall = mix(wall,vec3(.19,.178,.166),boxMask(bell,vec2(.052,.09),aa));
    wall = mix(wall,vec3(.52,.49,.465),boxMask(bell-vec2(0,.026),vec2(.04,.023),aa));
    return mix(wall,oak*shade,frame);
  }

  // Keep the sill and runoff on the plaster, but trace interiors only
  // where the filtered frame actually covers the wall.
  if (frame > 0.) {
    float light = .5+grain(vec2(id+(attic ? 0. : col),11.*(attic ? 4. : row)+id));
    // Cloth hangs behind the sash. Project a second ray to a box interior,
    // stopping at the first side wall, floor, ceiling or back wall.
    vec2 slope = -sight/max(.12,facing);
    vec2 cloth = inset + .17*slope;
    float fold = cos((cloth.x + .042*sin(cloth.y*3.+light*6.))*68.)*fine;
    float curtain = smoothstep(.16,.27,abs(cloth.x)+light*.11)*(.73+.24*fold);
    vec2 bounds = vec2(1.48+.38*light,1.36);
    vec2 reach = (bounds-sign(slope)*inset)/max(abs(slope),vec2(.001));
    float back = 2.8+1.4*light;
    float depth = min(back,min(reach.x,reach.y));
    vec2 room = inset+slope*depth;
    float side = smoothstep(.0,.12,back-depth);
    float ceiling = smoothstep(1.25,1.36,room.y);
    float lightPool = exp(-1.3*dot(room-vec2(light-.5,.64),room-vec2(light-.5,.64)));
    float interior = (.52+.35*lightPool+.14*room.y-.23*side+.28*ceiling);
    vec2 art = room-vec2(.9-1.8*light,.12);
    interior *= 1.-.56*boxMask(art,vec2(.42,.32),aa+.04);
    interior *= .47+.53*smoothstep(-.51,-.39,room.y);
    // A shaded reading lamp on a table, closer than the rear wall.
    vec2 lampUV = inset+slope*1.12-vec2(.34-.78*light,.035);
    float lampshade = boxMask(lampUV,vec2(.146-.34*clamp(lampUV.y,-.11,.11),.11),aa+.012);
    float stand = boxMask(lampUV+vec2(0.,.26),vec2(.022,.17),aa+.008);
    float visible = fine*(1.-smoothstep(.62,.85,light));
    interior *= 1.-visible*(.82*stand+.31*lampshade);
    vec3 glass = mix(vec3(.084,.092,.096)*interior,vec3(.19,.187,.17),curtain);
    glass += vec3(.16,.126,.08)*lampshade*visible*(1.-curtain);
    float transmission = 1.;
    // Vary the roller blind drop per opening, with no slat shimmer at distance.
    if (!roller && style >= .44 && light > .52) {
      float drop = inset.y - size.y*(1.-3.8*(light-.52));
      transmission = 1.-smoothstep(-aa.y,aa.y,drop);
      vec3 blind = mix(vec3(.25,.22,.19),vec3(.49,.46,.41),period);
      glass = mix(glass,blind*(.84+.18*fine*sin(drop*125.)),smoothstep(-aa.y,aa.y,drop));
    }
    if (light<.24) {
      float hem = -.18+.052*cos(cloth.x*21.);
      float lace = .69+.31*fine*sin(cloth.y*124.)*sin(cloth.x*69.);
      glass += vec3(.16,.15,.13)*lace*(1.-smoothstep(hem-.016,hem+.016,cloth.y));
    }
    // Distinct fabric dyes and a valance in some of the windows.
    glass *= mix(vec3(.77,.85,.96),vec3(1.13,.91,.72),fract(light*4.2));
    if (light>.28 && light<.44) {
      float hem = size.y-.215+.042*cos(inset.x*14.);
      glass = mix(glass,vec3(.295,.263,.20)*(.92+.22*fold),smoothstep(hem-aa.y,hem+aa.y,inset.y));
    }
    float sky = smoothstep(-.18,.54,-sight.y);
    float mirror = .18 + .52*pow(1.-clamp(facing,0.,1.),3.);
    glass *= 1.-mirror;
    vec2 bars = smoothstep(-aa,aa,abs(inset-vec2(0.,size.y*.32))-.032);
    float pane = boxMask(inset,size-.066,aa);
    // Rubber bead between the glazing and the painted sash.
    float seal = boxMask(inset,size-.047,aa) - pane;
    if (!attic && period > .17) pane *= bars.x;
    if (style < .46) pane *= bars.y;
    // Use one stable occupancy decision per room. A partially lowered blind
    // occludes interior light but still reflects the sky outside the glass.
    float occupancy = .5+grain(vec2(id*5.3+col,row+id*1.1));
    float evening = 1.-smoothstep(-.026,.155,facadeSun.y);
    vec3 reflection = reflect(-eye,normalView);
    vec3 sunView = mat3(viewMatrix)*facadeSun;
    float glint = pow(max(0.,dot(reflection,sunView)),220.)*smoothstep(.02,.16,facadeSun.y);
    vec3 street = mix(vec3(.06),vec3(.43,.58,.78),sky);
    if (pane*frame > .01 && max(aa.x,aa.y)<.13) {
      vec3 ray = reflection*mat3(viewMatrix);
      vec3 outside = streetReflection(ray,normalView*mat3(viewMatrix),id,sky,max(aa.x,aa.y));
      street = mix(outside,street,smoothstep(.04,.13,max(aa.x,aa.y)));
    }
    vec3 reflected = street*mirror*(1.-.91*evening);
    reflected += vec3(.92,.70,.48)*glint;
    vec3 lamp = mix(vec3(1.,.43,.135),vec3(1.,.71,.41),period);
    float lit = smoothstep(occupancy-.06,occupancy+.06,evening*.46-.1);
    float glow = .27*exp(-9.*dot(lampUV,lampUV))+1.68*lampshade;
    float shadeLight = mix(.68*interior+glow*visible,.23+.095*fold,curtain)*(.7+.3*shade);
    glazing = pane*frame*(reflected + lamp * (attic ? 0. : lit)*shadeLight*transmission);
    vec3 sash = period < .28 ? wood : vec3(.62,.59,.53);
    if (roller) sash = vec3(.82,.81,.77);
    if (finish == ${finishStyle.DarkFrame}.) sash = vec3(.070,.073,.068);
    if (finish == ${finishStyle.BrownFrame}.) sash = vec3(.22,.096,.052);
    // Inside edge of a deep reveal: the head shades the upper pane and the
    // centre stile casts a slim offset shadow across the glass.
    vec2 jamb = size-abs(inset);
    float sillShade = 1.-smoothstep(.029,.17,jamb.y);
    float vertical = 1.-smoothstep(.025,.105,jamb.x);
    float head = exp(-8.*max(0.,size.y-inset.y-.05));
    glass *= 1.-.36*head-.12*vertical;
    if (!attic && period > .17) glass *= 1.-.3*exp(-28.*abs(inset.x-.048))*fine;
    sash *= 1.-.45*seal-.16*vertical-.17*sillShade;
    wall = mix(wall,mix(sash,glass,pane)*shade,frame);
    if (roller && !attic && (finish == ${finishStyle.Roller}. || row == 0.)) {
      float amount = finish == ${finishStyle.Closed}. ? .98 : finish == ${finishStyle.Partial}. ? .36 : .16+.22*light;
      float drop = inset.y-size.y*(1.-2.*amount);
      float cover = frame*smoothstep(-aa.y,aa.y,drop);
      float slat = .85+.11*(1.-smoothstep(.008,.025,aa.y))*sin(drop*124.);
      wall = mix(wall,vec3(.80,.78,.70)*shade*slat,cover);
      glazing *= 1.-cover;
    }
  }

  float below = -q.y-size.y;
  float drip = exp(-12.*abs(abs(q.x)-size.x-.09+.025*cloud)-2.5*max(0.,below));
  wall *= 1.-.31*damp*drip*smoothstep(.09,.2,below);
  wall *= 1.-.41*boxMask(q+vec2(.04,size.y+.17),vec2(size.x+.18,.06),aa+.037);
  if (!attic && vGrid.z > 0.) return wall;
  return mix(wall,stone*1.72,boxMask(q+vec2(0,size.y+.09),vec2(size.x+.19,.05),aa));
}
`
