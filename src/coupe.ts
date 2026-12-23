// Original metallic blue coupé for the chase benchmark, generated from section curves. No copied geometry,
// textures or branding. Forward is -Z, ground is y = 0, axles at z = -1.2 and +1.4, tyre radius 0.33 m.
// Fuji Drift's finishes suggested splitting paint, glass, lens and metal by material; none of its code is used.
import * as THREE from 'three'

type Part = { position: number[]; normal: number[]; color: number[]; index: number[] }
type Surface = (u: number, v: number) => THREE.Vector3
type Vertex = { p: THREE.Vector3; n: THREE.Vector3 }

const WHEEL_Y = 0.33, ARCH = 0.378, FRONT = -1.2, REAR = 1.4
const NOSE = -2.1, TAIL = 2.1, NOSE_RADIUS = 0.28, TAIL_RADIUS = 0.17

// Natural cubic spline through [x, y] keys. Its continuous curvature keeps reflections smooth across panels.
function spline(...keys: [number, number][]) {
  const n = keys.length - 1, m = new Float64Array(n + 1), c = new Float64Array(n + 1), d = new Float64Array(n + 1)
  for (let i = 1; i < n; i++) {
    const [x0, y0] = keys[i - 1], [x1, y1] = keys[i], [x2, y2] = keys[i + 1]
    const w = 2 * (x2 - x0) - (x1 - x0) * c[i - 1]
    c[i] = (x2 - x1) / w
    d[i] = (6 * ((y2 - y1) / (x2 - x1) - (y1 - y0) / (x1 - x0)) - (x1 - x0) * d[i - 1]) / w
  }
  for (let i = n - 1; i > 0; i--) m[i] = d[i] - c[i] * m[i + 1]
  return (x: number) => {
    let i = 0
    while (i < n - 1 && x > keys[i + 1][0]) i++
    const [x0, y0] = keys[i], [x1, y1] = keys[i + 1], h = x1 - x0, t = Math.min(1, Math.max(0, (x - x0) / h)), s = 1 - t
    return s * y0 + t * y1 + (h * h / 6) * ((s ** 3 - s) * m[i] + (t ** 3 - t) * m[i + 1])
  }
}

// Point on a clamped cubic B-spline through a car cross-section, v = 0 at the bottom, 1 on the centreline.
function section(points: [number, number][], v: number) {
  const spans = points.length - 3, f = Math.min(0.999999, Math.max(0, v)) * spans, k = Math.floor(f) + 3
  const knot = (i: number) => Math.min(spans, Math.max(0, i - 3))
  const q = [0, 1, 2, 3].map((i) => [...points[k - 3 + i]])
  for (let r = 1; r < 4; r++) for (let j = 3; j >= r; j--) {
    const a = (f - knot(j + k - 3)) / (knot(j + 1 + k - r) - knot(j + k - 3))
    q[j] = [q[j - 1][0] * (1 - a) + q[j][0] * a, q[j - 1][1] * (1 - a) + q[j][1] * a]
  }
  return q[3]
}

const { lerp, smoothstep } = THREE.MathUtils
const sillX = spline([-2.1, .80], [-1.6, .855], [-1.2, .875], [-.6, .825], [.1, .80], [.75, .832], [1.4, .915], [1.8, .905], [2.1, .87])
const waistX = spline([-2.1, .83], [-1.6, .885], [-1.2, .905], [-.6, .87], [.1, .855], [.75, .885], [1.4, .96], [1.8, .945], [2.1, .90])
const shoulderX = spline([-2.1, .74], [-1.6, .795], [-1.2, .82], [-.6, .81], [.1, .795], [.75, .82], [1.4, .875], [1.8, .85], [2.1, .79])
const shoulderY = spline([-2.1, .63], [-1.6, .765], [-1.2, .815], [-.6, .82], [.1, .825], [.75, .86], [1.4, .915], [1.8, .91], [2.1, .885])
const deckY = spline([-2.1, .665], [-1.6, .735], [-1.2, .775], [-.6, .83], [.1, .85], [.75, .87], [1.4, .89], [1.8, .905], [2.1, .915])
// Fore and aft relief of the two bumpers by height: ducktail lip, recessed lamp panel, bumper shelf, tuck-in.
const tailRelief = spline([.2, -.12], [.33, -.03], [.45, .03], [.575, .042], [.635, -.008], [.72, -.026], [.81, -.012], [.87, .035], [.93, .055])
const noseRelief = spline([.2, .06], [.33, 0], [.48, -.02], [.6, .03], [.72, .13])

// Lower body, right-hand side. |u| <= 1 runs along the car, 1..2 turns the corner, 2..3 crosses the end face to
// the centreline. Negative u is the nose.
const body: Surface = (u, v) => {
  const end = Math.abs(u), nose = u < 0, r = nose ? NOSE_RADIUS : TAIL_RADIUS
  const turn = Math.min(1, Math.max(0, end - 1)) * Math.PI / 2
  let z = lerp(NOSE + NOSE_RADIUS, TAIL - TAIL_RADIUS, (Math.min(1, Math.max(-1, u)) + 1) / 2)
  if (end > 1) z += (nose ? -r : r) * Math.sin(turn)
  const sx = sillX(z), wx = waistX(z), hx = shoulderX(z), hy = shoulderY(z), top = deckY(z)
  let [x, y] = section([[sx - .04, .2], [sx - .005, .225], [sx, .36], [wx, .52], [wx + .004, hy - .135], [hx + .058, hy - .012],
    [hx - .035, hy + .02], [hx * .55, top], [0, top]], v)
  // Rolled lips around the wheel openings.
  const axle = z < 0 ? FRONT : REAR
  x += .017 * Math.exp(-(((Math.hypot(z - axle, y - WHEEL_Y) - ARCH) / .045) ** 2)) * smoothstep(x, .5, .8)
  const inset = r * (1 - Math.cos(turn))
  x -= inset * smoothstep(x, 0, .8)
  y -= inset * (nose ? .5 : .22) * (y - .5) / .4
  if (end > 2) x *= 3 - end
  const w = nose ? 1 - smoothstep(z, NOSE, -1.56) : smoothstep(z, 1.76, TAIL)
  z += w * (nose ? .27 * (x / .9) ** 2 + noseRelief(y) : tailRelief(y) - .17 * (x / .9) ** 2)
  return new THREE.Vector3(x, y, z)
}

const cabinX = spline([-1, .74], [-.5, .765], [0, .775], [.5, .765], [1, .715], [1.5, .625], [2, .52])
const roofX = spline([-1, .56], [-.5, .575], [0, .58], [.5, .565], [1, .52], [1.5, .455], [2, .39])
const roofY = spline([-1, .755], [-.55, .995], [-.08, 1.215], [.3, 1.282], [.7, 1.258], [1.2, 1.13], [1.65, .985], [2, .88])

// Greenhouse, right-hand side. u is z on the centreline; both screens wrap towards the doors.
const cabin: Surface = (u, v) => {
  const base = shoulderY(u) - .05, h = roofY(u) - base, bx = cabinX(u), rx = roofX(u)
  const [x, y] = section([[bx, base], [bx - .012, base + h * .25], [lerp(bx, rx, .55), base + h * .66], [rx + .035, base + h * .95],
    [rx - .09, base + h * .995], [rx * .5, base + h], [0, base + h]], v)
  const wrap = .22 * (1 - smoothstep(u, -.45, .4)) - .13 * smoothstep(u, .6, 1.3)
  return new THREE.Vector3(x, y, u + wrap * (x / .72) ** 2)
}

// Position and outward normal, lifted off the surface so that lines and lenses sit on the paint.
function at(surface: Surface, u: number, v: number, lift = 0): Vertex {
  const e = 1e-3, p = surface(u, v)
  const du = surface(u + e, v).sub(surface(u - e, v)), dv = surface(u, Math.min(1, v + e)).sub(surface(u, Math.max(0, v - e)))
  const n = dv.cross(du)
  // The end faces' section lines run parallel to the car's width near the centreline, so take their relief directly.
  if (surface === body && u >= 2) n.set(.34 * p.x / .81, (tailRelief(p.y - e) - tailRelief(p.y + e)) / (2 * e), 1)
  if (surface === body && u <= -2) n.set(.54 * p.x / .81, (noseRelief(p.y + e) - noseRelief(p.y - e)) / (2 * e), -1)
  // Roll over the top edge into the deck.
  if (surface === body && Math.abs(u) >= 2) n.y += 2.6 * smoothstep(v, .75, .86)
  n.normalize()
  return { p: p.addScaledVector(n, lift), n }
}

// Section parameter at a given height on the flank or end face.
function rise(surface: Surface, u: number, y: number) {
  let lo = 0, hi = .74
  for (let i = 0; i < 18; i++) {
    const mid = (lo + hi) / 2
    if (surface(u, mid).y < y) lo = mid
    else hi = mid
  }
  return lo
}

const along = (z: number) => (z - NOSE - NOSE_RADIUS) / (TAIL - TAIL_RADIUS - NOSE - NOSE_RADIUS) * 2 - 1

// Triangulates a vertex grid. Faces follow their vertex normals; collapsed triangles are dropped.
function grid(part: Part, columns: number, rows: number, vertex: (i: number, j: number) => Vertex, hex: number, mirror = true) {
  const color = new THREE.Color(hex), a = new THREE.Vector3(), b = new THREE.Vector3()
  const vertices: Vertex[] = []
  for (let i = 0; i <= columns; i++) for (let j = 0; j <= rows; j++) vertices.push(vertex(i, j))
  for (const side of mirror ? [1, -1] : [1]) {
    const first = part.position.length / 3
    for (const { p, n } of vertices) {
      part.position.push(p.x * side, p.y, p.z)
      part.normal.push(n.x * side, n.y, n.z)
      part.color.push(color.r, color.g, color.b)
    }
    for (let i = 0; i < columns; i++) for (let j = 0; j < rows; j++) {
      const k = i * (rows + 1) + j
      for (const [o, q, r] of [[k, k + rows + 1, k + 1], [k + 1, k + rows + 1, k + rows + 2]]) {
        const facing = a.subVectors(vertices[q].p, vertices[o].p).cross(b.subVectors(vertices[r].p, vertices[o].p))
        if (facing.lengthSq() < 1e-13) continue
        const out = facing.dot(vertices[o].n) + facing.dot(vertices[q].n) + facing.dot(vertices[r].n)
        if (out * side > 0) part.index.push(first + o, first + q, first + r)
        else part.index.push(first + o, first + r, first + q)
      }
    }
  }
}

// Constant-width strip that follows a surface: shut lines, window seals and light guides.
function ribbon(part: Part, surface: Surface, path: [number, number][], width: number, lift: number, hex: number, mirror = true) {
  const line = path.map(([u, v]) => at(surface, u, v, lift))
  const closed = line[0].p.distanceTo(line[line.length - 1].p) < 1e-4
  grid(part, line.length - 1, 1, (i, j) => {
    const { p, n } = line[i]
    const before = line[i ? i - 1 : closed ? line.length - 2 : 0].p, after = line[i < line.length - 1 ? i + 1 : closed ? 1 : i].p
    const across = after.clone().sub(before).cross(n).normalize()
    return { p: p.clone().addScaledVector(across, (j - .5) * width), n }
  }, hex, mirror)
}

// Revolves [axial, radius] pairs around an axle or an exhaust pipe.
function lathe(part: Part, profile: [number, number][], centre: [number, number, number], axis: 'x' | 'z', segments: number, hex: number) {
  grid(part, segments, profile.length - 1, (i, j) => {
    const angle = i / segments * 2 * Math.PI, c = Math.cos(angle), s = Math.sin(angle)
    const [a0, r0] = profile[Math.max(0, j - 1)], [a1, r1] = profile[Math.min(profile.length - 1, j + 1)]
    const l = Math.hypot(a1 - a0, r1 - r0), na = (r0 - r1) / l, nr = (a1 - a0) / l, [a, r] = profile[j]
    return axis === 'x'
      ? { p: new THREE.Vector3(centre[0] + a, centre[1] + r * c, centre[2] + r * s), n: new THREE.Vector3(na, nr * c, nr * s) }
      : { p: new THREE.Vector3(centre[0] + r * c, centre[1] + r * s, centre[2] + a), n: new THREE.Vector3(nr * c, nr * s, na) }
  }, hex)
}

function shell(paint: Part, trim: Part) {
  const stations: number[] = []
  for (const u of [-3, -2.66, -2.33, -2, -1.75, -1.5, -1.25]) stations.push(u)
  for (const z of [-1.82, -1.69]) stations.push(along(z))
  for (const axle of [FRONT, REAR]) {
    stations.push(along(axle - ARCH - 1e-4))
    for (let i = 0; i <= 10; i++) stations.push(along(axle - ARCH * Math.cos(i / 10 * Math.PI)))
    stations.push(along(axle + ARCH + 1e-4))
    if (axle === FRONT) for (const z of [-.68, -.45, -.2, .1, .4, .67, .87]) stations.push(along(z))
  }
  for (const u of [along(1.85), 1, 1.25, 1.5, 1.75, 2, 2.3, 2.65, 3]) stations.push(u)
  const rows = [0, .06, .14, .22, .29, .36, .43, .49, .55, .61, .67, .74, .86, 1]
  const vertex = (i: number, j: number) => {
    const u = stations[i], z = (u + 1) / 2 * (TAIL - TAIL_RADIUS - NOSE - NOSE_RADIUS) + NOSE + NOSE_RADIUS
    const d = Math.abs(z - (z < 0 ? FRONT : REAR))
    // Squeeze the flank rows upwards to open the wheel arch; rows above the shoulder stay put.
    const low = d <= ARCH + 1e-6 ? rise(body, u, WHEEL_Y + Math.sqrt(Math.max(0, ARCH * ARCH - d * d))) : 0
    return at(body, u, Math.max(rows[j], low + (.61 - low) * rows[j] / .61))
  }
  const first = stations.findIndex((u) => u > along(-.5)), last = stations.findIndex((u) => u > along(.6))
  // The deck under the greenhouse is never visible.
  grid(paint, stations.length - 1, 12, vertex, 0xffffff)
  grid(paint, first, 1, (i, j) => vertex(i, j + 12), 0xffffff)
  grid(paint, stations.length - 1 - last, 1, (i, j) => vertex(i + last, j + 12), 0xffffff)
  for (const axle of [FRONT, REAR]) {
    const arc = (i: number, inward: number) => {
      const c = -Math.cos(i / 10 * Math.PI), s = Math.sin(i / 10 * Math.PI), u = along(axle + ARCH * c)
      const p = body(u, rise(body, u, WHEEL_Y + ARCH * s))
      p.x -= inward
      return { p, n: new THREE.Vector3(0, -s, -c) }
    }
    grid(paint, 10, 1, (i, j) => arc(i, j * .035), 0xffffff)
    grid(trim, 10, 2, (i, j) => j < 2 ? arc(i, .035 + j * .29)
      : { p: new THREE.Vector3(.57, WHEEL_Y - .1, axle), n: new THREE.Vector3(1, 0, 0) }, 0x050505)
  }
  // Floor and black sills close the shell from below.
  grid(trim, 3, 1, (i, j) => ({ p: new THREE.Vector3(j * [.6, .56, .56, .6][i], .205, [-1.85, -.75, .95, 1.9][i]), n: new THREE.Vector3(0, -1, 0) }), 0x060606)
  grid(trim, 1, 1, (i, j) => ({ p: new THREE.Vector3(j ? .80 : .5, .205, [-.82, 1.02][i]), n: new THREE.Vector3(0, -1, 0) }), 0x060606)
  grid(trim, 5, 1, (i, j) => {
    const u = along(lerp(FRONT + ARCH + .005, REAR - ARCH - .005, i / 5))
    return at(body, u, rise(body, u, j ? .262 : .201), .006)
  }, 0x0b0c0e)

  const roof = [-.86, -.7, -.52, -.34, -.18, -.04, .1, .28, .48, .7, .92, 1.14, 1.36, 1.56, 1.76, 1.92]
  const pillars = [.02, .16, .3, .42, .5, .58, .67, .8, 1]
  grid(paint, roof.length - 1, pillars.length - 1, (i, j) => at(cabin, roof[i], pillars[j]), 0xffffff)
}

function glazing(glass: Part, trim: Part, metal: Part) {
  // Side glass tapers to a point behind the door; its lower edge follows the shoulder.
  const side = (s: number, t: number): [number, number] => {
    const u = lerp(-.62, 1.2, s)
    const low = rise(cabin, u, shoulderY(cabin(u, .2).z) + .04)
    const high = lerp(Math.max(low, .435), low, s < .6 ? 0 : ((s - .6) / .4) ** 2.2)
    return [u, lerp(low, high, t)]
  }
  grid(glass, 14, 3, (i, j) => at(cabin, ...side(i / 14, j / 3), .006), 0xffffff)
  const sill = Array.from({ length: 13 }, (_, i) => side(i / 12, 0)), rail = Array.from({ length: 17 }, (_, i) => side(i / 16, 1))
  ribbon(metal, cabin, sill, .015, .010, 0x8d9297)
  ribbon(trim, cabin, rail, .017, .009, 0x08090a)
  ribbon(trim, cabin, [side(.655, 0), side(.64, .5), side(.62, 1)], .04, .009, 0x08090a)

  for (const [from, to, edge] of [[-.76, -.1, .565], [.66, 1.5, .575]]) {
    // Rounded corners: the pane narrows near its upper and lower edges.
    const pane = (s: number, t: number): [number, number] => {
      const corner = Math.max(0, Math.abs(s - .5) - .4) / .1
      return [lerp(from, to, s), lerp(edge + .055 * (1 - Math.sqrt(1 - Math.min(1, corner) ** 2)), 1, t)]
    }
    const steps = [0, .03, .1, .3, .5, .7, .9, .97, 1]
    grid(glass, 8, 4, (i, j) => at(cabin, ...pane(steps[i], j / 4), .006), 0xffffff)
    const seal: [number, number][] = [1, .66, .33].map((t) => pane(0, t))
    for (const s of steps) seal.push(pane(s, 0))
    for (const t of [.33, .66, 1]) seal.push(pane(1, t))
    ribbon(trim, cabin, seal, .026, .0085, 0x08090a)
  }
}

function details(paint: Part, trim: Part, metal: Part, lamp: Part) {
  const black = 0x090a0c, seam = 0x030405
  const onBody = (z: number, y: number): [number, number] => [along(z), rise(body, along(z), y)]
  const around = (u: number, y: number): [number, number] => [u, rise(body, u, y)]
  // Lamp panel, diffuser and the lower grille.
  const panel = [3, 2.7, 2.4, 2.15, 1.95, 1.75, 1.55, 1.36]
  grid(trim, 7, 3, (i, j) => at(body, ...around(panel[i], lerp(.648, .806, j / 3)), .009), black)
  const skirt = [3, 2.75, 2.5, 2.25, 2.0, 1.75]
  grid(trim, 5, 2, (i, j) => at(body, ...around(skirt[i], lerp(.212, i < 4 ? .385 : .31, j / 2)), .009), black)
  const intake = [-3, -2.75, -2.5, -2.25]
  grid(trim, 3, 2, (i, j) => at(body, ...around(intake[i], lerp(.24, i < 3 ? .42 : .36, j / 2)), .006), black)
  for (const x of [.13, .30]) grid(trim, 2, 2, (i, j) => ({
    p: new THREE.Vector3(x + (i === 1 ? 0 : (i - 1) * .009), lerp(.2, .345, j / 2), (i === 1 ? 2.115 : 1.98) - .025 * (2 - j)),
    n: new THREE.Vector3(i - 1, 0, .8).normalize()
  }), 0x17191c)

  // Tail lamps: fluted red lens, a brighter light guide around it, clear reversing lens inboard.
  const brakeStart = lamp.position.length / 3
  const lens = [2.60, 2.50, 2.40, 2.30, 2.20, 2.10, 2.0, 1.87, 1.74, 1.61, 1.48]
  grid(lamp, 10, 2, (i, j) => {
    const vertex = at(body, ...around(lens[i], lerp(.672, .783, j / 2)), j === 1 ? .020 : .015)
    vertex.n.x += i % 2 ? .28 : -.28
    vertex.n.y += (j - 1) * .3
    vertex.n.normalize()
    return vertex
  }, 0x8e0508)
  const guide: [number, number][] = [2.56, 2.36, 2.16, 1.98, 1.78, 1.55].map((u) => around(u, .767))
  for (const u of [1.55, 1.78, 1.98, 2.16, 2.36, 2.56]) guide.push(around(u, .688))
  guide.push(guide[0])
  const guideStart = lamp.position.length / 3
  ribbon(lamp, body, guide, .013, .023, 0xff2a20)
  const guideEnd = lamp.position.length / 3
  const reverseStart = metal.position.length / 3
  grid(metal, 2, 1, (i, j) => at(body, ...around(lerp(2.32, 2.16, i / 2), lerp(.704, .751, j)), .025), 0xe8ecee)
  const reverseEnd = metal.position.length / 3
  grid(lamp, 2, 1, (i, j) => at(body, ...around(lerp(1.98, 1.76, i / 2), lerp(.704, .751, j)), .025), 0xe85a08)
  for (const u of [2.44, 2.34, 2.14, 2.02, 1.72]) ribbon(trim, body, [around(u, .696), around(u, .759)], .007, .026, 0x140203)
  grid(lamp, 2, 1, (i, j) => at(body, ...around(lerp(2.02, 1.7, i / 2), lerp(.425, .447, j)), .006), 0xa00a0c)
  const centreStart = lamp.position.length / 3
  grid(lamp, 2, 1, (i, j) => at(body, ...around(lerp(3, 2.78, i / 2), lerp(.842, .853, j)), .008), 0x9c0709)
  // Headlamps with two projectors each.
  const front = [-2.45, -2.25, -2.05, -1.8, -1.55, -1.3]
  grid(trim, 5, 2, (i, j) => at(body, ...around(front[i], lerp(.535 + i * .008, .597 + i * .009, j / 2)), .005), 0x15181b)
  for (const u of [-2.2, -1.85]) grid(metal, 2, 1, (i, j) => at(body, ...around(u + (i - 1) * .1, lerp(.556, .602, j)), .011), 0xf4f7fa)

  // Shut lines.
  ribbon(trim, body, [[-.57, .81], [-.58, .7], [-.585, .58], [-.58, .45], [-.56, .345], [-.52, .30], [.1, .295], [.58, .305],
    [.66, .34], [.72, .45], [.775, .58], [.79, .70], [.775, .84]].map(([z, y]) => onBody(z, y)), .008, .006, seam)
  ribbon(trim, body, [[along(1.46), .80], [along(1.62), .765], [along(1.78), .75], [1, .74], [1.4, .728], [1.8, .70], [2.0, .665],
    around(2.12, .826), around(2.4, .822), around(2.7, .822), around(3, .822)], .009, .006, seam)
  ribbon(trim, body, [onBody(1.752, .50), onBody(1.80, .575), around(1, .612), around(1.2, .63), around(1.36, .645)], .008, .006, seam)
  ribbon(trim, body, [onBody(-1.55, .5), onBody(-1.68, .53), around(-1.1, .545), around(-1.3, .56)], .008, .006, seam)
  ribbon(trim, body, [[along(-.62), .73], [along(-1), .74], [along(-1.4), .75], [-1, .755], [-1.6, .74], [-2, .72], [-2.4, .74], [-3, .76]], .008, .006, seam)
  ribbon(trim, body, Array.from({ length: 13 }, (_, i) => onBody(1.2 + .058 * Math.cos(i / 6 * Math.PI), .795 + .05 * Math.sin(i / 6 * Math.PI))), .007, .006, seam, false)
  // Flush door handle in a dark recess and the vent behind the front wheel.
  ribbon(trim, body, [onBody(.49, .712), onBody(.60, .717), onBody(.70, .722)], .034, .004, seam)
  ribbon(metal, body, [onBody(.50, .716), onBody(.60, .721), onBody(.69, .726)], .017, .010, 0x8d9297)
  ribbon(trim, body, [onBody(-.765, .43), onBody(-.735, .53), onBody(-.71, .64)], .03, .004, seam)

  // Door mirrors.
  grid(trim, 1, 2, (i, j) => ({ p: new THREE.Vector3([.76, .86][i], [.87, .91][i] + [0, .022, 0][j], -.33 + (j - 1) * .035), n: new THREE.Vector3(0, 1, j - 1).normalize() }), black)
  grid(paint, 5, 7, (i, j) => {
    const a = i / 5 * Math.PI / 2, b = j / 7 * 2 * Math.PI, n = new THREE.Vector3(Math.cos(b) * Math.sin(a), Math.sin(b) * Math.sin(a), -Math.cos(a))
    return { p: new THREE.Vector3(.915 + .105 * n.x, .945 + .062 * n.y, -.31 + .095 * n.z), n }
  }, 0xffffff)
  grid(metal, 1, 7, (i, j) => {
    const b = j / 7 * 2 * Math.PI
    return { p: new THREE.Vector3(.915 + i * .098 * Math.cos(b), .945 + i * .056 * Math.sin(b), -.309), n: new THREE.Vector3(0, 0, 1) }
  }, 0x59636b)

  // Twin round tailpipes on each side.
  for (const x of [.435, .54]) {
    lathe(metal, [[-.12, .043], [.0, .044], [.008, .040], [0, .036]], [x, .30, 2.075], 'z', 12, 0x767675)
    lathe(trim, [[0, .037], [-.03, 0]], [x, .30, 2.075], 'z', 12, 0x040404)
  }

  // Number plate with an invalid registration, drawn from 5 x 7 letter cells.
  const plate = (x0: number, x1: number, y0: number, y1: number, lift: number, hex: number) => grid(trim, 1, 1, (i, j) => ({
    p: new THREE.Vector3(i ? x1 : x0, .727 + (j ? y1 : y0), 2.092 + lift - (j ? y1 : y0) * .06), n: new THREE.Vector3(0, .06, 1).normalize()
  }), hex, false)
  plate(-.264, .264, -.059, .059, 0, 0x0c0d0f)
  plate(-.258, .258, -.053, .053, .0015, 0xe4e5df)
  plate(-.258, -.222, -.053, .053, .003, 0x123c9c)
  const glyphs: Record<string, number[]> = {
    G: [14, 17, 16, 23, 17, 17, 14], R: [30, 17, 17, 30, 20, 18, 17], E: [31, 16, 16, 30, 16, 16, 31],
    U: [17, 17, 17, 17, 17, 17, 14], S: [15, 16, 16, 14, 1, 1, 30], 1: [4, 12, 4, 4, 4, 4, 14]
  }
  for (const [n, letter] of [...'GREUSS 1'].entries()) for (const [row, bits] of (glyphs[letter] ?? []).entries()) {
    for (let from = 0; from < 5; from++) {
      if (!(bits >> (4 - from) & 1)) continue
      let to = from
      while (to < 5 && bits >> (4 - to) & 1) to++
      const x = -.196 + n * .056, y = .036 - row * .0103
      plate(x + from * .0082, x + to * .0082, y - .0103, y, .003, 0x101214)
      from = to
    }
  }
  return { brakeStart, guideStart, guideEnd, centreStart, reverseStart, reverseEnd }
}

export const wheelAxles = [
  { z: FRONT, face: .872, width: .225, radius: WHEEL_Y },
  { z: REAR, face: .925, width: .255, radius: WHEEL_Y }
]

function wheels(trim: Part, metal: Part) {
  for (const { z, face, width } of wheelAxles) {
    const centre: [number, number, number] = [face, WHEEL_Y, z]
    lathe(trim, [[-width, .25], [-width, .305], [-width + .025, .33], [-.03, .33], [-.006, .315], [0, .285], [-.012, .243]], centre, 'x', 24, 0x0c0c0d)
    lathe(metal, [[-.014, .247], [-.004, .240], [-.012, .226], [-.11, .215]], centre, 'x', 24, 0x858b91)
    lathe(metal, [[-.085, .185], [-.085, .06]], centre, 'x', 16, 0x4a4c4f)
    lathe(trim, [[-.115, .222], [-.115, 0]], centre, 'x', 12, 0x050505)
    lathe(metal, [[-.03, .058], [-.018, .045], [-.016, 0]], centre, 'x', 10, 0x777a7d)
    lathe(trim, [[-.015, .023], [-.014, 0]], centre, 'x', 12, 0x1c2024)
    for (let i = 0; i < 5; i++) {
      const a = i * Math.PI * .4
      lathe(trim, [[0, .008], [.002, 0]], [face - .015, WHEEL_Y + .036 * Math.cos(a), z + .036 * Math.sin(a)], 'x', 6, 0x282c30)
    }
    // Five twin spokes, dished towards the hub, with shaded flanks.
    for (let s = 0; s < 10; s++) {
      const angle = (Math.floor(s / 2) + (s % 2 ? .19 : -.19)) / 5 * 2 * Math.PI
      const root = (Math.floor(s / 2) + (s % 2 ? .13 : -.13)) / 5 * 2 * Math.PI
      const edge = (t: number, across: number, depth: number) => {
        const r = lerp(.04, .23, t), a = lerp(root, angle, t), w = lerp(.02, .0125, t) * across
        return new THREE.Vector3(face - lerp(.03, .012, t * t) - depth, WHEEL_Y + r * Math.cos(a) - w * Math.sin(a), z + r * Math.sin(a) + w * Math.cos(a))
      }
      grid(metal, 1, 1, (i, j) => ({ p: edge(j, i * 2 - 1, 0), n: new THREE.Vector3(1, .12 * Math.cos(angle), .12 * Math.sin(angle)).normalize() }), 0xc2c7cc)
      for (const across of [-1, 1]) grid(metal, 1, 1, (i, j) => ({
        p: edge(j, across * (1 + i * .3), i * .035), n: new THREE.Vector3(.3, -Math.sin(angle) * across, Math.cos(angle) * across).normalize()
      }), 0x63686d)
    }
  }
}

export function carObject() {
  const [paint, glass, trim, metal, lamp] = Array.from({ length: 5 }, (): Part => ({ position: [], normal: [], color: [], index: [] }))
  shell(paint, trim)
  glazing(glass, trim, metal)
  const lenses = details(paint, trim, metal, lamp)
  // Wheels are appended to the existing material batches. The preview can
  // animate just this suffix without splitting the meshes or adding draws.
  const wheelStart = new Map([trim, metal].map(part => [part, part.position.length / 3]))
  wheels(trim, metal)
  const car = new THREE.Group()
  for (const [part, material] of [
    [paint, new THREE.MeshPhysicalMaterial({ name: 'paint', color: 0x103662, roughness: .31, metalness: .66, clearcoat: 1, clearcoatRoughness: .105 })],
    [glass, new THREE.MeshStandardMaterial({ name: 'glass', color: 0x0b1015, roughness: .08, metalness: .1 })],
    [trim, new THREE.MeshStandardMaterial({ name: 'trim', vertexColors: true, roughness: .72 })],
    [metal, new THREE.MeshStandardMaterial({ name: 'metal', vertexColors: true, roughness: .26, metalness: .86 })],
    [lamp, new THREE.MeshStandardMaterial({ name: 'lamp', vertexColors: true, roughness: .16, emissive: 0x2c0102 })]
  ] as const) {
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(part.position, 3))
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(part.normal, 3))
    if (material.vertexColors) geometry.setAttribute('color', new THREE.Float32BufferAttribute(part.color, 3))
    geometry.setIndex(part.index)
    if (wheelStart.has(part)) geometry.userData.wheelStart = wheelStart.get(part)
    const mesh = new THREE.Mesh(geometry, material)
    mesh.name = material.name
    mesh.castShadow = mesh.receiveShadow = true
    car.add(mesh)
  }
  car.userData.lenses = lenses
  car.name = 'car'
  return car
}
