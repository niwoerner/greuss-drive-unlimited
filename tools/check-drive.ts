// Exercise preview-only controls and shaders, which are absent from fixed captures.
// Run with bun tools/check-drive.ts (same GREUSS_CHROME as bun run evaluate).
import { strict as assert } from 'node:assert'
import { chromium } from 'playwright-core'
import { createServer } from 'vite'
import { chromePath, viewport } from './capture.ts'

const server = await createServer({ logLevel: 'error', server: { host: '127.0.0.1', port: 0 } })
await server.listen()
try {
  const browser = await chromium.launch({
    executablePath: chromePath(),
    args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']
  })
  try {
    const page = await browser.newPage({ viewport })
    page.setDefaultTimeout(120000)
    const errors: string[] = []
    page.on('pageerror', e => errors.push(e.message))
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()) })
    await page.goto(server.resolvedUrls!.local[0] + '?drive&map&world=world')
    const map = page.locator('section canvas')
    await map.waitFor()
    const box = (await map.boundingBox())!
    // Near the Hauptstraße evaluation camera on this 700 by 600 m slice.
    const x = box.x + box.width * 324 / 700, y = box.y + box.height * 382 / 600
    await page.mouse.move(x, y)
    assert.equal(await page.locator('section div').textContent(), 'Hauptstraße')
    const forward = await map.screenshot()
    await page.keyboard.down('Shift')
    assert.ok(!forward.equals(await map.screenshot()), 'Shift should reverse the preview arrow')
    await page.keyboard.up('Shift')
    assert.ok(forward.equals(await map.screenshot()), 'Releasing Shift should restore the arrow')
    await page.mouse.click(x, y)
    await map.waitFor({ state: 'hidden' })
    await page.waitForSelector('body[data-ready="1"]')
    const key = page.keyboard
    const waitSpeed = (target: number) => page.waitForFunction(n => {
      const kmh = parseInt(document.querySelector('strong')!.innerText)
      return n ? kmh >= n : kmh === 0
    }, target)
    const hud = page.locator('.drive-hud strong')
    await hud.waitFor()
    await key.press('h')
    await hud.waitFor({ state: 'hidden' })
    await key.press('h')
    await hud.waitFor()
    await key.press('g')
    await page.getByText('G sound on', { exact: true }).waitFor()
    await key.press('g')
    await page.getByText('G sound off', { exact: true }).waitFor()
    if (process.env.GREUSS_SHOTS) await page.screenshot({path: process.env.GREUSS_SHOTS + '/driver.png'})
    await key.press('t')
    await page.getByText('19:30', { exact: true }).waitFor()
    await key.down('w')
    await key.down('d')
    await waitSpeed(6)
    await key.up('d')
    await key.up('w')
    await key.down('Space')
    await waitSpeed(0)
    await key.up('Space')
    await key.press('c')
    await page.waitForFunction(() => (window as any).greuss.driveState().visible)
    if (process.env.GREUSS_SHOTS) await page.screenshot({path: process.env.GREUSS_SHOTS + '/chase.png'})
    await key.down('s')
    await waitSpeed(8)
    await key.up('s')
    await key.press('r')
    await waitSpeed(0)
    // A one-frame reset must restore native detail after motion scaling.
    await page.waitForFunction(() => (window as any).greuss.driveState().ticks === 0)
    assert.equal(await page.locator('body > canvas').evaluate(el => (el as HTMLCanvasElement).width), viewport.width)
    // Switching the benchmark view must keep the same car as the controls.
    await page.evaluate(() => (window as any).greuss.setView('chase-kirchplatz'))
    // Point north at a solid Kirchplatz wall, then watch the chassis settle.
    for (const chase of [true, false]) {
      if (!chase) await key.press('c')
      await page.evaluate(() => (window as any).greuss.teleport({ x: 22, z: -34, heading: 0 }))
      await page.waitForFunction(() => (window as any).greuss.driveState().ticks === 0)
      await key.down('w')
      await page.waitForFunction(() => !!(window as any).greuss.driveState().impact)
      const sample = () => page.evaluate(() => (window as any).greuss.driveState())
      const hit = await sample()
      if (process.env.GREUSS_SHOTS && chase) await page.screenshot({path: process.env.GREUSS_SHOTS + '/impact.png'})
      assert.equal(hit.visible, chase)
      assert.ok(hit.impact.speed > 2)
      assert.ok(hit.z > -36 && hit.z < -35.9)
      await key.up('w')
      await page.waitForFunction((initial) => Math.abs((window as any).greuss.driveState().pitch - initial) > .0001, hit.pitch)
      await key.press('r')
      await page.waitForFunction(() => !(window as any).greuss.driveState().impact)
      assert.equal((await sample()).z, -34)
    }
    await key.press('c')
    await key.press('t')
    await key.press('t')
    await page.getByText('21:30', { exact: true }).waitFor()
    await page.evaluate(() => (window as any).greuss.teleport({x:22,z:-34,heading:252}))
    // Teleport changes heading synchronously. Wait for the chase camera to
    // move east of its previous north-facing line before recording the orbit.
    await page.waitForFunction(() => {
      const state = (window as any).greuss.driveState()
      return state.heading > 4 && state.visible && state.cameraX > state.x + 1
    })
    if (process.env.GREUSS_SHOTS) await page.screenshot({path: process.env.GREUSS_SHOTS + '/evening.png'})
    const startX = await page.evaluate(() => (window as any).greuss.driveState().cameraX)
    await page.mouse.move(viewport.width / 2, viewport.height / 2)
    await page.mouse.down()
    await page.mouse.move(viewport.width / 4, viewport.height / 2)
    await page.mouse.up()
    await page.waitForFunction(x => Math.abs((window as any).greuss.driveState().cameraX - x) > 1, startX)
    await page.mouse.dblclick(viewport.width / 2, viewport.height / 2)
    await page.waitForFunction(x => Math.abs((window as any).greuss.driveState().cameraX - x) < .01, startX)
    assert.deepEqual(errors, [])
    console.log('Drive preview passed: HUD, audio switch, low beams, map, daylight, throttle, steering input, brakes, camera, orbit, reverse, reset and impacts in both views')
  } finally {
    await browser.close()
  }
} finally {
  await server.close()
}
