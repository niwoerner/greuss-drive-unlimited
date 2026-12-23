// Optional local inspection mode. The benchmark never starts this loop.
import { advance, createCar, steerWheels, step, type Car } from './sim/car.ts'
import type { World } from './scene.ts'
import type { Obstacles } from './sim/obstacles.ts'
import { impactMotion, type Motion } from './impact.ts'
import type { RoadSurface } from './sim/roadSurface.ts'
import { instruments, previewSound } from './motor.ts'
import { previewPedals } from './pedals.ts'
import './drive.css'
import { orbitCamera, type Orbit } from './orbit.ts'
import { driveHud } from './driveHud.ts'
import { driveMap } from './driveMap.ts'

export function drive(car: Car, world: World, solids: Obstacles, surface: RoadSurface, ground: (x: number, z: number) => number, setTime: (time: string) => void, draw: (firstPerson: boolean, dt: number, braking: boolean, motion: Motion, view: Orbit) => void) {
  const { field } = world
  const engine = instruments()
  const sound = previewSound()
  const motion = impactMotion()
  const start = { ...car }
  const keys = new Set<string>()
  const controls = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowLeft', 'ArrowDown', 'ArrowRight', 'Space', 'KeyR', 'KeyC', 'KeyT', 'KeyG', 'KeyH']
  const times = ['08:00', '15:00', '19:30', '20:45', '21:30', '22:00']
  let time = new URLSearchParams(location.search).get('time') ?? '15:00'
  const { panel: hud, clock, audio, update } = driveHud(world, time)

  let firstPerson = !new URLSearchParams(location.search).has('chase')
  let carry = 0
  let settle = 0
  let previous = 0
  let dirty = true
  const orbit = orbitCamera(document.querySelector<HTMLCanvasElement>('body > canvas')!,
    () => !firstPerson && map.panel.hidden, () => { dirty = true })
  function reset() {
    orbit.reset()
    Object.assign(car, start)
    settle = 0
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
  const map = driveMap(world, car, solids, ground, (x, z, heading) => {
    spawn(x, z, heading)
    toggleMap()
  })
  let paused = false
  function toggleMap() {
    keys.clear()
    dirty = true
    previous = 0
    map.panel.hidden = !map.panel.hidden
    sound.suspend(!map.panel.hidden || paused)
    if (!map.panel.hidden) map.draw()
  }
  if (new URLSearchParams(location.search).has('map')) toggleMap()
  window.addEventListener('keydown', e => {
    if (e.metaKey || e.ctrlKey || e.altKey || e.repeat) return
    if (e.code === 'KeyM' || (!map.panel.hidden && e.code === 'Escape')) return toggleMap()
    if (!map.panel.hidden || !controls.includes(e.code)) return
    e.preventDefault()
    dirty = true
    if (e.code === 'KeyG') audio.textContent = sound.toggle() ? 'G sound on' : 'G sound off'
    else if (e.code === 'KeyH') hud.hidden = !hud.hidden
    else if (e.code === 'KeyR') reset()
    else if (e.code === 'KeyC') {
      firstPerson = !firstPerson
      orbit.reset()
    }
    else if (e.code === 'KeyT') {
      time = times[(times.indexOf(time) + 1) % times.length]
      clock.textContent = time
      setTime(time)
    } else keys.add(e.code)
  })
  window.addEventListener('keyup', e => {
    if (keys.delete(e.code)) dirty = true
  })
  window.addEventListener('focus', () => {
    paused = false
    sound.suspend(!map.panel.hidden)
    previous = 0
  })
  window.addEventListener('blur', () => {
    paused = true
    sound.suspend(true)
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
    const hold = keys.has('Space') || (forward && reverse)
    const braking = hold || (reverse && car.u > 0.1) || (forward && car.u < -0.1)
    // Hold on slopes at rest. Limit reverse to about 18 km/h.
    const accelerating = (forward || reverse) && !hold
    if (accelerating || Math.hypot(car.u, car.v) > 0.1) {
      dirty = true
      const { throttle, brake } = previewPedals(car.u, forward, reverse, braking)
      carry = advance(car, { steer, digital: true, throttle, brake }, dt, carry, field, undefined, solids, surface)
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
    if (Math.hypot(car.u,car.v) > .1) settle = .65
    else settle = Math.max(0,settle-dt)
    if (dirty || impact.active || settle > 0) {
      const readout = engine(car, accelerating && !braking, dt)
      sound.update(car, readout, firstPerson)
      update(car,readout)
      draw(firstPerson, dt, braking, impact, orbit.update(Math.abs(car.u),dt))
      dirty = impact.active || settle > 0
    }
    requestAnimationFrame(tick)
  }
  requestAnimationFrame(tick)
  return spawn
}
