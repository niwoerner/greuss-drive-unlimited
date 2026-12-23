import { readFileSync } from 'node:fs'
import { canonicalOsmHash, parseOsm } from '../../compiler/osm'
import { lonLatToUtm, utmToGame } from '../../src/world/coords'
import sources from '../../data/sources.json'

export type OsmBuilding = {
  id: number
  footprint: number[][]
  tags: Record<string, string>
  entrances: { nodeId: number, x: number, z: number, type: string }[]
}

export function readOsmBuildings(extendedXml?: string): OsmBuilding[] {
  const pin = sources.datasets.find(d => d.id === 'osm-greussenheim')!
  const xml = extendedXml ?? readFileSync('.cache/data/' + pin.file, 'utf8')
  if (!extendedXml && canonicalOsmHash(xml) !== pin.canonicalSha256) throw Error('Survey OSM snapshot differs from data/sources.json')
  const { nodes, ways } = parseOsm(xml)
  const buildings: OsmBuilding[] = []
  for (const way of ways) {
    if (!way.tags.building || way.tags.building === 'no' || way.nodes.length < 4 || way.nodes[0] !== way.nodes.at(-1)) continue
    const entrances: OsmBuilding['entrances'] = []
    const footprint = way.nodes.slice(0, -1).map(nodeId => {
      const node = nodes.get(nodeId)!
      const [x, , z] = utmToGame(...lonLatToUtm(node.lon, node.lat))
      if (node.tags.entrance && node.tags.entrance !== 'no') {
        entrances.push({nodeId, x: +x.toFixed(3), z: +z.toFixed(3), type: node.tags.entrance})
      }
      return [x, z]
    })
    // Only structural attributes and their source hints. Omit names and contact details.
    const tags: Record<string, string> = {}
    for (const k of ['building', 'building:levels', 'height', 'roof:shape', 'roof:colour', 'roof:direction',
      'roof:height', 'roof:levels', 'roof:orientation', 'source', 'source:levels', 'source:building:levels']) {
      if (way.tags[k]) tags[k] = way.tags[k]
    }
    buildings.push({ id: way.id, footprint, tags, entrances })
  }
  return buildings.sort((a, b) => a.id - b.id)
}

function bounds(ring: number[][]) {
  let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity
  for (const [x, z] of ring) {
    left = Math.min(left, x)
    right = Math.max(right, x)
    top = Math.min(top, z)
    bottom = Math.max(bottom, z)
  }
  return {left, right, top, bottom}
}

function disjoint(a: ReturnType<typeof bounds>, b: ReturnType<typeof bounds>) {
  return a.left >= b.right || b.left >= a.right || a.top >= b.bottom || b.top >= a.bottom
}

// Even/odd crossing pairs delimit filled intervals for a simple concave ring, either winding.
function crossings(ring: number[][], z: number) {
  const xs: number[] = []
  let [x0, z0] = ring[ring.length - 1]
  for (const [x1, z1] of ring) {
    if ((z0 > z) !== (z1 > z)) xs.push(x0 + (x1 - x0) * (z - z0) / (z1 - z0))
    x0 = x1
    z0 = z1
  }
  return xs.sort((a, b) => a - b)
}

// Approximate projected intersection over union using scan lines no more than 10 cm apart.
export function overlap(a: number[][], b: number[][]) {
  const A = bounds(a), B = bounds(b)
  if (disjoint(A, B)) return 0
  const top = Math.min(A.top, B.top), height = Math.max(A.bottom, B.bottom) - top
  const rows = Math.ceil(10 * height)
  let intersection = 0, sum = 0
  for (let r = 0; r < rows; r++) {
    const z = top + (r + 0.5) * height / rows
    const l = crossings(a, z), m = crossings(b, z)
    for (const spans of [l, m]) {
      for (let i = 0; i < spans.length; i += 2) sum += spans[i + 1] - spans[i]
    }
    for (let i = 0, j = 0; i < l.length && j < m.length;) {
      intersection += Math.max(0, Math.min(l[i + 1], m[j + 1]) - Math.max(l[i], m[j]))
      if (l[i + 1] < m[j + 1]) i += 2
      else j += 2
    }
  }
  return sum ? intersection / (sum - intersection) : 0
}

export function matchOsm(buildings: {id: string, footprint: number[][]}[], ways: OsmBuilding[]) {
  const candidates = ways.map(way => ({way, box: bounds(way.footprint)}))
  const matched = new Map<string, {wayId: number, iou: number, tags: OsmBuilding['tags'], entrances: OsmBuilding['entrances']}>()
  const claimed = new Map<number, string>()
  for (const b of buildings) {
    const box = bounds(b.footprint)
    const matches = candidates.filter(c => !disjoint(box, c.box))
      .map(({way}) => ({way, iou: overlap(b.footprint, way.footprint)}))
      .sort((a, b) => b.iou - a.iou)
    if (!matches.length || matches[0].iou < 0.65 || (matches[1]?.iou ?? 0) > 0.35) continue
    const {way, iou} = matches[0]
    const existing = claimed.get(way.id)
    if (existing) {
      matched.delete(existing)
      continue
    }
    claimed.set(way.id, b.id)
    matched.set(b.id, {wayId: way.id, iou: +iou.toFixed(3), tags: way.tags, entrances: way.entrances})
  }
  return matched
}
