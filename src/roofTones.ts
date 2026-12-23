import * as THREE from 'three'
import type { World } from './scene.ts'

// Estimate one material per shell. The aerial includes shadows, reflections
// and trees, so use median chroma to select a finish, never bake its lighting
// into the rendered pitch. Sparse samples leave the existing paint unchanged.
export function roofTones(world: World) {
  const photo = world.orthophoto.image as HTMLImageElement
  const canvas = document.createElement('canvas')
  canvas.width = photo.width
  canvas.height = photo.height
  const ctx = canvas.getContext('2d')!
  ctx.drawImage(photo,0,0)
  const pixels = ctx.getImageData(0,0,photo.width,photo.height).data
  const { x0, z0, rows, cols } = world.field.info
  const samples = Array.from({length:world.manifest.buildings.count}, () => [] as number[])
  const p = world.triangles
  for (let i = 0; i < world.roofFloats; i += 9) {
    const x = p[i]-x0-.5, z = p[i+2]-z0-.5
    const ax = p[i+3]-p[i], az = p[i+5]-p[i+2]
    const bx = p[i+6]-p[i], bz = p[i+8]-p[i+2]
    const det = ax*bz-bx*az
    if (Math.abs(det) < .01) continue
    const left = Math.max(0, Math.ceil(x+Math.min(0,ax,bx)))
    const right = Math.min(cols-2, x+Math.max(0,ax,bx))
    const top = Math.max(0, Math.ceil(z+Math.min(0,az,bz)))
    const bottom = Math.min(rows-2, z+Math.max(0,az,bz))
    for (let r = top; r <= bottom; r++) for (let c = left; c <= right; c++) {
      const u = ((c-x)*bz-(r-z)*bx)/det, v = ((r-z)*ax-(c-x)*az)/det
      // Reject the margins most susceptible to parallax and leafy overhang.
      if (Math.min(u,v,1-u-v) < .04) continue
      const col = Math.floor((c+1)*photo.width/cols), row = Math.floor((r+1)*photo.height/rows)
      const k = 4*(row*photo.width+col)
      const red = pixels[k], green = pixels[k+1], blue = pixels[k+2]
      if (green<42 || green>216 || (green>red+6 && green>blue+6)) continue
      samples[world.ids[i/9]].push((red-green)/(red+green))
    }
  }
  const grey = new THREE.Color(0x505054)
  const aged = new THREE.Color(0x735145)
  const red = new THREE.Color(0xae5534)
  return samples.map(values => {
    if (values.length < 12) return
    values.sort((a,b) => a-b)
    const median = values[Math.floor(values.length/2)]
    const warmth = THREE.MathUtils.smoothstep(median,-.045,.079)
    const fired = THREE.MathUtils.smoothstep(median,.05,.17)
    return grey.clone().lerp(aged,warmth).lerp(red,fired)
  })
}
