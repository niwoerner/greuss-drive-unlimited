// Shared helpers for evals: metric records and loading the compiled world from disk.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { Heightfield, type HeightfieldInfo } from '../src/world/heightfield.ts'

export const root = join(import.meta.dir, '..')

// One measured number. `target` is the absolute pass/fail bound. `tolerance` is how much worse than the
// baseline a value may get (in `unit`) before compare reports a regression. `better` gives the direction.
// `informational` metrics are reported but never fail (e.g. software-rendered frame times).
export type Metric = {
  value: number
  unit: string
  better: 'lower' | 'higher' | 'none'
  tolerance: number
  target?: { min?: number; max?: number }
  informational?: boolean
  note?: string
}
export type Metrics = Record<string, Metric>

export function failsTarget(m: Metric) {
  return !m.informational && !!m.target && ((m.target.min !== undefined && m.value < m.target.min) || (m.target.max !== undefined && m.value > m.target.max))
}

export type Road = { id: number; highway: string; name?: string; width: number; points: number[][] }
export type Building = { id: string; ground: number; roof: number; footprint: number[][] }

export function loadWorld(dir = join(root, 'public/world')) {
  const manifest = JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8'))
  const buf = readFileSync(join(dir, 'terrain.bin'))
  const heights = new Float32Array(buf.buffer, buf.byteOffset, buf.byteLength / 4)
  const field = new Heightfield(manifest.terrain as HeightfieldInfo, heights)
  const roads: Road[] = JSON.parse(readFileSync(join(dir, 'roads.json'), 'utf8'))
  const buildings: Building[] = JSON.parse(readFileSync(join(dir, 'buildings.json'), 'utf8'))
  const bin = readFileSync(join(dir, 'buildings.bin'))
  const triangles = new Float32Array(bin.buffer, bin.byteOffset, bin.byteLength / 4)
  return { dir, manifest, field, roads, buildings, triangles }
}

export const r3 = (v: number) => Math.round(v * 1000) / 1000

export function pointInPolygon(x: number, z: number, poly: number[][]) {
  let inside = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i], [xj, zj] = poly[j]
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside
  }
  return inside
}

export function arg(name: string, fallback?: string) {
  const i = process.argv.indexOf(name)
  return i > 0 ? process.argv[i + 1] : fallback
}
