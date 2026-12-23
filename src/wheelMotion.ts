import * as THREE from 'three'
import { tyreTravel } from './ride.ts'
import { wheelAxles } from './coupe.ts'
import type { Car } from './sim/car.ts'

// The coupé combines trim and metal across all four wheels and the body.
// Keep the original buffers for absolute rotations, avoiding cumulative drift.
export function createWheelMotion(carMesh: THREE.Group, ground: (x: number,z: number) => number) {
  const wheels = wheelAxles.flatMap(({ z, face, width, radius }) => [-1, 1].map(side => ({
    hub: new THREE.Vector3(side * (face - width / 2), radius, z),
    rotation: new THREE.Quaternion(),
    lift: 0, spin: 0
  })))
  const batches = carMesh.children.flatMap(mesh => {
    if (!(mesh instanceof THREE.Mesh)) return []
    const geometry: THREE.BufferGeometry = mesh.geometry
    const start: number | undefined = geometry.userData.wheelStart
    if (start === undefined) return []
    const position = geometry.getAttribute('position') as THREE.BufferAttribute
    const normal = geometry.getAttribute('normal') as THREE.BufferAttribute
    const hubs = Array.from({ length: position.count - start }, (_, i) => {
      const axle = position.getZ(i + start) < 0 ? 0 : 2
      return wheels[axle + Number(position.getX(i + start) > 0)]
    })
    return [{
      start, position, normal, hubs,
      restPosition: position.array.slice(3 * start),
      restNormal: normal.array.slice(3 * start)
    }]
  })

  const wheelbase = wheelAxles[1].z - wheelAxles[0].z
  const euler = new THREE.Euler(), vertex = new THREE.Vector3()
  let previousTick = -1
  return (car: Car, dt: number) => {
    const reset = car.ticks === 0 || car.ticks < previousTick
    previousTick = car.ticks
    carMesh.updateMatrix()
    const curvature = Math.tan(car.delta) / wheelbase
    for (const wheel of wheels) {
      const { x, y: radius, z } = wheel.hub
      wheel.lift = tyreTravel(carMesh.matrix,x,z,ground)
      // Ackermann steering. Project the velocity at this hub onto its rolling
      // direction, so the outside wheels cover more ground and reverse unwinds.
      const steer = z < 0 ? Math.atan2(wheelbase * curvature, 1 - x * curvature) : 0
      const speed = (car.u - x * car.r) * Math.cos(steer) + (car.v - z * car.r) * Math.sin(steer)
      wheel.spin = reset ? 0 : (wheel.spin - speed * dt / radius) % (2 * Math.PI)
      wheel.rotation.setFromEuler(euler.set(wheel.spin, -steer, 0, 'YXZ'))
    }
    for (const { start, position, normal, restPosition, restNormal, hubs } of batches) {
      for (let i = 0; i < hubs.length; i++) {
        const { hub, rotation, lift } = hubs[i]
        vertex.fromArray(restPosition, 3 * i).sub(hub).applyQuaternion(rotation).add(hub)
        // Keep tyre contacts on the road as the sprung body pitches and rolls.
        position.setXYZ(start + i, vertex.x, vertex.y + lift, vertex.z)
        vertex.fromArray(restNormal, 3 * i).applyQuaternion(rotation)
        normal.setXYZ(start + i, vertex.x, vertex.y, vertex.z)
      }
      for (const attr of [position, normal]) {
        attr.clearUpdateRanges()
        attr.addUpdateRange(3 * start, 3 * hubs.length)
        attr.needsUpdate = true
      }
    }
  }
}
