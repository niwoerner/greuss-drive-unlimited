// Local overview tiles only. Rebuild with the pinned Bun codec. The survey
// reads the original georeferenced RGB, never these reduced dashboard copies.
import { mkdirSync, existsSync, renameSync, writeFileSync } from 'node:fs'
import { basename } from 'node:path'
import { fromArrayBuffer } from 'geotiff'
import { PNG } from 'pngjs'
import { dop } from './sources'

export async function makeAerial() {
  const dir = '.cache/survey/aerial/'
  mkdirSync(dir, { recursive: true })
  Bun.Image.backend = 'bun'
  for (const file of dop) {
    const name = basename(file, '.tif').replace(/^dop20_/, '')
    const out = dir + name + '.webp'
    const bytes = await Bun.file(file).arrayBuffer()
    const hash = new Bun.CryptoHasher('sha256').update(bytes).digest('hex')
    const stamp = out + '.sha256'
    if (existsSync(out) && existsSync(stamp) && await Bun.file(stamp).text() === hash) continue
    const tile = await (await fromArrayBuffer(bytes)).getImage()
    const rgb = await tile.readRGB({ interleave: true })
    const data = Buffer.from(rgb.buffer, rgb.byteOffset, rgb.byteLength)
    const png = PNG.sync.write({ width: 5000, height: 5000, data } as PNG,
      { inputColorType: 2, colorType: 2, deflateLevel: 0, filterType: 0 })
    const image = await new Bun.Image(png).resize(2500, 2500).webp({ quality: 82 }).bytes()
    writeFileSync(out + '.partial', image)
    renameSync(out + '.partial', out)
    writeFileSync(stamp, hash)
    console.log('Prepared', name)
  }
}

if (import.meta.main) await makeAerial()
