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
    let green = 0, dark = 0, bright = 0
    for (let j = -4; j <= 4; j += 2) for (let i = -4; i <= 4; i += 2) {
      const k = ((py + j) * photo.width + px + i) * 4
      const g = rgb[k+1]
      if (g - rgb[k] < 11 || g - rgb[k+2] < 14) continue
      green++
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
    candidates.push({ x: x0+c, y: field.at(c,r), z: z0+r, radius, score })
  }
  const chosen: typeof candidates = []
  for (const site of candidates.sort((a,b) => b.score - a.score)) {
    if (chosen.some(p => (p.x-site.x)**2 + (p.z-site.z)**2 < (.85*(p.radius+site.radius))**2)) continue
    chosen.push(site)
    if (chosen.length === 650) break
  }
  return chosen
}

// Three broadleaf profiles and a crown seen from above share one cutout atlas.
// Keep small gaps between sprays so the sky shows through at street height.
function canopy(random: () => number) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 512
  const ctx = canvas.getContext('2d')!
  for (let tile = 0; tile < 4; tile++) {
    ctx.save()
    ctx.translate(tile % 2 * 256, Math.floor(tile / 2) * 256)
    ctx.beginPath()
    ctx.rect(5, 5, 246, 246)
    ctx.clip()
    const cap = tile === 3, centre = cap ? 128 : 92 + tile * 7
    const sprays = []
    for (let i = 0; i < 80; i++) {
      const angle = random() * Math.PI * 2, t = Math.sqrt(random())
      const x = 128 + 96 * t * Math.cos(angle)
      const y = centre + (cap ? 95 : centre - 24) * t * Math.sin(angle)
      sprays.push({ x, y, depth: t, size: 15 + random() * 15 })
      if (cap) continue
      ctx.strokeStyle = '#584633'
      ctx.lineWidth = 1 + random() * 2
      ctx.beginPath()
      ctx.moveTo(128, 183)
      ctx.quadraticCurveTo(128 + .28 * (x-128), y + 26, x, y)
      ctx.stroke()
    }
    if (!cap) {
      ctx.fillStyle = '#715b43'
      ctx.beginPath()
      ctx.moveTo(121, 251)
      ctx.lineTo(127, 114)
      ctx.lineTo(132, 170)
      ctx.lineTo(135, 251)
      ctx.fill()
    }
    for (const { x, y, depth, size } of sprays.sort((a,b) => b.depth - a.depth)) {
      const light = 1.22 - .52 * depth + random() * .33 - .0015 * y
      for (let j = 0; j < 140; j++) {
        const angle = random() * Math.PI * 2, r = Math.sqrt(random())
        const dx = Math.cos(angle) * r, dy = Math.sin(angle) * r
        const shade = light * (.72 + random() * .45 - .22 * dy)
        ctx.fillStyle = `rgb(${109*shade},${142*shade},${67*shade})`
        ctx.beginPath()
        ctx.ellipse(x + size * dx, y + size * dy, 3.8 - r, 3.5 - 2*r, angle, 0, Math.PI * 2)
        ctx.fill()
      }
    }
    ctx.restore()
  }
  const map = new THREE.CanvasTexture(canvas)
  map.colorSpace = THREE.SRGBColorSpace
  return map
}

export function groves(world: World): THREE.Object3D {
  let seed = 3517
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647
  const positions: number[] = [], normals: number[] = [], colors: number[] = [], uv: number[] = [], indices: number[] = []
  for (const { x, y, z, radius } of sites(world, random)) {
    const height = radius * (2.03 + .94 * random())
    const tint = new THREE.Color().setRGB(.62 + random() * .56, .78 + random() * .43, .73 + random() * .56)
    const phase = random() * Math.PI, profile = Math.floor(random() * 3)
    // Two crossing profiles plus a tilted crown to close the top in aerial
    // views. Outward normals soften the seam where the two profiles meet.
    for (let i = 0; i < 3; i++) {
      const start = positions.length / 3, cap = i === 2
      const angle = phase + i * Math.PI / 2
      const dx = Math.cos(angle), dz = Math.sin(angle)
      const tile = cap ? 3 : (profile + i) % 3
      for (const v of [-1, 1]) for (const u of [-1, 1]) {
        const across = cap ? v * .86 : 0
        const rise = cap ? height * (.7 + .075 * v) : v < 0 ? -.38 : height
        positions.push(x + radius * (u*dx - across*dz), y + rise, z + radius * (u*dz + across*dx))
        new THREE.Vector3(u*dx - across*dz, cap ? 2 : v + .57, u*dz + across*dx).normalize().toArray(normals, normals.length)
        tint.clone().multiplyScalar(cap ? 1 : v < 0 ? .43 : 1.28).toArray(colors, colors.length)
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
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal *= faceDirection;')
      .replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.rgb /= max(diffuseColor.a, .45);')
  }
  const mesh = new THREE.Mesh(geo, mat)
  mesh.castShadow = mesh.receiveShadow = true
  mesh.name = 'Garden and orchard canopies'
  return mesh
}
