// Regenerate a synthetic reference for diagnosing differences in the current
// renderer. A temporary server serves the current worktree.
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { surveyServer } from './server.ts'
import { chromium } from 'playwright-core'
import { chromePath } from '../capture'
import type { Architecture } from './architecture'
import { openingAttributes } from './architecture-photo'
import type { SurveyBuilding, Facade } from './geo'
import { matchLayout, nearestMask, type GameLayout, type MaterialWall, type Mask } from './qa-layout'

const hash = createHash('sha256')
for (const name of ['buildingMaterial', 'kirchplatzTrim', 'facadeDetails', 'villageTrim']) {
  hash.update(readFileSync('src/' + name + '.ts'))
}
if (hash.digest('hex') !== 'a2b97df2a68d56074f8346431824bcfd713494fd3bd40657e5b515324b89e3f5')
  throw Error('Review shader layout assumptions in qa-layout.ts before regenerating game masks.')

const read = (file: string) => Bun.file('data/survey/' + file + '.json').json()
const buildings: (SurveyBuilding & {architecture: Architecture})[] = await read('buildings')
const facades: Facade[] = await read('facades')
const report = await read('qa')
const mac = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const browser = await chromium.launch({executablePath: process.env.GREUSS_CHROME ?? (existsSync(mac) ? mac : chromePath())})
const server = await surveyServer().catch(async error => { await browser.close(); throw error })
try {
  const page = await browser.newPage()
  const origin = server.origin
  const url = origin + '/tools/survey/inspect-material.html'
  await page.route('**/*', route => {
    const target = new URL(route.request().url())
    if (target.href === url) return route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>Material QA</title>' })
    return target.origin === origin ? route.continue() : route.abort()
  })
  await page.goto(url)
  const { worldHash, walls } = await page.evaluate(async path => {
    const module: typeof import('./game-layout') = await import(path)
    return module.inspectMaterial()
  }, '/tools/survey/game-layout.ts')
  if (worldHash !== report.worldHash) throw Error('Incorrect world served by the survey server')
  const groups = new Map<string, MaterialWall[]>()
  for (const w of walls) {
    if (!groups.has(w.id)) groups.set(w.id, [])
    groups.get(w.id)!.push(w)
  }
  const byId = new Map(buildings.filter(b => b.inWorld).map(b => [b.id, b]))
  const data: GameLayout = {
    rendererRevision: '3fa89e964e69ff120633483c06d40c31e5452ef1', worldHash,
    description: 'Synthetic QA only. Nominal renderer rectangles before clipping, in metres along facade and above LoD2 ground. Missing walls and masks do not establish absence.',
    facades: {}
  }
  let masks = 0, compared = 0, beyond = 0
  for (const f of facades) {
    const b = byId.get(f.buildingId)
    if (!b) continue
    const wall = matchLayout(f, b.ground, groups.get(b.id) ?? [])
    if (!wall) continue
    data.facades[f.id] = wall
    for (const m of wall.openings) {
      if (!(m.widthM > 0 && m.heightM > 0 && m.centerM >= 0 && m.centerM <= f.widthM + 0.08 && Number.isFinite(m.heightAboveGroundM)))
        throw Error('Invalid inferred opening ' + f.id)
      masks++
    }
    for (const o of b.architecture.observations) {
      if (o.facadeId !== f.id || !openingAttributes.includes(o.attribute)) continue
      const box = o.value as Mask & { uncertaintyM: number }
      const d = nearestMask(box, wall)
      if (d === null) continue
      compared++
      if (d > box.uncertaintyM) beyond++
    }
  }
  const { facades: records, ...meta } = data
  if (!masks) throw Error('No matching material geometry')
  const out = JSON.stringify(meta).slice(0, -1) + ',"facades":{\n' +
    Object.entries(records).map(([id, w]) => JSON.stringify(id) + ':' + JSON.stringify(w)).join(',\n') + '\n}}\n'
  const path = 'data/survey/game-openings.json'
  writeFileSync(path + '.partial', out)
  renameSync(path + '.partial', path)
  console.log(Object.keys(records).length, 'matched walls,', masks, 'inferred rectangles,', beyond, '/', compared, 'nearest centres beyond uncertainty')
} finally { await Promise.all([browser.close(), server.close()]) }
