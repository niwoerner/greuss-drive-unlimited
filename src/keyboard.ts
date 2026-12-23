// A/D often overlap when changing direction. Honour the newest held key
// immediately, then resume the previous direction if it is still down.
export function drivingKeys() {
  const keys = new Set<string>()
  let reverseDelay = 0
  return {
    press(code: string) { keys.add(code) },
    release(code: string) {
      const changed = keys.delete(code)
      if (!keys.has('KeyS') && !keys.has('ArrowDown')) reverseDelay = 0
      return changed
    },
    clear() {
      keys.clear()
      reverseDelay = 0
    },
    read(speed: number, dt: number) {
      const forward = keys.has('KeyW') || keys.has('ArrowUp')
      const reverse = keys.has('KeyS') || keys.has('ArrowDown')
      let steer = 0
      for (const code of keys) {
        if (code === 'KeyD' || code === 'ArrowRight') steer = 1
        if (code === 'KeyA' || code === 'ArrowLeft') steer = -1
      }
      // Give S a distinct stop before engaging reverse. Tapping S again
      // from rest still backs up immediately.
      if (reverse && speed > .1) reverseDelay = .3
      const hold = keys.has('Space') || (forward && reverse) || reverseDelay > 0
      if (speed <= .1) reverseDelay = Math.max(0, reverseDelay - dt - 1e-12)
      const braking = hold || (forward && speed < -.1)
      return { forward, reverse, steer, braking, accelerating: (forward || reverse) && !hold }
    }
  }
}
