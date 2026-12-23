import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import type { Architecture } from './architecture'
import type { Facade, SurveyBuilding } from './geo'
import type { Opening } from './model'
import type { Vec3 } from './municipality'
import type { Station } from './profile'

type LocalShell = { id: string, worldHash: string, roofs: Vec3[][], walls: Vec3[][] }
type Front = Facade & { profile: Station[] }
type House = SurveyBuilding & { architecture: Architecture, surfaceRepair?: object }
const el = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
const link = (id: string) => el<HTMLAnchorElement>(id)
const checkbox = (id: string) => el<HTMLInputElement>(id)
const vector = (coords: number[]) => new THREE.Vector3().fromArray(coords)

async function read<T>(path: string): Promise<T> {
  const response = await fetch(path)
  if (!response.ok || !response.headers.get('content-type')?.includes('json'))
    throw Error('Survey shell cache missing. Run bun run survey:fetch and bun run survey:build in this worktree.')
  return response.json()
}

// Triangulate in each surface's own plane, retaining all original xyz values.
function surfaces(rings: Vec3[][], material: THREE.Material) {
  const positions: number[] = [], edges: number[] = []
  for (const ring of rings) {
    const points = ring.slice(0, -1).map(vector)
    const normal = new THREE.Vector3()
    for (let i = 0; i < points.length; i++) {
      const a = points[i], b = points[(i + 1) % points.length]
      normal.add(new THREE.Vector3().crossVectors(a, b))
      edges.push(...a.toArray(), ...b.toArray())
    }
    normal.normalize()
    const axis = new THREE.Vector3(1, 0, 0)
    if (Math.abs(normal.x) > 0.9) axis.set(0, 1, 0)
    axis.cross(normal).normalize()
    const up = new THREE.Vector3().crossVectors(normal, axis)
    const poly = points.map(p => new THREE.Vector2(p.dot(axis), p.dot(up)))
    for (const tri of THREE.ShapeUtils.triangulateShape(poly, []))
      for (const i of tri) positions.push(...points[i].toArray())
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geo.computeVertexNormals()
  const mesh = new THREE.Mesh(geo, material)
  const wire = new THREE.BufferGeometry()
  wire.setAttribute('position', new THREE.Float32BufferAttribute(edges, 3))
  mesh.add(new THREE.LineSegments(wire, new THREE.LineBasicMaterial({ color: 0x384849, transparent: true, opacity: 0.38 })))
  return mesh
}

async function start() {
  const facadeId = new URLSearchParams(location.search).get('facade')
  const [fronts, houses, instructions, report] = await Promise.all([
    read<Front[]>('/data/survey/facades.json'),
    read<House[]>('/data/survey/buildings.json'),
    read<Record<string, { actions: ({op: string} | Opening)[] }>>('/data/survey/modelling.json'),
    read<{worldHash: string}>('/data/survey/qa.json')
  ])
  const first = fronts.find(f => f.id === facadeId)
  const b = houses.find(b => b.id === first?.buildingId)
  if (!first || !b) throw Error('Select a wall in the survey first.')
  const model = await read<LocalShell>('/.cache/survey/shells/' + b.id + '.json')
  if (model.id !== b.id || model.worldHash !== report.worldHash) throw Error('Outdated local cache. Rebuild the survey.')
  const building = b
  const views = b.facadeIds.map(id => fronts.find(f => f.id === id)!)
  const openings = instructions[b.id].actions.filter((o): o is Opening => o.op === 'preview-opening')
  const choice = el<HTMLSelectElement>('facade')
  for (const f of views) {
    const count = openings.filter(o => o.facadeId === f.id).length
    choice.add(new Option('Edge ' + f.edges[0] + ' · ' + f.street + (count ? ' · ' + count + ' measured' : ''), f.id))
  }
  el('meta').textContent = b.id + (b.inWorld ? ' · In game' : ' · Outside game area')
  el('address').textContent = b.architecture.lod2.value.addresses[0] || b.street
  if (b.surfaceRepair) el('repair').textContent = 'Includes reviewed LoD2 surface reclassification.'
  const canvas = el<HTMLCanvasElement>('canvas')
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true })
  renderer.setPixelRatio(Math.min(2, devicePixelRatio))
  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(42, 1, 0.05, 2000)
  const controls = new OrbitControls(camera, canvas)
  controls.enablePan = false
  controls.maxPolarAngle = Math.PI * 0.54
  const light = new THREE.DirectionalLight(0xfff3e5, 2.45)
  light.position.set(-5, 8, 3)
  scene.add(light, new THREE.HemisphereLight(0xf6faff, 0xd7d1bc, 1.8))
  const roof = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide })
  const walls = surfaces(model.walls, new THREE.MeshStandardMaterial({ color: 0xe9e5d8, side: THREE.DoubleSide }))
  const roofs = surfaces(model.roofs, roof)
  scene.add(walls, roofs)
  const box = new THREE.Box3().setFromObject(walls).expandByObject(roofs)
  const center = box.getCenter(new THREE.Vector3()), size = box.getSize(new THREE.Vector3())
  const gridWidth = Math.ceil(1.7 * Math.max(size.x, size.z))
  const grid = new THREE.GridHelper(gridWidth, gridWidth, 0xa2ada4, 0xc3cbc2)
  grid.position.set(center.x, b.ground - 0.005, center.z)
  scene.add(grid)
  const marks = new THREE.Group()
  scene.add(marks)
  const buttons: HTMLButtonElement[] = []
  const patches = openings.map((o, i) => {
    const normal = vector(o.normal)
    const mark = new THREE.Mesh(new THREE.PlaneGeometry(...o.sizeM),
      new THREE.MeshBasicMaterial({ color: 0x007f82, side: THREE.DoubleSide }))
    mark.position.copy(vector(o.center)).addScaledVector(normal, 0.035)
    mark.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal)
    mark.add(new THREE.LineSegments(new THREE.EdgesGeometry(mark.geometry), new THREE.LineBasicMaterial({color: 0x143635})))
    marks.add(mark)
    const item = document.createElement('li'), button = document.createElement('button')
    const title = document.createElement('strong')
    title.textContent = o.attribute + ' · ' + o.sizeM.join(' × ') + ' m'
    button.append(title, '±' + o.uncertaintyM + ' m · ' + o.confidence + ' confidence' + (o.reviewGround ? ' · Check terrain' : ''))
    button.onclick = () => select(views.find(v => v.id === o.facadeId)!, i)
    buttons.push(button)
    item.append(button)
    el('actions').append(item)
    return mark
  })
  el('count').textContent = openings.length + ' measured opening' + (openings.length === 1 ? '' : 's')
  const trace = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({
    color: 0xec600e, depthTest: false, transparent: true, opacity: 0.95
  }))
  trace.renderOrder = 5
  scene.add(trace)
  const tint = b.architecture.roofColour?.value.hex
  checkbox('tint').checked = !!tint
  checkbox('tint').disabled = !tint
  checkbox('show').disabled = !openings.length
  function render() {
    roof.color.set(checkbox('tint').checked && tint ? tint : '#989c98')
    trace.visible = checkbox('outline').checked
    marks.visible = checkbox('show').checked
    renderer.render(scene, camera)
  }
  function position(dir: THREE.Vector3) {
    controls.target.copy(center)
    const distance = 0.55 * size.length() / Math.sin(camera.fov * Math.PI / 360) / Math.min(1, camera.aspect)
    camera.position.copy(center).addScaledVector(dir.normalize(), distance)
    controls.update()
    render()
  }
  function select(f: Front, selected = -1) {
    choice.value = f.id
    history.replaceState(null, '', '?facade=' + encodeURIComponent(f.id))
    link('back').href = './#' + f.id
    link('measure').href = './annotate.html?facade=' + f.id
    link('street').href = f.streetViewUrl
    const details = el('facts')
    details.replaceChildren()
    const lod = building.architecture.lod2.value
    for (const [label, value] of [
      ['Width', f.widthM.toFixed(2) + ' m'], ['Roof', lod.roofShape || lod.roofType],
      ['Building height', (building.roof - building.ground).toFixed(2) + ' m'],
      ['Roof tint', tint || 'Unobserved'], ['Source', building.architecture.lod2.source]
    ]) {
      const dt = document.createElement('dt'), dd = document.createElement('dd')
      dt.textContent = label
      dd.textContent = value
      details.append(dt, dd)
    }
    const coords: number[] = []
    function point(p: Station, y: number) {
      const fraction = p.uM / f.widthM
      return [f.start[0] + fraction * (f.end[0] - f.start[0]), y, f.start[1] + fraction * (f.end[1] - f.start[1])]
    }
    for (const [i, p] of f.profile.entries()) {
      if (p.topY === null) continue
      if (!i || i === f.profile.length - 1) coords.push(...point(p, p.terrainY), ...point(p, p.topY))
      const q = f.profile[i + 1]
      if (q?.topY != null) coords.push(...point(p, p.terrainY), ...point(q, q.terrainY), ...point(p, p.topY), ...point(q, q.topY))
    }
    trace.geometry.dispose()
    trace.geometry = new THREE.BufferGeometry()
    trace.geometry.setAttribute('position', new THREE.Float32BufferAttribute(coords, 3))
    patches.forEach((patch, i) => {
      patch.material.color.set(i === selected ? 0xfbba39 : 0x007f82)
      buttons[i].setAttribute('aria-pressed', String(i === selected))
    })
    const angle = f.camera.heading * Math.PI / 180
    position(new THREE.Vector3(-Math.sin(angle), 0.34, Math.cos(angle)))
    canvas.dataset.ready = f.id
  }
  controls.addEventListener('change', render)
  el('reset').onclick = () => select(views[choice.selectedIndex])
  el('above').onclick = () => position(new THREE.Vector3(0, 1, 0.0001))
  choice.onchange = () => select(views[choice.selectedIndex])
  for (const id of ['show', 'tint', 'outline']) checkbox(id).onchange = render
  document.querySelector('main')!.hidden = false
  function resize() {
    const { clientWidth: w, clientHeight: h } = el('scene')
    renderer.setSize(w, h, false)
    camera.aspect = w / h
    camera.updateProjectionMatrix()
    render()
  }
  new ResizeObserver(resize).observe(el('scene'))
  resize()
  select(first)
}
start().catch(e => {
  el('error').hidden = false
  el('error').textContent = e.message
})
