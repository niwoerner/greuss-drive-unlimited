import type { World } from './scene.ts'
import type { Car } from './sim/car.ts'

// Render the local road network once. Rotate a small crop under the arrow,
// keeping the car fixed below centre so the next junction stays visible.
export function driveHud(world: World, time: string) {
  const panel = document.createElement('aside')
  panel.className = 'drive-hud'
  panel.innerHTML = `
    <div class="guide">WASD / ↑←↓→ &nbsp; Space brake &nbsp; C camera &nbsp; R reset &nbsp; M map &nbsp; T <span></span> &nbsp; <span>G sound off</span> &nbsp; H hide</div>
    <canvas width="336" height="336" aria-label="Roads ahead"></canvas>
    <div class="cluster">
      <div class="rev"><div></div></div>
      <div class="dials"><b></b><strong>0</strong><small>km/h</small></div>
    </div>`
  document.body.append(panel)
  const [clock,audio] = panel.querySelectorAll('span')
  clock.textContent = time
  const speed = panel.querySelector('strong')!, gear = panel.querySelector('b')!
  const rev = panel.querySelector<HTMLElement>('.rev div')!
  const map = panel.querySelector('canvas')!.getContext('2d')!
  const { cols, rows, x0, z0 } = world.field.info
  const atlas = document.createElement('canvas')
  atlas.width = cols*2
  atlas.height = rows*2
  const ctx = atlas.getContext('2d')!
  ctx.setTransform(2,0,0,2,1-2*x0,1-2*z0)
  ctx.drawImage(world.orthophoto.image as HTMLImageElement,x0-.5,z0-.5,cols,rows)
  ctx.fillStyle = '#0a1a22b8'
  ctx.fillRect(x0-.5,z0-.5,cols,rows)
  ctx.lineJoin = ctx.lineCap = 'round'
  for (const minor of [true,false]) {
    const path = new Path2D()
    for (const road of world.roads) {
      if (['path','footway','steps','cycleway'].includes(road.highway)) continue
      if (minor !== ['track','service'].includes(road.highway)) continue
      path.moveTo(road.points[0][0],road.points[0][2])
      for (const [x,,z] of road.points) path.lineTo(x,z)
    }
    ctx.lineWidth = minor ? 2.2 : 4.5
    ctx.strokeStyle = minor ? '#a7b5b6' : '#f8f6ea'
    ctx.stroke(path)
  }
  function update(car: Car, data: { gear: string, rpm: number }) {
    speed.textContent = Math.round(Math.hypot(car.u,car.v)*3.6).toString()
    gear.textContent = data.gear
    rev.style.transform = 'scaleX('+data.rpm/7200+')'
    rev.style.background = data.rpm > 6000 ? '#ff704b' : '#f9c565'
    map.setTransform(1,0,0,1,0,0)
    map.fillStyle = '#101922'
    map.fillRect(0,0,336,336)
    map.translate(168,196)
    map.save()
    map.rotate(-car.heading)
    map.drawImage(atlas,2*(x0-car.x)-1,2*(z0-car.z)-1)
    map.restore()
    map.beginPath()
    map.moveTo(0,-23)
    map.lineTo(16,16)
    map.lineTo(0,10)
    map.lineTo(-16,16)
    map.closePath()
    map.fillStyle = '#ff9340'
    map.strokeStyle = 'white'
    map.lineWidth = 4
    map.fill()
    map.stroke()
  }
  return { panel, clock, audio, update }
}
