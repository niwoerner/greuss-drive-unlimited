// Benchmark renderer with an opt-in ?drive preview. Renders fixed viewpoints on request and exposes
// the dev API (window.greuss) used by tools/capture.ts.
// URL params: ?world=world (folder under public/), ?view=<viewpoint id> (shown on load), ?time=15:00
import * as THREE from 'three'
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js'
import viewpoints from '../evals/viewpoints.json'
import { terrainVisibility } from './visibility.ts'
import { followSun } from './shadowGrid.ts'
import { buildScene, loadWorld, sunDirection } from './scene.ts'
import { advance, createCar, step } from './sim/car.ts'
import { lonLatToUtm, utmToGame } from './world/coords.ts'
import { meshHeight } from './world/terrainMesh.ts'

const params = new URLSearchParams(location.search)
const deg = Math.PI / 180

const region = params.has('drive') ? await (await import('./regions.ts')).drivingRegion(params) : undefined
const requested = params.get('world') ?? 'world'
// Remote areas require their own starting coordinates. With a missing
// index, fall back to the original playable Kirchplatz map.
const folder = region?.id ?? (params.has('drive') && requested.startsWith('village-') ? 'world' : requested)
const world = await loadWorld(import.meta.env.BASE_URL + folder)
const { scene, roots, surface, sun, fill, backdrop, car: carMesh, footprint, mesh } = buildScene(world)
const cullTerrain = terrainVisibility((scene.getObjectByName('terrain') as THREE.Mesh).geometry)
// Resolve edges in linear light before mapping the scene to the display.
const renderer = new THREE.WebGLRenderer({ antialias: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' })
renderer.setPixelRatio(1)
renderer.setSize(innerWidth, innerHeight)
renderer.shadowMap.enabled = true
renderer.shadowMap.type = THREE.PCFShadowMap
renderer.outputColorSpace = THREE.SRGBColorSpace
renderer.toneMapping = THREE.ACESFilmicToneMapping
renderer.toneMappingExposure = 1.15
document.body.appendChild(renderer.domElement)
const camera = new THREE.PerspectiveCamera(65, innerWidth / innerHeight, 0.3, 3000)

const hdr = renderer.extensions.has('EXT_color_buffer_float') || renderer.extensions.has('EXT_color_buffer_half_float')
const surroundings = new THREE.WebGLCubeRenderTarget(128, { type: hdr ? THREE.HalfFloatType : THREE.UnsignedByteType })
const probe = new THREE.CubeCamera(.25, 110, surroundings)
// Full cube captures and staged pairs use the same per-face visibility.
// Three calls the scene hook before it builds each render list. Preserve
// the existing scene hook for night lighting and CubeCamera's PMREM logic.
const beforeView = scene.onBeforeRender
scene.onBeforeRender = function (...args) {
  beforeView.apply(this, args)
  const view = args[2]
  if (view.parent === probe) cullTerrain(view)
}
carMesh.traverse(part => {
  if (!(part instanceof THREE.Mesh)) return
  const mat = part.material
  if (mat.name !== 'trim') {
    mat.envMap = surroundings.texture
    mat.envMapIntensity = mat.name === 'glass' ? 1.45 : 1.05
  }
})
const frame = new THREE.WebGLRenderTarget(innerWidth, innerHeight, {
  type: hdr ? THREE.HalfFloatType : THREE.UnsignedByteType,
  samples: 4, depthTexture: new THREE.DepthTexture(innerWidth, innerHeight)
})
const viewSun = new THREE.Vector3()
const finish = new FullScreenQuad(new THREE.ShaderMaterial({
  uniforms: {
    image: { value: frame.texture }, depth: { value: frame.depthTexture },
    unproject: { value: camera.projectionMatrixInverse }, viewSun: { value: viewSun }
  },
  depthTest: false, depthWrite: false,
  vertexShader: `void main() { gl_Position = vec4(position.xy, 0., 1.); }`,
  // Contact sampling follows Fuji Drift's temporal.ts (MIT, Copyright (c) 2026
  // Diffusion Studio Inc., see fuji-drift.LICENSE). No history between benchmark views.
  fragmentShader: `
    uniform sampler2D image;
    uniform highp sampler2D depth;
    uniform mat4 unproject;
    uniform vec3 viewSun;

    vec3 surface(vec2 uv) {
      vec4 p = unproject * vec4(uv * 2. - 1., texture2D(depth,uv).r * 2. - 1., 1.);
      return p.xyz / p.w;
    }

    void main() {
      vec2 pixel = 1. / vec2(textureSize(depth, 0));
      vec2 uv = gl_FragCoord.xy * pixel;
      vec3 rgb = texture2D(image, uv).rgb;
      vec3 p = surface(uv);
      if (p.z > -65.) {
        // Take derivatives on the nearer plane at silhouettes instead of across the gap.
        vec3 l = p - surface(uv - vec2(pixel.x,0.)), r = surface(uv + vec2(pixel.x,0.)) - p;
        vec3 b = p - surface(uv - vec2(0.,pixel.y)), t = surface(uv + vec2(0.,pixel.y)) - p;
        vec3 n = normalize(cross(abs(l.z)<abs(r.z) ? l:r, abs(b.z)<abs(t.z) ? b:t));
        float radius = min(92., 1.65 / (-2. * p.z * unproject[1][1] * pixel.y));
        float obscured = 0.;
        float phase = 6.283185 * fract(dot(gl_FragCoord.xy, vec2(.75487767,.56984029)));
        vec2 axis = vec2(cos(phase),sin(phase));
        for (int i=0; i<16; i++) {
          float f = (float(i)+.5)/16.;
          vec2 tap = uv + round(axis * (1. + radius*f*f)) * pixel;
          vec3 delta = surface(clamp(tap,.5*pixel,1.-.5*pixel)) - p;
          float d = max(length(delta),.001);
          obscured += max(dot(n,delta)/d - .065,0.) * (1. - smoothstep(.28,2.6,d));
          axis = mat2(-.73737,.67549,-.67549,-.73737) * axis;
        }
        rgb *= exp(-.21 * obscured * (1. - smoothstep(30.,65.,-p.z)));
      }
      // Backlit streets catch a little warm light in the air. Keep nearby shadows clear.
      float toward = max(0.,dot(normalize(p),viewSun));
      rgb += vec3(.062,.049,.032) * pow(toward,6.) * (1. - exp(-length(p)/45.));
      float luminance = dot(rgb, vec3(.2126,.7152,.0722));
      rgb = mix(rgb, vec3(luminance), .055);
      vec2 offset = uv - .5;
      rgb *= 1. - .48*dot(offset,offset);
      gl_FragColor = vec4(rgb,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`
}))

// Include the resolve pass in the same frame counters as the world and its shadows.
let temporal: ReturnType<typeof import('./temporal.ts').temporalResolve> | undefined
renderer.info.autoReset = false
// Six directions are expensive on a moving chase camera. Stage a pair
// per frame and refresh the polished paint only after all faces are ready.
// Still views, respawns and time changes always get an immediate full cube.
let nextFace = 0
function render() {
  renderer.info.reset()
  footprint.set(0, 0, 0, 0)
  if (carMesh.visible) {
    // Like Fuji Drift, sample the surroundings without the vehicle. Reuse
    // the probe over short driving distances, never across distinct stills.
    const distance = Math.hypot(probe.position.x - car.x, probe.position.z - car.z)
    const rolling = !!spawn && car.ticks > 0 && distance < 15 && Math.abs(car.u) > .5
    const finishCube = !rolling && nextFace !== 0
    if (!rolling) nextFace = 0
    if (finishCube || nextFace || distance > (car.ticks ? 4 : 0)) {
      if (!nextFace) probe.position.set(car.x, carMesh.position.y + 1.15, car.z)
      carMesh.visible = false
      sun.shadow.autoUpdate = false
      sun.shadow.needsUpdate = true
      backdrop.visible = false
      if (rolling) {
        probe.updateMatrixWorld()
        for (let i=0; i<2; i++) {
          const face = probe.children[nextFace] as THREE.PerspectiveCamera
          renderer.setRenderTarget(surroundings, nextFace++)
          renderer.render(scene, face)
        }
        if (nextFace === 6) {
          surroundings.texture.needsPMREMUpdate = true
          nextFace = 0
        }
      } else {
        probe.update(renderer, scene)
      }
      backdrop.visible = true
      sun.shadow.autoUpdate = true
      carMesh.visible = true
    }
    footprint.set(car.x, car.z, Math.cos(car.heading), Math.sin(car.heading))
  }
  cullTerrain(camera)
  renderer.setRenderTarget(frame)
  renderer.render(scene, camera)
  viewSun.copy(sun.userData.dir).transformDirection(camera.matrixWorldInverse)
  if (temporal) return temporal.render(renderer)
  renderer.setRenderTarget(null)
  finish.render(renderer)
}

const car = createCar(world.field, 22, -34, 252 * deg)

function setTime(time: string) {
  sun.userData.dir.copy(sunDirection(time))
  temporal?.reset()
  const elevation = sun.userData.dir.y
  const warmth = 1 - THREE.MathUtils.smoothstep(elevation, .05, .63)
  const day = THREE.MathUtils.smoothstep(elevation, -.12, .10)
  sun.color.setHex(0xfff2de).lerp(new THREE.Color(0xffb66c), warmth)
  sun.intensity = 3.15 * THREE.MathUtils.smoothstep(elevation, -.01, .20)
  fill.intensity = (1.49 - .38 * warmth) * (.19 + .81 * day)
  fill.color.setHex(0xc4e2ff).lerp(new THREE.Color(0xb7d2fc), warmth)
  scene.fog!.color.setHex(0xc9d9ee).lerp(new THREE.Color(0xffc9a0), warmth).multiplyScalar(.1 + .9 * day)
  sun.shadow.needsUpdate = true
  probe.position.x = Infinity
  sun.position.copy(sun.target.position).addScaledVector(sun.userData.dir, 500)
}
setTime(params.get('time') ?? viewpoints.time)

// Keep the shadow box centred on what the camera looks at.
function placeSun(focus: THREE.Vector3) {
  if (params.has('drive')) return followSun(sun, sun.userData.dir, focus)
  sun.target.position.copy(focus)
  sun.position.copy(focus).addScaledVector(sun.userData.dir, 500)
}

function placeCarMesh() {
  // Fit the rigid body to the four tyre contacts on the rendered triangles.
  // The driving model continues to sample the original one-metre heightfield.
  const s = Math.sin(car.heading), c = Math.cos(car.heading)
  const [fl, fr, rl, rr] = [[-.79,-1.2],[.79,-1.2],[-.79,1.4],[.79,1.4]].map(([x,z]) =>
    meshHeight(mesh, world.field, car.x + x*c - z*s, car.z + x*s + z*c))
  const pitch = (fl + fr - rl - rr) / (2 * 2.6)
  const roll = (fr + rr - fl - rl) / (2 * 1.58)
  carMesh.position.set(car.x, (fl + fr + rl + rr) / 4 + .1 * pitch - .01, car.z)
  carMesh.rotation.set(Math.atan(pitch), -car.heading, Math.atan(roll), 'YXZ')
}

const chaseTarget = new THREE.Vector3()
function chase(distance = 7, heading = car.heading, lift = 0, look = 4, zoom = 0) {
  const back = new THREE.Vector3(-Math.sin(heading) * distance, 0, Math.cos(heading) * distance)
  const want = new THREE.Vector3(car.x, 0, car.z).add(back)
  want.y = Math.max(world.field.sample(want.x, want.z) + 1.5 - zoom, car.y + 2.6 + lift + .28 * (7 - distance))
  camera.position.copy(want)
  chaseTarget.set(car.x + Math.sin(car.heading) * look, car.y + 1.1 - zoom*.55, car.z - Math.cos(car.heading) * look)
  camera.lookAt(chaseTarget)
  placeSun(chaseTarget)
}

type View = (typeof viewpoints.viewpoints)[number]
function setView(view: View | string) {
  const v = typeof view === 'string' ? viewpoints.viewpoints.find((p) => p.id === view)! : view
  camera.fov = v.fov
  camera.aspect = innerWidth / innerHeight
  camera.updateProjectionMatrix()
  if ('car' in v && v.car) {
    Object.assign(car, createCar(world.field, v.car[0], v.car[1], v.car[2] * deg))
    placeCarMesh()
  }
  carMesh.visible = 'car' in v && !!v.car
  if ('chase' in v && v.chase) return chase()
  const [ex, ez] = v.eye!
  camera.position.set(ex, world.field.sample(ex, ez) + v.eyeHeight!, ez)
  if ('lookAt' in v && v.lookAt) {
    const [tx, tz] = v.lookAt
    chaseTarget.set(tx, world.field.sample(tx, tz), tz)
  } else {
    const h = v.heading! * deg, p = (v.pitch ?? 0) * deg
    chaseTarget.set(ex + Math.sin(h) * Math.cos(p) * 50, camera.position.y + Math.sin(p) * 50, ez - Math.cos(h) * Math.cos(p) * 50)
  }
  camera.lookAt(chaseTarget)
  placeSun('lookAt' in v ? chaseTarget : camera.position.clone().lerp(chaseTarget, 0.5))
}

window.addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight
  camera.updateProjectionMatrix()
  renderer.setSize(innerWidth, innerHeight)
  frame.setSize(renderer.domElement.width, renderer.domElement.height)
  render()
})

// ---------- Dev API for deterministic capture and benchmarks.
const gl = renderer.getContext()
function info() {
  const dbg = gl.getExtension('WEBGL_debug_renderer_info')
  return {
    renderer: dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER),
    calls: renderer.info.render.calls,
    triangles: renderer.info.render.triangles,
    geometries: renderer.info.memory.geometries,
    textures: renderer.info.memory.textures,
    worldBytes: world.bytes,
    worldHash: world.manifest.worldHash as string
  }
}
let spawn: ((x: number, z: number, heading: number) => void) | undefined
const api = {
  viewpoints: viewpoints.viewpoints,
  setView,
  setTime,
  teleport(o: { x?: number; z?: number; lat?: number; lon?: number; heading: number }) {
    const [x, , z] = o.lat !== undefined ? utmToGame(...lonLatToUtm(o.lon!, o.lat)) : [o.x!, 0, o.z!]
    if (spawn) return spawn(x, z, o.heading * deg)
    Object.assign(car, createCar(world.field, x, z, o.heading * deg))
    carMesh.visible = true
    placeCarMesh()
    chase()
  },
  capture() {
    render()
    return renderer.domElement.toDataURL('image/png')
  },
  info,
  // Renders `frames` frames along the chase camera of a car driving a fixed input. A 1-pixel readPixels
  // waits for the GPU (or SwiftShader) so each sample includes its work; gl.finish() does not in Chrome.
  benchmark(frames = 120) {
    setView('chase-kirchplatz')
    let c = 0
    const times: number[] = []
    const px = new Uint8Array(4)
    for (let f = 0; f < frames; f++) {
      c = advance(car, { steer: 0.15, throttle: 0.6, brake: 0 }, 1 / 60, c, world.field)
      placeCarMesh()
      chase()
      const t0 = performance.now()
      render()
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px)
      times.push(performance.now() - t0)
    }
    return { times, ...info() }
  }
}
Object.assign(window, { greuss: api })

if (!params.has('drive')) {
  setView(params.get('view') ?? 'chase-kirchplatz')
  render()
  document.body.dataset.ready = '1'
} else {
  const { drive } = await import('./drive.ts')
  const { driveScale } = await import('./driveScale.ts')
  const scaleForMotion = driveScale()
  const { createRide } = await import('./ride.ts')
  const { obstacles } = await import('./sim/obstacles.ts')
  const { parkedFootprints } = await import('./world/parking.ts')
  const { roadsideSolids } = await import('./world/solids.ts')
  const { bankCollision } = await import('./world/bankCollision.ts')
  const roadObjects = [...roadsideSolids(roots), ...bankCollision(world.field)]
  const solids = obstacles([...await world.footprints(), ...parkedFootprints, ...roadObjects])
  const ride = createRide()
  const { createWheelMotion } = await import('./wheelMotion.ts')
  const ground = (x: number, z: number) => meshHeight(mesh, world.field, x, z)
  const wheels = createWheelMotion(carMesh, ground)
  const { createLamps } = await import('./lamps.ts')
  const lamps = createLamps(carMesh)
  const { createRoadEffects } = await import('./roadEffects.ts')
  const effects = createRoadEffects(scene, ground, surface, solids)
  const { lowBeams } = await import('./headlights.ts')
  const lights = lowBeams(scene, carMesh)
  if (hdr && !params.has('noTemporal')) {
    const { temporalResolve } = await import('./temporal.ts')
    temporal = temporalResolve(camera, finish)
  }
  if (region) {
    if (solids.blocked(region.spawn[0], region.spawn[1], region.spawn[2] * deg))
      throw new Error('Blocked area spawn in ' + region.id)
    setView({ id: region.id, about: 'Area start', car: region.spawn, chase: true, fov: 65 })
  } else setView('chase-kirchplatz')
  let trailing = car.heading, arm = 7
  Object.assign(api, {
    driveState: () => ({ ...car, pitch: carMesh.rotation.x, roll: carMesh.rotation.z,
      cameraY: camera.position.y, cameraX: camera.position.x, cameraZ: camera.position.z, arm, visible: carMesh.visible })
  })
  spawn = drive(car, world, solids, surface, ground, setTime, (firstPerson, dt, braking, motion, view, brakeTap) => {
    placeCarMesh()
    const scale = params.has('native') ? 1 : scaleForMotion(dt, Math.abs(car.u) > .5, !car.ticks)
    if (renderer.getPixelRatio() !== scale) {
      renderer.setPixelRatio(scale)
      frame.setSize(renderer.domElement.width, renderer.domElement.height)
      temporal?.reset()
    }
    const driver = ride(car, carMesh, dt, motion)
    // Bounded phase from fixed steps. Pause, reset and replay follow the car.
    world.ripplePhase.value = (car.ticks * step % 24) * (Math.PI / 12)
    wheels(car, dt)
    lights(sun.userData.dir.y)
    lamps(car, braking || brakeTap, sun.userData.dir.y)
    effects(car, dt, braking, sun.userData.dir.y)
    // A stationary car may only draw once after a brake light transition.
    if (!car.ticks || Math.abs(car.u) < .1 || carMesh.visible === firstPerson) temporal?.reset()
    // Bring the car closer at village speeds. Open the field on fast roads
    // and when a wall forces the camera forward.
    const fast = THREE.MathUtils.smoothstep(Math.abs(car.u), 10, 30)
    carMesh.visible = !firstPerson
    if (firstPerson) {
      trailing = car.heading
      arm = 7
      camera.position.set(car.x + motion.cameraTravel*Math.sin(car.heading),
        carMesh.position.y + 1.55 + motion.cameraLift, car.z - motion.cameraTravel*Math.cos(car.heading))
      camera.rotation.set(driver.pitch, -car.heading - driver.look, driver.roll, 'YXZ')
      // With the car hidden all shadow casters are static. Keep the shadow
      // projection fixed while moving locally to avoid both redraw and shimmer.
      if (sun.shadow.autoUpdate || sun.target.position.distanceToSquared(camera.position) > 24 ** 2) {
        sun.shadow.autoUpdate = false
        sun.shadow.needsUpdate = true
        placeSun(camera.position)
      }
    } else {
      sun.shadow.autoUpdate = true
      // Lag a little on turn-in, pull in immediately at a wall, then ease out.
      const reset = !car.ticks || !dt || Math.abs(car.u) < .1
      trailing = reset ? car.heading : car.heading + THREE.MathUtils.clamp(
        (trailing - car.heading) * Math.exp(-7*dt), -.23, .23)
      const heading = trailing + view.yaw
      const clearance = solids.chaseDistance(car, heading)
      arm = reset ? clearance : Math.min(clearance, arm + (7-arm)*(1-Math.exp(-4*dt)))
      const reach = THREE.MathUtils.lerp(5.85 + .45*fast, 7, view.weight)
      const distance = Math.min(arm, view.distance, reach)
      // When a wall shortens the boom, aim over the rear seats so the
      // bumper stays in frame. Keep the four-metre look-ahead at full reach.
      const look = THREE.MathUtils.lerp(-.7, 4, THREE.MathUtils.smoothstep(distance,3.8,6.7))
      const offset = motion.cameraLift + view.lift - .28*(7-reach) - .36*(1-view.weight) - .28*(7-view.distance)
      chase(Math.min(clearance, distance - motion.cameraTravel), heading, offset,
        look * (1-view.weight), .7*view.weight)
    }
    const fov = firstPerson ? 65 : 56 + 5*fast + 9*(1-THREE.MathUtils.smoothstep(arm, 4, 6))
    if (camera.fov !== fov) {
      camera.fov = fov
      camera.updateProjectionMatrix()
    }
    camera.rotateX(motion.cameraPitch)
    camera.rotateZ(motion.cameraRoll)
    render()
    if (!document.body.dataset.ready) document.body.dataset.ready = '1'
  }, region?.addMenu)
}
