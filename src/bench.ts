// Benchmark renderer: no player input, game UI or loop. Renders fixed viewpoints on request and exposes
// the dev API (window.greuss) used by tools/capture.ts.
// URL params: ?world=world (folder under public/), ?view=<viewpoint id> (shown on load), ?time=15:00
import * as THREE from 'three'
import viewpoints from '../evals/viewpoints.json'
import { buildScene, loadWorld, sunDirection } from './scene.ts'
import { advance, createCar } from './sim/car.ts'
import { lonLatToUtm, utmToGame } from './world/coords.ts'

const params = new URLSearchParams(location.search)
const deg = Math.PI / 180

const world = await loadWorld(`${import.meta.env.BASE_URL}${params.get('world') ?? 'world'}`)
const { scene, sun, car: carMesh } = buildScene(world)
// Fixed settings so captures are bit-exact: no MSAA, pixel ratio 1, readable drawing buffer.
const renderer = new THREE.WebGLRenderer({ antialias: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' })
renderer.setPixelRatio(1)
renderer.setSize(innerWidth, innerHeight)
renderer.shadowMap.enabled = true
renderer.shadowMap.type = THREE.PCFSoftShadowMap
renderer.outputColorSpace = THREE.SRGBColorSpace
renderer.toneMapping = THREE.ACESFilmicToneMapping
document.body.appendChild(renderer.domElement)
const camera = new THREE.PerspectiveCamera(65, innerWidth / innerHeight, 0.3, 3000)

let car = createCar(world.field, 22, -34, 252 * deg)

function setTime(time: string) {
  sun.userData.dir = sunDirection(time)
}
setTime(params.get('time') ?? viewpoints.time)

// Keep the shadow box centred on what the camera looks at.
function placeSun(focus: THREE.Vector3) {
  sun.target.position.copy(focus)
  sun.position.copy(focus).addScaledVector(sun.userData.dir, 500)
}

function placeCarMesh() {
  const [gx, gz] = world.field.slope(car.x, car.z)
  const fx = Math.sin(car.heading), fz = -Math.cos(car.heading)
  carMesh.position.set(car.x, car.y, car.z)
  carMesh.rotation.set(Math.atan(gx * fx + gz * fz), -car.heading, Math.atan(gx * Math.cos(car.heading) + gz * Math.sin(car.heading)), 'YXZ')
}

const chaseTarget = new THREE.Vector3()
function chase() {
  const back = new THREE.Vector3(-Math.sin(car.heading) * 7, 0, Math.cos(car.heading) * 7)
  const want = new THREE.Vector3(car.x, 0, car.z).add(back)
  want.y = Math.max(world.field.sample(want.x, want.z) + 1.5, car.y + 2.6)
  camera.position.copy(want)
  chaseTarget.set(car.x + Math.sin(car.heading) * 4, car.y + 1.1, car.z - Math.cos(car.heading) * 4)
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
    car = createCar(world.field, v.car[0], v.car[1], v.car[2] * deg)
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
const api = {
  viewpoints: viewpoints.viewpoints,
  setView,
  setTime,
  teleport(o: { x?: number; z?: number; lat?: number; lon?: number; heading: number }) {
    const [x, , z] = o.lat !== undefined ? utmToGame(...lonLatToUtm(o.lon!, o.lat)) : [o.x!, 0, o.z!]
    car = createCar(world.field, x, z, o.heading * deg)
    placeCarMesh()
    chase()
  },
  capture() {
    renderer.render(scene, camera)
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
      renderer.render(scene, camera)
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px)
      times.push(performance.now() - t0)
    }
    return { times, ...info() }
  }
}
Object.assign(window, { greuss: api })

setView(params.get('view') ?? 'chase-kirchplatz')
renderer.render(scene, camera)
document.body.dataset.ready = '1'
