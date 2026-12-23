import * as THREE from 'three'
import type { Car } from './sim/car.ts'

// The clear lenses share the metal batch with the wheels. Mask only the actual
// emitters in each existing material, leaving the indicators and reflectors dark.
export function createLamps(mesh: THREE.Group) {
  const { brakeStart, guideStart, guideEnd, centreStart, reverseStart, reverseEnd, socketStart, beamStart, beamEnd, pilotEnd } = mesh.userData.lenses
  function circuit(name: string, light: THREE.Vector3) {
    const part = mesh.getObjectByName(name) as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>
    const mask = new Float32Array(part.geometry.getAttribute('position').count)
    part.geometry.setAttribute('lens', new THREE.BufferAttribute(mask, 1))
    const emission = { value: new THREE.Vector3() }
    // A negative mask selects the headlamp circuit on the metal batch.
    const headlights = { value: new THREE.Vector3() }
    part.material.onBeforeCompile = shader => {
      shader.uniforms.lampEmission = emission
      shader.uniforms.headlights = headlights
      shader.vertexShader = 'attribute float lens; varying float vLens;\n' + shader.vertexShader.replace(
        '#include <begin_vertex>', '#include <begin_vertex>\n vLens = lens;')
      shader.fragmentShader = 'uniform vec3 lampEmission, headlights; varying float vLens;\n' + shader.fragmentShader.replace(
        '#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += max(vLens,0.) * lampEmission + max(-vLens,0.) * headlights;')
    }
    part.material.needsUpdate = true
    return { mask, headlights: headlights.value, set: (level: number) => emission.value.copy(light).multiplyScalar(level) }
  }
  const brake = circuit('lamp', new THREE.Vector3(3.2, .035, .012))
  brake.mask.fill(.32, brakeStart, guideStart)
  brake.mask.fill(1, guideStart, guideEnd)
  brake.mask.fill(1, centreStart)
  const metal = circuit('metal', new THREE.Vector3(2.4, 2.6, 2.8))
  metal.mask.fill(1, reverseStart, reverseEnd)
  metal.mask.fill(-.066, socketStart, beamStart)
  metal.mask.fill(-1, beamStart, beamEnd)
  metal.mask.fill(-.24, beamEnd, pilotEnd)

  return (car: Car, braking: boolean, elevation: number) => {
    const dusk = 1 - THREE.MathUtils.smoothstep(elevation, -.02, .115)
    brake.set(braking ? 1 : .15 * dusk)
    metal.headlights.set(5.1, 4.65, 3.74).multiplyScalar(dusk)
    metal.set(Number(car.u < -.1))
  }
}
