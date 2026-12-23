import { expect,test } from 'bun:test'
import { DirectionalLight, Vector3 } from 'three'
import { followSun } from '../src/shadowGrid.ts'

test('fixed buildings stay on the same shadow texels over a moving chase', () => {
  const light = new DirectionalLight()
  const camera = light.shadow.camera
  Object.assign(camera,{left:-105,right:105,bottom:-105,top:105,near:250,far:750})
  camera.updateProjectionMatrix()
  light.shadow.mapSize.set(3072,3072)
  const wall = new Vector3(22,5,-34)
  for (const dir of [new Vector3(.3,.9,.13).normalize(),new Vector3(-1,.03,.13).normalize()]) {
    const initial = new Vector3()
    let max = 0
    for (let i=0;i<120;i++) {
      const focus = new Vector3(20+i*.137,3+.01*i,-30+Math.sin(i*.05))
      followSun(light,dir,focus)
      light.target.updateMatrixWorld()
      light.updateMatrixWorld()
      light.shadow.updateMatrices(light)
      const pixel = wall.clone().project(camera).multiplyScalar(1536)
      if (!i) initial.copy(pixel)
      pixel.sub(initial)
      max = Math.max(max,Math.abs(pixel.x-Math.round(pixel.x)),Math.abs(pixel.y-Math.round(pixel.y)))
    }
    expect(max).toBeLessThan(1e-6)
  }
})
