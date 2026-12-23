// Compares a run directory against a baseline directory: metrics (direction-aware, per-metric tolerance)
// and images (pixelmatch). Writes <run>/compare.md, <run>/compare.html and <run>/diff/<view>.png.
// Usage: bun tools/compare.ts <runDir> [baselineDir=evals/baseline]   exit 1 on regression or failed target
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import pixelmatch from 'pixelmatch'
import { PNG } from 'pngjs'
import { failsTarget, type Metric, type Metrics, root } from '../evals/lib.ts'

// A view whose changed pixels exceed this share counts as a visual change that needs review.
export const imageTolerancePct = 0.1

export type Row = { name: string; base?: number; value: number; unit: string; status: 'same' | 'improved' | 'regressed' | 'changed' | 'new' | 'fails-target'; informational?: boolean }

export function compareMetrics(run: Metrics, base: Metrics): Row[] {
  return Object.entries(run).map(([name, m]: [string, Metric]) => {
    const b = base[name]
    const row: Row = { name, base: b?.value, value: m.value, unit: m.unit, status: 'same', informational: m.informational }
    if (failsTarget(m)) row.status = 'fails-target'
    else if (!b) row.status = 'new'
    else {
      const d = m.value - b.value
      if (Math.abs(d) > m.tolerance) {
        const worse = m.better === 'lower' ? d > 0 : m.better === 'higher' ? d < 0 : false
        row.status = m.better === 'none' ? 'changed' : worse ? 'regressed' : 'improved'
      }
    }
    return row
  })
}

export function compareImages(runDir: string, baseDir: string) {
  const views: { id: string; changedPct: number; status: Row['status'] }[] = []
  const dir = join(baseDir, 'images')
  if (!existsSync(dir)) return views
  mkdirSync(join(runDir, 'diff'), { recursive: true })
  for (const f of readdirSync(dir).filter((f) => f.endsWith('.png')).sort()) {
    const id = f.replace(/\.png$/, '')
    const path = join(runDir, 'images', f)
    if (!existsSync(path)) {
      views.push({ id, changedPct: 100, status: 'regressed' })
      continue
    }
    const a = PNG.sync.read(readFileSync(join(dir, f))), b = PNG.sync.read(readFileSync(path))
    if (a.width !== b.width || a.height !== b.height) {
      views.push({ id, changedPct: 100, status: 'changed' })
      continue
    }
    const diff = new PNG({ width: a.width, height: a.height })
    const n = pixelmatch(a.data, b.data, diff.data, a.width, a.height, { threshold: 0.1 })
    writeFileSync(join(runDir, 'diff', f), PNG.sync.write(diff))
    const changedPct = Math.round((n / (a.width * a.height)) * 1e5) / 1e3
    views.push({ id, changedPct, status: changedPct > imageTolerancePct ? 'changed' : 'same' })
  }
  return views
}

const icon: Record<Row['status'], string> = { same: '·', improved: '✅ improved', regressed: '❌ regressed', changed: '⚠️ changed', new: 'new', 'fails-target': '❌ fails target' }

export function compare(runDir: string, baseDir = join(root, 'evals/baseline')) {
  const run = JSON.parse(readFileSync(join(runDir, 'metrics.json'), 'utf8')) as { metrics: Metrics; env: Record<string, unknown> }
  const hasBase = existsSync(join(baseDir, 'metrics.json'))
  const base = hasBase ? (JSON.parse(readFileSync(join(baseDir, 'metrics.json'), 'utf8')) as typeof run) : { metrics: {}, env: {} }
  const rows = compareMetrics(run.metrics, base.metrics)
  const views = hasBase ? compareImages(runDir, baseDir) : []
  // Rendering environment only: commit and world hash are expected to change between runs.
  const envDiff = ['renderer', 'chrome', 'viewport'].filter((k) => k in base.env && JSON.stringify(base.env[k]) !== JSON.stringify(run.env[k]))
  const failures = rows.filter((r) => !r.informational && (r.status === 'regressed' || r.status === 'fails-target'))
  const changes = [...rows.filter((r) => r.status === 'changed' && !r.informational), ...views.filter((v) => v.status !== 'same')]

  const lines = [
    `# ${relative(root, runDir)} vs ${relative(root, baseDir)}`,
    '',
    hasBase ? '' : '**No baseline found: showing targets only.**',
    envDiff.length ? `**Environment differs (${envDiff.join(', ')}): pixel diffs may come from the renderer, not the change.**` : '',
    `**${failures.length} failing, ${changes.length} changed needing review.** Software-rendered frame times are informational, not hardware results.`,
    '',
    '| metric | baseline | run | unit | status |',
    '|---|---:|---:|---|---|',
    ...rows.map((r) => `| ${r.name}${r.informational ? ' (info)' : ''} | ${r.base ?? ''} | ${r.value} | ${r.unit} | ${icon[r.status]} |`),
    '',
    views.length ? '| view | changed pixels % | status |' : '',
    views.length ? '|---|---:|---|' : '',
    ...views.map((v) => `| ${v.id} | ${v.changedPct} | ${icon[v.status]} |`)
  ]
  writeFileSync(join(runDir, 'compare.md'), lines.filter((l, i, a) => l || a[i - 1]).join('\n') + '\n')
  const rel = (p: string) => relative(runDir, p)
  const html = `<!doctype html><meta charset="utf-8"><title>compare</title><style>body{font:14px system-ui;margin:16px}img{width:32%;margin:.3%}h3{margin:18px 0 4px}</style>
<h2>${relative(root, runDir)} vs ${relative(root, baseDir)}: ${failures.length} failing, ${changes.length} changed</h2>
${views.map((v) => `<h3>${v.id}: ${v.changedPct}% changed (${v.status})</h3><img src="${rel(join(baseDir, 'images', v.id + '.png'))}" title="baseline"><img src="images/${v.id}.png" title="run"><img src="diff/${v.id}.png" title="diff">`).join('\n')}`
  writeFileSync(join(runDir, 'compare.html'), html)
  return { rows, views, failures, changes, envDiff, hasBase }
}

if (import.meta.main) {
  const runDir = process.argv[2]
  if (!runDir) throw new Error('usage: bun tools/compare.ts <runDir> [baselineDir]')
  const r = compare(runDir, process.argv[3])
  console.log(readFileSync(join(runDir, 'compare.md'), 'utf8'))
  process.exit(r.failures.length ? 1 : 0)
}
