import * as THREE from 'three'

// A compact five-door hatch, 2.6 m wheelbase, with the origin on the road and nose at -Z.
// Bake the finishes and parts into one indexed mesh so the small details cost no extra draws.
export function parkedCar(clouds: THREE.Texture, paint: number): THREE.Mesh {
  const pos: number[] = [], rgb: number[] = [], gloss: number[] = [], indices: number[] = []
  const glass = 0x182634, trim = 0x16191e, alloy = 0xafb6bd, tyre = 0x202126
  const color = new THREE.Color()
  function vertex(x: number, y: number, z: number, tint: number) {
    pos.push(x, y, z)
    color.setHex(tint)
    rgb.push(color.r, color.g, color.b)
    gloss.push(tint === glass ? 1 : tint === paint ? 0.6 : tint === alloy ? 0.45 : 0)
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

  // Horizontal sections [height, half width, nose, tail]. Duplicate the belt line
  // between materials so normals can break cleanly at the window seals.
  type Section = [number, number, number, number]
  function shell(tint: number, sections: Section[], wheelWells = false) {
    let last: number[] = []
    for (const [y, w, front, rear] of sections) {
      const row: number[] = []
      for (const side of [1, -1]) {
        const points = [[0, rear], [.60, rear - .018], [.84, rear - .066], [.95, rear - .14], [1, rear - .27]]
        const flank = wheelWells
          ? [1.68, 1.60, 1.48, 1.3, 1.12, 1, .9, 0, -.9, -1, -1.12, -1.3, -1.48, -1.60, -1.68]
          : [(front + rear) / 2]
        for (const station of flank) {
          // Compress the upper front stations as the bonnet meets the windscreen.
          const z = station < 0 && wheelWells ? station * Math.min(1, (-front - .31) / 1.68) : Math.min(station, rear - .28)
          const r = Math.hypot(Math.abs(z) - 1.3, Math.max(0, y - .33))
          const inset = wheelWells ? .25 * THREE.MathUtils.smoothstep(.4 - r, 0, .07) : 0
          points.push([1 - inset / w, z])
        }
        points.push([1, front + .28], [.95, front + .14], [.83, front + .07], [.58, front + .025], [0, front])
        if (side < 0) points.reverse()
        points.pop()
        for (const [u, z] of points) row.push(vertex(side * u * w, y, z, tint))
      }
      if (last.length) {
        for (let i = 0; i < row.length; i++) {
          const j = (i + 1) % row.length
          indices.push(last[i], last[j], row[i], row[i], last[j], row[j])
        }
      }
      last = row
    }
    const [y, , front, rear] = sections.at(-1)!
    const centre = vertex(0, y + .014, (front + rear) / 2, tint)
    for (let i = 0; i < last.length; i++) indices.push(last[i], last[(i + 1) % last.length], centre)
  }
  const sill: Section = [.29, .88, -2.075, 2.06], belt: Section = [.975, .826, -1.13, 1.945]
  shell(trim, [[.155, .805, -2, 1.99], sill], true)
  shell(paint, [
    sill, [.34, .89, -2.09, 2.095], [.49, .885, -2.1, 2.08], [.58, .889, -2.085, 2.04],
    [.69, .902, -2.038, 2.023],
    [.8, .89, -1.87, 2.01], [.93, .895, -1.32, 1.99], belt
  ], true)
  const roof: Section = [1.425, .682, -.375, 1.53]
  shell(glass, [belt, [1.03, .812, -1.05, 1.912], [1.33, .725, -.57, 1.644], roof])
  shell(paint, [roof, [1.467, .644, -.27, 1.49], [1.49, .54, -.11, 1.32]])

  // Rear fascia and spoiler. The slim light bars wrap around the curved hatch.
  box(trim, 0, 1.415, 1.57, 1.28, .035, .18)
  box(paint, 0, 1.444, 1.56, 1.31, .035, .20)
  box(0xe92524, 0, 1.423, 1.666, .42, .022, .012)
  box(trim, 0, 1.033, 1.931, .52, .018, .035, -.035)
  box(trim, 0, .817, 2.008, 1.14, .086, .024)
  box(alloy, 0, .817, 2.03, .081, .081, .018, Math.PI / 4)
  box(trim, 0, .817, 2.042, .047, .047, .012, Math.PI / 4)
  box(trim, 0, .607, 2.044, .565, .149, .045)
  box(0xf1f0e2, 0, .607, 2.07, .52, .11, .012)
  box(0x144493, -.241, .607, 2.078, .038, .11, .006)
  // Flat ink on the plate only needs a pair of triangles per stroke.
  const glyphs = ['101101101111101', '101101101101111', '111100010001111', '110101101101110', '010110010010111', '111001111100111']
  glyphs.forEach((bits, i) => {
    for (let j = 0; j < bits.length; j++) if (bits[j] === '1')
      part(new THREE.PlaneGeometry(.015, .016), trim, -.193 + i * .067 + (i >= 2 ? .047 : 0) + j % 3 * .015, .639 - Math.floor(j / 3) * .016, 2.079)
  })
  for (const s of [-1, 1]) {
    function strip(tint: number, x: number, y: number, z: number, w: number, h: number, angle: number) {
      part(new THREE.BoxGeometry(w, h, .028).rotateY(s * angle), tint, s * x, y, z)
    }
    strip(0x540916, .55, .818, 1.995, .401, .133, .18)
    strip(0xff303a, .55, .854, 2.012, .384, .031, .18)
    strip(0xcd1724, .61, .789, 2.013, .255, .026, .18)
    strip(0xff303a, .726, .821, 1.984, .028, .084, .18)
    strip(0xe3c7ac, .422, .793, 2.04, .096, .022, .18)
    strip(0xa30c19, .613, .365, 2.05, .193, .032, .23)
    strip(trim, .61, .678, -2.009, .39, .112, -.255)
    strip(0xc8d7e5, .61, .684, -2.028, .365, .075, -.255)
    for (const [radius, tint, z] of [[.055, alloy, 2.01], [.041, trim, 2.018]])
      part(new THREE.CylinderGeometry(radius, radius, .15, 8).rotateX(Math.PI / 2), tint, s * .583, .215, z)

    // Windscreen frame, rear quarter pillars, door posts and mirrors.
    part(new THREE.BoxGeometry(.067, .877, .06).rotateX(1.02).rotateZ(s * .30), paint, s * .74, 1.2, -.56)
    part(new THREE.BoxGeometry(.105, .59, .156).rotateX(-.76).rotateZ(s * .30), paint, s * .697, 1.2, 1.59)
    part(new THREE.BoxGeometry(.034, .47, .083).rotateZ(s * .303), trim, s * .768, 1.2, .28)
    box(trim, s * .883, 1.033, -.722, .192, .032, .063)
    part(new THREE.SphereGeometry(1, 8, 4).scale(.126, .065, .088), paint, s * .973, 1.066, -.723)
    box(glass, s * .975, 1.066, -.662, .166, .068, .02)
    for (const z of [.11, 1.065]) box(alloy, s * .893, .868, z, .045, .032, .155)

    for (const z of [-1.3, 1.3]) {
      // Only the tyre has appreciable depth. Layer the visible rim, brakes
      // and hub on the outside face, with normals facing out on each side.
      part(new THREE.CylinderGeometry(.33, .33, .225, 16).rotateZ(Math.PI / 2), tyre, s * .778, .33, z)
      for (const [radius, x, tint] of [[.246, .893, alloy], [.22, .895, trim], [.069, .91, alloy]])
        part(new THREE.CircleGeometry(radius, 16).rotateY(s * Math.PI / 2), tint, s * x, .33, z)
      for (let k = 0; k < 5; k++) {
        const a = k * 2 * Math.PI / 5
        part(new THREE.PlaneGeometry(.042, .192).rotateY(s * Math.PI / 2).rotateX(a), alloy, s * .899, .33 + .135 * Math.cos(a), z + .135 * Math.sin(a))
      }
    }
  }
  box(trim, 0, .397, -2.091, 1.06, .161, .035)
  box(trim, 0, .66, -2.051, .91, .095, .03)
  box(0xe4e1d8, 0, .414, -2.117, .52, .11, .01)
  box(0x144493, .241, .414, -2.125, .038, .11, .006)
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(rgb, 3))
  geometry.setAttribute('gloss', new THREE.Float32BufferAttribute(gloss, 1))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  const finish = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .46 })
  finish.onBeforeCompile = shader => {
    shader.uniforms.skyPhoto = { value: clouds }
    shader.vertexShader = 'attribute float gloss; varying float vGloss;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>', '#include <begin_vertex>\n vGloss = gloss;')
    shader.fragmentShader = 'uniform sampler2D skyPhoto; varying float vGloss;\n' + shader.fragmentShader.replace(
      '#include <opaque_fragment>', `
        vec3 eye = normalize(vViewPosition);
        vec3 ray = transformDirectionByInverseViewMatrix(reflect(-eye, normal), viewMatrix);
        vec2 st = vec2(atan(ray.z, ray.x) / 6.283185 + .5, max(0., asin(clamp(ray.y, -1., 1.)) - .049) / 1.522);
        vec3 sky = texture2D(skyPhoto, st).rgb;
        float grazing = pow(1. - clamp(dot(eye, normal), 0., 1.), 4.);
        outgoingLight += vGloss * (.16 + .58 * grazing) * mix(vec3(.055), sky, smoothstep(.02, .38, ray.y));
        #include <opaque_fragment>`)
  }
  const model = new THREE.Mesh(geometry, finish)
  model.castShadow = model.receiveShadow = true
  model.name = 'parked hatchback'
  return model
}
