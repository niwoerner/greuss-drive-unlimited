// Grounds of St. Bartholomäus: retaining walls, stairs, railings, terrace paving and furniture.
// Wall lines and levels come from the breaks in DGM1; shapes and finishes from photos (docs/EXPERIMENTS.md
// lists which parts are measured and which are inferred). Foliage, roads and houses live elsewhere.
import * as THREE from 'three'
import type { Heightfield } from './world/heightfield.ts'
import { terrainStride } from './world/terrainMesh.ts'

type P2 = [number, number]

// Centre lines [x, z] in game metres. `top` is the coping height at the first and last point.
const thickness = 0.5
const walls: { line: P2[]; top: [number, number]; coping: number; depth?: number }[] = [
  { line: [[-4.41, 14.99], [2.75, 29.6], [3.85, 29.35]], top: [13.85, 13.65], coping: 0x8a5546 }, // west, along Kirchplatz
  { line: [[-1.85, 13.64], [-4.41, 14.99]], top: [13.85, 13.85], coping: 0x8a5546 }, // cheek of the west stair
  { line: [[20.2, -18.1], [21.9, -17.1], [23.2, -14.2], [24.9, -9.7], [26.4, -5.2], [27.5, -0.5], [28.6, 4.5], [29.45, 9], [29.65, 10.75]], top: [14.6, 13.15], coping: 0x8b7b6c }, // east, Birkenfelder Straße
  { line: [[29.8, 12.55], [30.2, 14.6]], top: [13.1, 13.05], coping: 0x8b7b6c },
  { line: [[29.7, 13.85], [18.3, 14], [17.3, 15], [17.2, 19.3]], top: [13.0, 12.95], coping: 0x8b7b6c }, // sunken court
  { line: [[30.2, 10.9], [26.2, 10.9]], top: [13.15, 13.15], coping: 0x8b7b6c, depth: 0.36 }, // cheeks of the east stair
  { line: [[30.2, 12.4], [26.2, 12.4]], top: [13.15, 13.15], coping: 0x8b7b6c, depth: 0.36 },
  { line: [[-18.45, -14.15], [-19.05, -13.85], [-16.7, -5.3]], top: [15.25, 14.45], coping: 0xb8a994 }, // planting bed on the square
  { line: [[-6.75, -5.75], [-4.5, -5.95]], top: [14.45, 14.45], coping: 0xb8a994 }
]

// Where the ground breaks. These run on past the masonry, through stair openings and around corners.
const breaks: P2[][] = [
  [[-11.2, 2.1], [-5.45, 12.8], [-4.3, 14.75], [-4.16, 15.5], [2.75, 29.6], [3.7, 29.1], [10.35, 27.7]],
  [...walls[2].line, [29.8, 12.55], [30.2, 14.6], [31, 17.5]],
  walls[4].line
]

// Flights: foot of the first riser at the middle, unit direction going up, width, risers, tread, foot and head levels,
// and how far the ground is cut away beside the steps (inside the adjoining wall).
const flights: { x: number; z: number; dir: P2; width: number; risers: number; tread: number; foot: number; head: number; cut: number }[] = [
  { x: -5.42, z: 14.06, dir: [0.884, -0.467], width: 2.25, risers: 9, tread: 0.32, foot: 11.74, head: 13.3, cut: 0.4 },
  { x: 30.35, z: 11.65, dir: [-1, 0], width: 1.15, risers: 17, tread: 0.25, foot: 9.93, head: 12.88, cut: 0.2 },
  { x: -9.1, z: -5.1, dir: [0, -1], width: 4.2, risers: 3, tread: 0.34, foot: 13.72, head: 14.2, cut: 0.1 }
]

// Sett paving: the terrace south of the church, then the church side of the square and the west forecourt.
// The square stays 3.7 m off the Kirchplatz centreline, clear of the driving lane from the street pass.
const terrace: P2[] = [
  [-3.2, 12.0], [16.45, 1.6], [18.6, 5.2], [21.2, 7.3], [23.4, 6.3], [24.2, 9.2], [26.2, 11.0], [26.2, 12.2], [26.2, 13.5], [20.2, 13.6], [19.4, 12.2], [17.6, 10],
  [14.8, 10.9], [11, 10.5], [6.9, 11.7], [6, 14], [6.2, 20.6], [4.9, 20.8], [4.6, 17.6], [3.1, 13.2], [0.8, 12.7], [-1.7, 13.4], [-2.3, 13.7]
]
const bedEdge: P2[] = [[-18.9, -13.9], [-13.5, -14.2], [-12.2, -11], [-11.9, -8], [-12.3, -6.3]]
const pavings: P2[][] = [
  terrace,
  [[-18.5, -15.8], ...bedEdge, [-12.6, 0], [-11.5, 1.8], [10.5, -10], [9.3, -12.5], [10.8, -14], [8, -16.5], [7.5, -24.3], [4.5, -23.2], [-9.1, -18.8]],
  [[-18.5, -15.8], [-20.6, -15.1], [-19.9, -10], [-18.6, -3], [-16.6, 3], [-14.5, 8], [-12.5, 13], [-10.8, 17], [-9.2, 21.6], [-1.3, 21.6], [-4.3, 15.4], [-4.9, 14.95], [-5.95, 13.05], [-5.75, 12.85],
    [-11.5, 1.8], [-12.6, 0], [-12.3, -6.3], [-16.6, -5.1], [-18.9, -13.9]]
]

// Tileable value noise in [-1, 1], period 256.
const table = Float32Array.from({ length: 65536 }, (_, i) => {
  const s = Math.sin(i * 12.9898 + 78.233) * 43758.5453
  return (s - Math.floor(s)) * 2 - 1
})
function noise(x: number, y: number) {
  const i = Math.floor(x), j = Math.floor(y)
  let u = x - i, v = y - j
  u *= u * (3 - 2 * u)
  v *= v * (3 - 2 * v)
  const at = (a: number, b: number) => table[((j + b) & 255) * 256 + ((i + a) & 255)]
  return (at(0, 0) * (1 - u) + at(1, 0) * u) * (1 - v) + (at(0, 1) * (1 - u) + at(1, 1) * u) * v
}

type Stone = [x: number, y: number, w: number, h: number]

// Bakes stones (pixel rectangles that tile a w x h image) to colour and normal maps with recessed joints.
function bakeStones(w: number, h: number, stones: Stone[], palette: number[], joint: number, mortar: number, relief: number, sediment = false) {
  const color = new Uint8Array(w * h * 4), normal = new Uint8Array(w * h * 4), height = new Float32Array(w * h)
  const c = new THREE.Color(), m = new THREE.Color(mortar)
  const srgb = Uint8Array.from({ length: 1024 }, (_, i) => Math.round(new THREE.Color(i / 1023, 0, 0).convertLinearToSRGB().r * 255))
  const base = palette.map((p) => new THREE.Color(p))
  stones.forEach(([sx, sy, sw, sh], id) => {
    const r = (k: number) => (table[(id * 7 + k * 911) & 65535] + 1) / 2
    c.copy(base[Math.floor(r(1) * base.length)]).multiplyScalar(0.84 + 0.32 * r(2))
    const tiltX = (r(3) - 0.5) * 0.5, tiltY = (r(4) - 0.5) * 0.5
    for (let y = sy; y < sy + sh; y++)
      for (let x = sx; x < sx + sw; x++) {
        const px = x % w, py = y % h, k = py * w + px
        const coarse = noise((px * 8 * 4) / 256, (py * 8 * 4) / 256), fine = noise(px / 2, py / 2)
        // Rounded corners and a wandering edge keep the joints from looking ruled.
        const ex = Math.min(x - sx, sx + sw - 1 - x), ey = Math.min(y - sy, sy + sh - 1 - y)
        const corner = joint * 3
        const inset = ex < corner && ey < corner ? corner - Math.hypot(corner - ex, corner - ey) : Math.min(ex, ey)
        const face = joint ? THREE.MathUtils.smoothstep(inset + coarse * joint * 0.9, joint * 0.4, joint * 1.8) : 1
        height[k] = face * (1 + tiltX * ((x - sx) / sw - 0.5) + tiltY * ((y - sy) / sh - 0.5)) + 0.22 * coarse + 0.1 * fine
        // Sedimentary streaks and chipped faces on the retaining walls.
        const strata = sediment ? noise(px / 32, py / 4 + coarse) * 0.16 + noise(px / 16, py / 16) * 0.17 : 0
        height[k] += strata * 0.6
        const shade = 1 + 0.13 * coarse + 0.12 * fine + strata, dirt = 0.74 + 0.26 * face
        color[k * 4] = srgb[Math.min(1023, Math.max(0, (m.r + (c.r * shade - m.r) * face) * dirt * 1023)) | 0]
        color[k * 4 + 1] = srgb[Math.min(1023, Math.max(0, (m.g + (c.g * shade - m.g) * face) * dirt * 1023)) | 0]
        color[k * 4 + 2] = srgb[Math.min(1023, Math.max(0, (m.b + (c.b * shade - m.b) * face) * dirt * 1023)) | 0]
        color[k * 4 + 3] = 255
      }
  })
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const dx = (height[y * w + ((x + 1) % w)] - height[y * w + ((x + w - 1) % w)]) * relief
      const dy = (height[((y + 1) % h) * w + x] - height[((y + h - 1) % h) * w + x]) * relief
      const l = 127.5 / Math.hypot(dx, dy, 1)
      const k = (y * w + x) * 4
      normal[k] = 127.5 - dx * l
      normal[k + 1] = 127.5 - dy * l
      normal[k + 2] = 127.5 + l
      normal[k + 3] = 255
    }
  const [map, normalMap] = [color, normal].map((data) => {
    const t = new THREE.DataTexture(data, w, h)
    t.wrapS = t.wrapT = THREE.RepeatWrapping
    t.magFilter = THREE.LinearFilter
    t.minFilter = THREE.LinearMipmapLinearFilter
    t.generateMipmaps = true
    t.anisotropy = 4
    t.needsUpdate = true
    return t
  })
  map.colorSpace = THREE.SRGBColorSpace
  return { map, normalMap }
}

// Irregular, roughly coursed rubble. Stones bridge pairs of courses and the
// smaller infill offsets the bed joints, with no fractional stones at the seam.
function rubble(width: number, height: number) {
  const stones: Stone[] = []
  let k = 17
  const next = (base: number, range: number) => base + Math.floor((table[k++] + 1) * 0.5 * range)
  for (let y = 0; y < height; ) {
    const pitch = Math.min(next(80, 38), height - y)
    const h = height - y - pitch < 70 ? height - y : pitch
    const start = next(0, width)
    const course = (x: number, y: number, w: number, h: number) => {
      while (w > 0) {
        const length = next(54, 84), size = w - length < 46 ? w : length
        stones.push([start + x, y, size, h])
        x += size
        w -= size
      }
    }
    for (let x = 0; x < width; ) {
      const span = next(225, 286)
      const w = width - x - span < 160 ? width - x : span
      const split = next(Math.round(h * 0.38), Math.round(h * 0.25))
      const bridge = w > 210 && next(0, 4) === 0 ? next(74, 56) : 0
      if (bridge) stones.push([start + x, y, bridge, h])
      course(x + bridge, y, w - bridge, split)
      course(x + bridge, y + split, w - bridge, h - split)
      x += w
    }
    y += h
  }
  return stones
}

const inside = (x: number, z: number, polygon: P2[]) => {
  let odd = false
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [ax, az] = polygon[i], [bx, bz] = polygon[j]
    if (az > z !== bz > z && x < ((bx - ax) * (z - az)) / (bz - az) + ax) odd = !odd
  }
  return odd
}

// Position in a flight's own frame: distance up the run and sideways from its middle.
const onFlight = (f: (typeof flights)[number], x: number, z: number) => [
  (x - f.x) * f.dir[0] + (z - f.z) * f.dir[1], -(x - f.x) * f.dir[1] + (z - f.z) * f.dir[0]]

// Ground with a clean break at each retaining wall. DGM1 smears the break over one to two metres, so close
// to a wall take the level from 2 m away on the same side. Under stairs, stay below the steps.
function groundHeight(field: Heightfield, x: number, z: number) {
  for (const f of flights) {
    const [run, side] = onFlight(f, x, z), length = f.risers * f.tread
    if (run > 0.12 && run < length && Math.abs(side) < f.width / 2 + f.cut) return f.foot + ((f.head - f.foot) * run) / length - 0.3
  }
  let best = 2, sx = x, sz = z
  for (const line of breaks)
    for (let i = 1; i < line.length; i++) {
      const [ax, az] = line[i - 1], dx = line[i][0] - ax, dz = line[i][1] - az, l = Math.hypot(dx, dz)
      const t = ((x - ax) * dx + (z - az) * dz) / l
      if ((i === 1 && t < 0) || (i === line.length - 1 && t > l)) continue
      const k = Math.min(l, Math.max(0, t)) / l, ox = x - ax - dx * k, oz = z - az - dz * k, d = Math.hypot(ox, oz)
      if (d >= best || d < 1e-6) continue
      best = d
      sx = x + (ox / d) * (2 - d)
      sz = z + (oz / d) * (2 - d)
    }
  return field.sample(sx, sz)
}

// Replaces the 2 m terrain cells around walls, stairs and paving by 25 cm ones, in place and with the same
// material. Edges shared with untouched cells keep the original line, so no cracks open.
function refineTerrain(field: Heightfield, geometry: THREE.BufferGeometry) {
  const { cols, rows, x0, z0 } = field.info
  const nc = Math.floor((cols - 1) / terrainStride) + 1, nr = Math.floor((rows - 1) / terrainStride) + 1
  const old = geometry.getAttribute('position'), oldNormal = geometry.getAttribute('normal'), oldUv = geometry.getAttribute('uv')
  const near = (x: number, z: number) =>
    breaks.some((line) => line.slice(1).some(([bx, bz], i) => {
      const [ax, az] = line[i], dx = bx - ax, dz = bz - az
      const t = THREE.MathUtils.clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz), 0, 1)
      return Math.hypot(x - ax - t * dx, z - az - t * dz) < 3.6
    })) ||
    flights.some((f) => {
      const [run, side] = onFlight(f, x, z)
      return run > -2 && run < f.risers * f.tread + 2 && Math.abs(side) < f.width / 2 + 2
    }) ||
    pavings.some((p) => [-1, 0, 1].some((i) => [-1, 0, 1].some((j) => inside(x + i, z + j, p))))
  // Cells that the paving hides completely are dropped instead of refined.
  const hidden = (x: number, z: number) => pavings.some((p) => [-1, -0.5, 0, 0.5, 1].every((i) => [-1, -0.5, 0, 0.5, 1].every((j) => inside(x + i, z + j, p))))
  const cells = new Set<number>(), covered = new Set<number>()
  for (let r = 0; r < nr - 1; r++)
    for (let c = 0; c < nc - 1; c++) {
      const x = x0 + (c + 0.5) * terrainStride, z = z0 + (r + 0.5) * terrainStride
      if (x < -25 || x > 40 || z < -27 || z > 40 || !near(x, z)) continue
      cells.add(r * nc + c)
      if (hidden(x, z)) covered.add(r * nc + c)
    }

  const n = 8, step = terrainStride / n
  // The full village contains millions of terrain indices. Keep them in
  // typed storage and copy uninterrupted runs between refined cells.
  const extra = cells.size - covered.size
  const vertices = old.count + extra * (n + 1) ** 2
  const position = new Float32Array(vertices * 3), normal = new Float32Array(vertices * 3)
  const uv = new Float32Array(vertices * 2)
  position.set(old.array)
  normal.set(oldNormal.array)
  uv.set(oldUv.array)
  const source = geometry.index!.array
  const index = new Uint32Array(source.length + 6 * (extra * n * n - cells.size))
  let start = 0, out = 0, vertex = old.count
  // Set insertion order is row-major, as is the source index buffer.
  for (const cell of cells) {
    const stop = 6 * (cell - Math.floor(cell / nc))
    index.set(source.subarray(start,stop), out)
    out += stop - start
    start = stop + 6
  }
  index.set(source.subarray(start),out)
  out += source.length - start
  for (const cell of cells) {
    if (covered.has(cell)) continue
    const r = Math.floor(cell / nc), c = cell % nc, first = vertex
    const corner = (i: number, j: number) => old.getY((r + j) * nc + c + i)
    for (let j = 0; j <= n; j++)
      for (let i = 0; i <= n; i++) {
        const x = x0 + c * terrainStride + i * step, z = z0 + r * terrainStride + j * step
        // The one, two or four cells that share this vertex.
        const shared = [i === 0 ? -1 : 0, i === n ? 1 : 0].flatMap((a) => [j === 0 ? -nc : 0, j === n ? nc : 0].map((b) => cell + a + b))
        const s = i / n, t = j / n
        const y = shared.every((k) => cells.has(k))
          ? groundHeight(field, x, z)
          : (corner(0, 0) * (1 - s) + corner(1, 0) * s) * (1 - t) + (corner(0, 1) * (1 - s) + corner(1, 1) * s) * t
        const [gx, gz] = field.slope(x, z), flat = groundHeight(field, x, z) === field.sample(x, z)
        const l = flat ? Math.hypot(gx, 1, gz) : 1
        position.set([x,y,z], vertex * 3)
        normal.set([flat ? -gx / l : 0, 1 / l, flat ? -gz / l : 0], vertex * 3)
        uv.set([(x - x0 + 0.5) / cols, 1 - (z - z0 + 0.5) / rows], vertex * 2)
        vertex++
      }
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        const a = first + j * (n + 1) + i, d = a + n + 1
        index.set([a, d, d + 1, a, d + 1, a + 1], out)
        out += 6
      }
  }
  geometry.setAttribute('position', new THREE.BufferAttribute(position, 3))
  geometry.setAttribute('normal', new THREE.BufferAttribute(normal, 3))
  geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
  geometry.setIndex(new THREE.BufferAttribute(index, 1))
}

type Part = { position: number[]; normal: number[]; uv: number[]; color: number[] }

export function churchGrounds(field: Heightfield, terrain: THREE.BufferGeometry) {
  refineTerrain(field, terrain)
  const ground = (x: number, z: number) => groundHeight(field, x, z)
  const wallEdges: number[] = []
  const masonry: Part = { position: [], normal: [], uv: [], color: [] }
  const stone: Part = { position: [], normal: [], uv: [], color: [] }
  const metal: Part = { position: [], normal: [], uv: [], color: [] }
  const paving: Part = { position: [], normal: [], uv: [], color: [] }
  const c = new THREE.Color(), v = new THREE.Vector3(), n = new THREE.Vector3(), frame = new THREE.Matrix4(), normalMatrix = new THREE.Matrix3()

  // Adds a geometry with texture coordinates in metres, projected along each face's main local axis.
  const add = (part: Part, source: THREE.BufferGeometry, color: number, matrix: THREE.Matrix4) => {
    const geo = source.index ? source.toNonIndexed() : source
    const p = geo.getAttribute('position'), q = geo.getAttribute('normal')
    const shift = part.position.length * 0.137
    c.set(color)
    normalMatrix.getNormalMatrix(matrix)
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i)
      n.fromBufferAttribute(q, i)
      const [ax, ay, az] = [Math.abs(n.x), Math.abs(n.y), Math.abs(n.z)]
      if (ay > ax && ay > az) part.uv.push(v.x + shift, v.z)
      else if (ax > az) part.uv.push(v.z + shift, v.y)
      else part.uv.push(v.x + shift, v.y)
      v.applyMatrix4(matrix)
      n.applyMatrix3(normalMatrix).normalize()
      part.position.push(v.x, v.y, v.z)
      part.normal.push(n.x, n.y, n.z)
      part.color.push(c.r, c.g, c.b)
    }
  }
  // Local frame at a point: +x along (dx, dz), +y up, +z to the right of it.
  const at = (x: number, y: number, z: number, dx = 1, dz = 0) => {
    const l = Math.hypot(dx, dz)
    return new THREE.Matrix4().set(dx / l, 0, -dz / l, x, 0, 1, 0, y, dz / l, 0, dx / l, z, 0, 0, 0, 1)
  }
  const box = (part: Part, color: number, m: THREE.Matrix4, x: number, y: number, z: number, w: number, h: number, d: number) =>
    add(part, new THREE.BoxGeometry(w, h, d), color, frame.makeTranslation(x, y, z).premultiply(m))
  // Straight bar between two local points; four sides read as flat steel, eight as tube.
  const bar = (part: Part, color: number, m: THREE.Matrix4, a: number[], b: number[], radius: number, sides = 4) => {
    const from = new THREE.Vector3(...a), to = new THREE.Vector3(...b), length = from.distanceTo(to)
    const turn = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), to.clone().sub(from).normalize())
    const geo = new THREE.CylinderGeometry(radius, radius, length, sides, 1)
    if (sides === 4) geo.rotateY(Math.PI / 4)
    add(part, geo, color, new THREE.Matrix4().compose(from.add(to).multiplyScalar(0.5), turn, new THREE.Vector3(1, 1, 1)).premultiply(m))
  }

  // ---------- Walls: rubble faces, then coping slabs of about 1.2 m with open joints.
  for (const { line, top, coping, depth = thickness } of walls) {
    const lengths = line.slice(1).map(([x, z], i) => Math.hypot(x - line[i][0], z - line[i][1]))
    const total = lengths.reduce((s, l) => s + l, 0)
    const normals = lengths.map((l, i) => [-(line[i + 1][1] - line[i][1]) / l, (line[i + 1][0] - line[i][0]) / l])
    let s = 0
    // Outline points on both faces, with the distance along the wall.
    const rows = line.map(([x, z], i) => {
      if (i) s += lengths[i - 1]
      const a = normals[Math.max(0, i - 1)], b = normals[Math.min(normals.length - 1, i)], k = depth / 2 / (1 + a[0] * b[0] + a[1] * b[1])
      const [ox, oz] = [(a[0] + b[0]) * k, (a[1] + b[1]) * k]
      return { s, y: top[0] + ((top[1] - top[0]) * s) / total, faces: [[x + ox, z + oz], [x - ox, z - oz]] }
    })
    const quad = (a: number[], b: number[], ya: number, yb: number, sa: number, sb: number) => {
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]), pieces = Math.max(1, Math.round(l / 1.5))
      const point = (t: number) => {
        const x = a[0] + (b[0] - a[0]) * t, z = a[1] + (b[1] - a[1]) * t
        return { x, z, u: sa + (sb - sa) * t, hi: ya + (yb - ya) * t, lo: Math.min(ground(x, z), field.sample(x, z)) - 0.6 }
      }
      for (let i = 0; i < pieces; i++) {
        const p = point(i / pieces), q = point((i + 1) / pieces)
        for (const [e, hi] of [[p, 0], [q, 0], [q, 1], [p, 0], [q, 1], [p, 1]] as const) {
          const y = hi ? e.hi : e.lo
          masonry.position.push(e.x, y, e.z)
          masonry.normal.push(-(b[1] - a[1]) / l, 0, (b[0] - a[0]) / l)
          masonry.uv.push(e.u, y)
          wallEdges.push(y - e.lo - 0.6, e.hi - y)
          masonry.color.push(1, 1, 1)
        }
      }
    }
    for (let i = 1; i < rows.length; i++) {
      const [p, q] = [rows[i - 1], rows[i]]
      quad(p.faces[0], q.faces[0], p.y, q.y, p.s, q.s)
      quad(q.faces[1], p.faces[1], q.y, p.y, -q.s, -p.s)
      const l = lengths[i - 1], slabs = Math.max(1, Math.round(l / 1.2)), pitch = Math.atan2(q.y - p.y, l)
      for (let k = 0; k < slabs; k++) {
        const t = (k + 0.5) / slabs
        const m = at(line[i - 1][0] + (line[i][0] - line[i - 1][0]) * t, p.y + (q.y - p.y) * t + 0.045, line[i - 1][1] + (line[i][1] - line[i - 1][1]) * t,
          line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]).multiply(new THREE.Matrix4().makeRotationZ(pitch))
        box(stone, new THREE.Color(coping).multiplyScalar(0.94 + 0.12 * table[k + i * 31] ** 2).getHex(), m, 0, 0, 0, l / slabs - 0.008, 0.09, depth + 0.12)
      }
    }
    const last = rows[rows.length - 1]
    quad(rows[0].faces[1], rows[0].faces[0], rows[0].y, rows[0].y, -depth, 0)
    quad(last.faces[0], last.faces[1], last.y, last.y, last.s, last.s + depth)
  }

  // ---------- Stairs: solid block steps with a slight nosing.
  for (const f of flights) {
    const rise = (f.head - f.foot) / f.risers
    const m = at(f.x, f.foot, f.z, f.dir[0], f.dir[1])
    for (let i = 0; i < f.risers; i++) {
      const worn = [0x7d7468, 0x857b6e, 0x776e63][i % 3]
      box(stone, worn, m, (i + 0.5) * f.tread + 0.1, (i + 1) * rise - 0.2, 0, f.tread + 0.2, 0.4 - 0.045, f.width)
      // Split the tread into broad slabs. The worn nosing slightly overhangs its riser.
      const pieces = Math.max(1, Math.round(f.width / 1.05)), width = f.width / pieces
      for (let j = 0; j < pieces; j++) {
        const shade = 1.06 + 0.12 * table[i * 16 + j]
        box(stone, new THREE.Color(worn).multiplyScalar(shade).getHex(), m, (i + 0.5) * f.tread - 0.015,
          (i + 1) * rise - 0.022, (j + 0.5) * width - f.width / 2, f.tread + 0.03, 0.045, width - 0.008)
      }
    }
  }

  // LoD2 walls stop above the true street level at the gable and at the garage south of the west wall.
  box(stone, 0x8d8474, at(-11.53, 0, 1.75, 0.464, 0.886), 6.3, 11.7, -0.06, 12.58, 0.9, 0.3)
  box(stone, 0x6f665c, at(3.73, 0, 29.6, 0.979, -0.202), 3.45, 9.7, -0.16, 6.9, 1.3, 0.3)
  // The nave wall stops at 12.63 m too. Carry its rendered base down beside the west stair.
  box(stone, 0xcabfa8, at(-5.69, 0, 12.89, 0.884, -0.467), 1.6, 12.1, -0.11, 3.2, 1.3, 0.24)

  // ---------- East railing: red sandstone posts every 2.4 m, two steel panels per bay with a ring in the cross.
  const iron = 0x25282c, sandstone = 0x9c6656
  const { line: east, top: eastTop } = walls[2]
  const curve = new THREE.CurvePath<THREE.Vector2>()
  for (let i = 1; i < east.length; i++) curve.add(new THREE.LineCurve(new THREE.Vector2(...east[i - 1]), new THREE.Vector2(...east[i])))
  const bays = Math.round(curve.getLength() / 2.4)
  const posts = Array.from({ length: bays + 1 }, (_, i) => {
    const t = Math.min(0.996, Math.max(0.004, i / bays)), p = curve.getPointAt(t)
    return { x: p.x, z: p.y, y: eastTop[0] + (eastTop[1] - eastTop[0]) * t + 0.09 }
  })
  const ring = new THREE.TorusGeometry(0.085, 0.011, 4, 12)
  posts.forEach((p, i) => {
    const q = posts[Math.min(bays, i + 1)], o = posts[Math.max(0, i - 1)]
    const m = at(p.x, p.y, p.z, q.x - o.x, q.z - o.z)
    // Seat the level post base inside the sloped coping on both sides.
    box(stone, 0x877967, m, 0, 0.062, 0, 0.34, 0.196, 0.34)
    box(stone, 0x875546, m, 0, 0.19, 0, 0.31, 0.06, 0.31)
    box(stone, sandstone, m, 0, 0.44, 0, 0.27, 0.56, 0.27)
    box(stone, sandstone, m, 0, 0.745, 0, 0.33, 0.05, 0.33)
    box(stone, 0x86604f, m, 0, 0.8, 0, 0.4, 0.06, 0.4)
    add(stone, new THREE.CylinderGeometry(0.1, 0.27, 0.05, 4, 1).rotateY(Math.PI / 4), 0x86604f, at(p.x, p.y + 0.855, p.z, q.x - o.x, q.z - o.z))
    if (i === bays) return
    // Shear each bay with the coping so its uprights stay plumb.
    const l = Math.hypot(q.x - p.x, q.z - p.z)
    const bay = at(p.x, p.y, p.z, q.x - p.x, q.z - p.z).multiply(new THREE.Matrix4().set(1, 0, 0, 0, (q.y - p.y) / l, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1))
    for (const x of [l / 2 - 0.03, l / 2 + 0.03]) bar(metal, iron, bay, [x, 0, 0], [x, 0.8, 0], 0.017)
    for (const [x0, x1] of [[0.2, l / 2 - 0.09], [l / 2 + 0.09, l - 0.2]]) {
      const w = x1 - x0, y0 = 0.09, h = 0.67, cx = x0 + w / 2, cy = y0 + h / 2
      const spot = (s: number, t: number) => [cx + (s * w) / 2, cy + (t * h) / 2, 0]
      for (const k of [1, 0.6]) {
        const corners = [spot(-k, -k), spot(k, -k), spot(k, k), spot(-k, k)]
        corners.forEach((a, j) => bar(metal, iron, bay, a, corners[(j + 1) % 4], k === 1 ? 0.016 : 0.011))
      }
      const gap = 0.085 / Math.hypot(w / 2, h / 2)
      for (const [s, t] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) bar(metal, iron, bay, spot(s, t), spot(s * gap, t * gap), 0.012)
      add(metal, ring, iron, new THREE.Matrix4().makeTranslation(cx, cy, 0).premultiply(bay))
      for (const y of [cy - 0.2, cy + 0.2]) {
        bar(metal, iron, bay, [x0 < 1 ? 0.13 : l - 0.13, y, 0], [x0 < 1 ? x0 : x1, y, 0], 0.014)
        bar(metal, iron, bay, [x0 < 1 ? x1 : l / 2 + 0.03, y, 0], [x0 < 1 ? l / 2 - 0.03 : x0, y, 0], 0.012)
      }
    }
  })

  // ---------- Handrails: on the nave wall beside the west stair, freestanding at the north steps and the east stair.
  const steel = 0x6d7276
  for (const [f, side, wallMounted] of [[flights[0], -0.95, true], [flights[1], 0.45, false], [flights[2], 2, false]] as const) {
    const m = at(f.x, f.foot, f.z, f.dir[0], f.dir[1]), run = f.risers * f.tread, up = f.head - f.foot
    const y = (x: number) => (up * Math.min(run, Math.max(0, x))) / run
    bar(metal, steel, m, [-0.1, 0.92, side], [run, up + 0.92, side], 0.022, 8)
    bar(metal, steel, m, [run, up + 0.92, side], [run + 0.35, up + 0.92, side], 0.022, 8)
    for (const x of [0.15, run / 2, run - 0.05]) {
      if (wallMounted) bar(metal, steel, m, [x, y(x) + 0.9, side], [x, y(x) + 0.84, side - 0.12], 0.009)
      else bar(metal, steel, m, [x, y(x), side], [x, y(x) + 0.92, side], 0.02, 8)
    }
  }

  // Contact on the paving, using soft distance falloff from actual church edges,
  // retaining walls and furniture. Bake once on the half-metre paving vertices.
  const contacts: number[][] = []
  const contact = (line: number[][], width: number, strength: number) => {
    for (let i = 1; i < line.length; i++) {
      const [x, z] = line[i - 1], dx = line[i][0] - x, dz = line[i][1] - z
      contacts.push([x, z, dx, dz, 1 / (dx * dx + dz * dz), width, strength])
    }
  }
  contact([[-5.69, 12.89], [-11.53, 1.75], [10.61, -10.05]], 0.02, 0.63)
  contact([[-5.69, 12.89], [16.45, 1.19], [18.74, 5.43], [23.3, 2.16]], 0.02, 0.63)
  for (const { line, depth = thickness } of walls) contact(line, depth / 2, 0.5)
  contact([[4.08, -6.58], [3.73, -7.21], [0.61, -5.51], [0.935, -4.909]], 0.04, 0.48)
  contact(bedEdge, 0.06, 0.22)
  contact(terrace.slice(9), 0.06, 0.22)
  contact([[-14.3, -9.1], [-14.9, -7.4]], 0.12, 0.3)
  contact([[-4.8, -9.8], [-4.6, -9.8]], 0.18, 0.65)
  const occlusion = (x: number, z: number) => {
    let shade = 0
    for (const [ax, az, dx, dz, inv, width, strength] of contacts) {
      const u = x - ax, v = z - az
      if (Math.abs(u) > Math.abs(dx) + 1.5 || Math.abs(v) > Math.abs(dz) + 1.5) continue
      const t = THREE.MathUtils.clamp((u * dx + v * dz) * inv, 0, 1)
      const d2 = (u - t * dx) ** 2 + (v - t * dz) ** 2
      if (d2 < 2) shade = Math.max(shade, strength / (1 + 12 * Math.max(0, Math.sqrt(d2) - width) ** 2))
    }
    return 1 - shade
  }
  // ---------- Paving, clipped to half-metre cells so it follows the ground.
  const clip = (points: P2[], axis: 0 | 1, limit: number, sign: 1 | -1) => points.flatMap((p, i) => {
    const q = points[(i + 1) % points.length], a = (p[axis] - limit) * sign, b = (q[axis] - limit) * sign
    const cut: P2 = [p[0] + ((q[0] - p[0]) * a) / (a - b), p[1] + ((q[1] - p[1]) * a) / (a - b)]
    return a >= 0 ? (b >= 0 ? [p] : [p, cut]) : b >= 0 ? [cut] : []
  })
  for (const outline of pavings) for (let x = -21; x < 27; x += 0.5) {
    const column = clip(clip(outline, 0, x, 1), 0, x + 0.5, -1)
    for (let z = -25; z < 22 && column.length; z += 0.5) {
      const piece = clip(clip(column, 1, z, 1), 1, z + 0.5, -1)
      if (piece.length < 3) continue
      for (const tri of THREE.ShapeUtils.triangulateShape(piece.map((p) => new THREE.Vector2(...p)), [])) {
        const [a, b, d] = tri.map((i) => piece[i])
        const turn = (b[0] - a[0]) * (d[1] - a[1]) - (b[1] - a[1]) * (d[0] - a[0])
        for (const [px, pz] of turn > 0 ? [a, d, b] : [a, b, d]) {
          const [gx, gz] = field.slope(px, pz)
          paving.position.push(px, ground(px, pz) + 0.045, pz)
          paving.normal.push(-gx, 1, -gz)
          // Courses run along the nave wall.
          paving.uv.push(px * 0.884 - pz * 0.467, px * 0.467 + pz * 0.884)
          const shade = occlusion(px, pz) * (0.95 + 0.13 * noise(px * 0.65, pz * 0.65) + 0.08 * noise(px, pz))
          paving.color.push(shade, shade, shade)
        }
      }
    }
  }
  // Sandstone edging where the paving meets lawn and planting.
  for (const edge of [terrace.slice(9), bedEdge]) for (let i = 1; i < edge.length; i++) {
    const [a, b] = [edge[i - 1], edge[i]], l = Math.hypot(b[0] - a[0], b[1] - a[1]), pieces = Math.ceil(l / 0.9)
    for (let k = 0; k < pieces; k++) {
      const t = (k + 0.5) / pieces, x = a[0] + (b[0] - a[0]) * t, z = a[1] + (b[1] - a[1]) * t
      box(stone, 0x94836f, at(x, ground(x, z), z, b[0] - a[0], b[1] - a[1]), 0, 0, 0, l / pieces - 0.01, 0.13, 0.1)
    }
  }

  // ---------- Notice board on the west wall and glazed case beside the north door.
  const westWall = at(-3.55, 0, 16.75, 0.44, 0.898)
  box(metal, 0x8a5a2c, westWall, 0, 12.72, thickness / 2 + 0.05, 1.2, 0.95, 0.08)
  for (const [x, y, w, h] of [[0, 13.21, 1.3, 0.05], [0, 12.23, 1.3, 0.05], [-0.625, 12.72, 0.05, 0.98], [0.625, 12.72, 0.05, 0.98]]) box(metal, 0x5a3a20, westWall, x, y, thickness / 2 + 0.07, w, h, 0.12)
  box(metal, 0x3c6fae, westWall, 0.2, 12.95, thickness / 2 + 0.095, 0.12, 0.18, 0.004)
  const naveNorth = at(-8.55, 0, 0.16, -0.8825, 0.4704)
  box(metal, 0xc9ccce, naveNorth, 0, 15.0, 0.06, 0.95, 1.2, 0.1)
  box(metal, 0xe9e7de, naveNorth, 0, 15.0, 0.115, 0.83, 1.08, 0.01)

  // Small layered notices with coloured headers and irregular lines of print.
  const notice = (m: THREE.Matrix4, x: number, y: number, z: number, w: number, h: number, ink: number) => {
    box(metal, 0xe9e6d9, m, x, y, z, w, h, 0.006)
    box(metal, ink, m, x, y + h * 0.33, z + 0.004, w * 0.86, h * 0.14, 0.002)
    for (let i = 0; i < 7; i++) {
      const length = w * (0.69 + table[i + 6] * 0.14)
      box(metal, 0x837f76, m, x - w * 0.4 + length / 2, y + h * (0.14 - 0.08 * i), z + 0.004, length, h * 0.024, 0.002)
    }
  }
  notice(westWall, -0.35, 12.85, thickness / 2 + 0.095, 0.21, 0.3, 0x7d4740)
  notice(westWall, -0.08, 12.8, thickness / 2 + 0.095, 0.26, 0.42, 0x536673)
  notice(westWall, 0.29, 12.6, thickness / 2 + 0.095, 0.36, 0.22, 0x616d4b)
  notice(naveNorth, -0.18, 15.18, 0.126, 0.31, 0.49, 0x345268)
  notice(naveNorth, 0.18, 15.24, 0.126, 0.28, 0.36, 0x98482c)
  notice(naveNorth, 0.1, 14.72, 0.126, 0.47, 0.35, 0x65705d)

  // ---------- 1779 crucifix against the south nave wall: scrolled pedestal, sandstone cross, metal hood.
  const naveSouth = [14.25 * 0.884 - 5.69, 12.89 - 14.25 * 0.467]
  const cross = at(naveSouth[0] + 0.467 * 0.38, ground(naveSouth[0] + 0.3, naveSouth[1] + 0.6), naveSouth[1] + 0.884 * 0.38, 0.884, -0.467)
  const red = 0xb07a68, pale = 0xc08e7c
  for (const [y, w, h, d] of [[0.06, 1.3, 0.14, 0.62], [0.17, 1.2, 0.08, 0.56], [0.86, 0.86, 0.06, 0.46], [0.94, 0.96, 0.1, 0.5]]) box(stone, red, cross, 0, y, 0, w, h, d)
  const scroll = new THREE.Shape([[-0.58, 0], [0.58, 0], [0.6, 0.14], [0.52, 0.3], [0.42, 0.46], [0.4, 0.64], [-0.4, 0.64], [-0.42, 0.46], [-0.52, 0.3], [-0.6, 0.14]].map((p) => new THREE.Vector2(...(p as P2))))
  add(stone, new THREE.ExtrudeGeometry(scroll, { depth: 0.42, bevelEnabled: true, bevelSize: 0.02, bevelThickness: 0.02, bevelSegments: 1 }), red, new THREE.Matrix4().makeTranslation(0, 0.2, -0.21).premultiply(cross))
  add(stone, new THREE.SphereGeometry(1, 16, 8), pale, new THREE.Matrix4().makeScale(0.3, 0.17, 0.02).setPosition(0, 0.5, 0.225).premultiply(cross))
  box(stone, red, cross, 0, 2.4, 0, 0.2, 2.85, 0.14)
  box(stone, red, cross, 0, 3.24, 0, 1.26, 0.2, 0.14)
  // Corpus: torso, loincloth, head and limbs as tapered solids.
  const limb = (part: Part, color: number, m: THREE.Matrix4, a: number[], b: number[], r0: number, r1: number) => {
    const from = new THREE.Vector3(...a), to = new THREE.Vector3(...b)
    const turn = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), to.clone().sub(from).normalize())
    add(part, new THREE.CylinderGeometry(r1, r0, from.distanceTo(to), 8, 3), color, new THREE.Matrix4().compose(from.clone().add(to).multiplyScalar(0.5), turn, new THREE.Vector3(1, 1, 1)).premultiply(m))
    add(part, new THREE.SphereGeometry(r1, 8, 6), color, new THREE.Matrix4().makeTranslation(to.x, to.y, to.z).premultiply(m))
  }
  limb(stone, pale, cross, [0, 2.62, 0.14], [0, 3.02, 0.17], 0.09, 0.12)
  limb(stone, red, cross, [0, 2.46, 0.15], [0, 2.68, 0.15], 0.12, 0.1)
  add(stone, new THREE.SphereGeometry(0.085, 10, 8), pale, new THREE.Matrix4().makeTranslation(0.03, 3.24, 0.2).premultiply(cross))
  for (const s of [-1, 1]) {
    limb(stone, pale, cross, [s * 0.1, 3.05, 0.16], [s * 0.54, 3.27, 0.11], 0.045, 0.028)
    limb(stone, pale, cross, [s * 0.05, 2.5, 0.16], [s * 0.035, 2.16, 0.2], 0.06, 0.045)
    limb(stone, pale, cross, [s * 0.035, 2.16, 0.2], [s * 0.015, 1.8, 0.13], 0.045, 0.03)
  }
  add(metal, new THREE.CylinderGeometry(0.68, 0.68, 0.36, 20, 1, true, -Math.PI / 2, Math.PI).rotateX(-Math.PI / 2), 0x4d5a52, new THREE.Matrix4().makeTranslation(0, 3.18, 0.06).premultiply(cross))
  for (const s of [-1, 1]) {
    box(stone, 0x8f897f, cross, s * 1.25, 0.16, 0.1, 0.85, 0.32, 0.36)
    box(stone, 0x3d3228, cross, s * 1.25, 0.3, 0.1, 0.75, 0.06, 0.26)
  }

  // ---------- War memorial on the lawn: slate-grey stele with an open arched head.
  const memorial = at(8.5, ground(8.5, 17.4), 17.4, 0.884, -0.467), slate = 0x55585c
  box(stone, 0x77736d, memorial, 0, 0.06, 0, 1.5, 0.24, 1.3)
  box(stone, slate, memorial, 0, 1.45, 0, 0.84, 2.6, 0.66)
  const arch = new THREE.Shape([new THREE.Vector2(-0.5, 0), new THREE.Vector2(0.5, 0), new THREE.Vector2(0.5, 0.7)])
  arch.absarc(0, 0.7, 0.5, 0, Math.PI, false)
  const hole = new THREE.Path([new THREE.Vector2(-0.3, 0.08), new THREE.Vector2(-0.3, 0.7)])
  hole.absarc(0, 0.7, 0.3, Math.PI, 0, true)
  hole.lineTo(0.3, 0.08)
  arch.holes.push(hole)
  add(stone, new THREE.ExtrudeGeometry(arch, { depth: 0.7, bevelEnabled: false, curveSegments: 10 }), slate, new THREE.Matrix4().makeScale(0.8, 1, 0.86).setPosition(0, 2.75, -0.3).premultiply(memorial))
  add(metal, new THREE.CylinderGeometry(0.07, 0.19, 0.34, 12), 0x4a4433, new THREE.Matrix4().makeTranslation(0, 3.3, 0).premultiply(memorial))

  // ---------- Square north of the church: tree-of-life column, bronze figure, benches, lanterns, flagpoles.
  const column = at(-4.7, ground(-4.7, -9.8), -9.8, 0.8, 0.6), limestone = 0xcfc6b4
  box(stone, limestone, column, 0, 0.7, 0, 0.42, 1.5, 0.42)
  const carved = new THREE.CylinderGeometry(0.3, 0.25, 1.05, 24, 20).toNonIndexed()
  const cp = carved.getAttribute('position')
  for (let i = 0; i < cp.count; i++) {
    v.fromBufferAttribute(cp, i)
    const r = Math.hypot(v.x, v.z), a = Math.atan2(v.z, v.x)
    if (r > 0.01) v.multiply(n.set(1 + 0.2 * noise(a * 3 + 20, v.y * 7), 1, 1 + 0.2 * noise(a * 3 + 20, v.y * 7)))
    cp.setXYZ(i, v.x, v.y, v.z)
  }
  carved.computeVertexNormals()
  add(stone, carved, limestone, new THREE.Matrix4().makeTranslation(0, 1.95, 0).premultiply(column))
  for (const s of [-1, 0, 1]) limb(stone, limestone, column, [s * 0.12, 0.55, 0.21], [s * 0.12, 0.92, 0.21], 0.06, 0.045)
  limb(stone, limestone, column, [0, 2.45, 0], [0, 2.98, 0], 0.17, 0.11)
  limb(stone, limestone, column, [0, 2.98, 0], [0, 3.13, 0.02], 0.09, 0.09)
  limb(stone, limestone, column, [-0.13, 2.92, 0], [0.04, 2.76, 0.14], 0.05, 0.04)
  limb(stone, limestone, column, [0.13, 2.92, 0], [-0.02, 2.8, 0.14], 0.05, 0.04)

  const boy = at(-14, ground(-14, -11.4), -11.4, 0.57, -0.82), bronze = 0x57513f
  add(stone, new THREE.CylinderGeometry(0.36, 0.42, 0.7, 7), 0x7a6f60, new THREE.Matrix4().makeScale(1.05, 1, 0.8).setPosition(0, 0.26, 0).premultiply(boy))
  for (const s of [-1, 1]) {
    limb(metal, bronze, boy, [s * 0.12, 0.6, s * 0.05], [s * 0.1, 0.86, s * 0.02], 0.05, 0.055)
    limb(metal, bronze, boy, [s * 0.1, 0.86, s * 0.02], [s * 0.07, 1.14, 0], 0.075, 0.09)
    limb(metal, bronze, boy, [s * 0.17, 1.46, 0], [s * 0.23, 1.26, 0.04], 0.055, 0.045)
    limb(metal, bronze, boy, [s * 0.23, 1.26, 0.04], [s * 0.12, 1.2, 0.18], 0.045, 0.035)
  }
  limb(metal, bronze, boy, [0, 1.12, 0], [0, 1.46, 0], 0.12, 0.13)
  limb(metal, bronze, boy, [0, 1.46, 0], [0, 1.6, 0], 0.07, 0.05)
  add(metal, new THREE.SphereGeometry(0.1, 12, 10), bronze, new THREE.Matrix4().makeScale(0.88, 1.12, 0.95).setPosition(0, 1.68, 0.01).premultiply(boy))
  box(metal, bronze, boy, 0, 1.36, -0.17, 0.24, 0.26, 0.13)

  for (const [x, z, dx, dz] of [[-14.3, -9.1, 0.62, -0.78], [-14.9, -7.4, 0.95, -0.3]]) {
    const m = at(x, ground(x, z), z, dx, dz)
    for (const s of [-0.7, 0.7]) {
      for (const [d, upper] of [[-0.2, -0.16], [0.26, 0.2]]) {
        const foot = new THREE.Vector3(s, 0, d).applyMatrix4(m)
        bar(metal, iron, m, [s, ground(foot.x, foot.z) - foot.y - 0.05, d], [s, 0.43, upper], 0.022)
      }
      bar(metal, iron, m, [s, 0.42, -0.2], [s, 0.42, 0.24], 0.022)
      bar(metal, iron, m, [s, 0.4, 0.2], [s, 0.86, 0.32], 0.022)
    }
    for (const d of [-0.17, -0.05, 0.07, 0.19]) box(metal, 0x6a4129, m, 0, 0.46, d, 1.8, 0.035, 0.1)
    for (const [y, d] of [[0.62, 0.235], [0.78, 0.275]]) box(metal, 0x6a4129, m, 0, y, d, 1.8, 0.11, 0.03)
  }

  // Lantern with a bracket (Kirchplatz, west wall) and its post-top version at the north steps.
  for (const [x, z, bracket] of [[1.3, 29.4, 0.75], [-11.6, -5.9, 0]]) {
    const m = at(x, ground(x, z), z, -0.8, 0.6), y = 3.75
    bar(metal, iron, m, [0, 0, 0], [0, 0.9, 0], 0.06, 10)
    bar(metal, iron, m, [0, 0.9, 0], [0, bracket ? 4.35 : y - 0.2, 0], 0.04, 10)
    if (bracket) {
      bar(metal, iron, m, [0, 4.25, 0], [bracket, 4.1, 0], 0.016, 6)
      bar(metal, iron, m, [0, 3.75, 0], [bracket * 0.45, 4.05, 0], 0.012, 6)
      bar(metal, iron, m, [bracket * 0.45, 4.05, 0], [bracket, 4.1, 0], 0.012, 6)
    }
    for (const [r0, r1, h, dy, color] of [[0.36, 0.09, 0.1, 0.2, iron], [0.09, 0.06, 0.12, 0.31, iron], [0.12, 0.12, 0.28, 0, 0xd8d4c4], [0.1, 0.13, 0.05, -0.16, iron]])
      add(metal, new THREE.CylinderGeometry(r1, r0, h, 16), color, new THREE.Matrix4().makeTranslation(bracket, y + dy, 0).premultiply(m))
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2
      bar(metal, iron, m, [bracket + 0.125 * Math.cos(a), y - 0.14, 0.125 * Math.sin(a)], [bracket + 0.125 * Math.cos(a), y + 0.15, 0.125 * Math.sin(a)], 0.008)
    }
  }
  for (const [x, z] of [[-1.2, -4.75], [4.5, -9.1]]) {
    const m = at(x, ground(x, z), z)
    bar(metal, 0xc4c8ca, m, [0, 0, 0], [0, 7.4, 0], 0.045, 10)
    add(metal, new THREE.SphereGeometry(0.07, 10, 8), 0xc4c8ca, new THREE.Matrix4().makeTranslation(0, 7.45, 0).premultiply(m))
  }

  // ---------- Four batches. Texture repeats: rubble 6.4 x 3.2 m, setts 2.56 m, stone grain 1 m.
  const setts: Stone[] = []
  for (let r = 0; r < 20; r++) {
    // Rows of 12.8 cm with staggered stones of 14-24 cm.
    const y = Math.floor((r * 512) / 20), h = Math.floor(((r + 1) * 512) / 20) - y
    for (let x = 0; x < 512; ) {
      const left = 512 - x, w = left < 60 ? left : Math.min(left, 28 + Math.floor((table[r * 97 + x] + 1) * 10))
      setts.push([x + ((r * 37) % 512), y, w, h])
      x += w
    }
  }
  const rubbleMaps = bakeStones(1536, 768, rubble(1536, 768), [0xb29e87, 0xa99680, 0xb39c7c, 0xa3988a, 0xa79075, 0x968a7c, 0xbcab96, 0xad9b80, 0x9c8471], 2.25, 0x918675, 1.36, true)
  const settMaps = bakeStones(512, 512, setts, [0xa79c8b, 0x9b9182, 0xb0a493, 0x948a7c], 1.25, 0x756d5e, 0.85)
  const grainMaps = bakeStones(256, 256, [[0, 0, 256, 256]], [0xffffff], 0, 0xffffff, 0.35)
  const group = new THREE.Group()
  group.name = 'church-grounds'
  for (const [name, part, maps, scale, settings] of [
    ['walls', masonry, rubbleMaps, [6.4, 3.2], { roughness: 0.95 }],
    ['stone', stone, grainMaps, [1, 1], { roughness: 0.88 }],
    ['metal', metal, undefined, [1, 1], { roughness: 0.5, metalness: 0.25, side: THREE.DoubleSide }],
    ['paving', paving, settMaps, [2.56, 2.56], { roughness: 0.92 }]
  ] as [string, Part, typeof rubbleMaps | undefined, P2, THREE.MeshStandardMaterialParameters][]) {
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.Float32BufferAttribute(part.position, 3))
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(part.normal, 3))
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(part.uv.map((u, i) => u / scale[i % 2]), 2))
    geo.setAttribute('color', new THREE.Float32BufferAttribute(part.color, 3))
    if (name === 'paving') geo.normalizeNormals()
    const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, ...maps, ...settings }))
    if (name === 'walls') {
      // Distances in metres to the terrain and underside of the overhanging coping.
      geo.setAttribute('edgeDistances', new THREE.Float32BufferAttribute(wallEdges, 2))
      mesh.material.onBeforeCompile = (shader) => {
        shader.vertexShader = 'attribute vec2 edgeDistances; varying vec2 vEdge;\n' +
          shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vEdge = edgeDistances;')
        shader.fragmentShader = 'varying vec2 vEdge;\n' +
          shader.fragmentShader.replace('#include <map_fragment>', `
            #include <map_fragment>
            // Reuse the stone texture to break up splash-back, runoff and patina.
            float patchiness = texture2D(map, vMapUv * 0.36).r - 0.39;
            float streak = texture2D(map, vMapUv * vec2(2.6, 0.19)).g - 0.3;
            float moss = 1.0 - smoothstep(0.01, 0.54, vEdge.x + patchiness + streak * 0.6);
            diffuseColor.rgb *= mix(vec3(1.0), vec3(0.58,0.66,0.53), moss);
            diffuseColor.rgb *= 0.97 + 0.38 * patchiness + 0.32 * streak;
            diffuseColor.rgb *= mix(0.49, 1.0, smoothstep(0.0, 0.13, vEdge.x));
            diffuseColor.rgb *= mix(0.48, 1.0, smoothstep(0.0, 0.12, vEdge.y));
          `)
      }
    }
    mesh.name = `church-grounds-${name}`
    mesh.receiveShadow = true
    // The railing is thinner than a shadow texel, so its shadow would only flicker.
    mesh.castShadow = name === 'walls' || name === 'stone'
    group.add(mesh)
  }
  return group
}
