// Keep the existing village appearance on shared LoD2 shells. Keys
// are survey IDs, values are the original village variation seeds, never
// indices into the active map's geometry, roof samples or finish records.
const shared = new Map([
  // The six estate/industrial overlaps keep the industrial seeds.
  ['DEBY_LOD2_21551164', 21],
  ['DEBY_LOD2_21551166', 22],
  ['DEBY_LOD2_21640945', 23],
  ['DEBY_LOD2_452534', 25],
  ['DEBY_LOD2_452539', 26],
  ['DEBY_LOD2_452540', 27],
  // South, northeast and east overlap the central map.
  ['DEBY_LOD2_107643414', 990],
  ['DEBY_LOD2_107690541', 991],
  ['DEBY_LOD2_107690580', 1002],
  ['DEBY_LOD2_107690592', 1009],
  ['DEBY_LOD2_107690649', 1037],
  ['DEBY_LOD2_107690652', 1039],
  ['DEBY_LOD2_107690653', 1040],
  ['DEBY_LOD2_21227897', 1080],
  ['DEBY_LOD2_422459', 1119],
  ['DEBY_LOD2_428400', 1146],
  ['DEBY_LOD2_428432', 1177],
  ['DEBY_LOD2_428462', 1207],
  ['DEBY_LOD2_428463', 1208],
  ['DEBY_LOD2_428464', 1209],
  ['DEBY_LOD2_428465', 1210],
  ['DEBY_LOD2_428466', 1211],
  ['DEBY_LOD2_428492', 1236],
  ['DEBY_LOD2_428493', 1237],
  ['DEBY_LOD2_428494', 1238],
  ['DEBY_LOD2_428495', 1239],
  ['DEBY_LOD2_428496', 1240],
  ['DEBY_LOD2_434048', 1625],
  ['DEBY_LOD2_434051', 1626],
  ['DEBY_LOD2_434488', 1629],
  ['DEBY_LOD2_434489', 1630],
  ['DEBY_LOD2_434490', 1631],
  ['DEBY_LOD2_434491', 1632],
  ['DEBY_LOD2_434498', 1636],
  ['DEBY_LOD2_434499', 1637],
  ['DEBY_LOD2_434500', 1638],
  ['DEBY_LOD2_434501', 1639],
])

export function appearanceSeeds(count: number, ids?: string[]) {
  return Array.from({ length: count }, (_, i) => {
    const seed = ids && shared.get(ids[i])
    // Keep every local reflection row addressable on larger or new maps.
    return seed !== undefined && seed >= count ? seed : i
  })
}
