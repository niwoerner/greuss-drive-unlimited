import * as THREE from 'three'
import type { World } from './scene.ts'

// Aerial colour suggests a canopy, not an individual surveyed tree. Keep the
// hand-planted centre and courtyards, road widths and all projected roofs clear.
export function groveSites(
  world: Pick<World, 'field' | 'roads' | 'triangles' | 'roofFloats'>,
  photo: {width: number, height: number, data: Uint8Array | Uint8ClampedArray},
  random: () => number, channels = 4
) {
  const { field, roads, triangles, roofFloats } = world
  const { x0, z0, cols, rows } = field.info
  const blocked = new Uint8Array(cols * rows)
  function reserve(left: number, top: number, right: number, bottom: number) {
    const a = Math.max(0, Math.floor(left - x0)), b = Math.min(cols, Math.ceil(right - x0) + 1)
    if (b <= a) return
    for (let r = Math.max(0, Math.floor(top - z0)); r < rows && r <= Math.ceil(bottom - z0); r++) {
      blocked.fill(1, r * cols + a, r * cols + b)
    }
  }
  reserve(-54, -67, 71, 51)
  reserve(-80, 51, 125, 109)
  for (const { points, width } of roads) {
    const d = width / 2
    for (let i = 1; i < points.length; i++) {
      const [x, , z] = points[i - 1], [u, , v] = points[i]
      reserve(Math.min(x, u) - d, Math.min(z, v) - d, Math.max(x, u) + d, Math.max(z, v) + d)
    }
  }
  for (let i = 0; i < roofFloats; i += 9) {
    const x = triangles[i], z = triangles[i+2], u = triangles[i+3], v = triangles[i+5]
    const a = triangles[i+6], b = triangles[i+8]
    reserve(Math.min(x,u,a), Math.min(z,v,b), Math.max(x,u,a), Math.max(z,v,b))
  }

  // Read at native resolution. Sample on the 2 m terrain vertices so every
  // trunk touches the rendered surface, even where DGM heights change sharply.
  const rgb = photo.data
  const candidates = []
  for (let r = 6; r < rows - 6; r += 2) for (let c = 6; c < cols - 6; c += 2) {
    if (blocked[r * cols + c]) continue
    const px = Math.floor((c + .5) * photo.width / cols), py = Math.floor((r + .5) * photo.height / rows)
    // Flat green fields lack the broken pattern of sky-lit and shaded leaves.
    let green = 0, dark = 0, bright = 0, warmth = 0
    for (let j = -4; j <= 4; j += 2) for (let i = -4; i <= 4; i += 2) {
      const k = ((py + j) * photo.width + px + i) * channels
      const g = rgb[k+1]
      if (g - rgb[k] < 11 || g - rgb[k+2] < 14) continue
      green++
      warmth += rgb[k] - rgb[k+2]
      if (g < 85) dark++
      if (g > 96) bright++
    }
    if (green < 14 || dark < 4 || bright < 2) continue
    let clearance = 5
    for (let j = -5; j <= 5; j++) for (let i = -5; i <= 5; i++) {
      if (blocked[(r+j)*cols + c+i]) clearance = Math.min(clearance, Math.hypot(i,j))
    }
    if (clearance < 2.5) continue
    const radius = Math.min(clearance - .4, 1.8 + random() * 1.8 + (green-14) * .065)
    const score = green + Math.min(dark, bright) + random() * 12
    candidates.push({ x: x0+c, y: field.at(c,r), z: z0+r, radius, score, warmth: warmth / green, shade: dark / green })
  }
  const chosen: typeof candidates = []
  for (const site of candidates.sort((a,b) => b.score - a.score)) {
    if (chosen.some(p => (p.x-site.x)**2 + (p.z-site.z)**2 < (.85*(p.radius+site.radius))**2)) continue
    chosen.push(site)
    if (chosen.length === 890) break
  }
  // Distinguish an isolated orchard tree from a stand with a continuous
  // canopy. Preserve the selected trunk positions and collision radii.
  // Broad crowns can overlap their neighbours, never the existing masks.
  const trees = chosen.map(site => {
    const col = site.x-x0, row = site.z-z0
    let cover = 0, room = Math.min(7,col,row,cols-1-col,rows-1-row)
    for (let j=-7; j<=7; j++) for (let i=-7; i<=7; i++) {
      if (i*i+j*j < room*room && blocked[(row+j)*cols+col+i]) room = Math.hypot(i,j)
      if (i%2 || j%2 || i*i+j*j < 10 || i*i+j*j > 36) continue
      const u = Math.floor((col+i+.5)*photo.width/cols), v = Math.floor((row+j+.5)*photo.height/rows)
      const k = (v*photo.width+u)*channels, g = rgb[k+1]
      if (g < 102 && g-rgb[k] > 9 && g-rgb[k+2] > 11) cover++
    }
    const stand = THREE.MathUtils.smoothstep(cover,9,18)
    const spread = Math.max(site.radius,Math.min((room-.6)*.92,site.radius*(1+.39*stand)))
    return { ...site, spread }
  })
  return { trees, blocked, info: field.info }
}

// Two independent profiles per growth habit and two overhead crowns share one atlas.
// Keep small gaps between sprays so the sky shows through at street height.
function canopy(random: () => number) {
  const canvas = document.createElement('canvas')
  canvas.width = 1536
  canvas.height = 768
  // Batch on the CPU, then upload one finished texture to WebGL.
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  // Six columns of upright 256 × 384 profiles in the original texture budget.
  ctx.scale(1, 1.5)
  for (let tile = 0; tile < 12; tile++) {
    ctx.save()
    ctx.translate(tile % 6 * 256, Math.floor(tile / 6) * 256)
    ctx.beginPath()
    ctx.rect(5, 5, 246, 246)
    ctx.clip()
    const cap = tile >= 10, habit = tile%5
    const sprays = []
    // Spreading, columnar, low, vase-shaped and arching broadleaf forms.
    const width = [100,73,97,98,101][habit]
    const skirt = [153,177,192,139,166][habit]
    const ash = [0,-7,4,-4,8][habit]
    const drift = (random()-.5)*31
    // Open the gaps between boughs. Each fork carries several smaller
    // offshoots instead of an even scatter across the crown's outline.
    const count = cap ? 20 : 16
    for (let i=0; i<count; i++) {
      const t = i/(count-1), side = i%2 ? 1 : -1
      const angle = i*2.4
      const outline = Math.sqrt(Math.max(.03, 1-((t-.38)*1.51)**2))
      const spread = habit === 3 ? outline*(.53+.88*t)
        : habit === 4 ? outline*(side === 1 ? .75 : 1.05) : outline
      const reach = width*spread*(.43+.56*random())
      const x = 128 + (cap ? Math.cos(angle)*86 : side*reach+t*drift)
      const droop = habit === 4 ? 25*(reach/width)**2 : 0
      const y = cap ? 128+Math.sin(angle)*86 : skirt*(1-t) + 49*t + droop + random()*20-10
      const fork = Math.max(188,skirt+12)-109*t+random()*12
      const bend = 128+.45*(x-128)
      if (!cap) {
        ctx.strokeStyle = '#5f5244'
        ctx.lineWidth = 3.2-1.6*t
        ctx.beginPath()
        ctx.moveTo(128,fork)
        ctx.quadraticCurveTo(128+.12*(x-128),fork-14,bend,fork-23)
        ctx.lineTo(x,y)
        ctx.stroke()
      }
      const light = .81+random()*.35
      for (let j=0; j<6; j++) {
        const f = j===0 ? 1 : .16+random()*.84
        const px = 128+f*(x-128)+(random()-.5)*17
        const py = y+(cap ? (128-y)*(1-f) : (.57-f)*19)+(random()-.5)*23
        if (!cap) {
          ctx.strokeStyle = '#69543c'
          ctx.lineWidth = 1.24
          ctx.beginPath()
          ctx.moveTo(128+(x-128)*f,fork+f*(y-fork)-4)
          ctx.lineTo(px,py)
          ctx.stroke()
        }
        const depth = Math.hypot((px-128)/width,(py-109)/115)
        sprays.push({x:px,y:py,depth,light,size:9+random()*16})
      }
    }
    if (!cap) {
      const bark = ctx.createLinearGradient(122, 0, 134, 0)
      bark.addColorStop(0, '#463828')
      bark.addColorStop(.24, '#8e7c6a')
      bark.addColorStop(.36, '#74624e')
      bark.addColorStop(.6, '#978471')
      bark.addColorStop(1, '#4b3929')
      ctx.fillStyle = bark
      ctx.beginPath()
      ctx.moveTo(120, 251)
      ctx.lineTo(123, 245)
      ctx.lineTo(126, 181)
      ctx.lineTo(128, 57)
      ctx.lineTo(132, 182)
      ctx.lineTo(133, 245)
      ctx.lineTo(136, 251)
      ctx.fill()
    }
    for (const {x,y,depth,size,light} of sprays.sort((a,b)=>b.depth-a.depth)) {
      const sun = light*(1.10-.13*depth-.0011*y)
      // Lobed leaf groups with loose tips. Small gaps let light show
      // between sprays even when two crossing profiles overlap.
      const offset = random()*6.28
      for (let j=0;j<74;j++) {
        const angle = random()*Math.PI*2
        const r = Math.sqrt(random())*(.91+.18*Math.sin(3*angle+offset)+.13*Math.cos(5*angle))
        const dx = Math.cos(angle)*r, dy = Math.sin(angle)*r
        const shade = sun*(.81+random()*.48-.26*dy)
        const tip = .5-.5*dy
        ctx.fillStyle = `rgb(${(65+34*tip+ash)*shade},${(102+21*tip+.24*ash)*shade},${(75-22*tip-.7*ash)*shade})`
        ctx.beginPath()
        ctx.ellipse(x+size*dx,y+size*dy*.87,2.69-.47*r,2.18-.64*r,angle,0,Math.PI*2)
        ctx.fill()
      }
    }
    ctx.restore()
  }
  const map = new THREE.CanvasTexture(canvas)
  map.colorSpace = THREE.SRGBColorSpace
  return map
}

export function groves(world: World, photo: ImageData, roots: number[][]): THREE.Object3D {
  let seed = 3517
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647
  const positions: number[] = [], normals: number[] = [], colors: number[] = [], uv: number[] = [], indices: number[] = []
  // Keep the entire legacy sequence for the local trees. Advance it even
  // for replaced sites, so distant trees retain their shape and tint.
  const local = groveSites(world, photo, random).trees
  const shared = world.orchard?.trees.map(([x,z,radius,spread,warmth,shade]) => ({
    x, z, radius, warmth, shade,
    spread: Math.min(spread, .84 * (radius + 1.8) - .05),
    y: world.field.at(x-world.field.info.x0,z-world.field.info.z0)
  })) ?? []
  for (const [i, tree] of [...local, ...shared].entries()) {
    const { x, y, z, radius, warmth, shade, spread } = tree
    if (i >= local.length) seed = ((Math.imul(x*2,73856093) ^ Math.imul(z*2,19349663)) & 0x7fffffff) || 1
    const phase = random() * Math.PI, profile = Math.floor(random() * 5)
    const height = (radius*.82+spread*.18) * ([2.08, 2.62, 1.7, 2.17, 1.88][profile] + .88 * random())
    // Preserve local differences in the photographed greens while allowing
    // the Three.js lights to supply the time-dependent highlights and shade.
    const tint = new THREE.Color().setRGB(.65, .88, 1.09)
      .lerp(new THREE.Color().setRGB(1.32, 1.11, .65), THREE.MathUtils.smoothstep(warmth, 6, 40))
      .multiplyScalar(1.04 + random() * .33 - .47 * shade)
    if (i < local.length && world.orchard) {
      if (world.orchard.bounds.some(([a,b,c,d]) => x>=a && x<c && z>=b && z<d)) continue
      // Shared trunks win conflicts immediately outside a shared strip.
      if (shared.some(p => (x-p.x)**2+(z-p.z)**2 < (.85*(radius+p.radius))**2)) continue
    }
    roots.push([x,z,radius])
    // Two crossing profiles plus a tilted crown to close the top in aerial
    // views. Outward normals soften the seam where the two profiles meet.
    for (let i = 0; i < 3; i++) {
      const start = positions.length / 3, cap = i === 2
      const angle = phase + (cap ? .78 : i * Math.PI / 2)
      const dx = Math.cos(angle), dz = Math.sin(angle)
      // Turn the two unequal faces independently, keeping the trunk base
      // and the planted radius fixed. Derive variation from the site.
      const flip = Math.sin(x*.71+z*1.49+i*1.3)>0
      const tile = cap ? (flip ? 10 : 11) : profile + ((phase>1.57) !== (i===1) ? 5 : 0)
      const reach = cap ? radius : spread
      const aspect = .94+.06*Math.cos(.41*x+.63*z+i*1.9)
      for (const v of [-1, 1]) for (const u of [-1, 1]) {
        const across = cap ? v * (profile === 1 ? .47 : .61) : (v+1)*.067
        const span = cap ? u * (profile === 1 ? .65 : .86) : u*(v<0 ? 1 : aspect)
        const rise = cap ? height * (.58 + .056 * v) : v < 0 ? -.38 : height * (1 - i*(.03+.09*Math.abs(Math.sin(z))))
        positions.push(x + reach * (span*dx - across*dz), y + rise, z + reach * (span*dz + across*dx))
        new THREE.Vector3(u*dx - across*dz, cap ? 2 : v + .72, u*dz + across*dx).normalize().toArray(normals, normals.length)
        tint.clone().multiplyScalar(v < 0 ? (cap ? .76 : .57) : 1.07).toArray(colors, colors.length)
        uv.push((tile%6 + ((flip ? -u : u)+1)*.5)/6, (1-Math.floor(tile/6)+(v+1)*.5)*.5)
      }
      indices.push(start, start+1, start+2, start+2, start+1, start+3)
    }
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3))
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  geo.setIndex(indices)
  if (world.orchard) seed = 3517
  const mat = new THREE.MeshLambertMaterial({
    map: canopy(random), vertexColors: true, side: THREE.DoubleSide, alphaTest: .32, alphaToCoverage: true
  })
  mat.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader
      // Round each profile towards the viewer. Retain the original outward
      // normals on the rim, trunk and overhead cap. This avoids a hard split
      // in lighting along the centre of each pair of crossed crowns.
      .replace('#include <normal_fragment_begin>', `
        #include <normal_fragment_begin>
        normal *= faceDirection;
        vec2 q = (fract(vec2(6.,2.)*vMapUv)-vec2(.5,.57))*vec2(2.35,2.55);
        float bulge = sqrt(max(0.,1.-dot(q,q)));
        if (vMapUv.x < 2./3. || vMapUv.y > .5)
          normal = normalize(normal + axis*bulge*.96);
      `)
      .replace('#include <lights_lambert_pars_fragment>', THREE.ShaderChunk.lights_lambert_pars_fragment.replace(
        'vec3 irradiance = dotNL * directLight.color;', `
        float cosine = dot(geometryNormal,directLight.direction);
        float scatter = pow(max(0.,-dot(geometryViewDir,directLight.direction)),4.);
        vec3 through = vec3(1.04,.93,.49)*max(0.,-cosine)*(.24+.67*scatter);
        vec3 irradiance = (max(0.,(cosine+.21)/1.21) + through)*directLight.color;`))
      // Suppress any paper-thin edge in the crown as it turns away.
      .replace('#include <alphatest_fragment>', `
        vec3 axis = normalize(cross(dFdx(vViewPosition),dFdy(vViewPosition)));
        float facing = dot(normalize(vViewPosition),axis);
        // Keep the top cap visible only from above, even on steep slopes.
        if (vMapUv.x > 2./3. && vMapUv.y < .5 && gl_FrontFacing) diffuseColor.a = 0.;
        // Leaf luminance breaks up the transition without screen noise.
        diffuseColor.a *= smoothstep(.21,.76,abs(facing) + min(.17,diffuseColor.g));
        #include <alphatest_fragment>
      `)
      .replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.rgb /= max(diffuseColor.a, .55);')
  }
  const mesh = new THREE.Mesh(geo, mat)
  mesh.castShadow = mesh.receiveShadow = true
  mesh.name = 'Garden and orchard canopies'
  return mesh
}
