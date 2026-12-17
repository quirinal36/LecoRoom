import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react'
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
  MapPin,
  Maximize,
  MessageCircle,
  Monitor,
  MousePointer2,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  Users,
  X,
} from 'lucide-react'
import { bookable, capacity, type Room } from '../lib/booking'
import { type Camera, type TourData } from '../mapper/project'
import { type Fixture, kinds, perks, types } from '../mapper/furniture'
import { createScene, guideId } from '../mapper/scene'
import lightmap from './lightmap.jpg'
import baked from './lightmap.json'
import dayLightmap from './lightmap-day.jpg'
import dayBaked from './lightmap-day.json'
import street from './street-day.webp'
import streetSpan from './street-day.json'
import streetPost from './street-post.webp'
import { useTourWalk } from './useTourWalk'
import { useScrollTour, type Ride } from './useScrollTour'
import { walkArea, lookAround, walkStep } from '../mapper/navigation'
import { entry, seatView, areas, roomOf, titleOf, contents, reception, greeting, type Area } from './space'
import { guideName } from '../lib/concierge'
import { siteName } from '../lib/company'
import { type Films } from './npc'
import Loader from '../Loader'
import './tour.css'

// The room is shown by day: the photographed street outside the windows, its sky lighting the room,
// and the room mirrored in its floor. An address ending in ?look=plain lights it as it was before.
const light =
  new URLSearchParams(location.search).get('look') !== 'plain'
    ? {
        url: dayLightmap,
        ...dayBaked,
        day: true,
        street: { ...streetSpan, url: street, post: { ...streetSpan.post, url: streetPost } },
      }
    : { url: lightmap, stamp: baked.stamp }
const modes = [
  ['walk', '직접 걷기', Footprints],
  ['model', '3D 전체', Box],
] as const
type Mode = (typeof modes)[number][0]
const pad = [
  ['forward', '앞으로 걷기', ArrowUp],
  ['left', '왼쪽으로 회전', RotateCcw],
  ['back', '뒤로 걷기', ArrowDown],
  ['right', '오른쪽으로 회전', RotateCw],
] as const
const title = (f: Fixture) => f.name.trim() || types[f.kind]
// What the page around an embedded tour can ask of it.
export type Remote = { go: (area: Area) => void; play: () => void; stop: () => void }
// A tour that is part of a page: the picture alone, walked by scrolling the page, and a guide in the
// lobby who speaks for the page's chat.
export type Embedded = {
  say: string
  // The guide's rigged model. Without it a plain figure stands in.
  model?: string | Films
  talk: () => void
  // Says yes when the guide's line is a question.
  accept?: { label: string; run: () => void }
  // The tall element whose scrolling walks the route.
  track: RefObject<HTMLElement | null>
  onRide: (ride: Ride) => void
  // Whether the guide's words are in the picture.
  onBubble: (shown: boolean) => void
  remote: { current: Remote | null }
}
type Props = {
  data: TourData
  embedded?: Embedded
  close?: () => void
  reserve?: (room?: Room) => void
  admin?: ReactNode
  estimated?: boolean
  // In place of the booking button, for a tour shown on another site.
  action?: { label: string; run: () => void }
  // The name at the top right when there is no close button.
  brand?: string
  // Off for a site that is not renting the room, such as a course's page: no rental wording.
  rental?: boolean
  // The picture alone, walking the route over and over: no buttons, panels or input.
  ambient?: boolean
}

export default function Tour({
  data: given,
  close,
  reserve,
  admin,
  estimated = true,
  embedded,
  action,
  brand = siteName,
  rental = true,
  ambient = false,
}: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const scene = useRef<ReturnType<typeof createScene> | null>(null)
  const panel = useRef<HTMLDivElement>(null)
  const [mode, setMode] = useState<Mode>('walk')
  const [failed, setFailed] = useState(false)
  const world = useRef<HTMLDivElement>(null)
  const bubble = useRef<HTMLDivElement>(null)
  const inLobby = useRef(true)
  const bubbled = useRef(false)
  const onBubble = useRef(embedded?.onBubble)
  onBubble.current = embedded?.onBubble
  // An embedded tour keeps the page's loading screen up until the room is lit.
  const [lit, setLit] = useState(false),
    [curtain, setCurtain] = useState(true)
  const inside = !!embedded
  // The bars, panels and controls around the picture.
  const chrome = !embedded && !ambient
  const post = useMemo(() => (inside ? reception(given) : undefined), [given, inside])
  // With a guide in, the plan is the one her desk has been moved into.
  const data = post?.data ?? given
  const guide = post?.guide
  const start = (a: Area) =>
    post && a === '로비' ? greeting(data, post.guide, post.desk) : entry(data.layout, a)
  const [origin, setOrigin] = useState(() => start('로비'))
  const [focus, setFocus] = useState<Area | null>(null)
  const [id, setId] = useState('')
  const [seated, sit] = useState<Camera | null>(null)
  const walking = mode === 'walk' && !failed
  const {
    pose: walked,
    setPose,
    pressed,
    input,
    obstacles,
    reset,
    interrupt,
    toggle,
    playback,
    progress,
  } = useTourWalk(
    data,
    origin,
    walking && !seated && !inside,
    // Scrolling moves an embedded tour, so every key is left to the page.
    post && { solid: post.solid, accepts: () => false },
    ambient,
  )
  const home = useMemo(
    () => (post ? greeting(data, post.guide, post.desk) : entry(data.layout, '로비')),
    [data, post],
  )
  const ride = useScrollTour(data, home, embedded?.track, () => {
    sit(null)
    setId('')
  })
  const pose = inside ? ride.pose : walked
  const camera = seated ?? pose
  const current = walkArea(data.layout, camera)
  const corridor =
    walking && current === '로비' && camera.x >= data.layout.left && camera.y >= data.layout.bottom
  const selected = useMemo(() => data.furniture.find((f) => f.id === id), [id, data])
  const area = selected ? walkArea(data.layout, selected) : walking ? current : focus
  const room = area ? roomOf(area) : undefined
  const open = room && bookable.includes(room) ? room : undefined
  const list = useMemo(() => (area ? contents(data, area) : data.furniture), [data, area])
  const peers = useMemo(
    () => (selected?.group ? list.filter((f) => f.group === selected.group) : selected ? [selected] : []),
    [list, selected],
  )
  const chair = peers.find((f) => f.kind === 'chair')
  const pc = peers.find((f) => f.kind === 'pc')
  const drag = useRef<{ x: number; y: number; lastX: number; lastY: number; moved: boolean } | null>(null)
  // What the mouse is resting on. A monitor stands for the PC it belongs to.
  const [tip, setTip] = useState<{ id: string; x: number; y: number } | null>(null)
  const pointed = useMemo(() => {
    const f = tip && data.furniture.find((f) => f.id === tip.id)
    if (!f || f.kind !== 'monitor' || !f.group) return f
    return data.furniture.find((p) => p.group === f.group && p.kind === 'pc') ?? f
  }, [tip, data])
  // The guide's desk answers for the guide.
  function touched(e: { clientX: number; clientY: number }) {
    const hit = scene.current?.pick(e.clientX, e.clientY)
    return hit && hit === post?.desk?.id ? guideId : hit
  }
  function choose(f?: Fixture) {
    if (inside) ride.controls.current.stop()
    else interrupt()
    setId(f?.id ?? '')
    if (f) setFocus(walkArea(data.layout, f))
  }
  function jump(to: Area) {
    choose()
    setFocus(to)
    sit(null)
    if (inside) ride.controls.current.visit(to, start(to))
    else if (!failed) {
      setOrigin(start(to))
      setMode('walk')
    }
  }
  function change(next: Mode) {
    interrupt()
    sit(null)
    setId('')
    setFocus(null)
    if (next === 'walk' && !walking) setOrigin(start(area ?? '로비'))
    setMode(next)
  }
  useLayoutEffect(() => {
    const el = dialog.current
    if (!el) return
    el.showModal()
    return () => el.close()
  }, [])
  useLayoutEffect(() => {
    if (failed) return
    const el = canvas.current!
    function fallback() {
      interrupt()
      setFailed(true)
      setFocus(null)
      sit(null)
    }
    el.addEventListener('webglcontextlost', fallback)
    try {
      const world = createScene(el, walking, walking, true, light, () => setLit(true))
      scene.current = world
      world.setRoom(data.layout, data.doors, true, data.furniture, given.furniture)
      if (guide) {
        // The guide's words hang over its head while the visitor can see it.
        world.watch(() => {
          const el = bubble.current
          const at = el && inLobby.current && world.locate(guide.x, 2.04, guide.y)
          if (el) el.style.visibility = at ? '' : 'hidden'
          if (bubbled.current !== !!at) onBubble.current?.((bubbled.current = !!at))
          // Up close the head nears the top of the picture; the words stay below the page's header.
          if (el && at) el.style.transform = 'translate(' + at.left + 'px,' + Math.max(at.top, 172) + 'px)'
        })
        world.setGuide({ ...guide, name: guideName, model: embedded?.model })
      }
    } catch {
      fallback()
    }
    return () => {
      el.removeEventListener('webglcontextlost', fallback)
      scene.current?.cleanup()
      if (bubbled.current) onBubble.current?.((bubbled.current = false))
      scene.current = null
      drag.current = null
    }
  }, [mode, data, walking, failed, interrupt, guide, given])
  inLobby.current = !walking || (current === (guide ? walkArea(data.layout, guide) : '로비') && !seated)
  const line = embedded?.say
  const spoken = useRef(line)
  useEffect(() => {
    if (!line || spoken.current === line) return
    spoken.current = line
    scene.current?.speak(Math.min(6, 1.5 + line.length * 0.07))
  }, [line])
  useLayoutEffect(() => {
    if (walking) scene.current?.update([], camera)
  }, [mode, camera, walking, data])
  useLayoutEffect(() => {
    if (!embedded) return
    embedded.remote.current = {
      go: jump,
      play: () => ride.controls.current.play(),
      stop: () => ride.controls.current.stop(),
    }
    return () => {
      embedded.remote.current = null
    }
  })
  const onRide = embedded?.onRide
  useEffect(() => onRide?.(ride.state), [ride.state, onRide])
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
  const icon = walking
    ? seated
      ? '드래그로 자리 둘러보기'
      : playback === 'playing'
        ? '방향키를 누르거나 화면을 끌어 직접 이동'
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
  const body = (
    <div className="vt-app">
      {chrome && (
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
                aria-pressed={!failed && mode === m}
                disabled={failed}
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
            <span className="vt-standalone">{brand}</span>
          )}
        </div>
      )}
      <div className="vt-world" ref={world}>
        {chrome && (
          <div className="vt-areas" aria-label="공간 바로가기">
            {areas.map((a) => (
              <button key={a} aria-pressed={a === area && (!corridor || !!selected)} onClick={() => jump(a)}>
                {titleOf(a)}
              </button>
            ))}
          </div>
        )}
        {failed ? (
          <div className="vt-fallback" role="status">
            <Monitor />
            <b>이 환경에서는 3D를 표시할 수 없어요.</b>
            {ambient
              ? null
              : embedded
                ? '레코와의 채팅이나 아래 달력으로 예약할 수 있습니다.'
                : '공간을 선택해 좌석 수와 장비 정보를 확인하세요.'}
          </div>
        ) : (
          <canvas
            key={mode}
            aria-label={walking ? '301호 내부 시점' : '301호 3D 모형'}
            ref={canvas}
            onPointerDown={(e) => {
              if (e.button !== 0) return
              if (inside) ride.controls.current.stop()
              else if (walking) interrupt()
              if (!e.isPrimary) {
                drag.current = null
                return
              }
              e.currentTarget.setPointerCapture(e.pointerId)
              setTip(null)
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
              if (!d && e.pointerType === 'mouse') {
                const hit = touched(e)
                setTip((old) => (hit ? { id: hit, x: e.clientX, y: e.clientY } : old && null))
              }
              if (!d || !e.currentTarget.hasPointerCapture(e.pointerId)) return
              if (Math.hypot(e.clientX - d.x, e.clientY - d.y) > 4) d.moved = true
              if (!walking || !d.moved) return
              const ratio = 92 / e.currentTarget.clientWidth
              const yaw = (d.lastX - e.clientX) * ratio,
                pitch = (e.clientY - d.lastY) * ratio
              if (seated) sit((p) => p && lookAround(p, yaw, pitch))
              else if (inside) ride.turn(yaw, pitch)
              else setPose((p) => lookAround(p, yaw, pitch))
              d.lastX = e.clientX
              d.lastY = e.clientY
            }}
            onPointerUp={(e) => {
              if (drag.current && !drag.current.moved) {
                const hit = touched(e)
                if (hit === guideId) embedded?.talk()
                else choose(data.furniture.find((f) => f.id === hit))
              }
              drag.current = null
            }}
            onPointerCancel={() => {
              drag.current = null
            }}
            onPointerLeave={() => setTip(null)}
          />
        )}
        {embedded && !failed && (
          <div ref={bubble} className="vt-bubble" style={{ visibility: 'hidden' }}>
            <button className="vt-say" onClick={embedded.talk}>
              <span>{embedded.say}</span>
              <MessageCircle />
            </button>
            {embedded.accept && (
              <button className="vt-yes" onClick={embedded.accept.run}>
                {embedded.accept.label}
                <ArrowRight />
              </button>
            )}
          </div>
        )}
        {tip?.id === guideId && (
          <div
            className="vt-hover"
            role="tooltip"
            style={{
              left: Math.min(tip.x + 16, innerWidth - 276),
              top: Math.min(tip.y + 18, innerHeight - 190),
            }}
          >
            <b>{guideName} · 예약 안내</b>
            <span>눌러서 대화하기</span>
          </div>
        )}
        {embedded && selected && (
          <div className="vt-card">
            <b>{title(selected)}</b>
            <span>{[types[selected.kind], roomTitle].join(' · ')}</span>
            {(selected.spec || pc?.spec) && (
              <div className="vt-spec">
                <Cpu />
                {selected.spec || pc?.spec}
              </div>
            )}
            {chair && !failed && !seated && (
              <button className="vt-seat" onClick={() => takeSeat(chair)}>
                <Armchair />이 자리에서 보기
              </button>
            )}
            <button className="vt-x" aria-label="집기 정보 닫기" onClick={() => choose()}>
              <X />
            </button>
          </div>
        )}
        {tip && pointed && (
          <div
            className="vt-hover"
            role="tooltip"
            style={{
              left: Math.min(tip.x + 16, innerWidth - 276),
              top: Math.min(tip.y + 18, innerHeight - 190),
            }}
          >
            <b>{title(pointed)}</b>
            {pointed.spec && <span>{pointed.spec}</span>}
            {perks[pointed.kind] && (
              <ul>
                {perks[pointed.kind]!.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            )}
          </div>
        )}
        {walking && !ambient && (
          <>
            <div className="vt-location" role="status">
              <MapPin />
              {corridor ? '복도' : titleOf(current)}
              {seated ? ' · 앉은 시점' : playback === 'finished' ? ' · 투어 완료' : ''}
            </div>
            {!embedded && !seated && playback !== 'blocked' && (
              <button
                className="vt-guide"
                onClick={() => {
                  setId('')
                  setFocus(null)
                  toggle()
                }}
              >
                {playback === 'playing' ? (
                  <>
                    <Pause />
                    자동 투어 일시정지
                  </>
                ) : playback === 'paused' ? (
                  <>
                    <Play />
                    자동 투어 계속하기
                  </>
                ) : playback === 'finished' ? (
                  <>
                    <RotateCcw />
                    투어 다시 보기
                  </>
                ) : (
                  <>
                    <Play />
                    자동 투어 시작
                  </>
                )}
                {(playback === 'playing' || playback === 'paused') && (
                  <span style={{ transform: 'scaleX(' + progress + ')' }} />
                )}
              </button>
            )}
            {seated ? (
              <button className="vt-rise" onClick={() => sit(null)}>
                <Footprints />
                일어서기
              </button>
            ) : embedded ? null : (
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
                      if (e.detail === 0) {
                        interrupt()
                        setPose((p) => walkStep(p, obstacles, new Set([action]), 0.12))
                      }
                    }}
                  >
                    <Icon />
                  </button>
                ))}
              </div>
            )}
          </>
        )}
        {!failed && chrome && (
          <span className="vt-tip">
            <MousePointer2 />
            {icon}
          </span>
        )}
        {!failed && chrome && !seated && (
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
      {chrome && (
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
              {selected ? title(selected) : corridor ? '복도' : area ? roomTitle : 'AI 실습실'}
              {!selected && sign && (
                <span>
                  <Users />
                  최대 {capacity[sign]}명
                </span>
              )}
            </div>
            {rental && (
              <div className="vt-included">
                <Check />
                대관료 포함 · 추가 비용 없음
              </div>
            )}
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
                {perks[selected.kind] && (
                  <ul className="vt-perks">
                    {perks[selected.kind]!.map((line) => (
                      <li key={line}>{line}</li>
                    ))}
                  </ul>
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
                    <p>
                      {failed
                        ? '실습실별 정원과 장비 목록을 확인하세요.'
                        : '실습실을 선택해 들어가거나, 모형에서 좌석을 눌러 자리별 시야와 장비를 확인하세요.'}
                    </p>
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
                    {failed
                      ? '집기를 선택하면 사양과 사용 안내가 표시됩니다.'
                      : sign
                        ? '실습 좌석을 선택해 PC 사양과 자리에서 보이는 풍경을 확인하세요.'
                        : area === '방 2 창고'
                          ? 'B실 안쪽의 문 없는 통로로 연결되는 수납 공간입니다.'
                          : playback === 'playing'
                            ? corridor
                              ? '복도에서 A실과 B실로 들어갈 수 있어요.'
                              : data.route
                                ? '자동 투어로 301호를 차례로 둘러봅니다.'
                                : '로비에서 복도를 지나 A실을 둘러보고 B실 안쪽까지 걸어갑니다.'
                            : playback === 'blocked'
                              ? '통로가 막혀 자동 투어를 시작할 수 없어요. 위에서 공간을 선택하세요.'
                              : '공간을 선택해 이동하거나 집기를 눌러 자세히 살펴보세요.'}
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
          {action ? (
            <div className="vt-footer">
              <button onClick={action.run}>
                <CalendarDays />
                {action.label}
                <ArrowRight />
              </button>
            </div>
          ) : (
            reserve && (
              <div className="vt-footer">
                <button onClick={() => reserve(open)}>
                  <CalendarDays />
                  {open ? open + '실 예약 일정 보기' : '예약 일정 보기'}
                  <ArrowRight />
                </button>
              </div>
            )
          )}
        </div>
      )}
    </div>
  )
  if (embedded)
    return (
      <div
        className={'vt vt-embed' + (ride.ready ? '' : ' vt-still')}
        role="region"
        aria-label="301호 공간 투어"
      >
        {body}
        {!failed && curtain && <Loader step={3} done={lit} gone={() => setCurtain(false)} />}
      </div>
    )
  return (
    <dialog
      ref={dialog}
      className={ambient ? 'vt vt-ambient' : 'vt'}
      aria-label="301호 공간 투어"
      onCancel={(e) => {
        e.preventDefault()
        if (seated) sit(null)
        else if (selected) choose()
        else close?.()
      }}
    >
      {body}
    </dialog>
  )
}
