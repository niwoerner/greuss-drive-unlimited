import * as THREE from 'three'
import type { World } from './scene.ts'

type Lamp = { point: THREE.Vector3; count: number }
type Screen = [x: number, z: number, dx: number, dz: number, top: number]

// Mark only the glass portions of each existing merged batch. Collect centres
// from the actual diffuser vertices, so moving a post also moves its light.
function markGlass(mesh: THREE.Mesh, tint: number, lamps: Lamp[], sun: THREE.Vector3) {
  const pos = mesh.geometry.getAttribute('position'), color = mesh.geometry.getAttribute('color')
  const mask = new Uint8Array(pos.count), glass = new THREE.Color(tint)
  const point = new THREE.Vector3(), sample = new THREE.Color()
  for (let i = 0; i < pos.count; i++) {
    sample.fromBufferAttribute(color, i)
    if (Math.abs(sample.r - glass.r) + Math.abs(sample.g - glass.g) + Math.abs(sample.b - glass.b) > 1e-5) continue
    mask[i] = 1
    point.fromBufferAttribute(pos, i)
    const lamp = lamps.find(l => l.point.distanceToSquared(point) < 1)
    if (lamp) lamp.point.lerp(point, 1 / ++lamp.count)
    else lamps.push({ point: point.clone(), count: 1 })
  }
  mesh.geometry.setAttribute('lampGlass', new THREE.BufferAttribute(mask, 1))
  const material = mesh.material as THREE.MeshStandardMaterial
  const prepare = material.onBeforeCompile, key = material.customProgramCacheKey()
  material.customProgramCacheKey = () => key + ':lamp-glass'
  material.onBeforeCompile = function (shader, renderer) {
    prepare.call(this, shader, renderer)
    shader.uniforms.streetSun = { value: sun }
    shader.vertexShader = 'attribute float lampGlass; varying float vGlass;\n' + shader.vertexShader
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n vGlass = lampGlass;')
    shader.fragmentShader = 'uniform vec3 streetSun; varying float vGlass;\n' + shader.fragmentShader
      .replace('#include <emissivemap_fragment>', `
        #include <emissivemap_fragment>
        totalEmissiveRadiance += vec3(7.5,4.35,1.9) * vGlass * (1.-smoothstep(-.06,.075,streetSun.y));
      `)
  }
}

// Vertical silhouettes of LoD2 walls and the church retaining walls. Screen
// the pools against these once, without an extra shadow map or scene light.
function screens(world: World, retaining: THREE.Mesh) {
  const walls: Screen[] = []
  function add(points: ArrayLike<number>, first: number, solid: boolean) {
    for (let i = first; i < points.length; i += 9) {
      let longest = 0, index = i
      for (let j = 0; j < 3; j++) {
        const a = i + j * 3, b = i + ((j + 1) % 3) * 3
        const d = (points[b] - points[a]) ** 2 + (points[b+2] - points[a+2]) ** 2
        if (d > longest) { longest = d; index = a }
      }
      const next = index === i + 6 ? i : index + 3
      if (longest > .01) walls.push([points[index], points[index + 2], points[next] - points[index],
        points[next + 2] - points[index + 2], solid ? Infinity : Math.max(points[i+1], points[i+4], points[i+7])])
    }
  }
  // A beam clearing an eave still hits the roof. Keep building interiors
  // dark, but allow a beam to clear an open retaining wall.
  add(world.triangles, world.roofFloats, true)
  add(retaining.geometry.getAttribute('position').array, 0, false)
  return walls
}

function lampField(world: World, walls: Screen[], lamps: Lamp[]) {
  const { field } = world
  const { cols, rows, x0, z0 } = field.info
  const pixels = new Uint8Array(cols * rows * 4)
  const { clamp, smoothstep } = THREE.MathUtils
  for (const { point: { x, y, z } } of lamps) {
    const height = y - field.sample(x, z), reach = Math.min(16, 2.45 * height)
    // Point the broader axis down the street and bias the throw away from
    // the house side. Use the same OSM centreline that paints the asphalt.
    let nx = 0, nz = 0, nearest = Infinity
    for (const { highway, points } of world.roads) {
      if (['path','footway','track','steps'].includes(highway)) continue
      for (let i = 1; i < points.length; i++) {
        const a = points[i-1], b = points[i], dx = b[0] - a[0], dz = b[2] - a[2]
        const t = clamp(((x-a[0])*dx + (z-a[2])*dz) / (dx*dx + dz*dz || 1), 0, 1)
        const u = a[0] + t*dx - x, v = a[2] + t*dz - z, d = u*u + v*v
        if (d > 0 && d < nearest) {
          nearest = d
          nx = u / Math.sqrt(d)
          nz = v / Math.sqrt(d)
        }
      }
    }
    const local = walls.filter(([a,b,dx,dz]) => {
      const t = clamp(((x-a)*dx + (z-b)*dz)/(dx*dx + dz*dz), 0, 1)
      return (x-a-t*dx)**2 + (z-b-t*dz)**2 < reach*reach
    })
    for (let r = Math.max(0, Math.ceil(z-z0-reach)); r <= Math.min(rows-1,z-z0+reach); r++) {
      for (let c = Math.max(0, Math.ceil(x-x0-reach)); c <= Math.min(cols-1,x-x0+reach); c++) {
        const dx = x0+c-x, dz = z0+r-z, d = Math.hypot(dx,dz)
        if (d >= reach) continue
        const up = y - field.at(c,r)
        if (up <= 0) continue
        const blocked = local.some(([a,b,u,v,top]) => {
          const det = dx*v - dz*u
          if (Math.abs(det) < 1e-6) return false
          const t = ((a-x)*v - (b-z)*u) / det, s = ((a-x)*dz - (b-z)*dx) / det
          return t > 0 && t < 1 && s >= 0 && s <= 1 && y - t*up <= top
        })
        if (blocked) continue
        const across = (dx*nx + dz*nz)/height - .38, along = (dx*nz - dz*nx)/height
        const falloff = Math.exp(-1.32*across*across - .43*along*along) * (1 - smoothstep(d,.64*reach,reach))
        const strength = falloff * height * height / (up*up + .63*d*d)
        // Premultiplied direction and source height allow a wall to receive
        // warm light only where its outward side faces the nearest fixture.
        const k = (r*cols+c)*4, power = Math.min(255, Math.round(245*strength))
        if (power <= pixels[k]) continue
        pixels[k] = power
        pixels[k+1] = Math.round((.5 - dx/32)*power)
        pixels[k+2] = Math.round((.5 - dz/32)*power)
        pixels[k+3] = Math.round(clamp((y+5)/48, 0, 1)*power)
      }
    }
  }
  const map = new THREE.DataTexture(pixels, cols, rows, THREE.RGBAFormat)
  map.magFilter = THREE.LinearFilter
  map.minFilter = THREE.LinearMipmapLinearFilter
  map.generateMipmaps = true
  map.needsUpdate = true
  return map
}

// Restrained scattering at each diffuser. Depth-test billboards against the
// existing scene, including the car. Hide the batch completely in daylight.
function glow(lamps: Lamp[], sun: THREE.Vector3) {
  const pos: number[] = [], offsets: number[] = [], indices: number[] = []
  for (const { point } of lamps) {
    const i = pos.length / 3
    for (let j = 0; j < 4; j++) pos.push(point.x, point.y, point.z)
    offsets.push(-1,-1, 1,-1, 1,1, -1,1)
    indices.push(i,i+1,i+2, i,i+2,i+3)
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos,3))
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(offsets,2))
  geo.setIndex(indices)
  const material = new THREE.ShaderMaterial({
    uniforms: { sun: { value: sun } },
    transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
    vertexShader: `
      varying vec2 offset;
      varying float emission;
      void main() {
        vec4 p = modelViewMatrix * vec4(position, 1.);
        emission = smoothstep(-.17,.085,normalize(position-cameraPosition).y);
        p.xy += uv * 1.18;
        p.z += .13;
        offset = uv;
        gl_Position = projectionMatrix * p;
      }`,
    fragmentShader: `
      varying vec2 offset;
      varying float emission;
      uniform vec3 sun;
      void main() {
        float r = length(offset);
        float strength = emission * exp(-4.55*r) * (1.-smoothstep(.5,1.,r));
        gl_FragColor = vec4(.47,.205,.065,strength*(1.-smoothstep(-.06,.075,sun.y)));
      }`
  })
  const batch = new THREE.Mesh(geo,material)
  batch.name = 'streetlamp glow'
  return batch
}

export function streetLighting(world: World, sun: THREE.Vector3, receivers: THREE.Object3D[],
                               posts: THREE.Mesh, details: THREE.Mesh, grounds: THREE.Group) {
  const lamps: Lamp[] = []
  markGlass(posts, 0xeee9d9, lamps, sun)
  markGlass(details, 0xeeeede, lamps, sun)
  markGlass(grounds.getObjectByName('church-grounds-metal') as THREE.Mesh, 0xd8d4c4, lamps, sun)
  const walls = screens(world, grounds.getObjectByName('church-grounds-walls') as THREE.Mesh)
  const map = lampField(world, walls, lamps)
  const { x0, z0, cols, rows } = world.field.info
  const materials = new Set<THREE.MeshStandardMaterial>()
  for (const obj of [...receivers, posts, details, grounds]) obj.traverse(item => {
    if (item instanceof THREE.Mesh && item.material instanceof THREE.MeshStandardMaterial)
      materials.add(item.material)
  })
  for (const material of materials) {
    const prepare = material.onBeforeCompile, key = material.customProgramCacheKey()
    material.customProgramCacheKey = () => key + ':streetlight'
    material.onBeforeCompile = function (shader, renderer) {
      prepare.call(this, shader, renderer)
      shader.uniforms.poolSun = { value: sun }
      shader.uniforms.poolMap = { value: map }
      shader.uniforms.poolGrid = { value: new THREE.Vector4(x0 - .5, z0 - .5, cols, rows) }
      shader.vertexShader = 'varying vec3 vPool;\n' + shader.vertexShader
        .replace('#include <begin_vertex>', '#include <begin_vertex>\n vPool = (modelMatrix * vec4(position,1.)).xyz;')
      // Add after skylight occlusion, before car contact and material diffuse shading.
      shader.fragmentShader = 'uniform vec3 poolSun; uniform sampler2D poolMap; uniform vec4 poolGrid; varying vec3 vPool;\n' + shader.fragmentShader
        .replace('#include <lights_fragment_end>', `
          if (poolSun.y < .075) {
            vec3 nPool = normal * mat3(viewMatrix);
            vec2 point = vPool.xz + .54*nPool.xz;
            vec4 source = texture2D(poolMap, (point-poolGrid.xy)/poolGrid.zw);
            if (source.r > .02) {
              vec3 pose = source.gba/source.r;
              vec2 toLamp = (pose.xy-.5)*32.;
              float above = pose.z*48. - 5. - vPool.y;
              // Broad cutoff below the horizontal. A nearby wall catches light
              // higher up than a facade on the far side of the road.
              float low = smoothstep(-.32, .62 + .76*length(toLamp), above);
              vec3 lightDir = normalize(vec3(toLamp.x,max(.01,above),toLamp.y));
              float incidence = max(dot(nPool,lightDir),0.);
              float pool = source.r * (1.-smoothstep(-.06,.075,poolSun.y));
              float spread = .77 + .55*max(0.,nPool.y);
              irradiance += vec3(3.85,2.24,1.17) * pool * low * spread * (.1 + .9*incidence);
            }
          }
          #include <lights_fragment_end>
        `)
    }
  }
  return glow(lamps,sun)
}
