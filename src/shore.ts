import * as THREE from 'three'
import type { Heightfield } from './world/heightfield.ts'
import { terrainStride as step } from './world/terrainMesh.ts'

// Local dressing only. The DGM and physics retain their measured heights.
export function shoreline(field: Heightfield) {
  const pos: number[] = [],
    rgb: number[] = [],
    segments: THREE.Vector4[] = []
  const { x0, z0 } = field.info
  const hash = (k: number) => THREE.MathUtils.euclideanModulo(Math.sin(k * 237.8 + 1.93) * 14251.018, 1)
  function ground(x: number, z: number) {
    const c = Math.floor((x - x0) / step) * step,
      r = Math.floor((z - z0) / step) * step
    const u = (x - x0 - c) / step,
      v = (z - z0 - r) / step
    return (
      (1 - Math.max(u, v)) * field.at(c, r) +
      Math.min(u, v) * field.at(c + step, r + step) +
      (v > u ? (v - u) * field.at(c, r + step) : (u - v) * field.at(c + step, r))
    )
  }
  function tuft(x: number, y: number, z: number, height: number, seed: number, stream = false) {
    const hue = new THREE.Color().lerpColors(
      new THREE.Color(stream ? 0x78843d : 0x6a7536),
      new THREE.Color(stream ? 0xb4b363 : 0xb7a756),
      hash(seed) * 0.82
    )
    for (let i = 0; i < (stream ? 5 : 13); i++) {
      const n = seed * 19.78 + i + 0.17
      const angle = hash(n) * 6.283,
        t = hash(n + 0.2)
      const dx = Math.cos(angle),
        dz = Math.sin(angle)
      const bx = x + 0.17 * t * dx,
        bz = z + 0.17 * t * dz
      const h = height * (0.45 + 0.76 * hash(n + 0.4)),
        lean = h * ((stream ? 0.24 : 0.12) + 0.6 * t * t),
        w = (stream ? 0.031 : 0.015) + 0.027 * hash(n + 0.6)
      const base = Math.min(y, ground(bx, bz) + 0.12) - 0.065
      pos.push(bx + dz * w, base, bz - dx * w, bx - dz * w, base, bz + dx * w, bx + dx * lean, base + h, bz + dz * lean)
      for (const shade of [0.22, 0.22, 0.85 + hash(n + 0.7)]) rgb.push(hue.r * shade, hue.g * shade, hue.b * shade)
    }
  }

  function pond(ring: number[][], level: number) {
    // Outward offset along each corner bisector keeps the bank continuous.
    const corners = ring.map(([x, z], i) => {
      const [px, pz] = ring[(i + ring.length - 1) % ring.length],
        [nx, nz] = ring[(i + 1) % ring.length]
      segments.push(new THREE.Vector4(x, z, nx - x, nz - z))
      const a = new THREE.Vector2(z - pz, px - x).normalize()
      const b = new THREE.Vector2(nz - z, x - nx).normalize()
      return a
        .clone()
        .add(b)
        .multiplyScalar(1 / Math.max(0.7, 1 + a.dot(b)))
    })
    const profiles: number[][][] = []
    for (let i = 0; i < ring.length; i++) {
      const [x, z] = ring[i],
        j = (i + 1) % ring.length,
        [ex, ez] = ring[j]
      const n = Math.ceil(Math.hypot(ex - x, ez - z) / 0.51)
      for (let k = 0; k < n; k++) {
        const s = k / n,
          cx = x + (ex - x) * s,
          cz = z + (ez - z) * s
        const norm = corners[i].clone().lerp(corners[j], s)
        const seed = cx * 2.7 + cz
        const wave = 0.25 * Math.sin(cx * 0.73 + cz * 0.44) + 0.12 * Math.cos(cx * 1.41 - cz * 0.92) + 0.14 * hash(seed)
        const points = [-0.94, -0.46, -0.08, 0.39, 1.31].map((distance, r) => {
          const px = cx + norm.x * (distance + wave * 0.8),
            pz = cz + norm.y * (distance + wave * 0.8)
          const base = ground(px, pz)
          const y = [
            level - 0.12,
            level + 0.022 + 0.025 * hash(seed),
            Math.max(Math.min(base + 0.035, level + 0.24), level + 0.09 + 0.12 * hash(seed + 0.6)),
            Math.max(Math.min(base + 0.05, level + 0.24), level + 0.055 + 0.1 * hash(seed + 0.33)),
            Math.min(base - 0.085, level + 0.12)
          ][r]
          const tone = new THREE.Color([0x362e21, 0x514839, 0x5d593e, 0x576537, 0x51673d][r]).multiplyScalar(
            0.62 + 0.7 * hash(seed + r)
          )
          if ((r === 2 || r === 3) && base < level + 0.2) {
            const patch = Math.sin(cx * 1.1 + cz * 0.39) + Math.cos(cz * 1.45 - cx * 0.58)
            if (hash(seed + r * 0.2) < 0.6 + 0.32 * patch)
              tuft(px, y, pz, 0.52 + 0.2 * patch + 0.32 * hash(seed), seed + r * 0.8)
          }
          return [px, y, pz, tone.r, tone.g, tone.b]
        })
        profiles.push(points)
      }
    }
    profiles.forEach((a, i) => {
      const b = profiles[(i + 1) % profiles.length]
      for (let j = 1; j < a.length; j++)
        for (const p of [a[j - 1], b[j - 1], b[j], b[j], a[j], a[j - 1]]) {
          pos.push(p[0], p[1], p[2])
          rgb.push(p[3], p[4], p[5])
        }
    })
  }
  function finish(mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>, clouds: THREE.Texture) {
    // A ribbon draped on a steep DGM cell otherwise reflects the light
    // discontinuously at the NW/SE split, even where water flows level.
    const normals = mesh.geometry.getAttribute('normal')
    for (let i = 0; i < normals.count; i++) normals.setXYZ(i, 0, 1, 0)
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(rgb, 3))
    geometry.computeVertexNormals()
    const bank = new THREE.Mesh(
      geometry,
      new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.95 })
    )
    bank.receiveShadow = true
    mesh.add(bank)
    const prepare = mesh.material.onBeforeCompile
    mesh.material.customProgramCacheKey = () => 'pond-shallows-' + segments.length
    mesh.material.onBeforeCompile = function (shader, renderer) {
      prepare.call(this, shader, renderer)
      shader.uniforms.pools = { value: segments }
      shader.uniforms.skySheet = { value: clouds }
      shader.fragmentShader =
        'uniform vec4 pools[' +
        segments.length +
        ']; uniform sampler2D skySheet;\n' +
        shader.fragmentShader.replace(
          '#include <lights_physical_fragment>',
          `
          if(course.z<0.){
            float d2=25.;
            for(int i=0;i<${segments.length};i++){
              vec2 v=waterXZ-pools[i].xy, e=pools[i].zw;
              vec2 across=v-e*clamp(dot(v,e)/dot(e,e),0.,1.);
              d2=min(dot(across,across),d2);
            }
            float dist=sqrt(d2)+.18*ripple;
            float deep=smoothstep(.35,2.9,dist);
            vec3 V=normalize(vViewPosition);
            vec3 reflected=inverseTransformDirection(reflect(-V,normal),viewMatrix);
            vec2 skyUv=vec2(.6+atan(reflected.z,reflected.x)/6.283185,clamp(.05+.72*reflected.y,.06,.82));
            vec3 sky=texture2D(skySheet,skyUv).rgb;
            float fresnel=pow(1.-clamp(dot(normal,V),0.,1.),3.);
            vec3 tint=mix(vec3(.091,.080,.045),vec3(.034,.074,.057),deep);
            diffuseColor.rgb=(tint+sky*(.055+.42*fresnel)*(.3+.7*deep))*(.45+.55*smoothstep(.3,1.45,dist));
          }
          #include <lights_physical_fragment>
        `
        )
    }
  }
  return { pond, finish, tuft, ground }
}
