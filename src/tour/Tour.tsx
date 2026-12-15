import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Armchair,
  Box,
  CalendarDays,
  Check,
  ChevronRight,
  Cpu,
  Footprints,
  Layers,
  Map as PlanIcon,
  MapPin,
  Maximize,
  Monitor,
  MousePointer2,
  RotateCcw,
  RotateCw,
  Users,
  X,
} from 'lucide-react'
import { capacity, type Room } from '../lib/booking'
import { type Camera, type TourData } from '../mapper/project'
import { type Fixture, kinds, types } from '../mapper/furniture'
import { Drawing, Cone } from '../mapper/Drawing'
import { Symbols } from '../mapper/Symbols'
import { createScene } from '../mapper/scene'
import { useWalk } from '../mapper/useWalk'
import { walkArea, lookAround, walkStep } from '../mapper/navigation'
import { entry, seatView, areas, roomOf, titleOf, contents, type Area } from './space'
import './tour.css'

const modes = [
  ['model', '3D 전체', Box],
  ['walk', '직접 걷기', Footprints],
  ['plan', '평면도', PlanIcon],
] as const
type Mode = (typeof modes)[number][0]
const pad = [
  ['forward', '앞으로 걷기', ArrowUp],
  ['left', '왼쪽으로 회전', RotateCcw],
  ['back', '뒤로 걷기', ArrowDown],
  ['right', '오른쪽으로 회전', RotateCw],
] as const
const title = (f: Fixture) => f.name.trim() || types[f.kind]
type Props = {
  data: TourData
  close?: () => void
  reserve?: (room?: Room) => void
  admin?: ReactNode
  estimated?: boolean
}

export default function Tour({ data, close, reserve, admin, estimated = true }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const scene = useRef<ReturnType<typeof createScene> | null>(null)
  const panel = useRef<HTMLDivElement>(null)
  const [mode, setMode] = useState<Mode>('model')
  const [failed, setFailed] = useState(false)
  const [origin, setOrigin] = useState(() => entry(data.layout, '로비'))
  const [focus, setFocus] = useState<Area | null>(null)
  const [id, setId] = useState('')
  const [seated, sit] = useState<Camera | null>(null)
  const walking = mode === 'walk'
  const { pose, setPose, pressed, input, obstacles, reset } = useWalk(
    data,
    origin,
    !walking || !!seated,
    false,
  )
  const camera = seated ?? pose
  const current = walkArea(data.layout, camera)
  const selected = useMemo(() => data.furniture.find((f) => f.id === id), [id, data])
  const area = selected ? walkArea(data.layout, selected) : walking ? current : focus
  const room = area ? roomOf(area) : undefined
  const list = useMemo(() => (area ? contents(data, area) : data.furniture), [data, area])
  const peers = useMemo(
    () => (selected?.group ? list.filter((f) => f.group === selected.group) : selected ? [selected] : []),
    [list, selected],
  )
  const chair = peers.find((f) => f.kind === 'chair')
  const pc = peers.find((f) => f.kind === 'pc')
  const drag = useRef<{ x: number; y: number; lastX: number; lastY: number; moved: boolean } | null>(null)
  function choose(f?: Fixture) {
    setId(f?.id ?? '')
    if (f) setFocus(walkArea(data.layout, f))
  }
  function jump(to: Area) {
    choose()
    setFocus(to)
    sit(null)
    if (!failed) {
      setOrigin(entry(data.layout, to))
      setMode('walk')
    }
  }
  function change(next: Mode) {
    sit(null)
    setId('')
    setFocus(null)
    if (next === 'walk') setOrigin(entry(data.layout, area ?? '로비'))
    setMode(next)
  }
  useLayoutEffect(() => {
    const el = dialog.current!
    el.showModal()
    return () => el.close()
  }, [])
  useLayoutEffect(() => {
    if (mode === 'plan') return
    const el = canvas.current!
    function fallback() {
      setFailed(true)
      setMode('plan')
      sit(null)
    }
    el.addEventListener('webglcontextlost', fallback)
    try {
      const world = createScene(el, walking, walking, true)
      scene.current = world
      world.setRoom(data.layout, data.doors, true, data.furniture)
    } catch {
      fallback()
    }
    return () => {
      el.removeEventListener('webglcontextlost', fallback)
      scene.current?.cleanup()
      scene.current = null
      drag.current = null
    }
  }, [mode, data, walking])
  useLayoutEffect(() => {
    if (walking) scene.current?.update([], camera)
  }, [mode, camera, walking, data])
  useLayoutEffect(() => {
    scene.current?.highlight(seated ? undefined : selected)
  }, [selected, mode, seated !== null, data])
  useEffect(() => {
    if (panel.current) panel.current.scrollTop = 0
  }, [id, area, mode])
  useEffect(() => {
    if (walking && !seated) setId('')
  }, [current])
  const sign = room && area !== '방 2 창고' ? room : null
  const icon =
    mode === 'plan'
      ? '평면도에서 집기를 선택하세요'
      : walking
        ? seated
          ? '드래그로 자리 둘러보기'
          : '방향키로 이동 · 드래그로 시선 조정'
        : '드래그로 회전 · 휠로 확대 · 집기를 눌러 상세 보기'
  const rooms = ['방 3', '방 2'] as const
  const seats = useMemo(() => list.filter((f) => f.kind === 'chair'), [list])
  function takeSeat(chair: Fixture) {
    if (!walking) setOrigin(entry(data.layout, walkArea(data.layout, chair)))
    choose(chair)
    sit(seatView(chair))
    setMode('walk')
  }
  const roomTitle = area ? titleOf(area) : '301호'
  return (
    <dialog
      ref={dialog}
      className="vt"
      aria-label="301호 공간 투어"
      onCancel={(e) => {
        e.preventDefault()
        if (seated) sit(null)
        else if (selected) choose()
        else close?.()
      }}
    >
      <div className="vt-app">
        <div className="vt-bar">
          <div className="vt-brand">
            <i>
              <Box />
            </i>
            <b>301호 공간 투어</b>
          </div>
          <div className="vt-tabs">
            {modes.map(([m, label, Icon]) => (
              <button
                key={m}
                aria-pressed={mode === m}
                disabled={failed && m !== 'plan'}
                onClick={() => change(m)}
              >
                <Icon />
                {label}
              </button>
            ))}
          </div>
          {close ? (
            <button className="vt-x" aria-label="투어 닫기" onClick={close}>
              <X />
            </button>
          ) : (
            <span className="vt-standalone">렛츠코딩라운지</span>
          )}
        </div>
        <div className="vt-world">
          <div className="vt-areas" aria-label="공간 바로가기">
            {areas.map((a) => (
              <button key={a} aria-pressed={a === area} onClick={() => jump(a)}>
                {titleOf(a)}
              </button>
            ))}
          </div>
          {mode === 'plan' ? (
            <svg className="vt-plan" viewBox="-.6 -.6 14.8 10.5" aria-label="집기 평면도">
              <Drawing project={data} compact editing={false} scale={53} furnished />
              <Symbols items={data.furniture} chosen={peers.map((f) => f.id)} select={choose} />
            </svg>
          ) : (
            <canvas
              key={mode}
              aria-label={walking ? '301호 내부 시점' : '301호 3D 모형'}
              ref={canvas}
              onPointerDown={(e) => {
                if (e.button !== 0) return
                if (!e.isPrimary) {
                  drag.current = null
                  return
                }
                e.currentTarget.setPointerCapture(e.pointerId)
                drag.current = {
                  x: e.clientX,
                  y: e.clientY,
                  lastX: e.clientX,
                  lastY: e.clientY,
                  moved: false,
                }
              }}
              onPointerMove={(e) => {
                const d = drag.current
                if (!d || !e.currentTarget.hasPointerCapture(e.pointerId)) return
                if (Math.hypot(e.clientX - d.x, e.clientY - d.y) > 4) d.moved = true
                if (!walking || !d.moved) return
                const ratio = 92 / e.currentTarget.clientWidth
                const yaw = (d.lastX - e.clientX) * ratio,
                  pitch = (e.clientY - d.lastY) * ratio
                if (seated) sit((p) => p && lookAround(p, yaw, pitch))
                else setPose((p) => lookAround(p, yaw, pitch))
                d.lastX = e.clientX
                d.lastY = e.clientY
              }}
              onPointerUp={(e) => {
                if (drag.current && !drag.current.moved) {
                  const hit = scene.current?.pick(e.clientX, e.clientY)
                  choose(data.furniture.find((f) => f.id === hit))
                }
                drag.current = null
              }}
              onPointerCancel={() => {
                drag.current = null
              }}
            />
          )}
          {walking && (
            <>
              <div className="vt-location">
                <MapPin />
                {titleOf(current)}
                {seated ? ' · 앉은 시점' : ''}
              </div>
              <svg viewBox="-.5 -.5 14.6 10.3" aria-label="현재 위치" className="vt-mini">
                <Drawing project={data} compact editing={false} scale={31} furnished />
                <Cone camera={camera} scale={30} />
                <g transform={'translate(' + camera.x + ' ' + camera.y + ') rotate(' + camera.heading + ')'}>
                  <circle r=".51" fill="#2557ee" stroke="white" strokeWidth=".08" />
                  <path d="M0 -.32L.24 .24 0 .13 -.24 .24Z" fill="white" />
                </g>
              </svg>
              {seated ? (
                <button className="vt-rise" onClick={() => sit(null)}>
                  <Footprints />
                  일어서기
                </button>
              ) : (
                <div className="vt-pad">
                  {pad.map(([action, name, Icon]) => (
                    <button
                      key={action}
                      aria-label={name}
                      aria-pressed={pressed.has(action)}
                      onPointerDown={(e) => {
                        if (e.button === 0) {
                          e.currentTarget.setPointerCapture(e.pointerId)
                          input.current('touch' + e.pointerId, action)
                        }
                      }}
                      onLostPointerCapture={(e) => input.current('touch' + e.pointerId)}
                      onClick={(e) => {
                        if (e.detail === 0) setPose((p) => walkStep(p, obstacles, new Set([action]), 0.12))
                      }}
                    >
                      <Icon />
                    </button>
                  ))}
                </div>
              )}
            </>
          )}
          <span className="vt-tip">
            <MousePointer2 />
            {failed ? '3D를 표시할 수 없어 평면도로 안내합니다.' : icon}
          </span>
          {mode !== 'plan' && !seated && (
            <button
              className="vt-reset"
              aria-label="시점 초기화"
              onClick={() => {
                choose()
                if (walking) reset.current()
                else scene.current?.reset()
              }}
            >
              <Maximize />
            </button>
          )}
        </div>
        <div className="vt-side">
          <div className="vt-panel" ref={panel}>
            {selected ? (
              <button className="vt-back" onClick={() => choose()}>
                <ArrowLeft />
                {roomTitle} 집기 목록
              </button>
            ) : (
              <div className="vt-kicker">
                <MapPin />
                렛츠코딩라운지 · 전북 혁신도시
              </div>
            )}
            <div className="vt-title">
              {selected ? title(selected) : area ? roomTitle : 'AI 실습실'}
              {!selected && sign && (
                <span>
                  <Users />
                  최대 {capacity[sign]}명
                </span>
              )}
            </div>
            <div className="vt-included">
              <Check />
              대관료 포함 · 추가 비용 없음
            </div>
            {selected ? (
              <div className="vt-detail">
                {selected.image && <img src={selected.image} alt={title(selected) + ' 소개 사진'} />}
                <p>{[types[selected.kind], roomTitle].join('　·　')}</p>
                {selected.info && <p>{selected.info}</p>}
                {selected.spec && (
                  <div className="vt-spec">
                    <Cpu />
                    {selected.spec}
                  </div>
                )}
                {chair && !failed && !seated && (
                  <button className="vt-seat" onClick={() => takeSeat(chair)}>
                    <Armchair />이 자리에서 보기
                  </button>
                )}
                {seated && chair && seats.length > 1 && (
                  <div className="vt-shift">
                    <button
                      onClick={() =>
                        takeSeat(seats[(seats.indexOf(chair) + seats.length - 1) % seats.length])
                      }
                    >
                      <ArrowLeft />
                      이전 자리
                    </button>
                    <button onClick={() => takeSeat(seats[(seats.indexOf(chair) + 1) % seats.length])}>
                      다음 자리
                      <ArrowRight />
                    </button>
                  </div>
                )}
                {peers.length > 1 && (
                  <>
                    <div className="vt-sub">이 자리의 집기</div>
                    <div className="vt-related">
                      {peers.map((f) => (
                        <button key={f.id} onClick={() => choose(f)} aria-pressed={selected === f}>
                          {types[f.kind]}
                        </button>
                      ))}
                    </div>
                    {pc && pc !== selected && pc.spec && (
                      <div className="vt-spec">
                        <Cpu />
                        {pc.spec}
                      </div>
                    )}
                  </>
                )}
              </div>
            ) : (
              <>
                {!area ? (
                  <>
                    <p>실습실을 선택해 들어가거나, 모형에서 좌석을 눌러 자리별 시야와 장비를 확인하세요.</p>
                    <div className="vt-cards">
                      {rooms.map((a) => {
                        const count = contents(data, a).filter((f) => f.kind === 'pc').length
                        return (
                          <button key={a} onClick={() => jump(a)}>
                            <i>
                              <Monitor />
                            </i>
                            <span>
                              <b>{titleOf(a)}</b>최대 {capacity[roomOf(a)!]}명 · PC {count}대
                            </span>
                            <ChevronRight />
                          </button>
                        )
                      })}
                    </div>
                  </>
                ) : (
                  <p>
                    {sign
                      ? '실습 좌석을 선택해 PC 사양과 자리에서 보이는 풍경을 확인하세요.'
                      : area === '방 2 창고'
                        ? 'B실 안쪽의 문 없는 통로로 연결되는 수납 공간입니다.'
                        : '평면도와 3D 모형에서 집기의 위치를 확인하세요.'}
                  </p>
                )}
                {sign && seats.length > 0 && !failed && (
                  <div className="vt-spots">
                    <select
                      aria-label="좌석 시점 선택"
                      value=""
                      onChange={(e) => {
                        const seat = seats.find((f) => f.id === e.target.value)
                        if (seat) {
                          takeSeat(seat)
                          e.currentTarget.blur()
                        }
                      }}
                    >
                      <option value="" disabled>
                        좌석별 시야 보기
                      </option>
                      {seats.map((f, i) => (
                        <option key={f.id} value={f.id}>
                          {i + 1} · {title(f)}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
                <div className="vt-sub">
                  <Layers />
                  {area ? roomTitle + ' 집기' : '전체 집기'}
                </div>
                {!list.length && <p>등록된 집기가 없습니다.</p>}
                {kinds.map((kind) => {
                  const group = list.filter((f) => f.kind === kind)
                  if (!group.length) return null
                  return (
                    <details key={(area ?? 'all') + kind} className="vt-row">
                      <summary>
                        {types[kind]}
                        <b>
                          {group.length}
                          {['pc', 'display', 'monitor', 'projector'].includes(kind) ? '대' : '개'}
                        </b>
                        <ChevronRight />
                      </summary>
                      {group.map((f) => (
                        <button key={f.id} onClick={() => choose(f)}>
                          <span>{title(f)}</span>
                          {!area && <em>{titleOf(walkArea(data.layout, f))}</em>}
                          <ChevronRight />
                        </button>
                      ))}
                    </details>
                  )
                })}
              </>
            )}
            {estimated && (
              <p className="vt-note">사진을 참고한 예상 배치입니다. 실제 집기 위치와 다를 수 있습니다.</p>
            )}
            {admin}
          </div>
          {reserve && (
            <div className="vt-footer">
              <button onClick={() => reserve(room)}>
                <CalendarDays />
                {room ? room + '실 예약 일정 보기' : '예약 일정 보기'}
                <ArrowRight />
              </button>
            </div>
          )}
        </div>
      </div>
    </dialog>
  )
}
