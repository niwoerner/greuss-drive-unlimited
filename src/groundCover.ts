import * as THREE from 'three'

// Two additional tiles in the existing cutout atlas. A rooted fan of bent
// grass and seed heads for the verge, broad leaves and lavender in the beds.
export function paintGroundCover(ctx: CanvasRenderingContext2D) {
  let seed = 57631
  const rand = () => (seed = seed*16807%2147483647)/2147483647
  for (const flowers of [false,true]) {
    ctx.save()
    ctx.translate(512, flowers ? 256 : 0)
    ctx.beginPath()
    ctx.rect(4,4,248,252)
    ctx.clip()
    for (let i=0; i<72; i++) {
      const dx = (rand()-.5)*223, x = 128+dx
      const root = 128+dx*.17+27*(rand()-.5)
      const stalk = i%11 === 0 && Math.abs(dx)<84
      const y = stalk ? 26+rand()*65 : 56+rand()*91+Math.abs(dx)*.54
      const bend = y - Math.abs(dx)*.66
      const sun = rand()*20
      const width = stalk ? 1.8 : flowers ? 6+rand()*10 : 1.8+rand()*3.8
      const color = ctx.createLinearGradient(0,256,0,Math.max(y,32))
      color.addColorStop(0,'#262d19')
      color.addColorStop(.52,`hsl(${flowers?94:77} 32% ${23+sun}%)`)
      color.addColorStop(1,`hsl(${flowers?85:63} 41% ${45+sun}%)`)
      ctx.fillStyle = color
      ctx.beginPath()
      ctx.moveTo(root-2,256)
      ctx.quadraticCurveTo(128+dx*.5-width,bend,x,y)
      ctx.quadraticCurveTo(128+dx*.5+width,bend+6,root+3,256)
      ctx.fill()
      if (!stalk) continue
      for (let j=0;j<12;j++) {
        const a = j%2===0 ? -1 : 1
        ctx.fillStyle = flowers ? ['#83639b','#af91ca','#e0c3f4'][j%3] : '#b59958'
        ctx.beginPath()
        ctx.ellipse(x + a*3 + dx*.009*j,y + j*2.7-5,flowers?4.8:2,5.3,a*.5,0,2*Math.PI)
        ctx.fill()
      }
    }
    ctx.restore()
  }
}

export function groundCover(gardens: number[][], ground: (x: number,z: number) => number,
                            points: number[], colors: number[], normals: number[], uv: number[], indices: number[]) {
  let seed = 831
  const rand = () => (seed = seed*16807%2147483647)/2147483647
  const roots: number[][] = []
  function fan(x: number,z: number,y: number,height: number,flowers: boolean) {
    const angle = rand()*Math.PI
    const tint = new THREE.Color().setRGB(.81+.37*rand(),.91+.2*rand(),.76+.47*rand())
    for (let i=0; i<2; i++) {
      const a = angle + i*1.52
      const dx = Math.cos(a), dz = Math.sin(a)
      const h = height*(1.-i*.24)
      const start = points.length/3, v = flowers && i===0 ? 0 : .5
      for (const up of [0,1]) for (const sign of [-1,1]) {
        const width = h*((up ? .57 : .41)*sign + up*.23*Math.sin(5*a))
        points.push(x+width*dx-up*.12*h*dz,y+up*h,z+width*dz+up*.12*h*dx)
        normals.push(sign*dx*.6,.8,sign*dz*.6)
        const exposure = up ? 1.05 : .53
        colors.push(tint.r*exposure,tint.g*exposure,tint.b*exposure)
        uv.push(sign<0 ? 2/3 : 1,v+.5*up)
      }
      indices.push(start,start+1,start+2,start+2,start+1,start+3)
    }
  }
  // Follow the same two bank edges as the clipped blades. Windrows get
  // longer on the inside of a bend and thin to isolated clumps at the ends.
  for (let i=0;i<154;i++) {
    const t = rand(), offset = .11+.53*rand()**2
    const x = i<89 ? 8.2+10*t : 26.15+.26*(-27.2+7.2*t)-offset
    const z = i<89 ? -21.43-.362*x+offset : -27.2+7.2*t
    const h = (.21+.24*rand())*(.73+.27*Math.sin(18*t+x))
    fan(x,z,ground(x,z)-.028,h,false)
    roots.push([x,z,h])
  }
  // Keep the taller species inside the stone lip and seat each root
  // against the same inclined soil plane used for the planter masonry.
  for (const [ax,az,bx,bz,,height,,,bloom] of gardens) {
    const length = Math.hypot(bx-ax,bz-az), n = Math.ceil(2.4*length)
    const y = ground(ax,az), rise = ground(bx,bz)-y
    for (let i=0;i<n;i++) {
      const t = .08+.84*(i+rand())/n
      const x = ax+(bx-ax)*t-(bz-az)*.245/length
      const z = az+(bz-az)*t+(bx-ax)*.245/length
      fan(x,z,y+rise*t+height-.086,.35+.27*rand(),bloom!==0 && i%3!==1)
    }
  }
  for (let i=0;i<24;i++) {
    const r = .37+.13*rand(), a = i*2.4
    const x = 11.6+Math.cos(a)*r, z = -35.1+Math.sin(a)*r
    fan(x,z,ground(x,z)-.025,.27+.19*rand(),i%3===0)
  }
  return roots
}
