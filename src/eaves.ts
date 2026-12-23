import * as THREE from 'three'
import type { World } from './scene.ts'

type Edge = { a: THREE.Vector3; b: THREE.Vector3; normal: THREE.Vector3; roof: THREE.Vector3 }

// Extend only complete, unambiguous roof outlines. Dimensions and colours of
// the verge tiles, timber soffit and folded zinc edge are inferred.
export function eaves({ triangles, roofFloats, ids, field, roads }: World): THREE.Object3D {
  const routes = roads.filter(r => ['secondary', 'tertiary', 'residential'].includes(r.highway)).flatMap(r => r.points)
  const candidates = []
  for (let first = 0, end; first < roofFloats; first = end) {
    const id = ids[first / 9]
    end = first + 9
    while (end < roofFloats && ids[end / 9] === id) end += 9
    const box = new THREE.Box3()
    const vertices: THREE.Vector3[] = []
    for (let i = first; i < end; i += 3) {
      const point = new THREE.Vector3().fromArray(triangles,i)
      box.expandByPoint(point)
      vertices.push(point)
    }
    // Leave all buildings with existing Kirchplatz or Hauptstraße trim alone,
    // including the church and buildings straddling a detailed zone.
    const distance = Math.hypot(THREE.MathUtils.clamp(0,box.min.x,box.max.x), THREE.MathUtils.clamp(0,box.min.z,box.max.z))
    if (distance < 72 || (box.min.x < -7 && box.max.x > -49 && box.min.z < 99 && box.max.z > 65)) continue
    if (box.max.y - box.min.y < 1.1) continue

    // Adjacent triangles traverse each internal seam in opposite directions.
    // Keep only exposed edges, retaining the actual pitch for the overhang.
    const boundary = new Map<string,Edge>()
    for (let i = 0; i < vertices.length; i += 3) {
      const roof = THREE.Triangle.getNormal(vertices[i],vertices[i+1],vertices[i+2],new THREE.Vector3())
      for (let j = 0; j < 3; j++) {
        const a = vertices[i+j], b = vertices[i+(j+1)%3]
        const start = a.toArray().join(','), finish = b.toArray().join(',')
        if (boundary.delete(finish+'|'+start)) continue
        const normal = new THREE.Vector3(a.z-b.z,0,b.x-a.x).normalize()
        boundary.set(start+'|'+finish,{ a,b,normal,roof })
      }
    }
    const edges = Array.from(boundary.values())
    if (edges.length < 4 || edges.length > 14 || edges.some(e => e.roof.y < .45 || e.a.distanceTo(e.b) < .6)) continue
    const corners: THREE.Vector3[][] = []
    let nearest = Infinity
    for (const edge of edges) {
      const { a, b, normal, roof } = edge
      const previous = edges.find(e => e.b.equals(a))
      if (!previous || !edges.some(e => e.a.equals(b)) || previous.normal.dot(normal) < -.45) break
      if (a.y - field.sample(a.x,a.z) < 2.3) break
      // Both edges terminate at the same mitred corner. Use both pitch
      // planes at a hip and reject a malformed outline if they disagree.
      const offset = normal.clone().add(previous.normal).multiplyScalar(.31/(1+previous.normal.dot(normal)))
      const rise = -offset.dot(roof)/roof.y
      const other = -offset.dot(previous.roof)/previous.roof.y
      if (Math.abs(rise-other) > .14) break
      offset.y = (rise + other) / 2
      const outer = a.clone().add(offset)
      corners.push([a, outer, outer.clone().setY(outer.y-.055), outer.clone().setY(outer.y-.17), a.clone().setY(a.y-.17)])
      const mx = (a.x+b.x)/2, mz = (a.z+b.z)/2
      for (const [x,,z] of routes) {
        const dx = x-mx, dz = z-mz
        if (dx*normal.x+dz*normal.z > 0) nearest = Math.min(nearest,dx*dx+dz*dz)
      }
    }
    if (corners.length !== edges.length || nearest > 15*15) continue
    candidates.push({ edges, corners, score: Math.sqrt(nearest) + .038*distance })
  }

  // Prioritise buildings on the main roads, keeping whole outlines together.
  const positions: number[] = [], colors: number[] = [], indices: number[] = []
  const color = new THREE.Color()
  for (const { edges, corners } of candidates.sort((a,b) => a.score-b.score)) {
    if (indices.length/3 + 8*edges.length > 4480) continue
    for (let i = 0; i < edges.length; i++) {
      const edge = edges[i]
      const a = corners[i], b = corners[edges.findIndex(e => e.a.equals(edge.b))]
      const gutter = Math.abs(edge.b.y-edge.a.y) < .12
      const finish = [0x86462f, 0x9b5438, gutter ? 0x827d72 : 0x563829, 0x493426]
      for (let j = 0; j < 4; j++) {
        const k = positions.length/3
        color.setHex(finish[j])
        for (const v of [a[j],a[j+1],b[j+1],b[j]]) {
          positions.push(v.x,v.y,v.z)
          colors.push(color.r,color.g,color.b)
        }
        indices.push(k,k+1,k+2,k,k+2,k+3)
      }
    }
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position',new THREE.Float32BufferAttribute(positions,3))
  geo.setAttribute('color',new THREE.Float32BufferAttribute(colors,3))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  const mesh = new THREE.Mesh(geo,new THREE.MeshStandardMaterial({vertexColors:true, roughness:.82}))
  mesh.castShadow = mesh.receiveShadow = true
  mesh.name = 'Roadside eaves'
  return mesh
}
