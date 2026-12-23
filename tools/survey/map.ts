// North-up, local-metre map. Draw only the survey data, without external tiles.
import type { Facade, Road, SurveyBuilding } from './geo.ts'
import { priority } from './capture-view.ts'
import type { Sightlines } from './geo-visibility.ts'
import './map.css'

type Front = Facade & { sightlines?: Sightlines }
type Entry = SurveyBuilding & { qa?: { quality: number } }
type Missing = { wayId: number; footprint: number[][] }
type Extent = { minX: number; maxX: number; minZ: number; maxZ: number }
const green = '#267666', amber = '#ce8435', red = '#ad4541', purple = '#807099'
const legend = {
  Sightlines: { Clear: green, Partial: amber, Blocked: red, '>45 m': purple },
  DOM20: { 'No hits': green, Some: amber, All: red, Unknown: '#82919a' },
  Captures: { Captured: green, Pending: amber, 'Outside game': '#82919a' },
  Quality: { '65–100': green, '50–64': amber, '0–49': red }
}
type Mode = keyof typeof legend

function shape(points: number[][], closed = true) {
  const path = new Path2D()
  for (const point of points) path.lineTo(point[0], point[closed ? 1 : 2])
  if (closed) path.closePath()
  return path
}

function bounds(points: number[][]): Extent {
  const xs = points.map(p => p[0]), zs = points.map(p => p[1])
  return { minX: Math.min(...xs), maxX: Math.max(...xs), minZ: Math.min(...zs), maxZ: Math.max(...zs) }
}

export function mountMap(el: HTMLElement, buildings: Entry[], facades: Front[],
  onSelect: (id: string) => void, captured = new Set<string>(), missing: Missing[] = []) {
  el.innerHTML = `
    <div class="sv-map">
      <canvas tabindex="0" aria-label="Building coverage. Arrow keys pan, plus and minus zoom, Enter selects the nearest building."></canvas>
      <div class="sv-controls">
        <select aria-label="Coverage layer"><option>Sightlines</option><option>DOM20</option><option>Captures</option><option>Quality</option></select>
        <button type="button" title="Fit the game area" data-view="core">Village</button>
        <button type="button" title="Fit all filtered buildings" data-view="all">Fit</button>
        <button type="button" title="Zoom to the active camera and building" data-view="focus">Focus</button>
      </div>
      <div class="sv-zoom">
        <button type="button" aria-label="Zoom in">+</button>
        <button type="button" aria-label="Zoom out">−</button>
      </div>
      <div class="sv-legend"></div>
      <div class="sv-warning" role="status" hidden>Road overlay unavailable</div>
      <div class="sv-tip" hidden></div>
    </div>`
  const canvas = el.querySelector('canvas')!
  const ctx = canvas.getContext('2d')!
  const tip = el.querySelector<HTMLElement>('.sv-tip')!
  const key = el.querySelector<HTMLElement>('.sv-legend')!
  const layer = el.querySelector('select')!
  const buildingsById = new Map(buildings.map(b => [b.id, b]))
  const fronts = new Map(facades.map(f => [f.id, f]))
  const shapes = buildings.map(b => ({ b, path: shape(b.footprint), ...bounds(b.footprint) }))
  const extras = missing.map(m => ({ ...m, path: shape(m.footprint) }))
  const core = buildings.filter(b => b.inWorld !== false)
  const village = bounds((core.length ? core : buildings).flatMap(b => b.footprint))
  const roads: { road: Road; path: Path2D }[] = []
  let active: Entry | undefined, front: Front | undefined
  let trackSelection = false
  let filtered = new Set(buildingsById.keys())
  let mode: Mode = 'Sightlines'
  let width = 0, height = 0, ratio = 1, cx = 0, cz = 0, scale = 1, anim = 0
  const screenX = (x: number) => (x - cx) * scale + width / 2
  const screenY = (z: number) => (z - cz) * scale + height / 2

  function color(b: Entry) {
    if (mode === 'Captures') return captured.has(b.id) ? green : b.inWorld === false ? '#82919a' : amber
    if (mode === 'Quality') {
      const q = b.qa?.quality
      return q === undefined ? '#82919a' : q >= 65 ? green : q >= 50 ? amber : red
    }
    const f = fronts.get(b.primaryFacadeId ?? '')
    if (mode === 'DOM20') {
      const s = f?.sightlines?.surface
      if (!s || s.sampled === s.unknown) return '#82919a'
      return s.blocked === s.sampled ? red : s.blocked > 0 ? amber : s.unknown ? '#82919a' : green
    }
    const open = f?.sightlines?.openFraction ?? f?.visibleFraction
    if (!f || !open) return red
    if (f.distanceM > 45) return purple
    return open === 1 ? green : amber
  }

  function updateLegend() {
    mode = layer.value as Mode
    layer.title = {
      Sightlines: 'Primary wall visible in plan, ignoring obstacle heights',
      DOM20: 'Raised surface hits along the primary camera rays, including treetops and eaves',
      Captures: 'Buildings with at least one saved game view',
      Quality: 'Reconstruction evidence score'
    }[mode]
    key.replaceChildren()
    const labels = Object.entries(legend[mode])
    if (extras.length) labels.push(['OSM?', ''])
    for (const [label, color] of labels) {
      const row = document.createElement('span')
      const dot = document.createElement('i')
      if (color) dot.style.backgroundColor = color
      else dot.style.border = '1px dashed #7b427a'
      row.append(dot, label)
      key.append(row)
    }
    redraw()
  }

  // Place one readable label per visible street, preferring the four survey
  // corridors. Keep the text upright and avoid overlapping the controls.
  function labels() {
    if (scale < 0.3) return
    const occupied: number[][] = [], seen = new Set<string>()
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.font = '600 11px system-ui'
    ctx.lineWidth = 3
    ctx.strokeStyle = '#faf9f5'
    ctx.fillStyle = '#263f40'
    for (const { road } of roads) {
      const { name, points } = road
      if (!name || seen.has(name) || (scale < 1.1 && priority(name) === 4)) continue
      const half = ctx.measureText(name).width / 2 + 5
      for (let t = 0; t < points.length; t += 6) {
        const i = Math.floor((points.length / 2 + t) % points.length)
        const x = screenX(points[i][0]), y = screenY(points[i][2])
        if (x < half || x > width - half || y < 62 || y > height - 58) continue
        const a = points[Math.max(0, i - 6)], b = points[Math.min(i + 6, points.length - 1)]
        const angle = Math.atan((b[2] - a[2]) / (b[0] - a[0])) || 0
        const w = Math.abs(Math.cos(angle)) * half + 9, h = Math.abs(Math.sin(angle)) * half + 9
        if (occupied.some(([u, v, p, q]) => Math.abs(x - u) < w + p && Math.abs(y - v) < h + q)) continue
        occupied.push([x, y, w, h])
        seen.add(name)
        ctx.save()
        ctx.translate(x, y)
        ctx.rotate(angle)
        ctx.strokeText(name, 0, 0)
        ctx.fillText(name, 0, 0)
        ctx.restore()
        break
      }
    }
  }

  function selection() {
    if (!active || !filtered.has(active.id)) return
    const outline = shape(active.footprint.map(([x, z]) => [screenX(x), screenY(z)]))
    ctx.lineWidth = 5
    ctx.strokeStyle = '#fff'
    ctx.stroke(outline)
    ctx.fillStyle = '#f6bd63'
    ctx.fill(outline)
    ctx.strokeStyle = '#172c2f'
    ctx.lineWidth = 2
    ctx.stroke(outline)
    if (!front) return
    const { camera, start, end } = front
    const x = screenX(camera.x), y = screenY(camera.z)
    const mx = screenX((start[0] + end[0]) / 2), my = screenY((start[1] + end[1]) / 2)
    if (scale < 1.6) {
      ctx.beginPath()
      ctx.arc(mx, my, 11, 0, 2 * Math.PI)
      ctx.strokeStyle = '#182f31'
      ctx.stroke()
    }
    const wall = (u: number) => [screenX(start[0] + (end[0] - start[0]) * u),
      screenY(start[1] + (end[1] - start[1]) * u)]
    ctx.fillStyle = '#e9531b22'
    ctx.fill(shape([[x, y], wall(0), wall(1)]))
    ctx.beginPath()
    ctx.moveTo(x, y)
    ctx.lineTo(mx, my)
    ctx.setLineDash([4, 3])
    ctx.stroke()
    ctx.setLineDash([])
    ctx.beginPath()
    ctx.moveTo(screenX(start[0]), screenY(start[1]))
    ctx.lineTo(screenX(end[0]), screenY(end[1]))
    ctx.strokeStyle = '#e9531b'
    ctx.lineWidth = 4
    ctx.stroke()
    for (const [a, b] of front.sightlines?.blockedM ?? []) {
      const from = wall(a / front.widthM), to = wall(b / front.widthM)
      ctx.fillStyle = '#96274344'
      ctx.fill(shape([[x, y], from, to]))
      ctx.strokeStyle = '#86263e'
      ctx.stroke(shape([from, to]))
    }
    ctx.beginPath()
    ctx.arc(x, y, 4, 0, 2 * Math.PI)
    ctx.fillStyle = '#182f31'
    ctx.fill()
    ctx.strokeStyle = '#fff'
    ctx.lineWidth = 1.5
    ctx.stroke()
  }

  function scaleBar() {
    const metres = 60 / scale
    const pow = 10 ** Math.floor(Math.log10(metres))
    const step = (metres / pow >= 5 ? 5 : metres / pow >= 2 ? 2 : 1) * pow
    const right = width - 12, y = height - 14
    ctx.beginPath()
    ctx.moveTo(right - step * scale, y - 4)
    ctx.lineTo(right - step * scale, y)
    ctx.lineTo(right, y)
    ctx.lineTo(right, y - 4)
    ctx.lineWidth = 4
    ctx.strokeStyle = '#faf9f5'
    ctx.stroke()
    ctx.lineWidth = 1.5
    ctx.strokeStyle = '#182f31'
    ctx.stroke()
    ctx.font = '600 11px ui-monospace, monospace'
    ctx.textAlign = 'right'
    ctx.textBaseline = 'bottom'
    ctx.strokeStyle = '#faf9f5'
    ctx.lineWidth = 3
    ctx.strokeText(step + ' m', right, y - 5)
    ctx.fillStyle = '#182f31'
    ctx.fillText(step + ' m', right, y - 5)
    ctx.textAlign = 'center'
    ctx.strokeText('N', width - 27, 98)
    ctx.fillText('N', width - 27, 98)
    ctx.fill(shape([[width - 27, 99], [width - 21, 116], [width - 27, 112], [width - 33, 116]]))
  }

  function draw() {
    anim = 0
    if (!width || !height) return
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
    ctx.clearRect(0, 0, width, height)
    ctx.save()
    ctx.translate(screenX(0), screenY(0))
    ctx.scale(scale, scale)
    ctx.lineJoin = ctx.lineCap = 'round'
    for (const { road, path } of roads) {
      ctx.strokeStyle = road.highway === 'track' ? '#d9ded5' : '#fdfbf6'
      ctx.lineWidth = Math.max(1 / scale, road.width)
      ctx.stroke(path)
    }
    for (const { b, path, minX, maxX, minZ, maxZ } of shapes) {
      if (screenX(maxX) < 0 || screenX(minX) > width || screenY(maxZ) < 0 || screenY(minZ) > height) continue
      ctx.fillStyle = filtered.has(b.id) ? color(b) : '#cdd6cc'
      ctx.fill(path)
      if (scale < 0.3) ctx.fillRect(minX, minZ, 1.8 / scale, 1.8 / scale)
      else if (scale > 0.9) {
        ctx.strokeStyle = '#faf9f5'
        ctx.lineWidth = 0.8 / scale
        ctx.stroke(path)
      }
    }
    ctx.setLineDash([3 / scale, 2 / scale])
    ctx.fillStyle = '#7b427a17'
    ctx.strokeStyle = '#7b427a'
    ctx.lineWidth = 1.5 / scale
    for (const { path } of extras) {
      ctx.fill(path)
      ctx.stroke(path)
    }
    ctx.restore()
    labels()
    selection()
    scaleBar()
  }
  function redraw() {
    if (!anim) anim = requestAnimationFrame(draw)
  }

  function fit(box: Extent) {
    cx = (box.minX + box.maxX) / 2
    cz = (box.minZ + box.maxZ) / 2
    scale = Math.max(0.02, Math.min(20, (width - 72) / (box.maxX - box.minX), (height - 110) / (box.maxZ - box.minZ)))
    redraw()
  }
  function focus() {
    if (!active) return
    trackSelection = true
    const points = active.footprint.slice()
    if (front) points.push([front.camera.x, front.camera.z])
    const b = bounds(points)
    fit({ minX: b.minX - 10, maxX: b.maxX + 10, minZ: b.minZ - 10, maxZ: b.maxZ + 10 })
  }
  function zoom(factor: number, x = width / 2, y = height / 2) {
    trackSelection = false
    const next = Math.min(40, Math.max(0.02, scale * factor))
    cx += (x - width / 2) * (1 / scale - 1 / next)
    cz += (y - height / 2) * (1 / scale - 1 / next)
    scale = next
    tip.hidden = true
    redraw()
  }
  function select(id: string, facadeId?: string) {
    active = buildingsById.get(id)
    front = fronts.get(facadeId ?? active?.primaryFacadeId ?? '')
    if (trackSelection && active) return focus()
    if (active && width && height) {
      const [x, z] = active.footprint[0]
      if (screenX(x) < 24 || screenX(x) > width - 24 || screenY(z) < 58 || screenY(z) > height - 58) {
        cx = x
        cz = z
      }
    }
    redraw()
  }
  function filter(ids: Set<string>) {
    filtered = ids
    tip.hidden = true
    redraw()
  }
  function pick(px: number, py: number) {
    const x = cx + (px - width / 2) / scale, z = cz + (py - height / 2) / scale
    ctx.save()
    ctx.resetTransform()
    const candidate = extras.find(o => ctx.isPointInPath(o.path, x, z))
    const found = shapes.find(o => filtered.has(o.b.id) && x >= o.minX && x <= o.maxX &&
      z >= o.minZ && z <= o.maxZ && ctx.isPointInPath(o.path, x, z))
    ctx.restore()
    return { candidate, building: found?.b }
  }
  function hover(x: number, y: number) {
    const { candidate, building } = pick(x, y)
    tip.hidden = !candidate && !building
    canvas.style.cursor = tip.hidden ? 'grab' : 'pointer'
    if (tip.hidden) return
    if (candidate) tip.textContent = 'OSM way ' + candidate.wayId + '\nPossible missing building · Open OSM ↗'
    else if (building) {
      const f = fronts.get(building.primaryFacadeId ?? '')
      const street = building.addressStreet ?? building.street
      const open = f?.sightlines?.openFraction ?? f?.visibleFraction ?? 0
      const surface = f?.sightlines?.surface
      tip.textContent = street + ' · ' + building.id + '\n' +
        (mode === 'DOM20' && surface ? surface.blocked + ' / ' + surface.sampled + ' rays hit' :
          f ? Math.round(100 * open) + '% open · ' + f.distanceM.toFixed(1) + ' m' : 'No road view') +
        (building.qa ? ' · quality ' + building.qa.quality : '')
    }
    tip.style.left = Math.max(4, Math.min(x + 12, width - tip.offsetWidth - 4)) + 'px'
    tip.style.top = (y > tip.offsetHeight + 20 ? y - tip.offsetHeight - 10 : y + 10) + 'px'
  }

  type Pointer = { x: number; y: number }
  const fingers = new Map<number, Pointer>()
  const point = (e: PointerEvent) => ({ x: e.offsetX, y: e.offsetY })
  let down: Pointer | undefined
  canvas.onpointerdown = e => {
    if (e.button !== 0) return
    canvas.setPointerCapture(e.pointerId)
    fingers.set(e.pointerId, point(e))
    down = fingers.size === 1 ? point(e) : undefined
    tip.hidden = true
    canvas.style.cursor = 'grabbing'
  }
  canvas.onpointermove = e => {
    const prev = fingers.get(e.pointerId), { x, y } = point(e)
    if (!prev) {
      if (e.pointerType === 'mouse') hover(x, y)
      return
    }
    fingers.set(e.pointerId, { x, y })
    if (down && Math.hypot(x - down.x, y - down.y) > 4) down = undefined
    const other = [...fingers.entries()].find(([id]) => id !== e.pointerId)?.[1]
    if (other) {
      const before = Math.hypot(prev.x - other.x, prev.y - other.y)
      if (before) zoom(Math.hypot(x - other.x, y - other.y) / before, other.x, other.y)
    } else {
      trackSelection = false
      cx -= (x - prev.x) / scale
      cz -= (y - prev.y) / scale
      redraw()
    }
  }
  canvas.onpointerup = e => {
    fingers.delete(e.pointerId)
    canvas.style.cursor = 'grab'
    if (!down) return
    down = undefined
    const { candidate, building } = pick(e.offsetX, e.offsetY)
    if (candidate) window.open('https://www.openstreetmap.org/way/' + candidate.wayId, '_blank', 'noopener,noreferrer')
    else if (building) onSelect(building.id)
  }
  canvas.onpointercancel = e => { fingers.delete(e.pointerId); down = undefined }
  canvas.onpointerleave = () => { tip.hidden = true }
  canvas.addEventListener('wheel', e => {
    e.preventDefault()
    const delta = e.deltaY * (e.deltaMode ? 16 : 1)
    zoom(Math.exp(Math.max(-0.5, Math.min(0.5, -delta * 0.003))), e.offsetX, e.offsetY)
  }, { passive: false })
  canvas.onkeydown = e => {
    trackSelection = false
    switch (e.key) {
      case 'ArrowLeft': cx -= 45 / scale; break
      case 'ArrowRight': cx += 45 / scale; break
      case 'ArrowUp': cz -= 45 / scale; break
      case 'ArrowDown': cz += 45 / scale; break
      case '+': case '=': zoom(1.6); break
      case '-': zoom(1 / 1.6); break
      case 'Home': fit(village); break
      case 'Enter': {
        let best = Infinity, id = ''
        for (const o of shapes) if (filtered.has(o.b.id)) {
          const distance = Math.hypot((o.minX + o.maxX) / 2 - cx, (o.minZ + o.maxZ) / 2 - cz)
          if (distance < best) { best = distance; id = o.b.id }
        }
        if (id) onSelect(id)
        break
      }
      default: return
    }
    e.preventDefault()
    tip.hidden = true
    redraw()
  }
  layer.onchange = updateLegend
  el.querySelectorAll<HTMLButtonElement>('.sv-zoom button').forEach((button, i) => {
    button.onclick = () => zoom(i ? 1 / 1.7 : 1.7)
  })
  el.querySelector<HTMLButtonElement>('[data-view="core"]')!.onclick = () => {
    trackSelection = false
    fit(village)
  }
  el.querySelector<HTMLButtonElement>('[data-view="focus"]')!.onclick = focus
  el.querySelector<HTMLButtonElement>('[data-view="all"]')!.onclick = () => {
    trackSelection = false
    const points = buildings.filter(b => filtered.has(b.id)).flatMap(b => b.footprint)
    if (points.length) fit(bounds(points))
  }
  function resize() {
    const initial = !width || !height
    width = canvas.clientWidth
    height = canvas.clientHeight
    ratio = Math.min(2, devicePixelRatio)
    canvas.width = width * ratio
    canvas.height = height * ratio
    if (initial && width && height) fit(village)
    if (trackSelection) focus()
    redraw()
  }
  const observer = new ResizeObserver(resize)
  observer.observe(canvas)
  resize()
  updateLegend()
  fetch('/data/survey/roads.json').then(async response => {
    if (!response.ok) throw new Error('No road data')
    const data: Road[] = await response.json()
    data.sort((a, b) => priority(a.name ?? '') - priority(b.name ?? '') || b.points.length - a.points.length)
    for (const road of data) roads.push({ road, path: shape(road.points, false) })
    redraw()
  }).catch(() => { el.querySelector<HTMLElement>('.sv-warning')!.hidden = false })
  return { select, filter, destroy: () => { observer.disconnect(); cancelAnimationFrame(anim); el.replaceChildren() } }
}
