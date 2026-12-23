import * as THREE from 'three'
import type { World } from './scene.ts'

type Front = { i: number; end: number; left: number; base: number }

// One batch for road-facing reveals. Keep the survey mesh closed in the
// shadow pass. The colour pass opens it only where there is real joinery.
export function facadeDetails(geo: THREE.BufferGeometry, world: World, fronts: Front[], material: THREE.MeshStandardMaterial) {
  const pos = geo.getAttribute('position'), normal = geo.getAttribute('normal')
  const face = geo.getAttribute('facade'), local = geo.getAttribute('surface')
  // xy = window half size, z = signed bay count (negative on the back of
  // a recess), w = door bay (-1 none, -2 jamb or sill, -3 agricultural).
  // For barns abs(z) is the gate centre in metres. Zero z keeps distant walls flat.
  const layout = new THREE.BufferAttribute(new Float32Array(pos.count*4),4)
  geo.setAttribute('layoutGrid',layout)
  const streets = world.roads.filter(r => ['secondary','tertiary','residential'].includes(r.highway)).flatMap(r => r.points)
  const ranked = []
  for (const front of fronts) {
    const { i,left } = front
    const width = face.getX(i), height = face.getY(i)
    if (width < 2.6 || height < 3.3 || height > 9.7 || width > 24 || Math.abs(local.getZ(i)) > .21) continue
    const x = pos.getX(left), z = pos.getZ(left), nx = normal.getX(i), nz = normal.getZ(i)
    let nearest = 14
    for (const [sx,,sz] of streets) {
      const along = (sx-x)*nz - (sz-z)*nx, out = (sx-x)*nx + (sz-z)*nz
      if (out > 1.8 && out < nearest && along > .15*width && along < .85*width) nearest = out
    }
    const mx = x+nz*width/2, mz = z-nx*width/2
    // Approximate agricultural frontages on Würzburger Straße, plus occasional
    // broad, low, street-facing outbuildings elsewhere in the village.
    const barn = height > 4.65 && width > 6 && Math.abs(local.getZ(i)) < .07 && (
      [[71.25,95.11],[85.65,102.79],[100.74,88.65]].some(([a,b]) => Math.hypot(mx-a,mz-b)<.35)
      || (width > 9 && height < 6.1 && face.getW(i)%5 === 0))
    // Place the entrance in the break between the raised planting beds.
    const gate = width*.5 + (Math.hypot(mx-71.25,mz-95.11)<.35 ? -.86 : Math.hypot(mx-100.74,mz-88.65)<.35 ? 1.53 : 0)
    if (nearest < 14) ranked.push({ ...front, width, height, x, z, nx, nz, barn, gate, score: nearest+.055*Math.hypot(mx,mz)-(barn ? 10 : 0) })
  }

  const vertices: number[] = [], colors: number[] = [], surfaces: number[] = []
  const shade = geo.getAttribute('wallShade'), shadows: number[] = []
  const observed = geo.getAttribute('observed'), finishes: number[] = []
  const facades: number[] = [], grids: number[] = [], indices: number[] = []
  const color = new THREE.Color()
  for (const { i,end,base,width,height,x,z,nx,nz,barn,gate } of ranked.sort((a,b) => a.score-b.score)) {
    const id = face.getW(i), grade = local.getZ(i)
    const style = id*.618034 % 1, period = id*.75487767 % 1
    const floors = barn ? 1 : THREE.MathUtils.clamp(Math.floor((height+.48)/2.8),1,3)
    const storey = Math.min(3.4,height/floors)
    const bays = barn ? 1 : Math.max(1,Math.floor(width/(2.55+style*.85)+.45)), bay = width/bays
    if (indices.length/3 + floors*bays*20 > 8440) continue
    const count = barn ? gate : bays
    const w = barn ? (gate < width*.5 ? 1.19 : 1.86+.44*period) : Math.min(.46+.22*period,bay*.32), h = barn ? 2.2 : .54+.19*style
    const entry = Math.floor(style*bays), threshold = grade*((entry+.5)*bay-width*.5)
    const door = barn ? -3 : bays >= 2 && Math.abs(threshold) < .48 && threshold+2.34 < storey ? entry : -1
    for (let j=i; j<end; j++) layout.setXYZW(j,w,h,count,door)
    type Point = [number,number,number]
    const quad = (tint: number, a: Point,b: Point,c: Point,d: Point) => {
      const k = vertices.length/3
      color.setHex(tint)
      for (const [u,y,out] of [a,b,c,d]) {
        vertices.push(x+nz*u+nx*out,base+y,z-nx*u+nz*out)
        colors.push(color.r,color.g,color.b)
        surfaces.push(u,y,grade)
        shadows.push(Math.round(255*shade.getX(i)),Math.round(255*shade.getY(i)))
        finishes.push(observed.getX(i),observed.getY(i),observed.getZ(i),observed.getW(i))
        facades.push(width,height,face.getZ(i),id)
        grids.push(w,h,tint ? 0 : -count,tint ? -2 : door)
      }
      indices.push(k,k+1,k+2,k,k+2,k+3)
    }
    for (let row=0; row<floors; row++) for (let col=0; col<bays; col++) {
      const entrance = row === 0 && col === door
      const u = barn ? gate : (col+.5)*bay, y = barn ? 1.81 : entrance ? threshold+.93 : row*storey+Math.min(1.61,storey*.54)
      const half = entrance ? .59 : w, tall = entrance ? 1.25 : h
      const l = u-half, r = u+half, lo = y-tall, hi = y+tall
      const inset = barn ? -.29 : entrance ? -.28 : -.155
      const jamb = style < .44 ? 0xb28b72 : 0xc3b7a5
      // Extend the returns slightly through the front plane to close
      // millimetre-scale differences between coplanar LoD2 triangles.
      quad(0, [l,lo,inset],[r,lo,inset],[r,hi,inset],[l,hi,inset])
      quad(jamb,[l,lo,.004],[l,lo,inset],[l,hi,inset],[l,hi,.004])
      quad(jamb,[r,lo,inset],[r,lo,.004],[r,hi,.004],[r,hi,inset])
      quad(0x736359,[l,hi,.004],[l,hi,inset],[r,hi,inset],[r,hi,.004])
      quad(0x9e9184,[l,lo,inset],[l,lo,.004],[r,lo,.004],[r,lo,inset])

      // Sloping window ledge or a deeper metal-capped hood over the door.
      const a = l-.14, b = r+.14, top = barn ? hi+.14 : entrance ? hi+.21 : lo
      const out = entrance ? .62 : .16, lip = top-(entrance ? .09 : .025), bottom = lip-.073
      const trim = barn ? 0x443833 : entrance ? 0x57483a : 0xb4a594
      quad(entrance ? 0x665f55 : 0xd4cabb,[a,top,-.012],[a,lip,out],[b,lip,out],[b,top,-.012])
      quad(trim,[a,bottom,out],[b,bottom,out],[b,lip,out],[a,lip,out])
      quad(trim,[a,bottom,-.012],[b,bottom,-.012],[b,bottom,out],[a,bottom,out])
      quad(trim,[a,bottom,-.012],[a,bottom,out],[a,lip,out],[a,top,-.012])
      quad(trim,[b,bottom,out],[b,bottom,-.012],[b,top,-.012],[b,lip,out])
    }
  }
  const mesh = new THREE.BufferGeometry()
  mesh.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3))
  mesh.setAttribute('color',new THREE.Float32BufferAttribute(colors,3))
  mesh.setAttribute('surface',new THREE.Float32BufferAttribute(surfaces,3))
  mesh.setAttribute('facade',new THREE.Float32BufferAttribute(facades,4))
  mesh.setAttribute('profile',new THREE.BufferAttribute(new Float32Array(vertices.length/3*4),4))
  mesh.setAttribute('layoutGrid',new THREE.Float32BufferAttribute(grids,4))
  mesh.setAttribute('wallShade',new THREE.Uint8BufferAttribute(shadows,2,true))
  mesh.setAttribute('observed',new THREE.Uint8BufferAttribute(finishes,4))
  mesh.setIndex(indices)
  mesh.computeVertexNormals()
  const details = new THREE.Mesh(mesh,material)
  details.receiveShadow = true
  details.name = 'Roadside window recesses and entrance hoods'
  return details
}
