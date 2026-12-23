import type { World } from '../scene.ts'
import type { Car } from '../sim/car.ts'

type Marker = Pick<Car, 'x' | 'z' | 'heading'>
type View = { x: number, z: number, scale: number, width: number, height: number }
type Target = Marker & { name?: string, points: number[][] }

// Compile the static network once. Keep stroke widths, labels and arrows in
// screen pixels so the overview stays legible and zoom doesn't hide junctions.
export function cartography(roads: World['roads'], car: Marker) {
  const local = new Path2D(), main = new Path2D()
  const ways = roads.map(({ highway, name, points }) => {
    const major = highway === 'secondary' || highway === 'tertiary'
    const path = new Path2D()
    for (const [x,,z] of points) path.lineTo(x,z)
    const layer = major ? main : local
    layer.addPath(path)
    return { major, name, points, path }
  }).sort((a,b) => Number(b.major) - Number(a.major) || b.points.length - a.points.length)

  return function paint(ctx: CanvasRenderingContext2D, view: View, target?: Target) {
    const { x, z, width, height, scale } = view
    const sx = (u: number) => (u - x) * scale
    const sy = (v: number) => (v - z) * scale
    ctx.save()
    ctx.lineJoin = ctx.lineCap = 'round'
    ctx.save()
    ctx.scale(scale, scale)
    ctx.translate(-x, -z)
    function stroke(path: Path2D, size: number, color: string) {
      ctx.lineWidth = size / scale
      ctx.strokeStyle = color
      ctx.stroke(path)
    }
    const size = Math.min(7, Math.max(1.5, 2.8 * Math.sqrt(scale)))
    stroke(local, size + 2, '#0b1c29bd')
    stroke(main, size * 1.65 + 2, '#0b1c29')
    stroke(local, size, '#e1ebee')
    stroke(main, size * 1.65, '#ffd27e')
    if (target) {
      for (const way of ways) {
        if (way.points !== target.points && (!target.name || way.name !== target.name)) continue
        stroke(way.path, size * 1.65 + 3, '#093b53')
        stroke(way.path, size * 1.65 + 1, '#5de3ff')
      }
    }
    ctx.restore()

    // Reserve room for both markers before placing a single name per street.
    const reserve = (p: Marker) => ({ cx: sx(p.x), cy: sy(p.z), w: 25, h: 25 })
    const occupied = [reserve(car)]
    if (target) occupied.push(reserve(target))
    const named = new Set<string>()
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.strokeStyle = '#091d2b'
    ctx.lineWidth = 4
    for (const { major, name, points } of ways) {
      if (!name || named.has(name)) continue
      ctx.font = major ? '700 13px system-ui' : '600 12px system-ui'
      const half = ctx.measureText(name).width / 2
      // Compiled points are at most two metres apart. Take a chord over
      // the visible part and reject bends that pull the text off its road.
      const visible = points.filter(([u,,v]) =>
        sx(u) >= 0 && sx(u) <= width && sy(v) >= 0 && sy(v) <= height)
      if (visible.length < 3) continue
      for (const fraction of [.5, .25, .75]) {
        const mid = Math.floor(visible.length * fraction)
        const [u,,v] = visible[mid]
        const cx = sx(u), cy = sy(v)
        const distance = (i: number) => Math.hypot(visible[i][0]-u, visible[i][2]-v) * scale
        let a = mid, b = mid
        while (a > 0 && distance(a) < half) a--
        while (b < visible.length - 1 && distance(b) < half) b++
        if (distance(a) < half || distance(b) < half) continue
        const dx = visible[b][0] - visible[a][0], dz = visible[b][2] - visible[a][2]
        if (Math.hypot(dx,dz) * scale < 1.92 * half) continue
        const angle = Math.atan2(dz,dx) - (dx < 0 ? Math.PI : 0)
        const lateral = ([px,,pz]: number[]) =>
          Math.abs((px-u) * Math.sin(angle) - (pz-v) * Math.cos(angle)) * scale
        if (lateral(visible[a]) > 10 || lateral(visible[b]) > 10) continue
        const w = Math.abs(Math.cos(angle)) * half + 12
        const h = Math.abs(Math.sin(angle)) * half + 12
        if (cx < w || cx > width-w || cy < h || cy > height-h) continue
        if (occupied.some(p => Math.abs(cx-p.cx) < w+p.w && Math.abs(cy-p.cy) < h+p.h)) continue
        ctx.save()
        ctx.translate(cx,cy)
        ctx.rotate(angle)
        ctx.fillStyle = name === target?.name ? '#91f4ff' : major ? '#ffe3ad' : '#fff'
        ctx.strokeText(name,0,0)
        ctx.fillText(name,0,0)
        ctx.restore()
        occupied.push({ cx, cy, w, h })
        named.add(name)
        break
      }
    }

    function marker(p: Marker, color: string) {
      ctx.save()
      ctx.translate(sx(p.x),sy(p.z))
      ctx.rotate(p.heading)
      ctx.beginPath()
      ctx.moveTo(0,-17)
      ctx.lineTo(10,11)
      ctx.lineTo(0,6)
      ctx.lineTo(-10,11)
      ctx.closePath()
      ctx.lineWidth = 5
      ctx.strokeStyle = '#0b1c29'
      ctx.stroke()
      ctx.lineWidth = 2.5
      ctx.strokeStyle = '#fff'
      ctx.stroke()
      ctx.fillStyle = color
      ctx.fill()
      ctx.restore()
    }
    marker(car, '#ff602d')
    if (target) marker(target, '#0087ad')
    ctx.restore()
  }
}
