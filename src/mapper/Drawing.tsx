import { ArrowDown, ArrowUp, Check, Move, MoveHorizontal, MoveVertical } from 'lucide-react'
import type { PointerEventHandler } from 'react'
import type { Camera, Project } from './project'
import {
  columns,
  bottomWidth,
  topWidth,
  depth,
  footprint,
  eastAt,
  thickness,
  structure,
  storageBay,
  glassPassage,
  exposedGlassSides,
  doorIds,
  doorway,
  glassSides,
  type Segment,
} from './room'
import { names, type Target } from './architecture'

const outline = footprint.map((p) => p.join(',')).join(' ')
const ink = { wall: '#344154', partition: '#556579', glass: '#479da8', window: '#557996' }

function Wall({ w }: { w: Segment }) {
  const { kind, x, y, x2, y2 } = w
  const length = Math.hypot(x2 - x, y2 - y)
  const panels = Math.ceil(length / 1.42)
  const pane = kind === 'window' || kind === 'glass'
  return (
    <g transform={`translate(${x} ${y}) rotate(${(Math.atan2(y2 - y, x2 - x) * 180) / Math.PI})`}>
      <line
        x2={length}
        strokeWidth={thickness[kind]}
        stroke={ink[kind]}
        strokeLinecap={w.handle === 'west2' ? 'butt' : 'square'}
      />
      {pane && (
        <>
          <line
            x2={length}
            strokeWidth={thickness[kind] * 0.56}
            stroke={kind === 'glass' ? '#dafafa' : '#e4f3ff'}
          />
          {Array.from({ length: panels + 1 }, (_, i) => (
            <rect
              key={i}
              x={(length * i) / panels - 0.028}
              y={-0.077}
              width=".056"
              height=".154"
              fill={ink[kind]}
            />
          ))}
        </>
      )}
    </g>
  )
}

function Dimension({
  x,
  y,
  length,
  vertical = false,
  size,
}: {
  x: number
  y: number
  length: number
  vertical?: boolean
  size: number
}) {
  const value = (length * 1000).toLocaleString('en-US')
  return (
    <g transform={`translate(${x} ${y}) rotate(${vertical ? 90 : 0})`}>
      <path
        d={`M0 -.16V.16 M0 0H${length} M${length} -.16V.16 M-.085 .085l.17 -.17 M${length - 0.085} .085l.17 -.17`}
        fill="none"
        stroke="#9cabbf"
        strokeWidth={size * 0.072}
      />
      <rect
        x={length / 2 - size * 2.1}
        y={-size * 0.67}
        width={size * 4.2}
        height={size * 1.34}
        fill="#f3f6fa"
      />
      <text x={length / 2} y={size * 0.34} fontSize={size} fontWeight="550" fill="#687990">
        {value}
      </text>
    </g>
  )
}

export function Drawing({
  project,
  scale,
  editing,
  compact = false,
  furnished = false,
}: {
  project: Pick<Project, 'layout' | 'doors' | 'showPartitions'>
  scale: number
  editing: boolean
  compact?: boolean
  furnished?: boolean
}) {
  const { layout, showPartitions } = project
  const { walls, doors } = structure(layout, showPartitions, project.doors)
  const { left, top, right, bottom, east1, west2, west3, lobby, north2, south3 } = layout
  const bay = storageBay(layout)
  const gap = glassPassage(layout)
  const ThroughGlass = gap.upright ? MoveHorizontal : MoveVertical
  const arrow = Math.min(0.42, 22 / scale)
  const small = Math.min(12 / scale, 0.38)
  return (
    <g textAnchor="middle" className="drawing">
      <defs>
        <clipPath id="outline">
          <polygon points={outline} />
        </clipPath>
        <pattern id="tiles" patternUnits="userSpaceOnUse" width="1" height="1">
          <path d="M0 1V0H1" fill="none" stroke="#e6ebf1" strokeWidth=".016" />
        </pattern>
      </defs>
      {!compact && (
        <>
          <Dimension x={0} y={-0.75} length={topWidth} size={small} />
          <Dimension x={0} y={depth + 0.75} length={bottomWidth} size={small} />
          <Dimension x={topWidth + 0.75} y={0} vertical length={depth} size={small} />
        </>
      )}
      <polygon points={outline} fill="#fff" className="slab" />
      {showPartitions && (
        <>
          <path
            d={`M0 0H${west3}V${south3}H${eastAt(south3)}L${eastAt(north2)} ${north2}H${west2}V${lobby}H0Z`}
            fill="#f8fbff"
          />
          <rect x={left} y={top} width={right - left} height={bottom - top} fill="#e9f8fa" />
          <rect x={east1} y={lobby} width={bay.width} height={depth - lobby} fill="#e3f6ed" />
        </>
      )}
      <polygon points={outline} fill="url(#tiles)" />
      <g stroke="#899aac" strokeWidth=".023" fill="none">
        {doors.map(({ x, y, angle, sweep, size }, i) => (
          <g key={i} transform={`translate(${x} ${y}) rotate(${angle}) scale(${size} ${size * sweep})`}>
            <path d="M1 0A1 1 0 0 1 0 1" strokeDasharray=".064 .045" />
            <path d="M0 0V1" stroke="#5c7186" strokeWidth=".05" />
          </g>
        ))}
      </g>
      {walls.map((w, i) => (
        <Wall key={i} w={w} />
      ))}
      {columns.map(({ x, y }, i) => (
        <g key={i}>
          <rect x={x - 0.35} y={y - 0.35} width=".7" height=".7" rx=".025" fill="#344154" />
          <rect x={x - 0.28} y={y - 0.28} width=".56" height=".56" fill="#68778b" />
        </g>
      ))}
      <g fill="#728198" fontSize={Math.min(15 / scale, 0.43)} fontWeight="650">
        {showPartitions ? (
          <>
            <text x={left * 0.51} y={lobby - 0.89}>
              로비
            </text>
            {!editing && (
              <text
                x={(left + right) / 2}
                y={top + (bottom - top) * 0.73}
                fill="#388791"
                fontSize={Math.min(14 / scale, (right - left) * 0.18)}
              >
                유리방
              </text>
            )}
            <text x={east1 * 0.48} y={(depth + lobby) / 2 + 0.1}>
              방 1
            </text>
            <g
              transform={`translate(${(east1 + west2) / 2} ${(depth + lobby) / 2})`}
              fill="#15715e"
              fontSize={Math.min(15 / scale, bay.width * 0.24, (depth - lobby) * 0.24)}
              aria-label="방 2 창고"
            >
              <text y="-.55em" fontSize="0.8em" fontWeight="550">
                방 2
              </text>
              <text y=".85em">창고</text>
            </g>
            <MoveHorizontal
              x={west2 - arrow / 2}
              y={(bay.start + bay.end - arrow) / 2}
              width={arrow}
              height={arrow}
              color="#18866d"
            />
            <ThroughGlass
              x={gap.x - arrow / 2}
              y={gap.y - arrow / 2}
              width={arrow}
              height={arrow}
              color="#18866d"
            />
            <text x={furnished ? west2 + 0.98 : (12.65 + west2) / 2} y={(depth + north2) / 2 + 0.1}>
              {furnished ? 'B실' : '방 2'}
            </text>
            <text x={furnished ? west3 + 0.98 : (13.12 + west3) / 2} y={south3 / 2 + 0.1}>
              {furnished ? 'A실' : '방 3'}
            </text>
          </>
        ) : (
          <text x={6.35} y={4.65}>
            301호
          </text>
        )}
        {!compact && (
          <g transform={`translate(0 ${doors[0].centerY - 1})`}>
            <text x="-.88" y=".85" fontSize={small} fill="#586a81">
              출입구
            </text>
            <path
              d="M-1.19 1.095H-.49m-.18 -.13 .18 .13-.18 .13"
              stroke="#60728a"
              strokeWidth=".035"
              fill="none"
            />
          </g>
        )}
      </g>
    </g>
  )
}

export function Cone({ camera, scale }: { camera: Camera; scale: number }) {
  const { x, y, heading, hfov } = camera
  const half = (hfov * Math.PI) / 360
  const r = Math.max(2.65, 66 / scale)
  const w = Math.sin(half) * r,
    h = -Math.cos(half) * r
  return (
    <g clipPath="url(#outline)" pointerEvents="none">
      <g transform={`translate(${x} ${y}) rotate(${heading})`}>
        <defs>
          <radialGradient id="beam" gradientUnits="userSpaceOnUse" cx={0} cy={0} r={r}>
            <stop stopColor="#2362ff" stopOpacity=".42" />
            <stop offset="1" stopColor="#4389ff" stopOpacity=".09" />
          </radialGradient>
        </defs>
        <path
          d={`M0 0L${-w} ${h}A${r} ${r} 0 0 1 ${w} ${h}Z`}
          fill="url(#beam)"
          stroke="#4b87ff"
          strokeOpacity=".72"
          strokeWidth={1.2 / scale}
        />
      </g>
    </g>
  )
}
type Start = PointerEventHandler<SVGGElement>
export function Marker({
  camera,
  active,
  scale,
  start,
}: {
  camera: Camera
  active: boolean
  scale: number
  start: Start
}) {
  const { x, y, heading, id, confirmed } = camera
  const unit = Math.max(0.65, Math.min(1, scale / 40)) / scale
  const fill = active ? '#2559ec' : confirmed ? '#07866f' : '#334158'
  return (
    <g
      transform={`translate(${x} ${y}) scale(${unit})`}
      className="marker"
      onPointerDown={start}
      data-id={id}
    >
      <title>
        카메라 {id} · {confirmed ? '확정' : '미확정'}
      </title>
      <circle r="23" fill="transparent" />
      {active && <circle r="22" fill="#2660ff" fillOpacity=".19" stroke="#4079ff" strokeOpacity=".52" />}
      {!active && (
        <path
          transform={`rotate(${heading})`}
          d="M-6 -17L0 -26L6 -17Z"
          stroke="#fff"
          strokeLinejoin="round"
          strokeWidth="1.3"
          fill={fill}
        />
      )}
      <circle className="pin" r={active ? 17 : 15} fill={fill} stroke="#fff" strokeWidth="2.1" />
      <text y="5.25" fontSize={active ? 16 : 14.5} fontWeight="750" fill="white" textAnchor="middle">
        {id}
      </text>
      {confirmed && (
        <g transform="translate(12 11)">
          <circle r={7.8} fill="#07866f" stroke="white" strokeWidth="1.4" />
          <Check x={-5.5} y={-5.5} width={11} height={11} strokeWidth={3.6} color="white" />
        </g>
      )}
    </g>
  )
}

export function Bearing({
  camera,
  scale,
  length,
  start,
}: {
  camera: Camera
  scale: number
  length: number
  start: Start
}) {
  return (
    <g transform={`translate(${camera.x} ${camera.y}) rotate(${camera.heading}) scale(${1 / scale})`}>
      <line
        y1={-14}
        y2={-length}
        stroke="#2559ec"
        strokeWidth="1.6"
        strokeDasharray="5 4"
        pointerEvents="none"
      />
      <g transform={`translate(0 ${-length})`} className="bearing" onPointerDown={start}>
        <title>끌어서 촬영 방향 회전</title>
        <circle r="17" fill="transparent" />
        <circle className="pin" r="7.5" fill="white" stroke="#2559ec" strokeWidth="3" />
      </g>
    </g>
  )
}

function PassageHandle({
  id,
  side,
  width,
  transform,
  scale,
  active,
  start,
}: {
  id: 'passage' | 'glassPassage'
  side: (typeof glassSides)[number]
  width: number
  transform: string
  scale: number
  active: Target
  start: (key: Target) => Start
}) {
  const vertical = side === 'left' || side === 'right'
  const Icon = vertical ? MoveVertical : MoveHorizontal
  const x = vertical ? (side === 'left' ? -83 : 16) : -33.5
  const y = vertical ? 0 : -27
  const half = width / (2 * scale)
  return (
    <g
      className={`wall-edit slide-${vertical ? 'y' : 'x'} passage-handle${active === id ? ' chosen' : ''}`}
      data-wall={id}
      transform={transform}
      onPointerDown={start(id)}
    >
      <title>
        {names[id]} · {vertical ? '위아래' : '좌우'}로 끌어 위치 조정
      </title>
      <path
        transform={side === 'left' ? 'scale(-1 1)' : vertical ? undefined : 'rotate(-90)'}
        d={`M3 ${-half}h7m-7 ${2 * half}h7`}
        stroke="#21967e"
        fill="none"
        strokeWidth="1.4"
      />
      <rect className="passage-hit" x={-16} y={-16} width={32} height={32} />
      <rect x={x} y={y - 12} width={67} height={24} rx={7} />
      <Icon x={x + 4} y={y - 7} width={14} height={14} />
      <text x={x + 39} y={y + 4.5} fontSize={12.5} fontWeight={650} fill="currentColor" textAnchor="middle">
        {Math.round(width * 100)} cm
      </text>
    </g>
  )
}

export function WallsEditor({
  project,
  scale,
  active,
  start,
}: {
  project: Project
  scale: number
  active: Target
  start: (key: Target) => Start
}) {
  const { layout, doors } = project
  const { north2, south3, left, right, top, bottom, attached, west2 } = layout
  const bay = storageBay(layout)
  const shell = structure(layout, true, doors)
  const gap = glassPassage(layout)
  const k = Math.min(1 / scale, 0.032)
  const sideHandles = exposedGlassSides(layout).map((side) => {
    const vertical = side === 'left' || side === 'right'
    let a = vertical ? top : left,
      b = vertical ? bottom : right
    if (gap.side === side) {
      if (gap.cutStart - a > b - gap.cutEnd) b = gap.cutStart
      else a = gap.cutEnd
    }
    const mid = (a + b) / 2
    return { side, vertical, x: vertical ? layout[side] : mid, y: vertical ? mid : layout[side] }
  })
  const joined = north2 === south3
  // Place controls on intact segments rather than on top of a door opening.
  function handleAt(key: Target, fraction = 0.5): [Target, number, number, typeof Move] {
    const vertical = key === 'east1' || key === 'west2' || key === 'west3'
    const segments = shell.walls.filter(
      (s) => s.handle === key || (s.handle === 'split' && (key === 'south3' || key === 'north2')),
    )
    const length = (s: (typeof segments)[number]) => s.x2 - s.x + s.y2 - s.y
    const longest = segments.sort((a, b) => length(b) - length(a))[0]
    const { x, y, x2, y2 } = longest
    const icon =
      joined && key === 'north2'
        ? ArrowDown
        : joined && key === 'south3'
          ? ArrowUp
          : vertical
            ? MoveHorizontal
            : MoveVertical
    return [key, x + (x2 - x) * fraction, y + (y2 - y) * fraction, icon]
  }
  const handles: [Target, number, number, typeof Move][] = [
    handleAt('east1'),
    handleAt('west2'),
    handleAt('west3'),
    handleAt('lobby'),
    handleAt('south3', joined ? 0.29 : 0.4),
    handleAt('north2', joined ? 0.71 : 0.63),
    ['glass', (left + right) / 2, (top + bottom) / 2, attached ? MoveVertical : Move],
  ]
  const at = (x: number, y: number) => `translate(${x} ${y}) scale(${k})`
  return (
    <g className="architecture-drawing">
      {shell.walls
        .filter((w) => w.handle)
        .map((w, i) => {
          const key = w.handle!
          const boundary = key === 'south3' || key === 'north2' || key === 'split'
          const chosen =
            key === active ||
            (boundary && active === 'split') ||
            (key === 'split' && (active === 'north2' || active === 'south3')) ||
            (attached && active === 'right' && key === 'west3') ||
            (['glass', 'nw', 'se'].includes(active) && glassSides.some((side) => side === key))
          const line = { x1: w.x, x2: w.x2, y1: w.y, y2: w.y2 }
          return (
            <g key={i} onPointerDown={start(key)} className={w.x === w.x2 ? 'slide-x' : 'slide-y'}>
              <title>{names[key]}</title>
              {chosen && <line {...line} stroke="#265beb" strokeWidth={Math.max(0.11, 5 / scale)} />}
              <line {...line} stroke="transparent" strokeWidth={Math.max(0.2, 17 * k)} />
            </g>
          )
        })}
      {handles.map(([key, x, y, Icon]) => (
        <g
          className={'wall-edit ' + (key === active ? 'chosen' : '')}
          key={key}
          data-wall={key}
          transform={at(x, y)}
          onPointerDown={start(key)}
        >
          <title>{names[key]}</title>
          <circle r={key === active ? 16 : 13} />
          <Icon x={-9} y={-9} width={18} height={18} />
          {joined && (key === 'north2' || key === 'south3') && (
            <text
              x={0}
              y={key === 'north2' ? 33 : -23}
              textAnchor="middle"
              fill="#476181"
              fontWeight="650"
              fontSize="13"
              letterSpacing="0"
              pointerEvents="none"
            >
              {key === 'north2' ? '방 2' : '방 3'}
            </text>
          )}
        </g>
      ))}
      <PassageHandle
        id="passage"
        side="right"
        width={layout.passageWidth}
        transform={at(west2, (bay.start + bay.end) / 2)}
        scale={k}
        active={active}
        start={start}
      />
      <PassageHandle
        id="glassPassage"
        side={gap.side}
        width={layout.glassPassageWidth}
        transform={at(gap.x, gap.y)}
        scale={k}
        active={active}
        start={start}
      />
      {sideHandles.map(({ side, vertical, x, y }) => (
        <g
          className={'wall-edit ' + (vertical ? 'slide-x' : 'slide-y') + (side === active ? ' chosen' : '')}
          key={side}
          data-wall={side}
          transform={at(x, y)}
          onPointerDown={start(side)}
        >
          <title>{names[side]}</title>
          <rect
            x={vertical ? -4 : -10}
            y={vertical ? -10 : -4}
            width={vertical ? 8 : 20}
            height={vertical ? 20 : 8}
            rx={4}
          />
        </g>
      ))}
      {(['nw', 'se'] as const)
        .filter((key) => key !== 'se' || !attached)
        .map((key) => (
          <g
            key={key}
            transform={key === 'nw' ? at(left, top) : at(right, bottom)}
            className={'wall-edit diagonal ' + (key === active ? 'chosen' : '')}
            data-wall={key}
            onPointerDown={start(key)}
          >
            <title>{names[key]}</title>
            <rect x="-5" y="-5" width="10" height="10" rx="2" />
          </g>
        ))}
      {doorIds.map((key) => {
        const { x, y, centerX, centerY, size, angle, sweep, axis } = doorway(layout, doors, key)
        const Icon = axis === 'x' ? MoveHorizontal : MoveVertical
        const chosen = key === active
        return (
          <g key={key} className={axis === 'x' ? 'slide-x' : 'slide-y'} onPointerDown={start(key)}>
            <title>{names[key]}</title>
            <g transform={`translate(${x} ${y}) rotate(${angle}) scale(${size} ${size * sweep})`}>
              <path
                d="M0 0H1A1 1 0 0 1 0 1Z"
                fill={chosen ? '#2f65ff25' : '#ffab261e'}
                stroke={chosen ? '#2559ec' : '#dd882f'}
                strokeWidth={(chosen ? 2 : 1.25) / (scale * size)}
              />
            </g>
            <g
              className={'wall-edit door-handle ' + (chosen ? 'chosen' : '')}
              transform={at(centerX, centerY)}
              data-door={key}
            >
              <circle r={chosen ? 15 : 11.5} />
              <Icon x={-8} y={-8} width={16} height={16} />
            </g>
          </g>
        )
      })}
    </g>
  )
}
