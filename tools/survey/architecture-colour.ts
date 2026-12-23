import { basename } from 'node:path'
import { fromArrayBuffer } from 'geotiff'
import { utmToGame } from '../../src/world/coords'
import sources from '../../data/sources.json'

type Tile = { id: string, x: number, z: number, width: number, height: number, rgb: Uint8Array }
type Ring = number[][]
type RGB = [number, number, number]

export async function readOrthophotos(rings: Ring[], extraDopPaths: string[] = []): Promise<Tile[]> {
  const tiles: Tile[] = []
  const boxes = rings.map(ring => {
    const xs = ring.map(p => p[0]), zs = ring.map(p => p[1])
    return {l: Math.min(...xs), r: Math.max(...xs), t: Math.min(...zs), b: Math.max(...zs)}
  })
  // Additional paths are verified by the municipal source loader before calling.
  const paths = sources.datasets.filter(d => d.id.startsWith('dop20-')).map(d => '.cache/data/' + d.file)
  for (const path of paths.concat(extraDopPaths)) {
    const tile = /^(?:dop20_)?32(\d{3})_(\d{4})\.tif$/.exec(basename(path))
    if (!tile) throw Error('Unexpected survey DOP20 tile ' + path)
    const id = 'dop20-' + tile[1] + '-' + tile[2]
    const e = +tile[1] * 1000, n = +tile[2] * 1000 + 1000
    const [x, , z] = utmToGame(e, n)
    const inside = boxes.filter(b => b.l < x + 1000 && b.r > x && b.t < z + 1000 && b.b > z)
    if (!inside.length) continue
    const bytes = await Bun.file(path).arrayBuffer()
    const pin = sources.datasets.find(d => d.id === id)
    if (pin && new Bun.CryptoHasher('sha256').update(bytes).digest('hex') !== pin.sha256)
      throw Error('Survey DOP20 checksum differs for ' + id)
    const image = await (await fromArrayBuffer(bytes)).getImage()
    const keys = image.getGeoKeys(), [east, north] = image.getOrigin(), [dx, dy] = image.getResolution()
    if (keys?.ProjectedCSTypeGeoKey !== 25832 || keys.GTRasterTypeGeoKey !== 1 || dx !== 0.2 || dy !== -0.2 ||
        e !== east || n !== north || image.getWidth() !== 5000 || image.getHeight() !== 5000)
      throw Error('Survey DOP20 registration differs for ' + id)
    // Decode only the rectangle containing candidate buildings. Outlying tiles can have just one.
    const left = Math.max(0, Math.floor((Math.min(...inside.map(b => b.l)) - x) * 5) - 1)
    const top = Math.max(0, Math.floor((Math.min(...inside.map(b => b.t)) - z) * 5) - 1)
    const right = Math.min(5000, Math.ceil((Math.max(...inside.map(b => b.r)) - x) * 5) + 1)
    const bottom = Math.min(5000, Math.ceil((Math.max(...inside.map(b => b.b)) - z) * 5) + 1)
    const width = right - left, height = bottom - top
    const rgb = await image.readRGB({window: [left, top, right, bottom], interleave: true})
    if (!(rgb instanceof Uint8Array) || rgb.length !== width * height * 3) throw Error('Expected 8-bit RGB')
    tiles.push({ id, x: x + left / 5, z: z + top / 5, width, height, rgb })
  }
  return tiles.sort((a, b) => a.x - b.x || a.z - b.z)
}

// Even/odd interior check with Euclidean distance to each finite edge, including reflex corners.
export function insideRoof(ring: Ring, x: number, z: number, inset = 0.8) {
  let inside = false
  let [u, v] = ring[ring.length - 1]
  for (const [a, b] of ring) {
    const dx = a - u, dz = b - v
    const d2 = dx * dx + dz * dz
    const t = d2 ? Math.min(1, Math.max(0, ((x - u) * dx + (z - v) * dz) / d2)) : 0
    if ((u + t * dx - x) ** 2 + (v + t * dz - z) ** 2 < inset ** 2) return false
    if ((b > z) !== (v > z) && u + (z - v) * dx / dz > x) inside = !inside
    u = a
    v = b
  }
  return inside
}

function median(values: number[]) {
  return values.sort((a, b) => a - b)[Math.floor(values.length / 2)]
}

export function sampleRoof(tiles: Tile[], ring: Ring) {
  const xs = ring.map(p => p[0]), zs = ring.map(p => p[1])
  const left = Math.min(...xs), right = Math.max(...xs), top = Math.min(...zs), bottom = Math.max(...zs)
  const pixels: RGB[] = []
  const tileIds: string[] = []
  let interior = 0
  for (const tile of tiles) {
    const c0 = Math.max(0, Math.floor((left - tile.x) * 5)), c1 = Math.min(tile.width, Math.ceil((right - tile.x) * 5))
    const r0 = Math.max(0, Math.floor((top - tile.z) * 5)), r1 = Math.min(tile.height, Math.ceil((bottom - tile.z) * 5))
    if (c1 <= c0 || r1 <= r0) continue
    const start = interior
    for (let r = r0; r < r1; r++) {
      for (let c = c0; c < c1; c++) {
        if (!insideRoof(ring, tile.x + (c + 0.5) / 5, tile.z + (r + 0.5) / 5)) continue
        interior++
        const i = (r * tile.width + c) * 3
        const red = tile.rgb[i], green = tile.rgb[i + 1], blue = tile.rgb[i + 2]
        // Exclude likely foliage, deep shadows and blown highlights.
        if (green > red + 10 && green > blue + 10) continue
        if (Math.max(red, green, blue) < 40 || Math.min(red, green, blue) > 240) continue
        pixels.push([red, green, blue])
      }
    }
    if (interior > start) tileIds.push(tile.id)
  }
  if (pixels.length < 50 || pixels.length < 0.5 * interior) return
  // If any part of the footprint is outside the available mosaic, skip instead of trusting a fragment.
  if (!ring.every(([x, z]) => tiles.some(t => x >= t.x && x <= t.x + t.width / 5 && z >= t.z && z <= t.z + t.height / 5))) return
  const centre = [0, 1, 2].map(i => median(pixels.map(p => p[i])))
  const spread = median(pixels.map(p => Math.max(...p.map((v, i) => Math.abs(v - centre[i])))))
  const hex = '#' + centre.map(v => v.toString(16).padStart(2, '0')).join('')
  const confidence = pixels.length >= 200 && pixels.length >= 0.85 * interior && spread <= 18 ? 'medium' as const : 'low' as const
  return {source: tileIds.join('+'), confidence, value: {hex, samples: pixels.length, interior, spread}}
}
