// bun test/sky-distance/lighting.ts [optional PNG output directory]
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { chromium } from 'playwright-core'
import { PNG } from 'pngjs'
import { createServer } from 'vite'
import { chromePath, viewport } from '../../tools/capture.ts'

const server = await createServer({ logLevel: 'error', server: { host: '127.0.0.1', port: 0 } })
try {
  await server.listen()
  const browser = await chromium.launch({
    executablePath: chromePath(),
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--force-color-profile=srgb']
  })
  try {
    const page = await browser.newPage({ viewport })
    const errors: string[] = []
    page.on('pageerror', e => errors.push(String(e)))
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()) })
    await page.goto(server.resolvedUrls!.local[0] + '?view=aerial')
    await page.waitForSelector('body[data-ready="1"]', { timeout: 120000 })
    async function sample(time: string) {
      const data = await page.evaluate(time => {
        const g = (window as any).greuss
        // Look out across the northern seam from above the benchmark terrain.
        g.setTime(time)
        g.setView({ eye: [0,-222], eyeHeight: 65, heading: 0, pitch: -18, fov: 58 })
        return g.capture() as string
      }, time)
      const png = Buffer.from(data.split(',')[1], 'base64')
      if (process.argv[2]) await Bun.write(join(process.argv[2], time.replace(':','')+'.png'), png)
      const image = PNG.sync.read(png)
      // The centre band sees the procedural slopes, excluding sky and foreground.
      let sum = 0, count = 0
      for (let y = Math.floor(image.height*.4); y < image.height*.65; y++)
        for (let x = 0; x < image.width; x++) {
          const i = 4*(y*image.width+x)
          sum += .2126*image.data[i] + .7152*image.data[i+1] + .0722*image.data[i+2]
          count++
        }
      console.log(time, 'mean luma', (sum/count).toFixed(2))
      return { png, luma: sum/count }
    }
    const noon = await sample('13:00')
    const dusk = await sample('21:15')
    const night = await sample('23:00')
    assert.deepEqual(errors, [])
    assert(noon.luma > dusk.luma && dusk.luma > night.luma, 'distant landscape should darken into night')
    assert(noon.png.equals((await sample('13:00')).png), 'noon should reproduce after time changes')
  } finally {
    await browser.close()
  }
} finally {
  await server.close()
}
