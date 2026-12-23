import {
  detailAttributes, openingAttributes, photoObservation, rectify, validateOpening, validatePhotoSource,
  type Evidence, type PhotoObservation, type PhotoSource, type SurveyWall
} from './architecture-photo'
import type { SurveyBuilding, Facade } from './geo'
import type { Architecture } from './architecture'

const el = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
const input = (id: string) => el<HTMLInputElement>(id)
const button = (id: string) => el<HTMLButtonElement>(id)
const value = (id: string) => input(id).value.trim()
const text = (id: string, message: string) => { el(id).textContent = message }
const showError = (error: unknown) => text('message', error instanceof Error ? error.message : String(error))
const canvas = el<HTMLCanvasElement>('photo'), ctx = canvas.getContext('2d')!
const section = el<HTMLCanvasElement>('section'), plot = section.getContext('2d')!
const video = el<HTMLVideoElement>('video')
const original = document.createElement('canvas')
const sourceInput = ['author', 'date', 'license']
const feature = el<HTMLSelectElement>('feature')
const isOpening = () => openingAttributes.includes(feature.value)
const evidence: Evidence = { sources: {}, observations: [] }
type Wall = SurveyWall & Facade
type Building = SurveyBuilding & { architecture: Architecture }
type Point = [number, number]
const points: Point[] = []
let videoUrl = '', frameSeconds: number | undefined
const labels = ['upper left', 'upper right', 'lower right', 'lower left']

function mark(c: CanvasRenderingContext2D, x: number, y: number, n: number, radius: number) {
  c.beginPath()
  c.arc(x, y, radius, 0, 2 * Math.PI)
  c.fillStyle = n < 4 ? '#075e55' : '#a9400e'
  c.fill()
  c.lineWidth = Math.max(1, radius / 8)
  c.strokeStyle = '#fff'
  c.stroke()
  c.fillStyle = '#fff'
  c.font = 'bold ' + radius * 1.24 + 'px system-ui'
  c.textAlign = 'center'
  c.textBaseline = 'middle'
  c.fillText(String(n + 1), x, y)
}

function start(f: Wall, b: Building) {
  const name = b.architecture.lod2.value.addresses[0] ?? f.street
  text('id', f.id + ' · ' + f.street)
  text('address', name)
  el<HTMLAnchorElement>('back').href = './#' + f.id
  text('dimensions', 'Width ' + f.widthM + ' m · Base Y ' + b.ground + ' m · Peak Y ' + b.roof + ' m')
  const angle = f.camera.heading * Math.PI / 180
  const forward = (f.end[0] - f.start[0]) * Math.cos(angle) + (f.end[1] - f.start[1]) * Math.sin(angle) > 0
  const ends = [f.profile[0], f.profile.at(-1)!]
  if (!forward) ends.reverse()
  for (const attr of [...openingAttributes, ...detailAttributes]) {
    const label = attr.replace(/[A-Z]/g, c => ' ' + c.toLowerCase())
    feature.add(new Option(label[0].toUpperCase() + label.slice(1), attr))
  }
  const fields = [ends[0], ends[1], ends[1], ends[0]].map((p, i) => {
    const row = el<HTMLTableSectionElement>('controls').insertRow()
    row.insertCell().textContent = (i + 1) + ' · ' + labels[i]
    return [p.uM, i < 2 ? p.topY : p.terrainY].map((n, j) => {
      const field = document.createElement('input')
      field.type = 'number'
      field.step = '0.001'
      field.setAttribute('aria-label', labels[i] + (j ? ' above base' : ' along wall'))
      field.value = n == null ? '' : (n - (j ? b.ground : 0)).toFixed(3)
      field.oninput = update
      row.insertCell().append(field)
      return field
    })
  })
  const controls = () => points.slice(0, 4).map((p, i) => [...p, ...fields[i].map(field => field.valueAsNumber)])

  function drawProfile() {
    const { width, height } = section
    const base = Math.min(b.ground, ...f.profile.map(p => p.terrainY))
    const scale = Math.min((height - 54) / (b.roof - base), (width - 100) / f.widthM)
    const X = (u: number) => width / 2 + (forward ? 1 : -1) * (u - f.widthM / 2) * scale
    const Y = (y: number) => height - 27 - (y - base) * scale
    plot.clearRect(0, 0, width, height)
    for (let i = 1; i < f.profile.length; i++) {
      const a = f.profile[i - 1], d = f.profile[i]
      if (a.topY === null || d.topY === null) continue
      plot.beginPath()
      plot.moveTo(X(a.uM), Y(a.terrainY))
      plot.lineTo(X(a.uM), Y(a.topY))
      plot.lineTo(X(d.uM), Y(d.topY))
      plot.lineTo(X(d.uM), Y(d.terrainY))
      plot.closePath()
      plot.fillStyle = '#d6e8df'
      plot.fill()
      plot.strokeStyle = '#d6e8df'
      plot.lineWidth = 1
      plot.stroke()
    }
    plot.fillStyle = '#385756'
    plot.font = '16px system-ui'
    plot.textAlign = 'center'
    for (const p of ends) plot.fillText(p.uM + ' m', X(p.uM), height - 10)
    for (const [i, [u, h]] of fields.entries()) {
      if (Number.isFinite(u.valueAsNumber + h.valueAsNumber))
        mark(plot, X(u.valueAsNumber), Y(h.valueAsNumber + b.ground), i, 13)
    }
    text('result', '')
    if (points.length !== 8 || !isOpening()) return
    try {
      const box = rectify(controls(), points.slice(4))
      validateOpening(box, f, b.ground)
      const { centerM: u, heightAboveGroundM: h, widthM: w, heightM: v } = box
      plot.fillStyle = '#b64016'
      plot.fillRect(X(u) - w * scale / 2, Y(b.ground + h) - v * scale / 2, w * scale, v * scale)
      text('result', w + ' × ' + v + ' m · Centre ' + u + ' m along, ' + h + ' m above base')
    } catch (e) { showError(e) }
  }

  function update() {
    text('message', '')
    button('undo').disabled = button('clear').disabled = points.length === 0
    el('calibration').hidden = !isOpening()
    const n = points.length
    text('step', canvas.hidden ? 'Load a photo or freeze a video frame.' : !isOpening()
      ? 'Describe only what you can see on this wall.'
      : n < 4 ? 'Point ' + (n + 1) + ' of 8 · Mark the ' + labels[n] + ' wall control shown below.'
      : n < 8 ? 'Point ' + (n + 1) + ' of 8 · Mark the ' + labels[n - 4] + ' corner of the opening.'
      : 'Check the opening against the wall profile before adding it.')
    if (!canvas.hidden) {
      ctx.drawImage(original, 0, 0)
      if (isOpening()) points.forEach(([x, y], i) => mark(ctx, x, y, i, 10 * canvas.width / canvas.clientWidth))
    }
    drawProfile()
    const count = evidence.observations.length
    for (const id of sourceInput) input(id).disabled = !!count
    input('file').disabled = !!count
    button('remove').disabled = button('export').disabled = !count
    text('count', count + (count === 1 ? ' observation' : ' observations'))
    el('items').replaceChildren(...evidence.observations.map(o => {
      const li = document.createElement('li')
      li.textContent = o.attribute + ' · ' + o.confidence + (typeof o.value === 'string' ? ' · ' + o.value : '')
      return li
    }))
  }
  function frame(media: CanvasImageSource, width: number, height: number) {
    if (!width || !height) throw Error('Wait for a decodable frame')
    canvas.width = original.width = width
    canvas.height = original.height = height
    original.getContext('2d')!.drawImage(media, 0, 0)
    canvas.hidden = false
    el('empty').hidden = el('freeze').hidden = video.hidden = true
    points.length = 0
    update()
  }
  input('file').onchange = async () => {
    const file = input('file').files?.[0]
    if (!file) return
    video.pause()
    if (videoUrl) URL.revokeObjectURL(videoUrl)
    frameSeconds = undefined
    points.length = 0
    canvas.hidden = video.hidden = el('freeze').hidden = el('empty').hidden = true
    input('value').value = ''
    update()
    if (file.type.startsWith('video/')) {
      video.src = videoUrl = URL.createObjectURL(file)
      video.hidden = el('freeze').hidden = false
      video.onerror = () => showError('Unsupported recording. Try a browser-compatible MP4 or WebM.')
      return
    }
    try {
      if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) throw Error('Use JPEG, PNG or WebP')
      const img = await createImageBitmap(file)
      frame(img, img.width, img.height)
      img.close()
    } catch (e) { showError(e) }
  }
  button('freeze').onclick = () => {
    video.pause()
    try {
      frameSeconds = +video.currentTime.toFixed(3)
      frame(video, video.videoWidth, video.videoHeight)
    } catch (e) { showError(e) }
  }
  canvas.onclick = event => {
    if (points.length >= 8 || !isOpening()) return
    const rect = canvas.getBoundingClientRect()
    points.push([Math.round((event.clientX - rect.left) * canvas.width / rect.width),
      Math.round((event.clientY - rect.top) * canvas.height / rect.height)])
    update()
  }
  feature.onchange = update
  button('undo').onclick = () => { points.pop(); update() }
  button('clear').onclick = () => { points.length = 0; update() }
  button('remove').onclick = () => {
    evidence.observations.pop()
    if (!evidence.observations.length) evidence.sources = {}
    update()
  }
  const sourceId = 'owner-' + f.id.toLowerCase().replaceAll('_', '-') + '-' + crypto.randomUUID().slice(0, 8)
  button('add').onclick = () => {
    try {
      if (canvas.hidden) throw Error('Choose a local photo or video frame first')
      const source: PhotoSource = { kind: 'owner', author: value('author'), date: value('date'), license: value('license'), frameSeconds }
      validatePhotoSource(source)
      const observation: PhotoObservation = {
        source: sourceId, facadeId: f.id, attribute: feature.value,
        confidence: value('confidence') as PhotoObservation['confidence'],
        value: isOpening() ? (value('value') ? { description: value('value') } : {}) : value('value')
      }
      if (isOpening()) {
        if (points.length !== 8) throw Error('Mark four wall controls and four opening corners first')
        observation.controls = controls()
        observation.corners = points.slice(4)
        observation.uncertaintyM = input('uncertainty').valueAsNumber
      }
      photoObservation(observation, f, b.ground)
      evidence.sources[sourceId] = source
      evidence.observations.push(observation)
      points.splice(4)
      input('value').value = ''
      update()
    } catch (e) { showError(e) }
  }
  button('export').onclick = () => {
    const link = document.createElement('a')
    link.href = URL.createObjectURL(new Blob([JSON.stringify(evidence, null, 2) + '\n'], { type: 'application/json' }))
    link.download = 'evidence-' + sourceId + '.json'
    link.click()
    setTimeout(() => URL.revokeObjectURL(link.href), 5000)
  }
  el('back').addEventListener('click', event => {
    if (evidence.observations.length && !confirm('Leave the editor? Only exported observations will be kept.')) event.preventDefault()
  })
  document.querySelector('main')!.hidden = false
  update()
}

async function init() {
  const id = new URLSearchParams(location.search).get('facade')
  const [buildings, facades]: [Building[], Wall[]] = await Promise.all(['buildings', 'facades']
    .map(name => fetch('/data/survey/' + name + '.json').then(r => r.json()))) as [Building[], Wall[]]
  const wall = facades.find(f => f.id === id)
  const building = buildings.find(b => b.id === wall?.buildingId)
  if (!wall || !building) throw Error('Select a wall in the survey and click Annotate to begin.')
  start(wall, building)
}
init().catch(error => {
  el('error').hidden = false
  text('error', error.message)
})
