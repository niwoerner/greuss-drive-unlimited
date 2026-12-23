// Browser-safe rectification and validation shared by the offline survey and media editor.
import type { Station } from './profile'

export const openingAttributes = ['window', 'door', 'garage', 'niche']
export const detailAttributes = [
  'facadeColour', 'finish', 'windowLayout', 'shutters', 'doors', 'garageDoors',
  'balconies', 'roofMaterial', 'chimneys', 'gutters', 'fences', 'garden', 'gable', 'trim', 'roofFeatures',
]
export type PhotoSource = {
  kind: 'owner' | 'commons' | 'mapillary'
  author: string
  url?: string
  date: string
  license: string
  frameSeconds?: number
}
export type Observation = {
  facadeId: string
  source: string
  confidence: 'low' | 'medium' | 'high'
  attribute: string
  value: unknown
}
export type PhotoObservation = Observation & {
  controls?: number[][]
  corners?: number[][]
  uncertaintyM?: number
}
export type Evidence = { sources: Record<string, PhotoSource>, observations: PhotoObservation[] }
export type SurveyWall = {
  id: string, buildingId: string, widthM: number, start: number[], end: number[], profile: Station[]
}

function fourPoints(points: number[][], dimensions: number) {
  if (!Array.isArray(points) || points.length !== 4 ||
      !points.every(p => Array.isArray(p) && p.length === dimensions && p.every(Number.isFinite)))
    throw Error('Expected four finite points with ' + dimensions + ' coordinates each')
}

// Four independent control points determine the 8 coefficients of the
// planar photo -> (horizontal, vertical) homography with H[2][2] = 1.
export function wallTransform(controls: number[][]) {
  fourPoints(controls, 4)
  const rows = controls.flatMap(([x, y, u, v]) => [
    [x, y, 1, 0, 0, 0, -u * x, -u * y, u],
    [0, 0, 0, x, y, 1, -v * x, -v * y, v],
  ])
  for (let k = 0; k < 8; k++) {
    let pivot = k
    for (let i = k + 1; i < 8; i++) if (Math.abs(rows[i][k]) > Math.abs(rows[pivot][k])) pivot = i
    const scale = rows[pivot][k]
    if (Math.abs(scale) < 1e-9) throw Error('Degenerate photo controls')
    const row = rows[pivot].map(v => v / scale)
    rows[pivot] = rows[k]
    rows[k] = row
    for (let i = 0; i < 8; i++) {
      if (i === k) continue
      const factor = rows[i][k]
      rows[i] = rows[i].map((v, j) => v - factor * row[j])
    }
  }
  const [a, b, c, d, e, f, g, h] = rows.map(row => row[8])
  const sign = Math.sign(g * controls[0][0] + h * controls[0][1] + 1)
  const project = ([x, y]: number[]) => {
    const w = g * x + h * y + 1
    if (!Number.isFinite(w) || sign * w < 1e-8) throw Error('Photo controls cross a vanishing line')
    return [(a * x + b * y + c) / w, (d * x + e * y + f) / w]
  }
  for (const p of controls) {
    const [u, v] = project(p)
    if (!(Math.hypot(u - p[2], v - p[3]) < 1e-5)) throw Error('Unstable photo controls')
  }
  return project
}

export function rectify(controls: number[][], corners: number[][]) {
  fourPoints(corners, 2)
  const projected = corners.map(wallTransform(controls))
  const xs = projected.map(p => p[0]), ys = projected.map(p => p[1])
  const l = Math.min(...xs), r = Math.max(...xs), b = Math.min(...ys), t = Math.max(...ys)
  if (!(r - l > 0.05 && t - b > 0.05)) throw Error('Degenerate opening')
  return {
    centerM: +((l + r) / 2).toFixed(2), heightAboveGroundM: +((b + t) / 2).toFixed(2),
    widthM: +(r - l).toFixed(2), heightM: +(t - b).toFixed(2),
  }
}

// Check the entire horizontal span at both corners and every roof break inside it.
export function validateOpening(box: ReturnType<typeof rectify>, f: SurveyWall, ground: number) {
  const left = box.centerM - box.widthM / 2, right = box.centerM + box.widthM / 2
  const sill = ground + box.heightAboveGroundM - box.heightM / 2
  if (!(left >= -1e-6 && right <= f.widthM + 1e-6 && sill >= ground - 1e-6))
    throw Error('Opening outside wall ' + f.id)
  if (f.profile.length < 2) throw Error('Missing profile ' + f.id)
  for (let i = 1; i < f.profile.length; i++) {
    const a = f.profile[i - 1], b = f.profile[i]
    if (a.uM >= right || b.uM <= left) continue
    if (a.topY === null || b.topY === null) throw Error('Missing wall top ' + f.id)
    for (const u of [Math.max(a.uM, left), Math.min(b.uM, right)]) {
      const t = (u - a.uM) / (b.uM - a.uM)
      if (sill + box.heightM > a.topY + t * (b.topY - a.topY) + 1e-6)
        throw Error('Opening exceeds wall top ' + f.id)
    }
  }
}

export function validatePhotoSource(source: PhotoSource) {
  if (!source?.author?.trim() || !source.license?.trim() || !/^\d{4}-\d\d-\d\d$/.test(source.date) ||
      !Number.isFinite(Date.parse(source.date)) || new Date(source.date).toISOString().slice(0, 10) !== source.date)
    throw Error('Require a credited source, licence and capture date')
  if (source.frameSeconds !== undefined && (!Number.isFinite(source.frameSeconds) || source.frameSeconds < 0))
    throw Error('Invalid recording timestamp')
  if (source.kind === 'owner') {
    if (source.url) throw Error('Keep owner media local')
    return
  }
  const url = new URL(source.url ?? '')
  if (url.protocol !== 'https:' || !(
    (source.kind === 'commons' && url.hostname === 'commons.wikimedia.org' && url.pathname.startsWith('/wiki/File:')) ||
    (source.kind === 'mapillary' && url.hostname === 'www.mapillary.com' && /^\d+$/.test(url.searchParams.get('pKey') ?? ''))
  )) throw Error('Unrecognized photo source')
}

export function photoObservation(input: PhotoObservation, f: SurveyWall, ground: number): Observation {
  const {source, facadeId, confidence, attribute, controls, corners, uncertaintyM} = input
  if (facadeId !== f.id || !['low', 'medium', 'high'].includes(confidence)) throw Error('Invalid observation for ' + f.id)
  let value = input.value
  if (openingAttributes.includes(attribute)) {
    if (!controls || !corners || !Number.isFinite(uncertaintyM) || !(uncertaintyM! > 0))
      throw Error('Missing opening calibration or uncertainty for ' + f.id)
    if (value !== undefined && (!value || Array.isArray(value) || typeof value !== 'object'))
      throw Error('Opening style must be an object')
    const box = rectify(controls, corners)
    validateOpening(box, f, ground)
    value = { ...value as object, ...box, uncertaintyM }
  } else if (!detailAttributes.includes(attribute) || typeof value !== 'string' || !value.trim() || controls || corners)
    throw Error('Unknown or malformed architectural detail for ' + f.id)
  return {source, facadeId, confidence, attribute, value}
}
