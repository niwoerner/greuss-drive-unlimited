import type { groveSites } from '../src/groves.ts'

type Sheet = ReturnType<typeof groveSites>
type Site = Sheet['trees'][number]

// Each sheet nominates up to 890 trees from the original DOP samples.
// Resolve spacing globally, testing the reservations of every sheet that
// contains the trunk. No overlap needs a particular map to load first.
export function stitchGroves(sheets: Sheet[]) {
  // Share only the intersections. A sheet that does not touch any of
  // its neighbours keeps the legacy asset set and procedural sequence.
  const picked = sheets.map(({info: a}, j) => {
    const bounds: number[][] = []
    sheets.forEach(({info: b}, k) => {
      if (j === k) return
      const x = Math.max(a.x0,b.x0), z = Math.max(a.z0,b.z0)
      const u = Math.min(a.x0+a.cols,b.x0+b.cols), v = Math.min(a.z0+a.rows,b.z0+b.rows)
      if (x < u && z < v) bounds.push([x,z,u,v])
    })
    return { bounds, trees: [] as number[][] }
  })
  const chosen: Site[] = []
  for (const site of sheets.flatMap(s => s.trees).sort((a,b) => b.score-a.score || a.x-b.x || a.z-b.z)) {
    const {x,z,radius,spread,warmth,shade} = site
    const owners: number[] = []
    const clear = sheets.every(({info,blocked}, i) => {
      const col = x-info.x0, row = z-info.z0
      if (col<0 || row<0 || col>=info.cols || row>=info.rows) return true
      owners.push(i)
      const reach = Math.max(1.055*radius, 1.01*spread) + .1
      if (Math.min(col,row,info.cols-1-col,info.rows-1-row)<reach) return false
      for (let b=-Math.floor(reach);b<=reach;b++)
        for (let a=-Math.floor(reach);a<=reach;a++)
          if (a*a+b*b<=reach*reach && blocked[(row+b)*info.cols+col+a]) return false
      return true
    })
    if (!clear || owners.length < 2 || chosen.some(p => (p.x-x)**2+(p.z-z)**2 < (.85*(p.radius+radius))**2)) continue
    chosen.push(site)
    const record = [x,z,radius,spread,warmth,shade].map(n => Math.round(n*1000)/1000)
    for (const i of owners) picked[i].trees.push(record)
  }
  return picked
}
