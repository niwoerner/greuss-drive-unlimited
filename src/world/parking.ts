// Nominal metres including mirrors. The display model, tyre contact shadows,
// ground fit and collisions all use the same car variant at each site.
export const vehicleDimensions = {
  city: { length: 3.64, width: 1.77, halfTrack: .664, halfBase: 1.16 },
  compact: { length: 3.82, width: 1.84, halfTrack: .694, halfBase: 1.215 },
  red: { length: 3.74, width: 1.80, halfTrack: .679, halfBase: 1.19 }
} as const

// Estimated clear positions on the rendered streets. Heading clockwise from north.
export const parking = [
  [-50.25, 86.65, 98, 0x15181b, 'city'],
  [-45.95, 87.21, 98, 0x242429, 'compact'],
  [122.44, 93.21, 78, 0xb22923, 'red']
] as const

export const parkedFootprints = parking.map(([x, z, degrees, , model]) => {
  const h = degrees * Math.PI / 180, c = Math.cos(h), s = Math.sin(h)
  const { width, length } = vehicleDimensions[model]
  const footprint = [[-1,-1],[1,-1],[1,1],[-1,1]].map(([u,v]) =>
    [x + (u*width*c - v*length*s)/2, z + (u*width*s + v*length*c)/2])
  return { footprint }
})
