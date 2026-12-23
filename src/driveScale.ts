// Judge sustained motion, ignoring the first few frames and isolated stalls.
// The DOM instruments stay at native resolution. Restore detail when parked.
export function driveScale() {
  let level = 0, frames = 0, elapsed = 0, parked = 0
  const scales = [1, .88, .76, .68]
  return (dt: number, moving: boolean, reset = false) => {
    if (reset) {
      level = frames = elapsed = parked = 0
      return 1
    }
    if (!moving) {
      parked += dt
      if (parked > .36) level = 0
      frames = elapsed = 0
    } else {
      parked = 0
      if (dt > 0) {
        frames++
        elapsed += Math.min(dt, .065)
      }
      if (frames >= 12 && elapsed >= (level ? .85 : .45)) {
        const mean = elapsed / frames
        if (mean > .025) level = Math.min(level + 1, scales.length - 1)
        else if (mean < .018) level = Math.max(level - 1, 0)
        frames = elapsed = 0
      }
    }
    return scales[level]
  }
}
