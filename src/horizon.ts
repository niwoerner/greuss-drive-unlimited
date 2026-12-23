import * as THREE from 'three'
import type { World } from './scene.ts'
import { terrainStride } from './world/terrainMesh.ts'

// Visual estimate only. No added geography, collision surfaces or driving heights.
// The first ring uses every perimeter vertex of the rendered DGM mesh, including
// the last stride-aligned row and column (not the outer bounds of the GeoTIFF).
export function horizon({ field, orthophoto, roads }: World): THREE.Object3D {
  const { cols, rows, x0, z0 } = field.info
  const nx = Math.floor((cols - 1) / terrainStride), nz = Math.floor((rows - 1) / terrainStride)
  const width = nx * terrainStride, depth = nz * terrainStride
  // Keep the procedural features in survey-local metres, including on
  // offset tiles. The terrain seam itself stays in world coordinates.
  const cx = x0 + (cols-1)/2, cz = z0 + (rows-1)/2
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
        const rx = x - cx, rz = z - cz
        const hills = 53 - 15*Math.tanh((rx + rz)/580)
          + 39*THREE.MathUtils.smoothstep(distance, 475, 1050)
          + 12*Math.sin(rx/183 + rz/250)
          + 18*Math.cos(rx/221 - rz/145) + 10*Math.sin(rx/82 + rz/183)
          + 5*Math.cos(rx/68 - rz/44) + 2*Math.sin(rx/19 + rz/31)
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
  const extent = new THREE.Vector4(x0, z0, x0 + width, z0 + depth)
  // Cover even the longest lane continuations before fading the mask.
  const frame = new THREE.Vector3(cx, cz, Math.max(2048, Math.max(cols,rows) + 1280))
  const { trees, mask } = woods(position,index,roads,extent,frame)
  const material = new THREE.MeshStandardMaterial({ map: orthophoto, roughness: .95 })
  material.onBeforeCompile = shader => {
    shader.uniforms.extent = { value: extent }
    shader.uniforms.surveyFrame = { value: frame }
    shader.uniforms.lanes = { value: mask }
    shader.vertexShader = 'varying vec3 landscape;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>', '#include <begin_vertex>\nlandscape = position;')
    shader.fragmentShader = `
      varying vec3 landscape;
      uniform vec4 extent;
      uniform sampler2D lanes;
      uniform vec3 surveyFrame;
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
      vec2 beyond = max(extent.xy-landscape.xz, landscape.xz-extent.zw);
      vec2 p = landscape.xz - surveyFrame.xy;
      float reach = max(beyond.x,beyond.y);
      // The orthophoto clamps at its last texel. Keep full detail at
      // the seam, then widen the filter so edge pixels don't form streaks.
      diffuseColor *= texture2D(map, vMapUv, log2(1. + max(0.,reach)));
      float pixel = length(fwidth(p));
      float leaves = (patchwork(p/6.)-.5)*(1.-smoothstep(3.,13.,pixel));
      float swell = patchwork(p / 43.) - .5;
      // Divide the low hills into blocks, switching the direction and
      // number of narrow field strips independently in each block.
      vec2 parcel = mat2(.92,.39,-.39,.92)*p;
      parcel += 21.*sin(parcel.yx/185.) + 2.8*swell;
      // Measure the pixel footprint before wrapping or shifting strips.
      vec2 footprint = fwidth(parcel);
      parcel += .32*leaves;
      float band = floor(parcel.y/221.);
      float offset = crop(vec2(band,17.));
      parcel.x += 165.*offset + parcel.y*(offset-.5)*.8;
      vec2 block = parcel/vec2(294.,221.);
      float farm = crop(floor(block)+.73);
      vec2 f = fract(block), span = vec2(294.,221.);
      if (farm < .39) {
        f = f.yx;
        span = span.yx;
        footprint = footprint.yx;
      }
      float cuts = 4. + floor(4.*crop(floor(block)+12.));
      f.x += .048*sin(f.x*6.28+farm*27.)*sin(f.x*3.14159);
      float seed = crop(vec2(farm,floor(f.x*cuts)));
      // Cool pasture, olive grain and ripe straw. Patches of drier soil
      // vary across adjacent strips without changing their boundaries.
      vec3 field = mix(vec3(.053,.108,.043), vec3(.175,.204,.059),smoothstep(.04,.64,seed));
      field = mix(field,vec3(.373,.278,.119),smoothstep(.60,.97,seed));
      float dry = patchwork(p / 112.);
      field *= mix(vec3(.76,.88,.94),vec3(1.24,1.12,1.06),dry);

      // Wider grass at the ends where machinery turns. Filter each margin
      // across the pixel and reduce its weight as it becomes subpixel.
      vec2 strips = vec2(cuts,1.);
      vec2 margin = (.5 - abs(fract(f*strips)-.5))*span/strips;
      vec2 verge = vec2(1.25,2.4) * (1. + .85*swell + .37*leaves);
      vec2 blur = .6 + .5*footprint;
      vec2 grass = (1. - smoothstep(verge-blur,verge+blur,margin)) * min(verge/blur,1.);
      float bank = max(grass.x,grass.y);
      field = mix(field,vec3(.057,.092,.03),bank*.83);

      // Leave space for turning before the two tyre marks reach the grass.
      float tracks = abs(fract((f.x * span.x - 1.4*swell)/13.)-.5)*13.;
      float row = (1. - smoothstep(.12,.48,abs(tracks-.98))) * smoothstep(3.,7.,margin.y);
      field *= 1. - .27*row*(1.-smoothstep(.6,4.,pixel));
      field *= 1. + .28*leaves + .23*swell;
      vec3 mask = texture2D(lanes,p/surveyFrame.z+.5).rgb;
      float fade = 1.-smoothstep(.5*surveyFrame.z-89.,.5*surveyFrame.z-1.,max(abs(p.x),abs(p.y)));
      // Keep the understory aligned with the density function in woods().
      float stand = .39*sin(p.x/69. + p.y/136.) + .32*cos(p.y/58. - p.x/190.)
        + .19*sin(p.x/22. - p.y/43.) + .1*cos(p.y/17.) + .004*(landscape.y-50.);
      float wood = smoothstep(.33,.56,stand+.2*leaves) * smoothstep(13.,42.,reach);
      field = mix(field,vec3(.034,.061,.022)*(1.+.8*leaves),wood);
      field *= 1.-.74*fade*(1.-mask.r);

      diffuseColor.rgb = mix(diffuseColor.rgb,field,smoothstep(0.,14.+10.*leaves+10.*swell,reach));
      diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.086,.084,.079),mask.g*fade);
      diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.33,.25,.13),mask.b*fade);
    `)
  }
  const mesh = new THREE.Mesh(geo, material)
  mesh.name = 'Estimated landscape beyond DGM'
  mesh.add(trees)
  return mesh
}

// Eight silhouettes of staggered broadleaf stands. Bark and lower foliage
// run below ground so that small breaks in slope don't unroot whole crowns.
function copseAtlas(rand: () => number) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 1024
  // Raster once on the CPU to avoid thousands of tiny graphics commands.
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  for (let tile = 0; tile < 8; tile++) {
    ctx.save()
    ctx.translate(tile % 2 * 512, Math.floor(tile / 2) * 256)
    ctx.beginPath()
    ctx.rect(4,4,504,248)
    ctx.clip()
    const n = (tile < 4 ? 5 : 2) + tile%3
    for (let i = 0; i < n; i++) {
      const x = 82 + (i * 348) / (n - 1) + rand()*34 - 17
      // Narrow leaders break up the rounded crowns on the skyline.
      const leader = tile < 4 && (i + tile) % 3 === 1
      const top = (leader ? 28 : 47) + rand()*52 + 16*Math.abs(x-256)/190
      const radius = (leader ? 27 : 42) + rand()*17
      const hue = 80 + 21*rand()
      const light = 17 + rand()*8
      ctx.fillStyle = '#413930'
      ctx.fillRect(x-3, top+65, 6, 180-top)
      const length = (tile < 4 ? 197 : 138) - top
      for (let j = 0; j < 76; j++) {
        const f = 1 - j/76
        const a = 2.4*j
        const w = Math.sqrt(1-(2*f-1)**2) * (leader ? .5 + f : 1)
        const cx = x + w * Math.cos(a) * radius * (.57+.32*rand())
        const cy = top + f*length + 6*rand()
        const tone = light + 9*rand() - f*13 + 4*Math.sin(a)
        const r = 6+rand()*10
        ctx.fillStyle = `hsl(${hue} 33% ${tone}%)`
        ctx.beginPath()
        ctx.arc(cx,cy,r,0,Math.PI*2)
        ctx.fill()
        for (let k = 0; k < 28; k++) {
          const t = rand()*6.28
          const dx = Math.cos(t), dy = Math.sin(t)
          const b = r*(.4+1.39*rand())
          ctx.fillStyle = `hsl(${hue-5} 38% ${tone + 3 - 7*dy + 5*rand()}%)`
          ctx.beginPath()
          ctx.ellipse(cx + dx*b, cy + dy*b, 1.1+rand()*2.9, 1.2+rand()*1.7, t, 0, Math.PI*2)
          ctx.fill()
        }
      }
    }
    ctx.restore()
  }
  const map = new THREE.CanvasTexture(canvas)
  map.colorSpace = THREE.SRGBColorSpace
  return map
}

// Continue the colour of the major exits into the first fields. These
// marks fade away beyond the survey and are never part of the road mesh.
function fieldLanes(roads: World['roads'], extent: THREE.Vector4) {
  const paths = []
  const bend = (s: number) => .17*s*Math.sin(s/115)
  for (const { points, width, highway } of roads) {
    if (points.length < 2 || !['secondary','tertiary','unclassified','track'].includes(highway)) continue
    for (const start of [true,false]) {
      const [x,,z] = start ? points[0] : points[points.length-1]
      const [a,,b] = start ? points[1] : points[points.length-2]
      const d = Math.hypot(x-a,z-b)
      if (!d) continue
      const dx = (x-a)/d, dz = (z-b)/d
      const t = highway === 'track' ? 23 : 40
      const u = x+t*dx, v = z+t*dz
      if (u > extent.x && v > extent.y && u < extent.z && v < extent.w) continue
      // A clipped through-road can be split into several OSM ways.
      if (roads.some(other => other.points !== points &&
        (highway === 'track' || other.highway === highway) &&
        other.points.some(([u,,v]) => u === x && v === z))) continue
      const length = highway === 'track' ? 165 : 530
      paths.push({ x,z,dx,dz,bend,width,length })
    }
  }
  return paths
}

function woods(position: number[], index: number[], roads: World['roads'], extent: THREE.Vector4, frame: THREE.Vector3) {
  const { x: cx, y: cz, z: span } = frame
  // Keep planting density near the perimeter on wider surveys too.
  const insetX = Math.max(0, cx - extent.x - 350)
  const insetZ = Math.max(0, cz - extent.y - 350)
  const distance = (x: number, z: number) =>
    Math.hypot(Math.max(0, Math.abs(x)-insetX), Math.max(0, Math.abs(z)-insetZ))
  let state = 586294
  const rand = () => (state = (Math.imul(1664525,state) + 1013904223) >>> 0) / 4294967296
  const paths = fieldLanes(roads,extent)
  const pos: number[] = [], uv: number[] = [], colors: number[] = [], normals: number[] = [], faces: number[] = []
  // Damp the sunlit ground around roots in red, store lane colours in green
  // and blue. One texel spans at least 2 m. Beyond the texture's extent fog takes over.
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 1024
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  ctx.fillStyle = '#f00'
  ctx.fillRect(0,0,1024,1024)
  ctx.translate(512,512)
  ctx.scale(1024/span,1024/span)
  ctx.translate(-cx,-cz)
  const shadow = ctx.createRadialGradient(0,0,0,0,0,1)
  shadow.addColorStop(0,'rgba(0,0,0,.79)')
  shadow.addColorStop(.6,'rgba(0,0,0,.54)')
  shadow.addColorStop(1,'rgba(0,0,0,0)')
  ctx.fillStyle = shadow
  // Draw uniformly in projected area, using exact barycentric heights on
  // each triangle. Plant mixed woods on ridges and hedge groups near lanes.
  for (let i = 0; i < index.length; i += 3) {
    const a = index[i]*3, b = index[i+1]*3, c = index[i+2]*3
    const ux = position[b]-position[a], uz = position[b+2]-position[a+2], uy = position[b+1]-position[a+1]
    const vx = position[c]-position[a], vz = position[c+2]-position[a+2], vy = position[c+1]-position[a+1]
    const det = ux*vz - uz*vx
    const range = distance(position[a]-cx, position[a+2]-cz)
    if (range > 1750) continue
    const step = 9.5 + Math.max(0,range - 440)*.015
    const count = Math.floor(rand() + Math.abs(det)*.5/(step*step))
    for (let j = 0; j < count; j++) {
      const f = Math.sqrt(rand()), g = rand()*f
      const x = position[a] + ux*(f-g) + vx*g
      const z = position[a+2] + uz*(f-g) + vz*g
      const y = position[a+1] + uy*(f-g) + vy*g
      const reach = Math.max(extent.x-x,extent.y-z,x-extent.z,z-extent.w)
      if (reach < 22) continue
      let clear = Infinity
      for (const p of paths) {
        const s = (x-p.x)*p.dx + (z-p.z)*p.dz
        if (s < 0 || s > p.length) continue
        clear = Math.min(clear,Math.abs((z-p.z)*p.dx - (x-p.x)*p.dz - p.bend(s)) - p.width/2)
      }
      if (clear < 10) continue
      const rx = x-cx, rz = z-cz
      const stand = .39*Math.sin(rx/69 + rz/136) + .32*Math.cos(rz/58 - rx/190)
        + .19*Math.sin(rx/22 - rz/43) + .1*Math.cos(rz/17) + .004*(y-50)
      const hedge = stand + .24*rand() < .54 || clear < 22
      if (hedge && (clear > 28 || rand() < .69)) continue
      // Lower scrub fringes grow into taller, more continuous canopy.
      // Ease back to the shaded ground layer before the last hazy ridge.
      const mature = THREE.MathUtils.smoothstep(stand, .31, .75)
      const ridge = THREE.MathUtils.smoothstep(distance(rx,rz), 1330, 1750)
      const h = (hedge ? 4 + rand()*5 : 5 + 7*mature + rand()*8) * (1 - .92*ridge)
      const w = Math.min(reach-3,clear-2,h*(1.17+rand()*.65))
      const radius = Math.hypot(rx,rz)
      const yaw = Math.atan2(rx,rz) + (rand()-.5)*1.45
      // Near the survey, add a second profile to keep the line of
      // trees solid as a driver passes alongside.
      for (let plane = 0; plane < (reach < 160 ? 2 : 1); plane++) {
        const angle = yaw + plane*(hedge ? 1.57 : .76)
        const dx = Math.cos(angle)*w, dz = -Math.sin(angle)*w
        const slope = ((uy*vz-vy*uz)*dx + (vy*ux-uy*vx)*dz)/det
        const dy = THREE.MathUtils.clamp(slope,-.42*h,.42*h)
        const tile = Math.floor(rand()*4) + (hedge ? 4 : 0)
        const k = pos.length/3, tint = .69+rand()*.48
        for (const side of [-1,1]) for (const top of [0,1]) {
          pos.push(x + side*dx, y+side*dy + h*(top*1.52-.38), z + side*dz)
          normals.push(-.36*rx/radius,.93,-.36*rz/radius)
          uv.push((tile%2 + .5 + side*.5)/2, (3-Math.floor(tile/2)+top)/4)
          const brightness = tint*(.58+.52*top)
          colors.push(brightness,brightness,brightness)
        }
        faces.push(k,k+1,k+2,k+2,k+1,k+3)
        if (reach < 765) {
          ctx.save()
          ctx.translate(x,z)
          ctx.rotate(-angle)
          ctx.scale(1.09*w,.64*h)
          ctx.fillRect(-1,-1,2,2)
          ctx.restore()
        }
      }
    }
  }
  for (const { x,z,dx,dz,bend,width,length } of paths) {
    const gradient = ctx.createLinearGradient(x,z,x+length*dx,z+length*dz)
    const lane = width < 4 ? '#f0f' : '#ff0'
    gradient.addColorStop(0,lane)
    gradient.addColorStop(.57,lane)
    gradient.addColorStop(1,'#f00')
    ctx.strokeStyle = gradient
    ctx.lineWidth = width
    ctx.beginPath()
    for (let s = 0; s <= length; s += 8) ctx.lineTo(x+s*dx-bend(s)*dz,z+s*dz+bend(s)*dx)
    ctx.stroke()
  }
  const mask = new THREE.CanvasTexture(canvas)
  mask.flipY = false
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3))
  geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2))
  geo.setAttribute('color',new THREE.Float32BufferAttribute(colors,3))
  geo.setAttribute('normal',new THREE.Float32BufferAttribute(normals,3))
  geo.setIndex(faces)
  const mat = new THREE.MeshLambertMaterial({
    map: copseAtlas(rand), alphaTest: .42, alphaToCoverage: true, vertexColors: true, side: THREE.DoubleSide
  })
  mat.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal *= faceDirection;')
      .replace('#include <alphatest_fragment>', `
        vec3 axis = normalize(cross(dFdx(vViewPosition),dFdy(vViewPosition)));
        float facing = abs(dot(normalize(vViewPosition),axis));
        diffuseColor.a *= smoothstep(.16,.63,facing + min(.13,diffuseColor.g));
        #include <alphatest_fragment>
      `)
      .replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.rgb /= max(diffuseColor.a, .52);')
  }
  const trees = new THREE.Mesh(geo,mat)
  trees.name = 'Estimated shelterbelts and woodland'
  return { trees, mask }
}
