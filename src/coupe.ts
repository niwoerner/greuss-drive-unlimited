// Original metallic blue coupé for the chase benchmark, generated from section curves. No copied geometry,
// textures or branding. Forward is -Z, ground is y = 0, axles at z = -1.2 and +1.4, tyre radius 0.33 m.
// Fuji Drift's finishes suggested splitting paint, glass, lens and metal by material; none of its code is used.
import * as THREE from 'three'

type Part = { position: number[]; normal: number[]; color: number[]; index: number[] }
type Surface = (u: number, v: number) => THREE.Vector3
type Vertex = { p: THREE.Vector3; n: THREE.Vector3 }

const WHEEL_Y = 0.33, ARCH = 0.378, FRONT = -1.2, REAR = 1.4
const NOSE = -2.1, TAIL = 2.1, NOSE_RADIUS = 0.23, TAIL_RADIUS = 0.17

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
const shoulderY = spline([-2.1, .692], [-1.6, .765], [-1.2, .815], [-.6, .82], [.1, .825], [.75, .86], [1.4, .915], [1.8, .91], [2.1, .885])
const deckY = spline([-2.1, .706], [-1.6, .735], [-1.2, .775], [-.6, .83], [.1, .85], [.75, .87], [1.4, .89], [1.8, .905], [2.1, .915])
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
  // A pressed ridge over each wing catches the sky along the bonnet
  // and rear haunches. Fade it out before the bumpers and doors.
  const wing = 1 - smoothstep(Math.abs(z - axle), .18, .64)
  y += .021 * wing * smoothstep(v, .61, .74) * (1 - smoothstep(v, .74, .86))
  const inset = r * (1 - Math.cos(turn))
  x -= inset * smoothstep(x, 0, .8)
  y -= inset * (nose ? .41 : .11) * (y - .5) / .4
  if (end > 2) x *= 3 - end
  const w = nose ? 1 - smoothstep(z, NOSE, -1.56) : smoothstep(z, 1.76, TAIL)
  z += w * (nose ? .182 * (x / .9) ** 2 + noseRelief(y) : tailRelief(y) - .17 * (x / .9) ** 2)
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
  // Raised buttresses frame the rear screen between its seal and the side glass.
  const rail = smoothstep(v, .44, .5) * (1 - smoothstep(v, .5, .565))
  const height = .019 * smoothstep(u, .3, .95) * (1 - smoothstep(u, 1.35, 1.8))
  return new THREE.Vector3(x, y + rail * height, u + wrap * (x / .72) ** 2)
}

// Position and outward normal, lifted off the surface so that lines and lenses sit on the paint.
function at(surface: Surface, u: number, v: number, lift = 0): Vertex {
  const e = 1e-3, p = surface(u, v)
  const du = surface(u + e, v).sub(surface(u - e, v)), dv = surface(u, Math.min(1, v + e)).sub(surface(u, Math.max(0, v - e)))
  const n = dv.cross(du)
  // The end faces' section lines run parallel to the car's width near the centreline, so take their relief directly.
  if (surface === body && u >= 2) n.set(.34 * p.x / .81, (tailRelief(p.y - e) - tailRelief(p.y + e)) / (2 * e), 1)
  if (surface === body && u <= -2) n.set(.364 * p.x / .81, (noseRelief(p.y + e) - noseRelief(p.y - e)) / (2 * e), -1)
  // Roll over the top edge into the deck.
  if (surface === body && Math.abs(u) >= 2) n.y += 2.6 * smoothstep(v, .72, .87)
  // Avoid a centreline seam in the clearcoat on mirrored panels.
  if (v >= .999 && Math.abs(u) < 2) n.x = 0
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
  const arcSteps = 14
  const stations: number[] = []
  for (const u of [-3, -2.66, -2.33, -2, -1.75, -1.5, -1.25]) stations.push(u)
  for (const z of [NOSE + NOSE_RADIUS, -1.70]) stations.push(along(z))
  for (const axle of [FRONT, REAR]) {
    stations.push(along(axle - ARCH - 1e-4))
    for (let i = 0; i <= arcSteps; i++) stations.push(along(axle - ARCH * Math.cos(i / arcSteps * Math.PI)))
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
      const c = -Math.cos(i / arcSteps * Math.PI), s = Math.sin(i / arcSteps * Math.PI), u = along(axle + ARCH * c)
      const p = body(u, rise(body, u, WHEEL_Y + ARCH * s))
      p.x -= inward
      return { p, n: new THREE.Vector3(0, -s, -c) }
    }
    grid(paint, arcSteps, 1, (i, j) => arc(i, j * .021), 0xffffff)
    grid(trim, arcSteps, 2, (i, j) => j < 2 ? arc(i, .021 + j * .31)
      : { p: new THREE.Vector3(.57, WHEEL_Y - .1, axle), n: new THREE.Vector3(1, 0, 0) }, 0x050505)
    // Close the vertical returns at the ends of the arch, including
    // the dark inner fender below the hub. Visible at full steering lock.
    for (const sign of [-1, 1]) {
      const u = along(axle + sign * ARCH)
      grid(trim, 2, 1, (i, j) => {
        const p = body(u, rise(body, u, j ? WHEEL_Y : .2))
        if (i === 1) p.x -= .331
        if (i === 2) p.set(.57, p.y, axle)
        return { p, n: new THREE.Vector3(i * .65, 0, -sign).normalize() }
      }, 0x090a0d)
    }
  }
  // Floor and black sills close the shell from below.
  grid(trim, 3, 1, (i, j) => ({ p: new THREE.Vector3(j * [.6, .56, .56, .6][i], .205, [-1.85, -.75, .95, 1.9][i]), n: new THREE.Vector3(0, -1, 0) }), 0x060606)
  grid(trim, 1, 1, (i, j) => ({ p: new THREE.Vector3(j ? .80 : .5, .205, [-.82, 1.02][i]), n: new THREE.Vector3(0, -1, 0) }), 0x060606)
  grid(trim, 5, 1, (i, j) => {
    const u = along(lerp(FRONT + ARCH + .005, REAR - ARCH - .005, i / 5))
    return at(body, u, rise(body, u, j ? .262 : .201), .006)
  }, 0x0b0c0e)

  const roof = [-.86, -.7, -.52, -.34, -.18, -.04, .1, .28, .48, .7, .92, 1.14, 1.36, 1.56, 1.76, 1.92]
  const pillars = [.02, .16, .3, .435, .47, .5, .535, .565, .67, .8, 1]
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
  ribbon(trim, cabin, Array.from({ length: 7 }, (_, i) => side(.655 - .035 * i / 6, i / 6)), .047, .013, 0x08090a)

  for (const [from, to, edge] of [[-.76, -.1, .565], [.66, 1.5, .575]]) {
    // Rounded corners: the pane narrows near its upper and lower edges.
    const pane = (s: number, t: number): [number, number] => {
      const corner = Math.max(0, Math.abs(s - .5) - .4) / .1
      return [lerp(from, to, s), lerp(edge + .055 * (1 - Math.sqrt(1 - Math.min(1, corner) ** 2)), 1, t)]
    }
    const steps = [0, .03, .1, .3, .5, .7, .9, .97, 1]
    grid(glass, 8, 6, (i, j) => at(cabin, ...pane(steps[i], j / 6), .008), 0xffffff)
    const seal: [number, number][] = [1, .66, .33].map((t) => pane(0, t))
    for (const s of steps) seal.push(pane(s, 0))
    for (const t of [.33, .66, 1]) seal.push(pane(1, t))
    ribbon(trim, cabin, seal, .026, .012, 0x08090a)
    if (from < 0) {
      // Wipers at the base of the windscreen.
      ribbon(trim, cabin, Array.from({ length: 10 }, (_, i) => pane(.06 + .061 * i / 9, .10 + .81 * i / 9)), .012, .014, 0x080a0b)
      ribbon(trim, cabin, [pane(.105, .85), pane(.058, .54), pane(0, .27)], .012, .021, 0x121418)
    }
  }
}

function details(paint: Part, trim: Part, metal: Part, lamp: Part) {
  const black = 0x090a0c, seam = 0x030405
  const onBody = (z: number, y: number): [number, number] => [along(z), rise(body, along(z), y)]
  const around = (u: number, y: number): [number, number] => [u, rise(body, u, y)]
  // Lamp panel, diffuser and the lower grille.
  const panel = [3, 2.7, 2.4, 2.15, 1.95, 1.75, 1.55, 1.36]
  grid(trim, 7, 3, (i, j) => at(body, ...around(panel[i], lerp(.648, .806, j / 3)), .009), black)
  // Rise between the tailpipes to expose the central diffuser.
  const skirt = [3, 2.75, 2.54, 2.42, 2.25, 2.0, 1.75]
  const crest = [.447, .447, .428, .385, .385, .31, .31]
  grid(trim, skirt.length - 1, 3, (i, j) => at(body, ...around(skirt[i], lerp(.212, crest[i], j / 3)), .013), black)
  // Grilles, turning vanes and splitter follow the radiused front bumper.
  const intake = [-3, -2.84, -2.67, -2.53, -2.41, -2.28, -2.20]
  const grille = (path: number[], low: number, high: number, lift: number, shade: number, part = trim) => {
    const m = high - low > .07 ? 2 : 1
    grid(part, path.length - 1, m, (i, j) => at(body, ...around(path[i], lerp(low, high, j / m)), lift), shade)
  }
  grid(trim, 6, 3, (i, j) => at(body, ...around(intake[i], lerp(.254 + .024 * smoothstep(i, 4, 6), .478 - .091 * smoothstep(i, 2, 6), j / 3)), .013), black)
  for (const h of [.275, .302, .329, .356, .383]) grille(intake.slice(0, -1), h, h + .009, .019, 0x353a41)
  const vent = [-2.10, -1.96, -1.82, -1.68, -1.54, -1.41]
  grid(trim, 5, 3, (i, j) => at(body, ...around(vent[i], lerp(.279 + .063 * smoothstep(i, 3, 5), .454 + .036 * i / 5, j / 3)), .011), black)
  for (const h of [.345, .385, .425]) grille(vent.slice(0, -1), h, h + .013, .018, 0x393e47)
  grille(vent, .454, .463, .019, 0x6a737d, metal)
  const chin = [...intake, ...vent, -1.28, -1.11, -1, along(-1.72), along(-1.59)]
  grid(trim, chin.length - 1, 3, (i, j) => {
    const u = chin[i]
    const base = body(u, 0)
    const vertex = at(body, ...around(u, base.y + .023), .006)
    vertex.p.y = [.18, .211, .228, base.y + .016][j] + .003 * smoothstep(i, 10, 14)
    vertex.p.z -= [.016, .029, .017, -.009][j] * (1 - smoothstep(i, 9, 15))
    vertex.p.x += [.016, .02, .014, -.013][j] * smoothstep(i, 6, 11)
    return vertex
  }, 0x191b1e)
  // Recessed sides of the lower intake and splitter. The very bottom
  // of the painted nose curls upward between the wheel arches.
  grid(trim, 11, 1, (i, j) => {
    const u = chin[i]
    const base = body(u, 0)
    const p = body(u, rise(body, u, base.y + .023))
    p.z += j ? .012 : -.011
    p.x *= .974
    p.y = j ? base.y + .03 : .198
    return { p, n: new THREE.Vector3(i / 11, 0, -1).normalize() }
  }, black)
  for (const [u, low, high] of [[-2.20, .281, .387], [-1.41, .34, .487]]) {
    grid(trim, 3, 1, (i, j) => {
      const p = at(body, ...around(u, lerp(low, high, i / 3)), j ? .015 : -.012).p
      return { p, n: new THREE.Vector3(1, 0, .45).normalize() }
    }, black)
  }
  grid(trim, 1, 1, (i, j) => ({
    p: new THREE.Vector3(.435, j ? .31 : .205, i ? -1.92 : -2.038),
    n: new THREE.Vector3(1, 0, 0)
  }), black)
  // Narrow upper grille and central chrome chevron.
  const lip = [-3, -2.86, -2.72, -2.58, -2.46]
  grille(lip, .525, .602, .008, 0x12161a)
  for (const h of [.542, .565, .588]) grille(lip, h, h + .006, .013, 0x434751)
  ribbon(metal, body, [around(-3, .546), around(-2.87, .585)], .012, .022, 0xd4d8de)
  for (const x of [.13, .30]) grid(trim, 2, 2, (i, j) => ({
    p: new THREE.Vector3(x + (i === 1 ? 0 : (i - 1) * .009), lerp(.2, .345, j / 2), (i === 1 ? 2.115 : 1.98) - .025 * (2 - j)),
    n: new THREE.Vector3(i - 1, 0, .8).normalize()
  }), 0x17191c)

  // Tapered lip integrated into the boot lid above the centre stop lamp.
  const roll = [[-.178, -.039], [-.092, -.008], [-.014, 0], [0, -.006], [-.018, -.044]]
  grid(paint, 11, 4, (i, j) => {
    const u = i / 11, [depth, h] = roll[j]
    const x = (.744 + depth * .26) * u
    const z = 2.16 - .298 * x * x + depth * (1 - .79 * u ** 5)
    const y = .937 - .021 * u * u - .033 * u ** 7 + h
    const n = new THREE.Vector3(.175 * u, [.84, .98, .90, .05, -.36][j], [-.51, -.24, .35, .995, .86][j]).normalize()
    return { p: new THREE.Vector3(x, y, z), n }
  }, 0xffffff)
  // Seal the rear edge underneath the body-colour spoiler.
  grid(paint, 11, 1, (i, j) => {
    const u = i / 11, x = .74 * u
    return {
      p: new THREE.Vector3(x, .884 - .065 * u ** 7 + .014 * j, 2.127 - .28 * x * x + j * .017),
      n: new THREE.Vector3(.4 * u, -.15, 1).normalize()
    }
  }, 0xffffff)
  // Roof antenna.
  grid(paint, 6, 6, (i, j) => {
    const a = j * Math.PI / 6, t = i / 6, z = .388 + .197 * t
    const w = .026 * Math.sin(t * Math.PI) ** .45, h = .024 + .046 * smoothstep(t, .12, .87)
    const n = new THREE.Vector3(Math.cos(a), Math.sin(a), .8 * (t - .5)).normalize()
    return { p: new THREE.Vector3(w * Math.cos(a), roofY(z) - .006 + h * Math.sin(a) * Math.sin(t * Math.PI) ** .32, z), n }
  }, 0xffffff, false)
  // Lower edge of the diffuser and the two corner air exits.
  const valance = [3, 2.8, 2.6, 2.4, 2.25, 2.1, 1.96, 1.81, 1.67]
  grid(trim, valance.length - 1, 2, (i, j) => {
    const p = at(body, ...around(valance[i], .234), .011)
    p.p.y = [.162, .193, .232][j] + .018 * smoothstep(i, 4, 8)
    p.p.z += [.045, .053, 0][j]
    return p
  }, 0x13181e)
  ribbon(metal, body, skirt.map((u, i) => around(u, crest[i])), .013, .021, 0x707781)
  // Four swept vanes with a narrow polished leading edge. The inner
  // ends disappear into the valance, clear of the paired tailpipes.
  for (const x of [.113, .283]) {
    const profile = [[.155, 2.051], [.18, 2.10], [.305, 2.134], [.421, 2.139]]
    grid(trim, profile.length - 1, 3, (i, j) => {
      const [y, z] = profile[i]
      const dx = [-.017, -.009, .009, .017][j]
      const p = new THREE.Vector3(x + dx + .11 * (.42 - y), y, z - .22 * x * x - (j === 0 || j === 3 ? .13 : 0))
      const n = new THREE.Vector3([-1, -.4, .4, 1][j], -.18, j === 0 || j === 3 ? .08 : 1).normalize()
      return { p, n }
    }, 0x4a535e)
  }
  const outlet = [1.85, 1.75, 1.65, 1.55, 1.45, 1.35]
  grid(trim, 5, 2, (i, j) => at(body, ...around(outlet[i], lerp(.406 + .032 * i / 5, .549 - .039 * i / 5, j / 2)), .006), 0x11151b)
  for (const y of [.449, .47, .491]) ribbon(trim, body, outlet.slice(0, 5).map(u => around(u, y)), .011, .012, 0x44464b)
  // Narrow recessed parking sensor surrounds.
  for (const u of [2.77, 2.12]) {
    const { p, n } = at(body, ...around(u, .517), .004)
    const t = new THREE.Vector3(n.z, 0, -n.x).normalize()
    const b = n.clone().cross(t)
    grid(trim, 10, 1, (i, j) => {
      const r = j ? .015 : .012, a = i * Math.PI / 5
      return { p: p.clone().addScaledVector(t, r * Math.cos(a)).addScaledVector(b, r * Math.sin(a)), n }
    }, 0x25282b)
  }

  // Tail lamps: fluted red lens, a brighter light guide around it, clear reversing lens inboard.
  const brakeStart = lamp.position.length / 3
  const lens = [2.60, 2.50, 2.40, 2.30, 2.20, 2.10, 2.0, 1.87, 1.74, 1.61, 1.48]
  grid(lamp, 10, 2, (i, j) => {
    const vertex = at(body, ...around(lens[i], lerp(.672, .783, j / 2)), j === 1 ? .020 : .015)
    vertex.n.x += i % 2 ? .28 : -.28
    vertex.n.y += (j - 1) * .3
    vertex.n.normalize()
    return vertex
  }, 0x500509)
  // Two swept guides per side. The outer one turns with the body;
  // keep its corner samples close so the chord clears the fluted lens.
  const guideStart = lamp.position.length / 3
  const guides: [number, number][][] = [
    [[2.55,.768], [2.41,.768], [2.25,.768], [2.18,.768], [2.20,.746], [2.255,.687],
      [2.40,.687], [2.535,.687], [2.565,.705], [2.58,.750]],
    [[2.13,.768], [2.01,.768], [1.87,.768], [1.73,.768], [1.56,.768], [1.54,.748],
      [1.65,.700], [1.72,.687], [1.87,.687], [2.01,.687], [2.20,.687]]
  ]
  for (const path of guides) {
    const guide = path.map(([u, y]) => around(u, y))
    ribbon(lamp, body, [...guide, guide[0]], .016, .026, 0xff3224)
  }
  for (const u of [2.50, 2.45, 2.40, 2.08, 2.03]) {
    ribbon(lamp, body, [around(u, .708), around(u + .036, .746)], .014, .026, 0xe22317)
  }
  const guideEnd = lamp.position.length / 3
  const reverseStart = metal.position.length / 3
  grid(metal, 2, 1, (i, j) => at(body, ...around(lerp(2.36, 2.267 - .035 * j, i / 2), lerp(.707, .747, j)), .025), 0xe8ecee)
  const reverseEnd = metal.position.length / 3
  for (const u of [2.34, 2.31, 2.28, 1.93, 1.88, 1.83]) {
    ribbon(trim, body, [around(u, .704), around(u - .006, .752)], .003, .028, 0x621310)
  }
  ribbon(trim, body, lens.map(u => around(u, .791)), .012, .016, 0x4c0d0e)
  ribbon(metal, body, lens.map(u => around(u, .656)), .006, .013, 0x68676a)
  grid(lamp, 2, 1, (i, j) => at(body, ...around(lerp(1.98, 1.76, i / 2), lerp(.704, .751, j)), .025), 0xe85a08)
  for (const u of [2.38, 2.00, 1.72]) ribbon(trim, body, [around(u, .696), around(u, .759)], .007, .026, 0x140203)
  grid(lamp, 2, 1, (i, j) => at(body, ...around(lerp(2.17, 1.9, i / 2), lerp(.410, .430, j)), .012), 0xa00a0c)
  const centreStart = lamp.position.length / 3
  grid(lamp, 2, 1, (i, j) => at(body, ...around(lerp(3, 2.64, i / 2), lerp(.839, .855, j)), .011), 0x9c0709)
  // Twin round projectors: stepped chrome surrounds, dark sockets and
  // convex glass. Build the rings in the tangent frame of the lamp panel.
  const front = [-2.48, -2.35, -2.22, -2.09, -1.96, -1.83, -1.70, -1.57, -1.44, -1.31, -1.18]
  const high = (i: number) => .613 + i * .0061
  const low = (i: number) => .502 + i * .005 + .056 * smoothstep(i, 6, 10)
  grid(trim, 10, 3, (i, j) => at(body, ...around(front[i], lerp(low(i), high(i), j / 3)), .009), 0x11151a)
  grid(metal, 10, 2, (i, j) => at(body, ...around(front[i], lerp(low(i) + .009, high(i) - .012, j / 2)), .014), 0x333944)
  grid(metal, 2, 1, (i, j) => at(body, ...around(front[7 + i], high(7 + i) - .034 + j * .013), .02), 0xe59428)
  const projector = (u: number, y: number, r: number, d: number, tint: number, part: Part) => {
    const { p, n } = at(body, ...around(u, y), d)
    const right = new THREE.Vector3(-n.z, 0, n.x).normalize()
    const up = right.clone().cross(n).normalize()
    grid(part, 14, 1, (i, j) => {
      const a = i / 7 * Math.PI
      const radial = right.clone().multiplyScalar(Math.cos(a)).addScaledVector(up, Math.sin(a))
      return { p: p.clone().addScaledVector(radial, j * r), n: n.clone().addScaledVector(radial, .4 * j).normalize() }
    }, tint)
  }
  const socketStart = metal.position.length / 3
  const bulbs = [[-2.21, .565], [-1.95, .58]]
  for (const [u, y] of bulbs) {
    projector(u, y, .045, .02, 0xc0c7ca, metal)
    projector(u, y, .037, .023, 0x15181e, trim)
    projector(u, y, .026, .025, 0x697f97, metal)
  }
  const beamStart = metal.position.length / 3
  for (const [u, y] of bulbs) projector(u, y, .014, .028, 0xa0b2c4, metal)
  const beamEnd = metal.position.length / 3
  const pilot = front.map((u, i) => around(u, high(i) - .008))
  pilot.unshift(around(-2.46, .532))
  ribbon(metal, body, pilot, .012, .023, 0xd7e9f4)
  const pilotEnd = metal.position.length / 3
  // Shut lines.
  ribbon(trim, body, [[-.571, .826], [-.575, .798], [-.578, .763], [-.58, .73], [-.58, .7], [-.583, .64], [-.585, .58], [-.583, .51], [-.58, .45], [-.56, .345], [-.52, .30], [.1, .295], [.58, .305],
    [.66, .34], [.72, .45], [.746, .51], [.775, .58], [.784, .645], [.79, .70], [.79, .74], [.786, .79], [.78, .832], [.775, .865]].map(([z, y]) => onBody(z, y)), .007, .008, seam)
  ribbon(trim, body, [[along(1.46), .80], [along(1.62), .765], [along(1.78), .75], [1, .74], [1.4, .728], [1.8, .70], [2.0, .665],
    around(2.12, .826), around(2.4, .822), around(2.7, .822), around(3, .822)], .009, .006, seam)
  ribbon(trim, body, [onBody(1.752, .50), onBody(1.80, .575), around(1, .612), around(1.2, .63), around(1.36, .645)], .008, .006, seam)
  ribbon(trim, body, [onBody(-1.55, .5), onBody(-1.68, .53), around(-1.1, .546), around(-1.24, .576), around(-1.27, .592)], .008, .006, seam)
  ribbon(trim, body, [[along(-.62), .73], [along(-1), .74], [along(-1.4), .75], [-1, .755], [-1.25, .75], [-1.5, .739], [-1.75, .726], [-2, .72], [-2.4, .74], [-3, .76]], .008, .006, seam)
  ribbon(trim, body, Array.from({ length: 13 }, (_, i) => onBody(1.2 + .058 * Math.cos(i / 6 * Math.PI), .795 + .05 * Math.sin(i / 6 * Math.PI))), .007, .006, seam, false)
  // Flush door handle in a dark recess and the vent behind the front wheel.
  ribbon(trim, body, [onBody(.49, .712), onBody(.60, .717), onBody(.70, .722)], .034, .004, seam)
  ribbon(metal, body, [onBody(.50, .716), onBody(.60, .721), onBody(.69, .726)], .017, .010, 0x8d9297)
  ribbon(trim, body, [onBody(-.765, .43), onBody(-.735, .53), onBody(-.71, .64)], .052, .007, seam)
  ribbon(metal, body, [onBody(-.742, .444), onBody(-.712, .53), onBody(-.688, .638)], .009, .011, 0x798191)
  for (const y of [.484, .53, .576]) {
    const z = -.735 + (y - .53) * .27
    ribbon(trim, body, [onBody(z-.018,y),onBody(z+.016,y-.006)], .009, .011, 0x44484c)
  }

  // Closed mirror stalk from the A-pillar into an oval painted shell.
  grid(trim, 2, 8, (i, j) => {
    const a = j * Math.PI / 4, n = new THREE.Vector3(-.32 * Math.cos(a), Math.cos(a), Math.sin(a)).normalize()
    return { p: new THREE.Vector3([.684, .78, .904][i], [.861, .886, .92][i] + n.y * (i === 0 ? .049 : .022), -.342 + n.z * (i === 0 ? .085 : .036)), n }
  }, black)
  grid(paint, 5, 12, (i, j) => {
    const a = i / 5 * Math.PI / 2, b = j / 12 * 2 * Math.PI
    const n = new THREE.Vector3(Math.cos(b) * Math.sin(a), Math.sin(b) * Math.sin(a), -Math.cos(a))
    return { p: new THREE.Vector3(.916 + .115 * n.x, .945 + .066 * n.y, -.31 + .096 * n.z), n }
  }, 0xffffff)
  grid(trim, 12, 2, (i, j) => {
    const a = i * Math.PI / 6, c = Math.cos(a), s = Math.sin(a)
    return {
      p: new THREE.Vector3(.916 + [.115, .114, .098][j] * c, .945 + [.066, .064, .05][j] * s, -.31 + [0, .016, .014][j]),
      n: new THREE.Vector3(c * (2 - j), s * (2 - j), j).normalize()
    }
  }, black)
  grid(metal, 1, 12, (i, j) => {
    const a = j * Math.PI / 6
    return { p: new THREE.Vector3(.916 + .101 * i * Math.cos(a), .945 + .053 * i * Math.sin(a), -.296), n: new THREE.Vector3(.19, 0, 1).normalize() }
  }, 0x9ca7b0)

  // Twin round tailpipes on each side.
  for (const x of [.435, .54]) {
    lathe(metal, [[-.12, .043], [.0, .044], [.008, .040], [0, .036]], [x, .30, 2.075], 'z', 12, 0x767675)
    lathe(trim, [[0, .037], [-.03, 0]], [x, .30, 2.075], 'z', 12, 0x040404)
  }

  plates(trim)
  return { brakeStart, guideStart, guideEnd, centreStart, reverseStart, reverseEnd, socketStart, beamStart, beamEnd, pilotEnd }
}

// Fictional GREUSS 1 registration, hand-drawn at a nominal 520 × 110 mm.
// Keep the two plates in the trim batch. Each stroke is a single strip.
function plates(trim: Part) {
  const g = [[19, 26], [11, 34], [-12, 34], [-20, 26], [-20, -26], [-12, -34], [12, -34], [20, -26], [20, -2], [3, -2]]
  const r = [[-19, -34], [-19, 34], [11, 34], [19, 26], [19, 9], [11, 1], [-19, 1], [0, 1], [20, -34]]
  const e = [[19, 34], [-19, 34], [-19, -34], [19, -34]]
  const u = [[-19, 34], [-19, -24], [-10, -34], [10, -34], [19, -24], [19, 34]]
  const s = [[18, 26], [10, 34], [-11, 34], [-19, 26], [-19, 10], [-11, 2], [11, -2], [19, -10], [19, -26], [11, -34], [-11, -34], [-19, -26]]
  const one = [[-11, 23], [6, 34], [6, -34]]
  const ink = 0x101214
  for (const sign of [-1, 1]) {
    const y = sign < 0 ? .459 : .727, z = sign < 0 ? -2.135 : 2.094
    const n = new THREE.Vector3(0, .06, sign).normalize()
    function point(a: number, b: number, lift: number) {
      return { p: new THREE.Vector3(sign * a / 1000, y + b / 1000, z + sign * (lift - .06 * b) / 1000), n }
    }
    function bar(x0: number, x1: number, y0: number, y1: number, lift: number, tint: number) {
      grid(trim, 1, 1, (i, j) => point(i ? x1 : x0, j ? y1 : y0, lift), tint, false)
    }
    bar(-268, 268, -63, 63, 0, 0x0b0c0f)
    bar(-260, 260, -55, 55, 1.8, 0xe3e4de)
    bar(-260, -219, -55, 55, 3, 0x163d91)
    for (const side of [-1, 1]) {
      grid(trim, 1, 1, (i, j) => ({ p: point(side * 268, j ? 63 : -63, -i * 40).p, n: new THREE.Vector3(side * sign, 0, 0) }), ink, false)
      grid(trim, 1, 1, (i, j) => ({ p: point(j ? 268 : -268, side * 63, -i * 40).p, n: new THREE.Vector3(0, side, 0) }), ink, false)
    }
    for (const [k, glyph] of [g, r, e, u, s, s, one].entries()) {
      const centre = k === 6 ? 217 : k * 57 - 182
      for (let i = 1; i < glyph.length; i++) {
        const [x0, y0] = glyph[i - 1], [x1, y1] = glyph[i]
        const length = Math.hypot(x1 - x0, y1 - y0), dx = (x1 - x0) / length, dy = (y1 - y0) / length
        grid(trim, 1, 1, (a, b) => {
          const f = (length + 6) * a - 3, w = (b - .5) * 9
          return point(centre + x0 + f * dx - w * dy, y0 + f * dy + w * dx, 4)
        }, ink, false)
      }
    }
    bar(-87, -54, -4, 5, 4, ink)
    for (const dy of [-20, 20]) grid(trim, 10, 1, (i, j) => {
      const a = i * Math.PI / 5
      return point(160 + 16 * j * Math.cos(a), dy + 16 * j * Math.sin(a), 4)
    }, dy > 0 ? 0xc0a25d : 0x727d80, false)
  }
}

export const wheelAxles = [
  // The inside tyre stays within the 1.04 m collision half-width at full lock.
  { z: FRONT, face: .861, width: .225, radius: WHEEL_Y },
  { z: REAR, face: .925, width: .255, radius: WHEEL_Y }
]

function wheels(trim: Part, metal: Part) {
  for (const { z, face, width } of wheelAxles) {
    const centre: [number, number, number] = [face, WHEEL_Y, z]
    lathe(trim, [[-width, .25], [-width, .305], [-width + .025, .33], [-.03, .33], [-.006, .315], [0, .285], [-.012, .243]], centre, 'x', 32, 0x242529)
    // A bright turned lip catches the sky above a darker recessed barrel.
    lathe(metal, [[-.012, .243], [-.004, .239], [-.008, .226]], centre, 'x', 32, 0xd5d9dc)
    lathe(metal, [[-.008, .226], [-.11, .215]], centre, 'x', 32, 0x383c43)
    lathe(metal, [[-.085, .188], [-.085, .082]], centre, 'x', 24, 0x85817c)
    lathe(metal, [[-.085, .084], [-.066, .068], [-.066, .041]], centre, 'x', 16, 0x47474a)
    // Radially drilled rotors behind the spokes.
    for (let i = 0; i < 20; i++) {
      const a = i * Math.PI / 10, r = i % 2 ? .164 : .141
      lathe(trim, [[0, .0055], [.0005, 0]], [face - .084, WHEEL_Y + r * Math.cos(a), z + r * Math.sin(a)], 'x', 4, 0x080808)
    }
    lathe(trim, [[-.115, .222], [-.115, 0]], centre, 'x', 12, 0x050505)
    lathe(metal, [[-.039, .058], [-.029, .045], [-.027, 0]], centre, 'x', 10, 0x92979d)
    lathe(trim, [[-.026, .023], [-.025, 0]], centre, 'x', 12, 0x153051)
    for (let i = 0; i < 5; i++) {
      const a = i * Math.PI * .4
      lathe(trim, [[0, .009], [.002, 0]], [face - .027, WHEEL_Y + .036 * Math.cos(a), z + .036 * Math.sin(a)], 'x', 6, 0x181b1e)
      // Join both arms along the stem, then branch out to the rim.
      for (const side of [-1, 1]) {
        const edge = (j: number, across: number, depth: number) => {
          const [r, spread, w, inset] = [
            [.043, .012, .012, .041], [.092, .009, .009, .029],
            [.162, .033, .010, .013], [.225, .063, .014, .009]
          ][j]
          const offset = side * (spread + w * across)
          return new THREE.Vector3(face - inset - depth,
            WHEEL_Y + r * Math.cos(a) - offset * Math.sin(a), z + r * Math.sin(a) + offset * Math.cos(a))
        }
        grid(metal, 2, 3, (k, j) => {
          const tilt = [-.25, -.24, -.14, .06][j], bevel = side * .32 * (k - 1)
          const n = new THREE.Vector3(1, tilt * Math.cos(a) - bevel * Math.sin(a), tilt * Math.sin(a) + bevel * Math.cos(a))
          return { p: edge(j, k - 1, k === 1 ? -.003 : 0), n: n.normalize() }
        }, 0xd2d6d9)
        for (const across of [-1, 1]) {
          const start = across < 0 ? 1 : 0
          grid(metal, 1, 3 - start, (k, j) => ({
            p: edge(j + start, across * (1 + k * .35), k * .028),
            n: new THREE.Vector3(.16, -Math.sin(a) * across * side, Math.cos(a) * across * side).normalize()
          }), 0x373c43)
        }
      }
    }
  }
}

// Dark tinted glass. The mesh remains opaque so there is no sorting pass.
// Approximate the seats with padded silhouettes fixed in cabin space and
// reflect the existing cubemap through the clear outer pane.
function tintedWindows(material: THREE.MeshStandardMaterial) {
  material.onBeforeCompile = shader => {
    shader.vertexShader = 'varying vec3 pane, sight;\n' + shader.vertexShader.replace('#include <begin_vertex>', `
      #include <begin_vertex>
      pane = position;
      sight = (cameraPosition-modelMatrix[3].xyz)*mat3(modelMatrix)-position;
    `)
    shader.fragmentShader = `
      varying vec3 pane, sight;
      // Distance from the sightline to a padded seat element, in car space.
      float cushion(vec3 o, vec3 ray, vec3 halfSize) {
        vec3 q = o-ray*max(dot(o,ray),0.);
        return length(max(abs(q)-halfSize,0.));
      }
      float seat(vec3 o, vec3 ray) {
        float pad = cushion(o,ray,vec3(.076,.047,.03));
        float back = cushion(o+vec3(0.,.256,.064),ray,vec3(.167,.136,.046));
        return min(pad,back);
      }
    ` + shader.fragmentShader.replace('#include <opaque_fragment>', `
      vec3 local = normalize(sight);
      vec3 from = pane-vec3(.341,1.084,.556);
      float silhouette = min(seat(from,local),seat(from+vec3(.682,0.,0.),local));
      float cabin = smoothstep(.032,.054,silhouette)*smoothstep(.87,1.04,pane.y);
      float grazing = pow(1.-clamp(dot(normalize(vViewPosition),normal),0.,1.),4.);
      vec3 coat = outgoingLight * (.31 + .19*grazing);
      #ifdef ENVMAP_TYPE_PMREM
        vec3 dir = reflect(-normalize(vViewPosition),normal);
        dir = transformDirectionByInverseViewMatrix(dir,viewMatrix);
        vec3 view = textureLod(envMap,envMapRotation*dir,0.).rgb;
        coat += min(view,vec3(2.5)) * (.072+.135*grazing);
      #endif
      // Use the available reflected light as a proxy for cabin daylight.
      // Keep the outside reflection continuous across the silhouettes.
      float fill = min(.037, dot(coat,vec3(.19,.42,.09)));
      vec3 interior = cabin * vec3(.70,.87,1.) * fill;
      if (pane.z > .57 && abs(pane.x)<.56) {
        // Bow the demister wires with the rear screen. Fade below pixel size.
        float wire = (pane.z+.235*pane.x*pane.x-.66)*13.;
        float aa = max(.01,fwidth(wire));
        float trace = 1.-smoothstep(.0,.022+aa*.5,abs(fract(wire)-.5));
        interior *= 1.-.7*trace*min(1.,.04/aa);
      }
      outgoingLight = coat * (.79+.21*grazing) + interior*(1.-grazing);
      #include <opaque_fragment>`)
  }
}

// Vertex coordinates fixed in each tyre's rest frame. As the preview moves
// the wheel vertices, the sipes rotate with them without an extra draw.
function tread(material: THREE.MeshStandardMaterial, geometry: THREE.BufferGeometry) {
  const pos = geometry.getAttribute('position')
  const local = new THREE.BufferAttribute(new Float32Array(pos.count * 3), 3)
  for (let i = geometry.userData.wheelStart; i < pos.count; i++) {
    const { z, face, width, radius } = wheelAxles[Number(pos.getZ(i) > 0)]
    const y = pos.getY(i) - radius, depth = pos.getZ(i) - z
    if (Math.hypot(y, depth) > .235) local.setXYZ(i, Math.abs(pos.getX(i)) - face + width / 2, y, depth)
  }
  geometry.setAttribute('tyre', local)
  material.onBeforeCompile = shader => {
    shader.vertexShader = 'attribute vec3 tyre; varying vec4 rubber;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>', '#include <begin_vertex>\n rubber = vec4(tyre,position.y);')
    shader.fragmentShader = 'varying vec4 rubber;\n' + shader.fragmentShader.replace('#include <color_fragment>', `
      #include <color_fragment>
      float radius = length(rubber.yz);
      float footprint = max(.0001,length(fwidth(rubber.xyz)));
      if (radius > .225) {
        float a = atan(rubber.z,rubber.y)/6.2831853;
        float lateral = abs(rubber.x);
        float rolling = smoothstep(.308,.326,radius);
        float ribs = min(abs(lateral-.023),abs(lateral-.061));
        float longitudinal = 1.-smoothstep(.002,.005,ribs);
        float cut = abs(fract(63.*a+6.*lateral+.06*sin(145.*lateral))-.5);
        float sipe = 1.-smoothstep(.025,.12,cut);
        float mould = min(abs(radius-.258),abs(radius-.296));
        float rim = 1.-smoothstep(.0008,.0027,mould);
        float knurl = (.5+.5*cos(a*6.2831853*152.))*smoothstep(.293,.303,radius);
        float band = smoothstep(.260,.265,radius)*(1.-smoothstep(.288,.293,radius));
        float hatch = smoothstep(.3,.8,cos(6.2831853*(96.*a+9.*radius)));
        float wall = .70*rim-.24*knurl+band*(.12+.30*hatch);
        float detail = mix(wall,-.72*max(longitudinal,sipe),rolling);
        // Keep the wheel arch shadow overhead while the moulding rotates.
        diffuseColor.rgb *= (1.+detail*min(1.,.006/footprint))*(1.-.52*smoothstep(.47,.61,rubber.w));
      }
    `)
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
    [paint, new THREE.MeshPhysicalMaterial({ name: 'paint', color: 0x104a87, roughness: .32, metalness: .6, clearcoat: 1, clearcoatRoughness: .105 })],
    [glass, new THREE.MeshStandardMaterial({ name: 'glass', color: 0x0b1015, roughness: .08, metalness: .1 })],
    [trim, new THREE.MeshStandardMaterial({ name: 'trim', vertexColors: true, roughness: .72 })],
    [metal, new THREE.MeshStandardMaterial({ name: 'metal', vertexColors: true, roughness: .26, metalness: .86 })],
    [lamp, new THREE.MeshStandardMaterial({ name: 'lamp', vertexColors: true, roughness: .16, emissive: 0x2c0102 })]
  ] as const) {
    if (material.name === 'glass') tintedWindows(material)
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(part.position, 3))
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(part.normal, 3))
    if (material.vertexColors) geometry.setAttribute('color', new THREE.Float32BufferAttribute(part.color, 3))
    geometry.setIndex(part.index)
    if (wheelStart.has(part)) geometry.userData.wheelStart = wheelStart.get(part)
    if (material.name === 'trim') tread(material, geometry)
    const mesh = new THREE.Mesh(geometry, material)
    mesh.name = material.name
    mesh.castShadow = mesh.receiveShadow = true
    car.add(mesh)
  }
  car.userData.lenses = lenses
  car.name = 'car'
  return car
}
