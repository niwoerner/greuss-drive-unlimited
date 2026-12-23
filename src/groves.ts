import * as THREE from 'three'
import type { World } from './scene.ts'

// Aerial colour suggests a canopy, not an individual surveyed tree. Keep the
// hand-planted centre and courtyards, road widths and all projected roofs clear.
function sites(world: World, random: () => number) {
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
  const photo = world.orthophoto.image as HTMLImageElement
  const canvas = document.createElement('canvas')
  canvas.width = photo.width
  canvas.height = photo.height
  const ctx = canvas.getContext('2d')!
  ctx.drawImage(photo, 0, 0)
  const rgb = ctx.getImageData(0, 0, photo.width, photo.height).data
  const candidates = []
  for (let r = 6; r < rows - 6; r += 2) for (let c = 6; c < cols - 6; c += 2) {
    if (blocked[r * cols + c]) continue
    const px = Math.floor((c + .5) * photo.width / cols), py = Math.floor((r + .5) * photo.height / rows)
    // Flat green fields lack the broken pattern of sky-lit and shaded leaves.
    let green = 0, dark = 0, bright = 0, warmth = 0
    for (let j = -4; j <= 4; j += 2) for (let i = -4; i <= 4; i += 2) {
      const k = ((py + j) * photo.width + px + i) * 4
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
  return chosen
}

// Three broadleaf profiles and a crown seen from above share one cutout atlas.
// Keep small gaps between sprays so the sky shows through at street height.
function canopy(random: () => number) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 1024
  // Batch on the CPU, then upload one finished texture to WebGL.
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  ctx.scale(2, 2)
  for (let tile = 0; tile < 4; tile++) {
    ctx.save()
    ctx.translate(tile % 2 * 256, Math.floor(tile / 2) * 256)
    ctx.beginPath()
    ctx.rect(5, 5, 246, 246)
    ctx.clip()
    const cap = tile === 3
    const sprays = []
    // Stagger the forks along a central leader. Broad orchard trees, high
    // oval crowns and low spreading trees each have their own branch habit.
    for (let i = 0; i < 19; i++) {
      const t = i / 19, side = i % 2 ? 1 : -1
      const angle = i * 2.4
      const width = tile === 1 ? 71 : 93
      const spread = Math.sqrt(1 - ((t - .38)*1.51) ** 2)
      const endpoint = (tile === 2 ? 177 : 154) - t * (tile === 2 ? 138 : 117)
      const x = 128 + (cap ? Math.cos(angle) * 86 : width * side * spread) * (.61 + .39 * random())
      const y = cap ? 128 + Math.sin(angle) * 84 : endpoint + random() * 15 - 8
      const fork = 205 - t * 119 + 8*Math.sin(i)
      if (!cap) {
        ctx.strokeStyle = '#5c5044'
        ctx.lineWidth = 2.5 - t
        ctx.beginPath()
        ctx.moveTo(128, fork)
        ctx.lineTo(128 + .29 * (x - 128), fork - 22)
        ctx.lineTo(x, y)
        ctx.stroke()
      }
      for (let j = 0; j < 6; j++) {
        const f = j === 0 ? 1 : random()
        const px = 128 + f * (x - 128) + (random() - .5) * 24
        const py = y + (cap ? (128 - y) * (1 - f) : 0) + (random() - .5) * 26
        const depth = Math.hypot((px - 128) / width, (py - 109) / 115)
        sprays.push({ x: px, y: py, depth, size: 12 + random() * 15 })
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
    for (const { x, y, depth, size } of sprays.sort((a,b) => b.depth - a.depth)) {
      const light = 1.09 - .19 * depth + random() * .35 - .0016 * y
      for (let j = 0; j < 173; j++) {
        const angle = random() * Math.PI * 2, r = Math.sqrt(random())
        const dx = Math.cos(angle) * r, dy = Math.sin(angle) * r
        const shade = light * (.67 + random() * .57 - .38 * dy)
        const tip = .5 - .5*dy
        ctx.fillStyle = `rgb(${(74+25*tip)*shade},${(107+10*tip)*shade},${(81-22*tip)*shade})`
        ctx.beginPath()
        ctx.ellipse(x + size * dx, y + size * dy, 2.18 - .52*r, 1.91 - .72*r, angle, 0, Math.PI * 2)
        ctx.fill()
      }
    }
    ctx.restore()
  }
  const map = new THREE.CanvasTexture(canvas)
  map.colorSpace = THREE.SRGBColorSpace
  return map
}

export function groves(world: World, roots: number[][]): THREE.Object3D {
  let seed = 3517
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647
  const positions: number[] = [], normals: number[] = [], colors: number[] = [], uv: number[] = [], indices: number[] = []
  for (const { x, y, z, radius, warmth, shade } of sites(world, random)) {
    roots.push([x,z,radius])
    const phase = random() * Math.PI, profile = Math.floor(random() * 3)
    const height = radius * ([2.1, 2.6, 1.75][profile] + .91 * random())
    // Preserve local differences in the photographed greens while allowing
    // the Three.js lights to supply the time-dependent highlights and shade.
    const tint = new THREE.Color().setRGB(.65, .88, 1.09)
      .lerp(new THREE.Color().setRGB(1.32, 1.11, .65), THREE.MathUtils.smoothstep(warmth, 6, 40))
      .multiplyScalar(1.07 + random() * .3 - .68 * shade)
    // Two crossing profiles plus a tilted crown to close the top in aerial
    // views. Outward normals soften the seam where the two profiles meet.
    for (let i = 0; i < 3; i++) {
      const start = positions.length / 3, cap = i === 2
      const angle = phase + (cap ? .78 : i * Math.PI / 2)
      const dx = Math.cos(angle), dz = Math.sin(angle)
      const tile = cap ? 3 : profile
      for (const v of [-1, 1]) for (const u of [-1, 1]) {
        const across = cap ? v * (profile === 1 ? .47 : .61) : (v+1)*.067
        const span = cap ? u * (profile === 1 ? .65 : .86) : u
        const rise = cap ? height * (.68 + .025 * v) : v < 0 ? -.38 : height * (1 - .058*i)
        positions.push(x + radius * (span*dx - across*dz), y + rise, z + radius * (span*dz + across*dx))
        new THREE.Vector3(u*dx - across*dz, cap ? 2 : v + .57, u*dz + across*dx).normalize().toArray(normals, normals.length)
        tint.clone().multiplyScalar(v < 0 ? (cap ? .73 : .44) : 1.07).toArray(colors, colors.length)
        uv.push((tile % 2 + (u+1)*.5)*.5, (1 - Math.floor(tile/2) + (v+1)*.5)*.5)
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
  const mat = new THREE.MeshLambertMaterial({
    map: canopy(random), vertexColors: true, side: THREE.DoubleSide, alphaTest: .35, alphaToCoverage: true
  })
  mat.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader
      // Round each profile towards the viewer. Retain the original outward
      // normals on the rim, trunk and overhead cap. This avoids a hard split
      // in lighting along the centre of each pair of crossed crowns.
      .replace('#include <normal_fragment_begin>', `
        #include <normal_fragment_begin>
        normal *= faceDirection;
        vec2 q = (fract(2.*vMapUv)-vec2(.5,.57))*vec2(2.35,2.55);
        float bulge = sqrt(max(0.,1.-dot(q,q)));
        if (vMapUv.x < .5 || vMapUv.y > .5)
          normal = normalize(normal + axis*bulge*.96);
      `)
      .replace('#include <lights_lambert_pars_fragment>', THREE.ShaderChunk.lights_lambert_pars_fragment.replace(
        'vec3 irradiance = dotNL * directLight.color;', `
        float cosine = dot(geometryNormal,directLight.direction);
        float scatter = pow(max(0.,-dot(geometryViewDir,directLight.direction)),4.);
        vec3 through = vec3(1.04,.93,.49)*max(0.,-cosine)*(.17+.46*scatter);
        vec3 irradiance = (max(0.,(cosine+.21)/1.21) + through)*directLight.color;`))
      // Suppress any paper-thin edge in the crown as it turns away.
      .replace('#include <alphatest_fragment>', `
        vec3 axis = normalize(cross(dFdx(vViewPosition),dFdy(vViewPosition)));
        float facing = dot(normalize(vViewPosition),axis);
        // Keep the top cap visible only from above, even on steep slopes.
        if (vMapUv.x > .5 && vMapUv.y < .5 && gl_FrontFacing) diffuseColor.a = 0.;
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
