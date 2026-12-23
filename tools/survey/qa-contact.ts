// Read-only QA for the manually placed stacks in hauptstrasseDetails.
// Clip roof triangles to each shaft box in plan, preserving interpolated Y.
// A positive gap means the entire bottom of the shaft is above the roof.
import { readFileSync } from 'node:fs'
import { loadWorld, r3 } from '../../evals/lib'

type Vertex = [number, number, number]
function clip(input: Vertex[], axis: 0 | 2, limit: number, sign: number) {
  const polygon: Vertex[] = []
  for (let i = 0; i < input.length; i++) {
    const a = input[i], b = input[(i + 1) % input.length]
    const da = sign * (a[axis] - limit), db = sign * (b[axis] - limit)
    if (da >= 0) polygon.push(a)
    if ((da < 0) !== (db < 0)) {
      const t = da / (da - db)
      polygon.push(a.map((x, j) => x + (b[j] - x) * t) as Vertex)
    }
  }
  return polygon
}

export function stackContact() {
  const world = loadWorld()
  const source = readFileSync('src/scene.ts', 'utf8')
  const block = source.split('function hauptstrasseDetails(')[1]?.split('const masts')[0]
  const positions = block?.match(/of (\[\[[-\d.,\s\[\]]+\]\])\)/)?.[1]
  if (!positions || !block.includes('BoxGeometry(.56, h + 1, .49).translate(x, y + (h - 1)/2, z)'))
    throw Error('Review shaft dimensions and positions against src/scene.ts')
  const raw = readFileSync(world.dir + '/buildings.ids.bin')
  const ids = new Uint16Array(raw.buffer, raw.byteOffset, raw.byteLength / 2)
  const points: Vertex[] = JSON.parse(positions)
  return points.map(([x, y, z]) => {
    let high = -Infinity, buildingId: string | null = null
    for (let i = 0; i < world.manifest.buildings.roofFloats; i += 9) {
      let polygon = [0,3,6].map(k => Array.from(world.triangles.subarray(i+k, i+k+3)) as Vertex)
      for (const axis of [0,2] as const) {
        const centre = axis === 0 ? x : z, half = axis === 0 ? 0.28 : 0.245
        polygon = clip(clip(polygon, axis, centre - half, 1), axis, centre + half, -1)
      }
      for (const p of polygon) if (p[1] > high) {
        high = p[1]
        buildingId = world.buildings[ids[i/9]].id
      }
    }
    return { buildingId, x, z, bottomY: r3(y - 1), gapM: Number.isFinite(high) ? r3(y - 1 - high) : null }
  })
}
if (import.meta.main) console.log(JSON.stringify(stackContact(), null, 2))
