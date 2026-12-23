import * as THREE from 'three'
import type { Car } from './sim/car.ts'
import type { Obstacles } from './sim/obstacles.ts'
import type { RoadSurface } from './sim/roadSurface.ts'

const { smoothstep, lerp } = THREE.MathUtils
const maxDust = 48, maxMarks = 80
type Puff = {
  x: number, y: number, z: number, vx: number, vy: number, vz: number,
  age: number, life: number, opacity: number, seed: number
}
type Patch = { x: number, z: number, c: number, s: number, strength: number }
type Trace = { start: Patch, end: Patch, born: number }

// One bounded preview batch. A nonzero size turns a quad into a camera-facing
// dust puff. Tyre marks stay on the actual mesh and share the same blend pass.
function effectsBatch(scene: THREE.Scene) {
  const count = maxDust + maxMarks
  const mesh = new THREE.BufferGeometry()
  const dynamic = () => new THREE.BufferAttribute(new Float32Array(count * 12), 3).setUsage(THREE.DynamicDrawUsage)
  const position = dynamic(), style = dynamic()
  const indices: number[] = [], uv: number[] = []
  for (let i = 0; i < count * 4; i += 4) {
    indices.push(i, i + 1, i + 2, i + 1, i + 3, i + 2)
    uv.push(0, 0, 1, 0, 0, 1, 1, 1)
  }
  mesh.setAttribute('position', position)
  mesh.setAttribute('style', style)
  mesh.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  mesh.setIndex(indices)
  const light = { value: 1 }
  const material = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true,
    uniforms: { light },
    vertexShader: `
      attribute vec3 style;
      varying vec3 vStyle;
      varying vec2 q;
      void main() {
        vec4 eye = modelViewMatrix * vec4(position,1.);
        q = 2.*uv-1.;
        eye.xy += q*style.x;
        vStyle = style;
        vStyle.y *= smoothstep(.5,1.2,-eye.z);
        gl_Position = projectionMatrix*eye;
      }`,
    fragmentShader: `
      uniform float light;
      varying vec3 vStyle;
      varying vec2 q;
      float hash(vec2 p) {
        vec3 a = fract(p.xyx*vec3(.1031,.1030,.0973));
        a += dot(a,a.yzx+33.33);
        return fract((a.x+a.y)*a.z);
      }
      float noise(vec2 p) {
        vec2 i = floor(p), f = smoothstep(0.,1.,fract(p));
        return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),
                   mix(hash(i+vec2(0.,1.)),hash(i+1.),f.x),f.y);
      }
      void main() {
        if (vStyle.x > 0.) {
          vec2 p = q+vStyle.z;
          float cloud = .59*noise(p*2.)+.29*noise(p*5.)+.12*noise(p*11.);
          float edge = 1.-smoothstep(.0,.92,length(q)+.37*(.5-cloud));
          gl_FragColor = vec4(vec3(.44,.365,.276)*light,edge*cloud*vStyle.y);
        } else {
          float across = abs(q.x);
          float rubber = (1.-smoothstep(.61,1.,across))*(.67+.33*smoothstep(.04,.12,abs(across-.36)));
          gl_FragColor = vec4(vec3(.009,.009,.010)*light,rubber*vStyle.y);
        }
      }`
  })
  const batch = new THREE.Mesh(mesh, material)
  batch.name = 'dust and tyre marks'
  batch.frustumCulled = batch.visible = false
  scene.add(batch)
  return {
    position, style, finish(vertices: number, elevation: number) {
      batch.visible = vertices > 0
      mesh.setDrawRange(0, vertices / 4 * 6)
      if (!vertices) return
      light.value = .09 + .91 * smoothstep(elevation, -.105, .18)
      position.needsUpdate = style.needsUpdate = true
    }
  }
}

export function createRoadEffects(scene: THREE.Scene, ground: (x: number, z: number) => number, grip: RoadSurface, solids: Obstacles) {
  const batch = effectsBatch(scene)
  const dust: Puff[] = [], marks: Trace[] = []
  const contacts: (Patch | null)[] = [null, null]
  let previousTick = -1, previousX = 0, previousZ = 0, lastImpact: Car['impact'] = null
  let distance = 0, spacing = 0, lastAxle = 0, serial = 0
  // Local repeatable sequence. An R reset or map jump restarts it too.
  function random() {
    serial = (Math.imul(serial, 1664525) + 1013904223) >>> 0
    return serial / 4294967296
  }
  function puff(x: number, z: number, vx: number, vz: number, opacity: number, wall: boolean) {
    if (dust.length >= maxDust) dust.shift()
    dust.push({
      x, z, vx, vz, y: ground(x, z) + (wall ? .46 : .09), age: .02, seed: random() * 17,
      life: (wall ? .59 : .38) + .13 * random(), vy: (wall ? 1.13 : .46) * (.65 + .7 * random()), opacity
    })
  }
  function draw(dt: number, elevation: number) {
    let count = 0
    for (const mark of marks) {
      const alpha = .31 * (1 - smoothstep(distance - mark.born, 5, 10))
      for (const p of [mark.start, mark.end]) for (const side of [-.101, .101]) {
        const x = p.x + p.c * side, z = p.z + p.s * side
        batch.position.setXYZ(count, x, ground(x, z) + .008, z)
        batch.style.setXYZ(count++, 0, alpha * p.strength, 0)
      }
    }
    for (let i = dust.length - 1; i >= 0; i--) {
      const p = dust[i]
      const f = p.age / p.life
      if (f >= 1) { dust.splice(i, 1); continue }
      const elapsed = .29 * (1 - Math.exp(-p.age / .29))
      const opacity = p.opacity * smoothstep(f, 0, .13) * (1 - smoothstep(f, .17, 1))
      for (let j = 0; j < 4; j++) {
        batch.position.setXYZ(count, p.x + p.vx * elapsed, p.y + p.vy * p.age, p.z + p.vz * elapsed)
        batch.style.setXYZ(count++, .17 + .72 * f, opacity, p.seed + .11 * f)
      }
      p.age += dt
    }
    batch.finish(count, elevation)
  }

  return (car: Car, dt: number, braking: boolean, elevation: number) => {
    const travel = Math.hypot(car.x - previousX, car.z - previousZ)
    previousX = car.x
    previousZ = car.z
    if (previousTick < 0 || !car.ticks || car.ticks < previousTick || travel > 5) {
      dust.length = marks.length = 0
      contacts.fill(null)
      lastImpact = car.impact
      previousTick = car.ticks
      distance = spacing = serial = lastAxle = 0
      batch.finish(0, elevation)
      return
    }
    previousTick = car.ticks
    distance += travel
    while (marks.length && distance - marks[0].born > 10) marks.shift()
    const c = Math.cos(car.heading), s = Math.sin(car.heading)
    const impact = car.impact
    // Contact normal points away from the obstacle. Bias the emission
    // across the struck edge, then let the cloud disperse away from it.
    if (impact && impact !== lastImpact && impact.speed > 3.2) {
      const amount = smoothstep(impact.speed, 2.4, 11)
      const nx = impact.forward * s + impact.right * c, nz = impact.right * s - impact.forward * c
      const side = smoothstep(Math.abs(impact.right), .02, .16)
      const face = smoothstep(Math.abs(impact.forward), .08, .38)
      // A bumper may catch one corner. A negative margin shrinks the
      // collision box to nine narrow probes along the struck bumper.
      const struck: number[] = []
      if (Math.abs(impact.forward) > .975) {
        const d = Math.sign(impact.forward)
        for (let k = -4; k <= 4; k++) {
          const u = k * .23
          if (solids.blocked(car.x + c * u - s * d, car.z + s * u + c * d, car.heading, -.91)) struck.push(u)
        }
      }
      for (let i = 0; i < 8 + 6 * amount; i++) {
        const spread = random() * 2 - 1
        const u = struck.length ? struck[i % struck.length] + .12 * spread : -Math.sign(impact.right) * .96 * side + spread * (1 - .82 * side)
        const v = Math.sign(impact.forward) * 1.98 * face + 1.88 * spread * (1 - .94 * face)
        puff(car.x + c * u - s * v, car.z + s * u + c * v, nx + 3.4 * spread * nz, nz - 3.4 * spread * nx, .32 + .33 * amount, true)
      }
    }
    lastImpact = impact

    // Space puffs along the trailing axle by distance travelled. Test
    // each tyre separately when only one side is on the verge.
    const speed = Math.hypot(car.u, car.v)
    if (speed > 4 && travel > 0 && car.grip < .965) {
      spacing += travel
      while (spacing >= .47) {
        spacing -= .47
        const v = (car.u < 0 ? -1.2 : 1.4) + Math.sign(car.u) * spacing
        for (const side of [-1, 1]) {
          const x = car.x + .79 * side * c - v * s, z = car.z + .79 * side * s + v * c
          const loose = 1 - smoothstep(grip(x, z), .58, .81)
          if (loose > 0) {
            const spread = side * (.5 + random())
            puff(x, z, spread * c - .07 * car.u * s, spread * s + .07 * car.u * c,
              loose * .46 * smoothstep(speed, 4, 12), false)
          }
        }
      }
    } else spacing = 0

    // The model supplies force and axle slip, not wheel lock. Use faint
    // rubber marks only near hard braking or substantial lateral sliding.
    const front = Math.abs(car.v + 1.2 * car.r - car.u * Math.tan(car.delta))
    const rear = Math.abs(car.v - 1.4 * car.r)
    const brake = braking ? smoothstep(-car.ax, 6.8, 9.5) : 0
    const slide = smoothstep(Math.max(front, rear) / Math.max(speed, 1), .115, .28)
    const weight = Math.max(brake, slide) * smoothstep(speed, 6, 10)
    const axle = brake > slide || front > rear ? -1.2 : 1.4
    if (!weight || lastAxle !== axle) {
      // Fade the last shared sample to avoid a straight cut across the lane.
      for (const point of contacts) if (point) point.strength = 0
      contacts.fill(null)
    }
    lastAxle = axle
    if (weight) for (let i = 0; i < 2; i++) {
      const u = i ? .79 : -.79
      const x = car.x + u * c - axle * s, z = car.z + u * s + axle * c
      if (grip(x, z) < .82) { contacts[i] = null; continue }
      const start = contacts[i]
      const length = start ? Math.hypot(start.x - x, start.z - z) : 0
      if (start && length < .23) continue
      if (!start || length > 3.5) {
        contacts[i] = { x, z, c, s, strength: 0 }
        continue
      }
      // Subdivide long render steps so these strips still hug the mesh.
      const steps = Math.ceil(length / .39)
      let previous = start
      for (let j = 1; j <= steps; j++) {
        const f = j / steps
        const end = { x: lerp(start.x, x, f), z: lerp(start.z, z, f), c: lerp(start.c, c, f), s: lerp(start.s, s, f), strength: weight }
        if (marks.length >= maxMarks) marks.shift()
        marks.push({ start: previous, end, born: distance - length * (1 - f) })
        previous = end
      }
      contacts[i] = previous
    }
    draw(dt, elevation)
  }
}
