import courses from './water.json'

// The service lane west of Raiffeisenstraße is across the open Ziegelbach.
// DOP20 shows no crossing on this segment. Reject only inferred parking
// access, before it creates paving, a dropped kerb or extra tyre grip.
const reach = courses.find(c => c.id === 579886555)!.points
const [ax, az] = reach[1], [bx, bz] = reach[2]
export function crossesBrook(x: number, z: number, endX: number, endZ: number) {
  const dx = bx-ax, dz = bz-az, u = endX-x, v = endZ-z
  const det = dx*v-dz*u
  if (det === 0) return false
  const along = ((x-ax)*v-(z-az)*u)/det
  const across = ((x-ax)*dz-(z-az)*dx)/det
  return along >= 0 && along <= 1 && across >= 0 && across <= 1
}
