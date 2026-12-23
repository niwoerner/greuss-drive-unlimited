export type Point = { x: number, z: number, keyboard?: boolean }
export type View = { x: number, z: number, scale: number, zoom: number, width: number, height: number }
type Pixel = { u: number, v: number }
type Actions = {
  render(view: View, point?: Point, reverse?: boolean): void
  select(point: Point, reverse: boolean): void
}

const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(n, max))

// Work in CSS pixels throughout. The canvas fits the field's aspect ratio;
// changing its backing resolution must never change where a tap lands.
export function navigate(canvas: HTMLCanvasElement, cols: number, rows: number, west: number, north: number, actions: Actions) {
  let view: View = { x: west, z: north, scale: 1, zoom: 1, width: cols, height: rows }
  let cursor: Point | undefined
  let reverse = false
  const pointers = new Map<number, Pixel>()
  let dragging = false

  const center = () => ({ u: view.width / 2, v: view.height / 2 })
  function world({ u, v }: Pixel) {
    return { x: view.x + u / view.scale, z: view.z + v / view.scale }
  }

  // Place a fixed world point under a moving screen anchor. This covers a
  // wheel tick, a one-finger drag and a moving two-finger pinch alike.
  function place(anchor: Point, { u, v }: Pixel, factor = 1) {
    const level = clamp(view.zoom * factor, 1, 16)
    const scale = view.width / cols * level
    view = { ...view, scale, zoom: level,
      x: clamp(anchor.x - u / scale, west, west + cols - cols / level),
      z: clamp(anchor.z - v / scale, north, north + rows - rows / level) }
  }
  function preview(point?: Point, shift = reverse) {
    if (!canvas.getClientRects().length) return
    cursor = point
    reverse = shift
    actions.render(view, cursor, reverse)
  }
  function resize() {
    const { width, height } = canvas.getBoundingClientRect()
    if (!width || !height) return
    const anchor = world(center())
    pointers.clear()
    view = { ...view, width, height }
    place(anchor, center())
    preview(cursor?.keyboard ? cursor : undefined)
  }
  function reset() {
    view.zoom = 1
    cursor = undefined
    reverse = false
    resize()
  }
  function zoom(factor: number) {
    const p = cursor?.keyboard ? cursor : world(center())
    place(p, { u: (p.x - view.x) * view.scale, v: (p.z - view.z) * view.scale }, factor)
    preview(cursor?.keyboard ? cursor : undefined)
  }

  function pixel(e: MouseEvent) {
    const box = canvas.getBoundingClientRect()
    return { u: e.clientX - box.left, v: e.clientY - box.top }
  }
  canvas.addEventListener('wheel', e => {
    if (e.metaKey || e.ctrlKey) return
    e.preventDefault()
    const p = pixel(e)
    const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? view.height : 1
    place(world(p), p, Math.exp(-e.deltaY * unit / 400))
    preview(world(p), e.shiftKey)
  }, { passive: false })

  canvas.style.touchAction = 'none'
  canvas.onpointerdown = e => {
    if (e.button !== 0 || pointers.size >= 2) return
    canvas.setPointerCapture(e.pointerId)
    pointers.set(e.pointerId, pixel(e))
    dragging = pointers.size > 1
  }
  const distance = (a: Pixel, b: Pixel) => Math.hypot(a.u - b.u, a.v - b.v)
  const midpoint = (a: Pixel, b: Pixel) => ({ u: (a.u + b.u) / 2, v: (a.v + b.v) / 2 })
  canvas.onpointermove = e => {
    if (!canvas.getClientRects().length) return
    const p = pixel(e)
    const prev = pointers.get(e.pointerId)
    if (!prev) {
      if (!pointers.size && e.pointerType !== 'touch') preview(world(p), e.shiftKey)
      return
    }
    if (!dragging && distance(prev, p) < 5) return
    dragging = true
    pointers.set(e.pointerId, p)
    const other = [...pointers.values()].find(q => q !== p)
    if (other) {
      const ratio = Math.max(1, distance(p, other)) / Math.max(1, distance(prev, other))
      place(world(midpoint(prev, other)), midpoint(p, other), ratio)
    } else place(world(prev), p)
    preview()
    canvas.style.cursor = 'grabbing'
  }
  canvas.onpointerup = e => {
    const start = pointers.get(e.pointerId)
    if (!start) return
    pointers.delete(e.pointerId)
    if (pointers.size || !canvas.getClientRects().length) return
    const p = pixel(e)
    if (dragging || distance(start, p) >= 5 || p.u < 0 || p.v < 0 || p.u > view.width || p.v > view.height) {
      preview()
      return
    }
    const hit = world(p)
    preview(hit, e.shiftKey)
    actions.select(hit, e.shiftKey)
  }
  canvas.onpointercancel = canvas.onlostpointercapture = e => {
    if (pointers.delete(e.pointerId) && !pointers.size) preview()
  }
  canvas.onpointerleave = e => {
    if (!pointers.size && !cursor?.keyboard && e.pointerType !== 'touch') preview()
  }

  function shift(e: KeyboardEvent) {
    if (cursor && e.key === 'Shift' && !e.repeat) preview(cursor, e.shiftKey)
  }
  window.addEventListener('keydown', shift)
  window.addEventListener('keyup', shift)
  canvas.onkeydown = e => {
    if (e.metaKey || e.altKey || e.ctrlKey) return
    const key = e.key
    if (key === 'Home') reset()
    else if (key === '+' || key === '=') zoom(2)
    else if (key === '-') zoom(.5)
    else if (key === 'Enter' && cursor) {
      if (!e.repeat) actions.select(cursor, e.shiftKey)
    } else if (key.startsWith('Arrow')) {
      const p = cursor?.keyboard ? cursor : world(center())
      const dx = Number(key === 'ArrowRight') - Number(key === 'ArrowLeft')
      const dz = Number(key === 'ArrowDown') - Number(key === 'ArrowUp')
      const x = clamp(p.x + dx * 8 / view.scale, west, west + cols)
      const z = clamp(p.z + dz * 8 / view.scale, north, north + rows)
      // Scroll once the cursor reaches the inner margin.
      const margin = Math.min(32, view.width / 4, view.height / 4)
      place({ x, z }, {
        u: clamp((x - view.x) * view.scale, margin, view.width - margin),
        v: clamp((z - view.z) * view.scale, margin, view.height - margin) })
      preview({ x, z, keyboard: true }, e.shiftKey)
    } else return
    e.preventDefault()
  }
  return { reset, resize, zoom }
}
