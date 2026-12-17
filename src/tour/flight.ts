import type { Camera, TourData } from '../mapper/project'
import { walkArea, walkClear, walkObstacles } from '../mapper/navigation'
import { clamp } from '../mapper/room'

type Track = { duration: number; sample(t: number): Camera }
const mix = (a: number, b: number, t: number) => a + (b - a) * t
const ease = (x: number) => {
  const u = clamp(x, 0, 1)
  return u * u * (3 - 2 * u)
}

// Bake the gimbal once so scrubbing backwards and rendering offline give identical views.
// Work in continuous angles: crossing north must not spin the lens through a full circle.
export function flight(track: Track, data: TourData): Track {
  const count = Math.ceil(track.duration * 30)
  const step = track.duration / count
  const frames = Array.from({ length: count + 1 }, (_, i) => ({ ...track.sample(i * step) }))
  const obstacles = walkObstacles(data)
  for (let i = 0; i <= count; i++) {
    const p = frames[i]
    if (i) p.heading += 360 * Math.round((frames[i - 1].heading - p.heading) / 360)
    const area = walkArea(data.layout, p)
    const depth = area === '방 3' ? p.x - data.layout.west3 : area === '방 2' ? p.x - data.layout.west2 : 0
    const rise = ease(depth / 5)
    const launch = ease((i * step) / 3)
    // Climb through a turnaround, then drift back down on the return leg.
    const lift = rise * (0.5 + 0.5 * Math.cos(((p.heading - 250) * Math.PI) / 180))
    p.height = mix(p.height, 1.33 + 0.49 * rise + 0.29 * lift, launch)
    const across = Math.sin(((p.heading - 90) * Math.PI) / 180)
    p.pitch = mix(p.pitch, -4 - 7 * rise - 6 * lift - 11 * rise * across * across, launch)
    p.hfov = mix(p.hfov, 82 + 6 * rise, launch)
  }
  // A symmetric raised cosine anticipates bends. Taper the window at the ends
  // to retain the exact opening composition and final sightline.
  function smooth(key: 'heading' | 'pitch' | 'height' | 'hfov' | 'x' | 'y', i: number, seconds: number) {
    const radius = Math.min(seconds / step, i, count - i)
    if (radius <= 1) return frames[i][key]
    let total = 0,
      weight = 0
    for (let j = -Math.floor(radius); j <= radius; j++) {
      const w = 1 + Math.cos((Math.PI * j) / radius)
      total += w * frames[i + j][key]
      weight += w
    }
    return total / weight
  }
  // Allow a longer glide at the far end of A. Scale the entire curve down
  // together if a custom floor plan puts an obstacle inside a bend.
  let radius = 0.85
  let path = frames
  while (radius > 0.1) {
    const curve = frames.map((p, i) => {
      const room = walkArea(data.layout, p)
      const span = room === '방 3' ? radius * (1 + 3 * ease((p.x - data.layout.west3 - 3) / 4)) : radius
      return { ...p, x: smooth('x', i, span), y: smooth('y', i, span) }
    })
    if (curve.every((p) => walkClear(p, obstacles))) {
      path = curve
      break
    }
    radius /= 2
  }
  const poses = path.map((p, i) => ({
    ...p,
    heading: smooth('heading', i, 2.9),
    pitch: smooth('pitch', i, 2),
    height: smooth('height', i, 2),
    hfov: smooth('hfov', i, 2),
  }))
  // Spend extra time turning instead of whipping the camera around at walking speed.
  const times = [0]
  for (let i = 1; i <= count; i++) {
    const angle = Math.abs(poses[i].heading - poses[i - 1].heading)
    times.push(times[i - 1] + Math.hypot(step, angle / 42))
  }
  const brake = Math.min(1.4, times[count] / 3)
  const duration = times[count] + brake / 2
  return {
    duration,
    sample(t) {
      const remaining = Math.max(0, duration - t)
      if (remaining < brake) t = times[count] - (remaining * remaining) / (2 * brake)
      let lo = 0,
        hi = count
      while (hi - lo > 1) {
        const mid = (lo + hi) >> 1
        if (times[mid] <= t) lo = mid
        else hi = mid
      }
      const u = clamp((t - times[lo]) / (times[hi] - times[lo]), 0, 1)
      const a = poses[lo],
        b = poses[hi]
      return {
        ...a,
        x: mix(a.x, b.x, u),
        y: mix(a.y, b.y, u),
        heading: ((mix(a.heading, b.heading, u) % 360) + 360) % 360,
        height: mix(a.height, b.height, u),
        pitch: mix(a.pitch, b.pitch, u),
        hfov: mix(a.hfov, b.hfov, u),
      }
    },
  }
}
