// Look development: the tour's room on a bare canvas, drawn from any pose, for
// scripts/lookdev.mjs to photograph. It is built on its own and is not part of the booking bundle.
import { createScene } from '../mapper/scene'
import type { Camera, TourData } from '../mapper/project'
import lightmap from './lightmap.jpg'
import baked from './lightmap.json'
import dayLightmap from './lightmap-day.jpg'
import dayBaked from './lightmap-day.json'
import street from './street-day.webp'
import streetSpan from './street-day.json'
import streetPost from './street-post.webp'

let world: ReturnType<typeof createScene> | undefined
const canvas = document.querySelector('canvas')!
const lookdev = {
  // Resolves once the room is lit as it will stay.
  open: (data: TourData, day = false, published = data.furniture) =>
    new Promise<void>((done) => {
      world?.cleanup()
      const light = day
        ? {
            url: dayLightmap,
            ...dayBaked,
            day,
            street: { ...streetSpan, url: street, post: { ...streetSpan.post, url: streetPost } },
          }
        : { url: lightmap, stamp: baked.stamp }
      world = createScene(canvas, true, true, true, light, done)
      world.setRoom(data.layout, data.doors, true, data.furniture, published)
    }),
  view: (pose: Camera) => world!.update([], pose),
  // Milliseconds for one frame, with the graphics card's work included.
  bench(pose: Camera, frames = 40) {
    const gl = canvas.getContext('webgl2')!
    const began = performance.now()
    for (let i = 0; i < frames; i++) world!.update([], { ...pose, heading: pose.heading + i * 0.01 })
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4))
    world!.update([], pose)
    return (performance.now() - began) / frames
  },
}
Object.assign(window, { lookdev })
