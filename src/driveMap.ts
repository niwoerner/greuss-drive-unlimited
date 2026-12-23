import { navigate, type Point, type View } from './map-navigation/navigation.ts'
import { cartography } from './map-navigation/cartography.ts'
import './map-navigation/map.css'
import type { World } from './scene.ts'
import type { Obstacles } from './sim/obstacles.ts'
import type { Car } from './sim/car.ts'

// The orthophoto and OSM points already share the same north-up metre grid.
export function driveMap(world: World, car: Car, solids: Obstacles, ground: (x: number, z: number) => number, relocate: (x: number, z: number, heading: number) => void) {
  const { cols, rows, x0, z0 } = world.field.info
  const west = x0 - .5, north = z0 - .5
  const roads = world.roads.filter(r => ['secondary','tertiary','residential','living_street','unclassified'].includes(r.highway))
  // Remote spawns can be on a service lane even where a secondary road
  // clips another part of the survey. Keep those access routes selectable.
  if (!roads.length || world.manifest?.slice?.name?.startsWith('village-')) roads.push(...world.roads.filter(r => ['track','service'].includes(r.highway)))
  const panel = document.createElement('section')
  panel.hidden = true
  panel.className = 'drive-map'
  panel.setAttribute('aria-label', 'Driving map')
  panel.innerHTML = `<header>
    <b>Greußenheim</b><output></output>
    <nav aria-label="Map controls">
      <button aria-label="Zoom out" title="Zoom out (−)">−</button>
      <button aria-label="Zoom in" title="Zoom in (+)">+</button>
      <button aria-label="Fit map" title="Fit map (Home)">Fit map</button>
    </nav></header>
    <main><canvas tabindex="0" aria-label="North-up road map" aria-describedby="map-guide"></canvas></main>
    <footer><div role="status">${cols} × ${rows} m</div>
      <span id="map-guide">Pick a road · Drag to pan · Scroll or pinch to zoom · Arrows + Enter to drive · Shift to reverse · M / Esc to return</span>
    </footer>`
  document.body.append(panel)
  const credits = document.querySelector<HTMLElement>('#credits')!
  credits.style.zIndex = '1'
  const canvas = panel.querySelector('canvas')!
  const frame = panel.querySelector('main')!
  const label = panel.querySelector('div')!
  const zoom = panel.querySelector('output')!
  const ctx = canvas.getContext('2d')!
  const paint = cartography(roads, car)

  type Destination = { x: number, z: number, heading: number, name?: string, points: number[][] }
  function pick({ x, z }: Point, reverse: boolean, scale: number) {
    let best = Math.max(3, 12 / scale)
    let hit: Destination | undefined
    for (const { points, name } of roads) {
      for (let i = 1; i < points.length; i++) {
        const [ax,,az] = points[i-1], [bx,,bz] = points[i]
        const dx = bx-ax, dz = bz-az
        const t = Math.max(0,Math.min(1,((x-ax)*dx+(z-az)*dz)/(dx*dx+dz*dz || 1)))
        const px = ax+t*dx, pz = az+t*dz
        const distance = Math.hypot(x-px,z-pz)
        if (distance >= best || !(dx || dz)) continue
        // Some OSM lines cross solid LoD2 footprints. Prefer an adjacent
        // clear point within picking range, never spawn through a wall.
        if (Math.min(px-west, west+cols-px, pz-north, north+rows-pz) < 4) continue
        const outward = (px < west+12 && dx < 0) || (px > west+cols-12 && dx > 0) ||
          (pz < north+12 && dz < 0) || (pz > north+rows-12 && dz > 0)
        const heading = Math.atan2(dx,-dz) + (outward !== reverse ? Math.PI : 0)
        if (solids.blocked(px,pz,heading)) continue
        // At some retaining walls the mapped line crosses a steep DGM bank.
        // Match the visible wheels' four contact points on the rendered mesh.
        const c = Math.cos(heading), s = Math.sin(heading)
        if (solids.blocked(px+1.5*s,pz-1.5*c,heading)) continue
        const height = (u: number, v: number) => ground(px+u*c-v*s, pz+u*s+v*c)
        if (Math.abs(height(-.79,-1.2)-height(.79,-1.2)) > .42 ||
            Math.abs(height(-.79,1.4)-height(.79,1.4)) > .42) continue
        // Avoid a bank blocking the chase camera or the road ahead.
        // Compare the centre to one metre beyond each bumper.
        const level = height(0,0)
        if (Math.abs(height(0,-3.2)-level) > .85 || Math.abs(height(0,3.2)-level) > .85) continue
        best = distance
        hit = { x:px, z:pz, heading, name, points }
      }
    }
    return hit
  }

  let scale = 1
  function render(view: View, point?: Point, reverse = false) {
    scale = view.scale
    const { width, height } = view
    const hit = point && pick(point, reverse, scale)
    ctx.setTransform(canvas.width / width, 0, 0, canvas.height / height, 0, 0)
    ctx.drawImage(world.orthophoto.image as HTMLImageElement,
      (west-view.x)*scale, (north-view.z)*scale, cols*scale, rows*scale)
    ctx.fillStyle = '#081e3180'
    ctx.fillRect(0,0,width,height)
    paint(ctx, view, hit)
    if (point?.keyboard) {
      ctx.beginPath()
      ctx.arc((point.x-view.x)*scale, (point.z-view.z)*scale, 15, 0, 2*Math.PI)
      ctx.lineWidth = 4
      ctx.strokeStyle = '#0b1c29'
      ctx.stroke()
      ctx.lineWidth = 2
      ctx.strokeStyle = '#fff'
      ctx.stroke()
    }
    canvas.style.cursor = hit ? 'pointer' : view.zoom > 1 ? 'grab' : 'crosshair'
    const text = hit ? hit.name || 'Village road' : `${cols} × ${rows} m`
    if (label.textContent !== text) label.textContent = text
    const readout = `↑ N　${Number(view.zoom.toFixed(1))}×`
    if (zoom.textContent !== readout) zoom.textContent = readout
  }

  const nav = navigate(canvas, cols, rows, west, north, {
    render,
    select(point, reverse) {
      const hit = pick(point, reverse, scale)
      if (hit) relocate(hit.x, hit.z, hit.heading)
    }
  })
  const [out, into, fit] = panel.querySelectorAll('button')
  out.onclick = () => nav.zoom(.5)
  into.onclick = () => nav.zoom(2)
  fit.onclick = nav.reset

  // Keep the backing store proportional to the screen, even for large fields.
  function size() {
    panel.style.paddingBottom = `${credits.offsetHeight + 10}px`
    const ratio = Math.min(frame.clientWidth / cols, frame.clientHeight / rows)
    const density = Math.min(devicePixelRatio, 2)
    canvas.style.width = `${cols*ratio}px`
    canvas.style.height = `${rows*ratio}px`
    canvas.width = Math.round(cols*ratio*density)
    canvas.height = Math.round(rows*ratio*density)
  }
  window.addEventListener('resize', () => {
    if (panel.hidden) return
    size()
    nav.resize()
  })
  function draw() {
    size()
    nav.reset()
    canvas.focus({ preventScroll: true })
  }
  return { panel, draw }
}
