import { bridgeSupport, deckY } from './world/bridge.ts'
import { foundations } from './foundations.ts'
import { water } from './water.ts'
import { streetLighting } from './streetLighting.ts'
import { streetFurniture } from './furniture.ts'
import { vines } from './vines.ts'
import { drainage } from './drainage.ts'
// Builds the Three.js scene from the compiled world: terrain, roads, LoD2 buildings, sky, sun and the car.
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { buildingMaterial } from './buildingMaterial.ts'
import { churchObject } from './church.ts'
import { appearanceSeeds } from './appearanceSeeds.ts'
import { churchGrounds } from './churchGrounds.ts'
import { parking, vehicleDimensions } from './world/parking.ts'
import { parkedCar } from './parked.ts'
import { eaves } from './eaves.ts'
import { groves } from './groves.ts'
import { horizon } from './horizon.ts'
import { applySkylight } from './skylight.ts'
import { carObject } from './coupe.ts'
import { Heightfield, type HeightfieldInfo } from './world/heightfield.ts'
import { meshHeight, terrainMesh } from './world/terrainMesh.ts'
import { dorfGrip } from './dorfGrip.ts'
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
  const [terrain, skylight, orthophoto, clouds, asphalt, asphaltNormal, pavers, paversNormal,
    clay, clayNormal, stucco, stuccoNormal, buildings, ids, roads, orchard] = await Promise.all([
    get('terrain.bin').then((r) => r.arrayBuffer()),
    get('skylight.bin').then((r) => r.arrayBuffer()),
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
    get('roads.json').then((r) => r.json() as Promise<Road[]>),
    manifest.files['groves.json'] ? get('groves.json').then(r => r.json() as Promise<{ bounds: number[][], trees: number[][] }>) : undefined
  ])
  const bytes = Object.values(manifest.files as Record<string, { bytes: number }>).reduce((s, f) => s + f.bytes, 0)
  const field = new Heightfield(manifest.terrain as HeightfieldInfo, new Float32Array(terrain))
  const bridge = bridgeSupport(field, roads, manifest.buildings.ids)
  return {
    manifest, bridge,
    footprints: async () => {
      const records: { id: string, footprint: number[][] }[] = await (await get('buildings.json')).json()
      return bridge ? records.flatMap(bridge.sides) : records
    },
    bytes,
    skylight,
    orthophoto,
    clouds,
    asphalt, asphaltNormal, pavers, paversNormal,
    clay, clayNormal, stucco, stuccoNormal,
    field,
    triangles: new Float32Array(buildings),
    ids: new Uint16Array(ids),
    roofFloats: manifest.buildings.roofFloats as number,
    roads, orchard,
    ripplePhase: new THREE.Uniform(0)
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
  const { group, turf, roots } = vegetation(field, mesh, obj.material)
  obj.add(group)
  return { terrain: obj, turf, mesh, roots }
}

// Share the default canvas readback for roofs and groves. Verges use
// willReadFrequently, which can return different pixel values in Chrome.
export function readOrthophoto(world: World) {
  const image = world.orthophoto.image as HTMLImageElement
  const canvas = document.createElement('canvas')
  canvas.width = image.width
  canvas.height = image.height
  const ctx = canvas.getContext('2d')!
  ctx.drawImage(image, 0, 0)
  return ctx.getImageData(0, 0, image.width, image.height)
}

function buildingsObject(world: World, photo: ImageData, sunDirection: THREE.Vector3) {
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(world.triangles, 3))
  geo.computeVertexNormals() // non-indexed: flat shading per triangle
  const colors = new Float32Array(world.triangles.length)
  const roofs = [0x874733, 0x733c2a, 0x9c5437, 0x6e4a3a, 0x625d59], walls = [0xe9e2d0, 0xded3b8, 0xf1ecdf, 0xd9c7a3, 0xcfc8bb]
  const c = new THREE.Color()
  const seeds = appearanceSeeds(world.manifest.buildings.count, world.manifest.buildings.ids)
  const roofTris = world.roofFloats / 9
  for (let t = 0; t < world.ids.length; t++) {
    const id = seeds[world.ids[t]]
    const palette = t < roofTris ? roofs : walls
    c.set(palette[Math.floor(hash(id + (t < roofTris ? 0 : 5000)) * palette.length)])
    for (let k = 0; k < 3; k++) colors.set([c.r, c.g, c.b], (t * 3 + k) * 3)
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3))
  const { material, trim } = buildingMaterial(geo, world, photo, sunDirection, seeds)
  const obj = new THREE.Mesh(geo, material)
  obj.add(trim)
  obj.castShadow = obj.receiveShadow = true
  obj.name = 'buildings'
  return obj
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
    [-26, 15.8, 72], [-25.5, 15.1, 94], [-9, 15.5, 83], [17, 21.3, 61.5], [35, 17.4, 59], [53.56, 16.6, 29]]) {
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
    const start = parts.length
    // Recessed socket, protective sleeve and service hatch on the road side.
    parts.push([new THREE.CylinderGeometry(.045,.083,6.1,12,1,true).translate(0,3.25,0), 0x999c9b],
      [new THREE.CylinderGeometry(.148,.16,.28,12).translate(0,-.074,0), 0x847e74],
      [new THREE.CylinderGeometry(.103,.116,.64,12).translate(0,.27,0), 0x454747],
      [new THREE.CylinderGeometry(.083,.106,.055,12).translate(0,.61,0), 0x676967],
      [new THREE.BoxGeometry(.087,.36,.02).translate(0,1.07,.07), iron],
      [new THREE.BoxGeometry(.076,.336,.016).translate(0,1.07,.076), zinc])
    const arm = new THREE.QuadraticBezierCurve3(new THREE.Vector3(0,6.29,0),
      new THREE.Vector3(0,6.72,0), new THREE.Vector3(0,6.72,.57))
    parts.push([new THREE.TubeGeometry(arm,6,.04,8), 0x999c9b],
      [new THREE.CylinderGeometry(.055,.055,.105,8).rotateX(Math.PI/2).translate(0,6.72,.48), iron])
    // Oval cast hood, gasket and shallow opal bowl.
    for (const [tint, profile] of [
      [0x525859, [[.15,-.055],[.19,-.04],[.166,.039],[.105,.073],[0,.086]]],
      [0x282d2e, [[.145,-.074],[.174,-.065],[.174,-.046]]],
      [0xeeeede, [[0,-.137],[.109,-.119],[.149,-.069]]]
    ] as const) {
      const shell = new THREE.LatheGeometry(profile.map(([r,h]) => new THREE.Vector2(r,h)),12)
      parts.push([shell.scale(1,1,1.92).translate(0,6.72,.82), tint])
    }
    for (let i = start; i < parts.length; i++) parts[i][0].rotateY(yaw).translate(x,y,z)
  }
  // Children's crossing warning facing approaching traffic from the west.
  const signY = field.sample(-17,82.2)
  const signStart = parts.length
  parts.push([new THREE.CylinderGeometry(.032,.032,2.8,8).translate(0,-1.27,0), zinc],
    [new THREE.CylinderGeometry(.085,.105,.31,10).translate(0,-2.49,0), iron])
  for (const h of [-.15,.105]) {
    parts.push([new THREE.BoxGeometry(.32,.043,.025).translate(0,h,.042), zinc],
      [new THREE.CylinderGeometry(.043,.043,.036,8).translate(0,h,0), iron])
  }
  const triangle = new THREE.Shape()
  triangle.moveTo(-.04,.472)
  triangle.quadraticCurveTo(0,.54,.04,.472)
  triangle.lineTo(.407,-.164)
  triangle.quadraticCurveTo(.447,-.233,.367,-.233)
  triangle.lineTo(-.367,-.233)
  triangle.quadraticCurveTo(-.447,-.233,-.407,-.164)
  const backing = new THREE.ExtrudeGeometry(triangle, { depth: .022, bevelEnabled: false, curveSegments: 4 })
  backing.setIndex(Array.from({ length: backing.attributes.position.count }, (_,i) => i))
  parts.push([backing.translate(0,0,.054), 0xb4b5ae])
  for (const [size, offset, tint] of [[.976,.078,0xc32116],[.729,.081,0xf8f8ef]]) {
    parts.push([new THREE.ShapeGeometry(triangle,4).scale(size,size,1).translate(0,0,offset), tint])
  }
  // Linked hands and staggered strides, drawn in millimetres on the sign face.
  parts.push([new THREE.CircleGeometry(.041,16).translate(-.086,.143,.084),0x151514],
    [new THREE.CircleGeometry(.032,16).translate(.097,.064,.084),0x151514])
  for (const outline of [
    [[-96,98],[-50,98],[28,31],[12,10],[-41,47],[-9,-23],[-35,-23],[6,-84],[46,-59],[62,-80],[0,-124],[-68,-38],[-146,-128],[-177,-108],[-101,-22],[-124,-22],[-94,47],[-134,18],[-154,38]],
    [[12,12],[27,33],[81,5],[115,27],[180,-15],[167,-35],[130,-16],[144,-56],[201,-112],[180,-132],[110,-67],[83,-132],[55,-124],[90,-42],[79,-22]]
  ]) {
    const silhouette = new THREE.Shape(outline.map(([x,y]) => new THREE.Vector2(x/1000,y/1000)))
    parts.push([new THREE.ShapeGeometry(silhouette).translate(0,0,.084),0x151514])
  }
  for (let i = signStart; i < parts.length; i++) parts[i][0].rotateY(-1.67).translate(-17,signY+2.53,82.2)
  const color = new THREE.Color()
  const geometry = mergeGeometries(parts.map(([part, tint]) => {
    color.set(tint)
    const colors = new THREE.BufferAttribute(new Float32Array(part.attributes.position.count * 3), 3)
    for (let i = 0; i < colors.count; i++) colors.setXYZ(i, color.r, color.g, color.b)
    part.setAttribute('color', colors)
    return part
  }))
  const details = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ vertexColors: true }))
  details.castShadow = true
  details.receiveShadow = true
  return details
}

export function buildScene(world: World) {
  const scene = new THREE.Scene()
  scene.fog = new THREE.FogExp2(0xc9d9ee, 0.00072)
  const fill = new THREE.HemisphereLight(0xd2e7ff, 0xb8a28f, 1.45)
  scene.add(fill)
  const sun = new THREE.DirectionalLight(0xfff2de, 3.15)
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
        // Warm the lower sky at grazing sun angles. The panorama is already
        // rotated to the same azimuth as the directional light.
        float lowSun = 1. - smoothstep(.05,.63,sunlight.y);
        float forwardGlow = pow(max(0.,dot(d,sunlight)), 12.);
        float sunset = lowSun * (1. - smoothstep(.0,.72,h));
        daylight *= mix(vec3(1.),vec3(.67,.69,.78),lowSun);
        daylight = mix(daylight, vec3(1.45,.78,.42), sunset * (.42+.38*forwardGlow));
        daylight += vec3(2.,1.24,.58)*lowSun*forwardGlow*forwardGlow;
        // Solar disc and forward scatter. Angular size is independent of FOV.
        float angle = length(d-sunlight);
        float edge = max(fwidth(angle),.0005);
        float disc = 1.-smoothstep(.00465-edge,.00465+edge,angle);
        vec3 radiance = mix(vec3(1.,.92,.75),vec3(1.,.50,.19),lowSun);
        daylight += radiance * smoothstep(-.012,.025,sunlight.y)
          * (16.*disc + 1.6*exp(-angle*24.) + .42*exp(-angle*5.));
        daylight *= .085 + .915*smoothstep(-.12,.10,sunlight.y);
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
  const { terrain, turf, mesh, roots } = terrainObject(world.field, world.orthophoto)
  const footprint = new THREE.Vector4()
  // Estimated parking on paved setbacks. Fit each rigid car to the four tyre
  // heights on the visible mesh and share the same contact shading as the coupé.
  const central = !world.manifest.slice.name.startsWith('village-')
  const cars = [footprint]
  const contactSizes = [new THREE.Vector4(.79,1.3,.62,1.66)]
  for (const [x, z, degrees, paint, model] of central ? parking : []) {
    const parked = parkedCar(world.clouds, paint, world, [x, z], model)
    const { halfTrack: w, halfBase: l, width, length } = vehicleDimensions[model]
    contactSizes.push(new THREE.Vector4(w,l,width*.30,length*.39))
    const heading = degrees * Math.PI / 180
    const c = Math.cos(heading), s = Math.sin(heading)
    const [fl, fr, rl, rr] = [[-w,-l],[w,-l],[-w,l],[w,l]].map(([u,v]) =>
      meshHeight(mesh, world.field, x + u*c - v*s, z + u*s + v*c))
    parked.position.set(x, (fl + fr + rl + rr) / 4 - .01, z)
    parked.rotation.set(Math.atan((fl + fr - rl - rr) / (4*l)), -heading, Math.atan((fr + rr - fl - rl) / (4*w)), 'YXZ')
    scene.add(parked)
    cars.push(new THREE.Vector4(x, z, c, s))
  }
  const grounds = central ? churchGrounds(world.field, terrain.geometry) : null
  const { kerbs, surface: road } = paintStreets(world, terrain.material, turf, cars, contactSizes, terrain.geometry)
  const surface = dorfGrip(road, world.field.info, mesh, terrain.geometry.getAttribute('normal').array)
  applySkylight(world, terrain.material, kerbs.material)
  const photo = readOrthophoto(world)
  const buildings = buildingsObject(world, photo, sun.userData.dir)
  const bases = foundations(world, mesh)
  if (bases) buildings.add(bases)
  const backdrop = horizon(world)
  // Hand-placed town-centre scenery must stay out of remote area loads.
  if (grounds) {
    const posts = streetFurniture(world, mesh), details = hauptstrasseDetails(world.field)
    const church = churchObject(), covers = drainage(world)
    const glow = streetLighting(world, sun.userData.dir, [terrain, kerbs, buildings, church, covers], posts, details, grounds)
    scene.onBeforeRender = () => { glow.visible = sun.userData.dir.y < .075 }
    scene.add(kerbs, posts, details, terrain, buildings, church, grounds)
    scene.add(backdrop, eaves(world), groves(world, photo, roots), covers, vines(world), glow)
  } else {
    scene.add(kerbs, terrain, buildings, backdrop, eaves(world), groves(world, photo, roots))
  }
  if (world.bridge) {
    // Inferred concrete upstands mark the two solid shoulders. Match their
    // inside faces to the collision limits and sink the bases into the deck.
    const { west, east, axis, half } = world.bridge
    const edges = [-1, 1].map(side => {
      const strip = new THREE.BoxGeometry(east - west, .44, .2)
      const p = strip.getAttribute('position')
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i) + (west + east) / 2
        p.setXYZ(i, x, deckY(x) + .11 + p.getY(i), axis(x) + side * (half + .1) + p.getZ(i))
      }
      strip.computeVertexNormals()
      return strip
    })
    const curbs = new THREE.Mesh(mergeGeometries(edges), new THREE.MeshStandardMaterial({ color: 0xaaa79c }))
    curbs.receiveShadow = true
    scene.add(curbs)
  }
  scene.add(water(world))
  const car = carObject()
  scene.add(car)
  return { scene, roots, surface, sun, fill, backdrop, car, footprint, mesh }
}
