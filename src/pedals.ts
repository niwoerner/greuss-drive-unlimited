// Preview controls only. Ease out reverse drive over the last 1/3 m/s,
// then brake in proportion to overspeed on a descent. A full brake
// pulse would drop nearly 1 m/s in a single 100 ms preview frame.
export function previewPedals(u: number, forward: boolean, reverse: boolean, braking: boolean) {
  if (braking) return { throttle: 0, brake: 1 }
  const margin = u + 4.9
  const throttle = forward ? 1 : reverse ? -Math.min(1 / 3, Math.max(0, margin)) : 0
  return { throttle, brake: Math.min(1, Math.max(0, -.9 * margin)) }
}
