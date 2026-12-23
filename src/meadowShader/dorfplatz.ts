// North-up DOP20, local (east, south) metres. Two overlapping convex pieces
// follow the bend below the kindergarten. Bed edges under trees and parked
// cars are estimates. Keep the west edge clear of DEBY_LOD2_434062.
type Ring = [number, number][]
export const apron: Ring[] = [
  [[-42,-107.6],[-28,-112.8],[-9,-115],[-4.5,-97.5],[-37,-89]],
  [[-30,-111],[-19,-122],[-11,-121.8],[-7.5,-116],[-6,-106],[-30,-104]],
]
export const beds: Ring[] = [
  [[-24.4,-99],[-20.9,-100],[-19.3,-93],[-23.2,-92]],
  [[-14,-108],[-5,-110],[-2,-97],[-11,-95]],
  [[-12,-123],[-7,-123],[-7,-117.8],[-11.5,-119]],
  [[-41,-96],[-36,-96],[-34,-89],[-39,-88]],
]

// Clockwise on the map. Emit constant edge planes so the shader can filter
// the boundary in metres without adding a sampler or touching tyre masks.
export function planes(ring: Ring) {
  return ring.map(([x,z],i) => {
    const [u,v] = ring[(i+1)%ring.length]
    const length = Math.hypot(u-x,v-z)
    const a = (v-z)/length, b = (x-u)/length
    return [a,b,-a*x-b*z]
  })
}

function union(rings: Ring[]) {
  return rings.map(ring => planes(ring)
    .map(edge => `dot(vec3(p,1.),vec3(${edge.map(n => n.toFixed(7)).join(',')}))`)
    .reduce((a,b) => `max(${a},${b})`))
    .reduce((a,b) => `min(${a},${b})`)
}

export const dorfplatz = `
  // Reject the steep faces where the decimated terrain spreads the bank
  // beneath the inferred northern apron.
  if (abs(p.x+23.) < 20. && abs(p.y+106.) < 18.) {
    float parking = max(${union(apron)}, -${union(beds)});
    // Keep through-road walks and their planted margins. Service lanes
    // have no such margin and retain their asphalt over the paving.
    float clear = min(min(d.a,d.b),min(wall-.16,d.r-2.55*publicWalk));
    float up = abs(dot(normalize(vNormal),viewMatrix[1].xyz));
    float levelGround = smoothstep(.88,.96,up);
    verge = max(verge,levelGround*(1.-smoothstep(-joinWidth,joinWidth,max(parking,-clear))));
  }
`
