// Controls that prove the evaluation loop can be trusted.
//   repeat:   compile twice and evaluate twice; everything must be identical (0 changed pixels, same metrics).
//   negative: inject known faults and require the loop to catch each one:
//             (1) buildings shifted 2 m east (a coordinate bug) -> geography regression + visual changes
//             (2) tyre friction 1.0 -> 0.8 (a physics bug)       -> braking regression
// Usage: bun tools/controls.ts repeat|negative     exit 1 if a control does not behave as expected
import { cpSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { $ } from 'bun'
import { runDriving } from '../evals/driving.ts'
import { root } from '../evals/lib.ts'
import { defaultParams } from '../src/sim/car.ts'
import { compareMetrics } from './compare.ts'
import { evaluate } from './evaluate.ts'

const mode = process.argv[2]
const checks: [string, boolean][] = []
const expect = (what: string, ok: boolean) => {
  checks.push([what, ok])
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${what}`)
}

if (mode === 'repeat') {
  const a = join(root, 'public/world-repeat-a'), b = join(root, 'public/world-repeat-b')
  await $`bun ${join(root, 'compiler/compile.ts')} --out ${a}`.quiet()
  await $`bun ${join(root, 'compiler/compile.ts')} --out ${b}`.quiet()
  const hash = (d: string) => JSON.parse(readFileSync(join(d, 'manifest.json'), 'utf8')).worldHash
  expect(`two compiles give the same world hash (${hash(a).slice(0, 12)})`, hash(a) === hash(b))
  expect('compile matches public/world', hash(a) === hash(join(root, 'public/world')))
  const first = await evaluate({ name: 'control-repeat-1', quiet: true })
  const second = await evaluate({ name: 'control-repeat-2', baseline: 'evals/runs/control-repeat-1', quiet: true })
  const changedPixels = second.views.reduce((s, v) => s + v.changedPct, 0)
  expect(`repeat capture: ${second.views.length} views, ${changedPixels}% changed pixels in total`, second.views.length > 0 && changedPixels === 0)
  const deterministic = second.rows.filter((r) => !r.informational)
  expect(`repeat metrics: ${deterministic.filter((r) => r.value === r.base).length}/${deterministic.length} non-informational metrics identical`, deterministic.every((r) => r.value === r.base))
  expect('first run passes the committed baseline', first.failures.length === 0)
  rmSync(a, { recursive: true }), rmSync(b, { recursive: true })
} else if (mode === 'negative') {
  // (1) Coordinate fault: shift every building vertex and footprint 2 m east.
  const src = join(root, 'public/world'), bad = join(root, 'public/world-negative')
  rmSync(bad, { recursive: true, force: true })
  cpSync(src, bad, { recursive: true })
  const bin = readFileSync(join(bad, 'buildings.bin'))
  const tris = new Float32Array(bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength))
  for (let i = 0; i < tris.length; i += 3) tris[i] += 2
  writeFileSync(join(bad, 'buildings.bin'), new Uint8Array(tris.buffer))
  const list = JSON.parse(readFileSync(join(bad, 'buildings.json'), 'utf8')) as { footprint: number[][] }[]
  for (const b of list) for (const p of b.footprint) p[0] += 2
  writeFileSync(join(bad, 'buildings.json'), JSON.stringify(list))
  const r = await evaluate({ name: 'control-negative-shift', world: 'world-negative', quiet: true })
  const caught = r.failures.map((f) => f.name)
  expect(`2 m building shift fails geography (${caught.join(', ') || 'nothing caught'})`, caught.includes('geo.building_vertex_error_max_m') && caught.includes('geo.building_alignment_max_m'))
  const street = r.views.filter((v) => v.status !== 'same')
  expect(`2 m building shift changes ${street.length}/${r.views.length} views (${street.map((v) => `${v.id} ${v.changedPct}%`).join(', ')})`, street.length >= r.views.length - 1)
  rmSync(bad, { recursive: true })

  // (2) Physics fault: lower tyre friction; compare driving metrics against the committed baseline.
  const base = JSON.parse(readFileSync(join(root, 'evals/baseline/metrics.json'), 'utf8')).metrics
  const rows = compareMetrics(runDriving({ ...defaultParams, mu: 0.8 }), base)
  const regressed = rows.filter((x) => x.status === 'regressed' || x.status === 'fails-target' || x.status === 'changed')
  expect(`mu 1.0 -> 0.8 is caught (${regressed.map((x) => `${x.name} ${x.base} -> ${x.value}`).join(', ')})`, regressed.some((x) => x.name === 'drive.brake_100_0_m'))
} else {
  throw new Error('usage: bun tools/controls.ts repeat|negative')
}

const failed = checks.filter(([, ok]) => !ok).length
console.log(failed ? `\n${failed} control(s) did not behave as expected` : `\nall ${checks.length} control checks behaved as expected`)
process.exit(failed ? 1 : 0)
