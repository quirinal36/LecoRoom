import { useLayoutEffect, useRef, useState } from 'react'
import { draw } from './loaderScene'

// What the first screen is waiting for, in the order it happens. Each stage plays its part
// of the scene, then holds at the end of it until the next stage begins.
const steps = [
  { name: '예약 일정을 확인하고 있어요', from: 0, hold: 0.119 },
  { name: '301호의 공간을 그리고 있어요', from: 0.15, hold: 0.397 },
  { name: '실습실 좌석을 연결하고 있어요', from: 0.4, hold: 0.705 },
  { name: '레코가 깨어나고 있어요', from: 0.71, hold: 0.87 },
]
export type Step = 0 | 1 | 2 | 3

// Seconds the whole scene takes at its own pace, to catch up with a stage already under way,
// and to play the rest once everything is ready. Nobody waits for the animation.
const pace = 6
const catchUp = 0.35
const ending = 0.9

// Every stage mounts a loader of its own, so where the scene stands is kept outside them.
let at = 0
let spin = 0

export default function Loader({ step, done, gone }: { step: Step; done?: boolean; gone?: () => void }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const [faded, setFaded] = useState(false)
  useLayoutEffect(() => {
    // Past this stage already: an earlier loading ran further, and this is a new one.
    if (!done && at > steps[step].hold) at = steps[step].from
  }, [step, done])
  useLayoutEffect(() => {
    const canvas = ref.current!
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches
    const { from, hold } = steps[step]
    const end = done ? 1 : hold
    const rush = done ? (1 - at) / ending : Math.max(0, from - at) / catchUp
    let last = performance.now()
    let frame = 0
    if (still) at = end
    const tick = (now: number) => {
      frame = requestAnimationFrame(tick)
      if (now - last < 1000 / 32) return
      // A long block while the room is built must not swallow the scene in one jump.
      const passed = Math.min(0.1, (now - last) / 1000)
      last = now
      spin += passed / pace
      at = Math.min(end, at + passed * (done || at < from ? Math.max(rush, 1 / pace) : 1 / pace))
      draw(canvas, at, spin)
      if (at >= 1) {
        cancelAnimationFrame(frame)
        setFaded(true)
      }
    }
    const size = () => {
      const ratio = Math.min(1.6, devicePixelRatio, 1560 / Math.max(1, canvas.clientWidth))
      canvas.width = Math.round(canvas.clientWidth * ratio)
      canvas.height = Math.round(canvas.clientHeight * ratio)
      draw(canvas, at, spin)
    }
    size()
    const resized = new ResizeObserver(size)
    resized.observe(canvas)
    if (!still) frame = requestAnimationFrame(tick)
    else if (done) setFaded(true)
    return () => {
      cancelAnimationFrame(frame)
      resized.disconnect()
    }
  }, [step, done])
  return (
    <div
      className={'loader' + (faded ? ' done' : '')}
      role="status"
      onTransitionEnd={(e) => {
        if (faded && e.target === e.currentTarget) gone?.()
      }}
    >
      <canvas ref={ref} aria-hidden="true" />
      <div className="loaderHead" aria-hidden="true">
        <b>LECO</b>
        <span>ROOM 301</span>
      </div>
      <div className="loaderText">
        <small>{done ? 'LECO ONLINE' : '0' + (step + 1) + ' / 0' + steps.length}</small>
        <strong>{done ? '안녕하세요, 레코예요.' : steps[step].name}</strong>
      </div>
    </div>
  )
}
