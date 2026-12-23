import { surveyServer } from './server.ts'
// Run after compiling the survey, aerial tiles and captures.
import { strict as assert } from 'node:assert'
import { existsSync } from 'node:fs'
import { chromium } from 'playwright-core'
import { chromePath } from '../capture.ts'
import { cachePath, frameKey, frameFile, matches, captureViewport, streetOrder, type CaptureIndex } from './capture-view.ts'
import type { Facade } from './geo.ts'
import type { qaReport } from './qa.ts'

const report: ReturnType<typeof qaReport> = await Bun.file('data/survey/qa.json').json()
const facades: Facade[] = await Bun.file('data/survey/facades.json').json()
const cache: CaptureIndex = await Bun.file(cachePath + '/index.json').json()
assert(matches(cache, report.worldHash), 'Wrong viewport, lighting or world')
const captured = facades.filter(f => cache.frames[f.id] === frameKey(f))
assert.equal(captured.length, report.counts.eligible, 'Run bun run survey:capture --all')
for (const f of captured) {
  const img = new Bun.Image(frameFile(f))
  const {width, height} = await img.metadata()
  assert.equal(width, captureViewport.width, f.id)
  assert.equal(height, captureViewport.height, f.id)
}
console.log('Verified', captured.length, 'capture keys and dimensions')
const mac = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const browser = await chromium.launch({executablePath: process.env.GREUSS_CHROME ?? (existsSync(mac) ? mac : chromePath())})
const server = await surveyServer().catch(async error => { await browser.close(); throw error })
try {
  const base = server.origin
  const page = await browser.newPage({viewport: {width: 1440, height: 1000}})
  const issues: string[] = []
  page.on('pageerror', e => issues.push(e.message))
  page.on('response', r => { if (r.status() >= 400) issues.push('HTTP ' + r.status() + ' ' + r.url()) })
  const url = base + '/tools/survey/'
  await page.route('**/*', route => {
    const target = new URL(route.request().url())
    if (target.origin === new URL(url).origin || target.protocol === 'blob:') return route.continue()
    issues.push('Non-local request ' + target.host)
    return route.abort()
  })
  await page.goto(url)
  await page.waitForSelector('#queue button')
  assert.match(await page.innerText('#totals'), new RegExp(captured.length + ' / ' + captured.length))
  for (const street of streetOrder) {
    await page.selectOption('#street', street)
    const f = facades.find(f => page.url().endsWith('#' + f.id))
    assert(f, 'Selected façade missing')
    assert.equal(await page.getAttribute('#streetView', 'href'), f.streetViewUrl)
    assert.equal(await page.getAttribute('#annotate', 'href'), './annotate.html?facade=' + f.id)
  }
  await page.click('#reset')
  const first = page.url()
  await page.waitForFunction(() => document.querySelector<HTMLImageElement>('#game img')?.naturalWidth)
  await page.click('#mode')
  assert.equal(await page.innerText('#leftTitle'), 'LoD2 elevation')
  await page.click('#mode')
  await page.setInputFiles('#photo', 'evals/baseline/images/hauptstrasse.png')
  assert.equal(await page.innerText('#rightTitle'), 'Local photo')
  await page.click('#next')
  assert.notEqual(page.url(), first)
  assert.equal(await page.innerText('#rightTitle'), 'DOP20 aerial')
  await page.selectOption('#status', 'outside')
  assert.equal(await page.innerText('#leftTitle'), 'LoD2 elevation')
  await page.selectOption('#status', 'conflict')
  assert.match(await page.innerText('#flags'), /differs from/)
  await page.fill('#search', 'no building matches')
  assert(await page.isVisible('#empty'))
  await page.click('#reset')
  await page.click('#totals button')
  await page.waitForFunction(n => document.querySelectorAll('#gallery canvas[data-ready]').length === n, report.missing.length)
  await page.locator('#gallery button').first().click()
  assert((await page.innerText('#identifier')).includes(report.missing[0].nearestId))
  await page.setViewportSize({width: 390, height: 844})
  assert(await page.evaluate(() => document.body.scrollWidth <= innerWidth))
  assert.deepEqual(issues, [])
  console.log('Verified priority streets, pose links, comparisons, filters, gallery and mobile width')
} finally { await Promise.all([browser.close(), server.close()]) }
