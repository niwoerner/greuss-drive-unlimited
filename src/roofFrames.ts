import * as THREE from 'three'

// Millimetre rounding in LoD2 changes each triangle's pitch slightly. A
// tiny rotation of the UV frame at village coordinates can skip several
// tile courses. Project a pitch in the frame of its largest facet, without
// moving vertices or modifying the normals used for light and shadow.
export function roofFrames(geo: THREE.BufferGeometry, ids: Uint16Array, count: number) {
  const pos = geo.getAttribute('position'), normal = geo.getAttribute('normal')
  const frames = new Uint32Array(count)
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3()
  for (let first = 0, end; first < count; first = end) {
    const faces = []
    end = first
    while (end < count && ids[first] === ids[end]) {
      const i = end*3
      a.fromBufferAttribute(pos,i)
      b.fromBufferAttribute(pos,i+1).sub(a)
      c.fromBufferAttribute(pos,i+2).sub(a)
      faces.push({ i, area: b.cross(c).lengthSq() })
      end++
    }
    const planes: number[] = []
    for (const { i } of faces.sort((u,v) => v.area-u.area)) {
      frames[i/3] = i
      a.fromBufferAttribute(normal,i)
      if (Math.hypot(a.x,a.z) < .12) continue
      // At most one degree of pitch error, and never across a ridge.
      const match = planes.find(j => a.dot(b.fromBufferAttribute(normal,j)) > .99985)
      if (match === undefined) planes.push(i)
      else frames[i/3] = match
    }
  }
  return frames
}
