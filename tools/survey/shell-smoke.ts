import { strict as assert } from 'node:assert'
import { surveyServer } from './server.ts'
import { chromium } from 'playwright-core'
import { chromePath } from '../capture'

const browser = await chromium.launch({ executablePath: chromePath() })
const server = await surveyServer().catch(async error => { await browser.close(); throw error })
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 800 } })
  const errors: string[] = []
  page.on('pageerror', e => errors.push(e.message))
  const url = server.origin + '/tools/survey/shell.html?facade='
  await page.goto(url + 'DEBY_LOD2_433995-12')
  await page.waitForSelector('canvas[data-ready]')
  const scene = page.locator('#canvas')
  assert((await page.locator('#actions button').count()) >= 7)
  const before = await scene.screenshot()
  await page.click('#above')
  assert(!before.equals(await scene.screenshot()))
  await page.locator('#actions button').first().click()
  assert.equal(await page.locator('#actions button[aria-pressed=true]').count(), 1)
  await page.uncheck('#show')
  await page.selectOption('#facade', { index: 1 })
  assert((await page.getAttribute('#back', 'href'))?.endsWith(await page.inputValue('#facade')))
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto(url + 'DEBY_LOD2_434054-11')
  await page.waitForSelector('canvas[data-ready]')
  assert.match(await page.innerText('#meta'), /Outside game area/i)
  assert(await page.evaluate(() => document.body.scrollWidth <= innerWidth))
  assert.deepEqual(errors, [])
  console.log('Verified in-world and extended LoD2 geometry, roof camera and opening selection')
} finally { await Promise.all([browser.close(), server.close()]) }
