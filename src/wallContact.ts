import type { World } from './scene.ts'

// Complete the two-channel frontage texture with a signed distance to the
// nearest wall and local occlusion. Keep the CPU road and grip masks intact.
export function wallContact(world: World, streets: Uint8Array, frontage: Uint8Array) {
  const { field, triangles: p, roofFloats } = world
  const { x0, z0, cols, rows } = field.info
  const width = 2*cols, height = 2*rows
  const out = new Uint8Array(width*height*4)
  // Project roof pitches onto the street grid to distinguish the inside of
  // a wall. Interpolating signed distances preserves a sharp diagonal seam
  // even where a long wall passes halfway between two rows of samples.
  const cover = new Uint8Array(width*height)
  for (let i = 0; i < roofFloats; i += 9) {
    const x = 2*(p[i]-x0), z = 2*(p[i+2]-z0)
    const ax = 2*(p[i+3]-p[i]), az = 2*(p[i+5]-p[i+2])
    const bx = 2*(p[i+6]-p[i]), bz = 2*(p[i+8]-p[i+2])
    const det = ax*bz - az*bx
    if (Math.abs(det) < 1e-6) continue
    const left = Math.max(0, Math.ceil(x+Math.min(0,ax,bx)))
    const right = Math.min(width-1, x+Math.max(0,ax,bx))
    const top = Math.max(0, Math.ceil(z+Math.min(0,az,bz)))
    const bottom = Math.min(height-1, z+Math.max(0,az,bz))
    for (let r = top; r <= bottom; r++) for (let c = left; c <= right; c++) {
      const u = ((c-x)*bz-(r-z)*bx)/det, v = ((r-z)*ax-(c-x)*az)/det
      if (u < 0 || v < 0 || u+v > 1) continue
      const clearance = p[i+1]*(1-u-v)+p[i+4]*u+p[i+7]*v-field.sample(x0+c*.5,z0+r*.5)
      const k = r*width+c
      cover[k] = Math.max(cover[k], Math.min(255, Math.round(32*clearance)))
    }
  }

  // Local hemisphere blocked by masonry within two metres. Recessed entries
  // see two or three walls, an exposed corner much less than a straight run.
  // Leave the longer-range horizon to the compiled skylight.
  const offsets = [1,-1,width,-width,width+1,width-1,1-width,-1-width]
  for (let k = 0; k < cover.length; k++) {
    out[k*4] = frontage[k*2]
    out[k*4+1] = frontage[k*2+1]
    const distance = streets[k*4+1]
    out[k*4+2] = 128 + (cover[k] ? -1 : 1)*Math.min(127,4*distance)
    if (distance > 36 || k%width < 4 || k%width >= width-4 || k < 4*width || k >= cover.length-4*width) continue
    let blocked = 0
    for (const offset of offsets) {
      const near = Math.min(1, cover[k+offset]/96)
      const mid = Math.min(1, cover[k+2*offset]/128)
      const far = Math.min(1, cover[k+3*offset]/160)
      blocked += Math.max(near, .70*mid, .35*far)
    }
    out[k*4+3] = Math.round(255*blocked/8)
  }
  return out
}
