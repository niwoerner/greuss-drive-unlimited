// Fixed scenery positions shared by the renderer and planar collision model.
export const parking = [
  [-28.60, 77.55, 72, 0x303b45], [78.90, 94.85, 257, 0xb9b7af]
] as const

export const parkedFootprints = parking.map(([x, z, degrees]) => {
  const h = degrees * Math.PI / 180, c = Math.cos(h), s = Math.sin(h)
  const footprint = [[-1.1,-2.14], [1.1,-2.14], [1.1,2.14], [-1.1,2.14]].map(([u,v]) =>
    [x + u*c - v*s, z + u*s + v*c])
  return { footprint }
})
