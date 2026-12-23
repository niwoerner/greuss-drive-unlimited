import { slice } from '../../src/world/coords.ts'
import type { Facade } from './geo.ts'

export const captureViewport = { width: 960, height: 720 }
export const captureTime = '15:00'
export const cachePath = '.cache/survey/captures'
export const streetOrder = ['Hauptstraße', 'Würzburger Straße', 'Kirchplatz', 'Birkenfelder Straße']

export function priority(street: string) {
  const index = streetOrder.indexOf(street)
  return index < 0 ? streetOrder.length : index
}

// Street View uses horizontal angles. THREE.PerspectiveCamera.fov is vertical.
export function gameView(camera: Facade['camera']) {
  const { x, z, heading, pitch, fov } = camera
  const aspect = captureViewport.width / captureViewport.height
  const vertical = Math.atan(Math.tan(fov * Math.PI / 360) / aspect) * 360 / Math.PI
  return { eye: [x, z], eyeHeight: 2.5, heading, pitch, fov: vertical }
}

export type GameApi = {
  setView(view: ReturnType<typeof gameView>): void
  capture(): string
  info(): { worldHash: string, renderer: string }
}

export type CaptureIndex = {
  worldHash: string
  renderer: string
  chrome: string
  time: string
  viewport: typeof captureViewport
  frames: Record<string, string>
}

// A moved camera must not silently reuse the previous preview.
export function frameKey(facade: Facade) {
  // Avoid comparing Math.atan results across JavaScriptCore and V8.
  const { x, z, heading, pitch, fov } = facade.camera
  return JSON.stringify([x, z, gameView(facade.camera).eyeHeight, heading, pitch, fov])
}

export function matches(index: CaptureIndex, worldHash: string) {
  return index.worldHash === worldHash && index.time === captureTime
    && index.viewport.width === captureViewport.width && index.viewport.height === captureViewport.height
}

export function frameFile(facade: Facade) {
  if (!/^[\w-]+$/.test(facade.id)) throw new Error('Unsafe façade identifier')
  return cachePath + '/' + facade.id + '.webp'
}

// Perspective projection into the same 4:3 review frame, for wall outlines and clipping checks.
export function project(camera: Facade['camera'], x: number, y: number, z: number) {
  const h = camera.heading * Math.PI / 180, p = camera.pitch * Math.PI / 180
  const dx = x - camera.x, dy = y - camera.y, dz = z - camera.z
  const forward = dx * Math.sin(h) - dz * Math.cos(h)
  const depth = forward * Math.cos(p) + dy * Math.sin(p)
  if (depth <= 0.3) return null
  const right = dx * Math.cos(h) + dz * Math.sin(h)
  const up = dy * Math.cos(p) - forward * Math.sin(p)
  const scale = 0.5 / (depth * Math.tan(camera.fov * Math.PI / 360))
  return { u: 0.5 + right * scale, v: 0.5 - up * scale * captureViewport.width / captureViewport.height }
}

export function inSlice(x: number, z: number) {
  const { bounds, origin } = slice
  return x >= bounds.minE - origin.e && x <= bounds.maxE - origin.e
    && z >= origin.n - bounds.maxN && z <= origin.n - bounds.minN
}
