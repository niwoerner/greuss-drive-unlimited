import * as THREE from 'three'

// One shadow-casting lamp represents both low beams. Its projected intensity
// pattern has a soft cut-off, with a higher shoulder on the right-hand verge.
export function lowBeams(scene: THREE.Scene, car: THREE.Group) {
  const size = 128
  const pixels = new Uint8Array(size*size*4)
  for (let j=0; j<size; j++) for (let i=0; i<size; i++) {
    const x = (2*i+1)/size-1, y = (2*j+1)/size-1
    const cut = .018 + .055*THREE.MathUtils.smoothstep(x,.015,.25)
    const horizontal = Math.exp(-2.2*x*x)
    const vertical = .08*Math.exp(-11*(y+.05)**2) + .92*Math.exp(-320*(y+.018)**2)
    const brightness = horizontal*vertical*(1-.98*THREE.MathUtils.smoothstep(y,cut-.028,cut+.02))
    const offset = (j*size+i)*4
    pixels.fill(Math.round(255*brightness),offset,offset+3)
    pixels[offset+3] = 255
  }
  const lens = new THREE.DataTexture(pixels,size,size)
  lens.magFilter = lens.minFilter = THREE.LinearFilter
  lens.needsUpdate = true
  const beam = new THREE.SpotLight(0xfff4dc, 0, 64, .72, .46, 2)
  beam.map = lens
  beam.castShadow = true
  beam.shadow.mapSize.set(512,512)
  beam.shadow.camera.near = .14
  beam.shadow.bias = -.00012
  beam.shadow.normalBias = .025
  beam.visible = false
  scene.add(beam, beam.target)
  return (elevation: number) => {
    const amount = 1 - THREE.MathUtils.smoothstep(elevation, -.02, .115)
    beam.visible = amount > 0
    if (!beam.visible) return
    beam.intensity = 1300 * amount
    beam.position.set(0,.63,-2.16).applyQuaternion(car.quaternion).add(car.position)
    beam.target.position.set(0,.16,-22).applyQuaternion(car.quaternion).add(car.position)
    beam.shadow.needsUpdate = true
  }
}
