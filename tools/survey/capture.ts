import { surveyServer } from './server.ts'
// Only the local game is loaded.
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { chromium } from 'playwright-core'
import { parseArgs } from 'node:util'
import { chromePath } from '../capture.ts'
import { loadWorld } from '../../evals/lib.ts'
import type { SurveyBuilding, Facade } from './geo.ts'
import {
  cachePath, captureTime, captureViewport, frameFile, frameKey, gameView, matches, priority, inSlice,
  type CaptureIndex, type GameApi
} from './capture-view.ts'

const { values } = parseArgs({
  args: Bun.argv.slice(2), options: {
    limit: { type: 'string' }, all: { type: 'boolean' }, force: { type: 'boolean' },
    street: { type: 'string' }, id: { type: 'string' }, primary: { type: 'boolean' },
    software: { type: 'boolean' }
  }
})
if (values.all && values.limit !== undefined) throw Error('Choose --all or --limit N')
const limit = values.all ? Infinity : Number(values.limit ?? 20)
if (!values.all && (!Number.isSafeInteger(limit) || limit < 1)) throw Error('Expected a positive --limit')
const world = loadWorld()
type Row = SurveyBuilding & { inWorld?: boolean, qa?: { importance: number } }
const buildings: Row[] = await Bun.file('data/survey/buildings.json').json()
const facades: Facade[] = await Bun.file('data/survey/facades.json').json()
const ids = new Set(world.buildings.map(b => b.id))
const byId = new Map(buildings.filter(b => b.inWorld !== false && ids.has(b.id)).map(b => [b.id, b]))
const candidates = facades.filter(f => {
  const b = byId.get(f.buildingId)
  return b && inSlice(f.camera.x, f.camera.z) && (!values.primary || b.primaryFacadeId === f.id)
    && (!values.street || values.street === f.street) && (!values.id || values.id === b.id || values.id === f.id)
})
if (!candidates.length) throw Error('No matching in-world façades and cameras')
candidates.sort((a, b) => {
  const left = byId.get(a.buildingId)!, right = byId.get(b.buildingId)!
  return priority(a.street) - priority(b.street)
    || Number(right.primaryFacadeId === b.id) - Number(left.primaryFacadeId === a.id)
    || (right.qa?.importance ?? 0) - (left.qa?.importance ?? 0)
    || b.visibleFraction - a.visibleFraction
    || b.widthM / b.distanceM - a.widthM / a.distanceM
})
const indexFile = cachePath + '/index.json'
const old: CaptureIndex | undefined = existsSync(indexFile) ? JSON.parse(readFileSync(indexFile, 'utf8')) : undefined
const known = old && matches(old, world.manifest.worldHash) ? old.frames : {}
const available = Object.fromEntries(facades.filter(f => known[f.id] === frameKey(f) && existsSync(frameFile(f)))
  .map(f => [f.id, known[f.id]]))
const queue = candidates.filter(f => values.force || !available[f.id]).slice(0, limit)
console.log(queue.length, 'new views requested from', candidates.length, 'eligible façades')
if (!queue.length) process.exit(0)

const mac = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const browser = await chromium.launch({
  executablePath: process.env.GREUSS_CHROME ?? (existsSync(mac) ? mac : chromePath()),
  args: values.software ? ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : ['--enable-gpu']
})
const server = await surveyServer().catch(async error => { await browser.close(); throw error })
try {
  const base = server.origin
  const page = await browser.newPage({ viewport: captureViewport, deviceScaleFactor: 1 })
  const errors: string[] = []
  page.on('pageerror', e => errors.push(e.message))
  await page.goto(base + '/?time=' + captureTime)
  await page.waitForSelector('body[data-ready="1"]', { timeout: 120_000 }).catch(() => {
    throw Error(errors.join('\n') || 'No renderer. Try --software.')
  })
  const info = await page.evaluate(() => (window as unknown as {greuss: GameApi}).greuss.info())
  if (info.worldHash !== world.manifest.worldHash) throw Error('Wrong compiled world')
  const index: CaptureIndex = { ...info, chrome: browser.version(), time: captureTime, viewport: captureViewport, frames: available }
  console.log(info.renderer)
  mkdirSync(cachePath, {recursive: true})
  Bun.Image.backend = 'bun'
  let completed = 0
  function save() {
    writeFileSync(indexFile + '.tmp', JSON.stringify(index))
    renameSync(indexFile + '.tmp', indexFile)
  }
  try {
    for (const f of queue) {
      const png = await page.evaluate(view => {
        const game = (window as unknown as {greuss: GameApi}).greuss
        game.setView(view)
        return game.capture()
      }, gameView(f.camera))
      if (errors.length) throw Error(errors.join('\n'))
      if (!png.startsWith('data:image/png;base64,') || png.length < 5000) throw Error('Invalid capture ' + f.id)
      const bytes = await new Bun.Image(Buffer.from(png.split(',')[1], 'base64')).webp({quality: 90}).bytes()
      const path = frameFile(f)
      writeFileSync(path + '.tmp', bytes)
      renameSync(path + '.tmp', path)
      index.frames[f.id] = frameKey(f)
      if (++completed % 25 === 0) {
        save()
        console.log(completed + '/' + queue.length, f.street, f.id)
      }
    }
  } finally { save() }
  console.log(completed + ' captures saved in ' + cachePath)
} finally { await Promise.all([browser.close(), server.close()]) }
