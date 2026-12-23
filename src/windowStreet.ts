import * as THREE from 'three'

// Coarse mirror scene for the outlying windows. Keep six nearby facing
// walls per building and compass quadrant. Each span uses its real plane,
// width and gable height, with inferred window spacing in the reflection.
export function windowStreet(geo: THREE.BufferGeometry, count: number,
                             fronts: { i: number, left: number, base: number }[], localIds?: Uint16Array) {
  const pos = geo.getAttribute('position'), normal = geo.getAttribute('normal')
  const face = geo.getAttribute('facade'), profile = geo.getAttribute('profile')
  const spans = fronts.map(({i,left,base}) => {
    const x = pos.getX(left), z = pos.getZ(left)
    const nx = normal.getX(i), nz = normal.getZ(i), width = face.getX(i)
    return { x, z, nx, nz, base, width, mx:x+nz*width*.5, mz:z-nx*width*.5,
      height:face.getY(i), apex:profile.getX(i), rise:profile.getY(i), id:localIds?.[i/3] ?? face.getW(i)-1 }
  }).filter(w => w.width > 2 && w.height > 1.8)
  const cells = new Map<number, typeof spans>()
  const key = (x: number, z: number) => Math.floor(x/34)*1024+Math.floor(z/34)
  for (const w of spans) {
    const cell = key(w.mx,w.mz)
    if (!cells.has(cell)) cells.set(cell,[])
    cells.get(cell)!.push(w)
  }
  const data = new Float32Array(count*4*6*8)
  const filled = new Uint8Array(count*4)
  // Use the widest receiver where several wings face the same direction.
  for (const w of spans.sort((a,b) => b.width-a.width)) {
    const sector = Math.abs(w.nx)>Math.abs(w.nz) ? (w.nx>0 ? 0 : 1) : (w.nz>0 ? 2 : 3)
    const row = w.id*4 + sector
    if (filled[row]) continue
    filled[row] = 1
    const candidates = []
    const cell = key(w.mx,w.mz)
    for (let x=-1; x<=1; x++) for (let z=-1; z<=1; z++) {
      for (const q of cells.get(cell+1024*x+z) ?? []) {
        const dx = q.mx-w.mx, dz = q.mz-w.mz, d = dx*dx+dz*dz
        if (d>34*34 || q.id===w.id || dx*w.nx+dz*w.nz<1 || dx*q.nx+dz*q.nz>-.5) continue
        candidates.push({ q, d })
      }
    }
    const nearest = candidates.sort((a,b) => a.d-b.d).slice(0,6)
    for (const [k,{q}] of nearest.entries()) {
      data.set([q.x,q.z,q.nx,q.nz,q.width,q.base,q.height,q.apex>0?q.rise:0],(row*6+k)*8)
    }
  }
  const texture = new THREE.DataTexture(data,48,count,THREE.RGBAFormat,THREE.FloatType)
  texture.needsUpdate = true
  return texture
}
