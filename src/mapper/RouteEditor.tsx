import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowLeft,
  Box,
  Download,
  Eye,
  Pause,
  Play,
  Redo2,
  Route,
  RotateCcw,
  Trash2,
  Undo2,
} from 'lucide-react'
import Plan, { stacked } from './Plan'
import { Measure, downloadTour } from './FurnitureEditor'
import { maxWaypoints, publicTour, type Project, type Waypoint } from './project'
import { constrain, type Point } from './room'
import { walkArea, walkObstacles } from './navigation'
import type { Editor } from './useProject'
import Tour from '../tour/Tour'
import { titleOf } from '../tour/space'
import { blockedSegments, defaultRoute, routeThrough } from '../tour/route'
import './furniture.css'
import './route.css'

const clock = (seconds: number) =>
  Math.floor(seconds / 60) + ':' + String(Math.floor(seconds % 60)).padStart(2, '0')

export default function RouteEditor({
  editor,
  close,
  download,
}: {
  editor: Editor
  close: () => void
  download: () => void
}) {
  const { project, change, travel, canTravel, failed } = editor
  const [chosen, select] = useState(0)
  const [preview, show] = useState(false)
  const [notice, warn] = useState('')
  const [playing, play] = useState(false)
  const [time, setTime] = useState(0)
  const elapsed = useRef(0)
  const data = useMemo(() => publicTour(project), [project])
  const obstacles = useMemo(() => walkObstacles(data), [data])
  // Until the first edit, show the automatic walk as a starting point.
  const points = useMemo(
    () => project.route ?? defaultRoute(data, obstacles) ?? [],
    [project.route, data, obstacles],
  )
  const plan = useMemo(() => routeThrough(points, data, obstacles), [points, data, obstacles])
  const blocked = useMemo(() => blockedSegments(points, obstacles), [points, obstacles])
  const path = useMemo(
    () =>
      plan ? Array.from({ length: Math.ceil(plan.duration / 0.1) + 1 }, (_, i) => plan.sample(i * 0.1)) : [],
    [plan],
  )
  const length = path.reduce(
    (sum, p, i) => sum + (i ? Math.hypot(p.x - path[i - 1].x, p.y - path[i - 1].y) : 0),
    0,
  )
  const active = points[chosen] as Waypoint | undefined
  const stopped = active?.look !== undefined

  function set(route: Waypoint[]) {
    warn('')
    change({ ...project, route })
  }
  const edit = (index: number, patch: Partial<Waypoint>) =>
    set(points.map((p, i) => (i === index ? { ...p, ...patch } : p)))
  // Points lying on top of each other move as one, keeping a there-and-back walk together.
  function place(index: number, point: Point, alone = false) {
    const group = alone ? [index] : stacked(points, index)
    set(points.map((p, i) => (group.includes(i) ? { ...p, ...point } : p)))
  }
  function insert(index: number, point: Point) {
    if (points.length >= maxWaypoints) {
      warn('지점은 ' + maxWaypoints + '개까지 둘 수 있습니다.')
      return
    }
    set([...points.slice(0, index), point, ...points.slice(index)])
    select(index)
  }
  function remove() {
    if (!active) return
    set(points.filter((_, i) => i !== chosen))
    select(Math.max(0, Math.min(chosen, points.length - 2)))
  }
  function stop(on: boolean) {
    if (!active) return
    const { look, pause, ...point } = active
    const from = points[chosen - 1] ?? active
    const ahead = (Math.round((Math.atan2(active.x - from.x, from.y - active.y) * 180) / Math.PI) + 360) % 360
    set(points.map((p, i) => (i === chosen ? (on ? { ...point, look: ahead } : point) : p)))
  }
  function restore() {
    const { route, ...rest } = project
    change(rest as Project)
    select(0)
    warn('')
  }
  function toggle() {
    if (!plan) return
    if (!playing && elapsed.current >= plan.duration) {
      elapsed.current = 0
      setTime(0)
    }
    play(!playing)
  }
  useEffect(() => {
    if (!plan) {
      play(false)
      return
    }
    elapsed.current = Math.min(elapsed.current, plan.duration)
    setTime(elapsed.current)
    if (!playing) return
    let last = 0
    let frame = requestAnimationFrame(function tick(now) {
      if (last)
        elapsed.current = Math.min(plan.duration, elapsed.current + Math.min(0.15, (now - last) / 1000))
      last = now
      setTime(elapsed.current)
      if (elapsed.current >= plan.duration) play(false)
      else frame = requestAnimationFrame(tick)
    })
    return () => cancelAnimationFrame(frame)
  }, [playing, plan])
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (preview || e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return
      if (e.key === 'Escape') {
        close()
        return
      }
      if (e.ctrlKey || e.metaKey) {
        if (e.code === 'KeyZ') travel(e.shiftKey, true)
        else if (e.code === 'KeyY') travel(true, true)
        else return
        e.preventDefault()
        return
      }
      if (e.code === 'Space' && !(e.target instanceof HTMLButtonElement)) {
        e.preventDefault()
        toggle()
      }
      if (!active) return
      const s = e.shiftKey ? 0.1 : 0.01
      if (e.key.startsWith('Arrow')) {
        e.preventDefault()
        place(
          chosen,
          constrain({
            x: active.x + (e.key === 'ArrowRight' ? s : e.key === 'ArrowLeft' ? -s : 0),
            y: active.y + (e.key === 'ArrowDown' ? s : e.key === 'ArrowUp' ? -s : 0),
          }),
        )
      } else if (e.key === 'Delete' && !e.repeat) remove()
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })
  const state = !project.route
    ? '기본 동선입니다. 지점을 끌거나 추가하면 직접 만든 동선으로 저장됩니다.'
    : points.length < 2
      ? '지점을 2개 이상 찍어 주세요. 그 전에는 방문자에게 기본 동선이 재생됩니다.'
      : !plan
        ? '빨간 구간이 벽이나 집기에 막혀 있습니다. 이대로는 방문자에게 기본 동선이 재생됩니다.'
        : ''
  return (
    <div className="fe">
      <div className="fe-top">
        <button className="secondary" onClick={close}>
          <ArrowLeft />
          편집 완료
        </button>
        <h2>
          <Route />
          301호 투어 동선
        </h2>
        <span className={failed ? 'error' : ''}>{failed ? '저장 실패 · 백업 필요' : '자동 저장됨'}</span>
        <button className="secondary" onClick={download}>
          <Download />
          전체 백업
        </button>
        <button
          className="secondary"
          onClick={() => {
            if (!downloadTour(data)) warn('공개 파일은 1.5MB까지 가능합니다. 소개 사진을 줄여 주세요.')
          }}
        >
          <Box />
          공개용 내보내기
        </button>
        <button className="primary" onClick={() => show(true)}>
          <Eye />
          방문자 미리보기
        </button>
      </div>
      <section className="stage">
        <Plan
          editor={editor}
          hand={false}
          mode={null}
          routing={{
            points,
            blocked,
            path,
            chosen,
            walker: plan?.sample(time),
            select,
            insert,
            move: place,
            aim: (i, look) => edit(i, { look }),
          }}
        />
        <div className="floating tools">
          <button
            aria-label="실행 취소"
            disabled={!canTravel(false, true)}
            onClick={() => travel(false, true)}
          >
            <Undo2 />
          </button>
          <button aria-label="다시 실행" disabled={!canTravel(true, true)} onClick={() => travel(true, true)}>
            <Redo2 />
          </button>
          <span className="divider" />
          <button aria-label="지점 삭제" title="지점 삭제 (Delete)" disabled={!active} onClick={remove}>
            <Trash2 />
          </button>
        </div>
        <div className="fe-count re-summary" data-valid={!!plan}>
          {plan ? (
            <>
              <b>지점 {points.length}개</b>
              <b>길이 {length.toFixed(1)}m</b>
              <b>소요 {clock(plan.duration)}</b>
            </>
          ) : (
            <b>{points.length < 2 ? '지점 부족' : '막힌 구간 ' + blocked.filter(Boolean).length + '곳'}</b>
          )}
        </div>
        <div className="hints">
          빈 바닥 클릭: 끝에 추가　＋ 끌기: 중간에 추가　지점 끌기: 이동 (Alt: 겹친 지점 분리)　Delete: 삭제
        </div>
      </section>
      <div className="fe-inspector">
        {(notice || state) && (
          <p role="status" className={notice || project.route ? 'fe-notice' : 're-info'}>
            {notice || state}
          </p>
        )}
        <div className="re-play">
          <button className="primary" disabled={!plan} onClick={toggle}>
            {playing ? <Pause /> : <Play />}
            {playing ? '일시정지' : '평면도에서 재생'}
          </button>
          <input
            type="range"
            aria-label="재생 위치"
            min={0}
            max={plan?.duration ?? 1}
            step={0.05}
            value={time}
            disabled={!plan}
            onChange={(e) => {
              play(false)
              elapsed.current = +e.target.value
              setTime(elapsed.current)
            }}
          />
          <span>
            {clock(time)} / {clock(plan?.duration ?? 0)}
          </span>
        </div>
        <div className="fe-divider" />
        <label>
          지점 목록 · {points.length}개
          <select
            aria-label="지점 목록"
            value={active ? chosen : ''}
            onChange={(e) => select(+e.target.value)}
          >
            {!active && <option value="">평면도를 눌러 첫 지점을 찍으세요</option>}
            {points.map((p, i) => (
              <option value={i} key={i}>
                {i + 1}. {titleOf(walkArea(project.layout, p))}
                {i === 0 ? ' · 출발' : i === points.length - 1 ? ' · 도착' : ''}
                {p.look !== undefined ? ' · 멈춤' : ''}
              </option>
            ))}
          </select>
        </label>
        {active && (
          <>
            <div className="fe-measures" key={chosen}>
              <Measure
                label="X 위치"
                degree={false}
                value={active.x}
                commit={(x) => place(chosen, constrain({ x, y: active.y }))}
              />
              <Measure
                label="Y 위치"
                degree={false}
                value={active.y}
                commit={(y) => place(chosen, constrain({ x: active.x, y }))}
              />
            </div>
            {chosen > 0 && (
              <label className="fe-link">
                <input type="checkbox" checked={stopped} onChange={(e) => stop(e.target.checked)} />이
                지점에서 멈춰 둘러보기
              </label>
            )}
            {stopped && chosen > 0 && (
              <div className="fe-measures">
                <Measure
                  label="바라볼 방향"
                  degree
                  value={active.look!}
                  commit={(v) => edit(chosen, { look: ((v % 360) + 360) % 360 })}
                />
                {chosen < points.length - 1 && (
                  <label>
                    머무는 시간
                    <span>
                      <input
                        type="number"
                        aria-label="머무는 시간"
                        min={0}
                        max={20}
                        step={0.5}
                        value={active.pause ?? 1}
                        onChange={(e) => {
                          const pause = +e.target.value
                          if (e.target.value !== '' && pause >= 0 && pause <= 20) edit(chosen, { pause })
                        }}
                      />
                      초
                    </span>
                  </label>
                )}
              </div>
            )}
          </>
        )}
        <div className="fe-divider" />
        <button className="secondary re-restore" disabled={!project.route} onClick={restore}>
          <RotateCcw />
          기본 동선으로 되돌리기
        </button>
        <small>
          파란 선이 방문자가 실제로 걷는 길입니다. 모서리는 자동으로 둥글게 돌고, 왔던 길을 되돌아가는
          지점에서는 제자리에서 돌아섭니다. 숫자가 3·9처럼 묶인 곳은 갈 때와 올 때 함께 지나는 지점으로, 끌면
          같이 움직입니다. 멈춤 지점의 방향은 평면도의 파란 끝점을 끌어 맞출 수 있습니다. 동선은 공개용 파일에
          함께 담기며, 예약 사이트에 다시 올려야 방문자에게 반영됩니다.
        </small>
      </div>
      {preview && <Tour data={data} close={() => show(false)} />}
    </div>
  )
}
