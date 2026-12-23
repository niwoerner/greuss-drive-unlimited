import * as THREE from 'three'
import type { World } from './scene.ts'

// Hand-selected sRGB swatches interpreting survey descriptions. They are
// not measured RGB samples. Restrict each finish to its recorded wall.
// Source keys below resolve to author, URL, date and licence in
// data/survey/evidence{,-birkenfelder}.json. See data/survey/README.md.
// Commons: Tilman2007, CC BY-SA 3.0/4.0. Mapillary: ramap, zoegglmeyr1,
// bufonto and Planungsgesellschaft_RV-K, CC BY-SA 4.0. No image pixels.
export const finishStyle = {
  Plain: 1, Roller: 2, Lower: 3, Closed: 4, Partial: 5, Stone: 6,
  RedStone: 7, DarkFrame: 8, BrownFrame: 9, Brick: 10
} as const
const s = finishStyle
// Survey façade, original slice index, start and end (x,z), render,
// plinth (zero retains inferred stone), style, roof tint, low confidence.
type Finish = [string,number,number,number,number,number,number,number,number,number,boolean]
export const observed: Finish[] = [
  ['DEBY_LOD2_433973-2',227,6.923,-89.626,2.377,-112.596,0xe2e4ae,0x788376,s.Stone,0,false], // mapillary-589827948628100
  ['DEBY_LOD2_434060-0',309,1.975,-156.578,1.369,-163.243,0xf5f3ed,0xe6dfcf,s.DarkFrame,0,false], // mapillary-824957491792938
  ['DEBY_LOD2_434060-13',309,12.061,-157.682,1.975,-156.578,0xf5f3ed,0,s.Plain,0x714b39,false], // mapillary-515881202938294
  ['DEBY_LOD2_434060-5',309,1.448,-163.257,0.945,-167.617,0xece7d9,0xb4a792,s.DarkFrame,0,false], // mapillary-531012967907532
  ['DEBY_LOD2_434061-9',310,-9.779,-152.878,-9.024,-139.757,0xeec5bd,0xc9ae88,s.Partial,0,false], // mapillary-824957491792938
  ['DEBY_LOD2_434056-5',305,3.502,-178.71,1.15,-181.005,0xebc9d9,0,s.Closed,0,false], // mapillary-244112184176561
  ['DEBY_LOD2_433948-0',205,12,34.85,9.66,23.59,0xf6df9f,0,s.RedStone,0,false], // commons-2022-0037
  ['DEBY_LOD2_433909-32',167,9.619,56.925,17.73,54.927,0xf3efe5,0,s.RedStone,0,false], // commons-2022-0038
  ['DEBY_LOD2_433898-1',157,-14.086,88.732,-16.062,79.87,0xeedcbd,0x918f8e,s.Plain,0,false], // commons-2022-0026 + mly-main-588408399219607
  ['DEBY_LOD2_434062-4',311,-59.55,-90.26,-62.82,-102.05,0xf5f1e7,0xc4c2bd,s.Plain,0,true], // commons-2022-0043
  ['DEBY_LOD2_433900-6',159,-20.855,73.3,-29.317,76.297,0x87aadb,0x637da3,s.Plain,0,false], // mly-main-372766650779943
  ['DEBY_LOD2_433897-0',156,-30.77,91.26,-20.66,90.76,0xf2c8bc,0,s.Plain,0xaa4e30,false], // mly-main-2975563092724052
  ['DEBY_LOD2_8141516-4',809,-49.829,87.936,-38.949,89.497,0xc7d7a5,0,s.Plain,0,false], // mly-main-2975563092724052
  ['DEBY_LOD2_433895-7',154,-65.633,83.13,-61.578,84.257,0xc9cccb,0,s.Plain,0,true], // mly-main-2975563092724052
  ['DEBY_LOD2_433893-7',152,-76.391,79.921,-69.334,82.118,0xe2cfb1,0x896448,s.Plain,0,true], // mly-main-2975563092724052
  ['DEBY_LOD2_433901-8',160,-56.323,77.146,-62.577,76.817,0xc3d8e6,0x955440,s.Plain,0,true], // mly-main-489058502340793
  ['DEBY_LOD2_433902-2',161,-62.62,77.729,-70.401,75.472,0xf2dc96,0xc79b70,s.Plain,0,false], // mly-main-2926580970962959
  ['DEBY_LOD2_434166-0',410,-76.935,73.573,-83.882,71.57,0xb4dec8,0x999996,s.Lower,0,false], // mly-main-733708183970392
  ['DEBY_LOD2_433885-3',145,-172.399,75.469,-163.884,74.578,0xefc4b8,0xb4a590,s.Stone,0xa4492b,false], // mly-main-1556621439031467
  ['DEBY_LOD2_433884-5',144,-188.057,77.791,-179.604,77.1,0xefdcb9,0,s.Plain,0,false], // mly-main-1556621439031467
  ['DEBY_LOD2_434118-3',363,-186.136,70.073,-183.496,70.086,0xf5f5ee,0x969593,s.Plain,0,false], // mly-main-1556621439031467
  ['DEBY_LOD2_434401-2',625,-171.305,62.056,-177.54,61.687,0xc6baab,0,s.Plain,0,false], // mly-main-1556621439031467
  ['DEBY_LOD2_433883-5',143,-200.238,70.802,-192.146,70.585,0xf3efe3,0,s.BrownFrame,0,false], // mly-main-1402607037630714 + mly-main-2543772375977555
  ['DEBY_LOD2_434104-8',349,-242.483,64.8,-256.442,65.657,0x9e503d,0x694d41,s.Brick,0,false], // mly-main-488337742275408
  ['DEBY_LOD2_428502-10',4,-266.78,115.749,-257.016,112.317,0xf2df9e,0,s.Plain,0,true], // mly-main-1954614114687209
  ['DEBY_LOD2_428499-7',1,-262.59,80.53,-258.38,87.68,0xdce7f0,0,s.Plain,0,true], // mly-main-488337742275408
  ['DEBY_LOD2_434002-10',256,-123.052,59.189,-131.669,61.743,0xe9aa98,0,s.Roller,0,true], // mly-main-942906399827389
  ['DEBY_LOD2_8141525-5',818,-138.743,61.446,-146.931,63.344,0xddd9ce,0,s.Plain,0,true], // mly-main-231146238812727
  ['DEBY_LOD2_434006-22',260,-148.081,62.09,-154.176,62.753,0xbcb9af,0x87817d,s.Plain,0,true], // mly-main-231146238812727
  ['DEBY_LOD2_434007-12',261,-159.37,62.65,-166.611,62.389,0xeac16f,0x805d46,s.Roller,0,false], // mly-main-304956354458465
  ['DEBY_LOD2_434407-1',631,-185.106,62.051,-196.286,62.57,0xf3f0e5,0x886044,s.Plain,0,false], // mly-main-306689597660916
  ['DEBY_LOD2_434013-5',267,-225.638,83.69,-227.244,77.754,0xd8c5a5,0x918373,s.Plain,0,true], // mly-main-777723113132986
]

// Older manifests omit external IDs. Their local indices are valid only
// for this exact release. Larger and reordered worlds always join by ID.
export function observedWalls(world: World) {
  const { buildings, worldHash } = world.manifest
  const indices = new Map<string,number>()
  const ids = buildings.ids as string[] | undefined
  ids?.forEach((key,i) => indices.set(key,i))
  const original = worldHash === 'dac424a7718bae606fca489ed894e590d34cafe36cfc82a4214e332ba9093df5'
  const table = new Map<number,Finish[]>()
  for (const record of observed) {
    const id = record[0].split('-')[0]
    const index = ids ? indices.get(id) : original ? record[1] : undefined
    if (index !== undefined) table.set(index,[...(table.get(index) ?? []), record])
  }
  return table
}

// A surveyed frontage may span several coplanar LoD2 triangles. Require
// all three corners to lie inside its span, even on a merged wall.
export function paintObserved(geo: THREE.BufferGeometry, world: World, table: ReturnType<typeof observedWalls>,
    walls: {i:number, end:number}[]) {
  const p = geo.getAttribute('position')
  const paint = geo.getAttribute('color')
  const data = new THREE.Uint8BufferAttribute(new Uint8Array(p.count*4),4)
  const tint = new THREE.Color(), plinth = new THREE.Color()
  for (const { i, end } of walls) {
    const candidates = table.get(world.ids[i/3])
    if (!candidates) continue
    for (const [, ,x,z,a,b,render,base,style,,weak] of candidates) {
      const dx=a-x, dz=b-z, len=Math.hypot(dx,dz)
      const fits = (j:number) => {
        const x1=p.getX(j), z1=p.getZ(j)
        const along=((x1-x)*dx+(z1-z)*dz)/len
        const across=((x1-x)*dz-(z1-z)*dx)/len
        return along>=-.04 && along<=len+.04 && Math.abs(across)<.04
      }
      tint.setHex(render)
      plinth.setHex(base).multiplyScalar(255)
      if (weak) tint.lerp(new THREE.Color().fromBufferAttribute(paint,i),.34)
      for (let tri=i; tri<end; tri+=3) {
        if (!fits(tri) || !fits(tri+1) || !fits(tri+2)) continue
        for (let j=tri; j<tri+3; j++) {
          paint.setXYZ(j,tint.r,tint.g,tint.b)
          data.setXYZW(j,Math.round(plinth.r),Math.round(plinth.g),Math.round(plinth.b),style)
        }
      }
    }
  }
  geo.setAttribute('observed',data)
}
