import type { World } from './scene.ts'
import type { Car } from './sim/car.ts'

// The orthophoto and OSM points already share the same north-up metre grid.
export function driveMap(world: World, car: Car, relocate: (x: number, z: number, heading: number) => void) {
  const { cols, rows, x0, z0 } = world.field.info
  const west = x0 - .5, north = z0 - .5
  const roads = world.roads.filter(r => ['secondary','tertiary','residential','living_street','unclassified'].includes(r.highway))
  const panel = document.createElement('section')
  panel.hidden = true
  panel.style.cssText = 'position:fixed;inset:0;background:#101b20;color:white;text-align:center;font:14px system-ui'
  panel.innerHTML = `<header style="height:64px;display:grid;align-content:center">
    <b style="font-size:20px">Greußenheim</b>
    <span>Pick a road to drive · M / Esc to return</span></header>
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

  function draw() {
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
    ctx.save()
    ctx.translate(car.x,car.z)
    ctx.rotate(car.heading)
    ctx.beginPath()
    ctx.moveTo(0,-14)
    ctx.lineTo(9,10)
    ctx.lineTo(0,6)
    ctx.lineTo(-9,10)
    ctx.closePath()
    ctx.fillStyle = '#ff602d'
    ctx.fill()
    ctx.strokeStyle = 'white'
    ctx.stroke()
    ctx.restore()
    label.textContent = '↑ N   ·   700 × 600 m'
  }
  function pick(e: MouseEvent) {
    const rect = canvas.getBoundingClientRect()
    const x = west + cols * (e.clientX-rect.left)/rect.width
    const z = north + rows * (e.clientY-rect.top)/rect.height
    let best = Math.max(9, 12 * cols / rect.width)
    let hit
    for (const { points, name } of roads) {
      for (let i = 1; i < points.length; i++) {
        const [ax,,az] = points[i-1], [bx,,bz] = points[i]
        const dx = bx-ax, dz = bz-az
        const t = Math.max(0,Math.min(1,((x-ax)*dx+(z-az)*dz)/(dx*dx+dz*dz || 1)))
        const px = ax+t*dx, pz = az+t*dz
        const distance = Math.hypot(x-px,z-pz)
        if (distance >= best || !(dx || dz)) continue
        best = distance
        const outward = (Math.abs(px) > cols/2-12 && px*dx > 0) || (Math.abs(pz) > rows/2-12 && pz*dz > 0)
        hit = { x:px, z:pz, heading:Math.atan2(dx,-dz) + (outward ? Math.PI : 0), name }
      }
    }
    label.textContent = hit ? hit.name || 'Village road' : 'Choose a highlighted road'
    canvas.style.cursor = hit ? 'pointer' : 'crosshair'
    return hit
  }
  canvas.onmousemove = pick
  canvas.onclick = e => {
    const hit = pick(e)
    if (hit) relocate(hit.x, hit.z, hit.heading)
  }
  return { panel, draw }
}
