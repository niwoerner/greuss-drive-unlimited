// Downloads every pinned dataset into .cache/data and every pinned reference repo into
// .cache/refs, verifying checksums. Cached files that still match are not downloaded again.
// Usage: bun tools/fetch.ts [--data] [--refs]   (both by default)
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { $ } from 'bun'
import { canonicalOsmHash } from '../compiler/osm.ts'

const root = join(import.meta.dir, '..')
const dataDir = join(root, '.cache/data')
const refsDir = join(root, '.cache/refs')
const userAgent = 'greuss-drive-unlimited/0.1 (+https://github.com/niwoerner/greuss-drive-unlimited)'
const overpassMirrors = ['https://overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter']

type Dataset = { id: string; url: string; file: string; sha256?: string; canonicalSha256?: string; overpassQuery?: string }

const sha256 = (bytes: Uint8Array | string) => createHash('sha256').update(bytes).digest('hex')

function matches(d: Dataset, bytes: Buffer) {
  if (d.sha256) return sha256(bytes) === d.sha256
  return canonicalOsmHash(bytes.toString('utf8')) === d.canonicalSha256
}

async function download(d: Dataset): Promise<Buffer> {
  if (!d.overpassQuery) {
    const res = await fetch(d.url, { headers: { 'user-agent': userAgent } })
    if (!res.ok) throw new Error(`${d.id}: HTTP ${res.status} from ${d.url}`)
    return Buffer.from(await res.arrayBuffer())
  }
  // Overpass is often at capacity: back off and alternate mirrors.
  for (let attempt = 0; attempt < 8; attempt++) {
    const url = overpassMirrors[attempt % overpassMirrors.length]
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'user-agent': userAgent, 'content-type': 'application/x-www-form-urlencoded' },
        body: 'data=' + encodeURIComponent(d.overpassQuery)
      })
      const body = Buffer.from(await res.arrayBuffer())
      if (res.ok && body.subarray(0, 200).toString().includes('<osm')) return body
      console.log(`  ${d.id}: ${url} answered HTTP ${res.status}, retrying`)
    } catch (e) {
      console.log(`  ${d.id}: ${url} failed (${(e as Error).message}), retrying`)
    }
    await Bun.sleep(2000 * 2 ** Math.min(attempt, 4))
  }
  throw new Error(`${d.id}: Overpass did not answer after 8 attempts`)
}

async function fetchData() {
  mkdirSync(dataDir, { recursive: true })
  const { datasets } = JSON.parse(readFileSync(join(root, 'data/sources.json'), 'utf8')) as { datasets: Dataset[] }
  await Promise.all(
    datasets.map(async (d) => {
      const path = join(dataDir, d.file)
      if (existsSync(path) && matches(d, readFileSync(path))) return console.log(`  ${d.id}: cached, checksum ok`)
      const bytes = await download(d)
      if (!matches(d, bytes)) {
        writeFileSync(path + '.mismatch', bytes)
        throw new Error(`${d.id}: checksum mismatch; upstream changed. Saved ${path}.mismatch. Inspect it, then update data/sources.json deliberately.`)
      }
      writeFileSync(path + '.part', bytes)
      renameSync(path + '.part', path)
      console.log(`  ${d.id}: downloaded ${bytes.length} bytes, checksum ok`)
    })
  )
}

// Blobless, sparse checkouts of only the listed paths keep this small (Fuji Drift is 720 MB with assets).
async function fetchRefs(includeOnDemand: boolean) {
  const { repos } = JSON.parse(readFileSync(join(root, 'references/refs.json'), 'utf8')) as {
    repos: { id: string; url: string; commit: string; paths: string[]; onDemand?: boolean }[]
  }
  mkdirSync(refsDir, { recursive: true })
  await Promise.all(
    repos
      .filter((r) => includeOnDemand || !r.onDemand)
      .map(async (r) => {
        const dir = join(refsDir, r.id)
        const paths = r.paths.map((p) => '/' + p)
        if (existsSync(join(dir, '.git'))) {
          const head = (await $`git -C ${dir} rev-parse HEAD`.nothrow().text()).trim()
          if (head === r.commit) {
            await $`git -C ${dir} sparse-checkout set --no-cone ${paths}` // picks up edited paths
            return console.log(`  ref ${r.id}: cached at ${r.commit.slice(0, 10)}`)
          }
        }
        await $`rm -rf ${dir} && git init -q ${dir} && git -C ${dir} remote add origin ${r.url}`
        await $`git -C ${dir} sparse-checkout set --no-cone ${paths}`
        await $`git -C ${dir} fetch -q --depth 1 --filter=blob:none origin ${r.commit}`
        await $`git -C ${dir} -c advice.detachedHead=false checkout -q FETCH_HEAD`
        console.log(`  ref ${r.id}: fetched ${r.commit.slice(0, 10)}`)
      })
  )
}

const args = process.argv.slice(2)
const all = !args.includes('--data') && !args.includes('--refs')
if (all || args.includes('--data')) await fetchData()
if (all || args.includes('--refs')) await fetchRefs(args.includes('--all-refs'))
