// One command for the improvement loop: geography + driving + capture/perf, then compare with the baseline.
// Usage: bun tools/evaluate.ts [--name run-name] [--world world] [--baseline evals/baseline] [--skip-visual]
// Exit code 1 when a non-informational metric regresses or fails its target.
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { $ } from 'bun'
import { runDriving } from '../evals/driving.ts'
import { runGeography } from '../evals/geography.ts'
import { arg, type Metrics, r3, root } from '../evals/lib.ts'
import { capture } from './capture.ts'
import { compare } from './compare.ts'

export async function evaluate(opts: { name: string; world?: string; skipVisual?: boolean; baseline?: string; quiet?: boolean }) {
  const out = join(root, 'evals/runs', opts.name)
  mkdirSync(out, { recursive: true })
  const worldDir = join(root, 'public', opts.world ?? 'world')
  const metrics: Metrics = { ...await runGeography(worldDir), ...runDriving(undefined, worldDir) }
  const env: Record<string, unknown> = { worldHash: JSON.parse(readFileSync(join(worldDir, 'manifest.json'), 'utf8')).worldHash }
  if (!opts.skipVisual) {
    const c = await capture({ out, world: opts.world })
    const sorted = [...c.times].sort((a, b) => a - b)
    const pct = (p: number) => r3(sorted[Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))])
    const sw = /swiftshader/i.test(c.renderer)
    const info = sw ? { informational: true, note: 'SwiftShader software rendering on the orb CPU; not a hardware result' } : {}
    Object.assign(metrics, {
      'perf.draw_calls': { value: c.calls, unit: 'calls', better: 'lower', tolerance: 5, target: { max: 500 } },
      'perf.triangles': { value: c.triangles, unit: 'tris', better: 'lower', tolerance: 20000, note: 'chase view, includes shadow pass' },
      'perf.world_bytes': { value: c.worldBytes, unit: 'bytes', better: 'lower', tolerance: 500_000, target: { max: 50_000_000 } },
      'perf.frame_ms_p50': { value: pct(50), unit: 'ms', better: 'lower', tolerance: 10, ...info },
      'perf.frame_ms_p95': { value: pct(95), unit: 'ms', better: 'lower', tolerance: 15, ...info },
      'perf.frame_ms_p99': { value: pct(99), unit: 'ms', better: 'lower', tolerance: 20, ...info },
      'perf.load_ms': { value: r3(c.loadMs), unit: 'ms', better: 'lower', tolerance: 2000, ...info }
    } satisfies Metrics)
    Object.assign(env, { renderer: c.renderer, chrome: c.chrome, viewport: c.viewport })
  }
  env.commit = (await $`git -C ${root} rev-parse --short HEAD`.nothrow().text()).trim() || 'none'
  env.dirty = (await $`git -C ${root} status --porcelain`.nothrow().text()).trim().length > 0
  writeFileSync(join(out, 'metrics.json'), JSON.stringify({ env, metrics }, null, 2) + '\n')
  const result = compare(out, opts.baseline ? join(root, opts.baseline) : undefined)
  // Index of all runs, newest first, for the "Eval reports" portal.
  const runs = readdirSync(join(root, 'evals/runs'), { withFileTypes: true })
    .filter((d) => d.isDirectory() && existsSync(join(root, 'evals/runs', d.name, 'compare.md')))
    .map((d) => ({ name: d.name, at: statSync(join(root, 'evals/runs', d.name, 'compare.md')).mtimeMs, head: readFileSync(join(root, 'evals/runs', d.name, 'compare.md'), 'utf8').match(/\*\*(\d+ failing[^*]*)\*\*/)?.[1] ?? '' }))
    .sort((a, b) => b.at - a.at)
  writeFileSync(join(root, 'evals/runs/index.html'), `<!doctype html><meta charset="utf-8"><title>Eval runs</title><style>body{font:14px system-ui;margin:16px}</style><h2>Eval runs</h2><ul>${runs.map((r) => `<li><a href="${r.name}/compare.html">${r.name}</a> ${new Date(r.at).toISOString().slice(0, 16)}: ${r.head}</li>`).join('')}</ul>`)
  if (!opts.quiet) console.log(readFileSync(join(out, 'compare.md'), 'utf8') + `\nReport: ${join(out, 'compare.html')}`)
  return { out, ...result }
}

if (import.meta.main) {
  const name = arg('--name', `run-${new Date().toISOString().replace(/[:.]/g, '-')}`)!
  const r = await evaluate({ name, world: arg('--world'), baseline: arg('--baseline'), skipVisual: process.argv.includes('--skip-visual') })
  process.exit(r.failures.length ? 1 : 0)
}
