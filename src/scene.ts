// Builds the Three.js scene from the compiled world: terrain, roads, LoD2 buildings, sky, sun and the car.
import * as THREE from 'three'
import { buildingMaterial } from './buildingMaterial.ts'
import { churchObject } from './church.ts'
import { churchGrounds } from './churchGrounds.ts'
import { Heightfield, type HeightfieldInfo } from './world/heightfield.ts'
import { terrainMesh } from './world/terrainMesh.ts'
import { paintStreets } from './streets.ts'
import { vegetation } from './vegetation.ts'

export type World = Awaited<ReturnType<typeof loadWorld>>
type Road = { id: number; highway: string; name?: string; width: number; points: number[][] }

export async function loadWorld(base: string) {
  const get = (f: string) => fetch(`${base}/${f}`).then((r) => {
    if (!r.ok) throw new Error(`${base}/${f}: HTTP ${r.status}`)
    return r
  })
  const manifest = await (await get('manifest.json')).json()
  const loader = new THREE.TextureLoader()
  const [terrain, orthophoto, clouds, asphalt, asphaltNormal, pavers, paversNormal, buildings, ids, roads] = await Promise.all([
    get('terrain.bin').then((r) => r.arrayBuffer()),
    loader.loadAsync(`${base}/terrain.webp`),
    loader.loadAsync(`${base}/clouds.webp`),
    loader.loadAsync(`${base}/asphalt.webp`),
    loader.loadAsync(`${base}/asphalt-normal.webp`),
    loader.loadAsync(`${base}/pavers.webp`),
    loader.loadAsync(`${base}/pavers-normal.webp`),
    get('buildings.bin').then((r) => r.arrayBuffer()),
    get('buildings.ids.bin').then((r) => r.arrayBuffer()),
    get('roads.json').then((r) => r.json() as Promise<Road[]>)
  ])
  const bytes = Object.values(manifest.files as Record<string, { bytes: number }>).reduce((s, f) => s + f.bytes, 0)
  return {
    manifest,
    bytes,
    orthophoto,
    clouds,
    asphalt, asphaltNormal, pavers, paversNormal,
    field: new Heightfield(manifest.terrain as HeightfieldInfo, new Float32Array(terrain)),
    triangles: new Float32Array(buildings),
    ids: new Uint16Array(ids),
    roofFloats: manifest.buildings.roofFloats as number,
    roads
  }
}

// Deterministic per-index variation in [0, 1).
const hash = (n: number) => {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453
  return s - Math.floor(s)
}

function terrainObject(field: Heightfield, map: THREE.Texture) {
  const mesh = terrainMesh(field)
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(mesh.positions, 3))
  geo.setIndex(new THREE.BufferAttribute(mesh.indices, 1))
  geo.computeVertexNormals()
  geo.setAttribute('uv', new THREE.BufferAttribute(mesh.uvs, 2))
  map.colorSpace = THREE.SRGBColorSpace
  const obj = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map, roughness: 0.95 }))
  obj.receiveShadow = true
  obj.name = 'terrain'
  const { group, turf } = vegetation(field, mesh)
  obj.add(group)
  return { terrain: obj, turf }
}

function buildingsObject(world: World) {
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(world.triangles, 3))
  geo.computeVertexNormals() // non-indexed: flat shading per triangle
  const colors = new Float32Array(world.triangles.length)
  const roofs = [0xa4472f, 0x8e3b28, 0xb35a3a, 0x6e4a3a, 0x7a7470], walls = [0xe9e2d0, 0xded3b8, 0xf1ecdf, 0xd9c7a3, 0xcfc8bb]
  const c = new THREE.Color()
  const roofTris = world.roofFloats / 9
  for (let t = 0; t < world.ids.length; t++) {
    const id = world.ids[t]
    const palette = t < roofTris ? roofs : walls
    c.set(palette[Math.floor(hash(id + (t < roofTris ? 0 : 5000)) * palette.length)])
    for (let k = 0; k < 3; k++) colors.set([c.r, c.g, c.b], (t * 3 + k) * 3)
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3))
  const { material, trim } = buildingMaterial(geo, world)
  const obj = new THREE.Mesh(geo, material)
  obj.add(trim)
  obj.castShadow = obj.receiveShadow = true
  obj.name = 'buildings'
  return obj
}

export function carObject() {
  const car = new THREE.Group()
  const paint = new THREE.MeshStandardMaterial({ color: 0x1f5fbf, roughness: 0.35, metalness: 0.4 })
  const glass = new THREE.MeshStandardMaterial({ color: 0x1a2028, roughness: 0.1, metalness: 0.2 })
  const tyre = new THREE.MeshStandardMaterial({ color: 0x151515, roughness: 0.9 })
  const body = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.7, 4.2), paint)
  body.position.y = 0.65
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.55, 2.1), glass)
  cabin.position.set(0, 1.25, 0.25)
  car.add(body, cabin)
  for (const [x, z] of [[-0.82, -1.3], [0.82, -1.3], [-0.82, 1.3], [0.82, 1.3]]) {
    const w = new THREE.Mesh(new THREE.CylinderGeometry(0.33, 0.33, 0.25, 16), tyre)
    w.rotation.z = Math.PI / 2
    w.position.set(x, 0.33, z)
    car.add(w)
  }
  car.traverse((o) => (o.castShadow = true))
  car.name = 'car'
  return car
}

// Solar position for Greußenheim on 21 June 2026 at local summer time (UTC+2). NOAA approximation.
export function sunDirection(time: string) {
  const [hh, mm] = time.split(':').map(Number)
  const lat = (49.815 * Math.PI) / 180, lon = 9.765
  const day = 172, utc = hh + mm / 60 - 2
  const gamma = ((2 * Math.PI) / 365) * (day - 1 + (utc - 12) / 24)
  const decl = 0.006918 - 0.399912 * Math.cos(gamma) + 0.070257 * Math.sin(gamma) - 0.006758 * Math.cos(2 * gamma) + 0.000907 * Math.sin(2 * gamma)
  const eqTime = 229.18 * (0.000075 + 0.001868 * Math.cos(gamma) - 0.032077 * Math.sin(gamma) - 0.014615 * Math.cos(2 * gamma) - 0.040849 * Math.sin(2 * gamma))
  const ha = (((utc * 60 + eqTime + 4 * lon) / 4 - 180) * Math.PI) / 180
  const cosZen = Math.sin(lat) * Math.sin(decl) + Math.cos(lat) * Math.cos(decl) * Math.cos(ha)
  const elev = Math.PI / 2 - Math.acos(cosZen)
  let az = Math.atan2(Math.sin(ha), Math.cos(ha) * Math.sin(lat) - Math.tan(decl) * Math.cos(lat)) + Math.PI // from north, clockwise
  az %= 2 * Math.PI
  return new THREE.Vector3(Math.sin(az) * Math.cos(elev), Math.sin(elev), -Math.cos(az) * Math.cos(elev))
}

export function buildScene(world: World) {
  const scene = new THREE.Scene()
  scene.fog = new THREE.FogExp2(0xc9d9ee, 0.00072)
  scene.add(new THREE.HemisphereLight(0xc4daff, 0xb9ab96, 1.58))
  const sun = new THREE.DirectionalLight(0xffebcf, 4.7)
  sun.userData.dir = new THREE.Vector3()
  world.clouds.colorSpace = THREE.SRGBColorSpace
  world.clouds.wrapS = THREE.RepeatWrapping
  // Orient the photographed glow (u = 0.60, altitude 48°) towards the local sun.
  const sky = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16), new THREE.ShaderMaterial({
    uniforms: { clouds: { value: world.clouds }, sunlight: { value: sun.userData.dir } },
    side: THREE.BackSide, depthWrite: false,
    vertexShader: `varying vec3 ray;
      void main() {
        ray = position;
        gl_Position = (projectionMatrix * vec4(mat3(viewMatrix) * position, 1.)).xyww;
      }`,
    fragmentShader: `varying vec3 ray;
      uniform sampler2D clouds;
      uniform vec3 sunlight;
      void main() {
        vec3 d = normalize(ray);
        float az = atan(d.z, d.x) - atan(sunlight.z, sunlight.x);
        float h = max(0., asin(d.y));
        float sunH = max(.12, asin(sunlight.y));
        float sourceH = h < sunH ? h * .838 / sunH : .838 + (h - sunH) * .733 / (1.571 - sunH);
        // Avoid selecting the coarsest mip across the atan wrap.
        vec2 uv = vec2(.60 + az / 6.283185, (sourceH - .0491) / 1.5217);
        vec2 dx = dFdx(uv), dy = dFdy(uv);
        dx.x -= round(dx.x);
        dy.x -= round(dy.x);
        vec3 sky = textureGrad(clouds, uv, dx, dy).rgb;
        vec3 daylight = mix(vec3(.81,.94,1.18), sky * vec3(.97,1.10,1.38), smoothstep(.0,.18,sourceH));
        gl_FragColor = vec4(daylight, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  }))
  sky.frustumCulled = false
  scene.add(sky)
  sun.castShadow = true
  sun.shadow.mapSize.set(3072, 3072)
  Object.assign(sun.shadow.camera, { left: -105, right: 105, top: 105, bottom: -105, near: 250, far: 750 })
  sun.shadow.bias = -0.00006
  sun.shadow.normalBias = 0.095
  scene.add(sun, sun.target)
  const { terrain, turf } = terrainObject(world.field, world.orthophoto)
  scene.add(paintStreets(world, terrain.material, turf))
  scene.add(terrain, buildingsObject(world), churchObject(), churchGrounds(world.field, terrain.geometry))
  const car = carObject()
  scene.add(car)
  return { scene, sun, car }
}
