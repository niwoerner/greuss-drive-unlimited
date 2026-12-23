// Headless driving scenarios on the real terrain and OSM roads. Deterministic (fixed 120 Hz step).
// Usage: bun evals/driving.ts [--world dir] [--param name=value ...]   prints metrics JSON
import { advance, type CarParams, createCar, defaultParams, type Input, step, stepCar } from '../src/sim/car.ts'
import { obstacles, type Obstacles } from '../src/sim/obstacles.ts'
import { parkedFootprints } from '../src/world/parking.ts'
import { Heightfield } from '../src/world/heightfield.ts'
import { loadWorld, type Metrics, r3 } from './lib.ts'

const kmh = 3.6
const flat = new Heightfield({ cols: 4, rows: 4, x0: -5000, z0: -5000 }, new Float32Array(16))

// Village loop: west end of Hauptstraße, east through the centre, onto Würzburger Straße (OSM way ids).
export const villageRoute = [230101295, 692721683, 219543772, 25990157, 219543768]

export function routePoints(roads: { id: number; points: number[][] }[], ids: number[]) {
  const pts: number[][] = []
  for (const id of ids) {
    const run = roads.find((r) => r.id === id)!.points
    const last = pts.at(-1)
    // Each way may be stored in either direction; join at the nearer end.
    const forward = !last || Math.hypot(run[0][0] - last[0], run[0][2] - last[2]) <= Math.hypot(run.at(-1)![0] - last[0], run.at(-1)![2] - last[2])
    pts.push(...(forward ? run : [...run].reverse()).slice(last ? 1 : 0))
  }
  return pts
}

// Distance from (x,z) to the polyline and the index of the nearest segment.
function nearest(pts: number[][], x: number, z: number, from = 0) {
  let best = Infinity, index = from
  for (let i = Math.max(0, from - 5); i < Math.min(pts.length - 1, from + 40); i++) {
    const [ax, , az] = pts[i], [bx, , bz] = pts[i + 1]
    const dx = bx - ax, dz = bz - az
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)))
    const d = Math.hypot(ax + dx * t - x, az + dz * t - z)
    if (d < best) [best, index] = [d, i]
  }
  return { d: best, index }
}

// Pure-pursuit driver with a curvature-limited target speed.
function followRoute(field: Heightfield, pts: number[][], params: CarParams, solids: Obstacles, maxSpeed = 50 / kmh) {
  const heading0 = Math.atan2(pts[3][0] - pts[0][0], -(pts[3][2] - pts[0][2]))
  const car = createCar(field, pts[0][0], pts[0][2], heading0)
  let index = 0, sum = 0, max = 0, n = 0
  // Aim away from close walls. Still score deviations against the original OSM line.
  const guide = pts.map(([x,y,z],i) => {
    const a = pts[Math.max(0,i-1)], b = pts[Math.min(pts.length-1,i+1)]
    const h = Math.atan2(b[0]-a[0], a[2]-b[2])
    for (const offset of [0,-.4,.4,-.8,.8,-1.2,1.2]) {
      const px = x + offset*Math.cos(h), pz = z + offset*Math.sin(h)
      if (!solids.blocked(px,pz,h,.4)) return [px,y,pz]
    }
    return pts[i]
  })
  const end = pts.at(-1)!
  while (car.t < 180) {
    const near = nearest(pts, car.x, car.z, index)
    index = near.index
    sum += near.d; max = Math.max(max, near.d); n++
    if (Math.hypot(end[0] - car.x, end[2] - car.z) < 4) break
    const look = Math.max(6, Math.abs(car.u) * 0.9)
    let j = index, acc = 0
    while (j < pts.length - 1 && acc < look) acc += Math.hypot(pts[j + 1][0] - pts[j][0], pts[j + 1][2] - pts[j][2]), j++
    const [tx, , tz] = guide[j]
    const dx = tx - car.x, dz = tz - car.z
    const lateral = dx * Math.cos(car.heading) + dz * Math.sin(car.heading)
    const ld2 = dx * dx + dz * dz
    const curvature = (2 * lateral) / Math.max(ld2, 1)
    const wheel = Math.atan(curvature * (params.cgToFront + params.cgToRear))
    const lock = params.maxSteer * (0.18 + 0.82 / (1 + (Math.hypot(car.u, car.v) / 12) ** 2))
    // Slow for the tightest curvature ahead (lateral limit 4 m/s²).
    let kmax = 0
    for (let k = index + 1; k < Math.min(pts.length - 1, index + 25); k++) {
      const [a, b, c] = [pts[k - 1], pts[k], pts[k + 1]]
      const h1 = Math.atan2(b[0] - a[0], -(b[2] - a[2])), h2 = Math.atan2(c[0] - b[0], -(c[2] - b[2]))
      let dh = h2 - h1
      dh = Math.atan2(Math.sin(dh), Math.cos(dh))
      kmax = Math.max(kmax, Math.abs(dh) / Math.max(0.5, Math.hypot(c[0] - b[0], c[2] - b[2])))
    }
    const target = Math.min(maxSpeed, Math.sqrt(4 / Math.max(kmax, 1e-4)))
    const err = target - car.u
    const input: Input = { steer: Math.max(-1, Math.min(1, wheel / lock)), throttle: err > 0 ? Math.min(1, err * 0.5) : 0, brake: err < -1 ? Math.min(1, -err * 0.2) : 0 }
    advance(car, input, step, 0, field, params, solids)
  }
  return { car, meanDev: sum / n, maxDev: max, finished: Math.hypot(end[0] - car.x, end[2] - car.z) < 4 }
}

export function runDriving(params: CarParams = defaultParams, worldDir?: string): Metrics {
  const world = loadWorld(worldDir)
  const m: Metrics = {}
  const solids = obstacles([...world.buildings,...parkedFootprints])

  // 0-100 km/h on flat ground, full throttle.
  {
    const car = createCar(flat, 0, 0, 0)
    while (car.u < 100 / kmh && car.t < 30) stepCar(car, { steer: 0, throttle: 1, brake: 0 }, flat, params)
    m['drive.accel_0_100_s'] = { value: r3(car.t), unit: 's', better: 'lower', tolerance: 0.3, target: { min: 6, max: 12 }, note: 'compact 110 kW hatch: 7-11 s' }
  }
  // 100-0 km/h full braking on flat ground.
  {
    const car = createCar(flat, 0, 0, 0)
    car.u = 100 / kmh
    while (car.u > 0 && car.t < 30) stepCar(car, { steer: 0, throttle: 0, brake: 1 }, flat, params)
    m['drive.brake_100_0_m'] = { value: r3(Math.hypot(car.x, car.z)), unit: 'm', better: 'lower', tolerance: 1, target: { min: 33, max: 48 }, note: 'road cars on dry asphalt: about 35-45 m' }
  }
  // Steady state at 15 m/s with a fixed 30% steering input: lateral acceleration and turn radius.
  {
    const car = createCar(flat, 0, 0, 0)
    car.u = 15
    for (let i = 0; i < 10 / step; i++) {
      const err = 15 - car.u
      stepCar(car, { steer: 0.3, throttle: Math.max(0, Math.min(1, err)), brake: 0 }, flat, params)
    }
    const lat = car.u * car.r
    const kinematicRadius = (params.cgToFront + params.cgToRear) / Math.tan(car.delta)
    m['drive.skidpad_lat_g'] = { value: r3(lat / 9.81), unit: 'g', better: 'none', tolerance: 0.05, target: { min: 0.3, max: 0.95 } }
    m['drive.skidpad_radius_m'] = { value: r3(car.u / car.r), unit: 'm', better: 'none', tolerance: 2 }
    m['drive.skidpad_understeer_ratio'] = { value: r3(car.u / car.r / kinematicRadius), unit: 'x', better: 'none', tolerance: 0.1, target: { min: 1, max: 2 }, note: '>1 = stable understeer; <1 = oversteer/spin' }
  }
  // Coast down Birkenfelder Straße from the top of the slice (real DGM1 slope, no throttle).
  {
    const car = createCar(world.field, -2.9, -247.7, Math.PI)
    while (car.t < 10) stepCar(car, { steer: 0, throttle: 0, brake: 0 }, world.field, params)
    m['drive.coast_birkenfelder_10s_kmh'] = { value: r3(car.u * kmh), unit: 'km/h', better: 'none', tolerance: 2, note: 'gravity only, straight steer' }
    m['drive.coast_birkenfelder_drop_m'] = { value: r3(world.field.sample(-2.9, -247.7) - car.y), unit: 'm', better: 'none', tolerance: 0.5 }
  }
  // Level-ground surface comparison. Coefficients are dry game estimates.
  for (const [label, grip] of [['asphalt',1],['setts',.89],['soft',.57]] as const) {
    const car = createCar(flat,0,0,0)
    car.u = 50 / kmh
    while (car.u > .1 && car.t < 10) stepCar(car, { steer: 0, brake: 1, throttle: 0 }, flat, params, () => grip)
    m['drive.brake_50_' + label + '_m'] = {
      value: r3(-car.z), unit: 'm', better: 'none', tolerance: .4
    }
  }

  // Identical digital inputs at 80 km/h distinguish lane corrections from turns.
  for (const ticks of [10, 36]) {
    const car = createCar(flat, 0, 0, 0)
    car.u = 80 / kmh
    for (let i = 0; i < 120; i++) {
      stepCar(car, { digital: true, steer: Number(i < ticks), throttle: 0, brake: 0 }, flat, params)
    }
    const tap = ticks === 10
    m[tap ? 'drive.keyboard_tap_m' : 'drive.keyboard_turn_m'] = {
      value: r3(car.x), unit: 'm', better: 'none', tolerance: tap ? .05 : .25,
      target: tap ? { min: .03, max: .25 } : { min: .5, max: 1.5 },
      note: 'lateral displacement after one second at 80 km/h'
    }
  }

  // Village loop with the pure-pursuit driver on the OSM centreline.
  {
    const pts = routePoints(world.roads, villageRoute)
    const run = followRoute(world.field, pts, params, solids)
    m['drive.village_loop_contacts'] = { value: solids.contacts, unit: 'contacts', better: 'lower', tolerance: 0, target: { max: 0 } }
    m['drive.village_loop_finished'] = { value: run.finished ? 1 : 0, unit: 'bool', better: 'higher', tolerance: 0, target: { min: 1 } }
    m['drive.village_loop_time_s'] = { value: r3(run.car.t), unit: 's', better: 'lower', tolerance: 1.5 }
    m['drive.village_loop_mean_dev_m'] = { value: r3(run.meanDev), unit: 'm', better: 'lower', tolerance: 0.15, target: { max: 1 } }
    m['drive.village_loop_max_dev_m'] = { value: r3(run.maxDev), unit: 'm', better: 'lower', tolerance: 0.3, target: { max: 2.5 }, note: 'half a residential lane' }
  }
  // Turn north at the Kirchplatz spawn and drive directly at the surveyed
  // wall. Both overshoot and never moving from the spawn must fail.
  {
    const car = createCar(world.field, 22, -34, 0)
    car.u = 20
    const input = { throttle: 1, brake: 0, steer: 0 }
    advance(car, input, 1, 0, world.field, params, solids)
    m['drive.kirchplatz_wall_stop_m'] = { value: r3(-34-car.z), unit: 'm', better: 'none', tolerance: .03,
      target: { min: 1.94, max: 2.02 }, note: 'Travel from spawn north to first facade with coupé clearance' }
    m['drive.wall_contact_speed_mps'] = { value: r3(Math.hypot(car.u,car.v)), unit: 'm/s', better: 'lower', tolerance: .05,
      target: { max: .1 }, note: 'One second after a 20 m/s approach under power' }
  }
  // Frame-rate independence: same 6 s input at 30, 60 and 144 FPS must end in the same state.
  {
    const ends = [30, 60, 144, 47].map((fps) => {
      const car = createCar(world.field, 0, 60, Math.PI / 2)
      let carry = 0
      for (let f = 0; f < 6 * fps; f++) carry = advance(car, { steer: 0.4, throttle: 0.8, brake: 0 }, 1 / fps, carry, world.field, params)
      return car
    })
    const spread = Math.max(...ends.map((c) => Math.hypot(c.x - ends[0].x, c.z - ends[0].z)))
    const ticks = Math.max(...ends.map((c) => Math.abs(c.ticks - ends[0].ticks)))
    m['drive.framerate_position_spread_m'] = { value: r3(spread), unit: 'm', better: 'lower', tolerance: 0, target: { max: 0.001 } }
    m['drive.framerate_tick_spread'] = { value: ticks, unit: 'ticks', better: 'lower', tolerance: 0, target: { max: 0 } }
  }
  return m
}

if (import.meta.main) {
  const params = { ...defaultParams }
  process.argv.forEach((a, i) => {
    if (process.argv[i - 1] === '--param') {
      const [k, v] = a.split('=')
      if (!(k in params)) throw new Error(`unknown car param ${k}`)
      ;(params as Record<string, number>)[k] = Number(v)
    }
  })
  const wi = process.argv.indexOf('--world')
  console.log(JSON.stringify(runDriving(params, wi > 0 ? process.argv[wi + 1] : undefined), null, 2))
}
