import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { Camera, Project } from './project'
import { walkKeys, walkObstacles, walkStart, walkStep, type Motion } from './navigation'

export function useWalk(
  project: Omit<Project, 'version' | 'cameras'>,
  source: Camera,
  paused: boolean,
  escapeResets = true,
  onMove?: () => void,
  // Lets a walk that shares its page take only the keys meant for it.
  accepts?: (e: KeyboardEvent) => boolean,
) {
  const obstacles = useMemo(() => walkObstacles(project), [project])
  const origin = useMemo(() => walkStart(source, obstacles), [source, obstacles])
  const [pose, setPose] = useState(origin)
  const [pressed, setPressed] = useState(new Set<Motion>())
  const input = useRef<(key: string, motion?: Motion) => void>(() => {})
  const reset = useRef(() => {})
  const move = useRef(onMove)
  move.current = onMove
  const mine = useRef(accepts)
  mine.current = accepts

  useLayoutEffect(() => setPose(origin), [origin])
  useLayoutEffect(() => {
    if (paused) return
    const held = new Map<string, Motion>()
    let actions = new Set<Motion>()
    let frame = 0
    let last = 0
    function advance(dt: number) {
      const snapshot = actions
      setPose((p) => walkStep(p, obstacles, snapshot, dt))
    }
    function tick(now: number) {
      const dt = Math.max(0, Math.min(0.1, (now - last) / 1000))
      last = now
      if (dt) advance(dt)
      frame = requestAnimationFrame(tick)
    }
    function press(key: string, motion?: Motion) {
      if (motion && motion !== 'fast') move.current?.()
      if (motion) held.set(key, motion)
      else if (!held.delete(key)) return
      actions = new Set(held.values())
      setPressed(actions)
      if (!actions.size || (actions.size === 1 && actions.has('fast'))) {
        cancelAnimationFrame(frame)
        frame = 0
      } else if (!frame) {
        // Give even a quick tap a small, predictable step.
        advance(0.04)
        last = performance.now()
        frame = requestAnimationFrame(tick)
      }
    }
    function stop() {
      held.clear()
      actions = new Set()
      setPressed(actions)
      cancelAnimationFrame(frame)
      frame = 0
    }
    function restart() {
      stop()
      setPose(origin)
    }
    function down(e: KeyboardEvent) {
      if (
        e.ctrlKey ||
        e.metaKey ||
        e.altKey ||
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLSelectElement ||
        mine.current?.(e) === false
      )
        return
      if (escapeResets && e.key === 'Escape') {
        e.preventDefault()
        restart()
        return
      }
      const action = walkKeys[e.code]
      if (!action) return
      if (action !== 'fast') e.preventDefault()
      if (!e.repeat) press(e.code, action)
    }
    function up(e: KeyboardEvent) {
      press(e.code)
    }
    input.current = press
    reset.current = restart
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    window.addEventListener('blur', stop)
    document.addEventListener('visibilitychange', stop)
    return () => {
      stop()
      input.current = () => {}
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
      window.removeEventListener('blur', stop)
      document.removeEventListener('visibilitychange', stop)
    }
  }, [origin, obstacles, paused, escapeResets])

  return { pose, setPose, obstacles, pressed, input, reset }
}
