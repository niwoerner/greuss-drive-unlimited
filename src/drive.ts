// Optional local inspection mode. The benchmark never starts this loop.
import { advance, createCar, type Car } from './sim/car.ts'
import type { World } from './scene.ts'
import { driveMap } from './driveMap.ts'

export function drive(car: Car, world: World, draw: (firstPerson: boolean) => void) {
  const { field } = world
  const start = { ...car }
  const keys = new Set<string>()
  const controls = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowLeft', 'ArrowDown', 'ArrowRight', 'Space', 'KeyR', 'KeyC']
  const hud = document.createElement('div')
  hud.style.cssText = 'position:fixed;top:14px;left:14px;padding:8px 12px;border-radius:6px;color:white;background:#101820bd;font:13px system-ui'
  const speed = document.createElement('strong')
  hud.append(speed, '  ·  WASD / ↑←↓→   ·   Space brake   ·   C camera   ·   R reset   ·   M map')
  document.body.append(hud)

  let firstPerson = true
  let carry = 0
  let previous = 0
  let dirty = true
  function reset() {
    Object.assign(car, start)
    carry = 0
    keys.clear()
    dirty = true
  }
  const map = driveMap(world, car, (x, z, heading) => {
    Object.assign(start, createCar(field, x, z, heading))
    reset()
    toggleMap()
  })
  function toggleMap() {
    keys.clear()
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
    else keys.add(e.code)
  })
  window.addEventListener('keyup', e => keys.delete(e.code))
  window.addEventListener('blur', () => {
    keys.clear()
    previous = 0
  })

  function tick(now: number) {
    if (!map.panel.hidden) return void requestAnimationFrame(tick)
    const dt = previous ? Math.min((now - previous) / 1000, 0.1) : 0
    previous = now
    const forward = keys.has('KeyW') || keys.has('ArrowUp')
    const reverse = keys.has('KeyS') || keys.has('ArrowDown')
    const steer = Number(keys.has('KeyD') || keys.has('ArrowRight')) - Number(keys.has('KeyA') || keys.has('ArrowLeft'))
    const braking = keys.has('Space') || (reverse && car.u > 0.1) || (forward && car.u < -0.1)
    // Hold on slopes at rest. Keep reversing within the low-speed steering model.
    const accelerating = (forward || reverse) && !keys.has('Space')
    if (accelerating || Math.hypot(car.u, car.v) > 0.1) {
      dirty = true
      const throttle = braking ? 0 : forward ? 1 : reverse && car.u > -1.4 ? -1 / 3 : 0
      carry = advance(car, { steer, throttle, brake: Number(braking || car.u < -1.5) }, dt, carry, field)
    } else {
      if (car.u || car.v) dirty = true
      car.u = car.v = car.r = 0
    }
    const { x0, z0, cols, rows } = field.info
    if (car.x < x0 || car.x >= x0 + cols || car.z < z0 || car.z >= z0 + rows) reset()
    if (dirty) {
      speed.textContent = Math.round(Math.hypot(car.u, car.v) * 3.6) + ' km/h'
      draw(firstPerson)
      dirty = false
    }
    requestAnimationFrame(tick)
  }
  requestAnimationFrame(tick)
}
