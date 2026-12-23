import * as THREE from 'three'

// Cull contiguous spans in the indexed heightfield without splitting the
// terrain into separate draw calls. Preserve source order and exact triangles.
export function terrainVisibility(geometry: THREE.BufferGeometry) {
  const full = geometry.index!
  const positions = geometry.getAttribute('position')
  const visible = new THREE.BufferAttribute(new Uint32Array(full.count),1)
  visible.setUsage(THREE.DynamicDrawUsage)
  const spans: { box: THREE.Box3, start: number, end: number }[] = []
  const point = new THREE.Vector3()
  for (let start=0; start<full.count;) {
    let end = Math.min(full.count,start+6*64)
    const box = new THREE.Box3()
    for (let i=start; i<end; i++) {
      point.fromBufferAttribute(positions,full.getX(i))
      // Each pair of triangles starts at its northwest corner. End the
      // span before a new row, or its box can stretch across the village.
      if (i > start && i % 6 === 0 && point.x < box.min.x - .05) {
        end = i
        break
      }
      box.expandByPoint(point)
    }
    spans.push({ box: box.expandByScalar(.05), start, end })
    start = end
  }
  const matrix = new THREE.Matrix4()
  const frustum = new THREE.Frustum()
  return (camera: THREE.Camera) => {
    camera.updateMatrixWorld()
    matrix.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse)
    frustum.setFromProjectionMatrix(matrix)
    let count = 0
    for (const {box,start,end} of spans) {
      if (!frustum.intersectsBox(box)) continue
      visible.array.set(full.array.subarray(start,end),count)
      count += end-start
    }
    geometry.setIndex(visible)
    geometry.setDrawRange(0,count)
    // Three interprets a dirty attribute with no ranges as a full upload.
    // The upward cube face often sees no ground at all.
    if (!count) return
    visible.clearUpdateRanges()
    visible.addUpdateRange(0,count)
    visible.needsUpdate = true
  }
}
