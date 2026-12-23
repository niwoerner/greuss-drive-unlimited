import { paintGroundCover, groundCover } from './groundCover.ts'
import * as THREE from 'three'
import { Vector3 } from 'three'
import type { Heightfield } from './world/heightfield.ts'
import { meshHeight, type terrainMesh } from './world/terrainMesh.ts'

// DOP20 crown centres adjusted to clear walls and streets. Heights and spread are
// estimates from shadows and the parked cars in the May 2025 WürzburgWiki views.
// x, z, height, crown radius (metres), summer colour. Optional pairs
// are offsets to nearby LoD2 walls, used to prune the wall side of the tree.
const trees = [
  [11.6, -35.1, 5.6, 1.9, 0x729541], [-7.7, -26.1, 5.2, 2, 0x749541, -0.65, -1.62],
  [-16.4, -23.3, 4.7, 1.7, 0x95ad4c, -0.35, -0.95], [-24.1, -12.5, 4.9, 1.8, 0x859e44, 0.47, 1.56],
  [15.1, -24.3, 9.6, 3.4, 0x96b644], [15.9, -19.1, 8.7, 3.5, 0x89ad3b],
  [1.4, -13.3, 7.4, 2.9, 0x8da83e], [-14.7, -7.1, 5.9, 2.3, 0x849936],
  [-19.8, 2.4, 6.4, 2.6, 0x8d9d49], [-13.3, 13.1, 5, 2, 0x729441],
  [25.5, 8.8, 7, 3.1, 0x72913d], [12.2, 14.4, 4.1, 1.5, 0x4a7336],
  [-34, 10.8, 10.5, 4.6, 0x668837], [-31, 5.8, 7.7, 3, 0x809c45],
  [-29.2, -34.6, 6.7, 2.4, 0x709340, 0.98, -0.37, -0.64, -1.96], [-28.6, -30.7, 5.5, 2, 0x95a840, 1.74, -0.65],
  [12.6, 42.8, 6.2, 2.7, 0x849c3c], [18.6, 37, 5.4, 2.1, 0x5d883c],
  [28.4, 35.3, 6.1, 2.5, 0x869d39], [31.4, 39.1, 6, 2.6, 0x739333],
  [-3.5, -62, 6.2, 2.5, 0x71943d], [33.1, -56, 8.2, 3.6, 0x5a8139],
  [-34, 22.4, 5.6, 2.2, 0x79923c, -1.65, 0.3],
  [-49.8, 48, 7.2, 3, 0x7f9b43, 1.38, -0.46], [66.5, 29.4, 7, 3.4, 0x6f873c]
]

function turfGrain(random: () => number) {
  // Short intersecting strokes at several scales, filtered by the texture mips.
  const mat = document.createElement('canvas')
  mat.width = mat.height = 256
  const grass = mat.getContext('2d')!
  grass.fillStyle = '#777'
  grass.fillRect(0, 0, 256, 256)
  for (let i = 0; i < 24000; i++) {
    const x = random() * 256, y = random() * 256
    const shade = Math.floor(20 + random() * 215)
    grass.strokeStyle = `rgb(${shade},${shade},${shade})`
    grass.lineWidth = 0.6 + random() * 1.2
    grass.beginPath()
    grass.moveTo(x, y)
    grass.lineTo(x + random() * 8 - 4, y + random() * 8 - 4)
    grass.stroke()
  }
  return grass
}

function turfTexture(mat: HTMLCanvasElement) {
  const turf = new THREE.CanvasTexture(mat)
  turf.wrapS = turf.wrapT = THREE.RepeatWrapping
  turf.anisotropy = 4
  return turf
}

export function vegetation(field: Heightfield, mesh: ReturnType<typeof terrainMesh>, terrain: THREE.MeshStandardMaterial) {
  let seed = 947
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647
  // The detailed planting is a fixed group around Kirchplatz. meshHeight
  // extrapolates outside the DGM, so remote worlds only need the street grain.
  const { x0, z0, cols, rows } = field.info
  if (x0 > -80 || x0 + cols < 128 || z0 > -72 || z0 + rows < 110) {
    return { group: new THREE.Group(), turf: turfTexture(turfGrain(random).canvas), roots: [] }
  }
  // Each spray grows from bottom centre. Leave transparent pockets between
  // groups of leaves. The outermost leaflets are lit more than the stem.
  const canvas = document.createElement('canvas')
  canvas.width = 768
  canvas.height = 512
  const ctx = canvas.getContext('2d')!
  for (let tile = 0; tile < 4; tile++) {
    ctx.save()
    ctx.translate(tile % 2 * 256, Math.floor(tile / 2) * 256)
    ctx.beginPath()
    ctx.rect(3, 3, 250, 253)
    ctx.clip()
    ctx.strokeStyle = '#937951'
    if (tile === 3) {
      // A clustered bloom with a short stalk and overlapping curled petals.
      ctx.lineWidth = 10
      ctx.strokeStyle = '#666243'
      ctx.beginPath()
      ctx.moveTo(128, 256)
      ctx.lineTo(128, 92)
      ctx.stroke()
      for (let n = 0; n < 6; n++) {
        const a = n * 2.4, r = n === 5 ? 0 : 64
        const x = 128 + r * Math.cos(a), y = 110 + r * .86 * Math.sin(a)
        for (let j = 0; j < 11; j++) {
          const phase = a + j * 2.4, f = 1 - .07 * j
          ctx.fillStyle = j % 3 === 0 ? '#daa8a2' : '#ffebdd'
          ctx.beginPath()
          ctx.ellipse(x + f*28*Math.cos(phase), y + f*28*Math.sin(phase), 22*f, 29*f, phase, 0, Math.PI*2)
          ctx.fill()
        }
        ctx.fillStyle = '#f4c77c'
        ctx.beginPath()
        ctx.arc(x, y, 7, 0, Math.PI*2)
        ctx.fill()
      }
    } else {
      for (let i = 0; i < 26; i++) {
        const offset = (random() - .5) * 208
        const x = 128 + offset, y = 22 + random() * 111 + Math.abs(offset) * .46
        const sx = 128 + offset * .16, sy = 230 - i % 6 * 9
        ctx.lineWidth = 1.65
        ctx.beginPath()
        ctx.moveTo(128, 256)
        ctx.lineTo(sx, sy)
        ctx.lineTo(x, y)
        ctx.stroke()
        const direction = Math.atan2(x - sx, sy - y)
        for (let j = 0; j < 27; j++) {
          const t = .19 + random() ** .68 * .81
          const length = (tile === 1 ? 11 : 9) + random() * 10
          const width = length * (tile === 2 ? .33 : .49)
          const light = 99 + t * 66 + random() * 94
          ctx.save()
          ctx.translate(sx + (x-sx)*t, sy + (y-sy)*t)
          ctx.rotate(direction + (j % 2 ? 1 : -1) * (.28 + random() * 1.92))
          for (const sign of [-1, 1]) {
            // Young shoots are warmer than mature foliage. Alternate the
            // bright half of the blade as the petiole rolls along the stem.
            const bright = (i + j) % 3 === 0 ? sign < 0 : sign > 0
            const value = Math.floor(light * (bright ? 1.10 : .74))
            ctx.fillStyle = `rgb(${value + t * 23 - 7},${value},${value + 27 - t*46})`
            ctx.beginPath()
            ctx.moveTo(0, 0)
            ctx.bezierCurveTo(sign*width, -length*.21, sign*width*.51, -length*.75, 0, -length)
            ctx.fill()
          }
          ctx.strokeStyle = 'rgba(255,244,172,.52)'
          ctx.lineWidth = .73
          ctx.beginPath()
          ctx.moveTo(0,0)
          ctx.lineTo(0,-length*.83)
          ctx.stroke()
          ctx.strokeStyle = '#937951'
          ctx.restore()
        }
      }
    }
    ctx.restore()
  }
  paintGroundCover(ctx)
  const map = new THREE.CanvasTexture(canvas)
  map.colorSpace = THREE.SRGBColorSpace
  map.anisotropy = 2
  seed = 817548255 // Keep the branching pattern independent of the leaf texture.
  const wood: number[] = [], bark: number[] = [], faces: number[] = [], grain: number[] = []
  const leaves: number[] = [], colors: number[] = [], uvs: number[] = [], cards: number[] = [], normals: number[] = []
  const up = new Vector3(0, 1, 0)
  // One shared ring at each bend prevents a cut across the bark. The
  // buttresses fade into the shaft, widening only just above the ground.
  function trunk(root: Vector3, fork: Vector3, axis: Vector3, width: number) {
    const start = wood.length / 3, sides = 14
    const phase = random() * Math.PI * 2
    const bend = new Vector3(Math.sin(phase), 0, Math.cos(phase))
    const sections = [
      [-.1, 1.84, .64, .02], [.03, 1.34, .51, .01], [.15, 1.09, .12, .16],
      [.36, 1, .06, .48], [.67, .92, .05, -.13], [.91, .86, .04, -.25],
      [1, .91, .08, 0], [1.1, .23, .01, 0]
    ]
    for (const [j, [t, radius, flare, lean]] of sections.entries()) {
      const centre = t > 1 ? axis : root.clone().lerp(fork, t).addScaledVector(bend, width * lean * 1.55)
      for (let i = 0; i < sides; i++) {
        const a = i * Math.PI * 2 / sides
        const ridge = .5 + .5 * Math.sin(phase + 5*a + .7*t)
        const r = width * (radius + flare * ridge + .06 * Math.sin(a*3+phase))
        wood.push(centre.x + r*Math.cos(a), centre.y, centre.z + r*Math.sin(a))
        const c = new THREE.Color(0xa19482).lerp(new THREE.Color(0x484639), Math.max(0, .66 - t*2))
        c.multiplyScalar(.60 + .61 * ridge).toArray(bark, bark.length)
        grain.push(Math.abs(i * 2 / sides - 1), centre.y * .73)
        if (!j) continue
        const l = start + (j-1)*sides + i, k = start + (j-1)*sides + (i+1)%sides
        faces.push(l, l+sides, k, k, l+sides, k+sides)
      }
    }
  }

  function limb(a: Vector3, b: Vector3, base: number, tip: number, sides: number, rings: number) {
    const start = wood.length / 3
    const axis = b.clone().sub(a).normalize()
    const rotation = new THREE.Quaternion().setFromUnitVectors(up, axis)
    // The tips carry shoots at interpolated points, so bend only the primary limbs.
    const bend = new Vector3(Math.sin(a.y * 12 + b.x), 0, Math.cos(a.x * 3 + b.z)).applyQuaternion(rotation)
    const mid = a.clone().lerp(b, 0.43).addScaledVector(bend, Math.min(base * 1.5, a.distanceTo(b) * 0.14))
    for (let i = 0; i < sides; i++) {
      const angle = i * Math.PI * 2 / sides
      const radial = new Vector3(Math.cos(angle), 0, Math.sin(angle)).applyQuaternion(rotation)
      const ridge = random()
      const c = new THREE.Color(0x9c8974).multiplyScalar(.62 + ridge * .58)
      a.clone().addScaledVector(axis, -base * 0.4).addScaledVector(radial, base * (0.94 + ridge * 0.16)).toArray(wood, wood.length)
      c.toArray(bark, bark.length)
      if (rings === 3) {
        mid.clone().addScaledVector(radial, (base + tip) * 0.45).toArray(wood, wood.length)
        c.multiplyScalar(1.12).toArray(bark, bark.length)
      }
      b.clone().addScaledVector(axis, tip * 0.45).addScaledVector(radial, tip).toArray(wood, wood.length)
      c.multiplyScalar(0.7).toArray(bark, bark.length)
      for (let r = 0; r < rings; r++) grain.push(Math.abs(i * 2 / sides - 1), a.y + r * a.distanceTo(b) / (rings - 1))
      for (let r = 0; r < rings - 1; r++) {
        const j = start + i * rings + r, k = start + (i + 1) % sides * rings + r
        faces.push(j, j + 1, k, k, j + 1, k + 1)
      }
    }
  }

  function spray(base: Vector3, direction: Vector3, size: number, color: THREE.Color, crownNormal?: Vector3, flower = false, fold = false) {
    const start = leaves.length / 3
    const width = crownNormal ? Math.min(size * (.42 + random() * .23), .62) : size * .53
    const side = new Vector3().crossVectors(direction, up).normalize().applyAxisAngle(direction, random() * Math.PI)
    const end = base.clone().addScaledVector(direction, size)
    const tile = flower ? 3 : crownNormal ? Math.floor(start / 4) % 2 : 2
    const u = (tile % 2) * .5, v = tile < 2 ? .5 : 0
    // On the trees nearest the square, cup both halves around the centre
    // stalk. The lower edge remains anchored exactly to its woody socket.
    const rib = new Vector3().crossVectors(direction, side)
    const count = fold ? 3 : 2
    for (const p of [base, end]) {
      const row = p === end ? 1 : 0
      for (let i = 0; i < count; i++) {
        const sign = 2 * i / (count-1) - 1
        const point = p.clone().addScaledVector(side, sign * width)
        if (fold && sign) {
          point.addScaledVector(rib, width * (.22 + .24*row))
          point.y -= row * size * .13
        }
        point.toArray(leaves, leaves.length)
        color.toArray(colors, colors.length)
        const normal = direction.clone().addScaledVector(side, sign * width / size).addScaledVector(up, row ? .85 : .2).normalize()
        if (crownNormal) normal.lerp(crownNormal, .68).normalize()
        normal.toArray(normals, normals.length)
        uvs.push((u + .25*(sign+1))*2/3, v + .5*row)
      }
      color.multiplyScalar(crownNormal ? 1.35 : 1.78)
    }
    for (let i = start; i < start + count - 1; i++) cards.push(i, i+1, i+count, i+count, i+1, i+count+1)
  }

  const roots: [number, number, number][] = []
  function tree([x, z, height, radius, tint, ...walls]: number[], branches = 12, sprays = 7) {
    const root = new Vector3(x, meshHeight(mesh, field, x, z), z)
    roots.push([x, z, radius])
    const woodStart = wood.length, leafStart = leaves.length
    const fold = Math.hypot(x - 5, z + 24) < 23
    const width = height * 0.0195
    const green = new THREE.Color(tint).lerp(new THREE.Color(0x426858), 0.41)
    const fork = root.clone().add(new Vector3(random() * 0.32 - 0.16, (walls.length ? 2.37 : 1.88) + random() * .46, random() * 0.32 - 0.16))
    const rise = height - fork.y + root.y
    const axis = fork.clone().add(new Vector3(random() - 0.5, rise * 0.81, random() - 0.5))
    const crown = fork.clone().lerp(axis, 0.56)
    trunk(root, fork, axis, width)
    const phase = random() * Math.PI * 2
    for (let i = 0; i < branches; i++) {
      const angle = phase + i * 2.4 + random() * 0.5, level = i / branches
      const dir = new Vector3(Math.cos(angle), 0, Math.sin(angle))
      const joint = fork.clone().lerp(axis, level * 0.87)
      // Shorter inner limbs rise towards the leader. Longer lateral
      // branches droop towards the eaves as their foliage gets heavier.
      const reach = radius * (0.49 + random() * 0.185) * Math.sqrt(1 - (level - 0.1) ** 2) * (.8 + .2 * Math.sin(Math.PI*level))
      const elbow = joint.clone().addScaledVector(dir, reach * 0.55).addScaledVector(up, rise * (0.11 + random() * 0.105))
      limb(joint, elbow, width * 0.45, width * 0.2, 5, 3)
      // Interior shoots grow on either side of the main fork, filling the
      // transition between the leader and the outlying leaf clusters.
      const saved = seed
      for (let j = -1; j <= 1; j += 2) {
        const base = joint.clone().lerp(elbow, .68 + j*.12)
        const direction = dir.clone().applyAxisAngle(up, j * 1.23).setY(.28 + level*.76).normalize()
        spray(base, direction, radius * (.26+.08*level), green.clone().multiplyScalar(.73), direction)
      }
      seed = saved
      for (let j = -1; j <= 1; j++) {
        const twig = dir.clone().applyAxisAngle(up, j * 0.86)
        const tip = elbow.clone().addScaledVector(twig, reach * 0.55).addScaledVector(up, rise * (random() * 0.18 + 0.09 - 0.19 * reach / radius))
        limb(elbow, tip, width * 0.22, 0.007, 3, 2)
        // Each spray starts on the wood. Mix upright, lateral and hanging tips.
        for (let k = 0; k < sprays; k++) {
          const base = elbow.clone().lerp(tip, 0.25 + random() * 0.75)
          const direction = twig.clone().applyAxisAngle(up, k * 2.4).setY(random() * 2.15 - .92 + .4 * level).normalize()
          const size = Math.min(1.04, radius * (.30 + random() * .14))
          // Interior shoots see less sky. Keep their colour cooler than the outer tips.
          const exposure = Math.min(1, base.distanceTo(crown) / radius * 0.72 + level * 0.5)
          const c = green.clone().lerp(new THREE.Color(0x375c4b), (1 - exposure) * 0.72)
          // Clusters ripen together, leaving patches of young yellow-green
          // tips rather than a constant wash of lime across the silhouette.
          const flush = .5 + .5*Math.sin(3.1*angle + j*1.72 + x)
          c.lerp(new THREE.Color(0xabb755), .29 * exposure * flush)
          c.multiplyScalar((.66 + exposure * .63) * (.79 + random() * .52))
          const outside = base.clone().addScaledVector(direction, size * .45).sub(crown).normalize()
          outside.y += .43
          spray(base, direction, size, c, outside.normalize(), false, fold)
          // Small shoots angle off the distal part of the same twig. They
          // break up the canopy edge when the supporting spray turns edge-on.
          if (fold && radius > 2.5 && k % 3 === 1) {
            const previous = seed
            const bud = base.clone().addScaledVector(direction, size * .53)
            const away = direction.clone().applyAxisAngle(up, k === 1 ? .81 : -.81)
            spray(bud, away, size * .54, green.clone(), outside)
            seed = previous
          }
        }
      }
    }
    // Bend the whole branch system towards the garden. Apply the same
    // continuous displacement to stems and shoots to keep their sockets joined.
    for (let j = 0; j < walls.length; j += 2) {
      const distance = Math.hypot(walls[j], walls[j+1])
      const nx = walls[j] / distance, nz = walls[j+1] / distance
      const limit = distance - .15
      function prune(points: number[], start: number) {
        for (let i = start; i < points.length; i += 3) {
          const d = (points[i] - x) * nx + (points[i+2] - z) * nz
          if (d <= 0) continue
          const excess = d - limit * Math.tanh(d / limit)
          points[i] -= nx * excess
          points[i+2] -= nz * excess
        }
      }
      prune(wood, woodStart)
      prune(leaves, leafStart)
    }
  }
  for (const site of trees) tree(site)

  seed = 175358
  // Low planting at the tree pits and along the edges of the church gardens.
  for (const [x, z, length, depth, height] of [
    [11.6, -35.1, 0.9, 0.9, 0.34], [-7.7, -26.1, 0.65, 0.65, 0.25],
    [15.1, -24, 2.3, 4, 0.54], [16.2, -20.2, 2, 4, 0.75], [1.4, -13.3, 1.4, 1.3, 0.42],
    [-13.4, -9.4, 2, 4, 0.62], [-16.5, -11.8, 1, 1, 1.2], [-14.4, -6.4, 1.8, 1.4, 0.75],
    [7, 17.2, 4.6, 1, 0.8], [15.3, 15.3, 4, 1.3, 1.2], [20.6, 13.4, 2.7, 1, 0.9]
  ]) {
    for (let i = 0; i < 55 * length * depth; i++) {
      const px = x + (random() - 0.5) * length, pz = z + (random() - 0.5) * depth
      const base = new Vector3(px, meshHeight(mesh, field, px, pz) - 0.03, pz)
      const direction = new Vector3(random() - 0.5, 0.6, random() - 0.5).normalize()
      const mound = 0.5 + 0.25 * (Math.cos(px * 4 + pz) + Math.sin(pz * 5 - px))
      const tint = new THREE.Color(0x38523d).lerp(new THREE.Color(0x768345), mound)
      spray(base, direction, height * (0.4 + 0.48 * mound + random() * 0.45), tint.multiplyScalar(0.58 + random()))
    }
  }
  const group = new THREE.Group()
  group.name = 'Village planting'

  // Frontages fitted to the gaps between the LoD2 walls and
  // the road. The first edge faces the street; depth runs to its right.
  // Start/end x,z, bed depth, masonry height, shrub height, foliage colour, optional bloom colour (0 = evergreen).
  const gardens = [
    [-43.4, 87.72, -39, 88.22, 0.76, 0.46, 1.55, 0x43602d],
    [-30.5, 87.85, -27.8, 87.45, 1.2, 0.56, 0.9, 0x54772e],
    [-17.3, 83.64, -17.85, 82.34, 1.4, 0.15, 1.73, 0x354d29],
    [-10.25, 77.52, -4.5, 73.2, 0.94, 1.35, 1.05, 0x66782c],
    [-11.4, 66.9, -20.16, 73.75, 1.13, 0.51, 1.82, 0x365521],
    // Hauptstraße side gardens. The setbacks leave the gates and passageways clear.
    [-31.3, 78.23, -32.88, 78.9, 0.72, 0.28, 0.75, 0x46602d, 0xe15d59],
    [-48.63, 78.31, -50.46, 78.16, 1.78, 0.4, 1.28, 0x335438, 0xe6e1ca],
    [-60.77, 85.88, -58.73, 86.38, 1.13, 0.51, 1.21, 0x69762e, 0xc379a0],
    [-72.14, 74.67, -75.34, 73.8, 1.29, 0.62, 1.63, 0x304f30, 0],
    // Würzburger Straße, from the bend at the church to the eastern courtyards.
    [55.64, 57.42, 54.91, 54.03, 1.52, 0.56, 1.54, 0x426135, 0xf0d4c7],
    [48.35, 72.6, 49.14, 75.69, 1.8, 0.48, 1.33, 0x4c6031, 0],
    [62.22, 85.84, 61.56, 83.1, 1.28, 0.52, 1.27, 0x305530, 0xecd596],
    [68.94, 96.56, 66.31, 97.14, 0.83, 0.26, 0.49, 0x556535, 0xbe6159],
    [73.9, 95.49, 71.8, 95.94, 0.84, 0.34, 0.85, 0x314d32, 0xe6c6bd],
    [78.17, 105.09, 80.4, 104.42, 1.4, 0.48, 1.37, 0x43532b, 0],
    [87.9, 92.4, 84.9, 93.07, 0.81, 0.36, 0.79, 0x495c36, 0xa57dc1],
    [93.1, 101.66, 94.53, 101.26, 1.04, 0.38, 1.65, 0x324824, 0xf3e7d4],
    [99.66, 89.88, 95.47, 90.67, 0.86, 0.56, 0.91, 0x486736, 0xe6b4c8],
    [104.42, 97.58, 107.75, 96.71, 1.35, 0.33, 1.33, 0x486526, 0xcc6581],
    [117.81, 95.25, 120.3, 94.71, 1.07, 0.51, 1.45, 0x405e39, 0]
  ]
  const wall = new THREE.InstancedMesh(new THREE.BoxGeometry(), new THREE.MeshLambertMaterial(), gardens.length * 5)
  const block = new THREE.Object3D()
  const oldSeed = seed
  seed = 43101
  let index = 0
  for (const [ax, az, bx, bz, depth, height, crown, tint, bloom] of gardens) {
    const length = Math.hypot(bx - ax, bz - az)
    const along = new Vector3(bx - ax, 0, bz - az).normalize()
    const inward = new Vector3(-along.z, 0, along.x)
    const start = new Vector3(ax, meshHeight(mesh, field, ax, az), az)
    const rise = meshHeight(mesh, field, bx, bz) - start.y
    block.rotation.set(0, -Math.atan2(along.z, along.x), Math.atan2(rise, length), 'YXZ')
    // Recess the soil below overhanging coping and close both returns.
    for (const [s, d, top, w, h, width, color] of [
      [0.5, 0.1, height - 0.07, length + 0.16, height + 0.27, 0.2, 0xb3a68e],
      [0.5, 0.1, height, length + 0.22, 0.075, 0.28, 0xc5bca9],
      [0, depth / 2 + 0.1, height - 0.07, 0.16, height + 0.3, depth - 0.2, 0xb3a68e],
      [1, depth / 2 + 0.1, height - 0.07, 0.16, height + 0.3, depth - 0.2, 0xb3a68e],
      [0.5, depth / 2 + 0.09, height - 0.06, length - 0.1, height + 0.2, depth - 0.18, 0x49382b]
    ]) {
      block.position.copy(start).addScaledVector(along, s * length).addScaledVector(inward, d)
      block.position.y += top - h / 2 + s * rise
      block.scale.set(w, h, width)
      block.updateMatrix()
      wall.setMatrixAt(index, block.matrix)
      wall.setColorAt(index++, new THREE.Color(color))
    }
    const bedStart = leaves.length
    // Fan shoots out from individual shrubs. Light each rounded crown as
    // a whole so neighbouring cards don't alternate between sun and shade.
    for (let s = 0; s < length;) {
      const span = Math.min(length - s, 0.68 + random() * 0.95)
      const peak = crown * (0.52 + random() * 0.49)
      const green = new THREE.Color(tint).lerp(new THREE.Color(0x88965a), 0.12 + random() * 0.42)
      const spread = .5 + .5 * Math.sin(ax + s * 3.8)
      const flowering = bloom === undefined ? random() < 0.58 : bloom !== 0
      const density = bloom === undefined ? 26 : 16
      for (let i = 0; i < span * density; i++) {
        const u = random() * 2 - 1, v = random() * 2 - 1
        const fringe = i % 4 === 0
        const t = (s + span * (0.5 + u * (fringe ? 0.48 : 0.32))) / length
        const d = fringe ? 0.26 : 0.2 + (depth - 0.24) * (0.54 + v * 0.32)
        const base = start.clone().addScaledVector(along, t * length).addScaledVector(inward, d)
        base.y += height - 0.09 + t * rise
        const outward = along.clone().multiplyScalar(u).addScaledVector(inward, fringe ? -1 : v)
        const normal = outward.clone().setY(1.4).normalize()
        const dir = outward.clone().multiplyScalar(fringe ? 0.54 : 0.16 + 0.18 * spread).setY(1).normalize()
        const size = fringe ? 0.24 + random() * 0.20 + .10 * spread : peak * (0.82 + random() * 0.36 - 0.21 * u * u)
        const color = fringe ? green.clone().lerp(new THREE.Color(0x959a6e), .32) : green.clone()
        spray(base, dir, size, color.clone().multiplyScalar(0.68 + random() * 0.38), normal)
        if (!fringe && i % 3 !== 0) {
          base.addScaledVector(dir, size * 0.65)
          const tip = outward.setY(0.18 + random() * 0.72).normalize()
          spray(base, tip, size * 0.48, color, normal)
          if (flowering && random() < (bloom ? 0.7 : 0.32)) {
            base.addScaledVector(tip, size * 0.22)
            spray(base, dir, 0.073 + random() * 0.054, new THREE.Color(bloom ?? 0xd76e89), normal, true)
          }
        }
      }
      s += span
    }
    // Low shoots soften the exposed soil at both ends of each planter.
    // Keep their seed local so the taller shrubs retain their branching.
    const save = seed
    for (const sign of [-1, 1]) {
      for (let k = 0; k < 3; k++) {
        const s = (sign < 0 ? 0 : length) - sign * (.18 + .19 * random())
        const base = start.clone().addScaledVector(along, s).addScaledVector(inward, .24 + .22 * random())
        base.y += height - .08 + rise * s / length
        const tip = along.clone().multiplyScalar(sign * .68).addScaledVector(inward, -.43 + .28*k).setY(.51).normalize()
        spray(base, tip, .29 + .14 * random(), new THREE.Color(0x687948))
      }
    }
    seed = save
    // Keep trailing shoots on the pavement side of the retaining wall.
    // In the rear corners the blue house meets the end of the planting.
    for (let i = bedStart; i < leaves.length; i += 3) {
      const d = (leaves[i]-ax)*inward.x + (leaves[i+2]-az)*inward.z
      if (d < .75 * depth) continue
      const u = (leaves[i]-ax)*along.x + (leaves[i+2]-az)*along.z
      const end = THREE.MathUtils.clamp(u, .3, length - .3)
      const excess = (u - end - .3 * Math.tanh((u - end)/.3)) * THREE.MathUtils.smoothstep(d / depth, .75, .94)
      leaves[i] -= excess * along.x
      leaves[i+2] -= excess * along.z
      const shift = d - depth * (.75 + .25 * Math.tanh(4*d/depth - 3))
      leaves[i] -= shift * inward.x
      leaves[i+2] -= shift * inward.z
    }
  }
  // Small yard trees in the deeper beds, with fewer forks than the square's
  // mature trees. Keep their random sequence separate from the turf and bark.
  seed = 6205
  tree([-49.46, 76.96, 4.5, 1.4, 0x79a248], 6, 5)
  tree([47.46, 74.4, 5.7, 2.2, 0x779544], 6, 5)
  tree([106.1, 98.42, 4.8, 1.75, 0x91a043], 6, 5)
  seed = oldSeed
  const verge = groundCover(gardens, (x,z) => meshHeight(mesh,field,x,z), leaves, colors, normals, uvs, cards)
  wall.castShadow = wall.receiveShadow = true
  group.add(wall)
  for (const [positions, shades, indices] of [[wood, bark, faces], [leaves, colors, cards]]) {
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(shades, 3))
    geometry.setIndex(indices)
    const material = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide })
    if (positions === leaves) {
      geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3))
      geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
      material.map = map
      material.alphaTest = 0.36
      material.alphaToCoverage = true
      material.onBeforeCompile = (shader) => {
        // Light the whole shoot from both sides. Undo dark fringes where the
        // mip filter averaged leaf colour with transparent black.
        shader.fragmentShader = shader.fragmentShader
          .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal *= faceDirection;')
          .replace('#include <map_fragment>', `
            vec3 flatNormal = normalize(cross(dFdx(vViewPosition), dFdy(vViewPosition)));
            float facing = abs(dot(flatNormal, normalize(vViewPosition)));
            diffuseColor *= texture2D(map, vMapUv, -0.45);
            diffuseColor.rgb /= max(diffuseColor.a, 0.45);
            diffuseColor.a *= smoothstep(0.14, 0.52, facing);`)
          .replace('#include <lights_fragment_end>', `
            #include <lights_fragment_end>
            reflectedLight.indirectDiffuse *= vec3(1.13,1.21,1.29);`)
          // Transmitted sunlight through the back of a leaf is warm, strongest
          // towards the sun, and attenuated by the same shadows as direct light.
          .replace('#include <lights_lambert_pars_fragment>', THREE.ShaderChunk.lights_lambert_pars_fragment.replace(
            'vec3 irradiance = dotNL * directLight.color;', `
            float cosine = dot(geometryNormal, directLight.direction);
            float back = max(0., -cosine);
            float wrapped = max(0., (cosine+.4)/1.4);
            float through = pow(max(0., -dot(geometryViewDir, directLight.direction)), 4.);
            // Soft reflected sky on the waxy outer surface, warm transmitted
            // light on the underside. Both vanish in direct shadow.
            float sheen = pow(max(0.,dot(reflect(-directLight.direction,geometryNormal),geometryViewDir)),9.);
            vec3 tint = vec3(1.16, .94, .46) * back * (.38 + .82 * through)
                       + vec3(.21,.18,.31) * sheen * max(cosine,0.);
            vec3 irradiance = (wrapped + tint) * directLight.color;`))
      }
    } else {
      geometry.computeVertexNormals()
      geometry.setAttribute('uv', new THREE.Float32BufferAttribute(grain, 2))
      // Build vertically split bark in the trunk's own frame. Draw the
      // shaded lip and its narrow highlight together so cracks have depth.
      const ridges = document.createElement('canvas')
      ridges.width = ridges.height = 256
      const g = ridges.getContext('2d')!
      g.fillStyle = '#b5aea2'
      g.fillRect(0, 0, 256, 256)
      const save = seed
      seed = 5491
      for (let i = 0; i < 3200; i++) {
        const x = random() * 256, y = random() * 256
        const span = (i < 300 ? 56 : 18) * random() + 4
        const width = (i < 300 ? 4.5 : 1.6) * random() + .5
        const bend = (random() - .5) * 6
        for (const start of y + span > 256 ? [y, y-256] : [y]) {
          for (const side of [-1, 1]) {
            const u = x + side * width * .42
            g.strokeStyle = side < 0 ? '#30291fa0' : '#fffcf6a0'
            g.lineWidth = side < 0 ? width : width * .64
            g.beginPath()
            g.moveTo(u, start)
            g.bezierCurveTo(u + bend, start + span*.27, u - bend, start + span*.78, u + bend, start + span)
            g.stroke()
          }
        }
      }
      seed = save
      material.map = new THREE.CanvasTexture(ridges)
      material.map.wrapT = THREE.RepeatWrapping
      material.color.multiplyScalar(1.48)
    }
    const obj = new THREE.Mesh(geometry, material)
    obj.castShadow = obj.receiveShadow = true
    group.add(obj)
  }

  const grass = turfGrain(random)
  // The street and stone shaders read only the red grain. Store diffuse
  // occlusion in green for the square and blue for the two garden strips.
  // Each strip occupies half the texture so narrow beds still span 2–3 texels.
  const pixels = grass.getImageData(0, 0, 256, 256)
  const data = pixels.data
  for (let i = 0; i < data.length; i += 4) data[i + 1] = data[i + 2] = 0
  function shade(x: number, z: number, radius: number, strength: number) {
    const garden = z >= 50, east = x >= 24
    const sx = garden ? 96 / 256 : 0.5, sz = garden ? 60 / 128 : 0.5
    const u = (x - (garden ? east ? 32 : -78 : -48)) / sx - 0.5
    const v = (z - (garden ? 50 : -72)) / sz - 0.5 + (garden && east ? 128 : 0)
    for (let j = Math.ceil(v - radius / sz); j <= v + radius / sz; j++) {
      for (let i = Math.ceil(u - radius / sx); i <= u + radius / sx; i++) {
        const distance = Math.hypot((u - i) * sx, (v - j) * sz)
        const k = ((255 - j) * 256 + i) * 4 + (garden ? 2 : 1)
        data[k] = Math.max(data[k], strength * 255 * (1 - THREE.MathUtils.smoothstep(distance, 0, radius)))
      }
    }
  }
  for (const [x, z, radius] of roots) {
    shade(x, z, radius * 1.15, 0.19)
    shade(x, z, 0.85, 0.65)
  }
  // Sample the bed footprint including both returns, following the same
  // axes as the stonework. Take the darkest contribution at overlaps.
  for (const [ax, az, bx, bz, depth, height] of gardens) {
    const length = Math.hypot(bx - ax, bz - az)
    const dx = (bx - ax) / length, dz = (bz - az) / length
    for (let s = 0; s <= length + 0.1; s += 0.2) {
      for (let d = 0; d <= depth + 0.1; d += 0.2) {
        shade(ax + dx * s - dz * d, az + dz * s + dx * d, 0.55 + height * 0.5, 0.52)
      }
    }
  }
  for (const [x,z,h] of verge) shade(x,z,.25+h,.36)
  grass.putImageData(pixels, 0, 0)
  const turf = turfTexture(grass.canvas)
  // paintStreets supplies turf and streetXZ. Bound the sample to each tile
  // because the same texture must wrap when used as repeating grass grain.
  terrain.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <aomap_fragment>', `
      #include <aomap_fragment>
      bool garden = streetXZ.y >= 50.;
      bool east = streetXZ.x >= 24.;
      vec2 uvPlant = garden ? (streetXZ - vec2(east ? 32. : -78.,50.)) / vec2(96.,60.)
                            : (streetXZ + vec2(48.,72.)) / 128.;
      if (all(lessThan(abs(uvPlant - .5), vec2(.5)))) {
        if (garden) uvPlant.y = .5 * uvPlant.y + (east ? .5 : 0.);
        vec2 shade = textureLod(turf,uvPlant,0.).gb;
        reflectedLight.indirectDiffuse *= 1. - (garden ? shade.y : shade.x);
      }`)
  }

  // Split each metre of limestone at a different point, sharing the turf's grain.
  wall.material.onBeforeCompile = (shader) => {
    shader.uniforms.grain = { value: turf }
    shader.vertexShader = 'varying vec3 stone;\n' + shader.vertexShader.replace('#include <begin_vertex>', `
      #include <begin_vertex>
      vec3 size = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
      vec3 p = (position - .5) * size;
      stone = vec3(abs(normal.x) > .5 ? p.z : p.x, abs(normal.y) > .5 ? p.z : p.y, size.y);`)
    shader.fragmentShader = 'varying vec3 stone; uniform sampler2D grain;\n' + shader.fragmentShader.replace('#include <color_fragment>', `
      #include <color_fragment>
      float grit = texture2D(grain, stone.xy * .63).r - .5;
      if (diffuseColor.r > .1) {
        bool cap = stone.z < .1;
        vec2 p = -stone.xy + .016 * grit;
        // Alternate deeper foundation stones with thinner courses.
        float band = mod(p.y, .38);
        float row = 2. * floor(p.y / .38) + step(.15, band);
        float top = band < .15 ? band : band - .15;
        float bottom = band < .15 ? .15 - band : .38 - band;
        float x = cap ? p.x / .8 : p.x + fract(row * .7549);
        float split = .32 + .36 * fract(52.982 * fract(floor(x) * .06711 + row * .005837));
        float end = min(fract(x), 1. - fract(x));
        float side = cap ? end * .8 : min(end, abs(fract(x) - split));
        float edge = cap ? side : min(side, min(top, bottom));
        float id = floor(x) * 2. + step(split, fract(x));
        float tone = fract((id + 3.17 * row + .41) * (id * .137 + .71));
        if (!cap) {
          diffuseColor.rgb *= mix(vec3(.63, .67, .72), vec3(1.32, 1.19, 1.03), tone);
          diffuseColor.rgb *= .65 + .35 * smoothstep(0., .085, p.y);
          diffuseColor.rgb *= 1. + .42 * (1. - smoothstep(.006, .022, top));
        }
        float aa = min(.04, .5 * max(fwidth(stone.x), fwidth(stone.y)));
        diffuseColor.rgb *= .46 + .54 * smoothstep(.003 - aa, .011 + aa, edge);
      }
      diffuseColor.rgb *= 1. + .75 * grit;`)
  }

  // Clipped bank along Kirchplatz and Birkenfelder Straße, then the two tree pits.
  // The short blades receive tree shadows but do not render into the sun map.
  const blades: number[] = [], shades: number[] = []
  for (let i = 0; i < 1350 + gardens.length * 18; i++) {
    let x = 8 + random() * 12.8, z = -21.43 - 0.362 * x
    if (i < 450) {
      x = 8 + random() * 10.4
      z = -21.43 - 0.362 * x + 0.04 + random() ** 2 * 0.64
    } else if (i < 750) {
      z = -27.4 + random() * 7.6
      x = 26.15 + 0.26 * z - 0.1 - random() ** 2 * 0.64
    } else if (i < 1150) {
      z += 0.45 + random() * 8
      if (x > 26.15 + 0.26 * z - 0.1 || z > -16.8) continue
    } else if (i < 1350) {
      const [cx, cz] = trees[i < 1280 ? 0 : 1]
      const radius = i < 1280 ? 0.59 : 0.39
      const angle = random() * Math.PI * 2, r = radius * (0.65 + random() * 0.35)
      x = cx + Math.cos(angle) * r
      z = cz + Math.sin(angle) * r
    } else {
      // Sparse weeds at soil joints in front of the masonry. Concentrate
      // tufts at the corners, not evenly across the paved walking surface.
      const [ax, az, bx, bz] = gardens[Math.floor((i - 1350) / 18)]
      const t = (i % 2 ? .11 : .89) + (random() - .5) * .19
      const gap = (.05 + random() * .07) / Math.hypot(bx - ax, bz - az)
      x = ax + t * (bx - ax) + gap * (bz - az)
      z = az + t * (bz - az) - gap * (bx - ax)
    }
    const y = meshHeight(mesh, field, x, z)
    const dry = .5 + .25 * (Math.cos(x * 2.4 - z) + Math.sin(z * 3.7 + x))
    const h = (0.05 + random() * 0.105) * (i < 1150 ? 1.3 - .65 * dry : i < 1350 ? 1.35 : .8)
    const green = new THREE.Color(0x536732).lerp(new THREE.Color(0xaca561), .62 * dry + .22 * random())
    for (let j = 0; j < 5; j++) {
      const a = random() * Math.PI * 2, dx = Math.cos(a), dz = Math.sin(a)
      const px = x + dx * 0.024, pz = z + dz * 0.024
      blades.push(
        px - dz * 0.009, y - 0.025, pz + dx * 0.009,
        px + dz * 0.009, y - 0.025, pz - dx * 0.009,
        px + dx * h * 0.52, y + h * (0.5 + random() * 0.5), pz + dz * h * 0.52
      )
      for (const f of [0.45, 0.45, 1.4]) shades.push(green.r * f, green.g * f, green.b * f)
    }
  }
  const grassGeo = new THREE.BufferGeometry()
  grassGeo.setAttribute('position', new THREE.Float32BufferAttribute(blades, 3))
  grassGeo.setAttribute('color', new THREE.Float32BufferAttribute(shades, 3))
  grassGeo.computeVertexNormals()
  const tufts = new THREE.Mesh(grassGeo, new THREE.MeshLambertMaterial({
    vertexColors: true, side: THREE.DoubleSide, emissive: 0x171b0d
  }))
  tufts.receiveShadow = true
  group.add(tufts)
  return { group, turf, roots }
}
