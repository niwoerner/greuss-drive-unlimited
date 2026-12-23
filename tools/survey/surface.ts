import { fromArrayBuffer } from 'geotiff'
import { gameToUtm, slice, utmToGame } from '../../src/world/coords'
import { dom } from './sources'
import type { Sample, Shell } from './municipality'

type Raster = {
  heights: Float32Array
  x: number
  z: number
  width: number
  height: number
}

// DOM20 is a surface, not bare terrain. Avoid interpolating across a
// roof edge or treating absent pixels as a height of zero.
export async function surfaceSampler(buildings: Pick<Shell, 'footprint'>[]): Promise<Sample> {
  const tiles = new Map<number, Raster>()
  const key = (e: number, n: number) => Math.floor(e / 1000) * 10000 + Math.floor(n / 1000)
  const bounds = buildings.map(({ footprint }) => {
    const x = footprint.map(p => p[0]), z = footprint.map(p => p[1])
    return [Math.min(...x) - 40, Math.min(...z) - 40, Math.max(...x) + 40, Math.max(...z) + 40]
  })
  for (const file of dom) {
    const [, easting, northing] = file.match(/32(\d{3})_(\d{4})_20_DOM\.tif$/)!
    const e = +easting * 1000, n = +northing * 1000 + 1000
    const [x, , z] = utmToGame(e, n)
    const boxes = bounds.filter(([l, t, r, b]) => r > x && b > z && l < x + 1000 && t < z + 1000)
    if (!boxes.length) continue
    const l = Math.max(0, Math.floor((Math.min(...boxes.map(p => p[0])) - x) * 5))
    const t = Math.max(0, Math.floor((Math.min(...boxes.map(p => p[1])) - z) * 5))
    const r = Math.min(5000, Math.ceil((Math.max(...boxes.map(p => p[2])) - x) * 5))
    const b = Math.min(5000, Math.ceil((Math.max(...boxes.map(p => p[3])) - z) * 5))
    const image = await (await fromArrayBuffer(await Bun.file(file).arrayBuffer())).getImage()
    const keys = image.getGeoKeys(), [east, north] = image.getOrigin(), [dx, dy] = image.getResolution()
    if (keys?.ProjectedCSTypeGeoKey !== 25832 || keys.GTRasterTypeGeoKey !== 1 || dx !== 0.2 || dy !== -0.2 ||
        e !== east || n !== north || image.getWidth() !== 5000 || image.getHeight() !== 5000)
      throw Error('DOM20 grid mismatch ' + file)
    const heights = (await image.readRasters({ window: [l, t, r, b] }))[0] as Float32Array
    tiles.set(key(e, n - 1), { heights, x: x + l / 5, z: z + t / 5, width: r - l, height: b - t })
  }
  return (x: number, z: number) => {
    const [e, n] = gameToUtm(x, 0, z)
    const tile = tiles.get(key(e, n))
    if (!tile) return null
    const col = Math.floor((x - tile.x) * 5 + 1e-8)
    const row = Math.ceil((z - tile.z) * 5 - 1e-8) - 1
    if (col < 0 || row < 0 || col >= tile.width || row >= tile.height) return null
    const y = tile.heights[row * tile.width + col]
    return Number.isFinite(y) && y > -1000 ? y - slice.baseHeight : null
  }
}
