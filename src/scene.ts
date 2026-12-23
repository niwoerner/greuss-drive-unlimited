// Builds the Three.js scene from the compiled world: terrain, roads, LoD2 buildings, sky, sun and the car.
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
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
  const [terrain, orthophoto, clouds, asphalt, asphaltNormal, pavers, paversNormal,
    clay, clayNormal, stucco, stuccoNormal, buildings, ids, roads] = await Promise.all([
    get('terrain.bin').then((r) => r.arrayBuffer()),
    loader.loadAsync(`${base}/terrain.webp`),
    loader.loadAsync(`${base}/clouds.webp`),
    loader.loadAsync(`${base}/asphalt.webp`),
    loader.loadAsync(`${base}/asphalt-normal.webp`),
    loader.loadAsync(`${base}/pavers.webp`),
    loader.loadAsync(`${base}/pavers-normal.webp`),
    loader.loadAsync(`${base}/clay.webp`),
    loader.loadAsync(`${base}/clay-normal.webp`),
    loader.loadAsync(`${base}/stucco.webp`),
    loader.loadAsync(`${base}/stucco-normal.webp`),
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
    clay, clayNormal, stucco, stuccoNormal,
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
  const roofs = [0x874733, 0x733c2a, 0x9c5437, 0x6e4a3a, 0x625d59], walls = [0xe9e2d0, 0xded3b8, 0xf1ecdf, 0xd9c7a3, 0xcfc8bb]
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

// Roof ridges from the LoD2 mesh. Chimneys, service drops and street lamps are
// visual estimates along Hauptstraße, outside the surveyed building geometry.
function hauptstrasseDetails(field: Heightfield) {
  const parts: [THREE.BufferGeometry, number][] = []
  const iron = 0x474542, zinc = 0x888882
  for (const [x, y, z] of [[-73, 14.6, 84], [-66.4, 17, 73], [-54, 16.6, 92], [-45, 17.6, 94],
    [-26, 15.8, 72], [-25.5, 15.1, 94], [-9, 15.5, 83], [17, 21.3, 61.5], [35, 17.4, 59], [50, 16.6, 29]]) {
    const h = .65 + Math.abs(Math.sin(x)) * .64
    parts.push([new THREE.BoxGeometry(.56, h + 1, .49).translate(x, y + (h - 1)/2, z), x % 2 ? 0x725347 : iron],
      [new THREE.BoxGeometry(.66, .09, .59).translate(x, y+h, z), 0x958c7d],
      [new THREE.CylinderGeometry(.105, .115, .23, 8).translate(x, y+h+.15, z), iron])
  }
  const masts = [[-58,17.9,76], [-44.6,18.9,90], [-25.5,16.5,92], [-25.7,17.3,73], [-11,17,83.4]]
  for (const [i, [x,y,z]] of masts.entries()) {
    parts.push([new THREE.CylinderGeometry(.035,.045,2.4,6).translate(x,y-.9,z), zinc],
      [new THREE.BoxGeometry(.09,.075,.96).translate(x,y,z), iron])
    if (!i) continue
    const [ax, ay, az] = masts[i-1]
    for (const offset of [-.38,0,.38]) {
      const line = new THREE.QuadraticBezierCurve3(new THREE.Vector3(ax,ay,az+offset),
        new THREE.Vector3((ax+x)/2,(ay+y)/2-1.2,(az+z)/2+offset), new THREE.Vector3(x,y,z+offset))
      parts.push([new THREE.TubeGeometry(line,8,.014,3), iron])
    }
  }
  for (const [x,z,yaw] of [[-16.4,81.3,2.52],[-51,79,-.1],[34,39,1.4]]) {
    const y = field.sample(x,z)
    parts.push([new THREE.CylinderGeometry(.046,.079,7,10).translate(x,y+3.35,z), zinc],
      [new THREE.CylinderGeometry(.1,.11,.58,10).translate(x,y+.2,z), iron],
      [new THREE.BoxGeometry(.32,.12,.71).translate(0,0,.27).rotateY(yaw).translate(x,y+6.65,z), iron],
      [new THREE.BoxGeometry(.26,.06,.46).translate(0,0,.35).rotateY(yaw).translate(x,y+6.57,z), 0xd2d0b8])
  }
  // Children's crossing warning beside the corner house. The two faces of the
  // plate share a pole; the pictogram faces traffic coming from the west.
  const signY = field.sample(-17,82.2)
  parts.push([new THREE.CylinderGeometry(.032,.032,2.8,8).translate(-17,signY+1.26,82.2), zinc])
  for (const [size, offset, tint] of [[.51,.04,0xb2241d],[.386,.045,0xebebe6],[.51,-.04,zinc]]) {
    const plate = new THREE.CircleGeometry(size,3,Math.PI/2)
    plate.rotateY(offset > 0 ? -1.04 : Math.PI-1.04).translate(-17-.86*offset,signY+2.53,82.2+.51*offset)
    parts.push([plate,tint])
  }
  for (const [x,y,scale] of [[-.067,.042,1],[.095,-.02,.69]]) {
    const head = new THREE.CircleGeometry(.045*scale,8).translate(x-.029,y+.079*scale,.051)
    parts.push([head.rotateY(-1.04).translate(-17,signY+2.53,82.2),0x151514])
    for (const [u,v,w,h,angle] of [[0,-.024,.064,.13,.3],[-.055,-.108,.038,.143,-.76],
      [.052,-.115,.04,.145,.62],[.057,.006,.135,.032,-.45],[-.078,.004,.111,.034,.49]]) {
      const limb = new THREE.PlaneGeometry(w*scale,h*scale).rotateZ(angle).translate(x+u*scale,y+v*scale,.052)
      parts.push([limb.rotateY(-1.04).translate(-17,signY+2.53,82.2),0x151514])
    }
  }
  const color = new THREE.Color()
  const geometry = mergeGeometries(parts.map(([part, tint]) => {
    color.set(tint)
    const colors = new THREE.BufferAttribute(new Float32Array(part.attributes.position.count * 3), 3)
    for (let i = 0; i < colors.count; i++) colors.setXYZ(i, color.r, color.g, color.b)
    part.setAttribute('color', colors)
    return part
  }))
  const details = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ vertexColors: true }))
  details.receiveShadow = true
  return details
}

export function buildScene(world: World) {
  const scene = new THREE.Scene()
  scene.fog = new THREE.FogExp2(0xc9d9ee, 0.00072)
  scene.add(new THREE.HemisphereLight(0xe3efff, 0xa4937b, 1.78))
  const sun = new THREE.DirectionalLight(0xfff1db, 2.28)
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
        float overcast = dot(sky,vec3(.21,.72,.07));
        vec3 daylight = mix(vec3(.81,.94,1.18), mix(sky, vec3(overcast), .46)*1.48 + .1, smoothstep(.0,.24,sourceH));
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
  sun.shadow.normalBias = 0.055
  sun.shadow.radius = 2.3
  scene.add(sun, sun.target)
  const { terrain, turf } = terrainObject(world.field, world.orthophoto)
  scene.add(paintStreets(world, terrain.material, turf))
  scene.add(hauptstrasseDetails(world.field))
  scene.add(terrain, buildingsObject(world), churchObject(), churchGrounds(world.field, terrain.geometry))
  const car = carObject()
  scene.add(car)
  return { scene, sun, car }
}
