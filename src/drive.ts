// Optional local inspection mode. The benchmark never starts this loop.
import { advance, createCar, steerWheels, step, type Car } from './sim/car.ts'
import type { World } from './scene.ts'
import type { Obstacles } from './sim/obstacles.ts'
import { impactMotion, type Motion } from './impact.ts'
import { driveMap } from './driveMap.ts'

export function drive(car: Car, world: World, solids: Obstacles, setTime: (time: string) => void, draw: (firstPerson: boolean, dt: number, braking: boolean, motion: Motion) => void) {
  const { field } = world
  const motion = impactMotion()
  const start = { ...car }
  const keys = new Set<string>()
  const controls = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowLeft', 'ArrowDown', 'ArrowRight', 'Space', 'KeyR', 'KeyC', 'KeyT']
  const hud = document.createElement('div')
  hud.style.cssText = 'position:fixed;top:14px;left:14px;padding:8px 12px;border-radius:6px;color:white;background:#101820bd;font:13px system-ui'
  const times = ['08:00', '15:00', '19:30', '20:45', '21:30', '22:00']
  let time = new URLSearchParams(location.search).get('time') ?? '15:00'
  const clock = document.createElement('span')
  clock.textContent = time
  const speed = document.createElement('strong')
  hud.append(speed, '  ·  WASD / ↑←↓→   ·   Space brake   ·   C camera   ·   R reset   ·   M map   ·   T ', clock)
  document.body.append(hud)

  let firstPerson = !new URLSearchParams(location.search).has('chase')
  let carry = 0
  let previous = 0
  let dirty = true
  function reset() {
    Object.assign(car, start)
    carry = 0
    keys.clear()
    dirty = true
  }
  function spawn(x: number, z: number, heading: number) {
    if (solids.blocked(x, z, heading)) throw new Error('Obstructed driving start')
    Object.assign(start, createCar(field, x, z, heading))
    reset()
    previous = 0
  }
  const map = driveMap(world, car, solids, (x, z, heading) => {
    spawn(x, z, heading)
    toggleMap()
  })
  function toggleMap() {
    keys.clear()
    dirty = true
    previous = 0
    map.panel.hidden = !map.panel.hidden
    if (!map.panel.hidden) map.draw()
  }
  if (new URLSearchParams(location.search).has('map')) toggleMap()
  window.addEventListener('keydown', e => {
    if (e.metaKey || e.ctrlKey || e.altKey || e.repeat) return
    if (e.code === 'KeyM' || (!map.panel.hidden && e.code === 'Escape')) return toggleMap()
    if (!map.panel.hidden || !controls.includes(e.code)) return
    e.preventDefault()
    dirty = true
    if (e.code === 'KeyR') reset()
    else if (e.code === 'KeyC') firstPerson = !firstPerson
    else if (e.code === 'KeyT') {
      time = times[(times.indexOf(time) + 1) % times.length]
      clock.textContent = time
      setTime(time)
    } else keys.add(e.code)
  })
  window.addEventListener('keyup', e => {
    if (keys.delete(e.code)) dirty = true
  })
  let paused = false
  window.addEventListener('focus', () => {
    paused = false
    previous = 0
  })
  window.addEventListener('blur', () => {
    paused = true
    keys.clear()
    dirty = true
    previous = 0
  })

  function tick(now: number) {
    if (paused || !map.panel.hidden) return void requestAnimationFrame(tick)
    const dt = previous ? Math.min((now - previous) / 1000, 0.1) : 0
    previous = now
    const forward = keys.has('KeyW') || keys.has('ArrowUp')
    const reverse = keys.has('KeyS') || keys.has('ArrowDown')
    const steer = Number(keys.has('KeyD') || keys.has('ArrowRight')) - Number(keys.has('KeyA') || keys.has('ArrowLeft'))
    const braking = keys.has('Space') || (reverse && car.u > 0.1) || (forward && car.u < -0.1)
    // Hold on slopes at rest. Limit reverse to about 18 km/h.
    const accelerating = (forward || reverse) && !keys.has('Space')
    if (accelerating || Math.hypot(car.u, car.v) > 0.1) {
      dirty = true
      const throttle = braking ? 0 : forward ? 1 : reverse && car.u > -4.9 ? -1 / 3 : 0
      carry = advance(car, { steer, digital: true, throttle, brake: Number(braking || car.u < -5) }, dt, carry, field, undefined, solids)
    } else {
      if (car.u || car.v) dirty = true
      car.u = car.v = car.r = car.ax = 0
      // Allow the player to set lock before moving off on a slope.
      const last = car.delta
      carry += dt
      while (carry >= step - 1e-12) {
        steerWheels(car, { steer, digital: true, throttle: 0, brake: 1 })
        carry -= step
      }
      if (car.delta !== last) dirty = true
    }
    const { x0, z0, cols, rows } = field.info
    if (car.x < x0 || car.x >= x0 + cols || car.z < z0 || car.z >= z0 + rows) reset()
    const impact = motion(car, dt)
    if (dirty || impact.active) {
      speed.textContent = Math.round(Math.hypot(car.u, car.v) * 3.6) + ' km/h'
      draw(firstPerson, dt, braking, impact)
      dirty = impact.active
    }
    requestAnimationFrame(tick)
  }
  requestAnimationFrame(tick)
  return spawn
}
