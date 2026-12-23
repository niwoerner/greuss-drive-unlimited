// One coordinate system for the compiler, the game and the evals.
// Game axes: x = east, y = up, z = south (north is -z). 1 unit = 1 m.
// Origin = Kirchplatz render centre in EPSG:25832, heights DHHN2016 minus baseHeight.
import proj4 from 'proj4'
import sources from '../../data/sources.json'

export const slice = sources.slice
const utm32 = '+proj=utm +zone=32 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +units=m +no_defs'

export function lonLatToUtm(lon: number, lat: number): [number, number] {
  return proj4('EPSG:4326', utm32, [lon, lat]) as [number, number]
}

export function utmToLonLat(e: number, n: number): [number, number] {
  return proj4(utm32, 'EPSG:4326', [e, n]) as [number, number]
}

export function utmToGame(e: number, n: number, h = slice.baseHeight): [number, number, number] {
  return [e - slice.origin.e, h - slice.baseHeight, -(n - slice.origin.n)]
}

export function gameToUtm(x: number, y: number, z: number): [number, number, number] {
  return [x + slice.origin.e, slice.origin.n - z, y + slice.baseHeight]
}
