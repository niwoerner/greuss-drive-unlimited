import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { canonicalOsmHash } from '../../compiler/osm'
import pins from '../../data/survey/sources.json'
import core from '../../data/sources.json'

const cache = '.cache/survey/sources/'
const sha = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex')
const paths = (product: string, prefix: string) => [
  ...core.datasets.filter(d => d.id.startsWith(prefix)).map(d => '.cache/data/' + d.file),
  ...pins.datasets.find(d => d.product === product)!.tiles.map(t => cache + t.file)
]
export const gml = paths('lod2/citygml', 'lod2-')
export const dgm = paths('dgm/dgm1', 'dgm1-')
export const dop = paths('dop20', 'dop20-')
export const dom = paths('dom20', 'dom20-')
export const osmPath = cache + pins.osm.file

function verify(file: string, bytes: Buffer, expected: string) {
  const actual = file.endsWith('.osm') ? canonicalOsmHash(bytes.toString()) : sha(bytes)
  if (actual !== expected) throw Error(file + ' checksum changed: ' + actual)
}

export function verifySources() {
  for (const d of core.datasets) {
    if (/^(lod2|dgm1|dop20)-/.test(d.id)) verify(d.file, readFileSync('.cache/data/' + d.file), d.sha256!)
  }
  for (const d of pins.datasets) for (const t of d.tiles) verify(t.file, readFileSync(cache + t.file), t.sha256)
  verify(osmPath, readFileSync(osmPath), pins.osm.canonicalSha256)
}

export async function download(file: string, url: string, expected: string, query?: string) {
  const path = cache + file
  if (existsSync(path)) return verify(file, readFileSync(path), expected)
  for (let attempt = 0; ; attempt++) {
    try {
      const response = await fetch(url, {
        headers: { 'User-Agent': 'greuss-drive-unlimited/0.1 (+https://github.com/niwoerner/greuss-drive-unlimited)' },
        ...(query ? { method: 'POST', body: new URLSearchParams({ data: query }) } : {})
      })
      if (!response.ok) throw Error(file + ': HTTP ' + response.status)
      const bytes = Buffer.from(await response.arrayBuffer())
      verify(file, bytes, expected)
      writeFileSync(path + '.partial', bytes)
      renameSync(path + '.partial', path)
      console.log('verified', file)
      return
    } catch (e) {
      if (attempt === 2 || String(e).includes('checksum changed')) throw e
      await Bun.sleep(2000 * (attempt + 1))
    }
  }
}

if (import.meta.main) {
  mkdirSync(cache, { recursive: true })
  const o = pins.osm
  await download(o.file, o.url, o.canonicalSha256, o.query)
  const queue = pins.datasets.flatMap(d => d.tiles)
  async function worker() {
    for (let t; (t = queue.shift());) await download(t.file, t.url, t.sha256)
  }
  await Promise.all([worker(), worker(), worker()])
  verifySources()
  console.log('Verified', gml.length, 'LoD2,', dgm.length, 'DGM1,', dop.length, 'DOP20,', dom.length, 'DOM20 tiles and village OSM snapshot')
}
