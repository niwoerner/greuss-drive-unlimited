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
  }[]
) {
  const cuts = new Float32Array(32 * 4 * Math.max(1, walls.length))
  const p = geo.getAttribute('position'),
    normal = geo.getAttribute('normal'),
    face = geo.getAttribute('facade')
  const pos: number[] = [],
    colors: number[] = [],
    pane: number[] = [],
    indices: number[] = []
  const color = new THREE.Color()
  const roads = world.roads.flatMap((r) => r.points).filter(([x, , z]) => x * x + z * z < 95 * 95)
  for (const [index, { i, end, left, topLeft, topRight, base, peak, apex }] of walls.entries()) {
    const width = face.getX(i),
      height = face.getY(i),
      id = world.ids[i / 3]
    const x0 = p.getX(left),
      z0 = p.getZ(left),
      nx = normal.getX(i),
      nz = normal.getZ(i)
    const style = ((id + 1) * 0.618034) % 1
    const variant = Math.abs(Math.sin(x0 * 13 + z0 * 7))
    const stone = [0xc49b86, 0xd2b599, 0xe4d9c3, 0xb89380, 0xc7bba6][id % 5]
    const wood = [0x516a5e, 0x885f4c, 0x647675, 0x735849][id % 4]
    const sash = id % 6 === 0 ? 0x90664e : 0xded9cc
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
      pane.push(0, 0, glass, 1, 0, glass, 1, 1, glass, 0, 1, glass)
      indices.push(k, k + 1, k + 2, k, k + 2, k + 3)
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

    const gable = apex > 0.4 && width - apex > 0.4 && peak > Math.max(topLeft, topRight) + 0.35
    const edges = gable
      ? [
          [0, topLeft - base, apex, peak - base],
          [apex, peak - base, width, topRight - base]
        ]
      : [[0, topLeft - base, width, topRight - base]]
    for (const [start, low, finish, high] of edges) {
      const slope = (high - low) / (finish - start)
      const a = start === 0 ? -0.21 : start,
        b = finish === width ? width + 0.21 : finish
      const h = low + slope * (a - start),
        k = high + slope * (b - finish)
      const overhang = gable ? 0.23 : 0.37
      quad(0x674330, [a, h, 0], [b, k, 0], [b, k, overhang], [a, h, overhang])
      quad(0x51372c, [a, h - 0.115, overhang], [b, k - 0.115, overhang], [b, k, overhang], [a, h, overhang])
      quad(0x9b5035, [a, h, overhang], [b, k, overhang], [b, k + 0.05, overhang], [a, h + 0.05, overhang])
      quad(0x4b3629, [a, h - 0.115, 0], [b, k - 0.115, 0], [b, k - 0.115, overhang], [a, h - 0.115, overhang])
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

    const floors = THREE.MathUtils.clamp(Math.floor((height + 0.55) / 2.85), 1, 3)
    const storey = height / floors
    const bays = THREE.MathUtils.clamp(Math.round(width / (2.4 + style * 0.84)), 1, 10),
      bay = width / bays
    const offset = index * 128
    cuts.set([bay, storey, apex, gable ? peak - base - height : 0], offset)
    for (let j = i; j < end; j++) {
      face.setZ(j, style)
      face.setW(j, -2 - index)
    }
    if (width < 2.05 || height < 2.45) continue

    // Pick an entrance bay facing a nearby street, not one on every elevation.
    let door = -1,
      nearest = 14
    for (const [x, , z] of roads) {
      const u = nz * (x - x0) - nx * (z - z0),
        out = nx * (x - x0) + nz * (z - z0)
      if (out > 0 && out < nearest && u > 0 && u < width && bays > 1) {
        nearest = out
        door = Math.floor(u / bay)
      }
    }
    if (floors > 1 && id % 3 !== 0) {
      trim(stone, width / 2, storey - 0.07, width, 0.092, 0, 0.074)
      trim(0xdcc7a9, width / 2, storey, width, 0.049, 0, 0.11)
    }
    const attic = gable && peak - base - height > 2.25 && Math.min(apex, width - apex) > 1.6
    for (let cell = 0; cell < floors * bays + Number(attic); cell++) {
      const roof = cell === floors * bays,
        row = Math.floor(cell / bays),
        col = cell % bays
      const x = roof ? apex : (col + 0.5) * bay
      const grade = world.field.sample(x0 + nz * x, z0 - nx * x) - base
      const entrance = !roof && row === 0 && col === door && grade + 2.45 < storey
      const w = roof ? 0.72 : entrance ? 1.22 : Math.min(bay - 0.76, 1.02 + style * 0.29)
      const h = roof ? 0.91 : entrance ? 2.21 : Math.min(1.38 + variant * 0.29, storey - 1.02)
      const y = roof ? height + 1.02 : entrance ? grade + 0.12 + h / 2 : (row + 0.5) * storey
      const bottom = y - h / 2,
        top = y + h / 2
      if (!entrance && bottom < grade + 0.18) continue
      cuts.set([x, y, w / 2, h / 2], offset + 4 * (roof ? 31 : 1 + 10 * row + col))
      const depth = entrance ? -0.26 : -0.155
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
        trim(0x998775, x, grade + 0.01, w + 0.48, 0.15, -0.01, 0.42)
        continue
      }
      const seed = (((id + cell * 23 + index * 7) % 97) + 1) / 98
      quad(0xffffff, [x - w / 2, bottom, depth], [x + w / 2, bottom, depth], [x + w / 2, top, depth], [x - w / 2, top, depth], seed)
      for (const side of [-1, 1]) {
        trim(sash, x + side * (w / 2 - 0.04), y, 0.082, h, depth, depth + 0.052)
        trim(sash, x, y + side * (h / 2 - 0.04), w - 0.16, 0.082, depth, depth + 0.052)
      }
      trim(sash, x, y, 0.064, h - 0.16, depth, depth + 0.063)
      if (id % 4 !== 0 && !roof) trim(sash, x, y + h * 0.19, w - 0.16, 0.047, depth, depth + 0.056)
      if (seed > 0.76 && !roof) {
        const drop = (seed - 0.72) * h * 2.7
        trim(0xc4bbae, x, top - drop / 2, w, drop, depth + 0.07, depth + 0.085)
        for (let v = 0.044; v < drop; v += 0.052) {
          const z = depth + 0.09
          quad(0x8c847a, [x - w / 2, top - v, z], [x + w / 2, top - v, z], [x + w / 2, top - v + 0.009, z], [x - w / 2, top - v + 0.009, z])
        }
      }
      if (style < 0.47 && !roof && bay > w * 2 + 0.47) {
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
  const mesh = new THREE.BufferGeometry()
  mesh.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  mesh.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  mesh.setAttribute('pane', new THREE.Float32BufferAttribute(pane, 3))
  mesh.setIndex(indices)
  mesh.computeVertexNormals()
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.72 })
  material.onBeforeCompile = (shader) => {
    shader.uniforms.paneSky = { value: world.clouds }
    shader.vertexShader =
      'attribute vec3 pane; varying vec3 vPane;\n' + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvPane=pane;')
    shader.fragmentShader =
      'uniform sampler2D paneSky; varying vec3 vPane;\n' +
      shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        `
      if (vPane.z > 0.0) {
        // Use the scene's sky for reflections. Below the roofline we only
        // approximate the opposite street, not a second render of the village.
        vec3 eye = normalize(vViewPosition);
        vec3 ray = transformDirectionByInverseViewMatrix(reflect(-eye,normal), viewMatrix);
        vec3 sun = transformDirectionByInverseViewMatrix(directionalLights[0].direction, viewMatrix);
        float az = atan(ray.z,ray.x);
        float h = max(0.0,asin(ray.y)), sunH = max(.12,asin(sun.y));
        float sourceH = h < sunH ? h * .838 / sunH : .838 + (h - sunH) * .733 / (1.571 - sunH);
        vec2 skyUV = vec2(.60 + (az-atan(sun.z,sun.x))/6.283185,(sourceH-.0491)/1.5217);
        vec3 sky = textureLod(paneSky,skyUV,2.0).rgb * vec3(.92,1.06,1.24);
        float roofline = 0.13 + 0.18*abs(fract(az*12.0/6.283185)-0.5);
        vec3 street = mix(vec3(.06,.075,.082),vec3(.32,.29,.235),smoothstep(-.24,.12,ray.y));
        vec3 reflected = mix(street,sky+.08,smoothstep(roofline-.045,roofline+.045,ray.y));
        float seed = vPane.z;
        float x = vPane.x + .06*sin(az*2.0) + .035*sin(vPane.y*3.1+seed*6.0);
        float pleats = 1.0-smoothstep(.018,.06,fwidth(vPane.x));
        float fold = .72 + pleats*(.17*sin(x*(47.0+seed*26.0)) + .08*sin(x*117.0));
        float cloth = smoothstep(.22,.28,abs(x-.5)+.45*seed-.17);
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
  return { trim, openings }
}
