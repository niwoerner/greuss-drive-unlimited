export type Orbit = { yaw: number, lift: number, distance: number, weight: number }

// Drag around the stopped car and hold the composition until driving away.
// A moving car eases back to its usual chase view as soon as the drag ends.
export function orbitCamera(canvas: HTMLCanvasElement, enabled: () => boolean, invalidate: () => void) {
  const view: Orbit = { yaw: 0, lift: 0, distance: 7, weight: 0 }
  let drag: { id: number, x: number, y: number } | undefined
  function reset() {
    drag = undefined
    Object.assign(view,{ yaw: 0, lift: 0, distance: 7, weight: 0 })
    invalidate()
  }
  canvas.addEventListener('pointerdown', e => {
    if (!enabled() || e.button !== 0 || !e.isPrimary) return
    canvas.setPointerCapture(e.pointerId)
    drag = { id:e.pointerId, x:e.clientX, y:e.clientY }
  })
  canvas.addEventListener('pointermove', e => {
    if (!drag || drag.id !== e.pointerId || !enabled()) return
    const yaw = view.yaw - (e.clientX-drag.x)*Math.PI*2 / canvas.clientWidth
    view.yaw = Math.atan2(Math.sin(yaw),Math.cos(yaw))
    view.lift = Math.min(7, Math.max(-1.4, view.lift+(e.clientY-drag.y)*.019))
    drag.x = e.clientX
    drag.y = e.clientY
    view.weight = 1
    invalidate()
  })
  canvas.addEventListener('lostpointercapture', () => { drag = undefined })
  canvas.addEventListener('dblclick', () => { if (enabled()) reset() })
  canvas.addEventListener('wheel', e => {
    if (!enabled() || e.ctrlKey || e.metaKey) return
    e.preventDefault()
    view.distance = Math.max(3.35,Math.min(7,view.distance+e.deltaY*.008))
    view.weight = 1
    invalidate()
  }, { passive: false })
  return {
    reset,
    update(speed: number, dt: number) {
      if (!drag && speed > .4 && view.weight > 0) {
        const decay = Math.exp(-5.4*dt)
        view.yaw *= decay
        view.lift *= decay
        view.distance = 7+(view.distance-7)*decay
        view.weight *= decay
        if (view.weight < .002) reset()
      }
      return view
    }
  }
}
