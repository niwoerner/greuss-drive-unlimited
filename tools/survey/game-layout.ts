// Browser-side diagnostic. Build temporary CPU geometry in an isolated page.
// Import the existing material and read the uniforms it would send to Three.
import * as THREE from 'three'
import { buildingMaterial } from '../../src/buildingMaterial'
import { loadWorld, readOrthophoto } from '../../src/scene'
import type { MaterialWall } from './qa-layout'

export async function inspectMaterial() {
  const world = await loadWorld('/world')
  const ids = (await (await fetch('/world/buildings.json')).json() as {id: string}[]).map(b => b.id)
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.BufferAttribute(world.triangles, 3))
  geometry.computeVertexNormals()
  geometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(world.triangles.length), 3))
  const { material } = buildingMaterial(geometry, world, readOrthophoto(world), new THREE.Vector3(0, 1, 0))
  const uniforms: Record<string, THREE.IUniform> = {}
  // No GL context needed. This material only installs uniforms and edits shader strings.
  material.onBeforeCompile({ uniforms, vertexShader: '', fragmentShader: '' } as Parameters<typeof material.onBeforeCompile>[0],
    {} as THREE.WebGLRenderer)
  const cuts = uniforms.openings.value.image.data as Float32Array
  const p = geometry.getAttribute('position'), n = geometry.getAttribute('normal')
  const local = geometry.getAttribute('surface'), face = geometry.getAttribute('facade')
  const profile = geometry.getAttribute('profile'), grid = geometry.getAttribute('layoutGrid')
  const walls = new Map<string, MaterialWall>()
  for (let i = world.roofFloats / 3; i < p.count; i++) {
    const index = face.getW(i)
    // The church is separate geometry, not a mask on this material.
    if (index === -1 || local.getX(i) > 0.0001 || face.getX(i) < 0.1) continue
    const id = ids[world.ids[Math.floor(i / 3)]]
    const x = p.getX(i), z = p.getZ(i), width = face.getX(i)
    const end = [x + width * n.getZ(i), z - width * n.getX(i)]
    const key = id + ':' + [x, z, ...end].map(v => v.toFixed(2)).join(',')
    if (walls.has(key)) continue
    const offset = (-index - 2) * 128
    walls.set(key, {
      id, start: [x,z], end, index, width, eave: face.getY(i), ridge: face.getZ(i),
      base: p.getY(i) - local.getY(i), slope: local.getZ(i),
      grid: [grid.getX(i), grid.getY(i), grid.getZ(i), grid.getW(i)],
      profile: [profile.getX(i), profile.getY(i), profile.getZ(i), profile.getW(i)],
      ...(index < -1 ? { cuts: Array.from(cuts.subarray(offset, offset + 128)) } : {})
    })
  }
  return { worldHash: world.manifest.worldHash as string, walls: [...walls.values()] }
}
