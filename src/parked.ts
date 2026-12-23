import * as THREE from 'three'
import { vehicleDimensions } from './world/parking.ts'
import type { World } from './scene.ts'

type Point = [number, number, number]
const { lerp, smoothstep } = THREE.MathUtils
const glass = 0x101c23, tyre = 0x212225, trim = 0x141619, alloy = 0x91959b
const lens = 0x841313, clear = 0xbfc4c6

// Polar depth, height and bearing of the nearest actual wall. Resolve this
// once per parked car so a moving camera can reflect the streetscape without
// a second scene render. Glazing and roof colours in the reflection are estimates.
function localWalls(world: World, [x, z]: [number, number]) {
  const size = 1024, data = new Uint8Array(4 * size)
  const ground = world.field.sample(x, z), p = world.triangles
  const dx = new Float32Array(size), dz = new Float32Array(size)
  for (let i = 0; i < size; i++) {
    const a = ((i + .5) / size - .5) * 2 * Math.PI
    dx[i] = Math.cos(a)
    dz[i] = Math.sin(a)
    data[4 * i] = 255
  }
  for (let i = world.roofFloats; i < p.length; i += 9) {
    if (Math.abs(p[i] - x) > 60 || Math.abs(p[i + 2] - z) > 60) continue
    // Include all edges and keep the highest intersection at a common depth.
    for (let k = 0; k < 3; k++) {
      const a = i + k * 3, b = i + (k + 1) % 3 * 3
      const u = p[a] - x, v = p[a + 2] - z, w = p[b] - p[a], h = p[b + 2] - p[a + 2]
      const len = Math.hypot(w, h)
      if (len < .01) continue
      const orientation = w < 0 ? -1 : 1
      // Rasterise only the angular span of the edge, including the wrap.
      const first = (Math.atan2(v, u) / (2 * Math.PI) + .5) * size - .5
      const end = first + Math.atan2(u * h - v * w, u * (u + w) + v * (v + h)) * size / (2 * Math.PI)
      for (let l = Math.ceil(Math.min(first, end)); l <= Math.max(first, end); l++) {
        const j = (l + size) % size
        const det = dx[j] * h - dz[j] * w
        if (Math.abs(det) < 1e-5) continue
        const t = (dz[j] * u - dx[j] * v) / det
        if (t < 0 || t > 1) continue
        const depth = Math.round((u * h - v * w) / det * 5)
        const y = Math.round((lerp(p[a + 1], p[b + 1], t) - ground) * 12)
        const offset = j * 4
        if (depth < 1 || depth > data[offset] || (depth === data[offset] && y <= data[offset + 1])) continue
        // RGBA encodes depth in 20 cm steps, top in 1/12 m steps, and the wall tangent.
        data[offset] = depth
        data[offset + 1] = Math.min(255, Math.max(0, y))
        data[offset + 2] = Math.round(orientation * w / len * 255)
        data[offset + 3] = Math.round((1 + orientation * h / len) * 127.5)
      }
    }
  }
  const map = new THREE.DataTexture(data, size, 1)
  map.wrapS = THREE.RepeatWrapping
  map.magFilter = map.minFilter = THREE.LinearFilter
  map.needsUpdate = true
  return map
}

// A family of hatchbacks with their fronts at -Z. Depth and width
// vary along the panel edges. Trim and glazing follow those same surfaces.
export function parkedCar(clouds: THREE.Texture, paint: number, world: World, at: [number, number],
                          variant: keyof typeof vehicleDimensions): THREE.Mesh {
  const { length, width: span, halfTrack: track, halfBase: axle } = vehicleDimensions[variant]
  // The city roof reaches further forward and back, the compact has a
  // swept screen and a more sloping hatch. Setbacks are in metres.
  const [height, rolling, screen, hatch, taper] = variant === 'city' ? [1.50, .86, -.117, .177, .048]
    : variant === 'compact' ? [1.455, .91, .087, -.055, -.026] : [1.505, .89, -.026, .061, 0]
  const panel: number[] = []
  const city = variant === 'city', red = variant === 'red'
  const pos: number[] = [], rgb: number[] = [], gloss: number[] = [], indices: number[] = []
  const color = new THREE.Color()
  function vertex(x: number, y: number, z: number, tint: number) {
    // Retain original panel coordinates for window edges and seams.
    // Shorten the overhangs separately to keep round tyres and arches.
    panel.push(x, y, z)
    const u = Math.abs(x), v = Math.abs(z)
    const a = axle - .4 * rolling, b = axle + .4 * rolling
    const depth = v < .9 ? v * a / .9 : v < 1.7 ? axle + (v - 1.3) * rolling
      : lerp(b, length / 2, (v - 1.7) / .436)
    // Deform the glass, roof and spoiler together, above the beltline.
    const rise = smoothstep(y, .98, 1.43)
    const shift = screen * (1 - smoothstep(z, -.22, .58)) + hatch * smoothstep(z, .63, 1.42)
    z = Math.sign(z) * depth + rise * shift
    const w = track / .763 * (1 + taper * rise)
    x = Math.sign(x) * (u < .92 ? u * w : lerp(.92 * w, span / 2, (u - .92) / .161))
    y = y < .71 ? y * rolling : y < .96 ? lerp(.71 * rolling, .915, (y - .71) / .25)
      : lerp(.915, height, (y - .96) / .522)
    pos.push(x, y, z)
    color.setHex(tint)
    rgb.push(color.r, color.g, color.b)
    gloss.push(tint === glass ? 1 : tint === paint ? .52 : tint === alloy ? .76 : tint === lens || tint === clear ? .85 : .04)
    return gloss.length - 1
  }
  function part(geometry: THREE.BufferGeometry, tint: number, x: number, y: number, z: number) {
    const base = gloss.length, p = geometry.getAttribute('position')
    for (let i = 0; i < p.count; i++) vertex(x + p.getX(i), y + p.getY(i), z + p.getZ(i), tint)
    for (const i of geometry.index!.array) indices.push(base + i)
  }
  function box(tint: number, x: number, y: number, z: number, w: number, h: number, d: number, angle = 0) {
    part(new THREE.BoxGeometry(w, h, d).rotateZ(angle), tint, x, y, z)
  }
  function grid(tint: number, n: number, m: number, sign: number, sample: (i: number, j: number) => Point) {
    const base = gloss.length
    for (let i = 0; i <= n; i++) for (let j = 0; j <= m; j++) {
      vertex(...sample(i, j), tint)
      if (!i || !j) continue
      const a = base + (i - 1) * (m + 1) + j - 1, b = a + m + 1, c = b + 1
      if (sign > 0) indices.push(a, b, c, a, c, a + 1)
      else indices.push(a, c, b, a, a + 1, c)
    }
  }

  const nose = -1.75, tail = 1.77, axles = [-1.3, 1.3]
  const shoulder = (z: number) => .942 + .027 * z - .115 * (1 - smoothstep(z, nose, -1.03))
  function width(y: number, z: number) {
    const arch = Math.hypot(Math.abs(z) - 1.3, Math.max(0, y - .33))
    return .852 + .026 * Math.cos((y - .61) * 4.8) - .025 * Math.cos(z * 2.15)
      + .021 * Math.exp(-(((arch - .38) / .053) ** 2)) - .051 * smoothstep(y, shoulder(z) - .055, shoulder(z))
  }

  // The side skin starts at the rocker or the rolled opening over a tyre.
  const stations: [number, number][] = []
  for (const axle of axles) {
    stations.push([axle - .422, .185], [axle - .376, .185])
    for (let k = 0; k <= 14; k++) {
      const t = Math.PI * k / 14
      stations.push([axle - .375 * Math.cos(t), .33 + .375 * Math.sin(t)])
    }
    stations.push([axle + .376, .185], [axle + .422, .185])
    if (axle < 0) for (const z of [-.68, -.25, .25, .68]) stations.push([z, .185])
  }
  stations.unshift([nose, .185])
  stations.push([tail, .185])
  const levels = [.185, .265, .48, .59, .70, .79, .929, 1]
  function flank(z: number, level: number, low = .185) {
    return low + (level - .185) / .815 * (shoulder(z) - low)
  }
  for (const s of [-1, 1]) {
    grid(paint, stations.length - 1, levels.length - 1, -s, (i, j) => {
      const [z, low] = stations[i], y = flank(z, levels[j], low)
      return [s * width(y, z), y, z]
    })
    for (const axle of axles) {
      grid(trim, 16, 2, s, (i, j) => {
        const t = Math.max(0, Math.min(14, i - 1)) * Math.PI / 14, z = axle - .375 * Math.cos(t), y = i === 0 || i === 16 ? .185 : .33 + .375 * Math.sin(t)
        return j === 2 ? [s * .58, .13, axle] : [s * (width(y, z) - j * .32), y, z]
      })
    }
    box(trim, s * .831, .202, 0, .063, .078, 1.847)
    if (city || red) {
      grid(city ? trim : 0x392325, 10, 1, -s, (i,j) => {
        const z = lerp(-.89, .89, i/10), y = (city ? .501 : .299) + .014*z + (city ? .047 : .028)*j
        return [s * (width(y,z) + .012), y, z]
      })
    }
    // Recessed handles.
    for (const z of city ? [.35] : [.05, 1.032]) {
      const y = shoulder(z) - .102, x = width(y, z)
      part(new THREE.SphereGeometry(1, 6, 3).scale(.012, .029, .087), trim, s * x, y, z)
      box(paint, s * (x + .013), y + .008, z, .023, .025, .173)
    }
  }
  box(trim, 0, .173, 0, 1.36, .035, 3.8)

  // Curved front and rear valances and the sloped bonnet and boot top.
  function end(e: number, x: number, y: number, lift = 0): Point {
    const z = e > 0 ? tail : nose, w = width(y, z), t = Math.abs(x) / w
    const radius = (e > 0 ? .325 : .344) - .068 * smoothstep(y, .59, .82) - .055 * (1. - smoothstep(y, .18, .32))
    return [x, y, z + e * (radius * (1 - .26 * t * t - .74 * t ** 12) + lift)]
  }
  const spans = [0, .28, .55, .72, .84, .92, .97, 1]
  for (const e of [-1, 1]) for (const s of [-1, 1]) {
    const z = e > 0 ? tail : nose
    grid(paint, spans.length - 1, levels.length - 1, e * s, (i, j) => {
      const y = flank(z, levels[j])
      return end(e, s * spans[i] * width(y, z), y)
    })
    grid(paint, spans.length - 1, 4, -s * e, (i, j) => {
      const f = spans[i], h = shoulder(z), start = end(e, f * width(h, z), h)[2]
      const v = lerp(e > 0 ? 1.26 : -.82, start, j / 4), t = e > 0 ? Math.min(tail, v) : Math.max(nose, v)
      return [s * f * width(shoulder(t), t), shoulder(t) + .055 * (1 - f * f) * (1 - j / 4), v]
    })
  }
  box(paint, 0, .917, .23, 1.6, .035, 2.1)
  // Low-profile cowl and windscreen wipers.
  for (const s of [-1, 1]) {
    const blade = new THREE.BoxGeometry(.535, .011, .015).rotateY(s * .077)
    part(blade, trim, s * .323, .974, -.991)
  }

  // Tapered cabin. The exact window boundaries are cut into the material.
  const cabin = [[.916, .819, -1.045, 1.918], [.969, .818, -.99, 1.90], [1.08, .788, -.794, 1.827],
  [1.32, .706, -.412, 1.62], [1.393, .672, -.261, 1.522], [1.428, .64, -.145, 1.426],
  [1.455, .55, .015, 1.293], [1.473, .36, .175, 1.13], [1.48, .08, .54, .75]]
  const circle = [[0, 1], [.52, .991], [.79, .964], [.898, .932], [.968, .877], [1, .778], [1, .33], [1, -.33],
  [1, -.778], [.968, -.877], [.898, -.932], [.79, -.964], [.52, -.991], [0, -1]]
  for (const side of [-1, 1]) grid(glass, circle.length - 1, cabin.length - 1, side, (i, j) => {
    const [y, w, a, b] = cabin[j], [u, v] = circle[i]
    return [side * u * w, y, lerp(a, b, .5 + .5 * v)]
  })
  box(paint, 0, 1.476, .641, .16, .012, .22)
  box(trim, 0, 1.391, 1.51, 1.226, .036, .123)
  box(paint, 0, 1.418, 1.5, 1.231, .036, .17)
  box(0x9c1313, 0, 1.4, 1.586, .36, .018, .012)
  box(trim, 0, 1.025, 1.88, .43, .018, .045, -.025)
  for (const s of [-1, 1]) {
    box(trim, s * .857, 1.024, -.637, .168, .039, .096)
    part(new THREE.SphereGeometry(1, 8, 4).scale(.123, .067, .085), city ? trim : paint, s * .958, 1.072, -.643)
    part(new THREE.CircleGeometry(1, 14).scale(.104, .052, 1), glass, s * .958, 1.072, -.593)
  }

  // Lens and grille sections use the curved bumper as their backing.
  for (const s of [-1, 1]) {
    function band(tint: number, e: number, from: number, to: number, low: number, high: number, angle: number, lift: number, taper = 0) {
      const m = high - low > .11 ? 2 : 1
      const n = from > .6 || to < .61 ? 3 : 5
      grid(tint, n, m, s * e, (i, j) => {
        const x = lerp(from, to, i / n), y = lerp(low, high, j / m) + angle * (x - from) + taper * (i / n) * (1 - j / m)
        return end(e, s * x, y, lift + .009)
      })
    }
    // Taper the inlet and keep each slat clear of the sloping lower lip.
    const top = red ? .646 : .685
    band(trim, -1, 0, .398, city ? .606 : .539, top, .02, .007, city ? .012 : .025)
    band(city ? 0x4c5055 : alloy, -1, 0, .398, top - .015, top, .02, .016)
    for (const y of city ? [.638] : red ? [.58, .61] : [.574, .606, .638]) {
      band(0x42454a, -1, 0, .389, y, y + .009, .02, .012)
    }
    band(trim, -1, 0, .563, .236, .453, .011, .008, .075)
    for (const y of [.294, .33, .365, .4]) {
      band(0x46494c, -1, 0, y < .3 ? .396 : .537, y, y + .01, .011, .014)
    }
    band(trim, -1, .612, .807, .277, .45, .05, .01, .038)
    band(alloy, -1, .62, .795, .309, .32, .16, .017)
    band(0x42454a, -1, .644, .759, .359, .401, .077, .022)
    band(clear, -1, .652, .751, .388, .396, .077, .026)
    band(trim, -1, .39, .825, .541, .694, .147, .016, .083)
    band(0x30363c, -1, .411, .814, .56, .681, .147, .02, .073)
    band(clear, -1, .395, .817, .667, .683, .147, .028)
    band(clear, -1, .409, .426, .566, .677, .04, .031, .014)
    band(0xc38334, -1, .744, .802, .658, .681, .22, .031)
    if (city || red) {
      // A low bumper strip across the nose and around the loading sill.
      band(trim, -1, .294, .802, .469, .514, .045, .023)
      band(trim, 1, 0, .799, .407, .46, .012, .023)
    }
    // Concentric rings follow the curved reflector. Dish the polished
    // bezel back into the dark housing and crown the centre of the optic.
    const cx = city ? .523 : red ? .571 : .545, cy = .625 + .15 * (cx - .39)
    const rings = [[.049, .031], [.043, .048], [.031, .034], [.021, .04]]
    for (const [k, tint] of [trim, alloy, 0x334353].entries()) {
      grid(tint, 9, 1, -s, (i, j) => {
        const a = i * Math.PI * 2 / 9, [r, lift] = rings[k + j]
        return end(-1, s * (cx + r * Math.cos(a)), cy + r * Math.sin(a), lift)
      })
    }
    const hub = vertex(...end(-1, s * cx, cy, .05), clear)
    for (let i = 0; i < 9; i++) {
      const a = -s * i * Math.PI * 2 / 9
      vertex(...end(-1, s * (cx + .021 * Math.cos(a)), cy + .021 * Math.sin(a), .04), clear)
      indices.push(hub, hub + 1 + i, hub + 1 + (i + 1) % 9)
    }

    band(trim, 1, 0, .388, .765, .813, .016, .009)
    // High lamps turn around the pillars along two adjacent cabin facets.
    // Clear and amber bands interrupt the red faces beneath the top cap.
    const heights = city ? [1, 1.34, 1.58, 2.04, 2.25, 2.47, 3, 3.4] :
      red ? [1, 1.25, 1.52, 1.74, 1.9, 2.25, 2.6, 2.85] :
      [1, 1.43, 1.81, 2.13, 2.31, 2.48, 2.76, 3.06]
    const tints = [0x551113, lens, 0xb01e1b, clear, 0xb34b23, lens, 0x9d161a]
    for (let k = 0; k < tints.length; k++) grid(tints[k], 2, 1, s, (i,j) => {
      const h = heights[k+j], row = Math.floor(h), t = h-row
      const [u,v] = circle[3+i]
      function point(n: number) {
        const [y, w, a, b] = cabin[n]
        return [s * (u*w+.009), y, lerp(a,b,.5+.5*v)+.012]
      }
      const p = point(row), q = point(row+1)
      return [lerp(p[0],q[0],t),lerp(p[1],q[1],t),lerp(p[2],q[2],t)]
    })
    // Connect the D-pillar reflector to the shoulder lens.
    grid(lens, 2, 1, s, (i,j) => {
      if (!j) return end(1, s * [.679, .786, .83][i], .946, .029)
      const [u,v] = circle[3+i], [y,w,a,b] = cabin[1]
      return [s * (u*w+.009), y, lerp(a,b,.5+.5*v)+.012]
    })
    const inner = red ? .44 : city ? .653 : .58
    band(0x430e10, 1, inner, .845, .74, .962, .09, .01, .045)
    band(lens, 1, inner + .012, .83, .76, .949, .09, .025, .04)
    band(0xba1d20, 1, inner + .026, .811, .885, .922, .1, .031)
    band(clear, 1, inner + .028, .802, .822, .851, .09, .033)
    band(0x9d1517, 1, .58, .77, .374, .405, .25, .012)
    // Wrap the rear lens and the amber corner of the headlamp around the wing.
    for (const e of [-1, 1]) {
      if (e > 0) continue
      const low = e > 0 ? .781 : .671, high = e > 0 ? .894 : .695
      grid(e > 0 ? lens : 0xab6f2e, 4, 1, s * e, (i, j) => {
        const h = j ? high : low
        if (i === 0) return end(e, s * (e > 0 ? .822 : .804), h, .034)
        const z = (e > 0 ? tail : nose) - e * (i - 2) * .056
        const y = lerp(h, (high + low) * .5 + .012, Math.max(0, i - 2) * .44)
        return [s * (width(y, e > 0 ? Math.min(tail, z) : Math.max(nose, z)) + .006 - (i === 1 ? .015 : 0)), y, z]
      })
    }
    band(trim, 1, 0, .758, .19, .276, .028, .022)
    if (s === 1) continue
    part(new THREE.CylinderGeometry(.046, .046, .138, 12, 1, true).rotateX(Math.PI / 2), alloy, s * .561, .235, 2.041)
    part(new THREE.RingGeometry(.035, .046, 12), alloy, s * .561, .235, 2.11)
    part(new THREE.CircleGeometry(.036, 12), trim, s * .561, .235, 2.11)
  }
  for (const e of [-1, 1]) {
    const y = e < 0 ? .471 : .597, z = e < 0 ? -2.113 : 2.113
    box(trim, 0, y, z, .542, .13, .025)
    box(0xe0dfd9, 0, y, z + e * .015, .52, .11, .008)
    box(0x154485, -e * .239, y, z + e * .02, .04, .11, .004)
    // Original, fictional Würzburg plates drawn with short strokes, in mm.
    const strokes = [
      [[-205, 34], [-195, -33], [-181, 9], [-167, -33], [-157, 34]],
      [[-139, 21], [-139, -23], [-129, -33], [-112, -33], [-102, -23], [-102, 21]],
      [[-134, 32], [-132, 32]], [[-109, 32], [-107, 32]],
      [[30, 25], [21, 33], [-3, 33], [-10, 25], [-10, 9], [-2, 1], [22, -3], [30, -9], [30, -25], [22, -33], [-3, -33], [-10, -26]],
      [[54, -33], [54, 33], [78, 33], [92, 21], [92, -21], [78, -33], [54, -33]],
      city ? [[112, 33], [152, 33], [121, -33]] :
        red ? [[147, 33], [147, -33], [147, -9], [110, -9], [132, 33]] :
        variant === 'compact' ? [[141, 33], [115, 33], [115, 3], [141, 3], [151, -7], [151, -24], [142,-33], [112,-33]] :
        [[117, 19], [132, 33], [132, -33]],
      paint > 0x808080
        ? [[174, 24], [182, 33], [205, 33], [213, 25], [213, 12], [174, -27], [174, -33], [214, -33]]
        : [[174, 25], [182, 33], [205, 33], [213, 25], [213, 10], [203, 1], [188, 1], [204, 1], [213, -8], [213, -25], [205, -33], [182, -33], [174, -25]]
    ]
    for (const path of strokes) for (let i = 1; i < path.length; i++) {
      const [x0, y0] = path[i - 1], [x1, y1] = path[i]
      const line = new THREE.PlaneGeometry((Math.hypot(x1 - x0, y1 - y0) + 6) * .001, .01)
      line.rotateZ(Math.atan2(y1 - y0, x1 - x0)).rotateY(e < 0 ? Math.PI : 0)
      part(line, trim, e * (x0 + x1) * .0005, y + (y0 + y1) * .0005, z + e * .023)
    }
    for (const [dy, tint] of [[.021, 0xb99453], [-.021, 0x646976]]) {
      part(new THREE.CircleGeometry(.015, 9).rotateY(e < 0 ? Math.PI : 0), tint, -e * .056, y + dy, z + e * .023)
    }
    for (const [r, t, lift] of [[.044, alloy, .029], [.028, trim, .034]]) {
      part(new THREE.CircleGeometry(r, 8).scale(1.19, .82, 1).rotateY(e < 0 ? Math.PI : 0), t, 0, e < 0 ? .617 : .791, end(e, 0, e < 0 ? .617 : .791, lift)[2])
    }
  }

  // Keep the rolling radius and contact patch fixed. The smaller city
  // wheels have taller sidewalls, the compact has a wider alloy face.
  const rim = city ? .201 : red ? .215 : .229
  const dish = rim - .022
  for (const z of axles) for (const s of [-1, 1]) {
    function spin(tint: number, steps: number, profile: number[][]) {
      const base = gloss.length
      grid(tint, steps, profile.length - 1, s, (i, j) => {
        const t = i * Math.PI * 2 / steps, [x, r] = profile[j]
        return [s * x, .33 + Math.cos(t) * r, z + Math.sin(t) * r]
      })
      // Join the seam of the lathe for continuous tyre and rim normals.
      const last = base + steps * profile.length
      for (let i = indices.length - 6 * (profile.length - 1); i < indices.length; i++) {
        if (indices[i] >= last) indices[i] -= steps * profile.length
      }
    }
    spin(tyre, 16, [[.662, .336], [.849, .336], [.886, .297], [.878, rim - .009]])
    spin(alloy, 16, [[.876, rim], [.9, rim - .005], [.89, dish], [.909, .001]])
    const vents = city ? 10 : red ? 6 : 8
    for (let k = 0; k < vents; k++) {
      const a = k * 2 * Math.PI / vents
      grid(0x292a2c, 2, 1, -s, (i, j) => {
        const radius = j ? dish - .008 : city ? .128 : red ? .102 : .087
        const t = a + (i - 1) * (j ? .206 : .119) * 8 / vents
        // Follow the sloped face just proud of the pressed metal.
        const x = lerp(.909, .89, radius / dish) + .002
        return [s * x, .33 + radius * Math.cos(t), z + radius * Math.sin(t)]
      })
    }
    for (let k = 0; k < 4; k++) {
      const a = k * Math.PI / 2 + Math.PI / 4
      part(new THREE.CircleGeometry(.012, 6).rotateY(s * Math.PI / 2), trim,
        s * .907, .33 + .061 * Math.cos(a), z + .061 * Math.sin(a))
    }
    part(new THREE.CircleGeometry(.046, 10).rotateY(s * Math.PI / 2), 0x67696d, s * .911, .33, z)
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  geometry.setAttribute('panel', new THREE.Float32BufferAttribute(panel, 3))
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(rgb, 3))
  geometry.setAttribute('gloss', new THREE.Float32BufferAttribute(gloss, 1))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  // Share the centreline normal across the mirrored halves of the bonnet,
  // glass and bumpers. A discontinuity would split specular highlights.
  const normals = geometry.getAttribute('normal')
  const normal = new THREE.Vector3()
  for (let i = 0; i < gloss.length; i++) if (pos[i * 3] === 0 && gloss[i] >= .5) {
    normal.set(0, normals.getY(i), normals.getZ(i)).normalize()
    normals.setXYZ(i, 0, normal.y, normal.z)
  }
  const finish = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .46 })
  const walls = localWalls(world, at)
  finish.onBeforeCompile = shader => {
    shader.uniforms.enamel = { value: city || variant === 'compact' ? 1.28 : 1 }
    shader.uniforms.longDoor = { value: city ? .3 : 0 }
    // Anchor the pillars in the finished mesh so roof deformation cannot
    // bend them along the diagonals of the triangulated window panels.
    shader.uniforms.pillarZ = { value: new THREE.Vector2(
      (city ? .517 : .217) * (axle - .4 * rolling) / .9, axle - .184 * rolling
    ) }
    shader.uniforms.bodyTint = { value: new THREE.Color(paint) }
    shader.uniforms.localWalls = { value: walls }
    shader.uniforms.skyPhoto = { value: clouds }
    shader.vertexShader = `
      attribute float gloss;
      attribute vec3 panel;
      varying float vGloss, cabinZ;
      varying vec3 localPos, offset, sight;
    ` + shader.vertexShader.replace('#include <begin_vertex>', `
      #include <begin_vertex>
      vGloss = gloss;
      cabinZ = position.z;
      localPos = panel;
      offset = mat3(modelMatrix) * position;
      sight = (cameraPosition-modelMatrix[3].xyz)*mat3(modelMatrix)-position;
    `)
    shader.fragmentShader = `
      uniform sampler2D skyPhoto, localWalls;
      varying float vGloss, cabinZ;
      varying vec3 localPos, offset, sight;
      uniform vec3 bodyTint;
      uniform vec2 pillarZ;
      uniform float longDoor, enamel;

      // Approximate the nearest headrest seen through the tinted glass.
      // Project a short padded box onto the viewing ray in car space.
      float cushion(vec3 v, vec3 ray) {
        vec3 q = v-ray*max(dot(v,ray),0.);
        float pad = length(max(abs(q)-vec3(.09,.062,.025),0.));
        float seat = length(max(abs(q+vec3(0.,.29,0.))-vec3(.17,.148,.06),0.));
        return min(seat,pad);
      }
    ` + shader.fragmentShader.replace(
      '#include <color_fragment>', `
        #include <color_fragment>
        vec3 p = localPos;
        float coat = vGloss;
        float filterSize = clamp(fwidth(p.z),.001,.07);
        float rearFilter = clamp(length(fwidth(p.xy)),.001,.07);
        float cabin = 0.;
        if (vGloss > .98 && abs(p.x) < .85) {
          float h = (p.y-.96)/.432;
          float width = .77-.16*h;
          float post = abs(cabinZ-pillarZ.x-.03*h)-.044;
          float side = max(-.79+.684*h-p.z, p.z-1.549+.36*h);
          float screen = max(abs(p.x)-width,min(p.z+.777-.65*h,1.53-.32*h-p.z));
          // A rising waist and radiused corners shape the side glass. Keep
          // the fixed rear quarter light separate from the roll-down pane.
          float belt = .963 + .018*p.z + (.048+.19*longDoor)*smoothstep(.75,1.52,p.z);
          float quarter = abs(cabinZ-pillarZ.y+.075*h)-.016;
          vec2 opening = vec2(side,max(belt-p.y,p.y-1.381))+.058;
          float windowEdge = length(max(opening,0.))+min(max(opening.x,opening.y),0.)-.058;
          float sideEdge = max(windowEdge,-min(post,quarter));
          float edge = min(max(max(.955-p.y,p.y-1.381),screen),sideEdge);
          if (edge < -.01) {
            vec3 ray = normalize(sight);
            vec3 q = p-vec3(.39,1.125,.074);
            float seat = min(cushion(q,ray),cushion(q+vec3(.78,0.,0.),ray));
            q.z -= 1.032;
            seat = min(seat,min(cushion(q,ray),cushion(q+vec3(.78,0.,0.),ray)));
            cabin = smoothstep(.032,.058,seat)*smoothstep(.0,.06,-edge);
          }
          float rubber = 1.-smoothstep(.0,.018,abs(edge));
          float pillar = smoothstep(.015,.024,edge)*max(smoothstep(1.38,1.4,p.y),smoothstep(.009,.022,post));
          diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.004),max(rubber,step(0.,edge)));
          diffuseColor.rgb = mix(diffuseColor.rgb,bodyTint,pillar);
          // Satin lower moulding catches the sky along the beltline.
          float strip = (1.-smoothstep(.003,.008+rearFilter*.35,abs(p.y-belt+.011)))
            * (1.-smoothstep(-.06,.0,side)) * min(1.,.017/rearFilter);
          diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.18,.19,.2),strip);
          coat = mix(coat,.51,pillar)*(1.-.86*rubber);
          coat = mix(coat,.72,strip);
          coat *= 1. - .76*(1.-smoothstep(.0,.009,min(post,quarter)))*(1.-smoothstep(1.37,1.39,p.y));
        }
        // Panel gaps follow the bodywork even at grazing angles.
        if (abs(vGloss-.52)<.02 && abs(p.x) > .76 && p.y < .99 && p.y > .22) {
          float h = clamp((p.y-.23)/(.71+.027*p.z),0.,1.);
          float door = min(abs(p.z+.85-.02*h),abs(p.z-.24+.05*h-longDoor));
          float arch = .851+.55*smoothstep(.43,1.,h);
          float seam = longDoor > 0. ? door : min(door,abs(p.z-arch));
          float shut = (1.-smoothstep(.001,.004+filterSize*.6,seam))*min(1.,.008/filterSize);
          diffuseColor.rgb *= 1.-.94*shut;
          coat *= 1.-.94*shut;
        }
        if (p.z < -.89 && p.y > .69 && abs(vGloss-.52)<.02) {
          float gap = abs(max(abs(p.x)-.68-.077*(1.15+p.z),.721+.057*abs(p.x)-p.y));
          float edge = 1.-smoothstep(.001,.004+rearFilter*.35,gap);
          float shut = edge*min(1.,.008/rearFilter);
          diffuseColor.rgb *= 1.-.86*shut;
          coat *= 1.-.85*shut;
        }
        if (p.z > 1.86 && abs(vGloss-.52)<.02) {
          vec2 lip = vec2(abs(p.x)-.623-.098*(p.y-.45),.506-p.y);
          float hatch = length(max(lip,0.)) + min(max(lip.x,lip.y),0.) - .054;
          float seam = abs(hatch);
          float shut = (1.-smoothstep(.001,.004+rearFilter*.35,seam))*min(1.,.011/rearFilter);
          diffuseColor.rgb *= 1.-.91*shut;
          coat *= 1.-.91*shut;
        }
        diffuseColor.rgb *= .39 + .61*smoothstep(.07,.55,p.y);
        float wheel = length(vec2(abs(p.z)-1.3,p.y-.33));
        if (abs(p.x)>.66 && wheel < .376) {
          diffuseColor.rgb *= 1.-.79*smoothstep(.26,.39,wheel);
          float ring = min(abs(wheel-.25),abs(wheel-.302));
          float tread = (1.-smoothstep(.001,.0035,ring))*min(1.,.004/filterSize);
          diffuseColor.rgb *= 1.+.42*tread;
          coat *= 1.-smoothstep(.21,.32,wheel);
        }
      `).replace('#include <roughnessmap_fragment>', `
        #include <roughnessmap_fragment>
        roughnessFactor = mix(.74,.17,smoothstep(.04,.77,coat));
      `).replace('#include <opaque_fragment>', `
        vec3 eye = normalize(vViewPosition);
        vec3 ray = transformDirectionByInverseViewMatrix(reflect(-eye, normal), viewMatrix);
        vec2 st = vec2(atan(ray.z, ray.x) / 6.283185 + .5, max(0., asin(clamp(ray.y, -1., 1.)) - .049) / 1.522);
        vec3 sky = texture2D(skyPhoto, st).rgb;
        float grazing = pow(1. - clamp(dot(eye, normal), 0., 1.), 4.);
        // Project the reflected ray back into the probe at the nearest wall.
        vec2 d = ray.xz / max(.0001,length(ray.xz));
        vec4 hit = texture2D(localWalls, vec2(st.x,.5));
        vec2 q = offset.xz + d * max(.08,51.*hit.r-dot(offset.xz,d));
        hit = texture2D(localWalls, vec2(atan(q.y,q.x)/6.283185+.5,.5));
        float distanceToWall = max(.08,51.*hit.r-dot(offset.xz,d));
        float height = offset.y + ray.y * distanceToWall / max(.01,length(ray.xz));
        float top = 21.25*hit.g;
        vec2 tangent = vec2(hit.b,hit.a*2.-1.);
        vec3 wall = vec3(.53,.51,.47) * (.48+.43*abs(tangent.y));
        vec2 pane = abs(fract(vec2(dot(tangent,offset.xz+d*distanceToWall),height)/vec2(2.57,2.9))-.5);
        float soft = .18 - .14*smoothstep(.6,.9,coat);
        wall *= .34+.66*smoothstep(.19-soft,.19+soft,max(pane.x,pane.y));
        wall = mix(wall,vec3(.145,.058,.032),smoothstep(top-.12,top+.12,height));
        vec3 env = mix(vec3(.079,.075,.069),sky,smoothstep(-.03,.22,ray.y));
        float facade = smoothstep(-.25,.25,height)*(1.-smoothstep(top+1.1,top+1.6,height))*step(.02,hit.g);
        env = mix(env,wall*.79,facade);
        float glossiness = smoothstep(.63,.98,coat);
        float finish = .11 + .105*glossiness + (.195+.316*glossiness)*grazing;
        // Dark, metallic body ink remains visible even at grazing angles.
        vec3 tint = mix(vec3(.48,.62,.73),vec3(1.),max(glossiness,smoothstep(.03,.38,bodyTint.r)));
        finish *= mix(1., enamel, smoothstep(.34,.48,coat) * (1.-smoothstep(.55,.65,coat)));
        outgoingLight += coat * finish * tint * env;
        outgoingLight += cabin*vec3(.008,.010,.011);
        #include <opaque_fragment>`)
  }
  const model = new THREE.Mesh(geometry, finish)
  model.castShadow = model.receiveShadow = true
  model.name = 'parked ' + variant
  return model
}
