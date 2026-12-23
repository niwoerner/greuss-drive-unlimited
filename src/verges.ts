import * as THREE from 'three'
import type { World } from './scene.ts'
import { meshHeight, type terrainMesh } from './world/terrainMesh.ts'

type Site = { x: number; z: number; nx: number; nz: number; y: number; hedge: boolean; bed: boolean }

// Follow the back of the public walk. The half-metre distance fields and
// inferred driveway mask come directly from the street material, so even
// short interruptions for paths or garage doors split planting runs.
function borders(world: World, ground: ReturnType<typeof terrainMesh>, distances: Uint8Array, frontage: Uint8Array) {
  const { field } = world
  const { x0, z0, cols, rows } = field.info
  const photo = world.orthophoto.image as HTMLImageElement
  const canvas = document.createElement('canvas')
  canvas.width = photo.width
  canvas.height = photo.height
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  ctx.drawImage(photo,0,0)
  const rgb = ctx.getImageData(0,0,photo.width,photo.height).data
  // Wall distances alone cannot distinguish deep front yards from the
  // inside of a building. Rasterise the projected LoD2 roofs once, on a
  // 1 m lattice. The 1.3 m clearance to walls covers sub-cell edges.
  const roof = new Uint8Array(cols*rows)
  const p = world.triangles
  for (let i = 0; i < world.roofFloats; i += 9) {
    const ax = p[i]-x0, az = p[i+2]-z0, bx = p[i+3]-x0, bz = p[i+5]-z0
    const cx = p[i+6]-x0, cz = p[i+8]-z0
    const det = (bx-ax)*(cz-az) - (bz-az)*(cx-ax)
    if (!det) continue
    for (let z = Math.max(0,Math.ceil(Math.min(az,bz,cz))); z < rows && z <= Math.max(az,bz,cz); z++) {
      for (let x = Math.max(0,Math.ceil(Math.min(ax,bx,cx))); x < cols && x <= Math.max(ax,bx,cx); x++) {
        const a = ((x-ax)*(cz-az)-(z-az)*(cx-ax))/det
        const b = ((z-az)*(bx-ax)-(x-ax)*(bz-az))/det
        if (a >= 0 && b >= 0 && a+b <= 1) roof[z*cols+x] = 1
      }
    }
  }
  function test(x: number, z: number, lawn = false) {
    const u = x-x0, v = z-z0
    if (u < 2 || v < 2 || u >= cols-3 || v >= rows-3) return 0
    if (roof[Math.round(v)*cols+Math.round(u)]) return 0
    const k = 4*(Math.round(v*2)*cols*2+Math.round(u*2))
    // A nearest sample at this scale would cut gaps at regular intervals
    // along oblique streets. Match the bilinear pavement edge in the shader.
    const col = Math.floor(u*2), row = Math.floor(v*2)
    const w = 8*cols, d = row*w + col*4, dx = u*2-col, dz = v*2-row
    const edge = (1-dz)*(distances[d]*(1-dx)+distances[d+4]*dx)
      + dz*(distances[d+w]*(1-dx)+distances[d+w+4]*dx)
    // 1.6 m off asphalt, 1.31 m off walls and .7 m from paths.
    // The frontage mask also reserves a buffer at driveway entrances.
    if (edge < 112 || distances[k+1] < 21 || distances[k+2] < 94 ||
        distances[k+3] < 94 || frontage[k/2 + 1] > 44) return 0
    const p = 4*(Math.floor((v+.5)*photo.height/rows)*photo.width + Math.floor((u+.5)*photo.width/cols))
    if (lawn) return rgb[p+1] - rgb[p] > 2 && rgb[p+1] - rgb[p+2] > 6 ? 2 : 1
    const green = rgb[p+1] - rgb[p] > 4 && rgb[p+1] - rgb[p+2] > 8
    // Keep higher hedges to the photographed green in residential
    // gardens. Open grassy areas further from walls get low blades only.
    if (green && distances[k+1] < 215) return 2
    return green || distances[k+1] > 90 ? 1 : 0
  }
  const runs: Site[][] = []
  for (const { points, width, highway } of world.roads) {
    if (highway !== 'residential' && highway !== 'secondary') continue
    for (const side of [-1,1]) {
      let run: Site[] = []
      const split = () => {
        if (run.length > 2) runs.push(run)
        run = []
      }
      for (let i = 1; i < points.length; i++) {
        const [ax,,az] = points[i-1], [bx,,bz] = points[i]
        const a = points[Math.max(0,i-2)], b = points[Math.min(i+1,points.length-1)]
        const na = new THREE.Vector2(a[2]-bz,bx-a[0]).normalize().multiplyScalar(side)
        const nb = new THREE.Vector2(az-b[2],b[0]-ax).normalize().multiplyScalar(side)
        const n = Math.ceil(Math.hypot(ax-bx,az-bz)*2)
        for (let j = 0; j < n; j++) {
          const t = j/n
          const nx = na.x + t*(nb.x-na.x), nz = na.y + t*(nb.y-na.y)
          const x = ax+t*(bx-ax) + nx*(width/2+1.69), z = az+t*(bz-az) + nz*(width/2+1.69)
          // Leave the individually detailed church, Hauptstraße and Würzburger gardens alone.
          if (Math.hypot(x,z) < 96 || (x > -96 && x < 128 && z > 52 && z < 114)) { split(); continue }
          const start = test(x,z)
          if (!start) { split(); continue }
          const mid = test(x+nx*.52,z+nz*.52)
          const back = test(x+nx*1.04,z+nz*1.04)
          const y = meshHeight(ground,field,x,z)
          const yardY = meshHeight(ground,field,x+nx,z+nz)
          // End each hedge above steep cuts or retaining banks.
          const prev = run.at(-1)
          if (prev && Math.abs(y-prev.y) > .32*Math.hypot(x-prev.x,z-prev.z)) split()
          const bed = mid > 0 && back > 0 && Math.abs(y-yardY) < .33
          const hedge = bed && start + mid + back >= 5
          run.push({x,z,nx,nz,y,hedge,bed})
        }
      }
      split()
    }
  }
  // The garden between 433974 and 433975 is excluded from the general
  // hedge runs. Require green DOP samples at each tuft and
  // clear the full paved apron before adding any blades.
  const lawns: number[][] = []
  function clear(x: number, z: number, center = false) {
    if (test(x,z,true) < (center ? 2 : 1)) return false
    const k = 4*(Math.round((z-z0)*2)*cols*2+Math.round((x-x0)*2))
    const apron = THREE.MathUtils.clamp(7.5-.7*distances[k+1]/16,1.65,5)
    return distances[k] > 80+20*apron
  }
  let state = 6127
  const scatter = () => (state = state*16807%2147483647)/2147483647
  if (x0 < 5 && z0 < -56 && x0+cols > -14 && z0+rows > -70) {
    for (let b=-70; b < -56; b+=.47) for (let a=-14; a<5; a+=.47) {
      const x=a+.44*scatter(), z=b+.44*scatter()
      if (z+.31*x < -68.42 || z+.31*x > -59 || !clear(x,z,true)) continue
      if (!clear(x-.37,z) || !clear(x+.37,z) || !clear(x,z-.37) || !clear(x,z+.37)) continue
      lawns.push([x,z])
    }
  }
  return {runs,lawns}
}

// Two verge profiles and a clipped hedge side share one repeating atlas.
function leaves(rand: () => number) {
  const canvas = document.createElement('canvas')
  canvas.width = 1024
  canvas.height = 1280
  const ctx = canvas.getContext('2d',{ willReadFrequently:true })!
  let flowerSeed = 3921
  const flowerRand = () => (flowerSeed = flowerSeed*16807%2147483647)/2147483647
  // Four loose perennial habits. The transparent outer shoots keep
  // gaps between the stems even when multiple fans overlap.
  for (let type=0; type<4; type++) {
    const base=128+type*256
    for (let j=0; j<38; j++) {
      const lean=flowerRand()*2-1, h=(98+flowerRand()*129)*(1-.32*lean*lean)
      const x=base+lean*98, y=252-h
      const root=base+lean*47
      ctx.strokeStyle='#525d2e'
      ctx.lineWidth=2.2
      ctx.beginPath()
      ctx.moveTo(root,253)
      ctx.quadraticCurveTo(root, y+25, x,y)
      ctx.stroke()
      const hue=[87,107,74,95][type]+flowerRand()*12
      const flowering=j%4===0
      for (let i=0;i<14;i++) {
        const t=flowerRand()*(flowering ? .74 : 1)
        const u=root+(x-root)*t*t, v=252-h*t
        const a=(i%2 ? 1 : -1)*(.35+flowerRand()*.84)-Math.PI/2
        const length=(13+flowerRand()*17)*(1-.47*t)
        const light=17+15*t+flowerRand()*16
        ctx.save()
        ctx.translate(u,v)
        ctx.rotate(a)
        for(const half of [-1,1]) {
          ctx.fillStyle=`hsl(${hue} 33% ${light+half*5}%)`
          ctx.beginPath()
          ctx.moveTo(0,0)
          ctx.quadraticCurveTo(length*.57,half*length*(type===1 ? .26 : .48),length,0)
          ctx.fill()
        }
        ctx.restore()
      }
      if (!flowering) continue
      const petals=['#b199ca','#e8dada','#e7b655','#b36073'][type]
      for(let k=0;k<15;k++) {
        const a=k*2.4, r=Math.sqrt(k)
        ctx.fillStyle=k%3 ? petals : '#90665c'
        ctx.beginPath()
        ctx.ellipse(x+Math.cos(a)*r*(type===0?1:3),y+(type===0?k*2:Math.sin(a)*r*2),3.7,2.7,a,0,Math.PI*2)
        ctx.fill()
      }
    }
  }
  ctx.translate(0,256)
  for (const row of [0,1]) {
    const base = 205 + row*224
    for (let i = 0; i < 104; i++) {
      const centre = 32 + rand()*960
      const tuft = .69 + .26*Math.sin(centre*.041+row) + .17*Math.cos(centre*.019)
      const size = 24+rand()*130*tuft, dry = rand() < .27
      for (let j = 0; j < 19; j++) {
        const x = centre + rand()*40-20, h = size*(.25+.75*rand())
        const lean = (rand()-.5)*h*.95
        const hue = dry ? 49 : 62 + 20*rand()
        const light = (dry ? 39 : 27) + rand()*20 + .047*h
        // Dark sheaths, warm sunlit tips and a narrow fold on longer blades.
        const blade = ctx.createLinearGradient(0,base,0,base-h)
        blade.addColorStop(0,'#2d351e')
        blade.addColorStop(.58,`hsl(${hue} 34% ${light}%)`)
        blade.addColorStop(1,`hsl(${hue-12} 42% ${light+12}%)`)
        ctx.fillStyle = blade
        ctx.beginPath()
        ctx.moveTo(x-3,base)
        ctx.quadraticCurveTo(x + lean*.2 - 3, base - h*.68, x+lean, base-h)
        ctx.quadraticCurveTo(x + lean*.2 + 3, base - h*.68, x+3,base)
        ctx.fill()
      }
      if (rand() < .29) {
        const x = centre + rand()*24-12, tip = base-size-14
        ctx.strokeStyle = '#81844a'
        ctx.lineWidth = 2
        ctx.beginPath()
        ctx.moveTo(centre,base)
        ctx.lineTo(x,tip)
        ctx.stroke()
        ctx.fillStyle = row ? (rand() < .52 ? '#f3e8cd' : '#f8c64b') : '#c5ba80'
        for (let j = 0; j < 7; j++) {
          const t = j*2.4
          ctx.beginPath()
          ctx.ellipse(x+Math.cos(t)*(row ? 9 : 3),tip+(row ? 7*Math.sin(t) : j*3),row ? 6 : 2,4,t,0,Math.PI*2)
          ctx.fill()
        }
      }
    }
  }
  // Loose perennial sprays rise above the grass at a few sunny edges.
  for (let i = 0; i < 38; i++) {
    const x = 70 + rand()*880, h = 47 + 95*Math.sin(x/1024*Math.PI)*rand()
    for (let j = 0; j < 11; j++) {
      const t = rand()*6.28, y = 418 - h*(.31+.64*rand())
      ctx.fillStyle = `hsl(${73+rand()*25} 32% ${23+rand()*24}%)`
      ctx.beginPath()
      ctx.ellipse(x+rand()*48-24,y,12,4,t,0,Math.PI*2)
      ctx.fill()
    }
    const tx = x+rand()*40-20, ty = 404-h
    ctx.strokeStyle = '#6e8746'
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.moveTo(x,424)
    ctx.lineTo(tx,ty)
    ctx.stroke()
    ctx.fillStyle = i%4 ? '#b7a4da' : '#f3e7d8'
    for (let j = 0; j < 9; j++) {
      ctx.beginPath()
      ctx.ellipse(tx+Math.sin(j*2.4)*4,ty+j*2.6,4,3,j,0,Math.PI*2)
      ctx.fill()
    }
  }
  ctx.fillStyle = '#354521'
  ctx.fillRect(0,518,1024,486)
  for (let i = 0; i < 2060; i++) {
    const x = rand()*1024, y = 503 + rand()*496 + 12*Math.sin(x/45)
    const hue = 77+rand()*20, light = 18+rand()*11
    for (let j = 0; j < 32; j++) {
      const t = rand()*6.28, r = Math.sqrt(rand())*26
      const u = x+r*Math.sin(t), v = y+r*Math.cos(t)
      const l = light + rand()*9 - .48*(v-y) + 2.1*Math.sin(u/92+v/61)
      ctx.fillStyle = `hsl(${hue} 31% ${l}%)`
      ctx.beginPath()
      const size = 5+rand()*4
      ctx.ellipse(u,v,size,.52*size,t,0,Math.PI*2)
      ctx.fill()
      // Pale upper folds and a dark petiole divide sunlit sprays.
      ctx.fillStyle = `hsl(${hue-6} 35% ${l+7}%)`
      ctx.beginPath()
      ctx.ellipse(u,v-1,size*.9,.27*size,t,0,Math.PI*2)
      ctx.fill()
    }
  }
  const map = new THREE.CanvasTexture(canvas)
  map.wrapS = THREE.RepeatWrapping
  map.anisotropy = 4
  map.colorSpace = THREE.SRGBColorSpace
  return map
}

export function verges(world: World, ground: ReturnType<typeof terrainMesh>, distances: Uint8Array, frontage: Uint8Array, contact: Uint8Array) {
  const {runs,lawns} = borders(world, ground, distances, frontage)
  let seed = 937
  const rand = () => (seed = seed*16807%2147483647)/2147483647
  const pos: number[] = [], uv: number[] = [], normal: number[] = [], color: number[] = [], index: number[] = []
  const tint = new THREE.Color()
  function vertex(x: number, y: number, z: number, nx: number, ny: number, nz: number, u: number, row: number, light: number) {
    pos.push(x,y,z)
    const length = Math.hypot(nx,ny,nz)
    normal.push(nx/length,ny/length,nz/length)
    uv.push(u,(1024-row)/1280)
    color.push(tint.r*light,tint.g*light,tint.b*light)
  }
  function quad() {
    const a = pos.length/3-4
    index.push(a,a+1,a+2,a+2,a+1,a+3)
  }
  // Divide each run at grade changes so short grass stays rooted.
  function nextSection(run: Site[], i: number, end: number, limit: number, tolerance: number) {
    const a = run[i]
    for (let k = Math.min(end,i+limit); k > i+1; k--) {
      const b = run[k]
      let flat = true
      for (let j = i+1; j < k; j++) {
        const p = run[j], f = (j-i)/(k-i)
        if (Math.abs(p.y-a.y-f*(b.y-a.y)) > tolerance ||
            Math.hypot(p.x-a.x-f*(b.x-a.x),p.z-a.z-f*(b.z-a.z)) > .14) { flat=false; break }
      }
      if (flat) return k
    }
    return i+1
  }
  function spray(a: Site, b: Site, rise: number, row: number, repeats: number, crossed: boolean) {
    for (const p of [a,b]) {
      const offset = crossed ? (p === a ? .79 : .04) : (p === a ? .11 : .73)
      const x = p.x + offset*p.nx, z = p.z + offset*p.nz
      const y = meshHeight(ground,world.field,x,z)
      const u = p === a ? 0 : repeats
      vertex(x,y-.07,z,-p.nx,.9,-p.nz,u,205+row,.65)
      vertex(x,y+rise,z,-p.nx,1.3,-p.nz,u,14+row,1.15)
    }
    quad()
  }
  for (const run of runs) {
    const flowers = rand() < .19
    const height = .18 + rand()*.17
    tint.setRGB(.77+.49*rand(),.88+.23*rand(),.79+.41*rand())
    for (let i = 0; i < run.length-1;) {
      const j = nextSection(run,i,run.length-1,6,.037)
      const a = run[i], b = run[j]
      const v = 1+Math.floor(Math.hypot(a.x-b.x,a.z-b.z)/1.34)
      const row = flowers && (i === 0 || rand() < .29) ? 224 : 0
      for (const p of [a,b]) {
        const coord = p === a ? 0 : v
        const kick = p.hedge ? .091 : .25*rand()-.042
        const baseX = p.x + p.nx*kick, baseZ = p.z + p.nz*kick
        const baseY = meshHeight(ground,world.field,baseX,baseZ)
        vertex(baseX,baseY-.067,baseZ,-p.nx,.64,-p.nz,coord,205+row,.57)
        const lean = .153*rand()-.09
        vertex(baseX+p.nx*lean,baseY+height*(.83+.54*rand()),baseZ+p.nz*lean,-p.nx,1.7,-p.nz,coord,14+row,1.07)
      }
      quad()
      // Break up the long edge with a few clusters stepping back from
      // the pavement. Both tips stay inside the same verified bed.
      if (j-i >= 2 && !a.hedge && a.bed && b.bed && rand() < .64) {
        const bloom = rand() < .29
        spray(a,b,bloom ? .52 : .31,bloom ? 224 : 0,v,false)
      }
      i = j
    }

    // Give the occasional flowering cluster a second, crossing spray.
    for (let i = 0; i+2 < run.length; i += 5) {
      const a = run[i], b = run[i+2]
      if (!a.bed || !b.bed || a.hedge || b.hedge || rand() < .61) continue
      const rise = .32+.24*rand()
      const row = rand() < .72 ? 224 : 0
      spray(a,b,rise,row,1,true)
    }
    for (let start = 0; start < run.length;) {
      if (!run[start].hedge) { start++; continue }
      let end = start
      while (run[end+1]?.hedge) end++
      // Taper both sides of each hedge, with closed ends and a
      // coarser segmentation than the verge immediately below it.
      if (end-start >= 4) {
        const h = .59 + rand()*.71, width = .63 + rand()*.21
        tint.setRGB(.87+rand()*.46,.79+rand()*.21,.69+rand()*.43)
        if (rand()<.075) tint.setRGB(1.05,.44,.74)
        const taper = .065+.117*rand()
        function profile(p: Site, front: boolean) {
          const offset = .17 + (front ? 0 : width)
          const x = p.x + offset*p.nx, z = p.z + offset*p.nz
          const sign = front ? -1 : 1
          const groundY = meshHeight(ground,world.field,x,z)
          const y = p.y + h + .054*Math.sin(x*1.1 + z*.87)
          const tip = p === run[start] ? run[start+1] : p === run[end] ? run[end-1] : p
          const tx = x - sign*p.nx*taper + .39*(tip.x-p.x)
          const tz = z - sign*p.nz*taper + .39*(tip.z-p.z)
          return { x,z,tx,tz,sign,p,y,groundY }
        }
        let u = rand()
        for (let i = start; i < end;) {
          const j = nextSection(run,i,end,9,.098)
          const a = run[i], b = run[j], len = Math.hypot(b.x-a.x,b.z-a.z)
          const v = u + len/2.56
          if (len < .001) { i = j; continue }
          const af = profile(a,true), ab = profile(a,false)
          const bf = profile(b,true), bb = profile(b,false)
          function wall(l: typeof af, r: typeof af, end: number) {
            for (const q of [l,r]) {
              const {x,z,sign,p,y,groundY} = q
              // Share normals across the join between side and end.
              const corner = p === run[start] ? -1 : p === run[end] ? 1 : 0
              const nx = sign*p.nx + corner*(b.x-a.x)/len
              const nz = sign*p.nz + corner*(b.z-a.z)/len
              const coord = q === l ? u : end ? u+width/2.36 : v
              vertex(x,groundY-.18,z,nx,.11,nz,coord,996,.31)
              vertex(q.tx,y+.126,q.tz,nx,1.21,nz,coord,454,1.06)
            }
            quad()
          }
          wall(af,bf,0)
          wall(ab,bb,0)
          if (i === start) wall(af,ab,-1)
          if (j === end) wall(bf,bb,1)
          // Join the lid to the tapered sides just under their tips.
          for (const {x,z,tx,tz,p,y,groundY,sign} of [af,ab,bf,bb]) {
            const blend = .135/(y+.126-groundY+.18)
            vertex(tx+(x-tx)*blend,y,tz+(z-tz)*blend,sign*p.nx*.61,1,sign*p.nz*.61,p === a ? u : v,708+sign*141,.98)
          }
          quad()
          i = j
          u = v
        }
      }
      start = end+1
    }
  }
  // Tufts against residential walls. Keep both fans inside the strip
  // checked for clear pavement, paths, driveway entries and roof edges.
  // Prefer one accent per short garden, with room for its tips either side.
  const candidates = []
  const { x0, z0, cols } = world.field.info
  const saved = seed
  for (const run of runs) {
    let best
    for (let i=1; i<run.length-1; i++) {
      const p = run[i]
      const k = 4*(Math.round((p.z-z0)*2)*cols*2 + Math.round((p.x-x0)*2))
      const wall = distances[k+1]/16
      if (wall>6 || !p.bed || p.hedge && run[i-1].hedge && run[i+1].hedge) continue
      const score = Math.abs(3.1-wall) + rand()*1.7
      if (!best || best.score>score) best = {p,score}
    }
    if (best) candidates.push(best)
  }
  for (const {p} of candidates.sort((a,b)=>a.score-b.score).slice(0,94)) {
    const radius = .21+.17*rand(), length = .35+.31*rand()
    const angle = Math.atan2(p.nz,p.nx)+.54+rand()*.45
    const base = p.hedge ? .14 : .43
    const flower = rand()<.57
    tint.setRGB(.86+.36*rand(),.91+.2*rand(),.91+.3*rand())
    for (let j=0; j<2; j++) {
      const a = angle+j*1.52, u = rand(), row = flower && !j ? 224 : 0
      for (const sign of [-1,1]) {
        const dx = Math.cos(a)*sign, dz = Math.sin(a)*sign
        const x = p.x+p.nx*base, z = p.z+p.nz*base
        const footX = x+dx*radius*.49, footZ = z+dz*radius*.49
        const y = meshHeight(ground,world.field,footX,footZ)
        const s = u+sign*.21
        vertex(footX,y-.05,footZ,dx,.8,dz,s,205+row,.32)
        vertex(x+dx*radius,y+length*(.66+.44*rand()),z+dz*radius,dx,1.3,dz,s,14+row,1.28)
      }
      quad()
    }
  }
  // Centres of small green patches in the aerial survey. Each has a
  // clear 1 m square beyond the verge, away from walks and driveways.
  const beds = [
    [24.5,269],[225,25],[120,-95.5],[205,-132.5],[144,-5],[136.5,-93],
    [261.5,-61.5],[45.5,217],[179.5,-11],[98,-152],[284,-58],[142.5,-59],
    [182,-7],[126,-111.5],[75.5,-135],[59.5,181.5]
  ]
  function perennial(x: number, z: number, radius: number, count: number) {
    // Project the same crown onto the half-metre contact grid. Only
    // change the lighting texture, never the driving or clearance fields.
    const u = (x-x0)*2, v = (z-z0)*2
    const spread = .55+.72*radius
    for (let j=Math.max(0,Math.ceil(v-2)); j<=v+2 && j<world.field.info.rows*2; j++) {
      for (let i=Math.max(0,Math.ceil(u-2)); i<=u+2 && i<cols*2; i++) {
        const k = 4*(j*2*cols+i)
        if (distances[k]<118 || distances[k+2]<94 || distances[k+3]<94 || frontage[k/2+1]>44) continue
        if ([-1,0,1].some(c => [-1,0,1].some(r => frontage[k/2+1+2*c+4*cols*r]>119))) continue
        const d = .5*Math.hypot(u-i,v-j)
        const shade = 1-THREE.MathUtils.smoothstep(d,.12,spread)
        contact[k+3] = Math.max(contact[k+3],Math.round(255*shade))
      }
    }
    const start = rand()*Math.PI*2, type = Math.floor(rand()*4)
    const height = radius*(1.12+.54*rand())
    for (let i=0; i<count; i++) {
      const angle = start+i*2.4, dx = Math.cos(angle), dz = Math.sin(angle)
      const reach = i===0 ? 0 : radius*(.35+.38*rand())
      const rise = (height-.65*reach)*(.83+.27*rand())
      const width = radius*(.4+.22*rand())
      tint.setRGB(.86+.26*rand(),.88+.23*rand(),.8+.32*rand())
      for (const sign of [-1,1]) {
        const u = (type+.5+sign*.49)/4
        const a = x+dx*reach*.17-sign*dz*width*.77
        const b = z+dz*reach*.17+sign*dx*width*.77
        const y = meshHeight(ground,world.field,a,b)
        vertex(a,y-.102,b,dx,.28,dz,u,-4,.37)
        vertex(x+dx*reach-sign*dz*width,y+rise*(.92+.16*rand()),z+dz*reach+sign*dx*width,
          dx-sign*dz*.4,.92,dz+sign*dx*.4,u,-248,1.26)
      }
      quad()
    }
  }
  // Follow the nearby garden wall, spilling a few lower plants toward
  // its base. Avoid pushing even the small clumps into access passages.
  const {z0: north, x0: west, rows} = world.field.info
  const maskAt = (x: number,z: number) => {
    const row = Math.round((z-north)*2), col = Math.round((x-west)*2)
    if (row<0 || row>=rows*2 || col<0 || col>=cols*2) return -1
    return 4*(row*cols*2+col)
  }
  for (const [x,z] of beds) {
    if (maskAt(x,z) < 0) continue
    let toward = 0, nearest = Infinity
    for (let i=0; i<16; i++) {
      const t = i*Math.PI/8
      const k = maskAt(x+1.5*Math.cos(t),z+1.5*Math.sin(t))
      if (k>=0 && distances[k+1]<nearest) {
        nearest = distances[k+1]
        toward = t
      }
    }
    const dx=Math.cos(toward), dz=Math.sin(toward)
    perennial(x,z,.42+.14*rand(),5)
    for (const side of [-1,1,0]) {
      const along = side*(.55+.24*rand())
      const inward = side ? rand()*.44-.12 : .52+.2*rand()
      const a = x+dx*inward-dz*along, b = z+dz*inward+dx*along
      const k=maskAt(a,b)
      if (k<0 || distances[k]<120 || distances[k+1]<19 || distances[k+2]<100 ||
          distances[k+3]<100 || frontage[k/2+1]>20) continue
      if ([-1,0,1].some(c => [-1,0,1].some(r => frontage[k/2+1+2*c+4*cols*r]>44))) continue
      perennial(a,b,side ? .29+.13*rand() : .21+.12*rand(),side ? 3 : 2)
    }
  }

  // Prefer spaced, leafy openings away from the long trimmed hedges.
  const openings = []
  for (const run of runs) {
    for (let i=1; i<run.length-1; i++) {
      const p=run[i]
      if (!p.bed || p.hedge || !run[i-1].bed || !run[i+1].bed) continue
      const k=4*(Math.round((p.z-z0)*2)*cols*2+Math.round((p.x-x0)*2))
      const wall=distances[k+1]/16
      if (wall<8) openings.push({p,score:wall+rand()*2})
    }
  }
  for (const {p} of openings.sort((a,b)=>a.score-b.score)) {
    if (beds.length>=40) break
    const x=p.x+p.nx*.59, z=p.z+p.nz*.59
    if (beds.some(([a,b])=>Math.hypot(x-a,z-b)<4)) continue
    perennial(x,z,.32+.1*rand(),4)
    beds.push([x,z])
  }
  // Reuse the two cutout rows in the existing atlas. Independent
  // cross-sections break up the silhouette at low viewing angles.
  seed = 89411
  for (const [x,z] of lawns) {
    const angle = rand()*Math.PI, height = .19+.24*rand()
    tint.setRGB(.78+.36*rand(),.84+.24*rand(),.79+.29*rand())
    for (let i=0; i<2; i++) {
      const t=angle+1.47*i, u=rand(), radius=.28+.13*rand()
      const row = !i && rand()<.14 ? 224 : 0
      for (const sign of [-1,1]) {
        const dx=sign*Math.cos(t), dz=sign*Math.sin(t)
        const a=x+dx*radius, b=z+dz*radius
        const base=meshHeight(ground,world.field,a,b)
        vertex(a,base-.047,b,dx,.9,dz,u+sign*.21,205+row,.42)
        vertex(a,base+height*(.73+.39*rand()),b,dx,1.4,dz,u+sign*.21,14+row,1.15)
      }
      quad()
    }
  }
  seed = saved
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3))
  geo.setAttribute('color',new THREE.Float32BufferAttribute(color,3))
  geo.setAttribute('normal',new THREE.Float32BufferAttribute(normal,3))
  geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2))
  geo.setIndex(index)
  const mat = new THREE.MeshLambertMaterial({
    map: leaves(rand), vertexColors:true, alphaTest:.4, alphaToCoverage:true, side:THREE.DoubleSide
  })
  mat.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <lights_lambert_pars_fragment>', THREE.ShaderChunk.lights_lambert_pars_fragment.replace(
        'vec3 irradiance = dotNL * directLight.color;', `
        float light = dot(geometryNormal,directLight.direction);
        vec3 wrapped = vec3(max(0.,(light+.23)/1.23));
        vec3 irradiance = (wrapped+vec3(.31,.28,.13)*max(0.,-light))*directLight.color;`))
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal *= faceDirection;')
      .replace('#include <alphatest_fragment>', `
        vec3 axis = normalize(cross(dFdx(vViewPosition),dFdy(vViewPosition)));
        float facing = abs(dot(normalize(vViewPosition),axis));
        if (vMapUv.y > .448) diffuseColor.a *= smoothstep(.02,.31,facing);
        #include <alphatest_fragment>
      `)
      .replace('#include <map_fragment>', `
        #include <map_fragment>
        diffuseColor.rgb /= max(diffuseColor.a, .65);
        // Long hedges repeat the same 2.56 m strip. Crossfade a second
        // leaf scale through irregular pockets of older, cooler growth.
        // Keep the cutout unchanged so its shadow still matches the tips.
        vec2 du = dFdx(vMapUv), dv = dFdy(vMapUv);
        if (vMapUv.y < .448) {
          float u = vMapUv.x, h = vMapUv.y*1.25;
          // The tint ratio is constant along each run, even at the dark base.
          float phase = 7.*vColor.r/max(.001,vColor.g);
          float drift = sin(3.47*u+phase+2.6*h);
          float flush = .5+.27*drift+.23*sin(8.63*u-4.1*h-2.*phase);
          vec2 offset = vec2(1.24*u+.086*drift+phase,.27+.745*(h-.29)+.025*drift);
          vec2 scale = vec2(1.24,.745);
          vec3 spray = textureGrad(map,offset*vec2(1.,.8),du*scale,dv*scale).rgb;
          // Reduce washout at equal weights by restoring some contrast
          // around the atlas midtone. A single scale keeps its own detail.
          float blend = smoothstep(.16,.76,flush);
          vec3 foliage = mix(diffuseColor.rgb,spray,blend);
          vec3 mid = vec3(.057,.092,.032);
          diffuseColor.rgb = max(vec3(0.),foliage+blend*(1.-blend)*(foliage-mid));
          diffuseColor.rgb *= mix(vec3(.56,.76,.98),vec3(1.39,1.22,.91),flush);
        }`)
  }
  const mesh = new THREE.Mesh(geo,mat)
  mesh.name = 'Garden hedges and grassy verges'
  mesh.castShadow = mesh.receiveShadow = true
  return mesh
}
