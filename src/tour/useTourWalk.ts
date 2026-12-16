import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useWalk } from '../mapper/useWalk'
import type { TourData, Camera } from '../mapper/project'
import type { Fixture } from '../mapper/furniture'
import { planRoute } from './route'

type Playback = 'playing' | 'paused' | 'manual' | 'finished'

// A tour inside a page waits to be started, keeps its guide solid and takes only its own keys.
type Embedded = { solid?: Fixture; accepts: (e: KeyboardEvent) => boolean }

export function useTourWalk(data: TourData, origin: Camera, active: boolean, embedded?: Embedded) {
  const [playback, setPlayback] = useState<Playback>(embedded ? 'manual' : 'playing')
  const [elapsed, setElapsed] = useState(0)
  const frame = useRef(0)
  const interrupt = useCallback(() => {
    cancelAnimationFrame(frame.current)
    setPlayback('manual')
  }, [])
  const solid = embedded?.solid
  const world = useMemo(
    () => (solid ? { ...data, furniture: [...data.furniture, solid] } : data),
    [data, solid],
  )
  const walker = useWalk(world, origin, !active, false, interrupt, embedded?.accepts)
  const { obstacles, setPose } = walker
  // The route is planned for the published room, without the guide standing in it.
  const route = useMemo(
    () => (solid ? planRoute(data) : planRoute(data, obstacles)),
    [data, obstacles, solid],
  )
  const time = useRef(0)
  const playing = active && !!route && playback === 'playing'
  useLayoutEffect(() => {
    if (!playing || !route) return
    const path = route
    let last = 0
    function tick(now: number) {
      // Don't advance through unseen rooms while the tab is in the background.
      if (last && !document.hidden) {
        time.current = Math.min(path.duration, time.current + Math.min(0.15, (now - last) / 1000))
        setPose(path.sample(time.current))
        setElapsed(time.current)
      }
      last = document.hidden ? 0 : now
      if (time.current >= path.duration) setPlayback('finished')
      else frame.current = requestAnimationFrame(tick)
    }
    const suspend = () => {
      last = 0
    }
    document.addEventListener('visibilitychange', suspend)
    setPose(path.sample(time.current))
    frame.current = requestAnimationFrame(tick)
    return () => {
      document.removeEventListener('visibilitychange', suspend)
      cancelAnimationFrame(frame.current)
    }
  }, [playing, route, setPose])
  function toggle() {
    if (playing) {
      cancelAnimationFrame(frame.current)
      setPlayback('paused')
    } else {
      if (playback !== 'paused') {
        time.current = 0
        setElapsed(0)
      }
      setPlayback('playing')
    }
  }
  return {
    ...walker,
    interrupt,
    toggle,
    playback: route ? playback : 'blocked',
    progress: route ? elapsed / route.duration : 0,
  }
}
