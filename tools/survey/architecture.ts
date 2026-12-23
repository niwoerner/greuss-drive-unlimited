import { readFileSync, readdirSync } from 'node:fs'
import { basename } from 'node:path'
import { utmToGame } from '../../src/world/coords'
import { matchOsm, readOsmBuildings } from './architecture-osm'
import { readOrthophotos, sampleRoof } from './architecture-colour'

import { photoObservation, validatePhotoSource, type Observation, type SurveyWall, type Evidence } from './architecture-photo'

type Building = { id: string, footprint: number[][], ground: number, roof: number }
export type { Observation } from './architecture-photo'
export type Architecture = {
  lod2: ReturnType<typeof readBuilding>
  roofColour?: NonNullable<ReturnType<typeof sampleRoof>>
  osm?: {
    source: string
    confidence: 'medium'
    value: NonNullable<ReturnType<ReturnType<typeof matchOsm>['get']>>
  }
  observations: Observation[]
}

// CityGML AdV roofType and Bavarian ALKIS-OK BY codes (references in docs/survey/architecture.md).
const roofShapes: Record<string, string> = {
  '1000': 'flat', '2100': 'skillion', '2200': 'offset-skillion', '3100': 'gabled', '3200': 'hipped',
  '3300': 'half-hipped', '3400': 'mansard', '3500': 'pyramidal', '3600': 'conical', '3700': 'dome',
  '3800': 'sawtooth', '3900': 'arched', '4000': 'tower', '5000': 'mixed', '9999': 'other',
}
const functions: Record<string, string> = {
  '31001_1000': 'residential', '31001_2000': 'business-or-outbuilding', '31001_2463': 'garage',
  '31001_2523': 'transformer', '31001_3000': 'public', '31001_3012': 'town-hall',
  '31001_3041': 'church', '31001_3043': 'chapel', '31001_3052': 'care-facility',
  '31001_3065': 'daycare', '31001_3072': 'fire-station', '51009_1610': 'canopy', '53001_1800': 'bridge',
}

// LDBV LoD2 Kundeninformation tables 7.1–3 and 7.6. Only decode methods
// present in the pinned release. Unknown codes stay visible for review.
export function shellProvenance(location: string, ground: string, roof: string, method: string) {
  const decode = (table: Record<string, string>, code: string) => table[code] ?? code
  const survey = {
    location: decode({'1000': 'cadastre', '2000': 'photogrammetry'}, location),
    ground: decode({'1100': 'DGM1'}, ground),
    roof: decode({'1000': 'laser', '5000': 'automatic-photogrammetry', '6000': 'manual'}, roof),
    method: decode({'1000': 'automatic', '2000': 'semi-automatic', '3100': 'minimum-size-rule'}, method),
  }
  const confidence = method.startsWith('3') || roof === '3000' ? 'low' as const
    : location === '1000' && ground === '1100' && roof === '1000' && ['1000', '2000'].includes(method)
      ? 'high' as const : 'medium' as const
  return {survey, confidence}
}

// Use actual planes. The raw Dachneigung and Dachorientierung attributes use
// conventions that differ from pitch above horizontal and our grid north.
export function roofPlane(ring: number[][]) {
  let x = 0, y = 0, z = 0
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length]
    x += (a[1] - b[1]) * (a[2] + b[2])
    y += (a[2] - b[2]) * (a[0] + b[0])
    z += (a[0] - b[0]) * (a[1] + b[1])
  }
  const area = Math.hypot(x, y, z) / 2
  if (!area) throw Error('Degenerate roof plane')
  const pitch = Math.atan2(Math.hypot(x, z), Math.abs(y)) * 180 / Math.PI
  const sign = Math.sign(y)
  const azimuth = Math.atan2(x * sign, -z * sign) * 180 / Math.PI + 360
  return {
    areaM2: +area.toFixed(3),
    pitchDeg: +pitch.toFixed(2),
    ...(pitch >= 0.1 && sign ? {downhillDeg: +(azimuth % 360).toFixed(2) % 360} : {}),
  }
}

function readBuilding(chunk: string, source: string) {
  const prop = (k: string) => {
    const value = new RegExp('name="' + k + '">\\s*<gen:value>([^<]+)').exec(chunk)?.[1]
    if (!value) throw Error('Missing LoD2 property ' + k)
    return value
  }
  const roofType = /<bldg:roofType>([^<]+)/.exec(chunk)![1]
  const functionCode = /<bldg:function>([^<]+)/.exec(chunk)![1]
  const addresses = [...chunk.matchAll(/<xAL:ThoroughfareName>([^<]+)/g)].map(m => m[1])
  const eavesY = +utmToGame(0, 0, Number(prop('NiedrigsteTraufeDesGebaeudes')))[1].toFixed(3)
  const planes = [...chunk.matchAll(/<bldg:RoofSurface[^>]*>[\s\S]*?<gml:posList>([^<]+)/g)].map(m => {
    const coords = m[1].trim().split(/\s+/).map(Number)
    const ring = []
    for (let i = 0; i < coords.length; i += 3) ring.push(utmToGame(coords[i], coords[i + 1], coords[i + 2]))
    return roofPlane(ring)
  })
  if (!planes.length || !Number.isFinite(eavesY)) throw Error('Missing LoD2 roof geometry')
  const {survey, confidence} = shellProvenance(prop('DatenquelleLage'), prop('DatenquelleBodenhoehe'),
    prop('DatenquelleDachhoehe'), prop('Methode'))
  return {
    source, confidence,
    value: {
      survey, addresses, functionCode, functionClass: functions[functionCode], footprintDate: prop('Grundrissaktualitaet'),
      roofType, roofShape: roofShapes[roofType], eavesY, planes,
    },
  }
}

export async function extractArchitecture(
  buildings: Building[],
  gmlPaths: string[] = ['.cache/data/lod2_554_5518.gml'],
  osmXml?: string,
  extraDopPaths: string[] = [],
  facades?: SurveyWall[],
): Promise<Record<string, Architecture>> {
  const requested = new Set(buildings.map(b => b.id))
  const out: Record<string, Architecture> = {}
  for (const path of gmlPaths) {
    const tile = /^(?:lod2_)?(\d{3})_(\d{4})\.gml$/.exec(basename(path))
    if (!tile) throw Error('Unexpected survey LoD2 tile ' + path)
    const source = 'lod2-' + tile[1] + '-' + tile[2]
    for (const chunk of readFileSync(path, 'utf8').split('<bldg:Building gml:id="').slice(1)) {
      const id = chunk.slice(0, chunk.indexOf('"'))
      if (!requested.has(id)) continue
      if (out[id]) throw Error('Duplicate LoD2 ID ' + id)
      out[id] = {lod2: readBuilding(chunk, source), observations: []}
    }
  }
  for (const id of requested) if (!out[id]) throw Error('Missing LoD2 ID ' + id)
  const matches = matchOsm(buildings, readOsmBuildings(osmXml))
  const tiles = await readOrthophotos(buildings.map(b => b.footprint), extraDopPaths)
  for (const b of buildings) {
    const entry = out[b.id]
    const match = matches.get(b.id)
    if (match) entry.osm = {source: osmXml ? 'osm-village' : 'osm-greussenheim', confidence: 'medium', value: match}
    if (entry.lod2.value.functionClass === 'bridge') continue
    const colour = sampleRoof(tiles, b.footprint)
    if (colour) entry.roofColour = colour
  }
  if (facades) attachObservations(out, buildings, facades)
  return out
}

export function readEvidence() {
  return readdirSync('data/survey').filter(name => /^evidence(?:-[a-z0-9-]+)?\.json$/.test(name)).sort()
    .map(file => JSON.parse(readFileSync('data/survey/' + file, 'utf8')) as Evidence)
}

export function attachObservations(out: Record<string, Architecture>, buildings: Building[], facades: SurveyWall[]) {
  const bases = new Map(buildings.map(b => [b.id, b.ground]))
  const byId = new Map(facades.map(f => [f.id, f]))
  const sourceIds = new Set<string>()
  for (const evidence of readEvidence()) {
    for (const [id, source] of Object.entries(evidence.sources)) {
      if (!id || sourceIds.has(id)) throw Error('Missing or duplicate photo source ID ' + id)
      sourceIds.add(id)
      validatePhotoSource(source)
    }
    for (const item of evidence.observations) {
      if (!Object.hasOwn(evidence.sources, item.source)) throw Error('Missing photo source ' + item.source)
      const wall = byId.get(item.facadeId)
      if (!wall) throw Error('Missing photo wall ' + item.facadeId)
      const base = bases.get(wall.buildingId)
      if (base === undefined) throw Error('Missing building ' + wall.buildingId)
      out[wall.buildingId].observations.push(photoObservation(item, wall, base))
    }
  }

  // Only infer a position along a wall, never a door size. Skip ambiguous
  // projections close to corners and nodes several metres off the building.
  for (const [id, entry] of Object.entries(out)) {
    if (!entry.osm) continue
    for (const node of entry.osm.value.entrances) {
      const candidates = facades.filter(f => f.buildingId === id).flatMap(f => {
        const [x, z] = f.start, dx = f.end[0] - x, dz = f.end[1] - z
        const u = ((node.x - x) * dx + (node.z - z) * dz) / f.widthM
        const distance = Math.abs((node.x - x) * dz - (node.z - z) * dx) / f.widthM
        return u > 0.5 && u < f.widthM - 0.5 && distance < 1 ? [{facadeId: f.id, u, distance}] : []
      })
      if (candidates.length !== 1) continue
      const {facadeId, u, distance} = candidates[0]
      entry.observations.push({
        facadeId, source: entry.osm.source, attribute: 'entrance', confidence: 'low',
        value: { nodeId: node.nodeId, type: node.type, centerM: +u.toFixed(2), offsetM: +distance.toFixed(2) },
      })
    }
  }
}
