import * as THREE from 'three'
import type { World } from './scene.ts'

// Inferred joinery, never part of the surveyed mesh. Each wall gets a row of
// opening bounds: layout, up to 3 floors of 10 bays, then the gable light.
export function kirchplatzTrim(
  geo: THREE.BufferGeometry,
  world: World,
  walls: {
    i: number
    end: number
    left: number
    topLeft: number
    topRight: number
    base: number
    peak: number
    apex: number
    street?: string
  }[]
) {
  const cuts = new Float32Array(32 * 4 * Math.max(1, walls.length))
  const p = geo.getAttribute('position'),
    normal = geo.getAttribute('normal'),
    face = geo.getAttribute('facade')
  const pos: number[] = [],
    colors: number[] = [],
    pane: number[] = [],
    projecting: number[] = [],
    indices: number[] = []
  const color = new THREE.Color()
  const roads = world.roads.flatMap((r) => r.points).filter(([x, , z]) => x * x + z * z < 95 * 95)
  const spans = []
  for (const [index, { i, end, left, topLeft, topRight, base, peak, apex, street }] of walls.entries()) {
    const width = face.getX(i),
      height = face.getY(i),
      id = world.ids[i / 3]
    const x0 = p.getX(left),
      z0 = p.getZ(left),
      nx = normal.getX(i),
      nz = normal.getZ(i)
    const style = ((id + 1) * 0.618034) % 1
    const variant = Math.abs(Math.sin(x0 * 13 + z0 * 7))
    const mx = x0 + (nz * width) / 2,
      mz = z0 - (nx * width) / 2
    spans.push({ x0, z0, nx, nz, mx, mz, width, base, height, index, i })
    // Commons D-6-79-141-4 Greußenheim 0037/0038, looking south past the
    // memorial. Match the projected gable and yellow corner by position, not
    // by compiler order. The profiles and dimensions are inferred.
    const stepped = Math.hypot(mx - 13.6, mz - 56) < 1 && nz < -0.9 && apex > 2 && width - apex > 2
    const civic = mx > 9 && mx < 33 && mz > 14 && mz < 34 && height > 6
    const stone = stepped || civic ? 0xb57460 : [0xc49b86, 0xd2b599, 0xe4d9c3, 0xb89380, 0xc7bba6][id % 5]
    const wood = [0x516a5e, 0x885f4c, 0x647675, 0x735849][id % 4]
    const sash = street ? 0xf5f2e9 : id % 6 === 0 ? 0x90664e : 0xded9cc
    const metal = 0x89857d
    // Wall-local coordinates are metres along the wall, above grade, and
    // outward. Four separate vertices per face keep the arrises sharp.
    const quad = (tint: number, a: number[], b: number[], c: number[], d: number[], glass = 0) => {
      const k = pos.length / 3
      color.set(tint)
      for (const [u, y, out] of [a, b, c, d]) {
        pos.push(x0 + nz * u + nx * out, base + y, z0 - nx * u + nz * out)
        const shade = tint === sash ? 1 : THREE.MathUtils.clamp(0.9 + out * 2.4, 0.42, 1)
        colors.push(color.r * shade, color.g * shade, color.b * shade)
      }
      pane.push(0, 0, glass, index, 1, 0, glass, index, 1, 1, glass, index, 0, 1, glass, index)
      // Only eaves, balconies and other deep projections resolve beyond
      // the sun map's filter radius. Keep recessed joinery out of that pass.
      const batch = glass === 0 && Math.max(a[2], b[2], c[2], d[2]) > 0.2 ? projecting : indices
      batch.push(k, k + 1, k + 2, k, k + 2, k + 3)
    }
    // Open-backed trim, from the wall or the bottom of the recess to its lip.
    const trim = (tint: number, x: number, y: number, w: number, h: number, back: number, out: number) => {
      const l = x - w / 2,
        r = x + w / 2,
        lo = y - h / 2,
        hi = y + h / 2
      const a = [l, lo, out],
        b = [r, lo, out],
        c = [r, hi, out],
        d = [l, hi, out]
      quad(tint, a, b, c, d)
      quad(tint, [l, lo, back], a, d, [l, hi, back])
      quad(tint, b, [r, lo, back], [r, hi, back], c)
      quad(tint, d, c, [r, hi, back], [l, hi, back])
      quad(tint, [l, lo, back], [r, lo, back], b, a)
    }

    // Spend the fine detail on elevations facing a street or square.
    let nearest = Infinity,
      along = 0
    for (const [x, , z] of roads) {
      const u = nz * (x - x0) - nx * (z - z0),
        out = nx * (x - x0) + nz * (z - z0)
      if (out > 0 && out < nearest && u > 0 && u < width) {
        nearest = out
        along = u
      }
    }
    const frontage = nearest < 14 && Math.hypot(mx, mz) < 48 && width > 3.5
    const gable = apex > 0.4 && width - apex > 0.4 && peak > Math.max(topLeft, topRight) + 0.35
    const edges = gable
      ? [
          [0, topLeft - base, apex, peak - base],
          [apex, peak - base, width, topRight - base]
        ]
      : [[0, topLeft - base, width, topRight - base]]
    for (const [start, low, finish, high] of edges) {
      const slope = (high - low) / (finish - start)
      if (stepped) {
        const tread = (finish - start) / 8
        for (let j = 0; j < 8; j++) {
          const x = start + (j + 0.5) * tread
          const y = low + (x - start) * slope + 0.5 * Math.abs(slope) * tread
          trim(stone, x, y - 0.17, tread, 0.73, -0.17, 0.11)
          trim(0x854939, x, y + 0.21, tread + 0.09, 0.085, -0.21, 0.15)
        }
        continue
      }
      const a = start === 0 ? -0.21 : start,
        b = finish === width ? width + 0.21 : finish
      const h = low + slope * (a - start),
        k = high + slope * (b - finish)
      const overhang = gable ? 0.23 : 0.37
      quad(0x674330, [a, h, 0], [b, k, 0], [b, k, overhang], [a, h, overhang])
      quad(0x51372c, [a, h - 0.115, overhang], [b, k - 0.115, overhang], [b, k, overhang], [a, h, overhang])
      quad(0x9b5035, [a, h, overhang], [b, k, overhang], [b, k + 0.05, overhang], [a, h + 0.05, overhang])
      quad(0x4b3629, [a, h - 0.115, 0], [b, k - 0.115, 0], [b, k - 0.115, overhang], [a, h - 0.115, overhang])
      if (frontage && height > 3) {
        // Purlin ends under the verge, closer-spaced rafter tails under the eaves.
        const count = Math.max(2, Math.round((finish - start) / (gable ? 2.2 : 0.87)))
        for (let j = 0; j < count; j++) {
          const x = start + ((j + 0.5) * (finish - start)) / count
          const y = low + (x - start) * slope
          trim(0x674637, x, y - 0.185, gable ? 0.18 : 0.115, 0.21, 0, overhang - 0.024)
        }
        if (gable) {
          quad(0xc9b49b, [a, h - 0.2, 0.065], [b, k - 0.2, 0.065], [b, k - 0.11, 0.065], [a, h - 0.11, 0.065])
          quad(0x816958, [a, h - 0.2, 0], [b, k - 0.2, 0], [b, k - 0.2, 0.065], [a, h - 0.2, 0.065])
        }
      }
      for (const [u, y] of [
        [a, h],
        [b, k]
      ])
        quad(0x51372c, [u, y, 0], [u, y, overhang], [u, y - 0.115, overhang], [u, y - 0.115, 0])
    }
    if (!gable && Math.abs(topLeft - topRight) < 0.12 && width > 2.2) {
      // Folded zinc trough and a return elbow to a strapped downpipe.
      const pipe = 0.23
      trim(0xbaa183, width / 2, height - 0.22, width, 0.08, 0, 0.15)
      trim(0x9e9281, width / 2, height - 0.29, width, 0.055, 0, 0.095)
      for (let s = 0; s < 6; s++) {
        const t = (Math.PI * s) / 6,
          u = (Math.PI * (s + 1)) / 6
        const a = height - 0.07 - 0.085 * Math.sin(t),
          b = height - 0.07 - 0.085 * Math.sin(u)
        const r = 0.44 + 0.085 * Math.cos(t),
          q = 0.44 + 0.085 * Math.cos(u)
        quad(metal, [0, a, r], [width, a, r], [width, b, q], [0, b, q])
      }
      const foot = world.field.sample(x0 + nz * pipe, z0 - nx * pipe) - base
      for (let s = 0; s < 8; s++) {
        const t = (Math.PI * s) / 4,
          u = (Math.PI * (s + 1)) / 4
        const a = pipe + 0.056 * Math.cos(t),
          b = pipe + 0.056 * Math.cos(u)
        const r = 0.09 + 0.056 * Math.sin(t),
          q = 0.09 + 0.056 * Math.sin(u)
        quad(metal, [a, foot, r], [b, foot, q], [b, height - 0.52, q], [a, height - 0.52, r])
        quad(metal, [a, height - 0.52, r], [b, height - 0.52, q], [b, height - 0.1, q + 0.35], [a, height - 0.1, r + 0.35])
      }
      for (let y = foot + 0.5; y < height - 0.55; y += 1.85) trim(0x4c4843, pipe, y, 0.13, 0.034, 0, 0.16)
    }

    const court = height < 2.7 && height > 2.05 && (frontage || (width > 8 && Math.hypot(mx, mz) < 40))
    const floors = THREE.MathUtils.clamp(Math.floor((height + 0.55) / 2.85), 1, 3)
    const storey = height / floors
    const bays = court ? 1 : THREE.MathUtils.clamp(Math.round(width / (2.4 + style * 0.84)), 1, 10),
      bay = width / bays
    const offset = index * 128
    cuts.set([bay, storey, apex, gable ? peak - base - height : 0], offset)
    for (let j = i; j < end; j++) {
      face.setZ(j, style)
      face.setW(j, -2 - index)
    }
    if (street) {
      // Hauptstraße, July 2022 appearance. Colours, openings and the structures
      // spanning gaps between surveyed shells are visual inferences only.
      const blue = street.startsWith('blue'),
        cream = street === 'cream',
        sage = street.startsWith('sage')
      const green = street === 'balcony' || street === 'return' || street === 'garage'
      const paint = geo.getAttribute('color')
      color.set(blue ? 0xa7bfe2 : green ? 0xc0d59f : sage ? 0xe0e1bd : 0xf3dfbf)
      for (let j = i; j < end; j++) paint.setXYZ(j, color.r, color.g, color.b)
      const plinth = blue ? 0.96 : cream ? 1.13 : 0.68
      trim(blue ? 0x8496ba : green ? 0xb2b2a1 : 0x938d86, width / 2, plinth / 2 - 0.42, width, plinth + 0.84, 0, 0.018)

      if (street === 'blue' || cream) {
        // Zinc downpipe, elbow, wall straps and a small recessed letter slot.
        for (let j = 0; j < 10; j++) {
          const a = (j * Math.PI) / 5,
            b = ((j + 1) * Math.PI) / 5
          const l = 0.115 + 0.061 * Math.cos(a),
            r = 0.115 + 0.061 * Math.cos(b)
          const d = 0.115 + 0.061 * Math.sin(a),
            e = 0.115 + 0.061 * Math.sin(b)
          quad(0x898983, [l, -0.4, d], [r, -0.4, e], [r, height - 0.51, e], [l, height - 0.51, d])
          quad(0x898983, [l, height - 0.51, d], [r, height - 0.51, e], [r - 0.36, height - 0.14, e], [l - 0.36, height - 0.14, d])
        }
        for (let y = 0.68; y < height - 0.5; y += 1.9) trim(0x69665d, 0.115, y, 0.136, 0.036, 0, 0.185)
        if (blue) {
          trim(0x69645c, 0.61, 1.38, 0.39, 0.19, 0, 0.038)
          trim(0x302b26, 0.61, 1.4, 0.32, 0.047, 0.038, 0.06)
          trim(0xa49981, 0.61, 1.45, 0.36, 0.036, 0.038, 0.09)
        }
      }
      if (street === 'balcony') {
        // The deck bridges the recessed drive to the blue house. Local depth
        // runs across the gap, so the balustrade faces along the wall.
        trim(0x65402c, 3.77, 3.12, 4.96, 0.17, 0, 5.48)
        for (let j = 0; j < 9; j++) trim(0x513222, 1.43 + j * 0.59, 2.92, 0.16, 0.25, 0, 5.44)
        for (const y of [3.32, 4.08]) trim(0x543624, 1.34, y, 0.11, 0.09, 0, 5.36)
        for (let j = 0; j < 35; j++) {
          const d = j * 0.15
          trim([0x926043, 0x805034, 0x77472c, 0x895537][j % 4], 1.26, 3.69, 0.058, 0.96, d, d + 0.125)
        }
        trim(0x563728, 1.27, 4.19, 0.19, 0.07, 0, 5.39)
        trim(0x42332b, 6.08, 1.13, 0.24, 3.5, 0, 5.55)
        // The garage faces across the wall. Split the boarding into two
        // framed leaves with compression braces rising from the lower hinges.
        for (const side of [-1, 1]) {
          const centre = 2.68 + side * 1.18
          for (let j = 0; j < 15; j++) {
            const d = centre - 1.175 + j * 0.157
            const oak = [0x946747, 0x895b40, 0x996849, 0x80563e, 0x8c6046][Math.floor(5 * (((j + 2 + side) * 0.618034) % 1))]
            trim(oak, 5.89, 1.52, 0.03, 2.54, d, d + 0.14)
          }
          for (const d of [centre - 1.17, centre + 1.04]) trim(0x69442f, 5.85, 1.52, 0.06, 2.54, d, d + 0.13)
          for (const y of [0.68, 2.61]) trim(0x724c34, 5.85, y, 0.06, 0.16, centre - 1.04, centre + 1.04)
          const foot = centre + side * 1.04, head = centre - side * 1.04
          quad(0x754e37, [5.83, 0.76, foot], [5.83, 0.76, foot - side * 0.21], [5.83, 2.53, head], [5.83, 2.53, head + side * 0.21])
          for (const y of [0.68, 2.61]) {
            const hinge = foot - side * 0.08
            trim(0x302e2a, 5.8, y, 0.04, 0.072, hinge - 0.21, hinge + 0.21)
            for (const d of [hinge - 0.15, hinge + 0.15]) trim(0x998b79, 5.77, y, 0.02, 0.03, d - 0.015, d + 0.015)
          }
        }
        trim(0x292827, 5.79, 1.47, 0.06, 0.24, 2.71, 2.79)
        trim(0xb0a99a, 5.73, 1.52, 0.08, 0.035, 2.74, 2.92)
        // Negative pane codes mark the two pitches of the same paved ramp.
        quad(0xffffff, [0, -0.47, 0], [1.2, -0.11, 0], [1.2, 0.066, 5.5], [0, -0.294, 5.5], -1)
        quad(0xffffff, [1.2, -0.11, 0], [5.96, 0.366, 0], [5.96, 0.542, 5.5], [1.2, 0.066, 5.5], -2)
        for (let j = 0; j < 38; j++) {
          const l = (j * width) / 38,
            r = l + width / 38 - 0.007
          const [a, b] = [l, r].map(
            (u) => peak - base - 0.08 - (u < apex ? (peak - topLeft) * (1 - u / apex) : ((peak - topRight) * (u - apex)) / (width - apex))
          )
          quad(j % 3 ? 0x91613d : 0x825332, [l, 2.91, 0.055], [r, 2.91, 0.055], [r, b, 0.055], [l, a, 0.055])
        }
        trim(0xded9c2, 4.8, 1.03, 0.93, 2.19, 0, 0.06)
        trim(0xaba48a, 4.8, 1.02, 0.79, 2.05, 0.06, 0.08)
        trim(0x473d37, 4.53, 1, 0.14, 0.035, 0.08, 0.14)
      }
      if (street === 'gate' || cream || street === 'garage') {
        // Paired boarded yard gates with sandstone jambs and a tiled coping.
        const yard = street === 'gate'
        const x = yard ? width + 2.22 : cream ? width + 1.95 : width / 2
        const w = yard ? 3.49 : cream ? 3.05 : width - 0.68
        const top = yard ? 3.19 : 2.84
        trim(0x392821, x, top / 2 - 0.31, w, top + 0.62, 0, 0.06)
        const boards = Math.round(w / 0.14)
        for (let j = 0; j < boards; j++) {
          const u = x - w / 2 + ((j + 0.5) * w) / boards
          const oak = [0xa96a41, 0x955331, 0x9c5b37, 0xa66139, 0x8d4e30][Math.floor(5 * ((j * 0.618034) % 1))]
          trim(yard ? oak : j % 3 ? 0x573c2b : 0x624430, u, top / 2 - 0.28, w / boards - 0.014, top + 0.56, 0.06, 0.098)
        }
        for (const side of [-1, 1]) {
          const edge = x + side * w / 2
          const rail = yard ? 0x784129 : 0x452e21
          for (const post of [edge - side * 0.09, x + side * 0.075])
            trim(rail, post, top / 2 - 0.31, 0.13, top + 0.62, 0.098, 0.15)
          for (const y of [0.42, top - 0.34]) {
            trim(rail, x + side * (w / 4 - 0.008), y, w / 2 - 0.295, 0.17, 0.098, 0.144)
            // Forged straps taper away from the hinge barrel.
            const tip = edge - side * 0.76
            trim(0x282626, edge - side * 0.048, y, 0.052, 0.22, 0.15, 0.198)
            quad(0x302c29, [edge, y - 0.056, 0.158], [tip, y - 0.023, 0.158], [tip, y + 0.023, 0.158], [edge, y + 0.056, 0.158])
            for (const offset of [0.11, 0.37, 0.69]) trim(0x988674, edge - side * offset, y, 0.03, 0.03, 0.158, 0.174)
          }
          const u = x + side * (w / 2 + 0.21)
          trim(0xe3caa5, u, top / 2 - 0.27, 0.45, top + 0.64, -0.33, 0.26)
          if (yard) for (let j = 0; j < 17; j++) trim(j % 2 ? 0xb89974 : 0xcdb08e, u, 0.1 + j * 0.182, 0.46, 0.175, 0.26, 0.31)
        }
        trim(0x422c22, x, top + 0.11, w + 1.01, 0.21, -0.49, 0.4)
        for (const u of [x - w / 2 - 0.51, x + w / 2 + 0.51])
          quad(0x773a24, [u, top + 0.14, -0.48], [u, top + 0.45, -0.48], [u, top + 0.17, 0.49], [u, top + 0.14, 0.49])
        trim(0x733921, x, top + 0.155, w + 1.1, 0.091, 0.39, 0.52)
        trim(0x272424, x + 0.075, 1.01, 0.095, 0.29, 0.15, 0.169)
        trim(0x998777, x + 0.075, 0.94, 0.03, 0.049, 0.169, 0.178)
        trim(0x352f2a, x + 0.15, 1.07, 0.19, 0.041, 0.169, 0.239)
        for (let j = 0; j < boards + 8; j++) {
          const l = x - w / 2 - 0.56 + (j * (w + 1.12)) / (boards + 8),
            r = l + (w + 1.12) / (boards + 8)
          const y = top + 0.49 - 0.021 * (j % 3)
          quad(0xac5032, [l, y, -0.47], [r, y, -0.47], [r, y - 0.29, 0.52], [l, y - 0.29, 0.52])
        }
      }
      if (street === 'gate' || street === 'garage' || street === 'return') continue
      if (street === 'stairs') {
        // The flight descends along the house towards the corner, not out
        // into Hauptstraße. The lower treads widen towards the pavement.
        const x = width - 4.15
        trim(0x744932, x, 2.11, 1.18, 2.29, 0, 0.055)
        trim(0x41362d, x, 2.55, 0.84, 1.01, 0.055, 0.09)
        for (let j = 0; j < 7; j++) {
          const w = j ? 0.29 : 1.4, u = x + 0.7 + j * 0.29 - w / 2
          const out = 1.03 + j * 0.055
          trim(0x89827b, u, 0.14 - j * 0.075, w, 1.47 - j * 0.15, 0, out)
          trim(0xb4b1aa, u + 0.016, 0.9 - j * 0.15, w + 0.032, 0.08, 0, out + 0.035)
        }
        for (const out of [0.08, 1]) {
          const foot = out > 0.5 ? 1.3 : out
          trim(0x625e54, x + 0.66, 1.36, 0.035, 0.91, out, out + 0.035)
          trim(0x625e54, x + 2.31, 0.47, 0.035, 0.92, foot, foot + 0.035)
          quad(0x625e54, [x + 0.66, 1.78, out], [x + 2.31, 0.89, foot], [x + 2.31, 0.94, foot], [x + 0.66, 1.83, out])
        }
        continue
      }
      // Four narrow sandstone-framed lights, then two and one in the cream
      // gable. The blue house has broad paired casements and roller blinds.
      const cols = cream || sage ? 4 : street === 'blue' ? 2 : green ? 1 : 3
      const rows = green ? 1 : 2
      cuts.set([width / cols, cream ? -3.68 : height / rows], offset)
      for (let j = 0; j < cols * rows + Number(gable && !green); j++) {
        const attic = j === cols * rows,
          row = Math.floor(j / cols),
          col = j % cols
        if (cream && row === 1 && (col === 0 || col === 3)) continue
        const x = attic ? apex : green ? 2.69 : cream && !row ? width * [0.17, 0.35, 0.65, 0.83][col] : ((col + 0.5) * width) / cols
        const w = attic ? 0.69 : cream ? 0.91 : green ? 0.86 : blue ? 2.13 : 1.26
        const h = attic ? 1.04 : green ? 1.01 : cream ? 1.46 : 1.31
        const y = attic ? peak - base - 1.98 : cream ? 2.77 + row * 2.82 : green ? 1.48 : 2.12 + (row * height) / rows
        const l = x - w / 2,
          r = x + w / 2,
          b = y - h / 2,
          t = y + h / 2
        cuts.set([x, y, w / 2, h / 2], offset + 4 * (attic ? 31 : 1 + 10 * row + col))
        const reveal = cream ? 0xb0715c : blue ? 0xc4cfe0 : 0xd2c6aa
        const edge = cream ? 0.15 : 0.043
        for (const side of [-1, 1]) {
          trim(reveal, x + (side * (w + edge)) / 2, y, edge + 0.006, h + 2 * edge, -0.19, 0.033)
          trim(sash, x + side * (w / 2 - 0.045), y, 0.091, h, -0.19, -0.108)
          trim(sash, x, y + side * (h / 2 - 0.04), w, 0.08, -0.19, -0.11)
        }
        trim(reveal, x, t + edge / 2, w, edge, -0.19, 0.032)
        trim(0xc9beaa, x, b - 0.045, w + 0.23, 0.09, -0.19, 0.15)
        trim(0x716c63, x, b - 0.105, w + 0.13, 0.032, 0, 0.074)
        quad(0xffffff, [l, b, -0.19], [r, b, -0.19], [r, t, -0.19], [l, t, -0.19], blue && !row ? 1.37 : 0.3 + 0.12 * (j % 5))
        if (w > 1.1) trim(sash, x, y, 0.11, h, -0.19, -0.103)
        if (!attic && !green) {
          trim(0xddd8cb, x, t - 0.059, w, 0.12, -0.104, 0.009)
          const drop = blue ? (row ? h - 0.04 : 0.31) : cream ? (j === 5 ? 0.88 : 0.18) : [0.32, 1.22, 0.14, 0.69][j % 4]
          trim(0xd2cbbd, x, t - drop / 2, w, drop, -0.085, -0.061)
          for (let v = 0.14; v < drop; v += 0.048) quad(0x887f72, [l, t - v, -0.058], [r, t - v, -0.058], [r, t - v + 0.01, -0.058], [l, t - v + 0.01, -0.058])
        }
        if (!row && (blue || (cream && !col))) {
          const vent = cream ? 0.81 : 0.57
          trim(0x535351, x, vent, 1.11, 0.45, 0.018, 0.039)
          trim(0x202528, x, vent, 0.94, 0.3, 0.039, 0.045)
          for (const side of [-1, 1]) {
            trim(sash, x + side * 0.51, vent, 0.08, 0.45, 0.038, 0.085)
            trim(sash, x, vent + side * 0.19, 0.94, 0.075, 0.038, 0.085)
          }
          trim(0xc3b9a4, x, vent - 0.25, 1.16, 0.066, 0, 0.14)
        }
      }
      continue
    }
    if (civic || stepped) {
      const paint = geo.getAttribute('color')
      color.set(civic ? 0xf1daaa : 0xf2ece3)
      for (let j = i; j < end; j++) paint.setXYZ(j, color.r, color.g, color.b)
    }
    if (court) {
      // Two timber leaves under a continuous lintel on low courtyard wings.
      const x = width / 2,
        w = Math.min(3.3, width - 0.8),
        top = height - 0.28
      cuts.set([x, (top - 0.24) / 2, w / 2, (top + 0.24) / 2], offset + 4)
      trim(0x493d33, x, (top - 0.24) / 2, w, top + 0.24, -0.27, -0.21)
      for (let j = 0; j < 20; j++) {
        const u = x - w / 2 + ((j + 0.5) * w) / 20
        trim(j % 4 ? wood : 0x625043, u, (top - 0.24) / 2, w / 20 - 0.009, top + 0.24, -0.21, -0.17)
      }
      for (const side of [-1, 1]) {
        trim(stone, x + side * (w / 2 + 0.085), top / 2 - 0.12, 0.18, top + 0.26, -0.24, 0.08)
        for (const y of [0.33, top - 0.31]) trim(0x362f2a, x + side * (w / 2 - 0.31), y, 0.62, 0.06, -0.17, -0.13)
      }
      trim(stone, x, top + 0.075, w + 0.42, 0.16, -0.24, 0.09)
      trim(0x382f26, x, top / 2, 0.062, top, -0.17, -0.13)
      continue
    }
    if (width < 2.05 || height < 2.45) continue
    const door = nearest < 14 && bays > 1 ? Math.floor(along / bay) : -1
    if (floors > 1 && (civic || id % 3 !== 0)) {
      trim(stone, width / 2, storey - 0.07, width, 0.092, 0, 0.074)
      trim(0xdcc7a9, width / 2, storey, width, 0.049, 0, 0.11)
    }
    if (stepped) {
      // The memorial sightline shows a circular light rather than a sash.
      const y = peak - base - 1.63
      for (let j = 0; j < 24; j++) {
        const a = (j * Math.PI) / 12,
          b = ((j + 1) * Math.PI) / 12
        const ring = [a, b].map((t) => [0.32, 0.47].map((r) => [apex + r * Math.cos(t), y + r * Math.sin(t), 0.095]))
        const [[innerA, outerA], [innerB, outerB]] = ring
        quad(stone, innerA, outerA, outerB, innerB)
        quad(0x714638, innerA, innerB, [innerB[0], innerB[1], 0.02], [innerA[0], innerA[1], 0.02])
      }
      trim(0x344047, apex, y, 0.65, 0.65, 0, 0.021)
      trim(stone, apex, y, 0.04, 0.64, 0.021, 0.054)
      trim(stone, apex, y, 0.64, 0.04, 0.021, 0.054)
    }
    const attic = !stepped && gable && peak - base - height > 2.25 && Math.min(apex, width - apex) > 1.6
    for (let cell = 0; cell < floors * bays + Number(attic); cell++) {
      const roof = cell === floors * bays,
        row = Math.floor(cell / bays),
        col = cell % bays
      const x = roof ? apex : (col + 0.5) * bay
      const grade = world.field.sample(x0 + nz * x, z0 - nx * x) - base
      const entrance = !roof && row === 0 && col === door && grade + 2.45 < storey
      const landing = entrance && frontage && nearest > 3 && storey > grade + 2.95 && !civic
      const wide = !roof && !entrance && frontage && !civic && style > 0.55 && row === 0 && bay > 2.7
      const w = roof ? 0.72 : entrance ? 1.22 : wide ? Math.min(bay - 1.04, 1.89) : Math.min(bay - 0.76, 1.02 + style * 0.29)
      const h = roof ? 0.91 : entrance ? 2.21 : Math.min(civic ? 1.95 : wide ? 1.4 : 1.38 + variant * 0.29, storey - 1.02)
      const y = roof ? height + 1.02 : entrance ? grade + (landing ? 0.44 : 0.12) + h / 2 : (row + 0.5) * storey
      const bottom = y - h / 2,
        top = y + h / 2
      if (!entrance && bottom < grade + 0.18) continue
      cuts.set([x, y, w / 2, h / 2], offset + 4 * (roof ? 31 : 1 + 10 * row + col))
      const depth = entrance ? (landing ? -0.48 : -0.26) : wide ? -0.24 : -0.155
      const lip = id % 3 === 0 ? 0.028 : 0.06
      for (const side of [-1, 1]) {
        trim(stone, x + side * (w / 2 + 0.058), y, 0.12, h + 0.02, depth, lip)
      }
      trim(stone, x, top + 0.065, w + 0.24, 0.135, depth, lip)
      if (entrance || (row === 0 && id % 2 === 0)) {
        trim(stone, x, top + 0.161, w + 0.34, 0.062, 0, 0.128)
        trim(0xccab92, x, top + 0.201, w + 0.4, 0.034, 0, 0.158)
      }
      trim(0xb8a890, x, bottom - 0.052, w + 0.35, 0.112, depth, entrance ? 0.31 : 0.17)
      trim(0x83715f, x, bottom - 0.124, w + 0.21, 0.04, 0, 0.098)
      if (entrance) {
        trim(wood, x, y, w, h, depth - 0.05, depth)
        for (const side of [-1, 1]) {
          for (const level of [-0.72, -0.16]) {
            trim(0x46342b, x + side * 0.25, y + level, 0.41, 0.46, depth, depth + 0.029)
            trim(wood, x + side * 0.25, y + level, 0.34, 0.39, depth + 0.029, depth + 0.056)
          }
          const u = x + side * 0.25
          quad(
            0xffffff,
            [u - 0.19, y + 0.23, depth + 0.01],
            [u + 0.19, y + 0.23, depth + 0.01],
            [u + 0.19, y + 0.95, depth + 0.01],
            [u - 0.19, y + 0.95, depth + 0.01],
            0.24
          )
          trim(wood, u, y + 0.59, 0.4, 0.044, depth, depth + 0.04)
        }
        trim(0xb39862, x, y - 1.04, w, 0.09, depth, depth + 0.024)
        const mailbox = x + (col === 0 ? 0.91 : -0.91)
        trim(0x383531, mailbox, y + 0.31, 0.27, 0.35, 0, 0.105)
        trim(0xada28f, mailbox, y + 0.39, 0.26, 0.04, 0.105, 0.134)
        trim(0xcfaa65, x + 0.41, y - 0.04, 0.16, 0.032, depth, depth + 0.095)
        if (landing) {
          // Sink the first riser below grade on sloping pavement.
          trim(0x958675, x, grade - 0.13, w + 0.62, 0.43, -0.02, 1.09)
          for (let j = 1; j < 3; j++) trim(0xad9984, x, grade + 0.15 * j, w + 0.62 - 0.06 * j, 0.17, -0.02, 1.09 - j * 0.28)
          const rail = x + (col === 0 ? -0.78 : 0.78)
          for (const out of [0.16, 0.57, 0.94]) trim(0x373b39, rail, grade + 0.74 - 0.408 * out, 0.04, 0.98, out - 0.02, out + 0.02)
          for (const u of [rail - 0.025, rail + 0.025]) {
            quad(0x373b39, [u, grade + 1.2, 0], [u, grade + 0.78, 1.03], [u, grade + 0.84, 1.03], [u, grade + 1.26, 0])
          }
          quad(
            0x575954,
            [rail - 0.025, grade + 1.26, 0],
            [rail + 0.025, grade + 1.26, 0],
            [rail + 0.025, grade + 0.84, 1.03],
            [rail - 0.025, grade + 0.84, 1.03]
          )
          if (style > 0.45 && top + 0.71 < storey) {
            // A shallow tiled hood carried on timber brackets.
            const l = x - 1.02,
              r = x + 1.02
            for (const u of [x - 0.68, x + 0.68]) {
              trim(0x594335, u, top + 0.2, 0.094, 0.11, 0, 0.81)
              quad(0x594335, [u, top - 0.31, 0], [u, top - 0.16, 0], [u, top + 0.16, 0.53], [u, top + 0.16, 0.68])
            }
            for (const u of [l, r]) quad(0x694536, [u, top + 0.54, 0], [u, top + 0.62, 0], [u, top + 0.3, 0.95], [u, top + 0.2, 0.95])
            quad(0x574032, [l, top + 0.55, 0], [r, top + 0.55, 0], [r, top + 0.23, 0.88], [l, top + 0.23, 0.88])
            trim(0x654336, x, top + 0.24, 2.04, 0.13, 0.84, 0.92)
            for (let j = 0; j < 12; j++) {
              const u = l + j * 0.17,
                y = top + 0.62 - 0.012 * (j % 3)
              quad(0xa2563c, [u, y, 0], [u + 0.17, y, 0], [u + 0.17, y - 0.32, 0.95], [u, y - 0.32, 0.95])
            }
          }
        } else trim(0x998775, x, grade + 0.01, w + 0.48, 0.15, -0.01, 0.42)
        continue
      }
      const seed = (((id + cell * 23 + index * 7) % 97) + 1) / 98
      quad(0xffffff, [x - w / 2, bottom, depth], [x + w / 2, bottom, depth], [x + w / 2, top, depth], [x - w / 2, top, depth], seed)
      for (const side of [-1, 1]) {
        trim(sash, x + side * (w / 2 - 0.04), y, 0.082, h, depth, depth + 0.052)
        trim(sash, x, y + side * (h / 2 - 0.04), w - 0.16, 0.082, depth, depth + 0.052)
      }
      for (const u of wide ? [x - w / 6, x + w / 6] : [x]) trim(sash, u, y, 0.064, h - 0.16, depth, depth + 0.063)
      if (id % 4 !== 0 && !roof) trim(sash, x, y + h * 0.19, w - 0.16, 0.047, depth, depth + 0.056)
      if (seed > 0.76 && !roof) {
        const drop = (seed - 0.72) * h * 2.7
        trim(0xc4bbae, x, top - drop / 2, w, drop, depth + 0.07, depth + 0.085)
        for (let v = 0.044; v < drop; v += 0.052) {
          const z = depth + 0.09
          quad(0x8c847a, [x - w / 2, top - v, z], [x + w / 2, top - v, z], [x + w / 2, top - v + 0.009, z], [x - w / 2, top - v + 0.009, z])
        }
      }
      if (style < 0.47 && !roof && !civic && bay > w * 2 + 0.47) {
        for (const side of [-1, 1]) {
          const u = x + side * (w * 0.75 + 0.157)
          trim(wood, u, y, w * 0.48, h + 0.07, 0.015, 0.078)
          for (let v = bottom + 0.085; v < top - 0.07; v += 0.075) {
            const r = w * 0.185
            quad(wood, [u - r, v, 0.107], [u + r, v, 0.107], [u + r, v + 0.065, 0.078], [u - r, v + 0.065, 0.078])
          }
          for (const level of [-0.38, 0.38]) trim(0x372d23, u, y + h * level, w * 0.46, 0.045, 0.078, 0.115)
        }
      }
    }
  }
  const openings = new THREE.DataTexture(cuts, 32, Math.max(1, walls.length), THREE.RGBAFormat, THREE.FloatType)
  openings.needsUpdate = true
  // Once all walls are painted, pack the nearest facing façades into each
  // receiver's row. Three texels per wall: plane, profile and plaster colour.
  const profiles = new Float32Array(16 * 12 * Math.max(1, walls.length))
  for (const { mx, mz, nx, nz, index } of spans) {
    const facing = spans.filter(w => {
      const dx = w.mx - mx, dz = w.mz - mz
      return dx * nx + dz * nz > 0.1 && dx * w.nx + dz * w.nz < -0.1 && dx * dx + dz * dz < 40 ** 2
    })
    facing.sort((a, b) => Math.hypot(a.mx - mx, a.mz - mz) - Math.hypot(b.mx - mx, b.mz - mz))
    for (const [slot, w] of facing.slice(0, 16).entries()) {
      color.fromBufferAttribute(geo.getAttribute('color'), w.i)
      profiles.set([w.x0, w.z0, w.nx, w.nz, w.width, w.base, w.height, w.index, color.r, color.g, color.b, 0], (index * 16 + slot) * 12)
    }
  }
  const opposite = new THREE.DataTexture(profiles, 48, Math.max(1, walls.length), THREE.RGBAFormat, THREE.FloatType)
  opposite.needsUpdate = true
  const mesh = new THREE.BufferGeometry()
  mesh.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  mesh.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  mesh.setAttribute('pane', new THREE.Float32BufferAttribute(pane, 4))
  mesh.setIndex(indices.concat(projecting))
  mesh.computeVertexNormals()
  mesh.setDrawRange(0, indices.length)
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.72 })
  material.onBeforeCompile = (shader) => {
    shader.uniforms.paneSky = { value: world.clouds }
    shader.uniforms.opposite = { value: opposite }
    shader.uniforms.openings = { value: openings }
    shader.uniforms.drivePavers = { value: world.pavers }
    shader.uniforms.grain = { value: world.stucco }
    shader.vertexShader =
      'attribute vec4 pane; varying vec4 vPane; varying vec3 vTrim;\n' + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvPane=pane; vTrim=position;')
    shader.fragmentShader =
      'uniform highp sampler2D opposite, openings; uniform sampler2D paneSky, drivePavers, grain; varying vec4 vPane; varying vec3 vTrim;\n' +
      shader.fragmentShader.replace('#include <color_fragment>', `
        #include <color_fragment>
        if (vPane.z < 0.) {
          float run = vPane.z < -1.5 ? 1.2 + vPane.x*4.76 : vPane.x*1.2;
          vec2 drive = vec2(run, vPane.y*5.5);
          float shade = (.36 + .64 * (1. - smoothstep(.5,4.5,run))) * (.6 + .4*smoothstep(.0,.48,min(drive.y,5.5-drive.y)));
          diffuseColor.rgb = texture2D(drivePavers, drive/1.7).rgb * shade;
        } else if (vPane.z == 0.) {
          float timber = smoothstep(.035,.11,diffuseColor.r - diffuseColor.b);
          vec2 p = vec2(vTrim.x + vTrim.z, vTrim.y);
          float fleck = texture2D(grain, p * mix(vec2(.58),vec2(2.,.13),timber)).g;
          diffuseColor.rgb *= .49 + 1.17*fleck;
        }`).replace(
        '#include <opaque_fragment>',
        `
      if (vPane.z > 0.0) {
        vec3 eye = normalize(vViewPosition);
        vec3 ray = transformDirectionByInverseViewMatrix(reflect(-eye,normal), viewMatrix);
        vec3 sun = transformDirectionByInverseViewMatrix(directionalLights[0].direction, viewMatrix);
        float az = atan(ray.z,ray.x);
        float h = max(0.0,asin(ray.y)), sunH = max(.12,asin(sun.y));
        float sourceH = h < sunH ? h * .838 / sunH : .838 + (h - sunH) * .733 / (1.571 - sunH);
        vec2 skyUV = vec2(.60 + (az-atan(sun.z,sun.x))/6.283185,(sourceH-.0491)/1.5217);
        vec3 sky = textureLod(paneSky,skyUV,2.0).rgb * vec3(.92,1.06,1.24);
        vec3 reflected = mix(vec3(.075,.077,.08),sky+.08,smoothstep(-.06,.16,ray.y));
        float nearest = 45.;
        for (int k=0; k<48; k+=3) {
          ivec2 slot = ivec2(k, int(round(vPane.w)));
          vec4 plane = texelFetch(opposite,slot,0);
          vec2 n = plane.zw;
          if (dot(n,n) < .5) break;
          float incidence = dot(ray.xz,n);
          if (incidence >= -.001) continue;
          float t = dot(plane.xy-vTrim.xz,n) / incidence;
          if (t <= .25 || t >= nearest) continue;
          vec4 span = texelFetch(opposite,slot+ivec2(1,0),0);
          vec3 hit = vTrim + t*ray;
          vec2 uv = vec2(dot(hit.xz-plane.xy,vec2(n.y,-n.x)),hit.y-span.y);
          if (uv.x < 0. || uv.x > span.x || uv.y < 0.) continue;
          int wall = int(span.w);
          vec4 grid = texelFetch(openings,ivec2(0,wall),0);
          float top = span.z;
          if (grid.w > 0.) top += grid.w * min(uv.x/grid.z,(span.x-uv.x)/(span.x-grid.z));
          if (uv.y > top) continue;
          nearest = t;
          int cell = uv.y >= max(span.z,-2.*grid.y) ? 31 : 1 + min(2,int(uv.y/abs(grid.y)))*10 + min(9,int(uv.x/grid.x));
          vec4 cut = texelFetch(openings,ivec2(cell,wall),0);
          vec2 edge = abs(uv-cut.xy)-cut.zw;
          float blur = .012*t;
          float paint = smoothstep(-blur,blur,max(edge.x,edge.y));
          vec3 tint = texelFetch(opposite,slot+ivec2(2,0),0).rgb;
          vec3 facade = mix(vec3(.038,.053,.072), tint*(.28+.86*max(0.,dot(n,sun.xz))),paint);
          reflected = mix(vec3(.075,.077,.08),facade,smoothstep(0.,.85,uv.y));
        }
        float seed = fract(vPane.z);
        float x = vPane.x + .06*sin(az*2.0) + .035*sin(vPane.y*3.1+seed*6.0);
        float pleats = 1.0-smoothstep(.018,.06,fwidth(vPane.x));
        float fold = .72 + pleats*(.17*sin(x*(47.0+seed*26.0)) + .08*sin(x*117.0));
        float cloth = smoothstep(.22,.28,abs(x-.5)+.45*seed-.17);
        if (vPane.z > 1.0) {
          float hem = .24 + .065*cos(25.13*vPane.x) + .022*sin(64.0*x);
          float lace = .62 + .38*sin(117.*x)*cos(115.*vPane.y);
          cloth = smoothstep(hem-.012,hem+.012,vPane.y) * (lace + .68*exp(-abs(vPane.y-hem-.035)*80.0));
        }
        vec3 room = vec3(.019,.018,.016) + vec3(.155,.145,.127)*cloth*fold;
        float grazing = pow(1.0-clamp(dot(eye,normal),0.0,1.0),5.0);
        vec2 rim = min(vPane.xy,1.0-vPane.xy);
        float occlusion = 0.45+0.55*smoothstep(0.05,0.17,min(rim.x,rim.y));
        outgoingLight = occlusion * mix(room,reflected,.14+.63*grazing+.05*seed);
      }
      #include <opaque_fragment>`
      )
  }
  const trim = new THREE.Mesh(mesh, material)
  trim.name = 'Kirchplatz inferred joinery'
  trim.receiveShadow = true
  const overhangs = new THREE.BufferGeometry()
  overhangs.attributes = mesh.attributes
  overhangs.setIndex(mesh.index)
  overhangs.setDrawRange(indices.length, projecting.length)
  const extensions = new THREE.Mesh(overhangs, material)
  extensions.castShadow = extensions.receiveShadow = true
  trim.add(extensions)
  return { trim, openings }
}
