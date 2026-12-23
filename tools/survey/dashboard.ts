import { openingAttributes, type Observation } from './architecture-photo'
import type { Comparison, Review } from './model'
import { nearestMask, type GameWall, type GameLayout } from './qa-layout'
import type { Evidence } from './architecture-photo.ts'
import type { RoofCheck } from './roof-check'
import type { Architecture } from './architecture.ts'
import type { SurveyBuilding } from './geo.ts'
import type { SurveyQA, qaReport } from './qa.ts'
import { mountMap } from './map.ts'
import { cachePath, frameKey, frameFile, inSlice, matches, priority, type CaptureIndex } from './capture-view.ts'
import { aerial, elevation, loadGame, outline, openingOverlay, render, type Opening, type Front, type Missing } from './dashboard-visuals.ts'

type Building = SurveyBuilding & { architecture: Architecture, qa: SurveyQA, roofCheck?: RoofCheck }
type Report = ReturnType<typeof qaReport>
const sources = Object.assign({}, ...Object.values(
  import.meta.glob<Evidence>('/data/survey/evidence*.json', {eager: true, import: 'default'})
).map(group => group.sources)) as Evidence['sources']
const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
const button = (id: string) => $<HTMLButtonElement>(id)
const field = (id: string) => $<HTMLSelectElement>(id)
function node<K extends keyof HTMLElementTagNameMap>(tag: K, text = '') {
  const el = document.createElement(tag)
  el.textContent = text
  return el
}
async function json<T>(path: string): Promise<T> {
  const response = await fetch('/' + path, { cache: 'no-store' })
  if (!response.ok || !response.headers.get('content-type')?.includes('json')) throw Error('Cannot read ' + path)
  return response.json()
}
const pct = (n: number) => Math.round(n * 100) + '%'
const metres = (n: number) => n.toFixed(2) + ' m'
const normalize = (s: string) => s.toLowerCase().replaceAll('ß', 'ss').normalize('NFD').replace(/\p{M}/gu, '')
const label = (b: Building) => b.architecture.lod2.value.addresses[0] || b.addressStreet || b.street || 'Unassigned'
const mainStreet = (b: Building) => b.addressStreet || b.street
const descriptions: Record<string, string> = {
  'roof-surface-offset': 'Typical absolute roof difference reaches 1 m. Check foliage, dates and geometry.',
  'road-intersection': 'A road centreline crosses the LoD2 footprint.',
  'buried-base': 'The base is more than 1 m below median terrain. Check for a slope.',
  'floating-base': 'The base is more than 1 m above median terrain.',
  'blocked-view': 'Other footprints block the sampled sightlines.',
  'no-road-view': 'No matching road observation point.',
  'terrain-unknown': 'Incomplete elevation samples.',
  'no-osm-overlap': 'No overlapping OSM outline. Mapping may be incomplete.',
  'low-osm-overlap': 'OSM outlines cover less than half of this footprint.',
  'roof-shape-disagreement': 'Roof shape differs from OSM.',
  'height-disagreement': 'OSM height differs from LoD2 by over 2 m.'
}

function isOpening(o: Observation): o is Observation & {value: Opening} {
  return openingAttributes.includes(o.attribute)
}

function credit(id: string) {
  const source = sources[id]
  if (!source) return node('small', id)
  const el = node('small', source.author + ' · ' + source.date + ' · ' + source.license + ' ')
  if (source.url) {
    const link = node('a', source.kind + ' ↗')
    link.href = source.url
    link.target = '_blank'
    link.rel = 'noopener noreferrer'
    el.append(link)
  }
  return el
}

function showRecords(b: Building, f: Front, missing: Missing[], reviews: Comparison[], revision: string, wall?: GameWall) {
  const { lod2, roofColour, observations, osm } = b.architecture
  const { quality, importance, groundGapM, roadInsideM, osmCoverage, flags } = b.qa
  const { functionClass, roofShape, eavesY, planes } = lod2.value
  const data = (id: string, rows: [string, string][]) => {
    $(id).replaceChildren(...rows.flatMap(([k, v]) => [node('dt', k), node('dd', v)]))
  }
  data('facts', [
    ['Use', functionClass?.replaceAll('-', ' ') ?? 'Unknown'],
    ['Height above base', metres(b.roof - b.ground)],
    ['Lowest eave above base', metres(eavesY - b.ground)],
    ['Roof', roofShape + ' · ' + planes.length + (planes.length === 1 ? ' plane' : ' planes')],
    ['Aerial colour', roofColour ? roofColour.value.hex + ' · ' + roofColour.confidence : 'Unknown']
  ])
  if (roofColour) {
    const swatch = node('span')
    swatch.className = 'swatch'
    swatch.style.backgroundColor = roofColour.value.hex
    $('facts').lastElementChild!.prepend(swatch)
  }
  const evidence = observations.filter(o => o.facadeId === f.id)
  $('evidence').replaceChildren(node('p', lod2.source + ' · ' + lod2.confidence + ' confidence'))
  if (!evidence.length) $('evidence').append(node('p', 'No verified architectural observations for this wall.'))
  for (const o of evidence) {
    const value = isOpening(o)
      ? metres(o.value.widthM) + ' × ' + metres(o.value.heightM) + ' · centre ' + metres(o.value.centerM)
        + ' along wall, ' + metres(o.value.heightAboveGroundM) + ' above base · ±' + metres(o.value.uncertaintyM)
      : typeof o.value === 'string' ? o.value : JSON.stringify(o.value)
    const p = node('p')
    p.append(node('b', o.attribute + ' · ' + o.confidence), node('br'), value, node('br'), credit(o.source))
    if (wall && isOpening(o)) {
      const d = nearestMask(o.value, wall)
      if (d !== null) p.append(node('br'), node('b', 'Nearest centre (' + revision.slice(0, 8) + ') ' + metres(d) +
        (d > o.value.uncertaintyM ? ' · exceeds uncertainty' : ' · within uncertainty')))
    }
    $('evidence').append(p)
  }
  const panel = $('discrepancies')
  panel.hidden = !reviews.length
  panel.replaceChildren(node('h3', 'Game discrepancies'), node('small', 'Renderer ' + revision.slice(0, 10) + ' · ' + f.id))
  for (const review of reviews) {
    const record = evidence.find(o => o.attribute === review.attribute && o.source === review.source)
    const article = node('article')
    const split = node('div')
    split.className = 'split'
    const game = node('p'), ref = node('p')
    game.append(node('b', 'In game'), review.game)
    ref.append(node('b', 'Photo observation'), String(record?.value ?? 'Rebuild the survey to attach this observation.'))
    split.append(game, ref)
    article.append(node('strong', review.attribute + ' · ' + review.confidence + ' confidence'), split, credit(review.source))
    panel.append(article)
  }
  data('checks', [
    ...(wall ? [['Synthetic openings (' + revision.slice(0, 8) + ')', wall.openings.length + ' · ' + wall.source] as [string, string]] : []),
    ['Visual importance', importance + ' / 100'], ['Evidence quality', quality + ' / 100'],
    ['Median |DOM20 − roof|', b.roofCheck?.value ? metres(b.roofCheck.value.medianAbsoluteM) : 'Insufficient samples'],
    ['Raised areas to review', b.roofCheck?.value ? String(b.roofCheck.value.raisedRegions.length) : 'Unknown'],
    ['Base − median terrain', groundGapM === null ? 'Unknown' : metres(groundGapM)],
    ['Road inside shell', metres(roadInsideM)], ['OSM footprint overlap', osmCoverage === null ? 'Unknown' : pct(osmCoverage)]
  ])
  $('flags').replaceChildren()
  for (const flag of flags) {
    let text = descriptions[flag] ?? flag.replaceAll('-', ' ')
    if (flag === 'roof-shape-disagreement') text += ' OSM gives ' + osm?.value.tags['roof:shape'] + '.'
    if (flag === 'height-disagreement') text += ' OSM gives ' + osm?.value.tags.height + '.'
    $('flags').append(node('p', text))
  }
  for (const m of missing) {
    const p = node('p', 'Possible missing structure nearby · ' + Math.round(m.areaM2) + ' m² · ')
    const a = node('a', 'OSM ' + m.wayId + ' ↗')
    a.href = 'https://www.openstreetmap.org/way/' + m.wayId
    a.target = '_blank'
    a.rel = 'noopener noreferrer'
    p.append(a)
    if (m.aerialReview) p.append(' · ' + m.aerialReview.assessment)
    if (m.surface) p.append(' · median surface height ' + metres(m.surface.medianHeightM))
    $('flags').append(p)
  }
  if (!flags.length && !missing.length) $('flags').textContent = 'No automated flags.'
  $('source').textContent = JSON.stringify({building: b, facade: f, nearbyCandidates: missing, rendererRevision: revision, syntheticGameLayout: wall, reviews}, null, 2)
}

async function start() {
  const [buildings, facades, report, comparisons, layout, cache] = await Promise.all([
    json<Building[]>('data/survey/buildings.json'), json<Front[]>('data/survey/facades.json'),
    json<Report>('data/survey/qa.json'), json<Review>('data/survey/comparisons.json'),
    json<GameLayout>('data/survey/game-openings.json'),
    json<CaptureIndex>(cachePath + '/index.json').catch(() => undefined)
  ])
  const fronts = new Map(facades.map(f => [f.id, f]))
  const byId = new Map(buildings.map(b => [b.id, b]))
  const captured = new Set(facades.filter(f => cache && matches(cache, report.worldHash) && cache.frames[f.id] === frameKey(f)).map(f => f.id))
  const capturedIds = new Set(facades.filter(f => captured.has(f.id)).map(f => f.buildingId))
  const gameWalls = layout.worldHash === report.worldHash && comparisons.worldHash === report.worldHash
    && layout.rendererRevision === comparisons.rendererRevision
    ? layout.facades : {}
  const photos = new Set<string>(), measured = new Set<string>(), misaligned = new Set<string>()
  for (const b of buildings) for (const o of b.architecture.observations) {
    if (Object.hasOwn(sources, o.source)) photos.add(o.facadeId)
    if (isOpening(o)) {
      measured.add(o.facadeId)
      const wall = gameWalls[o.facadeId]
      if (wall && (nearestMask(o.value, wall) ?? 0) > o.value.uncertaintyM) misaligned.add(o.facadeId)
    }
  }
  const findings = new Map<string, Comparison[]>()
  if (comparisons.worldHash === report.worldHash) {
    for (const r of comparisons.comparisons) findings.set(r.facadeId, [...(findings.get(r.facadeId) ?? []), r])
  }
  const discrepancyCount = new Map(buildings.map(b => [b.id,
    b.facadeIds.reduce((sum, id) => sum + (findings.get(id)?.length ?? 0), 0)]))
  const noFinding = new Set(facades.filter(f => byId.get(f.buildingId)?.inWorld && inSlice(f.camera.x, f.camera.z)
    && photos.has(f.id) && !findings.has(f.id)).map(f => f.id))
  const wallFilters: Record<string, { has(id: string): boolean }> = {
    cached: captured, pending: { has: id => !captured.has(id) }, photo: photos, openings: measured,
    misaligned, comparison: findings, noFinding
  }
  const missing = new Map<string, Missing[]>()
  for (const m of report.missing) missing.set(m.nearestId, [...(missing.get(m.nearestId) ?? []), m])
  const summaries = [
    [buildings.length, 'Buildings'], [facades.length, 'Façades'],
    [captured.size + ' / ' + report.counts.eligible, 'Game captures'], [report.missing.length, 'OSM candidates']
  ] as const
  $('totals').replaceChildren(...summaries.map(([n, name]) => {
    const div = name === 'OSM candidates' ? node('button') : node('div')
    if (div instanceof HTMLButtonElement) {
      div.title = 'Review candidates against the aerial survey'
      div.onclick = showCandidates
    }
    div.append(node('strong', String(n)), node('span', name))
    return div
  }))
  document.querySelector('main')!.hidden = false
  const map = mountMap($('map'), buildings, facades, id => select(id), capturedIds, report.missing)
  const street = field('street'), search = $<HTMLInputElement>('search'), status = field('status'), sort = field('sort')
  const streets = [...new Set([...facades.map(f => f.street), ...buildings.map(mainStreet)])].filter(Boolean)
  for (const name of streets.sort((a, b) => priority(a) - priority(b) || a.localeCompare(b, 'de'))) street.add(new Option(name, name))
  for (const [k, n] of Object.entries(report.flags)) status.add(new Option(k.replaceAll('-', ' ') + ' (' + n + ')', k))

  let current: Front
  let queue: Building[] = []
  let index = 0, page = 0
  const pageSize = 25
  const overlay = $<HTMLInputElement>('overlay'), photo = $<HTMLInputElement>('photo')
  const openings = $<HTMLInputElement>('openings'), masks = $<HTMLInputElement>('masks')
  let imageUrl = '', diagram = false
  const searchText = new Map(buildings.map(b => [b.id, normalize([b.id, ...b.architecture.lod2.value.addresses,
    mainStreet(b), ...b.facadeIds.flatMap(id => [id, fronts.get(id)!.street])].join(' '))]))

  const candidates = $<HTMLDialogElement>('candidates')
  button('closeGallery').onclick = () => candidates.close()
  function showCandidates() {
    candidates.showModal()
    if ($('gallery').childElementCount) return
    for (const m of report.missing) {
      const card = node('article')
      const canvas = node('canvas')
      const b = byId.get(m.nearestId)!
      const jump = node('button', 'Inspect nearby shell')
      jump.onclick = () => {
        candidates.close()
        street.value = status.value = search.value = ''
        refresh(m.nearestId)
        $('detail').scrollIntoView({block:'start'})
      }
      const link = node('a', 'OSM ' + m.wayId + ' ↗')
      link.href = 'https://www.openstreetmap.org/way/' + m.wayId
      link.target = '_blank'
      link.rel = 'noopener noreferrer'
      card.append(canvas, link, node('p', Math.round(m.areaM2) + ' m² · ' + pct(m.lod2Coverage) + ' LoD2 overlap'),
        node('p', m.surface ? metres(m.surface.medianHeightM) + ' median height · ' + pct(m.surface.aboveTwoMFraction) + ' ≥2 m'
          : 'Surface height unavailable'), jump)
      if (m.aerialReview) {
        const p = node('p', m.aerialReview.note)
        p.prepend(node('b', m.aerialReview.assessment + ' · ' + m.aerialReview.confidence + ' · '))
        card.insertBefore(p, jump)
      }
      $('gallery').append(card)
      aerial(canvas, b, null, [m]).then(complete => {
        canvas.dataset.ready = '1'
        if (!complete) card.append(node('p', 'Missing aerial tile'))
      })
    }
  }

  function filter(b: Building) {
    if (!searchText.get(b.id)!.includes(normalize(search.value.trim()))) return false
    if (street.value && mainStreet(b) !== street.value && !b.facadeIds.some(id => fronts.get(id)!.street === street.value)) return false
    const selected = wallFilters[status.value]
    if (selected) return (status.value !== 'pending' || b.inWorld) && b.facadeIds.some(id => selected.has(id))
    switch (status.value) {
      case '': return true
      case 'world': return b.inWorld
      case 'outside': return !b.inWorld
      case 'unverified': return !b.facadeIds.some(id => photos.has(id))
      case 'conflict': return b.qa.flags.some(f => f.endsWith('-disagreement'))
      case 'missing': return missing.has(b.id)
      default: return b.qa.flags.includes(status.value)
    }
  }

  function compare(a: Building, b: Building) {
    const importance = b.qa.importance - a.qa.importance
    if (sort.value === 'quality') return a.qa.quality - b.qa.quality || importance
    if (sort.value === 'best') return b.qa.quality - a.qa.quality || importance
    if (sort.value === 'findings') return discrepancyCount.get(b.id)! - discrepancyCount.get(a.id)! || importance
    if (sort.value === 'flags') return b.qa.flags.length - a.qa.flags.length || importance
    if (sort.value === 'importance') return importance
    const front = (b: Building) => fronts.get(b.primaryFacadeId!)!
    return priority(mainStreet(a)) - priority(mainStreet(b)) || Number(b.inWorld) - Number(a.inWorld)
      || Number(front(a).issues.includes('frame-limit')) - Number(front(b).issues.includes('frame-limit')) || importance
  }

  function showPage() {
    const offset = page * pageSize
    const list = $('queue')
    list.replaceChildren(...queue.slice(offset, offset + pageSize).map(b => {
      const row = node('button')
      const score = sort.value === 'findings' ? 'Differences ' + discrepancyCount.get(b.id)
        : sort.value === 'flags' ? 'Flags ' + b.qa.flags.length
        : sort.value === 'quality' || sort.value === 'best' ? 'Quality ' + b.qa.quality : 'Impact ' + b.qa.importance
      row.append(node('span', label(b)), node('small', b.id + ' · ' + b.facadeIds.length + (b.facadeIds.length === 1 ? ' view' : ' views')),
        node('b', score))
      row.onclick = () => select(b.id)
      if (current?.buildingId === b.id) row.setAttribute('aria-current', 'true')
      return row
    }))
    button('previousPage').disabled = page === 0
    button('nextPage').disabled = offset + pageSize >= queue.length
    $('page').textContent = queue.length ? (page + 1) + ' / ' + Math.ceil(queue.length / pageSize) : ''
    const selected = list.querySelector<HTMLElement>('[aria-current]')
    list.scrollTop = selected ? selected.offsetTop - list.firstElementChild!.getBoundingClientRect().height - (list.firstElementChild as HTMLElement).offsetTop : 0
  }

  function showGame(f: Front) {
    const host = $('game')
    host.replaceChildren()
    const building = byId.get(f.buildingId)!
    const boxes = building.architecture.observations.filter(o => o.facadeId === f.id).filter(isOpening).map(o => o.value)
    const synthetic = gameWalls[f.id]?.openings
    openings.parentElement!.hidden = masks.parentElement!.hidden = true
    function addBoxes(flat?: ReturnType<typeof elevation>) {
      if (synthetic?.length) {
        masks.parentElement!.hidden = false
        $('maskCount').textContent = synthetic.length + (synthetic.length === 1 ? ' game mask' : ' game masks') + ' · ' + layout.rendererRevision.slice(0, 8)
        const canvas = node('canvas')
        canvas.id = 'synthetic'
        canvas.hidden = !masks.checked
        openingOverlay(canvas, f, building.ground, synthetic, flat, true)
        host.append(canvas)
      }
      if (!boxes.length) return
      openings.parentElement!.hidden = false
      $('openingCount').textContent = boxes.length + (boxes.length === 1 ? ' opening' : ' openings')
      const canvas = node('canvas')
      canvas.id = 'measured'
      canvas.hidden = !openings.checked
      openingOverlay(canvas, f, building.ground, boxes, flat)
      host.append(canvas)
    }
    const active = building.inWorld && inSlice(f.camera.x, f.camera.z)
    button('mode').hidden = !active
    button('mode').textContent = diagram ? 'Game view' : 'Elevation'
    overlay.parentElement!.hidden = !active || diagram
    if (!active || diagram) {
      $('leftTitle').textContent = 'LoD2 elevation'
      const canvas = node('canvas')
      host.append(canvas)
      addBoxes(elevation(canvas, f))
      $('gameNote').textContent = active ? 'Wall profile and DGM1 terrain' : 'Outside the compiled game area'
      return
    }
    $('leftTitle').textContent = 'Game view'
    function put(url: string, note: string) {
      const img = node('img')
      img.alt = 'Game capture of ' + f.id
      img.onerror = () => { if (current === f) offerCapture() }
      img.src = url
      const canvas = node('canvas')
      canvas.hidden = !overlay.checked
      outline(canvas, f)
      host.replaceChildren(img, canvas)
      addBoxes()
      $('gameNote').textContent = note + (synthetic?.length ? ' · Historical masks, renderer ' + layout.rendererRevision.slice(0, 8) : '')
    }
    function offerCapture() {
      const load = node('button', 'Render this view')
      $('gameNote').textContent = 'No local capture'
      load.onclick = async () => {
        load.disabled = true
        load.textContent = 'Loading game…'
        try {
          const game = await loadGame()
          if (current === f && !diagram) put(render(game, report.worldHash, f), 'Live · 15:00')
        } catch (e) {
          if (current === f && !diagram) host.replaceChildren(node('p', String(e)))
        }
      }
      host.replaceChildren(load)
    }
    if (captured.has(f.id)) put('/' + frameFile(f), 'Cached · 15:00 · renderer revision unverified')
    else offerCapture()
  }

  function showAerial(f: Front) {
    if (imageUrl) URL.revokeObjectURL(imageUrl)
    imageUrl = ''
    photo.value = ''
    $('rightTitle').textContent = 'DOP20 aerial'
    button('photoPick').textContent = 'Local photo'
    const canvas = node('canvas')
    $('aerial').replaceChildren(canvas)
    $('aerialNote').textContent = 'Loading aerial…'
    aerial(canvas, byId.get(f.buildingId)!, f, missing.get(f.buildingId) ?? []).then(complete => {
      if (!canvas.isConnected) return
      $('aerialNote').textContent = complete ? 'North up · Orange wall · Cyan rings mark raised areas' : 'Local aerial incomplete · Run bun tools/survey/aerial.ts'
    })
  }
  button('photoPick').onclick = () => imageUrl ? showAerial(current) : photo.click()
  photo.onchange = () => {
    const file = photo.files?.[0]
    if (!file || !['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) return
    const img = node('img')
    imageUrl = URL.createObjectURL(file)
    img.alt = 'Local comparison photograph'
    img.onerror = () => { if (img.isConnected) $('aerialNote').textContent = 'Photograph could not be decoded.' }
    img.src = imageUrl
    $('aerial').replaceChildren(img)
    $('aerialNote').textContent = 'Local only · Clears when you switch walls'
    $('rightTitle').textContent = 'Local photo'
    button('photoPick').textContent = 'Show aerial'
  }
  button('mode').onclick = () => { diagram = !diagram; showGame(current) }
  masks.onchange = () => {
    const canvas = document.getElementById('synthetic')
    if (canvas) canvas.hidden = !masks.checked
  }
  openings.onchange = () => {
    const canvas = document.getElementById('measured')
    if (canvas) canvas.hidden = !openings.checked
  }
  overlay.onchange = () => {
    const canvas = $('game').querySelector('canvas')
    if (canvas) canvas.hidden = !overlay.checked
  }

  function select(id: string, facadeId?: string) {
    index = queue.findIndex(b => b.id === id)
    if (index < 0) return
    const b = queue[index]
    const views = b.facadeIds.map(id => fronts.get(id)!)
    const selected = wallFilters[status.value]
    const preferred = views.filter(v => !selected || selected.has(v.id))
    const exact = normalize(search.value.trim())
    if (sort.value === 'findings') preferred.sort((a,b) => (findings.get(b.id)?.length ?? 0) - (findings.get(a.id)?.length ?? 0))
    const f = views.find(f => f.id === facadeId) ?? preferred.find(f => normalize(f.id) === exact)
      ?? preferred.find(f => f.street === street.value) ?? preferred[0] ?? views[0]
    current = f
    page = Math.floor(index / pageSize)
    history.replaceState(null, '', '#' + f.id)
    $('identifier').textContent = b.id + (b.inWorld ? ' · IN GAME' : ' · SURVEY ONLY')
    $('name').textContent = label(b)
    $('position').textContent = (index + 1) + ' / ' + queue.length
    button('prev').disabled = index === 0
    button('next').disabled = index === queue.length - 1
    field('facade').replaceChildren(...views.map((v, i) => new Option(
      'Wall ' + (i + 1) + ' of ' + views.length + ' · ' + v.street + ' · ' + v.status
      + (findings.has(v.id) ? ' · Compared (' + findings.get(v.id)!.length + ')' : photos.has(v.id) ? ' · Photo' : '')
      + (measured.has(v.id) ? ' · Measured' : ''), v.id)))
    field('facade').value = f.id
    $<HTMLAnchorElement>('streetView').href = f.streetViewUrl
    $<HTMLAnchorElement>('annotate').href = './annotate.html?facade=' + encodeURIComponent(f.id)
    $<HTMLAnchorElement>('shell').href = './shell.html?facade=' + encodeURIComponent(f.id)
    const { heading, pitch, fov } = f.camera
    $('pose').replaceChildren(...[
      ['Wall width', metres(f.widthM)], ['Distance', metres(f.distanceM)], ['Grid heading', heading.toFixed(1) + '°'],
      ['Pitch', pitch.toFixed(1) + '°'], ['Horiz. FoV', fov + '°'], ['Open width', pct(f.sightlines?.openFraction ?? f.visibleFraction)]
    ].map(([label, value]) => {
      const el = node('div')
      el.append(node('small', label), node('strong', value))
      return el
    }))
    const issues = f.issues.map(i => i.replaceAll('-', ' '))
    if (f.profile.some(p => p.topY === null)) issues.push('incomplete roofline')
    const surface = f.sightlines?.surface
    if (f.sightlines?.nearWallM != null) issues.push('camera ' + metres(f.sightlines.nearWallM) + ' from wall')
    if (surface) issues.push('DOM20 rays blocked ' + surface.blocked + '/' + surface.sampled
      + (surface.unknown ? ' · ' + surface.unknown + ' unknown' : ''))
    $('cameraNote').textContent = (issues.length ? issues.join(' · ') + '. ' : '') + 'Street View coverage and camera position are unverified.'
    map.select(b.id, f.id)
    showPage()
    showGame(f)
    showAerial(f)
    showRecords(b, f, missing.get(id) ?? [], findings.get(f.id) ?? [], comparisons.rendererRevision, gameWalls[f.id])
  }

  function refresh(hash = '') {
    queue = buildings.filter(filter).sort(compare)
    page = 0
    $('count').textContent = queue.length + (queue.length === 1 ? ' building' : ' buildings')
    $('detail').hidden = !queue.length
    $('empty').hidden = !!queue.length
    map.filter(new Set(queue.map(b => b.id)))
    if (!queue.length) return showPage()
    const requested = fronts.get(hash)?.buildingId ?? hash
    select(queue.find(b => b.id === requested)?.id ?? queue[0].id, hash)
  }
  button('reset').onclick = () => { street.value = status.value = search.value = ''; sort.value = 'priority'; refresh() }
  for (const input of [street, status, sort, search]) input.oninput = () => refresh()
  button('previousPage').onclick = () => { page--; showPage() }
  button('nextPage').onclick = () => { page++; showPage() }
  button('prev').onclick = () => select(queue[index - 1].id)
  button('next').onclick = () => select(queue[index + 1].id)
  field('facade').onchange = () => select(current.buildingId, field('facade').value)
  window.addEventListener('keydown', e => {
    if (candidates.open || !queue.length || e.altKey || e.ctrlKey || e.metaKey || (e.target as HTMLElement).matches('input, select, canvas')) return
    if (e.key === 'ArrowLeft') button('prev').click()
    if (e.key === 'ArrowRight') button('next').click()
    const f = field('facade')
    if (e.key === '[' || e.key === ']') {
      const next = f.options[f.selectedIndex + (e.key === ']' ? 1 : -1)]
      if (next) select(current.buildingId, next.value)
    }
  })
  refresh(location.hash.slice(1))
}

start().catch(e => {
  $('error').hidden = false
  $('error').textContent = String(e) + '. Build the survey data before opening this page.'
})
