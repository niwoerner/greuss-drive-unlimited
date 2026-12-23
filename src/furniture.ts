// Fixed street furniture. Coordinates are local metres, angles are the direction
// the visible face points, clockwise from north. See the OSM controls below.
import { benches, shelters } from './world/solids.ts'
import * as THREE from 'three'
import type { World } from './scene.ts'
import { meshHeight, type terrainMesh } from './world/terrainMesh.ts'

type Pair = [number, number]
type Point = [number, number, number]
type Rect = [number, number, number, number]

// Inferred two-sided enamel blades at actual junctions, running parallel to
// the named street. These are way names, not claims about surveyed signposts.
const names: [number, number, number, string][] = [
  [37.99, 42.3, 83, 'Birkenfelder Straße'],
  [10.61, 47.35, 66, 'Kirchplatz'],
  [57.49, 104.32, 288, 'Raiffeisenstraße'],
  [95.62, 90.76, 79, 'Hessengasse'],
  [147.44, 77.85, 76, 'Brunnengasse'],
  [15.88, -34.6, 340, 'Kirchplatz'],
  [20.75, -80.92, 206, 'Malteserstraße'],
  [9.52, -89.09, 166, 'Friedhofstraße'],
  [-8.35, -136.27, 6, 'Franz-Fleischer-Straße'],
  [-111.77, -145.18, 77, 'Schulstraße'],
  [-72.96, -70.18, 39, 'Wagnerstraße'],
  [-105.04, 62.28, 114, 'Bäckerstraße'],
  [-274.25, 109.16, 258, 'Kreuzwegstraße'],
  [290.52, 144.46, 123, 'Leinacher Straße'],
  [304.75, 112.77, 43, 'Adam-Stegerwald-Straße'],
  [-9.42, -248.49, 353, 'Weinbergstraße'],
  [-273.05, -70.26, 351, 'Sudetenstraße'],
  [-332.83, 70.64, 82, 'Blumenstraße'],
  [-284.76, -112.11, 352, 'Franz-Fleischer-Straße'],
]

// One original, mipmapped sheet shared by the hardware and all sign faces.
// Paint in tile-local coordinates so none of the labels require external images.
function signSheet() {
  const page = document.createElement('canvas')
  page.width = page.height = 1024
  const ctx = page.getContext('2d')!
  const tiles = new Map<string, Rect>()
  const white = '#faf9f1', black = '#13191d', red = '#d32123', blue = '#064681'
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, page.width, page.height)
  let slot = 0
  function tile(key: string, draw: () => void, wide = false) {
    if (tiles.has(key)) return
    const w = wide ? 256 : 128, h = wide ? 64 : 128
    const x = (slot * w) % 1024, y = (wide ? 512 : 0) + Math.floor(slot * w / 1024) * h
    slot++
    ctx.save()
    ctx.translate(x + 4, y + 4)
    ctx.scale((w - 8) / 120, (h - 8) / 120)
    ctx.beginPath()
    ctx.rect(-1, -3, 122, 126)
    ctx.clip()
    draw()
    ctx.restore()
    tiles.set(key, [(x + 4) / 1024, 1 - (y + h - 4) / 1024, (w - 8) / 1024, (h - 8) / 1024])
  }
  function rect(color: string, x = -1, y = -3, w = 122, h = 126) {
    ctx.fillStyle = color
    ctx.fillRect(x, y, w, h)
  }
  function disk(color: string, r: number, x = 60, y = 60) {
    ctx.fillStyle = color
    ctx.beginPath()
    ctx.arc(x, y, r, 0, 2 * Math.PI)
    ctx.fill()
  }
  function label(color: string, text: string, y: number, width: number, size: number) {
    ctx.fillStyle = color
    ctx.font = 'bold ' + size + 'px Arial, sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(text, 60, y, width)
  }
  tile('yield', () => {
    rect(red)
    ctx.fillStyle = white
    ctx.beginPath()
    ctx.moveTo(20, 14)
    ctx.lineTo(100, 14)
    ctx.lineTo(60, 94)
    ctx.fill()
  })
  tile('priority', () => {
    rect('#242824')
    ctx.translate(60, 60)
    ctx.rotate(Math.PI / 4)
    rect(white, -41, -41, 82, 82)
    rect('#f6b900', -30, -30, 60, 60)
  })
  for (const speed of ['30', '60']) tile(speed, () => {
    rect(red)
    disk(white, 47)
    label(black, speed, 63, 81, 69)
  })
  for (const start of [true, false]) tile(start ? 'zone' : 'end', () => {
    rect(black)
    rect(white, 2, 2, 116, 116)
    disk(start ? red : '#54585c', 46, 60, 48)
    disk(white, 36, 60, 48)
    label(black, '30', 50, 59, 49)
    label(black, 'ZONE', 106, 90, 22)
    if (!start) {
      ctx.translate(60, 60)
      ctx.rotate(-Math.PI / 4)
      for (let i = -2; i <= 2; i++) rect('#373b3a', -88, i * 5, 176, 2)
    }
  })
  for (const arrow of [false, true]) tile(arrow ? 'start' : 'parking', () => {
    rect(red)
    disk(blue, 48)
    if (arrow) label(white, '←', 42, 43, 41)
    ctx.translate(60, 60)
    ctx.rotate(Math.PI / 4)
    rect(red, -57, -5, 114, 10)
  })
  tile('village', () => {
    rect('#ffc82e')
    rect(black, 2, 3, 116, 114)
    rect('#ffc82e', 4, 6, 112, 108)
    label(black, 'Greußenheim', 48, 101, 28)
    label(black, 'Landkreis Würzburg', 87, 94, 15)
  })
  tile('stop', () => {
    rect('#fcd833')
    disk('#006c46', 57)
    disk('#ffdc2f', 49)
    label('#006c46', 'H', 65, 72, 92)
  })
  for (const text of ['Dorfplatz', 'Birkenfelder Str.']) tile(text, () => {
    rect('#173c38')
    rect(white, 2, 5, 116, 110)
    label(black, 'Greußenheim', 37, 105, 47)
    label(black, text, 87, 108, 48)
  })
  tile('schedule', () => {
    rect('#9ca3a5')
    rect(white, 4, 3, 112, 114)
    rect('#184b5d', 7, 7, 106, 12)
    label(white, 'Fahrplan', 14, 90, 10)
    // Rows of print with no fabricated departure times.
    for (let line = 0; line < 16; line++) {
      if (line % 4 === 0) rect('#acd0c5', 9, 24 + 5.5 * line, 102, 4)
      for (let j = 0; j < 8; j++)
        if ((line * 11 + j) % 7) rect('#576167', 10 + j * 13, 25 + 5.5 * line, 9, 1.7)
    }
  })
  tile('collection', () => {
    rect('#554939')
    rect('#e6dfc7', 3, 3, 114, 114)
    label('#383631', 'Leerung', 24, 97, 23)
    for (let i = 0; i < 5; i++) {
      rect('#767065', 10, 47 + 13*i, 49, 5)
      rect('#767065', 72, 47 + 13*i, 35, 5)
    }
  })
  // Brushed timber for the slats, with a thin worn edge on the sun side.
  for (let n = 0; n < 3; n++) tile('oak' + n, () => {
    rect('#dfddd8')
    for (let i = 0; i < 168; i++) {
      const row = (i * 13 + n * 37) % 120, offset = 23 * Math.sin(i * 19)
      ctx.beginPath()
      ctx.moveTo(-2, row + offset)
      ctx.quadraticCurveTo(55, row + offset + Math.sin(i) * 8, 122, row + offset * 1.12)
      ctx.strokeStyle = i % 2 ? '#f5f0d260' : '#69514045'
      ctx.stroke()
    }
    rect('#fffde5', 0, 0, 120, 4)
    rect('#887463', 0, 116, 120, 4)
  })
  slot = 0
  for (const [, , , name] of names) tile(name, () => {
    rect('#173d6d')
    // Draw the border in separate strokes so it stays even on the long plate.
    for (const y of [6, 110]) rect(white, 1, y, 118, 4)
    for (const x of [1, 118]) rect(white, x, 6, 0.9, 108)
    label(white, name, 64, 108, 82)
  }, true)
  const map = new THREE.CanvasTexture(page)
  map.colorSpace = THREE.SRGBColorSpace
  map.anisotropy = 4
  return { map, tiles }
}

export function streetFurniture({ field }: World, terrain: ReturnType<typeof terrainMesh>): THREE.Mesh {
  const { map, tiles } = signSheet()
  const positions: number[] = [], colors: number[] = [], uv: number[] = []
  const zinc = 0x929896, edge = 0x5c6363, iron = 0x374443
  const shade = new THREE.Color()
  const ground = (x: number, z: number) => meshHeight(terrain, field, x, z)
  // Local right, up and forward axes. Local +Z points towards the reader.
  let x = 0, z = 0, y = 0, s = 0, c = 1
  function site(east: number, south: number, bearing: number) {
    x = east
    z = south
    y = ground(x, z)
    s = Math.sin(THREE.MathUtils.degToRad(bearing))
    c = -Math.cos(THREE.MathUtils.degToRad(bearing))
  }
  function face(color: number, points: Point[], key?: string, coords?: Pair[]) {
    const tile = key ? tiles.get(key) : undefined
    shade.set(color)
    for (let i = 1; i < points.length - 1; i++) {
      for (const j of [0, i, i + 1]) {
        const [u, h, v] = points[j]
        positions.push(x + u * c + v * s, y + h, z + v * c - u * s)
        colors.push(shade.r, shade.g, shade.b)
        if (tile && coords) uv.push(tile[0] + tile[2] * coords[j][0], tile[1] + tile[3] * coords[j][1])
        else uv.push(0.93, 0.61) // blank part of the sheet
      }
    }
  }
  function join(a: Point[], b: Point[], color: number) {
    for (let j = 0; j < a.length; j++) {
      const k = (j + 1) % a.length
      face(color, [a[j], a[k], b[k], b[j]])
    }
  }
  function box(color: number, u: number, h: number, v: number, w: number, height: number, d: number, grain?: string) {
    const layer = (b: number): Point[] => [
      [u - w / 2, h - height / 2, b], [u + w / 2, h - height / 2, b],
      [u + w / 2, h + height / 2, b], [u - w / 2, h + height / 2, b]
    ]
    const a = layer(v - d / 2), b = layer(v + d / 2)
    join(a, b, color)
    face(color, b, grain, rectangle)
    face(color, a.reverse(), grain, rectangle)
  }
  function tube(color: number, bottom: number, top: number, r: number, r2 = r, n = 6, cap = false) {
    const ring = (radius: number, h: number): Point[] => Array.from({ length: n }, (_, j) => {
      const t = 2 * Math.PI * j / n
      return [radius * Math.sin(t), h, radius * Math.cos(t)]
    })
    const upper = ring(r2, top)
    join(ring(r, bottom), upper, color)
    if (cap) face(color, upper)
  }
  function pole(top: number) {
    tube(zinc, 0.2, top - 0.024, 0.035, 0.035, 5)
    tube(iron, top - 0.024, top, 0.035, 0.031, 5, true)
    tube(edge, -0.25, 0.17, 0.089, 0.069, 5)
    tube(0x747d7c, 0.17, 0.2, 0.069, 0.035, 5)
  }
  const rectangle: Pair[] = [[0, 0], [1, 0], [1, 1], [0, 1]]
  const triangle: Pair[] = [[0.49, 0.02], [0.51, 0.02], [0.995, 0.985], [0.99, 1], [0.01, 1], [0.005, 0.985]]
  const diamond: Pair[] = [[0.5, 0], [1, 0.5], [0.5, 1], [0, 0.5]]
  const circle: Pair[] = Array.from({ length: 20 }, (_, j) => {
    const t = Math.PI * j / 10
    return [0.5 + 0.5 * Math.cos(t), 0.5 + 0.5 * Math.sin(t)]
  })
  // Folded metal rim, painted front and zinc rear. If the opposite direction
  // carries a second sign, put both faces outside the post and reverse its UVs.
  function sign(key: string, h: number, w: number, height: number, shape = rectangle, reverse?: string) {
    const layer = (offset: number): Point[] => shape.map(([a, b]) => [(a - 0.5) * w, (b - 0.5) * height + h, offset])
    const a = layer(reverse ? -0.055 : 0.034), b = layer(0.055)
    join(a, b, edge)
    face(0xffffff, b, key, shape)
    if (reverse) {
      face(0xffffff, a.reverse(), reverse, shape.map(([u, v]): Pair => [1 - u, v]).reverse())
      // Socket under the double-sided casing, including the stop roundel.
      const base = h - height / 2
      tube(edge, base - 0.044, base + 0.012, 0.035, 0.052, 5)
      return
    }
    // Turn the rim inward over a recessed galvanized sheet. Match the return
    // to the outline so it stays inside the yield and priority sign corners.
    const inset = shape.map(([u, v]): Point => [(u - 0.5) * (w - 0.032), h + (v - 0.5) * (height - 0.032), 0.04])
    join(inset, a, 0xbfc4c1)
    face(0x909795, inset.reverse())
    for (const side of [-1, 1]) {
      const rail = h + height * 0.18 * side
      // Shallow cross rail and a strap around the back of the post.
      box(0xb4bab7, 0, rail, 0.025, w * (shape === triangle ? 0.26 : 0.48), 0.038, 0.034)
      tube(edge, rail - 0.014, rail + 0.014, 0.042)
    }
  }

  // OSM traffic_sign nodes on road centrelines. Respect signed way direction,
  // offset to the verge and nudge along the way to clear walls and junctions.
  site(339.73, 181.38, 298) // 6173232405
  pole(2.79)
  sign('60', 2.58, 0.64, 0.64, circle)
  site(331.65, 167.77, 118) // 6173232408
  pole(2.66)
  sign('village', 2.29, 1.32, 0.88)
  site(-236.15, 65.45, 84) // 12752475376
  pole(3.13)
  sign('priority', 2.91, 0.84, 0.84, diamond)
  sign('parking', 2.12, 0.61, 0.61, circle)
  for (const [a, b, angle] of [[-184.73, 56.15, 359], [-237.38, 72.37, 324]]) { // 12752475382, 13140115149
    site(a, b, angle)
    pole(2.82)
    sign('yield', 2.58, 0.91, 0.79, triangle)
  }
  site(-219.7, 65.42, 75) // 13140115147
  pole(3.14)
  sign('30', 2.95, 0.63, 0.63, circle)
  sign('start', 2.23, 0.63, 0.63, circle)
  site(-247.9, 71.93, 86) // 13140115151
  pole(2.78)
  sign('zone', 2.53, 0.68, 0.78, rectangle, 'end')
  for (const [a, b, bearing, name] of names) {
    site(a, b, bearing)
    pole(2.42)
    sign(name, 2.37, 0.41 + 0.044 * name.length, 0.21, rectangle, name)
  }

  // OSM platform points. H roundels face along the street, with the low
  // timetable facing people on the pavement. Bin, shelter and bench follow tags.
  for (const [a, b, bearing, front, name, bin] of [
    [38.29, 51.16, 265, 355, 'Birkenfelder Str.', true], // 435525862
    [14.74, 44.81, 66, 156, 'Birkenfelder Str.', true], // 435525864
    [-25.4, -112.89, 75, 165, 'Dorfplatz', false], // 8816995175
    [-35.99, -98.9, 357, 87, 'Dorfplatz', false] // 8816995176
  ] as const) {
    site(a, b, bearing)
    pole(3.21)
    sign('stop', 3.01, 0.57, 0.57, circle, 'stop')
    sign(name, 2.53, 0.82, 0.31, rectangle, name)
    site(a, b, front)
    sign('schedule', 1.53, 0.39, 0.51)
    if (bin) {
      // Pole-mounted litter basket, dark opening and rolled lip.
      const ring = (h: number, r: number): Point[] => Array.from({ length: 10 }, (_, j) =>
        [r * Math.sin(j * Math.PI / 5), h, 0.236 + r * Math.cos(j * Math.PI / 5)])
      const foot = ring(0.39, 0.165), lip = ring(0.86, 0.19), rim = ring(0.9, 0.198)
      const cap = ring(1.02, 0.198), top = ring(1.074, 0.154)
      join(foot, lip, iron)
      join(lip, rim, 0x5d7065)
      join(rim, cap, 0x121a18)
      join(cap, top, 0x47564f)
      face(iron, top)
      face(edge, foot.reverse())
      box(edge, 0, 0.69, 0.028, 0.15, 0.18, 0.12)
    }
  }

  // Kerbside post box at OSM 437478198, without an operator logo.
  site(12.75, 45.1, 156)
  box(zinc, 0, 0.42, 0, 0.22, 1.39, 0.19)
  box(0xe4a80e, 0, 1.22, 0, 0.62, 0.68, 0.38)
  box(0xfac739, 0, 1.56, 0, 0.65, 0.09, 0.415)
  box(0x31271a, 0, 1.4, 0.192, 0.46, 0.064, 0.02)
  box(0xf3b91c, 0, 1.45, 0.217, 0.49, 0.044, 0.073)
  box(0xecdcb6, 0, 1.16, 0.195, 0.24, 0.21, 0.015)
  face(0xffffff, rectangle.map(([u, v]) => [-0.12 + u * 0.24, 1.055 + v * 0.21, 0.205]), 'collection', rectangle)
  box(0xe4a80e, 0, 0.91, 0.18, 0.59, 0.046, 0.055)
  box(0x756953, 0.243, 1.1, 0.19, 0.039, 0.062, 0.023)

  // Local estimates of timber finishes. On sloping ground carry each bench
  // support and the shelter footings below the visible surface.
  function bench(sheltered = false) {
    const v = sheltered ? -0.17 : 0
    // Seat rails carry all four boards and meet the uprights at the rear.
    for (const u of [-0.71, 0.71]) {
      // A level seat on unequal legs. Measure each plinth independently.
      let base = 0
      if (!sheltered) {
        base = ground(x + u * c, z - u * s) - y + 0.096
        box(0x8c867c, u, base - 0.26, 0, 0.23, 0.52, 0.47)
      }
      box(0x293535, u, base + 0.013, v, 0.15, 0.03, 0.36)
      box(iron, u, (base + 0.4) / 2, v, 0.085, 0.4 - base, 0.11)
      box(iron, u, 0.415, v, 0.074, 0.046, 0.414)
      box(iron, u, 0.66, v - 0.214, 0.065, 0.57, 0.064)
    }
    const timber = [0x996748, 0x895737, 0x94613e, 0xa37250]
    for (let i = 0; i < timber.length; i++)
      box(timber[i], 0, 0.46, v + 0.12 * i - 0.18, 1.87, 0.045, 0.105, 'oak' + (i % 3))
    box(timber[1], 0, 0.68, v - 0.163, 1.87, 0.14, 0.04, 'oak1')
    box(timber[3], 0, 0.85, v - 0.163, 1.87, 0.14, 0.04, 'oak2')
  }
  for (const [a, b, h] of benches) { // 461961737 and 441309576
    site(a, b, h)
    bench()
  }
  // The mapped platforms have shelter=yes. Keep the rear slats and overhang
  // on the setback side of each stop, clear of the actual through lane.
  for (const [a, b, h] of shelters) {
    site(a, b, h)
    y += 0.175
    box(0x968b7e, 0, -0.23, 0, 3.18, 0.46, 1.54)
    for (const u of [-1.4, 1.4]) {
      for (const v of [-0.59, 0.59]) {
        box(iron, u, 1.11, v, 0.085, 2.26, 0.085)
        box(edge, u, 0.093, v, 0.126, 0.19, 0.126)
      }
      box(iron, u, 0.74, 0, 0.064, 0.057, 1.18)
    }
    for (let i = 0; i < 10; i++) box(i % 2 ? 0x815742 : 0x8e6245, 0, 0.27 + i * 0.183, -0.59, 2.8, 0.169, 0.05, 'oak' + (i % 3))
    box(iron, 0, 2.12, -0.59, 2.8, 0.13, 0.078)
    box(iron, 0, 1.01, -0.644, 0.072, 2.08, 0.076)
    box(0x343936, 0, 2.27, 0, 3.3, 0.135, 1.81)
    box(0x6d7575, 0, 2.35, 0, 3.36, 0.048, 1.84)
    box(0x9d926e, 0, 2.22, 0, 3.32, 0.027, 1.82)
    // A timetable in a narrow metal case attached to the rear boards.
    box(edge, -0.92, 1.43, -0.54, 0.51, 0.66, 0.074)
    face(0xffffff, rectangle.map(([u, v]) => [-1.16 + 0.48 * u, 1.11 + 0.64 * v, -0.499]), 'schedule', rectangle)
    bench(true)
  }

  // Estimated continuation of the bent-neck Hauptstraße lights. Pitches are
  // roughly 40–50 m, moved away from narrow verges, corners and driveways.
  for (const [a, b, bearing] of [
    [-188.93, 70.56, 358],
    [-154.79, 71.13, 2],
    [-112.38, 61.39, 183],
    [55.6, 57.11, 257],
    [62.27, 85.34, 257],
    [94.43, 100.33, 345],
    [149.28, 87.87, 349],
    [187.03, 85.85, 210],
    [250.04, 122.12, 210],
    [10.28, -56.84, 72],
    [-0.02, -188.36, 274],
    [0.26, -146.21, 267],
    [-227.07, -106.19, 347],
    [-181.19, -117.09, 346],
    [-135.97, -128.58, 345],
    [-89.85, -136.9, 359],
    [-42.88, -132.81, 6],
    [-38.31, -79.73, 345],
    [68.7, -72.81, 11],
    [-129.36, -64.84, 165],
  ]) {
    site(a, b, bearing)
    // Dark ground sleeve, bevel and cast socket inside the original footprint.
    tube(0x262e30, -0.22, 0.175, 0.123, 0.123, 5)
    tube(edge, 0.175, 0.202, 0.123, 0.1, 5)
    tube(iron, 0.202, 0.63, 0.1, 0.085, 5)
    tube(zinc, 0.63, 6.18, 0.085, 0.045, 5)
    const bend = (t: number): Point[] => Array.from({ length: 5 }, (_, i) => {
      const angle = 2 * Math.PI * i / 5, r = 0.045 * Math.cos(angle)
      return [0.045 * Math.sin(angle), 6.18 + (0.44 - r) * Math.sin(t), 0.44 - (0.44 - r) * Math.cos(t)]
    })
    for (let j = 0; j < 3; j++) join(bend(j * Math.PI / 6), bend((j + 1) * Math.PI / 6), zinc)
    const hood = (h: number, radius: number): Point[] => Array.from({ length: 8 }, (_, j) => {
      const t = 2 * Math.PI * j / 8
      return [radius * Math.sin(t), h, 0.68 + 1.8 * radius * Math.cos(t)]
    })
    const diffuser = hood(6.48, 0.077), rim = hood(6.56, 0.168), lid = hood(6.61, 0.187), cap = hood(6.7, 0.122)
    join(diffuser, rim, 0xeee9d9)
    join(rim, lid, 0x2d3031)
    join(lid, cap, edge)
    face(edge, cap)
    face(0xeee9d9, diffuser.reverse())
  }

  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  geo.computeVertexNormals()
  const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, map, roughness: 0.7 }))
  mesh.castShadow = true
  mesh.receiveShadow = true
  mesh.name = 'street furniture'
  return mesh
}
