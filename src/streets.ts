import { crossesBrook } from './brookAccess.ts'
import { lawnFrame, lawnFinish } from './meadowShader/lawn.ts'
import { dorfplatz } from './meadowShader/dorfplatz.ts'
import { wallContact } from './wallContact.ts'
import { roadSurface } from './sim/roadSurface.ts'
import * as THREE from 'three'
import { verges } from './verges.ts'
import type { World } from './scene.ts'
import { meshHeight, terrainMesh, terrainStride } from './world/terrainMesh.ts'

// Retain the original red noise used by paving and kerbs. Pack two
// seamless height fields and their slopes into GBA so gravel and meadow
// detail share the existing sampler, including its filtered mip levels.
function aggregate() {
  const size = 512, half = size/2
  const pixels = new Uint8Array(size*size*4)
  let seed = 17
  const rand = () => (seed = (Math.imul(seed,1664525)+1013904223) >>> 0) / 4294967296
  for (let i = 0; i < pixels.length; i += 4) pixels[i] = Math.floor(rand()*256)
  const cell = (x: number,z: number) => (z & (half-1))*size + (x & (size-1))
  const relief = new Float32Array(size*half)
  function pack(offset: number) {
    for (let z = 0; z < half; z++) for (let x = 0; x < size; x++) {
      const k = cell(x,z), i = 4*(k+offset)
      pixels[i+1] = Math.round(255*relief[k])
      pixels[i+2] = 128 + Math.round(125*(relief[cell(x-1,z)]-relief[cell(x+1,z)]))
      pixels[i+3] = 128 + Math.round(125*(relief[cell(x,z-1)]-relief[cell(x,z+1)]))
    }
  }
  // Faceted limestone chips, from fines to a few larger pale fragments.
  for (let i = 0; i < 8100; i++) {
    const x = size*rand(), z = half*rand(), a = rand()*Math.PI
    const radius = 1.24 + 4.36*rand()**3, ratio = 1 + .82*rand()
    const c = Math.cos(a)/radius, s = Math.sin(a)/radius, height = .27+.73*rand()
    for (let j = Math.ceil(z-radius); j <= z+radius; j++) {
      for (let k = Math.ceil(x-radius); k <= x+radius; k++) {
        const u = (k-x)*c+(j-z)*s, v = ((j-z)*c-(k-x)*s)*ratio
        const n = cell(k,j)
        const edge = Math.max(Math.abs(u),Math.abs(v),.72*Math.abs(u+v),.68*Math.abs(u-v))
        relief[n] = Math.max(relief[n],height*Math.min(1,2.6*(1-edge)))
      }
    }
  }
  pack(0)
  // Blades fan out around a common root, brighter at the tips.
  relief.fill(.12)
  for (let i = 0; i < 2200; i++) {
    const x = size*rand(), z = half*rand(), angle = rand()*6.28, light = .51+.48*rand()
    for (let j = 0; j < 11; j++) {
      const a = angle + rand()*3.8, length = 4 + 16*rand()
      const dx = Math.cos(a), dz = Math.sin(a)
      for (let t = 0; t < length; t++) {
        const k = cell(Math.floor(x+t*dx),Math.floor(z+t*dz))
        relief[k] = light*(.33+.67*t/length)
      }
    }
  }
  pack(half*size)
  const noise = new THREE.DataTexture(pixels, size, size)
  noise.wrapS = noise.wrapT = THREE.RepeatWrapping
  noise.generateMipmaps = true
  noise.minFilter = THREE.LinearMipmapLinearFilter
  noise.magFilter = THREE.LinearFilter
  noise.needsUpdate = true
  return noise
}

// Paint on the rendered ground itself: no lifted ribbons or terrain poking through on slopes.
export function paintStreets(world: World, material: THREE.MeshStandardMaterial, turf: THREE.Texture, cars: THREE.Vector4[], contactSizes: THREE.Vector4[], terrain: THREE.BufferGeometry) {
  const { cols, rows, x0, z0 } = world.field.info
  const width = cols * 2, height = rows * 2
  // Half-metre grid. Road, dirt and footpath edge distances use 5 cm steps with zero at byte 80.
  const data = new Uint8Array(width * height * 4).fill(255)
  // Keep the walk continuous on through roads even where a long setback
  // separates houses. Service drives use the existing wall-distance apron.
  const frontage = new Uint8Array(width * height * 2)
  function segment(ax: number, az: number, bx: number, bz: number, radius: number, channel: number, insetA = 0, insetB = 0, paved = false) {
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
        const inset = dx * z > dz * x ? insetA + t * (insetB - insetA) : 0
        const d = Math.sqrt((x - t * dx) ** 2 + (z - t * dz) ** 2) - radius + inset
        // Union before shading, so even the gutter follows the outside of intersections.
        const k = (j * width + i) * 4 + channel
        if (paved && d < 3) frontage[k >> 1] = 255
        const encoded = channel === 1 ? d * 16 : 80 + d * 20
        data[k] = Math.min(data[k], Math.max(0, Math.round(encoded)))
      }
    }
  }

  // The assumed 6.5 m width reaches through the front steps. Taper only
  // the house side around the bend, keeping the OSM centreline untouched.
  const insets = new Map<number[], number>()
  for (const { highway, points, width, name } of world.roads) {
    if (name === 'Hauptstraße') {
      for (const point of points) {
        // Widen the existing southern parking apron without moving the OSM
        // centreline. The same taper moves the kerb mesh and the grip mask.
        if (point[0] > -60 && point[0] < -37) {
          const west = THREE.MathUtils.smoothstep(point[0],-60,-54.73)
          const east = 1 - THREE.MathUtils.smoothstep(point[0],-42.20,-37)
          insets.set(point,.75*west*east)
        }
        const r = Math.hypot(point[0] + 15.8, point[2] - 76.2)
        if (r < 10) insets.set(point, 1.65 * (1 - THREE.MathUtils.smoothstep(r, 2, 10)))
      }
    }
    const paved = highway === 'residential' || highway === 'secondary'
    const channel = ['track', 'path'].includes(highway) ? 2 : ['footway', 'steps', 'cycleway'].includes(highway) ? 3 : 0
    for (let i = 1; i < points.length; i++) {
      const [ax, , az] = points[i - 1], [bx, , bz] = points[i]
      segment(ax, az, bx, bz, width / 2, channel, insets.get(points[i - 1]), insets.get(points[i]), paved)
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
  // Project access strips from the base of each broad street-facing wall.
  // Distances are estimates. Stop where another building intervenes or the
  // slope becomes implausible for a driveway. R is the through road mask,
  // G a signed distance with enough margin for clean joints after filtering.
  for (let i = world.roofFloats; i < p.length; i += 9) {
    for (let j = 0; j < 9; j += 3) {
      const a = i + j, b = i + (j + 3) % 9
      const top = i + (j + 6) % 9
      if (Math.abs(p[a + 1] - p[b + 1]) > .05 || p[top + 1] < p[a + 1] + 1.8) continue
      const length = Math.hypot(p[b]-p[a], p[b+2]-p[a+2])
      if (length < 2.8 || length > 18) continue
      const x = (p[a]+p[b])/2, z = (p[a+2]+p[b+2])/2
      if (Math.hypot(x,z) < 70) continue
      const nx = (p[a+2]-p[b+2])/length, nz = (p[b]-p[a])/length
      let reach = 0
      for (let t = .75; t <= 11; t += .5) {
        const col = Math.round((x+t*nx-x0)*2), row = Math.round((z+t*nz-z0)*2)
        if (row < 0 || row >= height || col < 0 || col >= width) break
        const k = 4 * (row * width + col)
        if (data[k+1] < 6) break
        if (data[k] <= 80) { reach = t; break }
      }
      if (reach < 1.75 || Math.abs(world.field.sample(x,z)-world.field.sample(x+nx*reach,z+nz*reach)) > reach*.28) continue
      if (crossesBrook(x,z,x+nx*reach,z+nz*reach)) continue
      const half = Math.min(length*.47, 2.5), radius = Math.ceil(2*(reach+half+1))
      const cx = Math.round((x-x0)*2), cz = Math.round((z-z0)*2)
      for (let row = Math.max(0,cz-radius); row <= Math.min(height-1,cz+radius); row++) {
        for (let col = Math.max(0,cx-radius); col <= Math.min(width-1,cx+radius); col++) {
          const u = col*.5 + x0 - x, v = row*.5 + z0 - z
          const run = u*nx + v*nz
          const inside = Math.min(half-Math.abs(u*nz-v*nx),run+.25,reach+.5-run)
          const k = (row*width+col)*2+1
          frontage[k] = Math.max(frontage[k],Math.min(255,Math.round(128+128*inside)))
        }
      }
    }
  }
  const footways = new THREE.DataTexture(wallContact(world,data,frontage), width, height)
  footways.minFilter = footways.magFilter = THREE.LinearFilter
  footways.needsUpdate = true
  const distances = new THREE.DataTexture(data, width, height)
  distances.minFilter = distances.magFilter = THREE.LinearFilter
  distances.needsUpdate = true

  const noise = aggregate()

  const { asphalt, asphaltNormal, pavers, paversNormal } = world
  asphalt.colorSpace = pavers.colorSpace = THREE.SRGBColorSpace
  for (const map of [asphalt, asphaltNormal, pavers, paversNormal]) {
    map.wrapS = map.wrapT = THREE.RepeatWrapping
    map.anisotropy = 4
  }
  const previous = material.onBeforeCompile
  material.onBeforeCompile = function (shader, renderer) {
    previous.call(this, shader, renderer)
    shader.uniforms.tarMap = { value: asphalt }
    shader.uniforms.tarNormal = { value: asphaltNormal }
    shader.uniforms.settMap = { value: pavers }
    shader.uniforms.settNormal = { value: paversNormal }
    shader.uniforms.turf = { value: turf }
    shader.uniforms.footways = { value: footways }
    shader.uniforms.streetDistances = { value: distances }
    shader.uniforms.aggregate = { value: noise }
    shader.uniforms.carPoses = { value: cars }
    shader.uniforms.contactSizes = { value: contactSizes }
    shader.uniforms.streetGrid = { value: new THREE.Vector4(x0 - 0.25, z0 - 0.25, cols, rows) }
    shader.vertexShader = 'varying vec2 streetXZ;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>', '#include <begin_vertex>\nstreetXZ = position.xz;')
    shader.fragmentShader = `
      varying vec2 streetXZ;
      uniform sampler2D streetDistances, footways;
      uniform sampler2D aggregate, turf;
      uniform sampler2D tarMap, tarNormal, settMap, settNormal;
      uniform vec4 streetGrid, carPoses[${cars.length}], contactSizes[${cars.length}];
    ` + shader.fragmentShader.replace('#include <color_fragment>', `
      #include <color_fragment>
      vec2 gridUV = (streetXZ - streetGrid.xy) / streetGrid.zw;
      vec4 sampleGrid = texture2D(streetDistances, gridUV);
      vec4 front = texture2D(footways, gridUV);
      float pavedStreet = front.r;
      float access = smoothstep(.47,.54,front.g);
      vec4 d = sampleGrid * 12.75 - 4.;
      float wall = sampleGrid.g * 255. / 16.;
      float aa = clamp(.5 * fwidth(d.r), .015, .45);
      float footprint = length(fwidth(streetXZ));
      vec3 ground = diffuseColor.rgb;
      // Replace the photographed crown shadows on the planted church bank.
      vec2 bank = (streetXZ - vec2(15.,-20.)) / vec2(7.6,10.);
      float lawn = 1. - smoothstep(.86,1.15,length(bank));
      vec2 dx = dFdx(streetXZ), dy = dFdy(streetXZ);
      // Tangent of the road boundary in plan, independent of the camera.
      vec2 tangent = dy * dFdx(d.r) - dx * dFdy(d.r);
      vec2 p = streetXZ;
      float pit = min(distance(p,vec2(11.6,-35.1))-.68,distance(p,vec2(-7.7,-26.1))-.46);
      // DOP20 shows a paved apron wrapping three planted islands on the
      // Birkenfelder Straße bus stop side. Preserve the existing tree centres.
      float island = 10.;
      float court = max(max(6.6 + .39*(p.y-36.) - p.x, p.x - 38.),
                        max(33.3 - .16*p.x - p.y, p.y - 51.1 + .18*p.x));
      if (court < .5) {
        float west = length((p - vec2(12.,41.9))*vec2(1.17,.92)) - 2.32;
        float centre = length((p - vec2(18.6,37.))*vec2(1.12,1.)) - 3.24;
        vec2 q = p - vec2(28.4,35.3);
        float east = length(q - vec2(3.,3.8)*clamp(dot(q,vec2(3.,3.8))/23.44,0.,1.)) - 2.84;
        island = min(min(west,centre),east);
        lawn = max(lawn,1.-smoothstep(.0,.32,island));
        float trunks = min(distance(p,vec2(12.6,42.8)),distance(p,vec2(18.6,37.)));
        trunks = min(trunks,min(distance(p,vec2(28.4,35.3)),distance(p,vec2(31.4,39.1))));
        pit = min(pit,trunks-.43);
      }
      float soil = 0., blade = 0., clump = 0.;
      if (lawn > 0. || pit < .1) {
        blade = textureGrad(turf,p/2.7,dx/2.7,dy/2.7).r;
        clump = textureGrad(turf,p.yx/37.,dx.yx/37.,dy.yx/37.).r - .5;
        float dry = textureGrad(turf,p/154.,dx/154.,dy/154.).r - .5;
        float edge = min(p.y + 21.43 + .362*p.x, 26.15 - p.x + .26*p.y);
        float worn = 1. - smoothstep(.0,.32,edge + .2*clump + .08*dry);
        vec3 sod = mix(vec3(.065,.112,.026),vec3(.152,.174,.053),clamp(.42 + 1.7*dry + clump,0.,1.));
        sod *= .32 + 1.55*blade + .55*clump;
        sod = mix(sod,vec3(.098,.067,.034)*(.55+blade),.68*worn);
        ground = mix(ground,sod,lawn);
        soil = 1. - smoothstep(-.04,.025,pit + .07*clump + .045*blade);
      }
      float outskirtsBlend = smoothstep(67.,74.,length(p));
      ground = mix(ground, vec3(.27,.22,.135), (1.-outskirtsBlend)*(1.-smoothstep(-aa,aa,d.b)));
      ground = mix(ground, vec3(.28,.255,.22), 1. - smoothstep(-aa,aa,d.a));

      // Only bridge short gaps between a road edge and a facade. Leave open verges alone.
      float village = 1. - smoothstep(12.,14.,wall);
      float apron = clamp(7.5 - wall * .7, 1.65, 5.);
      float verge = village * (1. - smoothstep(apron-aa,apron+aa,d.r));
      float road = 1. - smoothstep(-aa,aa,d.r);
      // DOP20: the living street west of Birkenfelder is pale stone, not tar.
      mat2 axes = mat2(-.946,.324,.324,.946);
      vec2 plaza = axes * (streetXZ - vec2(22.098,-33.557));
      // Follow the bend from Hauptstraße 6 up to the church junction. The road union
      // still defines both edges, including the service entrance on the south side.
      float centre = min(84.2 + .19*min(p.x+43.,0.), min(84.2-.29*(p.x+37.),62.-.86*p.x));
      float haupt = smoothstep(-88.,-77.,p.x) * (1.-smoothstep(9.,16.,p.x))
                  * (1.-smoothstep(7.,10.,abs(p.y-centre)));
      float along = p.x + .31*max(0.,p.x+21.);
      float outskirts = outskirtsBlend * (1.-haupt);
      float publicWalk = pavedStreet * outskirts;
      verge = max(verge, publicWalk * (1.-smoothstep(1.38-aa,1.38+aa,d.r)));
      // On open frontages the 40 cm aerial image includes house shadows and
      // blurred grass banks. Use its hue to retain the lawn/driveway split,
      // with fresh close-up texture underneath the footway's outer edge.
      vec2 relief = vec2(0.);
      vec2 slopes = vec2(dFdx(d.b),dFdy(d.b));
      // Continue the yard material inside the village. Keep the church
      // terrace, bus stop, planted pits and mapped paths in their own finishes.
      ${lawnFrame}
      float grounds = max(abs(p.x-5.)-26.,abs(p.y)-30.);
      float gardenMask = smoothstep(.02,.48,min(min(d.a,d.b),pit))
                   * smoothstep(.0,1.4,min(grounds,court))
                   * smoothstep(1.38,1.62,d.r) * (1.-lawn);
      float innerYard = (1.-outskirtsBlend) * (1.-haupt) * gardenMask;
      if ((outskirts + innerYard) > 0. && d.r > 0.) {
        float detail = 1.-smoothstep(24.,63.,length(vViewPosition));
        float reach = outskirts * max(detail,1.-smoothstep(5.,8.,d.r));
        // Treat exposed gardens across the street before fading back to
        // aerial colour. Only the original outer reach may trim the verges.
        float gardenReach = innerYard * (1.-smoothstep(42.,78.,length(vViewPosition)));
        float signedEdge = textureGrad(aggregate,p/119.,dx/119.,dy/119.).r - .5;
        float turfSample = textureGrad(turf,p/2.7,dx/2.7,dy/2.7).r;
        float mottling = textureGrad(turf,p.yx/71.,dx.yx/71.,dy.yx/71.).r - .5;
        float grit = textureGrad(aggregate,p/13.,dx/13.,dy/13.).r - .5;
        float greenery = ground.g - ground.r + .004*mottling + .004*grit + .004*signedEdge;
        float grass = smoothstep(.002,.021,greenery);
        grass = max(grass,smoothstep(3.,7.,wall)) * (1.-access);
        grass *= smoothstep(.7,1.1,wall + .36*signedEdge);
        grass *= smoothstep(.0,.12,d.a);
        vec3 yard = textureGrad(settMap,axes*p*.38,axes*dx*.38,axes*dy*.38).rgb;
        yard *= vec3(1.02,1.3,1.54) * (.88 + .72*grit + .3*mottling + .24*signedEdge);
        yard = mix(yard,vec3(.18,.16,.13),.18);
        vec3 turfColour = mix(vec3(.061,.098,.026),vec3(.146,.159,.05),clamp(.48+1.6*mottling,0.,1.));
        turfColour *= .17 + 1.32*turfSample + .4*grit + .27*signedEdge;
        // A thin line of bare earth at the transition keeps the planting
        // separate from the concrete and suppresses pale bilinear fringes.
        turfColour *= .74 + .26*smoothstep(.011,.026,greenery);
        // Beyond garden entrances, let the photograph set the balance of
        // cured and fresh grass. Retain the large-scale colour of the field
        // right up to the final surveyed row, where the backdrop takes over.
        vec2 rim = min(gridUV,1.-gridUV)*streetGrid.zw;
        float margin = min(rim.x,rim.y);
        float inland = smoothstep(.5,19.,margin);
        float meadow = smoothstep(3.,7.,d.r) * (1.-access);
        float dry = 1.-smoothstep(.002,.047,diffuseColor.g - diffuseColor.r);
        // Wrap each half separately. Derivatives come from unwrapped
        // world space, avoiding false low-resolution seams at tile edges.
        vec2 roughUV = vec2(p.x/4.2,.5*fract(p.y/2.1));
        vec4 blades = textureGrad(aggregate,roughUV+vec2(.0,.5),dx/4.2,dy/4.2);
        // Keep the millimetre-scale texture close to the car. Exchange
        // the axes of the two layers to avoid obvious repeated tufts.
        float fine = 1.-smoothstep(.006,.036,footprint);
        vec2 fineUV = vec2(p.y/1.36,.5*fract(p.x/.68));
        vec4 shoots = vec4(.5,.36,.5,.5);
        if (fine > 0.) shoots = textureGrad(aggregate,fineUV+vec2(0.,.5),dx.yx/1.36,dy.yx/1.36);
        float strand = blades.g-.34;
        float clods = textureGrad(aggregate,p/1610.,dx/1610.,dy/1610.).r - .5;
        vec3 sward = mix(vec3(.058,.103,.034),vec3(.218,.192,.076),clamp(.17+.47*dry+.65*clods+.48*mottling,0.,1.));
        sward *= max(.19,1.+1.31*strand+.92*(turfSample-.5)+.52*grit+.27*signedEdge);
        sward = mix(sward,diffuseColor.rgb*(1.+.8*strand+.5*grit),.91*(1.-inland));
        // Preserve the photographed hue of the most obvious crop changes.
        sward *= mix(vec3(1.),clamp(diffuseColor.rgb/.16,.52,1.58),.19*inland);
        sward *= 1. + fine*(.87*(shoots.g-.36)+.18*(shoots.r-.5));
        turfColour = mix(turfColour,sward,meadow);
        vec3 transition = mix(vec3(.107,.075,.039),turfColour,smoothstep(.35,.8,grass));
        ground = mix(ground,mix(yard,transition,smoothstep(.33,.51,grass)),reach + gardenReach);
        float openGrass = detail * meadow * grass * (outskirts + innerYard);
        relief = openGrass * (1.22*(blades.ba-.5)+.87*fine*(shoots.ab-.5));
        ${lawnFinish}
        // A 3 m farm track has two tyre runs. Measured from the nearest
        // edge, the same offset puts a single tread on a narrow 1.5 m path.
        if (d.b < .56) {
          vec4 gritMap = textureGrad(aggregate,roughUV,dx/5.4,dy/5.4);
          vec4 grains = vec4(.5,.15,.5,.5);
          if (fine > 0.) grains = textureGrad(aggregate,fineUV,dx.yx/1.5,dy.yx/1.5);
          float dust = gritMap.r-.5;
          float gravel = gritMap.g-.146;
          float shift = .105*signedEdge + .055*grit + .15*mottling + .05*clods;
          float crossTrack = d.b+.75+shift;
          float rut = 1.-smoothstep(.092,.319,abs(crossTrack)+.061*clods);
          float seam = abs(crossTrack+.016*dust);
          float ridges = smoothstep(.058,.094,seam)*(1.-smoothstep(.108,.151,seam));
          float edge = d.b + .35*signedEdge + .15*grit + .12*gravel;
          float shoulder = smoothstep(-.56,-.075,edge);
          float median = 1.-smoothstep(-1.36,-.96,d.b + .20*signedEdge);
          float weeds = clamp(.98*shoulder + median*(.80+.67*clods) + .63*strand+.56*grit,0.,1.);
          vec3 dirt = mix(vec3(.135,.082,.047),vec3(.308,.235,.141),clamp(.53+.7*clods+.55*mottling,0.,1.));
          dirt *= max(.21,1.+.43*dust+.48*grit+.37*signedEdge+.87*gravel);
          dirt *= .84+.22*rut-.15*shoulder-.071*ridges;
          dirt *= 1.+fine*(.63*(grains.g-.15)+.43*(grains.r-.5));
          vec3 lane = mix(dirt,sward,weeds*(1.-rut));
          // Let clipped track ends fade into their photographed trace.
          float cover = (1.-smoothstep(-.24,.15,edge))*outskirts*smoothstep(7.,24.,margin);
          ground = mix(ground,lane,cover);
          vec2 axis = dx*slopes.y - dy*slopes.x;
          vec2 trackNormal = vec2(-axis.y,axis.x)*sign(dx.x*dy.y-dx.y*dy.x)/max(.000001,length(axis));
          float lip = crossTrack*(1.-smoothstep(.12,.33,abs(crossTrack)));
          vec2 chipSlope = (gritMap.ba-.5)*(1.49-.48*rut);
          chipSlope += fine*.86*(grains.ab-.5);
          relief = mix(relief,chipSlope - 1.04*lip*trackNormal,cover*detail);
        }
        // Let grass encroach on the paving beyond the public footway.
        float edgeNoise = .24*mottling + .10*grit;
        verge *= 1. - reach * grass * smoothstep(1.38,1.5,d.r + .28*edgeNoise);
        verge *= mix(1.,1.-smoothstep(apron-.43,apron+.15,d.r+edgeNoise),reach);
        verge = max(verge,access*outskirts);
      }
      // Two bus shelters on the OSM platforms. Extend the existing sett paving
      // beneath each shelter and out to the road edge, around the tree pit.
      vec2 bus = mat2(.914,.407,-.407,.914) * (p - vec2(17.12,43.76));
      vec2 dorf = mat2(.966,.259,-.259,.966) * (p - vec2(-22.98,-113.45));
      float bay = max(max(abs(dorf.x + .25) - 2.66, abs(dorf.y - 1.31) - 2.35),
                      -.9 - dorf.y - min(0., dorf.x + 1.68));
      float platform = min(max(court, -island), bay);
      verge = max(verge, 1.-smoothstep(-aa,aa,platform));
      if (court < .5) verge *= smoothstep(-aa,aa,island);
      // Aerial detail between DEBY_LOD2_433974 and 433975. The rose
      // paved court ends on the diagonal at the small garden. Across
      // the road the shaded setback joins the side street at 433965.
      vec2 parcel = vec2(p.x-.31*(p.y+68.),p.y+.31*p.x);
      float rose = max(abs(parcel.x+3.1)-10.5,abs(parcel.y+73.2)-4.3);
      float corner = max(abs(p.x-15.)-8.,abs(parcel.y+74.1)-5.9);
      float setback = min(rose,corner);
      float joinWidth = clamp(.24*footprint,.018,.23);
      float hardscape = 1.-smoothstep(-joinWidth,joinWidth,setback);
      verge = max(verge,hardscape);
      ${dorfplatz}
      float polish = 0.;
      if (road + verge > 0.) {
        float chip = textureGrad(aggregate,p/5.1,dx/5.1,dy/5.1).r - .5;
        float sand = textureGrad(aggregate,p/18.,dx/18.,dy/18.).r - .5;
        float stain = textureGrad(aggregate,p/210.,dx/210.,dy/210.).r - .5;
        float repair = textureGrad(aggregate,p/1240.,dx/1240.,dy/1240.).r - .5;
        float fleck = textureGrad(aggregate,p/62.,dx/62.,dy/62.).r - .5;
        float wear = .76*chip + .35*sand + .24*fleck + .29*stain + .22*repair;
        float edge = d.r + .055*stain + .024*sand;
        float track = smoothstep(.12,.48,abs(edge + 1.42));
        vec2 tarUV = p/4.04 + vec2(repair,stain)*.11;
        vec3 tar = textureGrad(tarMap,tarUV,dx/4.04,dy/4.04).rgb;
        tar *= vec3(.38,.42,.46) * (.89 + wear*.52 + .11*track);
        float silt = (1. - smoothstep(.12,.78,abs(edge+.09) + .21*fleck))
                   * smoothstep(-.31,.32,stain + repair + .36*sand);
        tar *= 1. - .13 * smoothstep(.12,.24,repair + .15*stain + .06*sand);
        tar = mix(tar, vec3(.074,.061,.044), .53*silt);

        float square = smoothstep(2.55,2.68,plaza.x) * (1. - smoothstep(54.,54.2,plaza.x))
                     * (1. - smoothstep(5.,7.,abs(plaza.y)));
        // Neutralise the brown scan to match the pale local stone. Keep its joint relief.
        // Lay the roadway across the direction of travel, separately from the pavement.
        mat2 courses = d.r < 0. ? mat2(axes[0].yx,axes[1].yx) : axes;
        vec2 uv = courses*p/2. + .012*vec2(stain,repair);
        vec2 sx = courses*dx/2., sy = courses*dy/2.;
        // Lay the blocks in straight runs. Using distance to the kerb for UVs
        // would stretch the courses where the service entrance meets the bend.
        if (haupt > 0.) {
          courses = p.x < -38.6 ? mat2(.99,-.14,.14,.99) :
                    p.x < -17.6 ? mat2(.956,.293,-.293,.956) : mat2(.756,.655,-.655,.756);
          vec2 scale = vec2(.52,.84);
          uv = (courses*p)*scale + .007*vec2(stain,fleck);
          uv.x += .05*mod(floor(uv.y*10.),2.);
          sx = (courses*dx)*scale;
          sy = (courses*dy)*scale;
        } else if (outskirts > .5 && d.r > 0.) {
          // Lay staggered narrow blocks on the public walk. Private paving
          // behind its border keeps the larger, square module.
          if (d.r < 1.29) {
            courses = abs(tangent.x) > abs(tangent.y) ? mat2(.97,.243,-.243,.97) : mat2(.31,-.95,.95,.31);
            vec2 scale = vec2(.5,.8);
            uv = (courses*p)*scale + .012*vec2(stain,fleck);
            uv.x += .05*mod(floor(uv.y*10.),2.);
            sx = (courses*dx)*scale;
            sy = (courses*dy)*scale;
          }
        }
        vec3 scan = textureGrad(settMap,uv,sx,sy).rgb;
        vec3 cobble = scan * vec3(1.43,1.91,2.48);
        cobble *= 1. + wear*.79;
        cobble *= .66 + .34*smoothstep(.0,.7,wall);
        cobble *= 1. - .31*silt - .07*smoothstep(.55,1.2,-edge)*track;
        float sidewalk = smoothstep(.25-aa,.25+aa,d.r);
        vec3 stone = mix(vec3(.34,.32,.29),cobble,sidewalk);
        stone = mix(vec3(.095,.09,.085),stone,smoothstep(.095-aa,.095+aa,d.r));
        vec3 asphalt = mix(tar, cobble * .89, square);
        vec2 tarSlope = textureGrad(tarNormal,tarUV,dx/4.04,dy/4.04).rg * 2. - 1.;
        vec2 settSlope = transpose(courses) * (textureGrad(settNormal,uv,sx,sy).rg * 2. - 1.);
        relief = mix(settSlope*sidewalk*verge, mix(tarSlope,settSlope,square), road);
        if (haupt > 0.) {
          // Small reddish blocks along the kerb give way to paler private driveways.
          float brick = (1.-smoothstep(1.42-aa,1.42+aa,d.r)) * (1.-smoothstep(-8.,5.,p.x));
          vec3 block = scan * mix(vec3(1.08,1.33,1.66),vec3(.91,.81,.79),brick);
          block *= (.91 + .53*wear - .25*silt) * (.72 + .28*smoothstep(0.,.6,wall));
          stone = mix(stone,block,haupt);

          // Three grey granite courses set against the brick walk. Filter
          // joints in metres so the long seams survive a low viewing angle.
          float join = d.r + .008*fleck + .004*sand;
          float row = (join+.36)/.12;
          vec2 course = vec2(along*5.4 + .5*floor(row),row);
          vec2 gap = (.5-abs(fract(course)-.5))*vec2(.185,.12);
          vec2 pixel = max(vec2(.002),vec2(.5*(abs(dx.x)+abs(dy.x)),aa*.6));
          vec2 mortar = 1.-smoothstep(.005-pixel,.005+pixel,gap);
          mortar *= min(vec2(1.),.018/pixel);
          float joint = max(mortar.x,mortar.y);
          float hue = fract(dot(floor(course),vec2(.3847,.7631)))-.5;
          float clear = 1.-smoothstep(.035,.18,footprint);
          vec3 granite = vec3(.188,.182,.163)*(.99+.56*wear-.22*silt+.32*hue*clear);
          granite *= (1.-.67*joint)*(.54+.46*smoothstep(.0,.11,-join));
          float gutter = smoothstep(-.36-aa,-.36+aa,join);
          // Fine crushed stone in dark bitumen. Sample the filtered chips
          // at five millimetres per texel and keep the original scanned grain.
          vec2 gritUV = vec2(p.x/2.56,.5*fract(p.y/1.28));
          vec4 grit = textureGrad(aggregate,gritUV,dx/2.56,dy/2.56);
          float gritLight = (grit.g-.146)*.36 + (grit.r-.5)*.24;
          vec3 binder = mix(tar*.59,vec3(.041,.044,.047),.59);
          binder *= 1.+gritLight+.30*chip+.075*sand+.06*stain;
          binder *= 1.-.37*(1.-smoothstep(.006,.026+aa,abs(join+.36)))*min(1.,.017/aa);
          relief += (grit.ba-.5)*(.35*haupt*road*(1.-gutter));
          // A saw-cut trench follows the straight run west of the service entrance.
          vec2 cut = mat2(.964,.265,-.265,.964)*(p-vec2(-29.7,83.35));
          float ragged = .055*fleck + .024*sand + .038*stain;
          float trench = max(abs(cut.x+1.)-3.5,abs(cut.y+2.09)-.36) + ragged;
          // The older lateral ends at a small valve in a weathered surround.
          float spur = max(abs(cut.x)-.25,abs(cut.y+1.06)-.67) + ragged;
          float box = max(abs(cut.x)-.49,abs(cut.y)-.39) + .65*ragged;
          float blur = clamp(.36*footprint,.006,.18);
          binder *= 1. + (.069+.10*stain)*(1.-smoothstep(-blur,blur,spur));
          binder *= 1. - (.13+.085*repair)*(1.-smoothstep(-blur,blur,trench));
          float cap = smoothstep(.075-blur,.075+blur,length(cut));
          binder = mix(vec3(.097,.095,.089)*(.9+wear)*(.3+.7*cap),binder,smoothstep(-blur,blur,box));
          // Broken bitumen seal, fading once the joint falls below a pixel.
          float jointDist = min(abs(trench),min(abs(box),abs(spur)));
          float seal = 1.-smoothstep(.008,.032+blur,jointDist);
          binder *= 1. - seal*(.27+.34*fleck+.24*stain)*(.026/(.026+blur));
          asphalt = mix(asphalt,mix(binder,granite,gutter),haupt);
          relief *= 1. - haupt*(.4 + .38*gutter);
        }
        // Tyres polish a pair of diffuse paths roughly 1.5 m apart. Measure
        // from the road union so the bands bend with the street, then break
        // them up as cars wander across the lane and turn at junctions.
        float offset = edge + .14*repair + .06*stain;
        float wheel = min(abs(offset+.79),abs(offset+2.29));
        float swept = (1.-smoothstep(.05,.42,wheel)) * (.67+.5*repair+.21*stain);
        float binderMask = (1.-square) * (1.-haupt);
        asphalt *= 1. - .18*swept + .13*repair + .62*haupt*(.18*swept-.13*repair);
        polish = road * swept * (1.-.52*haupt);

        // Intermittent shoulder resurfacing with tar along the saw cut.
        // Fine aggregate chips the boundary. Fade narrow seams at a distance.
        float section = textureGrad(aggregate,p/3120.,dx/3120.,dy/3120.).r - .5;
        float boundary = max(abs(edge+.94+.1*section)-.5, (.18-section)*6.);
        boundary += .04*stain + .021*fleck + .014*sand;
        float blur = clamp(.4*footprint,.006,.22);
        float fill = 1.-smoothstep(-blur,blur,boundary);
        float seal = (1.-smoothstep(.007,.013+blur,abs(boundary))) * min(1.,.017/blur);
        // Sparse frost fractures follow larger fluctuations in the substrate.
        float fault = abs(repair+.14*stain+.044*fleck+.02*sand);
        float fissure = (1.-smoothstep(.001,.006+.35*blur,fault))
                      * smoothstep(.01,.27,-section+.19*stain) * min(1.,.009/blur);
        asphalt *= 1. - binderMask * (.24*fill + max(.46*seal,.56*fissure));
        polish += road * binderMask * (.36*fill + seal);

        // Warm grit and leaf litter collect outside the swept tyre paths.
        float debris = smoothstep(-.44,-.06,edge+.22*fleck+.15*sand)
                     * smoothstep(.02,.4,stain+.55*repair+chip);
        asphalt = mix(asphalt,vec3(.104,.069,.032)*max(.12,.77+wear),.66*debris*(1.-.59*haupt));
        // Outside the detailed centre, replace the flat pale edge with a
        // weathered concrete kerb, two staggered granite courses and a tar seal.
        // The channel is painted on the same triangles as the road so it
        // stays flush on steep, uneven grades and continues round side turns.
        float approach = outskirts * max(pavedStreet, village) * (1.-square);
        if (approach > 0.) {
          float station = abs(tangent.x) > abs(tangent.y) ? p.x : p.y;
          float join = d.r + .012*fleck + .009*sand;
          float across = (join + .32) / .16;
          vec2 cell = vec2(station*4.4 + .5*floor(across),across);
          vec2 toJoint = abs(fract(cell)-.5);
          float seam = smoothstep(.405,.495,max(toJoint.x,toJoint.y)) * (1.-smoothstep(.025,.16,footprint));
          float tint = fract(dot(floor(cell),vec2(.618,.317))) - .5;
          float dirty = clamp(silt+.46*debris,0.,1.);
          vec3 channel = vec3(.145,.141,.129) * (.93 + .65*wear + .25*tint - .32*dirty);
          channel *= (1.-.52*seam) * (.49+.51*smoothstep(.0,.13,-join));
          float lip = smoothstep(-.32-aa,-.32+aa,join);
          float caulk = (1.-smoothstep(.005,.027+aa,abs(join+.32))) * min(1.,.026/aa);
          vec3 binder = mix(asphalt,vec3(.062,.066,.071),.21) * (.88 + .13*section + .11*stain + .13*fleck);
          // Frost opens seams where utilities have disturbed the road bed.
          // Vary the extents within each parcel, keeping the saw cuts straight
          // except for broken aggregate and a darker rim of brushed-on tar.
          vec2 lot = mat2(.969,.247,-.247,.969) * p / vec2(11.,8.);
          vec2 seed = fract(mat2(.774,.521,.428,.713) * floor(lot) + vec2(.413,.021));
          vec2 site = (fract(lot)-.5) * vec2(11.,8.) - (seed-.5)*vec2(3.2,3.8);
          float turn = .41*(seed.y-.5);
          site = mat2(1.,turn,-turn,1.)*site;
          vec2 trench = abs(site) - vec2(.78+2.15*seed.x,.29+.57*seed.y);
          float cut = max(trench.x,trench.y) + .079*fleck + .036*sand + .043*stain;
          if (abs(seed.x-seed.y) > .54) cut = 2.;
          float borderTar = (1.-smoothstep(.007,.026+blur,abs(cut))) * min(1.,.026/blur);
          float resurfaced = 1.-smoothstep(-blur,blur,cut);
          float newTar = (.14+.33*seed.y)*resurfaced;
          binder *= 1. - newTar - borderTar*(.38+.35*fleck);
          polish += road * approach * (.33*resurfaced + .6*borderTar);
          // A narrow repair appears in some wheel tracks. Its two sides
          // follow the street and taper away unevenly at the ends.
          float breakUp = .14*stain + .05*fleck + .03*sand;
          float snake = join + 1.62 + .61*section + .31*repair + breakUp;
          float hairline = 1.-smoothstep(.006,.021+blur,abs(snake));
          float fissures = hairline * smoothstep(.10,.39,section+repair*.68) * min(1.,.024/blur);
          binder *= 1. - .64*fissures*(1.-resurfaced);
          // A fan of worn stones at driveway crossings reaches into the gutter.
          float fan = smoothstep(-.94,-.34,join+.23*fleck+.32*repair) * access;
          binder *= 1. + fan * (.13+.43*sand);
          channel *= 1. - .25*fan;
          // Grit and bits of dry plant matter lodge at the base of kerbs.
          float trapped = smoothstep(-.26,-.04,join + .05*sand) * smoothstep(.19,.42,chip + .5*stain + .5*fleck);
          channel = mix(channel,vec3(.132,.093,.041)*(.71+sand+repair),.79*trapped);
          binder *= .9 + .17*smoothstep(.13,.74,wheel) + .29*chip + .18*sand;
          binder *= 1. + .26*smoothstep(.21,.41,chip+.17*fleck);
          binder = mix(binder,vec3(.17,.145,.108)*(.85+.5*wear),smoothstep(-.75,-.3,join)*.19*(1.+stain));
          asphalt = mix(asphalt,mix(binder,channel,lip) * (1.-.56*caulk),approach);
          relief *= 1. - .67*approach*lip;

          // Narrow paved footway, with an older border course and a darker
          // line of dirt where the stones meet the raised lip. Leave the
          // original scan visible on private aprons beyond the footway.
          float path = 1.-smoothstep(1.37-aa,1.37+aa,join);
          float border = 1.-smoothstep(.08-aa,.08+aa,abs(join-1.29));
          float bond = abs(fract(station + .017*sand) - .5);
          float joint = smoothstep(.474,.5,bond) * (1.-smoothstep(.02,.13,footprint));
          vec3 curb = vec3(.194,.183,.165)*(.91+.71*wear-.28*dirty-.46*joint);
          curb *= .43+.57*smoothstep(.0,.075,join);
          // Kerb grit collects in the joints of the first paving courses.
          float patina = smoothstep(-.14,.28,section + .18*repair + .12*stain);
          vec3 mixStone = mix(vec3(.79,.76,.72),vec3(.84,.62,.52),patina);
          vec3 walk = cobble * mix(vec3(.9,.85,.77),mixStone,path);
          float dirtyJoint = 1.-smoothstep(.06,.17,scan.r+.019*chip);
          walk *= 1. - dirtyJoint*.38 - .19*stain - .14*fleck;
          float weeds = smoothstep(.02,.29,stain+.76*fleck+.37*chip);
          float grassSeam = 1.-smoothstep(.00,.09,abs(join-1.39+.055*fleck+.03*sand));
          walk = mix(walk,vec3(.055,.078,.018)*(.74+wear),.85*grassSeam*weeds);
          float driveway = access*smoothstep(1.18,1.38,join);
          float runoff = smoothstep(.9,1.31,join + .38*stain) * weeds;
          walk *= 1. - .27*runoff*(1.-access)*dirtyJoint;
          walk *= 1. - .16*access*smoothstep(.29,.72,front.g)*(1.-smoothstep(.8,1.,front.g));
          float seamLine = (1.-smoothstep(.01,.038+.24*aa,abs(front.g-.5))) * smoothstep(1.28,1.38,join);
          walk *= mix(vec3(1.),vec3(.78,.74,.72),driveway) * (1.-.52*seamLine);
          walk *= 1. + .17*section - .26*border - .46*(1.-smoothstep(.0,.095,abs(join-.19)));
          float moss = (1.-smoothstep(.05,.46,wall+.33*fleck+.16*sand))
                     * smoothstep(-.26,.32,stain + repair + .86*chip);
          walk = mix(walk,vec3(.054,.061,.018)*(.74+wear),.85*moss);
          stone = mix(stone,mix(curb,walk,smoothstep(.19-aa,.19+aa,join)),approach);
        }
        if (platform < .35) {
          vec2 boundary = min(abs(bus), abs(dorf)) - vec2(1.59,.77);
          float base = length(max(boundary,vec2(0.)));
          float fitting = min(distance(p,vec2(14.74,44.81)), distance(p,vec2(12.75,45.10)));
          stone *= .55 + .45*smoothstep(0.,.36,min(base, fitting));
          stone *= .74 + .26*smoothstep(.02,.14,abs(platform));
          stone *= .68 + .32*smoothstep(.0,.035+aa,abs(island-.135));
        }
        // Flush iron cover with a stone collar, recessed rings and a diamond tread.
        vec2 lid = plaza - vec2(4.85,-.54);
        float r = length(lid);
        float filterWidth = clamp(footprint*.35,.003,.05);
        float rimGap = smoothstep(.008,.022,abs(r-.302));
        vec2 tread = fract(vec2(lid.x+lid.y,lid.x-lid.y)*16.) - .5;
        float stud = smoothstep(.22,.4,max(abs(tread.x),abs(tread.y)));
        float visible = 1. - smoothstep(.015,.06,footprint);
        vec3 iron = vec3(.078,.068,.058) * (.64 + .38*stud*visible + wear + .22*rimGap);
        iron *= .45 + .55*smoothstep(.002,.012,abs(r-.254));
        vec3 cover = mix(iron, vec3(.195,.182,.156)*(.9+wear), smoothstep(.32,.335,r));
        float outside = smoothstep(.37-filterWidth,.37+filterWidth,r);
        relief *= outside;
        if (hardscape > 0.) {
          vec3 tone = rose < corner ? vec3(1.11,.81,.74) : vec3(.79,.85,.87);
          stone *= mix(vec3(1.),tone,hardscape*smoothstep(1.38,1.52,d.r));
          stone *= 1.-.4*hardscape*smoothstep(1.38,1.52,d.r)*(1.-smoothstep(.04,.11+joinWidth,abs(setback)));
        }
        ground = mix(ground, stone, verge);
        ground = mix(ground, mix(cover, asphalt, outside), road);
      }
      diffuseColor.rgb = mix(ground,vec3(.105,.068,.037)*(.19+1.4*blade+.45*clump),soil);
      relief *= 1. - soil;
    `).replace('#include <roughnessmap_fragment>', `
      #include <roughnessmap_fragment>
      roughnessFactor -= .23 * polish;
    `).replace('#include <normal_fragment_maps>', `
      #include <normal_fragment_maps>
      normal = normalize(normal + mat3(viewMatrix) * vec3(relief.x,0.,relief.y) * .78);
    `).replace('#include <aomap_fragment>', `
      #include <aomap_fragment>
      // Walls screen the diffuse sky. Keep direct sun separate so lit paving stays bright.
      reflectedLight.indirectDiffuse *= .42 + .58 * smoothstep(0., 4.5, wall);
      ${wallShade}
      // Project ambient shade onto the actual paving, including its crossfall.
      for (int i = 0; i < ${cars.length}; i++) {
        vec4 carPose = carPoses[i];
        vec2 delta = streetXZ - carPose.xy;
        if (dot(carPose.zw,carPose.zw) > .5 && dot(delta,delta) < 9.) {
          vec2 local = mat2(carPose.z,-carPose.w,carPose.w,carPose.z) * delta;
          vec2 q = abs(local - vec2(0.,i == 0 ? .1 : 0.));
          float chassis = length(max(q - contactSizes[i].zw,0.));
          float tyre = length((q - contactSizes[i].xy)*vec2(1.25,1.));
          reflectedLight.indirectDiffuse *= (.22 + .78*smoothstep(.0,.67,chassis)) * (.08 + .92*smoothstep(.09,.38,tyre));
        }
      }
    `)
  }
  return { kerbs: streetEdges(world, data, noise, insets, frontage, footways, terrain),
    surface: roadSurface(world.field.info, data, frontage) }
}

// The church grounds refine some 2 m terrain cells into 25 cm triangles.
// Index the final surface by parent cell and clip the two granite courses
// against the faces they actually sit on, preserving their metre UVs.
type StripPoint = [x: number, z: number, u: number, v: number]
function channelSurface(geometry: THREE.BufferGeometry, field: World['field']) {
  const pos = geometry.getAttribute('position'), ix = geometry.index!
  const { x0, z0, cols, rows } = field.info
  const nc = Math.ceil(cols/terrainStride)
  const first = new Int32Array(nc*Math.ceil(rows/terrainStride)).fill(-1)
  const next = new Int32Array(ix.count/3)
  const col = (x: number) => Math.floor((x-x0)/terrainStride)
  const row = (z: number) => Math.floor((z-z0)/terrainStride)
  const xyz = pos.array, indices = ix.array
  for (let i=0; i<indices.length; i+=3) {
    const a=indices[i]*3, b=indices[i+1]*3, c=indices[i+2]*3
    const x=(xyz[a]+xyz[b]+xyz[c])/3
    const z=(xyz[a+2]+xyz[b+2]+xyz[c+2])/3
    const cell = row(z)*nc+col(x)
    next[i/3] = first[cell]
    first[cell] = i
  }
  function clip(panel: StripPoint[], a: number, b: number) {
    const x=pos.getX(a), z=pos.getZ(a), dx=pos.getX(b)-x, dz=pos.getZ(b)-z
    const side = ([u,v]: StripPoint) => (u-x)*dz-(v-z)*dx
    const kept: StripPoint[] = []
    let p=panel[panel.length-1], d=side(p)
    for (const q of panel) {
      const e=side(q)
      if (d*e<0) {
        const t=d/(d-e)
        kept.push(p.map((v,i)=>v+t*(q[i]-v)) as StripPoint)
      }
      if (e>=0) kept.push(q)
      p=q
      d=e
    }
    return kept
  }
  return (corners: StripPoint[], emit: (panel: StripPoint[], height: (x: number,z: number)=>number)=>void) => {
    const xs=corners.map(v=>v[0]), zs=corners.map(v=>v[1])
    const right=col(Math.max(...xs)), bottom=row(Math.max(...zs))
    for (let r=row(Math.min(...zs));r<=bottom;r++) for (let c=col(Math.min(...xs));c<=right;c++) {
      for (let i=first[r*nc+c];i>=0;i=next[i/3]) {
        const a=ix.getX(i), b=ix.getX(i+1), d=ix.getX(i+2)
        let panel=clip(corners,a,b)
        if (panel.length<3) continue
        panel=clip(panel,b,d)
        if (panel.length<3) continue
        panel=clip(panel,d,a)
        if (panel.length<3) continue
        const base = new THREE.Vector3().fromBufferAttribute(pos,a)
        const ab = new THREE.Vector3().fromBufferAttribute(pos,b).sub(base)
        const ad = new THREE.Vector3().fromBufferAttribute(pos,d).sub(base)
        const n = ab.cross(ad)
        emit(panel,(x,z) => base.y - ((x-base.x)*n.x+(z-base.z)*n.z)/n.y)
      }
    }
  }
}

function streetEdges(world: World, data: Uint8Array, noise: THREE.DataTexture, insets: Map<number[], number>, frontage: Uint8Array, footways: THREE.DataTexture, terrain: THREE.BufferGeometry) {
  const drape = channelSurface(terrain, world.field)
  const { roads, field } = world
  const ground = terrainMesh(field)
  const { x0, z0, cols, rows } = field.info
  const positions: number[] = [], colors: number[] = [], indices: number[] = [], uv: number[] = []
  const color = new THREE.Color(), iron = 0x64594e
  // Independently offsetting successive OSM ways opens a wedge on the
  // outside of a bend and overlaps the two stones on the inside. Intersect
  // the parallel kerb lines only across gentle continuations.
  // For a small width change on an otherwise straight road, keep
  // the shared kerb on the wider end cap and taper over one segment.
  const joins = new Map<number[], { normal: THREE.Vector2, radius: number, low: boolean }>()
  const ends = new Map<string, { point: number[], normal: THREE.Vector2, sign: number, width: number, highway: string }[]>()
  for (const { points, width, highway } of roads) {
    if (!['residential','living_street','secondary'].includes(highway)) continue
    for (const sign of [1,-1]) {
      const point = sign > 0 ? points[0] : points[points.length-1]
      const next = sign > 0 ? points[1] : points[points.length-2]
      if (insets.get(point)) continue
      const key = [point[0],point[2]].join(',')
      const group = ends.get(key) ?? []
      const normal = new THREE.Vector2(point[2]-next[2],next[0]-point[0])
      // Limit setback to half a segment at the maximum join angle.
      if (normal.length() < (width + .5)*.23) continue
      normal.normalize()
      for (const other of group) {
        const dot = normal.dot(other.normal)
        if (dot > -.9 || joins.has(other.point)) continue
        if (width !== other.width && (dot > -.99 || Math.abs(width-other.width) > .5)) continue
        const radius = Math.max(width,other.width)/2
        const low = width !== other.width && (highway === 'living_street' || other.highway === 'living_street')
        const miter = normal.clone().sub(other.normal).multiplyScalar(1/(1-dot))
        joins.set(point,{ normal: miter.clone().multiplyScalar(sign), radius, low })
        joins.set(other.point,{ normal: miter.multiplyScalar(-other.sign), radius, low })
        break
      }
      group.push({point,normal,sign,width,highway})
      ends.set(key,group)
    }
  }
  // Keep the ironwork and its rim clear of joining carriageways. Test
  // the other way itself, since the union texture loses road identity.
  const drives = roads.filter(r => ['residential','secondary','living_street','service','unclassified'].includes(r.highway))
    .map(({ id, width, points }) => {
      const xs = points.map(p => p[0]), zs = points.map(p => p[2])
      const clearance = width / 2 + .44
      return { id, points, clearance, left: Math.min(...xs)-clearance, right: Math.max(...xs)+clearance,
        top: Math.min(...zs)-clearance, bottom: Math.max(...zs)+clearance }
    })
  function junction(id: number, x: number, z: number) {
    for (const road of drives) {
      if (road.id === id || x < road.left || x > road.right || z < road.top || z > road.bottom) continue
      const { clearance, points } = road
      for (let k = 1; k < points.length; k++) {
        const [ax,,az] = points[k - 1], [bx,,bz] = points[k]
        const dx = bx-ax, dz = bz-az
        const t = THREE.MathUtils.clamp(((x-ax)*dx+(z-az)*dz)/(dx*dx+dz*dz || 1),0,1)
        if ((x-ax-dx*t)**2 + (z-az-dz*t)**2 < clearance**2) return true
      }
    }
    return false
  }
  for (const road of roads) {
    if (!['residential', 'living_street', 'secondary'].includes(road.highway)) continue
    const p = road.points
    for (const side of [-1, 1]) {
      let nextDrain = side > 0 ? 6 : 14
      for (let i = 1; i < p.length; i++) {
        const [ax, , az] = p[i - 1], [bx, , bz] = p[i]
        const haupt = road.name === 'Hauptstraße' && ax >= -82 && ax < 10
        const outer = !haupt && Math.hypot(ax, az) > 70
        const simple = outer && road.name !== 'Birkenfelder Straße' && road.name !== 'Würzburger Straße'
        const length = Math.hypot(bx - ax, bz - az)
        // On the approaches use a simpler kerb profile and paint the gutter
        // directly on the terrain. Combine stones in pairs beyond the village core.
        const n = simple || (outer && Math.hypot(ax, az) > 150) ? 1 : Math.ceil(length)
        const a = p[Math.max(0, i - 2)], b = p[Math.min(p.length - 1, i + 1)]
        const na = new THREE.Vector2(a[2] - bz, bx - a[0]).normalize().multiplyScalar(side)
        const nb = new THREE.Vector2(az - b[2], b[0] - ax).normalize().multiplyScalar(side)
        const startJoin = joins.get(p[i-1]), endJoin = joins.get(p[i])
        if (startJoin) na.copy(startJoin.normal).multiplyScalar(side)
        if (endJoin) nb.copy(endJoin.normal).multiplyScalar(side)
        const ra = (startJoin?.radius ?? road.width / 2) - (side > 0 ? insets.get(p[i - 1]) ?? 0 : 0)
        const rb = (endJoin?.radius ?? road.width / 2) - (side > 0 ? insets.get(p[i]) ?? 0 : 0)
        for (let j = 0; j < n; j++) {
          const span = length / n
          nextDrain -= span
          // Test the outer lip against the same union as the shader. Leave side roads open.
          // At a bend, probing a whole segment past the joint can
          // incorrectly drop one end. Test half a stone beyond instead.
          const before = startJoin && j === 0 ? -.5 : -1
          const after = endJoin && j === n-1 ? 1.5 : 2
          const clear = [before, 0, .5, 1, after].map(part => {
            const t = (j + part) / n
            const lip = ra + (rb - ra) * t + .48
            const x = ax + (bx - ax) * t + (na.x + (nb.x - na.x) * t) * lip
            const z = az + (bz - az) * t + (na.y + (nb.y - na.y) * t) * lip
            const k = 4 * (Math.round((z - z0) * 2) * cols * 2 + Math.round((x - x0) * 2))
            // The nominal road extends through several farmhouses. Use
            // the signed wall distance already in the frontage texture
            // to keep each raised kerb out of the surveyed footprint.
            const wall = footways.image.data?.[k + 2]
            if (wall === undefined || wall < 140) return false
            return (!simple || data[k + 1] > 8) && data[k] >= 82 && (outer || data[k + 1] <= 192) && data[k + 3] >= 85
          })
          if (!clear[1] || !clear[2] || !clear[3]) continue
          let drain = nextDrain <= 0 && span > .65
          if (drain) {
            const t = (j+.5)/n, r = ra + (rb-ra)*t - .175
            const x = ax + (bx-ax)*t + (na.x+(nb.x-na.x)*t)*r
            const z = az + (bz-az)*t + (na.y+(nb.y-na.y)*t)*r
            if (junction(road.id,x,z)) drain = false
            else nextDrain = 24
          }
          const variation = Math.sin(i * 67 + side * 37 + j * 7.8)
          const rise = (haupt || road.highway === 'living_street' ? .046 : .102) + .004 * variation
          // Each section follows the actual rendered triangle, including crossfall.
          const strip = (from: number, to: number, profile: number[][], finish: number) => {
            const start = positions.length / 3
            for (const s of [from, to]) {
              const t = (j + s / span) / n
              // Probe the public walk one metre behind the kerb. Adjacent runs
              // share end heights so that driveway ramps join without a step.
              const radiusAtEnd = ra + (rb-ra)*t + 1.
              const u = ax + (bx-ax)*t + (na.x+(nb.x-na.x)*t)*radiusAtEnd
              const v = az + (bz-az)*t + (na.y+(nb.y-na.y)*t)*radiusAtEnd
              const mask = frontage[2*(Math.round((v-z0)*2)*cols*2 + Math.round((u-x0)*2))+1] ?? 0
              const dropped = outer ? 1 - .72*THREE.MathUtils.smoothstep(mask,80,200) : 1
              // Match the lower living-street profile at the shared node.
              const blend = (startJoin?.low ? 1-t : 0) + (endJoin?.low ? t : 0)
              const scale = 1 - blend * Math.max(0,1-.046/rise)
              const ramp = dropped * scale * (clear[0] ? 1 : s / span) * (clear[4] ? 1 : 1 - s / span)
              for (const [offset, lift, tone] of profile) {
                const radius = ra + (rb - ra) * t + offset
                const x = ax + (bx - ax) * t + (na.x + (nb.x - na.x) * t) * radius
                const z = az + (bz - az) * t + (na.y + (nb.y - na.y) * t) * radius
                positions.push(x, meshHeight(ground, field, x, z) + (offset > 0 ? lift * ramp : lift), z)
                color.setHex(finish).multiplyScalar(tone * (1 + .13 * variation))
                colors.push(color.r, color.g, color.b)
                uv.push(finish === iron ? -(s-from) : s, offset)
              }
            }
            for (let k = 1; k < profile.length; k++) {
              const u = start + k, v = u + profile.length
              indices.push(u - 1, u, v, u - 1, v, v - 1)
            }
          }
          if (simple) {
            strip(0, span, [[0, -.015, .18], [.022, .078, .93], [.204, .022, .53]], 0x918b7f)
          } else if (outer) {
            strip(.004, span - .004, [
              [0, -.01, .22], [.014, rise, .81], [.16, rise, 1], [.22, -.01, .32]
            ], 0x918b7f)
          } else strip(.005, span - .005, [
            [0, -.015, .22], [.008, rise - .018, .56], [.027, rise, 1.15],
            [.158, rise, 1], [.18, rise - .012, .7], [.19, -.01, .38]
          ], haupt ? 0x858279 : 0x99968c)
          // A single cast-iron frame has a fixed length even on long
          // segments. Negative U marks the grate only. Adjacent granite
          // continues up to the two ends of the frame on the inner streets.
          const start = (span - .54) / 2
          if (drain) {
            const base = indices.length, vertex = positions.length
            strip(start, start + .54, simple
              ? [[-.35,.015,.88],[0,.015,.95]]
              : [[-.35,.014,1],[-.175,.009,.84],[0,.014,1]], iron)
            // Reject a bay on a sharp break in grade. Check the edges
            // and diagonals of the ironwork against the actual road surface.
            for (let k = base; k < indices.length; k++) {
              const u = 3*indices[k], v = 3*indices[k%3 === 2 ? k-2 : k+1]
              const mid = (axis: number) => (positions[u+axis]+positions[v+axis])*.5
              const lift = mid(1) - meshHeight(ground, field, mid(0), mid(2))
              if (lift < .005 || lift > .028) {
                indices.length = base
                positions.length = colors.length = vertex
                uv.length = vertex/3*2
                drain = false
                nextDrain = 0
                break
              }
            }
          }
          if (!haupt && !outer) {
            // Keep the granite just above the actual road, including
            // where the slope changes inside a single stone.
            const channel = (from: number, to: number) => {
              const corners: StripPoint[] = []
              for (const [s,d] of [[from,-.33],[from,0],[to,0],[to,-.33]]) {
                const t = (j+s/span)/n, r = ra + (rb-ra)*t + d
                corners.push([ax+(bx-ax)*t+(na.x+(nb.x-na.x)*t)*r,
                  az+(bz-az)*t+(na.y+(nb.y-na.y)*t)*r,s,d])
              }
              drape(corners,(panel,height) => {
                const first = positions.length/3
                for (const [x,z,u,v] of panel) {
                  positions.push(x,height(x,z)+.007,z)
                  color.setHex(0x989284).multiplyScalar(.82*(1+.13*variation))
                  colors.push(color.r,color.g,color.b)
                  uv.push(u,v)
                }
                for (let k=2; k<panel.length; k++) indices.push(first,first+k-1,first+k)
              })
            }
            if (drain) {
              channel(0,start)
              channel(start+.54,span)
            } else channel(0,span)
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
    shader.uniforms.footways = { value: footways }
    shader.uniforms.streetGrid = { value: new THREE.Vector4(x0 - .25, z0 - .25, cols, rows) }
    // Use continuous world coordinates for grime rather than restarting at each kerbstone.
    shader.vertexShader = 'varying vec2 kerbXZ;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>', '#include <begin_vertex>\nkerbXZ = position.xz;')
    shader.fragmentShader = 'uniform sampler2D footways; uniform vec4 streetGrid; varying vec2 kerbXZ;\n' + shader.fragmentShader.replace('#include <map_fragment>', `
      vec2 ddx = dFdx(kerbXZ)/2.56, ddy = dFdy(kerbXZ)/2.56;
      float size = length(fwidth(vMapUv));
      float grit = texture2D(map,kerbXZ/7.).r - .5;
      float stain = texture2D(map,kerbXZ/210.).r - .5;
      float silt = smoothstep(-.2,.42,stain + texture2D(map,kerbXZ/62.).r - .5 + grit*.4);
      float joint = abs(fract(vMapUv.x*4.5 + step(-.17,vMapUv.y)*.5 + .08*grit) - .5);
      float shade = smoothstep(.43,.5,joint) * (1. - smoothstep(.01,.08,size));
      diffuseColor.rgb *= 1. + .62*grit + .26*stain;
      diffuseColor.rgb *= mix(vec3(1.),vec3(.73,.70,.58),silt);
      if (vMapUv.x >= 0. && vMapUv.y < 0.) {
        float seam = abs(vMapUv.y+.17+.003*grit);
        float mortar = 1.-smoothstep(.004,.012+size*.22,seam);
        float rim = min(vMapUv.y+.33,-vMapUv.y);
        float dark = 1.-smoothstep(.0,.075,rim);
        diffuseColor.rgb *= (1.-.32*shade)*(1.-.51*mortar*min(1.,.04/size))*(1.-.31*dark);
      }
      if (vMapUv.y > 0. && length(kerbXZ) > 74.) {
        float gap = abs(fract(abs(vMapUv.x)+.013*grit+.5)-.5);
        diffuseColor.rgb *= 1. - .57*(1.-smoothstep(.006,.023+size*.3,gap))*min(1.,.025/size);
        diffuseColor.rgb *= 1. - .32*silt*(1.-smoothstep(.0,.062,vMapUv.y));
      }
      if (vMapUv.x < 0.) {
        // Two banks of rounded slots separated by a strengthening rib.
        // Fade to the average open fraction once the bars become subpixel.
        vec2 q = abs(vMapUv + vec2(.27,.175));
        float pixel = max(.001,size*.42);
        float edge = min(.27-q.x,.175-q.y);
        float cell = abs(mod(q.x,.046)-.023);
        float hole = length(vec2(cell,max(0.,abs(q.y-.073)-.045))) - .012;
        float slot = 1.-smoothstep(-pixel,pixel,hole);
        float clear = 1.-smoothstep(.006,.036,pixel);
        float inner = 1.-smoothstep(.225-pixel,.225+pixel,q.x);
        float gap = 1.-smoothstep(.002,.006+pixel,abs(edge-.026));
        float lip = 1.-smoothstep(.001,.006+pixel,abs(edge-.018));
        float rim = 1.-smoothstep(.001,.004+pixel,abs(hole-.003));
        float opening = mix(.36,slot,clear)*inner;
        float metal = 1.12 + .45*grit + .23*stain;
        metal *= 1. + clear*(.61*lip+.44*rim*inner-.8*gap);
        metal *= .46+.54*smoothstep(.0,.009,edge);
        diffuseColor.rgb *= metal*(1.-.94*opening);
      } else if (vMapUv.y > 0.) {
        // Chips in the concrete and darker weathering below the rolled lip.
        vec4 gritChip = textureGrad(map,vec2(kerbXZ.x/2.56,.5*fract(kerbXZ.y/1.28)),ddx,ddy);
        float exposed = smoothstep(.015,.043,vMapUv.y);
        float pores = (gritChip.g-.146)*.42 + (gritChip.r-.5)*.24;
        diffuseColor.rgb *= .78 + .22*exposed + pores;
      }
    `).replace('#include <aomap_fragment>', `
      #include <aomap_fragment>
      vec4 front = texture2D(footways,(kerbXZ-streetGrid.xy)/streetGrid.zw);
      ${wallShade}
    `)
  }
  const edges = new THREE.Mesh(geo, mat)
  edges.receiveShadow = true
  edges.name = 'kerbs and drainage'
  edges.add(verges(world, ground, data, frontage, footways.image.data as Uint8Array))
  return edges
}

// The broad lobe attenuates diffuse fill. Only the narrow joint where the
// render meets paving also darkens direct light. Filter at oblique angles.
const wallShade = /* glsl */ `
  float gapToWall = max(0.,(front.b*255.-128.)/64.);
  float localShade = front.a * (1.-smoothstep(.0,2.1,gapToWall));
  // Dense low foliage occludes the sky even away from a wall. Most
  // exposed masonry has less than half its local hemisphere blocked.
  localShade = max(localShade, .72 * smoothstep(.5,1.,front.a));
  float seamShade = exp(-gapToWall*7.5);
  reflectedLight.indirectDiffuse *= (1.-.75*localShade)*(1.-.68*seamShade);
  reflectedLight.directDiffuse *= 1.-.52*seamShade;
`
