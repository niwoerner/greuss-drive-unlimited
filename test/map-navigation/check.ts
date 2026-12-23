// bun test/map-navigation/check.ts (same GREUSS_CHROME as tools/check-drive.ts)
import { strict as assert } from 'node:assert'
import { chromium, type Page } from 'playwright-core'
import { createServer } from 'vite'
import { chromePath, viewport } from '../../tools/capture.ts'

async function check(page: Page, url: string) {
  const errors: string[] = []
  page.on('pageerror', e => errors.push(e.message))
  // Use the real page styles and credits, replacing only the renderer. The
  // callback records each spawn and leaves the map open for repeated probes.
  await page.route('**/village-index.json', route => route.fulfill({ json: { worlds: [
    { id: 'village', name: 'Greußenheim', spawn: [22,-34,252] },
    { id: 'village-industrial', name: 'Gewerbegebiet', spawn: [2600,-700,0] }
  ] } }))
  await page.route('**/src/bench.ts*', route => route.fulfill({
    contentType: 'text/javascript',
    body: `
      import { driveMap } from '/src/driveMap.ts'
      import { drivingRegion } from '/src/regions.ts'
      const region = await drivingRegion(new URLSearchParams('drive&world=village-industrial'))
      const world = {
        field: { info: { x0: 2000.5, z0: -899.5, cols: 1200, rows: 400 } },
        orthophoto: { image: document.createElement('canvas') },
        roads: [-700, -600].map((z,i) => ({
          name: i ? 'South' : 'Centre', highway: i ? 'service' : 'track',
          points: [[2000,0,z],[3200,0,z]]
        }))
      }
      window.spawns = []
      const map = driveMap(world, { x: 2600, z: -700, heading: 0 },
        { blocked: () => false }, () => 0,
        (x,z,heading) => window.spawns.push({ x,z,heading }))
      region.addMenu(map.panel)
      map.panel.hidden = false
      map.draw()
    `
  }))
  await page.goto(url)
  const map = page.locator('section canvas')
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const spawns = () => page.evaluate(() => (window as any).spawns as { x:number, z:number, heading:number }[])
  const last = async () => (await spawns()).at(-1)!
  const box = async () => {
    const b = (await map.boundingBox())!
    assert.ok(Math.abs(b.width - 3*b.height) < 3, 'preserve aspect ratio')
    return (u: number, v = .5): [number, number] => [b.x + u*b.width, b.y + v*b.height]
  }
  await map.waitFor()
  const area = page.getByRole('combobox', { name: 'Driving area' })
  assert.equal(await area.inputValue(), 'village-industrial')
  assert.equal(await map.evaluate(c => c === document.activeElement), true)
  const at = await box()
  const { mouse, keyboard } = page
  await mouse.move(...at(.75, .75))
  assert.equal(await page.locator('section div').textContent(), 'South')
  await mouse.click(...at(.75, .75))
  const forward = await last()
  assert.ok(Math.abs(forward.x - 2900) < 2)
  assert.equal(forward.z, -600)
  assert.equal(forward.heading, Math.PI/2, 'positive world coordinates are not necessarily at the east edge')
  await keyboard.down('Shift')
  await mouse.click(...at(.75, .75))
  await keyboard.up('Shift')
  assert.equal(Math.abs((await last()).heading - forward.heading), Math.PI)
  await mouse.click(...at(.995))
  assert.ok(Math.sin((await last()).heading) < 0, 'face inland at the east edge')
  await mouse.click(...at(.999))
  await mouse.click(...at(.001))
  assert.equal((await spawns()).length, 3, 'reject spawn within four metres of either tile boundary')
  await mouse.click(...at(.25, .25))
  assert.equal((await spawns()).length, 3, 'no spawn away from roads')

  await button('Zoom in').press('Enter')
  await mouse.click(...at(.625))
  const zoomed = await last()
  assert.ok(zoomed.x > 2600 && zoomed.x < 2750)
  await mouse.down()
  await mouse.move(...at(.5), { steps: 6 })
  await mouse.up()
  assert.equal((await spawns()).length, 4, 'drag must not drive')
  await mouse.click(...at(.5))
  assert.ok(Math.abs((await last()).x - zoomed.x) < 2, 'pan keeps the grabbed point under the pointer')
  await button('Zoom out').click()
  await mouse.click(...at(.625))
  assert.ok(Math.abs((await last()).x - 2750) < 2)

  await map.focus()
  await keyboard.press('=')
  await keyboard.press('Home')
  await keyboard.press('ArrowRight')
  await keyboard.press('Enter')
  assert.equal((await spawns()).length, 7)
  assert.ok((await last()).x > 2600)
  assert.equal((await last()).z, -700)

  await page.setViewportSize({ width: 390, height: 844 })
  await button('Zoom in').tap()
  await button('Fit map').tap()
  const mobile = await box()
  assert.equal(await area.isVisible(), true)
  assert.ok(await page.evaluate(() => document.body.scrollWidth <= innerWidth))
  await page.touchscreen.tap(...mobile(.25, .75))
  assert.equal((await spawns()).length, 8, 'one relocation per tap')
  assert.ok(Math.abs((await last()).x - 2300) < 4)
  assert.equal((await last()).z, -600)
  // Two fingers on the centre road should zoom without triggering a tap.
  const session = await page.context().newCDPSession(page)
  const fingers = (span: number) => [1,-1].map((sign, id) => {
    const [x,y] = mobile(.5 + sign*span)
    return { x, y, id }
  })
  await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: fingers(.1) })
  await session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: fingers(.2) })
  await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await page.touchscreen.tap(...mobile(.75))
  assert.equal((await spawns()).length, 9)
  assert.ok(Math.abs((await last()).x - 2750) < 6, 'doubling finger separation doubles scale')
  // The wheel zooms around the pointer, even away from the screen centre.
  await button('Fit map').click()
  const overview = await page.locator('section output').textContent()
  await mouse.move(...mobile(.25))
  await mouse.wheel(0, -300)
  await page.waitForFunction(old => document.querySelector('section output')!.textContent !== old, overview)
  await mouse.click(...mobile(.25))
  assert.ok(Math.abs((await last()).x - 2300) < 4)
  await mouse.click(...mobile(.5))
  const centre = (await last()).x
  assert.ok(centre > 2300 && centre < 2600, 'wheel brings the centre toward the anchor')
  await page.setViewportSize(viewport)
  await page.waitForFunction(() => document.querySelector('section canvas')!.clientWidth > 800)
  await mouse.click(...(await box())(.5))
  assert.ok(Math.abs((await last()).x - centre) < 4, 'resize keeps the zoomed centre')
  assert.deepEqual(errors, [])
}

const server = await createServer({ logLevel: 'error', server: { host: '127.0.0.1', port: 0 } })
await server.listen()
try {
  const browser = await chromium.launch({ executablePath: chromePath() })
  try {
    const page = await browser.newPage({ viewport, hasTouch: true, deviceScaleFactor: 2 })
    await check(page, server.resolvedUrls!.local[0])
    console.log('Map passed on offset rectangle at 2× DPR, including mouse, Shift, drag, keyboard, resize and touch')
  } finally {
    await browser.close()
  }
} finally {
  await server.close()
}
