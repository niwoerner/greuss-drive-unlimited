// Minimal parser for Overpass XML output (nodes, ways and their tags).
import { createHash } from 'node:crypto'

export type OsmNode = { id: number; lat: number; lon: number; tags: Record<string, string> }
export type OsmWay = { id: number; nodes: number[]; tags: Record<string, string> }

const unescape = (s: string) =>
  s.replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')

function tagsOf(body: string) {
  const tags: Record<string, string> = {}
  for (const m of body.matchAll(/<tag k="([^"]*)" v="([^"]*)"\/>/g)) tags[unescape(m[1])] = unescape(m[2])
  return tags
}

export function parseOsm(xml: string) {
  const nodes = new Map<number, OsmNode>()
  for (const m of xml.matchAll(/<node id="(\d+)" lat="([-\d.]+)" lon="([-\d.]+)"[^>]*?(\/>|>([\s\S]*?)<\/node>)/g))
    nodes.set(+m[1], { id: +m[1], lat: +m[2], lon: +m[3], tags: tagsOf(m[5] ?? '') })
  const ways: OsmWay[] = []
  for (const m of xml.matchAll(/<way id="(\d+)"[^>]*>([\s\S]*?)<\/way>/g))
    ways.push({ id: +m[1], nodes: [...m[2].matchAll(/<nd ref="(\d+)"\/>/g)].map((n) => +n[1]), tags: tagsOf(m[2]) })
  return { nodes, ways }
}

// Overpass mirrors format one snapshot differently, so pin the set of element versions instead of bytes.
export function canonicalOsmHash(xml: string) {
  const lines = [...xml.matchAll(/<(node|way|relation) id="(\d+)"[^>]*?version="(\d+)"/g)].map((m) => `${m[1]} ${m[2]} ${m[3]}`)
  return createHash('sha256').update(lines.sort().join('\n') + '\n').digest('hex')
}
