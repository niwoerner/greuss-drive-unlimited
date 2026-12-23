import { Vector3, type DirectionalLight } from 'three'

const horizontal = new Vector3(), vertical = new Vector3()

// Keep stationary walls and branches on the same shadow texels while the
// chase camera moves. LightShadow looks down -Z at its target, with Y up.
export function followSun(light: DirectionalLight, direction: Vector3, focus: Vector3) {
  const { camera, mapSize } = light.shadow
  const centre = light.target.position.copy(focus)
  horizontal.crossVectors(camera.up,direction).normalize()
  vertical.crossVectors(direction,horizontal).normalize()
  const dx = (camera.right-camera.left)/mapSize.x
  const dy = (camera.top-camera.bottom)/mapSize.y
  const x = focus.dot(horizontal), y = focus.dot(vertical)
  centre.addScaledVector(horizontal,Math.round(x/dx)*dx-x)
  centre.addScaledVector(vertical,Math.round(y/dy)*dy-y)
  light.position.copy(centre).addScaledVector(direction,500)
}
