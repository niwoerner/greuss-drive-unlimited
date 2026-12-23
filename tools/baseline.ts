// Promotes a run to the committed baseline (metrics, env and images). Do this only for a change you keep.
// Usage: bun tools/baseline.ts <runDir>
import { cpSync, existsSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { root } from '../evals/lib.ts'

const runDir = process.argv[2]
if (!runDir || !existsSync(join(runDir, 'metrics.json')) || !existsSync(join(runDir, 'images'))) throw new Error('usage: bun tools/baseline.ts <runDir with metrics.json and images/>')
const dest = join(root, 'evals/baseline')
rmSync(dest, { recursive: true, force: true })
cpSync(join(runDir, 'metrics.json'), join(dest, 'metrics.json'))
cpSync(join(runDir, 'images'), join(dest, 'images'), { recursive: true })
console.log(`baseline updated from ${runDir}; commit evals/baseline with the change it measures`)
