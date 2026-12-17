import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from 'react'
import type { Camera, TourData } from '../mapper/project'
import { lookAround, walkArea } from '../mapper/navigation'
import { planRoute } from './route'
import { flight } from './flight'
import type { Area } from './space'

// Where the ride stands. The page's guide asks different things in each place.
export type Ride = { playing: boolean; at: 'start' | 'way' | 'end' }
type Walk = { duration: number; sample: (t: number) => Camera }

// Seconds spent stepping from the guide to the head of the route.
const lead = 2.4
// How quickly the picture catches up with the wheel, and the gap past which it cuts instead.
const follow = 0.24
const cut = 12
const scrollKeys = ['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' ']
const idle = { play() {}, stop() {}, visit(_area: Area, _view: Camera) {} }

// The route as the visitor takes it: away from where the guide greets them, then along the walk.
export function rideFrom(home: Camera, route: Walk): Walk {
  const first = route.sample(0)
  const turn = ((first.heading - home.heading + 540) % 360) - 180
  return {
    duration: lead + route.duration,
    sample(t) {
      if (t >= lead) return route.sample(t - lead)
      const u = Math.max(0, t / lead),
        s = u * u * (3 - 2 * u)
      const mix = (a: number, b: number) => a + (b - a) * s
      return {
        ...home,
        x: mix(home.x, first.x),
        y: mix(home.y, first.y),
        heading: (home.heading + turn * s + 360) % 360,
        pitch: mix(home.pitch, first.pitch),
      }
    },
  }
}

// The page's scroll position is the place on the route. The automatic tour only scrolls the page
// for the visitor, so either can take over from the other at any point.
export function useScrollTour(
  data: TourData,
  home: Camera,
  // The tall element that is scrolled past. Its first child holds the picture in place meanwhile.
  track: RefObject<HTMLElement | null> | undefined,
  onMove: () => void,
) {
  const ride = useMemo(() => {
    const route = track && planRoute(data)
    return route ? flight(rideFrom(home, route), data) : null
  }, [data, home, track])
  const [pose, setPose] = useState(home)
  const [state, setState] = useState<Ride>({ playing: false, at: 'start' })
  const moved = useRef(onMove)
  moved.current = onMove
  const look = useRef({ yaw: 0, pitch: 0 })
  // A view away from the route, kept until the page is scrolled.
  const aside = useRef<Camera | null>(null)
  const shown = useRef(0)
  const controls = useRef(idle)

  const paint = useCallback(() => {
    const base = aside.current ?? ride?.sample(shown.current) ?? home
    setPose(lookAround(base, look.current.yaw, look.current.pitch))
  }, [ride, home])

  useEffect(() => {
    const el = track?.current
    if (!ride || !el) {
      paint()
      return
    }
    const { duration, sample } = ride
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches
    let frame = 0,
      last = 0
    // Where the automatic tour left the page. Anywhere else means the visitor scrolled.
    let left: number | null = null
    const top = () => el.getBoundingClientRect().top + scrollY
    const span = () => Math.max(1, el.offsetHeight - (el.firstElementChild as HTMLElement).offsetHeight)
    const wanted = () => Math.min(1, Math.max(0, (scrollY - top()) / span())) * duration
    const scrollToTime = (t: number) => {
      scrollTo({ top: top() + (t / duration) * span(), behavior: 'instant' })
      return scrollY
    }
    function report() {
      const t = shown.current
      const at = t < 0.25 ? 'start' : t > duration - 0.25 ? 'end' : 'way'
      const playing = left !== null
      setState((old) => (old.at === at && old.playing === playing ? old : { at, playing }))
    }
    function stop() {
      left = null
      report()
    }
    function tick(now: number) {
      const dt = last ? Math.min(0.1, (now - last) / 1000) : 1 / 60
      last = now
      const before = shown.current
      if (left !== null && Math.abs(scrollY - left) > 3) left = null
      let busy = true
      if (left !== null) {
        shown.current = Math.min(duration, before + dt)
        left = scrollToTime(shown.current)
        if (shown.current >= duration) left = null
      } else {
        const gap = wanted() - before
        busy = Math.abs(gap) > 0.004
        shown.current += still || !busy || Math.abs(gap) > cut ? gap : gap * (1 - Math.exp(-dt / follow))
      }
      const step = Math.abs(shown.current - before)
      if (step > 0.004) {
        aside.current = null
        moved.current()
        // Looking around gives way to the route as the walk goes on.
        const keep = Math.exp(-step * 1.6)
        look.current = { yaw: look.current.yaw * keep, pitch: look.current.pitch * keep }
      }
      if (step) paint()
      report()
      frame = busy ? requestAnimationFrame(tick) : 0
      if (!busy) last = 0
    }
    function wake() {
      if (!frame) frame = requestAnimationFrame(tick)
    }
    // Scrolling or typing in the chat is not aimed at the room.
    function take(e: Event) {
      if (left !== null && !(e.target instanceof Element && e.target.closest('.chat'))) stop()
    }
    function key(e: KeyboardEvent) {
      if (scrollKeys.includes(e.key)) take(e)
    }
    controls.current = {
      play() {
        if (wanted() > duration - 0.25) scrollToTime(0)
        shown.current = wanted()
        aside.current = null
        left = scrollY
        report()
        wake()
      },
      stop,
      visit(area, view) {
        stop()
        // Scrolling on from here continues from the same room, when the route goes there.
        for (let t = 0; t < duration; t += 0.1)
          if (walkArea(data.layout, sample(t)) === area) {
            scrollToTime(t)
            break
          }
        shown.current = wanted()
        look.current = { yaw: 0, pitch: 0 }
        aside.current = view
        paint()
        report()
      },
    }
    shown.current = wanted()
    paint()
    report()
    addEventListener('scroll', wake, { passive: true })
    addEventListener('resize', wake)
    addEventListener('wheel', take, { passive: true })
    addEventListener('touchmove', take, { passive: true })
    addEventListener('keydown', key)
    return () => {
      cancelAnimationFrame(frame)
      removeEventListener('scroll', wake)
      removeEventListener('resize', wake)
      removeEventListener('wheel', take)
      removeEventListener('touchmove', take)
      removeEventListener('keydown', key)
      controls.current = idle
    }
  }, [ride, track, data, paint])

  const turn = useCallback(
    (yaw: number, pitch: number) => {
      look.current = { yaw: look.current.yaw + yaw, pitch: look.current.pitch + pitch }
      paint()
    },
    [paint],
  )
  return { pose, state, controls, turn, ready: !!ride }
}
