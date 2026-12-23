import { finishStyle } from './observedFinishes.ts'
import * as THREE from 'three'
import type { World } from './scene.ts'

type Front = { i: number; end: number; left: number; base: number }

// Setback balconies on residential streets. A small number of large surfaces
// carry slatted joinery so that individual boards do not need six faces each.
export function villageTrim(geo: THREE.BufferGeometry, world: World, fronts: Front[]) {
  const pos = geo.getAttribute('position'),
    normal = geo.getAttribute('normal')
  const face = geo.getAttribute('facade'),
    profile = geo.getAttribute('profile')
  const grid = geo.getAttribute('layoutGrid')
  const roads = world.roads.filter((r) => ['secondary', 'tertiary', 'residential'].includes(r.highway)).flatMap((r) => r.points)
  const vertices: number[] = [],
    colors: number[] = [],
    boards: number[] = [],
    indices: number[] = []
  const color = new THREE.Color()
  let x = 0,
    z = 0,
    y = 0,
    nx = 0,
    nz = 1
  type Point = [number, number, number]
  function quad(tint: number, a: Point, b: Point, c: Point, d: Point, slats = 0) {
    const k = vertices.length / 3
    color.setHex(tint)
    for (const [u, h, out] of [a, b, c, d]) {
      vertices.push(x + nz * u + nx * out, y + h, z - nx * u + nz * out)
      colors.push(color.r, color.g, color.b)
    }
    if (slats === -2) boards.push(0,2,1,2,1,3,0,3)
    else boards.push(0, 0, slats, 0, slats, 1, 0, 1)
    indices.push(k, k + 1, k + 2, k, k + 2, k + 3)
  }
  function block(tint: number, l: number, r: number, b: number, t: number, back: number, out: number) {
    quad(tint, [l, b, out], [r, b, out], [r, t, out], [l, t, out])
    quad(tint, [r, b, back], [l, b, back], [l, t, back], [r, t, back])
    quad(tint, [l, b, back], [l, b, out], [l, t, out], [l, t, back])
    quad(tint, [r, b, out], [r, b, back], [r, t, back], [r, t, out])
    quad(tint, [l, t, out], [r, t, out], [r, t, back], [l, t, back])
    quad(tint, [l, b, back], [r, b, back], [r, b, out], [l, b, out])
  }

  // A chimney must penetrate a broad pitched roof plane, well inside the
  // triangle. Prefer the larger triangles nearest the ridge.
  const roofs = new Map<number, { a: THREE.Vector3; b: THREE.Vector3; c: THREE.Vector3; area: number }>()
  for (let k = 0; k < world.roofFloats; k += 9) {
    const id = world.ids[k / 9]
    if (id % 3 === 0) continue
    const a = new THREE.Vector3().fromArray(world.triangles, k)
    const b = new THREE.Vector3().fromArray(world.triangles, k + 3)
    const c = new THREE.Vector3().fromArray(world.triangles, k + 6)
    const area = (b.z - a.z) * (c.x - a.x) - (b.x - a.x) * (c.z - a.z)
    if (area < 36 || area <= (roofs.get(id)?.area ?? 0)) continue
    if (Math.max(a.y, b.y, c.y) - Math.min(a.y, b.y, c.y) < 1.9) continue
    if (area < 3.4 * Math.max(a.distanceTo(b), a.distanceTo(c), b.distanceTo(c))) continue
    roofs.set(id, { a, b, c, area })
  }
  for (const [id, { a, b, c }] of roofs) {
    const centroid = a.clone().add(b).add(c).divideScalar(3)
    const peak = [a, b, c].sort((a, b) => b.y - a.y)[0]
    centroid.lerp(peak, 0.34)
    x = centroid.x
    y = centroid.y
    z = centroid.z
    if (Math.hypot(x, z) < 105 || y - world.field.sample(x, z) < 4.4 || indices.length / 3 + 24 > 3200) continue
    const h = Math.min(1.92, peak.y - y + 0.87)
    block([0x975744, 0x927160, 0x716962, 0x6a5651][id % 4], -0.27, 0.27, -0.8, h, -0.21, 0.21)
    block(0x48433f, -0.336, 0.336, h, h + 0.108, -0.27, 0.27)
  }

  // Check extensions against the actual roof footprints as well as the
  // road setback. This rejects party walls even where a neighbour is flush
  // with the façade and a ray from the wall would start inside the house.
  const projected: { a: THREE.Vector2; b: THREE.Vector2; c: THREE.Vector2; bounds: THREE.Box2; top: number }[] = []
  for (let k = 0; k < world.roofFloats; k += 9) {
    const p = world.triangles
    const a = new THREE.Vector2(p[k], p[k + 2]),
      b = new THREE.Vector2(p[k + 3], p[k + 5]),
      c = new THREE.Vector2(p[k + 6], p[k + 8])
    const bounds = new THREE.Box2().setFromPoints([a, b, c])
    projected.push({ a, b, c, bounds, top: Math.max(p[k + 1], p[k + 4], p[k + 7]) })
  }
  function obstructed(half: number, reach: number, height: number) {
    const radius = half + reach
    for (const { a, b, c, bounds, top } of projected) {
      if (
        top < height ||
        bounds.min.x > x + radius ||
        bounds.max.x < x - radius ||
        bounds.min.y > z + radius ||
        bounds.max.y < z - radius
      )
        continue
      // Separating axes of the horizontal rectangle and roof triangle.
      const u = (v: THREE.Vector2) => (v.x - x) * nz - (v.y - z) * nx
      const d = (v: THREE.Vector2) => (v.x - x) * nx + (v.y - z) * nz
      const lo = 0.045
      if (
        Math.min(u(a), u(b), u(c)) > half ||
        Math.max(u(a), u(b), u(c)) < -half ||
        Math.min(d(a), d(b), d(c)) > reach ||
        Math.max(d(a), d(b), d(c)) < lo
      )
        continue
      const separates = (p: THREE.Vector2, q: THREE.Vector2, r: THREE.Vector2) => {
        const du = u(q) - u(p),
          dd = d(q) - d(p)
        const center = du * ((lo + reach) / 2 - d(p)) + dd * u(p)
        const side = du * (d(r) - d(p)) - dd * (u(r) - u(p))
        return center * side < 0 && Math.abs(center) > half * Math.abs(dd) + 0.5 * (reach - lo) * Math.abs(du)
      }
      if (!separates(a, b, c) && !separates(b, c, a) && !separates(c, a, b)) return true
    }
    return false
  }

  // Keep a single main entrance per outlying house. Prefer the side
  // nearest a street with enough clear headroom at the selected threshold.
  const entries = new Map<number, { i: number; score: number; u: number; threshold: number }>()
  const hooded = new Set<number>()
  const existing = new Set<number>()
  for (const { i, end, left } of fronts) {
    const id = face.getW(i),
      width = face.getX(i),
      height = face.getY(i)
    if (grid.getZ(i) && grid.getW(i) >= 0) existing.add(id)
    if (profile.getW(i) < 110 || grid.getZ(i)) continue
    for (let j = i; j < end; j++) profile.setW(j, -profile.getW(j))
    const style = (id * 0.618034) % 1
    const count = Math.max(1, Math.floor(width / (2.55 + style * 0.85) + 0.45))
    if (count < 2 || height < 3.25) continue
    const storey = Math.min(3.4, height / THREE.MathUtils.clamp(Math.floor((height + 0.48) / 2.8), 1, 3))
    const u = ((Math.floor(style * count) + 0.5) * width) / count
    const threshold = geo.getAttribute('surface').getZ(i) * (u - width * 0.5)
    if (Math.abs(threshold) > 0.45 || threshold + 2.42 >= storey) continue
    const ax = normal.getX(i),
      az = normal.getZ(i)
    const doorX = pos.getX(left) + az * u,
      doorZ = pos.getZ(left) - ax * u
    let score = Infinity
    for (const [sx, , sz] of roads) {
      const along = (sx - doorX) * az - (sz - doorZ) * ax,
        out = (sx - doorX) * ax + (sz - doorZ) * az
      if (out > 2.6 && out < 21 && Math.abs(along) < width * 0.5) score = Math.min(score, out + Math.abs(along) * 0.8)
    }
    if (score < (entries.get(id)?.score ?? Infinity)) entries.set(id, { i, score, u, threshold })
  }
  for (const { i, end, left, base } of fronts) {
    const id = face.getW(i),
      entry = entries.get(id)
    if (!entry || entry.i !== i || existing.has(id)) continue
    nx = normal.getX(i)
    nz = normal.getZ(i)
    x = pos.getX(left) + nz * entry.u
    z = pos.getZ(left) - nx * entry.u
    y = base + entry.threshold
    if (obstructed(0.94, 0.83, y + 1.6)) continue
    for (let j = i; j < end; j++) profile.setW(j, -profile.getW(j))
    if (indices.length / 3 + 12 > 5360) continue
    hooded.add(i)
    block(id % 2 ? 0x684431 : 0x666560, -0.9, 0.9, 2.25, 2.37, -0.04, 0.73)
  }
  const served = new Set<number>()
  for (const { i, end, left, base } of fronts) {
    const width = face.getX(i),
      height = face.getY(i),
      id = face.getW(i)
    if (height < 5.12 || height > 9.2 || width < 6.2 || width > 17 || grid.getZ(i) || served.has(id) || id % 3 === 0) continue
    nx = normal.getX(i)
    nz = normal.getZ(i)
    x = pos.getX(left) + (nz * width) / 2
    z = pos.getZ(left) - (nx * width) / 2
    y = base
    const radius = Math.hypot(x, z)
    if (radius < 110 || Math.abs(geo.getAttribute('surface').getZ(i)) > 0.22) continue
    let setback = Infinity
    for (const [sx, , sz] of roads) {
      const along = (sx - x) * nz - (sz - z) * nx,
        out = (sx - x) * nx + (sz - z) * nz
      if (out > 0 && Math.abs(along) < width * 0.35) setback = Math.min(setback, out)
    }
    const flowers = id % 4 !== 2
    if (setback < 5 || setback > 17 || indices.length / 3 + 114 + (flowers ? 24 : 0) > 13300) continue
    const w = Math.min(3.9, width * 0.37)
    const h = Math.min(3.4, height / Math.floor((height + 0.48) / 2.8)) + 0.09
    const depth = 1.05 + (id % 4) * 0.085
    if (obstructed(w + 0.1, depth + 0.26, y + h - 0.35)) continue
    served.add(id)
    const stain = [0x663829, 0x764331, 0x685346, 0x894e37, 0x614d44][id % 5]
    for (let j = i; j < end; j++) profile.setZ(j, w)
    block(0x938776, -w - 0.08, w + 0.08, h - 0.2, h, -0.035, depth + 0.07)
    block(stain, -w - 0.07, w + 0.07, h + 0.948, h + 1.025, depth - 0.065, depth + 0.066)
    block(0x402c20, -w, w, h + 0.16, h + 0.23, depth - 0.08, depth - 0.01)
    quad(stain, [-w, h + 0.08, depth], [w, h + 0.08, depth], [w, h + 0.96, depth], [-w, h + 0.96, depth], Math.round(w * 13))
    for (const s of [-1, 1]) {
      const u = s * w
      if (flowers) {
        const c = u * 0.56
        // Rail-mounted trough and crossed sprays of pelargoniums.
        const d = depth + 0.18
        quad(0x9a5138, [c - 0.67, h + 0.6, d], [c + 0.67, h + 0.6, d], [c + 0.69, h + 0.8, d + 0.035], [c - 0.69, h + 0.8, d + 0.035])
        quad(0x76483a, [c - 0.67, h + 0.6, depth], [c + 0.67, h + 0.6, depth], [c + 0.67, h + 0.6, d], [c - 0.67, h + 0.6, d])
        for (const t of [-1, 1]) {
          quad(
            0x985139,
            [c + 0.67 * t, h + 0.6, depth],
            [c + 0.67 * t, h + 0.6, d],
            [c + 0.69 * t, h + 0.8, d + 0.035],
            [c + 0.69 * t, h + 0.8, depth]
          )
          quad(
            0x586629,
            [c - 0.77, h + 0.7, d + t * 0.03],
            [c + 0.77, h + 0.7, d + t * 0.03],
            [c + 0.77, h + 1.12, d - 0.09 - t * 0.17],
            [c - 0.77, h + 1.12, d - 0.09 - t * 0.17],
            -1
          )
        }
      }
      block(stain, u - 0.058, u + 0.058, h + 0.948, h + 1.025, -0.022, depth - 0.065)
      quad(stain, [u, h + 0.08, 0], [u, h + 0.08, depth], [u, h + 0.96, depth], [u, h + 0.96, 0], 8)
      block(0x46342a, u - 0.05, u + 0.05, h, h + 0.95, depth - 0.09, depth + 0.025)
      block(0x473329, u * 0.64 - 0.074, u * 0.64 + 0.074, h - 0.34, h - 0.2, -0.028, depth * 0.94)
    }
  }
  // Match the material's sash grid. Add projecting stone drips where the
  // window is simulated, and timber shutters on both flat and recessed walls.
  const limit = indices.length / 3 + 8480
  const surface = geo.getAttribute('surface')
  const lanes = world.roads.filter(r => !['path','footway','track','steps','cycleway'].includes(r.highway)).flatMap(road =>
    road.points.slice(1).map(([bx,,bz], k) => {
      const [ax,,az] = road.points[k], dx = bx-ax, dz = bz-az
      const lengthSq = Math.max(.00001,dx*dx+dz*dz)
      return {ax,az,dx,dz,lengthSq,x:(ax+bx)/2,z:(az+bz)/2,
        radius:Math.sqrt(lengthSq)*.5+road.width*.5+.35, marginSq:(road.width*.5+.012)**2}
    }))
  const candidates = []
  for (const { i, end, left, base } of fronts) {
    const w = face.getX(i), h = face.getY(i), id = face.getW(i)
    if (w < 3 || w > 19 || h < 3.3 || h > 9.7 || grid.getW(i) === -3 || Math.abs(surface.getZ(i)) > .18) continue
    const ax = normal.getX(i), az = normal.getZ(i)
    const mx = pos.getX(left) + az*w/2, mz = pos.getZ(left) - ax*w/2
    let setback = 13
    for (const point of roads) {
      const dx = point[0]-mx, dz = point[2]-mz
      if (Math.abs(dx)>17 || Math.abs(dz)>17) continue
      const out = dx*ax + dz*az
      if (out > 2.7 && out < setback && Math.abs(dx*az - dz*ax) < w*.36) setback = out
    }
    const style = id*.618034 % 1, period = id*.75487767 % 1
    const bays = grid.getZ(i) || Math.max(1, Math.floor(w/(2.55+.85*style)+.45))
    const bay = w/bays, half = Math.min(.46+.22*period,bay*.32)
    const finish = geo.getAttribute('observed').getW(i)
    const roller = finish >= finishStyle.Roller && finish <= finishStyle.Partial
    const shutters = !roller && style < .44 && bay > 4*half+.4
    if (setback < 13 && (shutters || !grid.getZ(i)))
      candidates.push({i,end,left,base,id,h,w,style,bay,bays,half,shutters,score:setback-(shutters?2:0)})
  }
  for (const {i,end,left,base,id,h,w,style,bay,bays,half,shutters} of candidates.sort((a,b)=>a.score-b.score)) {
    nx = normal.getX(i)
    nz = normal.getZ(i)
    x = pos.getX(left)
    z = pos.getZ(left)
    y = base
    const floors = THREE.MathUtils.clamp(Math.floor((h+.48)/2.8),1,3)
    const storey = Math.min(3.4,h/floors)
    const stain = id*.28371%1
    const paint = stain < .23 ? 0x4e6358 : stain < .45 ? 0x566774 : stain < .65 ? 0x825844 : stain < .81 ? 0x793f35 : 0x56493f
    if (indices.length/3 + floors*bays*((shutters ? 12 : 0)+(grid.getZ(i) ? 0 : 10)) > limit) continue
    // LoD2 may describe a narrow return or a gable fragment, not a full
    // rectangle. Only attach trim where there is wall behind the whole bay.
    if (Math.abs(normal.getY(i)) > .002) continue
    const wall: THREE.Triangle[] = []
    for (let k=i; k<end; k+=3) {
      const tri = new THREE.Triangle()
      tri.a.fromBufferAttribute(pos,k)
      tri.b.fromBufferAttribute(pos,k+1)
      tri.c.fromBufferAttribute(pos,k+2)
      wall.push(tri)
    }
    const backed = (u: number, height: number) => {
      const p = new THREE.Vector3(x+nz*u, y+height, z-nx*u)
      return wall.some(t => t.containsPoint(p))
    }
    // Use segment distances, including at bends between survey nodes.
    // Reject distant streets once per wall before checking individual bays.
    const nearby = lanes.filter(lane => {
      const bound = w*.5 + lane.radius
      return Math.abs(lane.x - (x+nz*w*.5)) < bound && Math.abs(lane.z - (z-nx*w*.5)) < bound
    })
    function clear(u: number) {
      const sx = x+nz*u+nx*.163, sz = z-nx*u+nz*.163
      for (const lane of nearby) {
        const dx = sx-lane.ax, dz = sz-lane.az
        const t = THREE.MathUtils.clamp((dx*lane.dx + dz*lane.dz) / lane.lengthSq,0,1)
        if ((dx-t*lane.dx)**2 + (dz-t*lane.dz)**2 < lane.marginSq) return false
      }
      return true
    }
    for (let row=0; row<floors; row++) for (let col=0; col<bays; col++) {
      const u = (col+.5)*bay, threshold = surface.getZ(i)*(u-w/2)
      const entry = grid.getZ(i) ? grid.getW(i) : profile.getW(i)>=0 && bays>=2 && Math.abs(threshold)<.48 && threshold+2.34<storey ? Math.floor(style*bays) : -1
      if ((!row && col===entry) || (row===1 && profile.getZ(i)>0)) continue
      const centre = row*storey + Math.min(1.61,storey*.54)
      const lo = centre-.54-.19*style, hi = 2*centre-lo
      const span = shutters ? 2*half+.14 : half+.14
      const supported = [u-span,u,u+span].every(v => {
        if (!backed(v,lo-.127) || !backed(v,centre) || !backed(v,hi+.08)) return false
        return y+lo-.127 > world.field.sample(x+nz*v+.163*nx,z-nx*v+.163*nz)+.065
      })
      // Closely spaced samples cover the width of the trim, leaving a margin for
      // the space between samples and the varying depth of the shutter.
      if (!supported) continue
      let fits = true
      for (let k=-10; k<=10; k++) if (!clear(u+span*k/10)) fits = false
      if (!fits) continue
      if (!grid.getZ(i)) {
        const a=u-half-.14, b=u+half+.14, lip=lo-.028, bottom=lo-.127, d=.163
        quad(0xd6cfc0,[a,lo,-.01],[a,lip,d],[b,lip,d],[b,lo,-.01])
        quad(style<.34?0xb78a73:0xbdb6a8,[a,bottom,d],[b,bottom,d],[b,lip,d],[a,lip,d])
        quad(0x887968,[a,bottom,-.01],[b,bottom,-.01],[b,bottom,d],[a,bottom,d])
        for (const s of [a,b]) quad(0xa49483,[s,bottom,-.01],[s,bottom,d],[s,lip,d],[s,lo,-.01])
      }
      if (!shutters) continue
      for (const sign of [-1,1]) {
        const a=u+sign*(half+.14), b=a+sign*half, t=hi+.08, l=lo-.08
        const d=.083+.035*(id%3)
        quad(paint,[a,l,.058],[b,l,d],[b,t,d],[a,t,.058],-2)
        for (const v of [a,b]) {
          const depth = v===a?.058:d
          quad(0x423e34,[v,l,0],[v,l,depth],[v,t,depth],[v,t,0])
        }
      }
    }
  }
  // Stone surrounds on flush street entrances and low garage bays. Match the
  // wall shader's seed and slope. Recesses, canopies and balcony walls have
  // their own joinery. Keep these faces out of the new batch of vertices.
  const frameLimit = indices.length / 3 + 3600
  const stones = [0xb69b87, 0xaaa090, 0xb9b4a9, 0xbb9880, 0xa59c92, 0xbab0a0]
  for (const { i, end, left, base } of fronts) {
    if (grid.getZ(i) || hooded.has(i) || profile.getZ(i) || Math.abs(normal.getY(i)) > .002) continue
    const width = face.getX(i), height = face.getY(i), id = face.getW(i)
    if (height < 2.15 || width < 2.1) continue
    const grade = surface.getZ(i)
    const style = Math.fround(id * Math.fround(.618034)) % 1
    const period = Math.fround(id * Math.fround(.75487767)) % 1
    const garage = height < 3.25 && width > 3.1 && Math.abs(grade) < .12 && period < .69
    const bays = Math.max(1, Math.floor(garage ? width / 3.6 : width / (2.55 + .85 * style) + .45))
    if (!garage && (bays < 2 || profile.getW(i) < 0)) continue
    const bay = width / bays, half = garage ? Math.min(1.46, bay * .5 - .27) : .59
    const storey = Math.min(3.4, height / THREE.MathUtils.clamp(Math.floor((height + .48) / 2.8), 1, 3))
    nx = normal.getX(i)
    nz = normal.getZ(i)
    const wall: THREE.Triangle[] = []
    for (let k = i; k < end; k += 3) {
      const t = new THREE.Triangle()
      t.a.fromBufferAttribute(pos, k)
      t.b.fromBufferAttribute(pos, k + 1)
      t.c.fromBufferAttribute(pos, k + 2)
      wall.push(t)
    }
    for (let col = 0; col < bays; col++) {
      if (!garage && col !== Math.floor(style * bays)) continue
      const u = (col + .5) * bay, threshold = grade * (u - width * .5)
      if (!garage && (Math.abs(threshold) >= .48 || threshold + 2.34 >= storey)) continue
      x = pos.getX(left) + nz * u
      z = pos.getZ(left) - nx * u
      y = base + threshold
      const head = garage ? Math.min(2.36, height - .21 - threshold) : 2.18
      // Check the approach, including the side street at a junction.
      let street = false
      const nearby: typeof lanes = []
      for (const lane of lanes) {
        const dx = lane.x - x, dz = lane.z - z
        if (Math.abs(dx) > 18 || Math.abs(dz) > 18) continue
        const out = dx * nx + dz * nz
        if (out > 1 && out < 16 && Math.abs(dx * nz - dz * nx) < Math.max(1.3, half + 1)) street = true
        if (Math.abs(dx) < lane.radius + 2 && Math.abs(dz) < lane.radius + 2) nearby.push(lane)
      }
      if (!street || indices.length / 3 + 18 > frameLimit) continue
      const fits = [-1, -.5, 0, .5, 1].every(s => {
        const sx = x + (half + .13) * s * nz, sz = z - (half + .13) * s * nx
        const rise = world.field.sample(sx + .14 * nx, sz + .14 * nz) - y
        if (Math.abs(rise) >= .24) return false
        for (const h of [Math.max(.18, rise + .12), head * .55, head + .138]) {
          const point = new THREE.Vector3(sx, y + h, sz)
          if (!wall.some(t => t.containsPoint(point))) return false
        }
        for (const lane of nearby) {
          const dx = sx + .14 * nx - lane.ax, dz = sz + .14 * nz - lane.az
          const t = THREE.MathUtils.clamp((dx * lane.dx + dz * lane.dz) / lane.lengthSq, 0, 1)
          if (Math.hypot(dx - t * lane.dx, dz - t * lane.dz) < Math.sqrt(lane.marginSq) + .07) return false
        }
        return true
      })
      if (!fits || obstructed(half + .13, .16, y + 1.6)) continue

      // Related stone within a building, small differences between pieces.
      // Darken the feet of the jambs where splashback stains the stone.
      const tone = stones[Math.floor(period * stones.length)]
      const tint = (factor: number) => color.setHex(tone).multiplyScalar(factor).getHex()
      const light = .94 + .12 * ((id * .392742 + col * .618034) % 1)
      const depth = garage ? .125 : .105, cap = garage ? .127 : .11
      const outer = half + (garage ? .105 : .095)
      for (const sign of [-1, 1]) {
        const a = sign * half, b = sign * outer
        const foot = world.field.sample(x + nz * b + nx * depth, z - nx * b + nz * depth) - y - .18
        const start = colors.length
        quad(tint(light + sign * .04), [a,foot,depth], [b,foot,depth], [b,head,depth], [a,head,depth])
        quad(tint(.63), [a,foot,-.01], [a,foot,depth], [a,head,depth], [a,head,-.01])
        quad(tint(light * .9), [b,foot,-.01], [b,foot,depth], [b,head+cap,depth], [b,head+cap,-.01])
        for (let k = start; k < colors.length; k += 12) {
          for (let j = k; j < k + 6; j++) colors[j] *= .66
        }
      }
      const top = head + cap
      quad(tint(light * 1.08), [-outer,head,depth], [outer,head,depth], [outer,top,depth], [-outer,top,depth])
      quad(tint(.57), [-half,head,-.01], [half,head,-.01], [half,head,depth], [-half,head,depth])
      quad(tint(1.18), [-outer,top,-.01], [outer,top,-.01], [outer,top,depth], [-outer,top,depth])
    }
  }
  const mesh = new THREE.BufferGeometry()
  mesh.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3))
  mesh.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  mesh.setAttribute('uv', new THREE.Float32BufferAttribute(boards, 2))
  mesh.setIndex(indices)
  mesh.computeVertexNormals()
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.84, side: THREE.DoubleSide })
  material.onBeforeCompile = (shader) => {
    shader.vertexShader =
      'varying vec2 board;\n' + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nboard=uv;')
    shader.fragmentShader =
      'varying vec2 board;\n' +
      shader.fragmentShader.replace(
        '#include <color_fragment>',
        `
      #include <color_fragment>
      float detail = 1.-smoothstep(.15,.55,fwidth(board.x));
      if (board.y >= 2.) {
        vec2 q = vec2(board.x, board.y-2.);
        vec2 edge = min(q,1.-q);
        float panel = step(.092,edge.x)*step(.046,edge.y)*step(.021,abs(q.y-.5));
        float fine = 1.-smoothstep(.012,.049,fwidth(q.y));
        float tilt = fract(q.y*22.);
        float strap = step(abs(edge.y-.088),.012)*step(q.x,.36);
        diffuseColor.rgb *= (.64+.36*smoothstep(0.,.035,edge.x))*(1.-panel*(.20+fine*(.49*tilt-.245)));
        diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.023),strap*fine);
      } else if (board.x < 0.) {
        vec2 st = vec2(-board.x,board.y);
        vec2 p = st*vec2(36.,10.);
        vec2 cell = floor(p);
        float seed = fract(dot(fract(cell * vec2(.337,.622)),vec2(6.11,4.81)));
        float height = .54+.19*cos(st.x*26.)+.17*seed;
        if (st.y>height || abs(st.x-.5)>.39+.1*seed || st.y<.14*seed) discard;
        diffuseColor.rgb *= (.64+.78*seed)*(.67+.47*st.y);
        if (st.y>.27 && seed>.72) diffuseColor.rgb = vec3(.52,.036,.048)*(.6+.4*seed);
      } else if (board.x > 0.) {
        float edge = abs(fract(board.x)-.5);
        float profile = .423-.105*smoothstep(.13,.18,abs(board.y-.55))*(1.-smoothstep(.22,.27,abs(board.y-.55)));
        if (edge>mix(.501,profile,detail)) discard;
        diffuseColor.rgb *= .90+detail*(.12*sin(floor(board.x)*37.)-.36*smoothstep(.35,.47,edge));
        diffuseColor.rgb *= .61+.39*smoothstep(0.,.17,1.-board.y);
      }`
      )
  }
  const trim = new THREE.Mesh(mesh, material)
  trim.name = 'Inferred balconies and chimneys'
  trim.receiveShadow = true
  return trim
}
