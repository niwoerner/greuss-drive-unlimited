import type { World } from './scene.ts'
import type { Obstacles } from './sim/obstacles.ts'
import type { Car } from './sim/car.ts'

// The orthophoto and OSM points already share the same north-up metre grid.
export function driveMap(world: World, car: Car, solids: Obstacles, ground: (x: number, z: number) => number, relocate: (x: number, z: number, heading: number) => void) {
  const { cols, rows, x0, z0 } = world.field.info
  const west = x0 - .5, north = z0 - .5
  const roads = world.roads.filter(r => ['secondary','tertiary','residential','living_street','unclassified'].includes(r.highway))
  // Some outlying areas are served exclusively by tracks and access roads.
  if (!roads.length) roads.push(...world.roads.filter(r => ['track','service'].includes(r.highway)))
  const panel = document.createElement('section')
  panel.hidden = true
  panel.style.cssText = 'position:fixed;inset:0;background:#101b20;color:white;text-align:center;font:14px system-ui'
  panel.innerHTML = `<header style="height:64px;display:grid;align-content:center">
    <b style="font-size:20px">Greußenheim</b>
    <span>Pick a road · Shift-click to face the other way · M / Esc to return</span></header>
    <canvas aria-label="North-up road map" style="margin:auto;cursor:crosshair;max-width:100%;max-height:calc(100% - 115px)"></canvas>
    <div style="padding-top:6px"></div>`
  document.body.append(panel)
  document.querySelector<HTMLElement>('#credits')!.style.zIndex = '1'
  const canvas = panel.querySelector('canvas')!
  const label = panel.querySelector('div')!
  canvas.width = cols * 2
  canvas.height = rows * 2
  const ctx = canvas.getContext('2d')!
  ctx.setTransform(2, 0, 0, 2, -2*west, -2*north)
  const paths = new Path2D()
  for (const { points } of roads) {
    paths.moveTo(points[0][0], points[0][2])
    for (const [x,,z] of points) paths.lineTo(x,z)
  }

  type Destination = { x: number, z: number, heading: number, name?: string, points: number[][] }
  function draw(target?: Destination) {
    ctx.drawImage(world.orthophoto.image as HTMLImageElement, west, north, cols, rows)
    ctx.fillStyle = '#081e3180'
    ctx.fillRect(west,north,cols,rows)
    ctx.lineJoin = ctx.lineCap = 'round'
    ctx.strokeStyle = '#0c141d99'
    ctx.lineWidth = 5
    ctx.stroke(paths)
    ctx.strokeStyle = '#fff3d4d9'
    ctx.lineWidth = 2.4
    ctx.stroke(paths)
    if (target) {
      ctx.strokeStyle = '#ffae45'
      ctx.lineWidth = 4
      for (const { name, points } of roads) {
        if (points !== target.points && (!name || name !== target.name)) continue
        ctx.beginPath()
        for (const [x,,z] of points) ctx.lineTo(x,z)
        ctx.stroke()
      }
    }
    marker(car, '#ff602d')
    if (target) marker(target, '#166d91')
    label.textContent = target ? target.name || 'Village road' : `↑ N   ·   ${cols} × ${rows} m`
  }
  function marker(p: Pick<Car, 'x' | 'z' | 'heading'>, color: string) {
    ctx.save()
    ctx.translate(p.x,p.z)
    ctx.rotate(p.heading)
    ctx.lineWidth = 2.4
    ctx.beginPath()
    ctx.moveTo(0,-14)
    ctx.lineTo(9,10)
    ctx.lineTo(0,6)
    ctx.lineTo(-9,10)
    ctx.closePath()
    ctx.fillStyle = color
    ctx.fill()
    ctx.strokeStyle = 'white'
    ctx.stroke()
    ctx.restore()
  }
  let pointer: MouseEvent | undefined
  function pick(e: MouseEvent, reverse = e.shiftKey) {
    const rect = canvas.getBoundingClientRect()
    const x = west + cols * (e.clientX-rect.left)/rect.width
    const z = north + rows * (e.clientY-rect.top)/rect.height
    let best = Math.max(12, 12 * cols / rect.width)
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
        const east = west + cols, south = north + rows
        if (Math.min(px-west, east-px, pz-north, south-pz) < 4) continue
        const outward = (px < west+12 && dx < 0) || (px > east-12 && dx > 0) ||
          (pz < north+12 && dz < 0) || (pz > south-12 && dz > 0)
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
    draw(hit)
    canvas.style.cursor = hit ? 'pointer' : 'crosshair'
    return hit
  }
  canvas.onmousemove = e => {
    pointer = e
    pick(e)
  }
  canvas.onmouseleave = () => {
    pointer = undefined
    draw()
  }
  function updateDirection(e: KeyboardEvent) {
    if (!panel.hidden && pointer && e.key === 'Shift' && !e.repeat) pick(pointer, e.shiftKey)
  }
  window.addEventListener('keydown', updateDirection)
  window.addEventListener('keyup', updateDirection)
  canvas.onclick = e => {
    const hit = pick(e)
    if (hit) relocate(hit.x, hit.z, hit.heading)
  }
  return { panel, draw }
}
