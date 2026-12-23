import { readFileSync } from 'node:fs'
import { gameToUtm, utmToGame } from '../../src/world/coords.ts'
import pins from '../../data/survey/sources.json'
import { gml } from './sources.ts'
import { box, coverage, type missingCandidates } from './qa-geometry.ts'

type Candidate = ReturnType<typeof missingCandidates>[number]
type Review = ['roof-like' | 'no-clear-roof' | 'inconclusive', string]

// Visual checks on the pinned DOP20 overview, OSM polygons overlaid at 40 cm.
// Descriptions of the imagery only. Never promote these to LoD2 IDs.
const reviews: Record<number, Review> = {
  425343945: ['no-clear-roof', 'Light disturbed ground between larger rectangular roofs.'],
  922039778: ['inconclusive', 'Paving and several small pale shapes. The western corner overlaps a larger roof.'],
  908346380: ['no-clear-roof', 'A paved route and planted verge cross the outline.'],
  680590392: ['inconclusive', 'Broad uniform grey rectangle extends past the outline. No distinct roof edge inside.'],
  910595162: ['inconclusive', 'Vegetation and a grid of pale lines. No continuous roof visible.'],
  910595151: ['roof-like', 'Red roof-like surface with trees obscuring part of the eastern edge.'],
  909555715: ['roof-like', 'Adjacent light grey and reddish planes with dark shadow between them.'],
  583174584: ['no-clear-roof', 'Grass and vegetation dominate the outlined area.'],
  912716243: ['roof-like', 'Bright rectangular plane adjoining the red roof to the east.'],
  917106383: ['inconclusive', 'Narrow grey strip shifted west of the outline.'],
  912727949: ['no-clear-roof', 'Small light spot in a green patch west of a larger roof.'],
  579886896: ['inconclusive', 'The edge of a pale rectangular object extends well south of the outline.'],
  917106389: ['inconclusive', 'Grey strip beside a similarly coloured structure. No distinct roof break.'],
  917106382: ['roof-like', 'Narrow grey rectangular plane with a shaded northern edge.'],
  917106365: ['inconclusive', 'Pale rectangular object extends southwest of the outline.'],
  917106378: ['roof-like', 'Long red plane following the edge of the field.'],
  914657489: ['no-clear-roof', 'Green patch beside trees and an existing shell.'],
  912915137: ['inconclusive', 'Narrow wedge between buildings partly obscured by shadow.'],
  915493592: ['inconclusive', 'Bright L-shaped surface alongside the larger building.'],
  917106356: ['no-clear-roof', 'Small circular area with mixed paving and vegetation.'],
  917106346: ['roof-like', 'Small bright rectangular surface beside the northwestern corner of a long roof.'],
  909589515: ['inconclusive', 'Reddish patch extends south of the polygon. Northern edge in shadow.'],
  917106355: ['inconclusive', 'Small bright spot among dark vegetation.']
}

export function aerialReview(candidate: Candidate) {
  const review = reviews[candidate.wayId]
  if (!review) return null
  const source = [...new Set(candidate.footprint.map(([x, z]) => {
    const [e, n] = gameToUtm(x, 0, z)
    return 'dop20-' + Math.floor(e / 1000) + '-' + Math.floor(n / 1000)
  }))]
  return { source, assessment: review[0], note: review[1], confidence: review[0] === 'inconclusive' ? 'low' : 'medium' }
}

// Being within 30 m of a survey building does not imply membership in the
// municipality. Check LoD2 shells excluded by the municipal filter too.
export function excludeNeighbours(candidates: Candidate[]) {
  const neighbours = []
  for (const path of gml) {
    for (const chunk of readFileSync(path, 'utf8').split('<bldg:Building gml:id="').slice(1)) {
      const municipality = chunk.match(/name="Gemeindeschluessel">\s*<gen:value>(\d+)</)?.[1]
      if (!municipality || municipality === pins.municipality) continue
      const coords = chunk.match(/<bldg:GroundSurface[\s\S]*?<gml:posList>([^<]+)</)?.[1].trim().split(/\s+/).map(Number)
      if (!coords || coords.length < 12) continue
      const ring: number[][] = []
      for (let i = 0; i < coords.length - 3; i += 3) {
        const [x, , z] = utmToGame(coords[i], coords[i + 1])
        ring.push([x, z])
      }
      neighbours.push({...box(ring), municipality, id: chunk.split('"', 1)[0]})
    }
  }
  const rejected = [], retained = []
  for (const candidate of candidates) {
    const target = box(candidate.footprint)
    const covered = coverage(target, neighbours)
    if (covered !== null && covered >= 0.5) {
      const matches = neighbours.filter(b => coverage(target, [b])).map(({id, municipality}) => ({id, municipality}))
      rejected.push({wayId: candidate.wayId, covered, matches})
    } else retained.push(candidate)
  }
  return {retained, rejected}
}
