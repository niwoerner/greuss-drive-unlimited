import { step, type Car } from './car.ts'
import type { Heightfield } from '../world/heightfield.ts'

// Driver and obstacle geometry are in metres in the game XZ plane. The box
// encloses the 4.28 m coupé, including mirrors and a few cm of clearance.
export const halfWidth = 1.04, halfLength = 2.18
type Footprint = { footprint: number[][], low?: boolean }
type Hit = { time: number, nx: number, nz: number }
const cell = 12

// Sweep a box against a line segment. The two box axes and the segment normal
// are the separating axes. Clip the movement interval against all three.
function sweepEdge(ax: number, az: number, bx: number, bz: number, dx: number, dz: number,
                   c: number, s: number, width: number, length: number, hit: Hit) {
  let enter = -Infinity, exit = hit.time, nx = 0, nz = 0
  function overlap(x: number, z: number, extent: number) {
    const a = ax*x + az*z, b = bx*x + bz*z
    const lo = Math.min(a,b) - extent, hi = Math.max(a,b) + extent
    const speed = dx*x + dz*z
    if (Math.abs(speed) < 1e-10) return lo <= 0 && hi >= 0
    const near = (speed > 0 ? lo : hi) / speed
    if (near > enter) {
      enter = near
      nx = -Math.sign(speed)*x
      nz = -Math.sign(speed)*z
    }
    exit = Math.min(exit, (speed > 0 ? hi : lo) / speed)
    return enter <= exit && exit >= 0
  }
  if (!overlap(c,s,width) || !overlap(-s,c,length)) return
  const size = Math.hypot(bx-ax,bz-az)
  if (size === 0) return
  const x = (bz-az)/size, z = (ax-bx)/size
  if (!overlap(x,z,width*Math.abs(c*x+s*z) + length*Math.abs(c*z-s*x))) return
  if (enter < hit.time) {
    hit.time = Math.max(0, enter)
    hit.nx = nx
    hit.nz = nz
  }
}

export function obstacles(solids: Footprint[]) {
  // Index whole rings, including their interiors for spawn checks. A query
  // starts within 8 m of every possible hit (7 m chase arm or one 120 Hz step).
  const grid = new Map<string, number[][][]>()
  const low = new Set<number[][]>()
  for (const { footprint, low: ignoreCamera } of solids) {
    if (ignoreCamera) low.add(footprint)
    const xs = footprint.map(p => p[0]), zs = footprint.map(p => p[1])
    const x1 = Math.floor((Math.max(...xs)+8)/cell), z1 = Math.floor((Math.max(...zs)+8)/cell)
    for (let x = Math.floor((Math.min(...xs)-8)/cell); x <= x1; x++) {
      for (let z = Math.floor((Math.min(...zs)-8)/cell); z <= z1; z++) {
        const key = x + ',' + z
        const rings = grid.get(key) ?? []
        rings.push(footprint)
        grid.set(key, rings)
      }
    }
  }

  function sweep(x: number, z: number, heading: number, dx = 0, dz = 0, w = halfWidth, l = halfLength, camera = false) {
    const hit = { time: 1, nx: 0, nz: 0 }
    const rings = grid.get(Math.floor(x/cell) + ',' + Math.floor(z/cell))
    if (!rings) return hit
    const c = Math.cos(heading), s = Math.sin(heading)
    const reach = Math.hypot(w,l) + Math.hypot(dx,dz)
    for (const ring of rings) {
      if (camera && low.has(ring)) continue
      let inside = false
      for (let i = 0, j = ring.length-1; i < ring.length; j = i++) {
        const ax = ring[j][0]-x, az = ring[j][1]-z, bx = ring[i][0]-x, bz = ring[i][1]-z
        if ((az > 0) !== (bz > 0) && ax - az*(bx-ax)/(bz-az) > 0) inside = !inside
        if (Math.min(ax,bx) > reach || Math.max(ax,bx) < -reach ||
            Math.min(az,bz) > reach || Math.max(az,bz) < -reach) continue
        sweepEdge(ax,az,bx,bz,dx,dz,c,s,w,l,hit)
        if (!hit.time) return hit
      }
      if (inside) return { time: 0, nx: 0, nz: 0 }
    }
    return hit
  }

  function blocked(x: number, z: number, heading: number, margin = 0) {
    return sweep(x,z,heading,0,0,halfWidth+margin,halfLength+margin).time === 0
  }

  let contacts = 0
  function resolve(car: Car, field: Heightfield, x: number, z: number, heading: number) {
    // Limit rotation at a wall, then sweep the translation. A second sweep
    // permits glancing slides but stops at a second wall in a corner.
    if (car.heading !== heading && blocked(x,z,car.heading)) {
      car.heading = heading
      car.r = 0
      // At parking speeds the bicycle model generates lateral velocity
      // from yaw. If the car cannot pivot or slide, suppress this component
      // using the same speed blend as stepCar. Leave outward motion free.
      const dynamic = Math.max(0, Math.min(1, (Math.abs(car.u)-1.5)/2.5))
      if (dynamic < 1 && blocked(car.x,car.z,heading)) car.v *= dynamic
      const c = Math.cos(heading), s = Math.sin(heading)
      car.x = x + (car.u*s + car.v*c)*step
      car.z = z + (car.v*s - car.u*c)*step
      car.y = field.sample(car.x,car.z)
    }
    let dx = car.x-x, dz = car.z-z
    for (let pass = 0; pass < 2; pass++) {
      const { time, nx, nz } = sweep(x,z,car.heading,dx,dz)
      if (time === 1) {
        if (!pass) return
        x += dx
        z += dz
        break
      }
      contacts++
      const into = dx*nx + dz*nz
      const t = Math.max(0, time - .001 / Math.max(.001, -into))
      x += t*dx
      z += t*dz
      const s = Math.sin(car.heading), c = Math.cos(car.heading)
      const forward = nx*s - nz*c, right = nx*c + nz*s
      const normal = Math.min(0, car.u*forward + car.v*right)
      // Ignore pressure from a held accelerator and keep the strongest
      // impulse across the two sweeps and adjacent corner contacts.
      if (normal < -1 && (!car.impact || car.ticks - car.impact.tick > 12 || -normal > car.impact.speed)) {
        car.impact = { tick: car.ticks, speed: -normal, forward, right }
      }
      // Inelastic normal impulse and dry sliding friction. Limit scrub to a
      // fraction of the incoming normal speed, never reverse the slide. Apply
      // it to the rest of this tick too, before sweeping for a second wall.
      const tangent = car.v*forward - car.u*right
      const keep = Math.max(0, 1 + .18*normal / Math.max(1e-8, Math.abs(tangent)))
      dx = (dx - into*nx)*(1-t)*keep
      dz = (dz - into*nz)*(1-t)*keep
      const scrub = (1-keep)*tangent
      car.u -= normal*forward - scrub*right
      car.v -= normal*right + scrub*forward

      // Torque about the centre from the corner facing the wall. The lever
      // changes sign when backing in. At a square hit both corners share the
      // impulse. Keep the yaw kick bounded and let the tyres settle it.
      const side = (n: number) => Math.max(-1, Math.min(1, n/.05))
      const lever = halfWidth*side(right)*forward - halfLength*side(forward)*right
      const kick = Math.min(.9, Math.abs(tangent)*keep*.15, -normal*Math.abs(lever)*.095)
      car.r = car.r*.7 + Math.sign(lever)*kick
      car.ax = 0
    }
    car.x = x
    car.z = z
    car.y = field.sample(x,z)
  }

  // Pull the camera forward if a house would hide the car.
  function chaseDistance(car: Car, heading = car.heading) {
    const hit = sweep(car.x,car.z,heading,-7*Math.sin(heading),7*Math.cos(heading),.55,.4,true)
    return hit.time * 7
  }
  return { blocked, resolve, chaseDistance, get contacts() { return contacts } }
}

export type Obstacles = ReturnType<typeof obstacles>
