// Renders every viewpoint in evals/viewpoints.json to PNG and runs the frame benchmark, in headless
// Chrome with SwiftShader (software WebGL). Output: <out>/images/<id>.png and <out>/capture.json.
// Usage: bun tools/capture.ts --out evals/runs/<name> [--world world] [--time 17:00] [--frames 90]
import { existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright-core'
import { createServer } from 'vite'
import { arg, root } from '../evals/lib.ts'

export const viewport = { width: 960, height: 540 }

export function chromePath() {
  if (process.env.GREUSS_CHROME) return process.env.GREUSS_CHROME
  const dir = join(homedir(), '.agent-browser/browsers')
  const found = existsSync(dir) ? readdirSync(dir).filter((d) => d.startsWith('chrome-')).sort().reverse() : []
  for (const d of found) if (existsSync(join(dir, d, 'chrome'))) return join(dir, d, 'chrome')
  throw new Error('No Chrome found. Set GREUSS_CHROME, or run `agent-browser install` (the orb image ships one).')
}

export async function capture(opts: { out: string; world?: string; time?: string; frames?: number }) {
  const server = await createServer({ root, logLevel: 'error', server: { port: 0, host: '127.0.0.1' } })
  await server.listen()
  const url = server.resolvedUrls!.local[0]
  const browser = await chromium.launch({
    executablePath: chromePath(),
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--force-color-profile=srgb', '--font-render-hinting=none']
  })
  try {
    const page = await browser.newPage({ viewport, deviceScaleFactor: 1 })
    const errors: string[] = []
    page.on('pageerror', (e) => errors.push(String(e)))
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
    const q = new URLSearchParams({ world: opts.world ?? 'world', ...(opts.time ? { time: opts.time } : {}) })
    const t0 = performance.now()
    await page.goto(`${url}?${q}`)
    await page.waitForSelector('body[data-ready="1"]', { timeout: 120_000 }).catch(() => {
      throw new Error(`game did not load: ${errors.join(' | ') || 'timeout'}`)
    })
    const loadMs = performance.now() - t0
    mkdirSync(join(opts.out, 'images'), { recursive: true })
    const ids: string[] = await page.evaluate(() => (window as any).greuss.viewpoints.map((v: { id: string }) => v.id))
    for (const id of ids) {
      const data: string = await page.evaluate((id) => {
        const g = (window as any).greuss
        g.setView(id)
        return g.capture()
      }, id)
      writeFileSync(join(opts.out, 'images', `${id}.png`), Buffer.from(data.split(',')[1], 'base64'))
    }
    const bench = await page.evaluate((n) => (window as any).greuss.benchmark(n), opts.frames ?? 90)
    if (errors.length) throw new Error(`page errors: ${errors.join(' | ')}`)
    const result = { url, chrome: browser.version(), viewport, loadMs, views: ids, ...bench }
    writeFileSync(join(opts.out, 'capture.json'), JSON.stringify(result, null, 2))
    return result as typeof result & { times: number[]; renderer: string; calls: number; triangles: number; worldBytes: number; worldHash: string }
  } finally {
    await browser.close()
    await server.close()
  }
}

if (import.meta.main) {
  const out = arg('--out', join(root, 'evals/runs/capture'))!
  const r = await capture({ out, world: arg('--world'), time: arg('--time'), frames: Number(arg('--frames', '90')) })
  console.log(`captured ${r.views.length} views to ${out}/images with ${r.renderer} (${r.calls} draw calls, ${r.triangles} triangles)`)
}
