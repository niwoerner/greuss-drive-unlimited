// Optional local inspection mode. The benchmark never starts this loop.
import { createCar, type Car } from './sim/car.ts'
import type { World } from './scene.ts'
import type { Obstacles } from './sim/obstacles.ts'
import { impactMotion, type Motion } from './impact.ts'
import type { RoadSurface } from './sim/roadSurface.ts'
import { instruments, previewSound } from './motor.ts'
import { driveInput } from './driveInput.ts'
import './drive.css'
import { orbitCamera, type Orbit } from './orbit.ts'
import { driveHud } from './driveHud.ts'
import { driveMap } from './driveMap.ts'

export function drive(car: Car, world: World, solids: Obstacles, surface: RoadSurface, ground: (x: number, z: number) => number, setTime: (time: string) => void, draw: (firstPerson: boolean, dt: number, braking: boolean, motion: Motion, view: Orbit, brakeTap: boolean) => void, addMenu?: (panel: HTMLElement) => void) {
  const { field } = world
  const engine = instruments()
  const sound = previewSound()
  const motion = impactMotion()
  const start = { ...car }
  const controls = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowLeft', 'ArrowDown', 'ArrowRight', 'Space', 'KeyR', 'KeyC', 'KeyT', 'KeyG', 'KeyH']
  const times = ['08:00', '15:00', '19:30', '20:45', '21:30', '22:00']
  let time = new URLSearchParams(location.search).get('time') ?? '15:00'
  const { panel: hud, clock, audio, update } = driveHud(world, time)

  const params = new URLSearchParams(location.search)
  const assisted = !params.has('simulation')
  let firstPerson = !params.has('chase')
  const keys = driveInput(car, field, assisted, solids, surface)
  let settle = 0
  let dirty = true
  const orbit = orbitCamera(document.querySelector<HTMLCanvasElement>('body > canvas')!,
    () => !firstPerson && map.panel.hidden, () => { dirty = true })
  function reset() {
    orbit.reset()
    Object.assign(car, start)
    settle = 0
    keys.clear()
    dirty = true
  }
  function spawn(x: number, z: number, heading: number) {
    const { x0, z0, cols, rows } = field.info
    if (x < x0 || z < z0 || x >= x0 + cols || z >= z0 + rows) return
    if (solids.blocked(x, z, heading)) throw new Error('Obstructed driving start')
    Object.assign(start, createCar(field, x, z, heading))
    reset()
  }
  const map = driveMap(world, car, solids, ground, (x, z, heading) => {
    spawn(x, z, heading)
    toggleMap()
  })
  let paused = false
  addMenu?.(map.panel)
  function toggleMap() {
    keys.clear()
    dirty = true
    map.panel.hidden = !map.panel.hidden
    sound.suspend(!map.panel.hidden || paused)
    if (!map.panel.hidden) map.draw()
  }
  if (new URLSearchParams(location.search).has('map')) toggleMap()
  window.addEventListener('keydown', e => {
    if (e.metaKey || e.ctrlKey || e.altKey || e.repeat) return
    if (e.code === 'KeyM' || (!map.panel.hidden && e.code === 'Escape')) return toggleMap()
    if (paused || !map.panel.hidden || !controls.includes(e.code)) return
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
    } else keys.press(e.code, e.timeStamp)
  })
  window.addEventListener('keyup', e => {
    if (keys.release(e.code, e.timeStamp)) dirty = true
  })
  window.addEventListener('focus', () => {
    paused = false
    sound.suspend(!map.panel.hidden)
  })
  window.addEventListener('blur', () => {
    paused = true
    sound.suspend(true)
    keys.clear()
    dirty = true
  })

  function tick(now: number) {
    if (paused || !map.panel.hidden) return void requestAnimationFrame(tick)
    const { dt, changed, braking, accelerating, brakeTap } = keys.frame(now)
    if (changed) dirty = true
    const { x0, z0, cols, rows } = field.info
    if (car.x < x0 || car.x >= x0 + cols || car.z < z0 || car.z >= z0 + rows) reset()
    const impact = motion(car, dt)
    if (Math.hypot(car.u,car.v) > .1) settle = .65
    else settle = Math.max(0,settle-dt)
    if (dirty || impact.active || settle > 0) {
      const readout = engine(car, accelerating && !braking, dt)
      sound.update(car, readout, firstPerson)
      update(car,readout)
      draw(firstPerson, dt, braking, impact, orbit.update(Math.abs(car.u),dt), brakeTap)
      // A stopped car needs one more draw to switch the lamps off.
      dirty = impact.active || settle > 0 || (!firstPerson && brakeTap)
    }
    requestAnimationFrame(tick)
  }
  requestAnimationFrame(tick)
  return spawn
}
