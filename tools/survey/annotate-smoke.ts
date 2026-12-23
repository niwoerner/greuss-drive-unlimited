import { surveyServer } from './server.ts'
// Exercise calibration with synthetic marks on an existing game image.
// The test never writes observations to the survey database.
import { strict as assert } from 'node:assert'
import { chromium } from 'playwright-core'
import { chromePath } from '../capture'
import { photoObservation, type Evidence, type SurveyWall } from './architecture-photo'
import type { House } from './municipality'

const id = 'DEBY_LOD2_434060-0'
const walls: SurveyWall[] = await Bun.file('data/survey/facades.json').json()
const buildings: House[] = await Bun.file('data/survey/buildings.json').json()
const wall = walls.find(f => f.id === id)!
const building = buildings.find(b => b.id === wall.buildingId)!
const browser = await chromium.launch({ executablePath: chromePath() })
const server = await surveyServer().catch(async error => { await browser.close(); throw error })
try {
  const base = server.origin
  const page = await browser.newPage({ viewport: { width: 1200, height: 900 } })
  const errors: string[] = []
  page.on('pageerror', e => errors.push(e.message))
  await page.route('**/*', route => {
    const req = route.request()
    if (new URL(req.url()).origin === base && req.method() === 'GET') return route.continue()
    errors.push(req.url())
    return route.abort()
  })
  await page.goto(base + '/tools/survey/annotate.html?facade=' + id)
  // The change handler is installed after the survey tables finish loading.
  await page.waitForSelector("#file", { state: "visible" })
  await page.setInputFiles('#file', 'evals/baseline/images/hauptstrasse.png')
  await page.waitForSelector('#photo')
  await page.click('#add')
  assert.match(await page.innerText('#message'), /credited source/)
  await page.fill('#author', 'Test fixture')
  await page.fill('#date', '2026-01-03')
  await page.fill('#license', 'Test only')
  await page.fill('#uncertainty', '0.3')
  for (const [u, v] of [[.17,.23],[.83,.23],[.83,.82],[.17,.82],[.45,.4],[.56,.4],[.56,.55],[.45,.55]]) {
    const r = (await page.locator('#photo').boundingBox())!
    await page.mouse.click(r.x + u * r.width, r.y + v * r.height)
  }
  assert.match(await page.innerText('#result'), /Centre/)
  await page.click('#add')
  assert(await page.isDisabled('#file'))
  await page.selectOption('#feature', 'trim')
  await page.fill('#value', 'Test only')
  await page.click('#add')
  const [file] = await Promise.all([page.waitForEvent('download'), page.click('#export')])
  assert.match(file.suggestedFilename(), /^evidence-owner-[a-z0-9-]+\.json$/)
  const data = await Bun.file(await file.path()).text()
  assert(!data.includes('hauptstrasse.png') && !data.includes('data:image'))
  const evidence: Evidence = JSON.parse(data)
  assert.equal(evidence.observations.length, 2)
  assert.equal(Object.keys(evidence.sources).length, 1)
  for (const observation of evidence.observations) {
    assert.equal(evidence.sources[observation.source].kind, 'owner')
    const result = photoObservation(observation, wall, building.ground)
    if (result.attribute === 'window') assert(Math.abs((result.value as {widthM: number}).widthM - 1.115) < 0.05)
  }
  await page.click('#remove')
  await page.click('#remove')
  assert(await page.isEnabled('#file'))
  await page.setViewportSize({ width: 390, height: 844 })
  assert(await page.evaluate(() => document.body.scrollWidth <= innerWidth))
  assert.deepEqual(errors, [])
  console.log('Verified local-only photo calibration, validated export and mobile width')
} finally { await Promise.all([browser.close(), server.close()]) }
