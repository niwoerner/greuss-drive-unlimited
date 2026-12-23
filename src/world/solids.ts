// Fixed seat and shelter transforms shared with the street furniture.
export const benches = [[277.22, 148.86, 29], [135.82, 222.2, 325]]
export const shelters = [[17.12, 43.76, 156], [-22.98, -113.45, 165]]

type Ring = { footprint: number[][], low?: boolean }
export function roadsideSolids(roots: number[][]) {
  function box([x,z,bearing]: number[], halfWidth: number, halfDepth: number): Ring {
    const s = Math.sin(bearing*Math.PI/180), c = -Math.cos(bearing*Math.PI/180)
    return { footprint: [[-1,-1],[1,-1],[1,1],[-1,1]].map(([u,v]) =>
      [x+u*halfWidth*c+v*halfDepth*s,z+v*halfDepth*c-u*halfWidth*s]) }
  }
  const rings = shelters.map(site => box(site,1.59,.77))
  for (const site of benches) rings.push({ ...box(site,.94,.25), low:true })
  for (const [x,z,radius] of roots) {
    // Avoid a chase-camera snap behind a slender trunk. Only the car hits it.
    const r = Math.max(.12,Math.min(.26,.08*radius))
    rings.push({ low:true, footprint: Array.from({length:8},(_,i) =>
      [x+r*Math.cos(i*Math.PI/4),z+r*Math.sin(i*Math.PI/4)]) })
  }
  return rings
}
