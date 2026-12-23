// Stonework of St. Bartholomäus: string courses, cornices, window surrounds, clock and finial.
// Attached to the walls of LoD2 building DEBY_LOD2_433949, which keeps its own shell, roof and wall colours.
// Positions were measured by resecting Wikimedia Commons photos against LoD2 corners (see docs/EXPERIMENTS.md).
import * as THREE from 'three'

const stone = 0xcf8f78, moulding = 0xbd7a66, glass = 0x455362, lead = 0x52565b, louvre = 0x6b5a4c, slate = 0x3a4048, gold = 0xd9a441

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
  const pos: number[] = [], col: number[] = [], surface: number[] = []
  const c = new THREE.Color()
  // surface.xy are local metres and zw half extents for glass. Other surfaces use
  // world coordinates, with a negative z marking timber and zero marking stone.
  const fan = (color: number, points: number[][], local?: number[][]) => {
    c.set(color)
    for (let i = 1; i < points.length - 1; i++) {
      pos.push(...points[0], ...points[i], ...points[i + 1])
      for (const k of [0, i, i + 1]) {
        col.push(c.r, c.g, c.b)
        if (local) surface.push(...local[k])
        else surface.push(0, 0, 0, 0)
      }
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
    if (!closed) for (const end of [rows[0], rows[n - 1]]) fan(profile[0][2], end)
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
    const back = ring(outer, -0.3), front = ring(outer, 0.12), rim = ring(inner, 0.155), deep = ring(inner, 0.04)
    const bevel = ring(inner.map(([x, y], i) => [x * 0.78 + outer[i][0] * 0.22, y * 0.78 + outer[i][1] * 0.22]), 0.12)
    const side = squareFrame ? 3 : 1 // points per straight outer side
    for (let i = 0; i < outer.length; i += side) {
      const j = (i + side) % outer.length
      fan(stone, [back[i], back[j], front[j], front[i]])
    }
    for (let i = 0; i < outer.length; i++) {
      const j = (i + 1) % outer.length
      fan(stone, [front[i], front[j], bevel[j], bevel[i]])
      fan(0xc5836b, [bevel[i], bevel[j], rim[j], rim[i]])
      fan(0x935848, [rim[i], rim[j], deep[j], deep[i]])
    }
    const glazed = pane === glass && !(shape === 'arch' && h > 3)
    fan(pane, deep, glazed ? inner.map(([x, y]) => [x, y - h / 2, w / 2 - border, h / 2 - border]) : undefined)
    if (h > 3) {
      // Drip edge and sloping top surface. The two portals are directly underneath windows.
      const y = h > 4 || shape === 'arch' ? sill : sill + h - 0.14
      const line = [-1, 1].map((sign) => {
        const [x, , z] = at(u + sign * (w / 2 + 0.085), y, 0)
        return [x, z]
      })
      band(line, false, [[-0.1, y - 0.06, 0x854d40], [0.16, y - 0.06, moulding], [0.25, y, stone], [0.25, y + 0.07, 0xd49982], [-0.1, y + 0.13, stone]])
    }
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
    const shutter = onWall(wall)
    for (let i = 0; i < 11; i++) {
      const y = 28.7 + i * 0.18
      fan(louvre, [shutter(u - 0.58, y, 0.097), shutter(u + 0.58, y, 0.097), shutter(u + 0.58, y + 0.135, 0.045), shutter(u - 0.58, y + 0.135, 0.045)])
    }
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
    const wt = i % 3 === 0 ? 0.038 : 0.022
    radial(gold, (i * Math.PI) / 6, 0.49, 0.65, wt, wt, 0.36)
    radial(gold, (i * Math.PI) / 6, 0.68, 0.7, 0.68 * half, 0.7 * half, 0.35)
  }
  radial(gold, (10 * Math.PI) / 6, -0.08, 0.36, 0.05, 0.03, 0.38)
  radial(gold, (2 * Math.PI) / 6, -0.08, 0.56, 0.04, 0.02, 0.38)

  // Nave and choir: moulded eaves and tall leaded windows.
  for (const [line, y] of [[naveSouth, 22.36], [naveNorth, 22.36], [choir, 24.87]] as [number[][], number][]) {
    band(line, false, [
      [-0.06, y - 0.46, moulding], [0.13, y - 0.46, stone], [0.13, y - 0.38, moulding],
      [0.29, y - 0.24, stone], [0.32, y - 0.16, slate], [0.4, y - 0.16, 0x514b44],
      [0.46, y - 0.09, 0x665f53], [0.46, y, slate], [-0.06, y + 0.06, slate]
    ])
  }
  // Inferred folded metal downpipes, jogged out around the projecting cornice.
  const pipe = (wall: number[][], u: number, y: number) => {
    const at = onWall(wall)
    const ring = (h: number, out: number, radius: number) => Array.from({ length: 8 }, (_, j) => {
      const t = j * Math.PI / 4
      return at(u + radius * Math.cos(t), h, out + radius * Math.sin(t))
    })
    const join = (a: number[][], b: number[][], color: number) => {
      for (let j = 0; j < 8; j++) fan(color, [a[j], a[(j + 1) % 8], b[(j + 1) % 8], b[j]])
    }
    const a = ring(y - 0.8, 0.152, 0.065), b = ring(y - 0.47, 0.395, 0.065)
    join(ring(11, 0.152, 0.065), a, 0x72685b)
    join(a, b, 0x72685b)
    join(b, ring(y - 0.07, 0.395, 0.067), 0x72685b)
    for (let h = y - 1; h > 13.7; h -= 2.45) {
      join(ring(h, 0.152, 0.075), ring(h + 0.045, 0.152, 0.075), 0x4a4039)
      fan(0x413b36, [at(u, h, -0.02), at(u, h + 0.045, -0.02), at(u, h + 0.045, 0.1), at(u, h, 0.1)])
    }
  }
  for (const wall of [naveNorth, naveSouth]) {
    pipe(wall, 0.55, 22.36)
    pipe(wall, 24.5, 22.36)
  }
  pipe(choir.slice(1, 3), 0.35, 24.87)
  pipe(choir.slice(2, 4), 3.55, 24.87)

  // A low splash course, stepped at the portals as the paved levels change.
  const base = (wall: number[][], a: number, b: number, y: number) => {
    const at = onWall(wall), n = Math.ceil((b - a) / 1.4)
    for (let i = 0; i < n; i++) {
      const line = [a + i * (b - a) / n, a + (i + 1) * (b - a) / n - 0.009].map((u) => {
        const [x, , z] = at(u, y, 0)
        return [x, z]
      })
      const grey = [0x938575, 0x968777, 0x8c8173, 0x92867a][i % 4]
      band(line, false, [[-0.045, 11.4, grey], [0.059, 11.4, grey], [0.059, y - 0.04, 0xa99986], [-0.03, y, grey]])
    }
  }
  base(naveSouth, 0.02, 4.25, 13.69)
  base(naveSouth, 6.75, 24.9, 13.69)
  base(naveNorth, 0, 17.8, 14.43)
  base(naveNorth, 19.8, 25, 13.93)

  // Lower attached wings. Wall ends and roof levels are LoD2 controls, the
  // flashing and splash courses continue the finishes of the nave.
  const northWing = [[16.98, -10.64], [14.61, -15.26], [9.3, -12.52], [10.61, -10.05]]
  const leanTo = [[4.08, -6.58], [3.73, -7.21], [0.61, -5.51], [0.935, -4.909]]
  const southWing = [[19.82, 4.53], [21.25, 7.1], [24.85, 5.09], [23.24, 2.06]]
  for (const [line, eave, foot] of [[northWing, 17.68, 14.65], [leanTo, 16.18, 14.43], [southWing, 16.41, 13.43]] as const) {
    band(line, false, [[-0.045, eave - 0.19, moulding], [0.14, eave - 0.11, slate], [0.155, eave - 0.012, slate], [-0.05, eave + 0.025, slate]])
    band(line, false, [[-0.025, 12, 0x867a6d], [0.054, 12, 0x938575], [0.054, foot - 0.04, 0xa99986], [-0.03, foot, 0x938575]])
  }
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
  // Inferred oak joinery within the two documented openings. The broad rail and
  // raised panels stand clear of the surveyed shell but behind the stone reveal.
  const portal = (wall: number[][], u: number, width: number, h: number, border: number) => {
    opening(wall, u, 13, width, h, border, 'rect', false, 0x271b15)
    const at = onWall(wall), leaf = width / 2 - border
    for (const sign of [-1, 1]) {
      const mid = u + sign * leaf / 2
      const panel = (y: number, w: number, height: number, profile: number[][]) => {
        const rings = profile.map(([inset, out]) => outline('rect', w - 2 * inset, height - 2 * inset)
          .map(([x, dy]) => at(mid + x, y + dy + inset, out)))
        const face = (color: number, points: number[][]) =>
          fan(color, points, points.map(([x, y, z]) => [x + z * 0.65, y, -1, 0]))
        for (let k = 1; k < rings.length; k++) {
          const a = rings[k - 1], b = rings[k]
          for (let j = 0; j < 4; j++) {
            const next = (j + 1) % 4
            face(profile[k - 1][2], [a[j], a[next], b[next], b[j]])
          }
        }
        face(profile[profile.length - 1][2], rings[rings.length - 1])
      }
      panel(13 + border, leaf - 0.02, h - 2 * border, [[0, 0.042, 0x391c12], [0.008, 0.055, 0x704128]])
      const bottom = 13 + border + 0.13, pitch = (h - 2 * border - 0.2) / 3
      for (let i = 0; i < 3; i++) {
        const y = bottom + i * pitch
        panel(y, leaf - 0.17, pitch - 0.12, [
          [0, 0.054, 0x462413], [0.021, 0.078, 0x955939], [0.038, 0.081, 0x4c2919],
          [0.055, 0.062, 0x633924], [0.083, 0.082, 0x7b432a]
        ])
      }
      const x = u + sign * 0.067
      bar(wall, 0x30271f, x - 0.034, 14.54, x + 0.034, 14.79, 0.092)
      for (const y of [14.59, 14.74])
        fan(gold, [at(x - 0.015, y, 0.055), at(x + 0.015, y, 0.055), at(x + 0.015, y, 0.123), at(x - 0.015, y, 0.123)])
      bar(wall, 0xc49956, x - 0.016, 14.59, x + 0.016, 14.74, 0.123)
    }
  }
  portal(naveSouth, 5.5, 2.5, 3.95, 0.36)
  portal(naveNorth, 18.8, 2, 3.92, 0.3)
  opening(gable, 6.2, 18.9, 1.2, 2.3, 0.2, 'arch', false, moulding)
  opening(gable, 6.2, 23, 1.6, 2, 0.24, 'oval')
  // Memorial tablet. The raised cross and base are inferred, no invented inscription.
  const tablet = onWall(gable)
  const plaque = [5.5, 6.5].map((u) => {
    const [x, , z] = tablet(u, 14, 0)
    return [x, z]
  })
  band(plaque, false, [[-0.04, 13.9, moulding], [0.09, 13.9, stone], [0.09, 15.3, stone], [-0.04, 15.3, stone]])
  bar(gable, 0x844e3c, 5.58, 13.99, 6.42, 15.21, 0.093)
  bar(gable, 0xb5785d, 5.61, 14.02, 6.39, 15.18, 0.097)
  bar(gable, 0x593e32, 5.968, 14.29, 6.032, 14.99, 0.104)
  bar(gable, 0x593e32, 5.78, 14.75, 6.22, 14.82, 0.104)
  bar(gable, 0x744733, 5.83, 14.2, 6.17, 14.29, 0.104)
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
  geo.setAttribute('surface', new THREE.Float32BufferAttribute(surface, 4))
  geo.computeVertexNormals() // non-indexed: flat shading per triangle
  const obj = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, side: THREE.DoubleSide }))
  obj.material.onBeforeCompile = (shader) => {
    const varyings = 'varying vec4 vSurface; varying vec3 vStone;\n'
    shader.vertexShader = varyings + 'attribute vec4 surface;\n' +
      shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vSurface = surface; vStone = position;')
    shader.fragmentShader = varyings + `
      float grit(vec2 p) {
        vec3 q = fract(vec3(p.xyx) * vec3(0.1031,0.1030,0.0973));
        q += dot(q, q.yzx + 33.33);
        return fract((q.x + q.y) * q.z);
      }
      float stipple(vec2 p) {
        vec2 i = floor(p), f = smoothstep(vec2(0.), vec2(1.), fract(p));
        return mix(mix(grit(i), grit(i + vec2(1,0)), f.x), mix(grit(i + vec2(0,1)), grit(i + 1.), f.x), f.y);
      }
    ` + shader.fragmentShader.replace('#include <color_fragment>', `
      #include <color_fragment>
      vec2 local = vSurface.xy;
      if (vSurface.z > 0.0) {
        // Diamond lead cames and faint cool reflected light, attenuated at the reveals.
        vec2 tile = vec2(local.x / 0.205 + local.y / 0.31, local.x / 0.205 - local.y / 0.31);
        vec2 lattice = abs(fract(tile) - 0.5);
        vec2 aa = max(fwidth(tile), vec2(0.02));
        vec2 came = 1.0 - smoothstep(vec2(0.0), aa + 0.032, lattice);
        float lines = max(came.x, came.y) * (1.0 - smoothstep(0.24, 0.74, max(aa.x, aa.y)));
        float facet = grit(floor(tile + 0.5));
        float angle = dot(normalize(-vViewPosition), viewMatrix[1].xyz);
        vec2 edge = vSurface.zw - abs(local);
        diffuseColor.rgb *= (0.64 + 0.37 * facet + angle * 0.62);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.015,0.019,0.023), lines * 0.68);
        diffuseColor.rgb *= mix(0.32, 1.0, smoothstep(0.0, 0.15, min(edge.x,edge.y)));
      } else if (vSurface.z < 0.0) {
        diffuseColor.rgb *= 0.69 + 0.46 * stipple(local * vec2(93.,3.)) + 0.16 * stipple(local * vec2(250.,7.));
      } else {
        vec2 rock = vec2(vStone.x + vStone.z * 1.36, vStone.y + vStone.z * 0.12);
        diffuseColor.rgb *= 0.68 + 0.36 * stipple(rock * 3.4) + 0.28 * stipple(rock * 82.);
      }
    `).replace('#include <roughnessmap_fragment>', `
      #include <roughnessmap_fragment>
      if (vSurface.z > 0.0) roughnessFactor = 0.32;
    `)
  }
  obj.castShadow = true
  obj.receiveShadow = true
  obj.name = 'church'
  return obj
}
