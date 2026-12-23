import * as THREE from 'three'
import type { World } from './scene.ts'

// A compound leaf, a rosette and a solid patch for woody stems share one atlas.
function roseAtlas() {
  const canvas = document.createElement('canvas')
  canvas.width = 512
  canvas.height = 256
  const g = canvas.getContext('2d')!
  g.strokeStyle = '#a4a4a4'
  g.lineWidth = 5
  g.beginPath()
  g.moveTo(128, 256)
  g.lineTo(128, 82)
  g.stroke()
  for (let i = 0; i < 7; i++) {
    g.save()
    g.translate(128, 216 - Math.floor(i / 2) * 44)
    g.rotate(i === 6 ? 0 : (i % 2 ? 1 : -1) * (1.34 - i * .095))
    g.scale(1, i < 4 ? 1 : .78)
    for (const sign of [-1, 1]) {
      g.fillStyle = sign > 0 ? '#aaa' : '#f2f2f2'
      g.beginPath()
      g.moveTo(0, 0)
      g.bezierCurveTo(sign * 48, -22, sign * 22, -68, 0, -100)
      g.fill()
    }
    g.restore()
  }
  // Fold successive whorls towards the centre and leave the tips in light.
  for (let i = 0; i < 23; i++) {
    g.save()
    g.translate(384, 128)
    g.rotate(i * 2.4)
    const f = 1 - i * .037
    g.scale(f, f)
    g.fillStyle = i % 2 ? '#dfcfca' : '#f9eee8'
    g.beginPath()
    g.ellipse(0, -65, 66, 49, 0, 0, Math.PI * 2)
    g.fill()
    g.fillStyle = '#ba857d'
    g.beginPath()
    g.ellipse(0, -49, 59, 43, 0, 0, Math.PI * 2)
    g.fill()
    g.restore()
  }
  const map = new THREE.CanvasTexture(canvas)
  map.colorSpace = THREE.SRGBColorSpace
  return map
}

// Estimated planting. Each row gives the start and outward normal of a LoD2
// wall, distance along the blank pier, height, fan half-width and blossom tint.
const sites = [
  [-36.865, 79.602, .212, .977, 1.86, 2.45, .55, 0xcc5355], // green return
  [-38.949, 89.497, .142, -.990, 2.75, 3.32, .28, 0xffc7ad], // behind stone planter
  [-6.86, -28.32, .947, -.320, 2.44, 1.74, .66, 0xe9aa9f] // beside courtyard doors
]

export function vines(world: World): THREE.Object3D {
  const positions: number[] = [], colors: number[] = [], uv: number[] = [], indices: number[] = []
  let seed = 7521
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647
  type Point = [number, number, number] // along, height, outward
  for (const [x, z, nx, nz, offset, height, spread, tint] of sites) {
    const bx = x + nz * offset, bz = z - nx * offset
    const base = world.field.sample(bx, bz)
    function ribbon(a: Point, b: Point, half: number, tilt: number, color: THREE.Color, kind: 'wood' | 'leaf' | 'rose') {
      const first = positions.length / 3
      const angle = Math.atan2(b[0] - a[0], b[1] - a[1])
      for (const p of [a, b]) for (const sign of [-1, 1]) {
        const d = sign * half * Math.cos(tilt)
        const u = p[0] + d * Math.cos(angle), out = p[2] + sign * half * Math.sin(tilt)
        positions.push(bx + nz*u + nx*out, base + p[1] - d * Math.sin(angle), bz - nx*u + nz*out)
        color.clone().multiplyScalar(p === a ? .68 : 1.2).toArray(colors, colors.length)
        if (kind === 'wood') uv.push(.75, .5)
        else uv.push((kind === 'rose' ? .5 : 0) + (sign > 0 ? .5 : 0), p === a ? 0 : 1)
      }
      indices.push(first, first+1, first+2, first+2, first+1, first+3)
    }

    for (let cane = -2; cane <= 2; cane++) {
      const top = height * (1 - .12 * Math.abs(cane) - .08 * random())
      const steps = Math.ceil(top / .105)
      const phase = random() * Math.PI * 2
      let a: Point = [cane * .018, -.18, .092]
      for (let j = 0; j < steps; j++) {
        const t = (j + 1) / steps
        const reach = spread * cane * .5 * Math.sin(t * 1.9)
        const b: Point = [reach + .05*Math.sin(phase + 10*t), t * top, .115 + .026*Math.cos(8*t + phase)]
        ribbon(a, b, .013 - .008*t, 0, new THREE.Color(0x978964), 'wood')
        if (t > .14) {
          for (const sign of [-1, 1]) {
            const tip: Point = [b[0]+sign*(.08+.085*random()), b[1]+.04+.105*random(), b[2]+.06*random()]
            const green = new THREE.Color(0x365335).lerp(new THREE.Color(0x83934b), random() * t)
            ribbon(b, tip, .077, random() * 1.4 - .7, green, 'leaf')
          }
          if (j === steps-1 || (t > .5 && random() < .18)) {
            const size = .067 + .047 * random()
            const bud: Point = [b[0], b[1]+size, b[2]+.068]
            ribbon([b[0], b[1], b[2]+.055], bud, size/2, random() - .5, new THREE.Color(tint), 'rose')
          }
        }
        a = b
      }
    }
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  const mesh = new THREE.Mesh(geometry, new THREE.MeshLambertMaterial({
    map: roseAtlas(), vertexColors: true, side: THREE.DoubleSide, alphaTest: .38, alphaToCoverage: true
  }))
  mesh.name = 'Climbing roses'
  return mesh
}
