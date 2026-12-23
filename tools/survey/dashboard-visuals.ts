import { gameToUtm, slice } from '../../src/world/coords.ts'
import type { RoofCheck } from './roof-check'
import type { Facade, SurveyBuilding } from './geo.ts'
import type { Sightlines } from './geo-visibility.ts'
import type { Mask } from './qa-layout'
import type { Station } from './profile.ts'
import type { qaReport } from './qa.ts'
import { captureViewport, captureTime, gameView, project, type GameApi } from './capture-view.ts'

export type Front = Facade & { profile: Station[], sightlines?: Sightlines }
export type Missing = ReturnType<typeof qaReport>['missing'][number]

const ink = '#182f31'
const edge = '#ff7842'
const light = '#fffefa'
const W = captureViewport.width, H = captureViewport.height

function context(canvas: HTMLCanvasElement) {
  canvas.width = W
  canvas.height = H
  const ctx = canvas.getContext('2d')!
  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'
  ctx.font = '600 26px ui-monospace, monospace'
  return ctx
}

function line(ctx: CanvasRenderingContext2D, points: number[][], color: string, width: number, close = false) {
  ctx.beginPath()
  for (const [x, y] of points) ctx.lineTo(x, y)
  if (close) ctx.closePath()
  ctx.strokeStyle = color
  ctx.lineWidth = width
  ctx.stroke()
}

function caption(ctx: CanvasRenderingContext2D, text: string, x: number, y: number) {
  ctx.lineWidth = 6
  ctx.strokeStyle = ink
  ctx.strokeText(text, x, y)
  ctx.fillStyle = light
  ctx.fillText(text, x, y)
}

function coordinates(f: Front, uM: number) {
  const t = uM / f.widthM
  return [f.start[0] * (1 - t) + f.end[0] * t, f.start[1] * (1 - t) + f.end[1] * t]
}

// Perspective silhouette of the measured wall, with the terrain sampled along it.
// Draw only known profile spans. Other structures can still obscure this target.
export function outline(canvas: HTMLCanvasElement, f: Front) {
  const ctx = context(canvas)
  for (const edge of ['terrainY', 'topY'] as const) {
    let path: number[][] = []
    function flush() {
      if (path.length > 1) {
        line(ctx, path, '#182f31b0', 7)
        line(ctx, path, '#ffe071', 3)
      }
      path = []
    }
    for (const station of f.profile) {
      const [x, z] = coordinates(f, station.uM)
      const y = station[edge]
      const p = y === null ? null : project(f.camera, x, y, z)
      if (!p) { flush(); continue }
      path.push([p.u * W, p.v * H])
    }
    flush()
  }
  for (const station of [f.profile[0], f.profile.at(-1)!]) {
    const [x, z] = coordinates(f, station.uM)
    if (station.topY === null) continue
    const a = project(f.camera, x, station.topY, z)
    const b = project(f.camera, x, station.terrainY, z)
    if (a && b) line(ctx, [[a.u * W, a.v * H], [b.u * W, b.v * H]], '#ffe071', 3)
  }
}

export type Opening = Mask & { uncertaintyM: number }
type Screen = (u: number, y: number) => number[] | null

// Storey offsets use LoD2 ground at the building, not the sloping terrain at each sill.
export function openingOverlay(canvas: HTMLCanvasElement, f: Front, ground: number, openings: Mask[], flat?: Screen, synthetic = false) {
  const ctx = context(canvas)
  const toScreen: Screen = flat ?? ((u, y) => {
    const [x, z] = coordinates(f, u)
    const p = project(f.camera, x, y, z)
    return p && [p.u * W, p.v * H]
  })
  for (const o of openings) {
    const l = o.centerM - o.widthM / 2, r = l + o.widthM
    const b = ground + o.heightAboveGroundM - o.heightM / 2, t = b + o.heightM
    const points = [toScreen(l, b), toScreen(r, b), toScreen(r, t), toScreen(l, t)].filter(p => p !== null)
    if (points.length !== 4) continue
    if (synthetic) ctx.setLineDash([12, 8])
    line(ctx, points, synthetic ? '#5d2646' : '#124542', 8, true)
    line(ctx, points, synthetic ? '#ffacd9' : '#58ffdc', 4, true)
    if (!synthetic) {
      ctx.fillStyle = '#58ffdc28'
      ctx.fill()
    }
  }
}

export function elevation(canvas: HTMLCanvasElement, f: Front) {
  const ctx = context(canvas)
  ctx.fillStyle = '#e9eee7'
  ctx.fillRect(0, 0, W, H)
  const low = Math.min(...f.profile.map(p => p.terrainY))
  const high = Math.max(...f.profile.map(p => p.topY ?? p.terrainY))
  const scale = Math.min((W - 160) / f.widthM, (H - 160) / Math.max(high - low, 1))
  const base = H / 2 + (high - low) * scale / 2
  // Orient the diagram left-to-right as a viewer at the camera would see it.
  const h = f.camera.heading * Math.PI / 180
  const flip = (f.end[0] - f.start[0]) * Math.cos(h) + (f.end[1] - f.start[1]) * Math.sin(h) < 0
  const X = (u: number) => W / 2 + (flip ? -1 : 1) * (u - f.widthM / 2) * scale
  const Y = (y: number) => base - (y - low) * scale
  const step = scale < 20 ? 5 : 1
  for (let x = X(0) % (step * scale); x < W; x += step * scale) line(ctx, [[x, 0], [x, H]], '#ccd8cf', 1)
  for (let y = base % (step * scale); y < H; y += step * scale) line(ctx, [[0, y], [W, y]], '#ccd8cf', 1)
  for (let i = 1; i < f.profile.length; i++) {
    const a = f.profile[i - 1], b = f.profile[i]
    if (a.topY === null || b.topY === null) continue
    const top = [[X(a.uM), Y(a.topY)], [X(b.uM), Y(b.topY)]]
    const bottom = [[X(b.uM), Y(b.terrainY)], [X(a.uM), Y(a.terrainY)]]
    const shape = top.concat(bottom)
    line(ctx, shape, '#c2d7cd', 2, true)
    ctx.fillStyle = '#c2d7cd'
    ctx.fill()
    line(ctx, top, ink, 5)
    line(ctx, bottom, '#b45524', 5)
  }
  for (const p of [f.profile[0], f.profile.at(-1)!]) {
    if (p.topY !== null) line(ctx, [[X(p.uM), Y(p.topY)], [X(p.uM), Y(p.terrainY)]], ink, 4)
  }
  ctx.fillStyle = ink
  ctx.fillText('Grid ' + step + ' m', 24, 40)
  ctx.textAlign = 'center'
  ctx.fillText(f.widthM.toFixed(2) + ' m', W / 2, base + 48)
  return (u: number, y: number) => [X(u), Y(y)]
}

function loadImage(src: string) {
  return new Promise<HTMLImageElement | null>(resolve => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => resolve(null)
    img.src = src
  })
}

// North-up DOP20 overview. Clip and position tiles in EPSG:25832 rather than
// stretching the village to fit the image or relying on display coordinates.
export async function aerial(canvas: HTMLCanvasElement, b: SurveyBuilding & { roofCheck?: RoofCheck }, f: Front | null, neighbours: Missing[]) {
  const ctx = context(canvas)
  const points = (f ? b.footprint : []).concat(neighbours.flatMap(n => n.footprint))
  const xs = points.map(p => p[0]), zs = points.map(p => p[1])
  const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cz = (Math.min(...zs) + Math.max(...zs)) / 2
  const span = Math.max(26, 1.5 * (Math.max(...xs) - Math.min(...xs)), 2 * (Math.max(...zs) - Math.min(...zs)))
  const scale = W / span
  const xy = ([x, z]: number[]) => [W / 2 + (x - cx) * scale, H / 2 + (z - cz) * scale]
  const [e, n] = gameToUtm(cx, 0, cz)
  const requests = []
  for (let i = Math.floor((e - span / 2) / 1000); i <= Math.floor((e + span / 2) / 1000); i++) {
    for (let j = Math.floor((n - H / (2 * scale)) / 1000); j <= Math.floor((n + H / (2 * scale)) / 1000); j++) {
      const x = W / 2 + (i * 1000 - e) * scale, y = H / 2 + (n - (j + 1) * 1000) * scale
      requests.push(loadImage('/.cache/survey/aerial/32' + i + '_' + j + '.webp').then(img => ({ img, x, y })))
    }
  }
  const tiles = await Promise.all(requests)
  ctx.fillStyle = '#344747'
  ctx.fillRect(0, 0, W, H)
  if (tiles.some(t => !t.img) && b.inWorld) {
    const terrain = await loadImage('/world/terrain.webp')
    if (terrain) {
      const { minE, maxE, minN, maxN } = slice.bounds
      ctx.drawImage(terrain, W / 2 + (minE - e) * scale, H / 2 + (n - maxN) * scale, (maxE - minE) * scale, (maxN - minN) * scale)
    }
  }
  for (const { img, x, y } of tiles) if (img) ctx.drawImage(img, x, y, 1000 * scale, 1000 * scale)
  for (const m of neighbours) {
    ctx.setLineDash([12, 9])
    line(ctx, m.footprint.map(xy), '#ffa8f7', 5, true)
    ctx.setLineDash([])
  }
  line(ctx, b.footprint.map(xy), ink, 8, true)
  line(ctx, b.footprint.map(xy), light, 4, true)
  if (f) {
    const camera = xy([f.camera.x, f.camera.z])
    const centre = xy(coordinates(f, f.widthM / 2))
    ctx.setLineDash([10, 12])
    line(ctx, [camera, centre], light, 4)
    ctx.setLineDash([])
    line(ctx, [xy(f.start), xy(f.end)], edge, 10)
    ctx.beginPath()
    ctx.arc(camera[0], camera[1], 10, 0, 2 * Math.PI)
    ctx.fillStyle = ink
    ctx.fill()
    ctx.strokeStyle = light
    ctx.lineWidth = 4
    ctx.stroke()
  }
  if (f) for (const peak of b.roofCheck?.value?.raisedRegions ?? []) {
    const [x, y] = xy([peak.x, peak.z])
    ctx.beginPath()
    ctx.arc(x, y, 11, 0, Math.PI * 2)
    ctx.lineWidth = 9
    ctx.strokeStyle = ink
    ctx.stroke()
    ctx.lineWidth = 5
    ctx.strokeStyle = '#86f7ff'
    ctx.stroke()
  }
  caption(ctx, 'N ↑', W - 82, 44)
  const metres = span < 55 ? 5 : span < 120 ? 10 : 20
  const bar = [[28, H - 25], [28 + metres * scale, H - 25]]
  line(ctx, bar, ink, 10)
  line(ctx, bar, light, 5)
  caption(ctx, metres + ' m', 28, H - 42)
  return tiles.every(t => !!t.img)
}

let loading: Promise<GameApi> | undefined
export function loadGame() {
  if (loading) return loading
  const iframe = document.createElement('iframe')
  iframe.title = 'Local benchmark renderer'
  iframe.tabIndex = -1
  iframe.setAttribute('aria-hidden', 'true')
  iframe.width = String(W)
  iframe.height = String(H)
  iframe.src = '/?time=' + captureTime
  document.body.append(iframe)
  loading = new Promise<GameApi>((resolve, reject) => {
    const start = performance.now()
    const timer = setInterval(() => {
      const win = iframe.contentWindow as (Window & {greuss?: GameApi}) | null
      if (win?.greuss && win.document.body?.dataset.ready === '1') {
        clearInterval(timer)
        resolve(win.greuss)
      } else if (performance.now() - start > 120000) {
        clearInterval(timer)
        iframe.remove()
        loading = undefined
        reject(Error('Local renderer unavailable. Compile the world and check WebGL.'))
      }
    }, 100)
  })
  return loading
}

export function render(game: GameApi, worldHash: string, f: Facade) {
  if (game.info().worldHash !== worldHash) throw Error('Loaded world differs from the survey')
  game.setView(gameView(f.camera))
  return game.capture()
}
