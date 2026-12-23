// Stonework of St. Bartholomäus: string courses, cornices, window surrounds, clock and finial.
// Attached to the walls of LoD2 building DEBY_LOD2_433949, which keeps its own shell, roof and wall colours.
// Positions were measured by resecting Wikimedia Commons photos against LoD2 corners (see docs/EXPERIMENTS.md).
import * as THREE from 'three'

const stone = 0xcf8f78, moulding = 0xbd7a66, glass = 0x27313b, lead = 0x77808a, louvre = 0x6b5a4c, slate = 0x3a4048, gold = 0xd9a441

// Wall lines [x, z] in game metres with the outside on the right-hand side seen from above, so the outward
// normal of a -> b is (-dz, dx). The tower outline is the hull of the small LoD2 jogs (up to 0.3 m).
const tower = [[14.84, -1.37], [18.74, 5.43], [23.3, 2.16], [20.16, -4.2]]
const [towerWest, towerSouth, towerEast, towerNorth] = tower.map((p, i) => [p, tower[(i + 1) % 4]])
const naveSouth = [[-5.69, 12.89], [16.45, 1.19]]
const naveNorth = [[10.61, -10.05], [-11.53, 1.75]]
const gable = [[-11.53, 1.75], [-5.69, 12.89]]
const choir = [[20.42, -3.27], [22.78, -6.86], [20.75, -10.9], [16.86, -10.88], [11.64, -8.11]]
const spireTip = [19.14, 45.08, 0.26]

type Shape = 'rect' | 'arch' | 'oval'

export function churchObject() {
  const pos: number[] = [], col: number[] = []
  const c = new THREE.Color()
  const fan = (color: number, points: number[][]) => {
    c.set(color)
    for (let i = 1; i < points.length - 1; i++) {
      pos.push(...points[0], ...points[i], ...points[i + 1])
      for (let k = 0; k < 3; k++) col.push(c.r, c.g, c.b)
    }
  }

  // Sweeps a [outset, height, colour of the strip up to the next point] profile along a mitred wall line.
  const band = (line: number[][], closed: boolean, profile: number[][]) => {
    const n = line.length
    const normal = (i: number) => {
      const a = line[(i + n) % n], b = line[(i + 1) % n], l = Math.hypot(b[0] - a[0], b[1] - a[1])
      return [-(b[1] - a[1]) / l, (b[0] - a[0]) / l]
    }
    const rows = line.map((p, i) => {
      const n1 = normal(closed || i > 0 ? i - 1 : i), n2 = normal(closed || i < n - 1 ? i : i - 1)
      const s = 1 + n1[0] * n2[0] + n1[1] * n2[1]
      return profile.map(([out, y]) => [p[0] + ((n1[0] + n2[0]) / s) * out, y, p[1] + ((n1[1] + n2[1]) / s) * out])
    })
    for (let i = 0; i < (closed ? n : n - 1); i++) {
      const a = rows[i], b = rows[(i + 1) % n]
      for (let k = 0; k < profile.length - 1; k++) fan(profile[k][2], [a[k], b[k], b[k + 1], a[k + 1]])
    }
    if (!closed) for (const end of [rows[0], rows[n - 1]]) fan(moulding, end)
  }

  // Maps [along wall, height, outset] to the world for one wall.
  const onWall = ([a, b]: number[][]) => {
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]), dx = (b[0] - a[0]) / l, dz = (b[1] - a[1]) / l
    return (u: number, y: number, out: number) => [a[0] + dx * u - dz * out, y, a[1] + dz * u + dx * out]
  }

  const outline = (shape: Shape, w: number, h: number) => {
    if (shape === 'rect') return [[-w / 2, 0], [w / 2, 0], [w / 2, h], [-w / 2, h]]
    // 45° + 30° steps hit the corners of a square frame.
    if (shape === 'oval') return Array.from({ length: 12 }, (_, i) => ((45 + 30 * i) * Math.PI) / 180).map((t) => [(w / 2) * Math.cos(t), h / 2 + (h / 2) * Math.sin(t)])
    // Slightly pointed arch: two arcs of radius 0.6 w.
    const right = [0, 1, 2].map((i) => (i / 3) * Math.acos(1 / 6)).map((t) => [w * (0.6 * Math.cos(t) - 0.1), h + w * 0.6 * (Math.sin(t) - Math.sin(Math.acos(1 / 6)))])
    return [[-w / 2, 0], [w / 2, 0], ...right, [0, h], ...right.map(([x, y]) => [-x, y]).reverse()]
  }

  // Stone surround standing 0.12 m proud of the wall around a dark pane; the reveal gives it depth.
  const opening = (wall: number[][], u: number, sill: number, w: number, h: number, border: number, shape: Shape, squareFrame = false, pane = glass) => {
    const at = onWall(wall)
    const inner = outline(shape, w - 2 * border, h - 2 * border).map(([x, y]) => [x, y + border])
    const outer = squareFrame
      ? outline(shape, 2, 2).map(([x, y]) => [x, y - 1]).map(([x, y]) => [x / Math.max(Math.abs(x), Math.abs(y)), y / Math.max(Math.abs(x), Math.abs(y))]).map(([x, y]) => [(x * w) / 2, ((y + 1) * h) / 2])
      : outline(shape, w, h)
    const ring = (points: number[][], out: number) => points.map(([x, y]) => at(u + x, sill + y, out))
    const back = ring(outer, -0.3), front = ring(outer, 0.12), rim = ring(inner, 0.12), deep = ring(inner, 0.04)
    const side = squareFrame ? 3 : 1 // points per straight outer side
    for (let i = 0; i < outer.length; i += side) {
      const j = (i + side) % outer.length
      fan(stone, [back[i], back[j], front[j], front[i]])
    }
    for (let i = 0; i < outer.length; i++) {
      const j = (i + 1) % outer.length
      fan(stone, [front[i], front[j], rim[j], rim[i]])
      fan(moulding, [rim[i], rim[j], deep[j], deep[i]])
    }
    fan(pane, deep)
  }
  const bar = (wall: number[][], color: number, u0: number, y0: number, u1: number, y1: number, out: number) => {
    const at = onWall(wall)
    fan(color, [at(u0, y0, out), at(u1, y0, out), at(u1, y1, out), at(u0, y1, out)])
  }

  // Tower: two string courses, then frieze and cornice under the spire.
  for (const y of [23.67, 27.7])
    band(tower, true, [[-0.3, y - 0.14, moulding], [0.06, y - 0.14, moulding], [0.2, y + 0.02, moulding], [0.2, y + 0.07, stone], [-0.3, y + 0.17, stone]])
  band(tower, true, [[-0.3, 32.3, stone], [0.06, 32.3, stone], [0.06, 32.85, moulding], [0.3, 33.05, moulding], [0.54, 33.25, moulding], [0.54, 33.38, slate], [-0.3, 34.08, slate]])

  // Belfry windows with louvres, a mullion and a simplified tracery fork; oval oculi in square frames below
  // (the nave roof covers the north one).
  for (const [wall, u] of [[towerWest, 3.7], [towerSouth, 2.8], [towerEast, 3.45], [towerNorth, 3]] as [number[][], number][]) {
    opening(wall, u, 28.33, 1.85, 3.47, 0.33, 'arch')
    for (let i = 0; i < 4; i++) bar(wall, louvre, u - 0.58, 28.85 + i * 0.5, u + 0.58, 29.07 + i * 0.5, 0.06)
    bar(wall, stone, u - 0.06, 28.66, u + 0.06, 30.7, 0.1)
    const at = onWall(wall)
    for (const s of [-1, 1]) fan(stone, [at(u, 30.55, 0.1), at(u, 30.75, 0.1), at(u + s * 0.42, 31.2, 0.1), at(u + s * 0.5, 31.05, 0.1)])
    if (wall !== towerNorth) opening(wall, u, 25.45, 1.35, 1.15, 0.2, 'oval', true)
  }
  opening(towerWest, 3.85, 19.2, 0.5, 0.85, 0.1, 'arch')
  opening(towerSouth, 2.8, 21.5, 0.58, 0.82, 0.12, 'rect')
  opening(towerSouth, 2.8, 19.3, 0.5, 0.75, 0.1, 'arch')
  opening(towerEast, 3.45, 21.85, 0.3, 0.8, 0.07, 'rect')

  // Clock: red board over the south belfry arch, blue ring, gold marks and hands.
  const clock = onWall(towerSouth), cu = 2.8, cy = 32.18
  const board = [[-0.74, -0.8], [0.74, -0.8], [0.74, 0.8], [-0.74, 0.8]]
  for (let i = 0; i < 4; i++) {
    const [p, q] = [board[i], board[(i + 1) % 4]]
    fan(moulding, [clock(cu + p[0], cy + p[1], 0), clock(cu + q[0], cy + q[1], 0), clock(cu + q[0], cy + q[1], 0.3), clock(cu + p[0], cy + p[1], 0.3)])
  }
  fan(0xb03a30, board.map(([x, y]) => clock(cu + x, cy + y, 0.3)))
  // A radial quad from r0 to r1 at angle t (clockwise from 12), half widths w0 and w1.
  const radial = (color: number, t: number, r0: number, r1: number, w0: number, w1: number, out: number) =>
    fan(color, [[r0, -w0], [r1, -w1], [r1, w1], [r0, w0]].map(([r, s]) => clock(cu + r * Math.sin(t) + s * Math.cos(t), cy + r * Math.cos(t) - s * Math.sin(t), out)))
  const half = Math.tan(Math.PI / 12)
  for (let i = 0; i < 12; i++) {
    radial(0x274b78, (i * Math.PI) / 6, 0.44, 0.7, 0.44 * half, 0.7 * half, 0.33)
    if (i % 3 === 0) radial(gold, (i * Math.PI) / 6, 0.5, 0.65, 0.04, 0.04, 0.36)
  }
  radial(gold, (10 * Math.PI) / 6, -0.08, 0.36, 0.05, 0.03, 0.38)
  radial(gold, (2 * Math.PI) / 6, -0.08, 0.56, 0.04, 0.02, 0.38)

  // Nave and choir: moulded eaves and tall leaded windows.
  for (const [line, y] of [[naveSouth, 22.36], [naveNorth, 22.36], [choir, 24.87]] as [number[][], number][])
    band(line, false, [[0, y - 0.45, moulding], [0.36, y - 0.12, slate], [0.36, y, slate], [0, y + 0.06, slate]])
  const tall: [number[][], number, number, number][] = [
    ...[5.5, 11.8, 16.7, 21.2].map((u) => [naveSouth, u, 16.95, 4.6] as [number[][], number, number, number]),
    ...[3.95, 8.8, 13.5].map((u) => [naveNorth, u, 16.95, 4.6] as [number[][], number, number, number]),
    [gable, 3.95, 16.55, 5], [gable, 8.45, 16.55, 5],
    [choir.slice(0, 2), 2.15, 17.5, 4.3], [choir.slice(1, 3), 2.26, 17.5, 4.3], [choir.slice(2, 4), 1.95, 17.5, 4.3]
  ]
  for (const [wall, u, sill, h] of tall) {
    opening(wall, u, sill, 1.8, h, 0.24, 'rect')
    bar(wall, lead, u - 0.025, sill + 0.24, u + 0.025, sill + h - 0.24, 0.07)
    for (let i = 1; i < 3; i++) bar(wall, lead, u - 0.66, sill + (h * i) / 3 - 0.025, u + 0.66, sill + (h * i) / 3 + 0.025, 0.07)
  }
  opening(naveSouth, 5.5, 13, 2.5, 3.95, 0.36, 'rect', false, 0x3b2a22) // south door under the first window
  opening(naveNorth, 18.8, 13, 2, 3.92, 0.3, 'rect', false, 0x3b2a22)
  opening(gable, 6.2, 18.9, 1.2, 2.3, 0.2, 'arch', false, moulding)
  opening(gable, 6.2, 23, 1.6, 2, 0.24, 'oval')
  bar(gable, stone, 5.5, 13.9, 6.5, 15.3, 0.05) // memorial tablet
  band(gable, false, [[0, 13.42, stone], [0.1, 13.38, stone], [0.1, 13.2, 0x8d8474], [0.1, 11.9, 0x8d8474]])

  // Finial on the LoD2 spire tip: gilded ball and patriarchal cross facing west.
  const [tx, ty, tz] = spireTip
  const ball = new THREE.IcosahedronGeometry(0.38).getAttribute('position')
  for (let i = 0; i < ball.count; i += 3) fan(gold, [0, 1, 2].map((k) => [tx + ball.getX(i + k), ty + 0.2 + ball.getY(i + k), tz + ball.getZ(i + k)]))
  const cross = [[tx, tz], [tx + tower[1][0] - tower[0][0], tz + tower[1][1] - tower[0][1]]]
  bar(cross, 0x2a2622, -0.04, 45.55, 0.04, 48, 0)
  bar(cross, 0x2a2622, -0.65, 47.05, 0.65, 47.13, 0)
  bar(cross, 0x2a2622, -0.42, 47.5, 0.42, 47.58, 0)

  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3))
  geo.computeVertexNormals() // non-indexed: flat shading per triangle
  const obj = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, side: THREE.DoubleSide }))
  obj.receiveShadow = true // no castShadow: a second pass would double the draw call and triangles
  obj.name = 'church'
  return obj
}
