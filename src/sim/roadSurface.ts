import type { Car } from './car.ts'

export type RoadSurface = (x: number, z: number) => number

// Approximate dry grip from the same half-metre distance field as the
// street material. A value of one means dry asphalt. No new map data.
export function roadSurface(origin: { x0: number, z0: number, cols: number, rows: number },
                            grid: Uint8Array, frontage: Uint8Array) {
  const { x0, z0, cols, rows } = origin
  const stride = 2*cols
  function at(i: number) {
    const k = i*4
    if (grid[k] <= 80) return 1
    if (grid[k] < 108 || frontage[2*i+1] >= 128 || grid[k+3] <= 80) return .84
    if (grid[k+2] <= 80) return .70
    return .57
  }
  const sample: RoadSurface = (x,z) => {
    const u = (x-x0)*2, v = (z-z0)*2
    const a = Math.floor(u), b = Math.floor(v)
    if (a<0 || b<0 || a>=stride-1 || b>=rows*2-1) return .57
    const i = b*stride+a, du = u-a, dv = v-b
    let grip = (at(i)*(1-du)+at(i+1)*du)*(1-dv)
      + (at(i+stride)*(1-du)+at(i+stride+1)*du)*dv
    // Kirchplatz sett course limits from the paving shader.
    const dx = x-22.098, dz = z+33.557
    const s = -.946*dx + .324*dz, t = .324*dx + .946*dz
    if (s>2.6 && s<54 && Math.abs(t)<6) grip = Math.min(grip,.89)
    return grip
  }
  return Object.assign(sample, { grid, frontage })
}

// Average over the four contact patches to avoid snapping between grip
// levels as one side of the car crosses the verge.
export function tyreGrip(car: Car, sample: RoadSurface, front: number, rear: number) {
  const c = Math.cos(car.heading), s = Math.sin(car.heading)
  const dx = .79*c, dz = .79*s
  const fx = car.x+front*s, fz = car.z-front*c
  const rx = car.x-rear*s, rz = car.z+rear*c
  return .25 * (sample(fx+dx,fz+dz) + sample(fx-dx,fz-dz) + sample(rx+dx,rz+dz) + sample(rx-dx,rz-dz))
}
