import { useLayoutEffect, useRef, useState, type PointerEvent } from 'react'
import { Maximize, Minus, Plus } from 'lucide-react'
import { Bearing, Cone, Drawing, Marker, WallsEditor } from './Drawing'
import { clamp, constrain, depth, inside, type Point } from './room'
import { dragDoor, isDoor, translate, type EditMode, type Target } from './architecture'
import { editCamera, ids, type Camera, type Id, type Waypoint } from './project'
import type { Editor } from './useProject'
import { Symbols } from './Symbols'
import type { Fixture } from './furniture'

const home = { zoom: 1, x: 0, y: 0 }
type View = typeof home
type Gesture = {
  pointer: number
  move: (point: Point, dx: number, dy: number) => void
  tap?: (point: Point) => void
  origin: Point
  dragged?: boolean
}
type Props = {
  editor: Editor
  hand: boolean
  mode: EditMode | null
  furnishing?: {
    chosen: string[]
    select: (id: string) => void
    move: (f: Fixture, dx: number, dy: number) => void
  }
  routing?: Routing
}
// The tour route as numbered points. Callbacks take absolute positions so a
// drag can keep working from the route as it was on pointer down.
export type Routing = {
  points: Waypoint[]
  blocked: boolean[]
  path: Point[]
  chosen: number
  walker?: Camera
  select: (index: number) => void
  move: (index: number, point: Point, alone: boolean) => void
  insert: (index: number, point: Point) => void
  aim: (index: number, heading: number) => void
}
type Node = { kind: 'point' | 'insert' | 'look'; index: number }
// A walk that returns the way it came has points on top of each other.
export const stacked = (points: Point[], index: number) =>
  points.flatMap((p, i) => (Math.hypot(p.x - points[index].x, p.y - points[index].y) < 0.011 ? [i] : []))
function RouteLayer({
  routing,
  items,
  scale,
  press,
}: {
  routing: Routing
  items: Fixture[]
  scale: number
  press: (e: PointerEvent, node: Node) => void
}) {
  const { points, blocked, path, chosen, walker } = routing
  const unit = Math.min(1 / scale, 0.04)
  const active = points[chosen]
  return (
    <g className="route">
      <g pointerEvents="none" opacity=".5">
        <Symbols items={items.filter((f) => f.visible)} />
      </g>
      <g fill="none" strokeLinecap="round" strokeLinejoin="round" pointerEvents="none">
        {points.slice(1).map((p, i) => (
          <line
            key={i}
            x1={points[i].x}
            y1={points[i].y}
            x2={p.x}
            y2={p.y}
            data-blocked={blocked[i] || undefined}
            stroke={blocked[i] ? '#d8452e' : '#7f93b0'}
            strokeWidth={(blocked[i] ? 3 : 1.4) * unit}
            strokeDasharray={blocked[i] ? undefined : `${5 * unit} ${5 * unit}`}
          />
        ))}
        {path.length > 1 && (
          <polyline
            className="route-path"
            points={path.map((p) => p.x + ',' + p.y).join(' ')}
            stroke="#2559ec"
            strokeOpacity=".8"
            strokeWidth={3.4 * unit}
          />
        )}
      </g>
      {walker && (
        <>
          <Cone camera={walker} scale={scale} />
          <g
            className="route-walker"
            pointerEvents="none"
            transform={`translate(${walker.x} ${walker.y}) rotate(${walker.heading}) scale(${unit})`}
          >
            <circle r="12" fill="#12a48b" stroke="white" strokeWidth="2.2" />
            <path d="M0 -7.5L5.5 5.5 0 3-5.5 5.5Z" fill="white" />
          </g>
        </>
      )}
      {points.slice(1).map((p, i) =>
        Math.hypot(p.x - points[i].x, p.y - points[i].y) * scale < 46 ? null : (
          <g
            key={i}
            className="route-insert"
            data-insert={i + 1}
            transform={`translate(${(points[i].x + p.x) / 2} ${(points[i].y + p.y) / 2}) scale(${unit})`}
            onPointerDown={(e) => press(e, { kind: 'insert', index: i + 1 })}
          >
            <title>끌어서 지점 추가</title>
            <circle r="13" fill="transparent" />
            <circle className="pin" r="6.5" fill="white" stroke="#2559ec" strokeWidth="1.6" />
            <path d="M-3.2 0H3.2M0 -3.2V3.2" stroke="#2559ec" strokeWidth="1.6" />
          </g>
        ),
      )}
      {active?.look !== undefined && (
        <Bearing
          camera={{ ...active, heading: active.look } as Camera}
          scale={scale}
          length={Math.max(52, scale * 1.1)}
          start={(e) => press(e, { kind: 'look', index: chosen })}
        />
      )}
      {points.map((_, top) => {
        const stack = stacked(points, top)
        if (stack.at(-1) !== top) return null
        const on = stack.includes(chosen)
        const i = on ? chosen : top
        const p = points[i]
        const fill = on ? '#2559ec' : p.look !== undefined ? '#b25a12' : '#334158'
        const label = stack.map((n) => n + 1).join('·')
        const r = on ? 13.5 : 11.5
        const half = Math.max(r, label.length * 3.6 + 6)
        return (
          <g
            key={top}
            className="marker"
            data-waypoint={i}
            data-stack={label}
            transform={`translate(${p.x} ${p.y}) scale(${unit})`}
            onPointerDown={(e) => press(e, { kind: 'point', index: i })}
          >
            <title>
              {label}번 지점{p.look !== undefined ? ' · 멈춤' : ''}
              {stack.length > 1 ? ' · 겹친 지점은 함께 이동 (Alt: 하나만)' : ''}
            </title>
            <circle r="20" fill="transparent" />
            {on && (
              <rect
                x={-half - 5.5}
                y="-19"
                width={2 * half + 11}
                height="38"
                rx="19"
                fill="#2660ff"
                fillOpacity=".19"
                stroke="#4079ff"
                strokeOpacity=".52"
              />
            )}
            {p.look !== undefined && !on && (
              <path
                transform={`rotate(${p.look})`}
                d="M-5 -14L0 -22L5 -14Z"
                fill={fill}
                stroke="#fff"
                strokeWidth="1.3"
                strokeLinejoin="round"
              />
            )}
            <rect
              className="pin"
              x={-half}
              y={-r}
              width={2 * half}
              height={2 * r}
              rx={r}
              fill={fill}
              stroke="#fff"
              strokeWidth="2"
            />
            <text
              y="4.3"
              fontSize={label.length > 1 ? 11 : 12.5}
              fontWeight="750"
              fill="white"
              textAnchor="middle"
            >
              {label}
            </text>
          </g>
        )
      })}
    </g>
  )
}

export default function Plan({ editor, hand, mode, furnishing, routing }: Props) {
  const editing = !!mode
  const { project, id, change, select, begin, end } = editor
  const selected = project.cameras[ids.indexOf(id)]
  const ref = useRef<SVGSVGElement>(null)
  const drag = useRef<Gesture | null>(null)
  const [size, resize] = useState({ w: 960, h: 665 })
  const [view, setView] = useState(home)
  const { w, h } = size
  const margin = h < 600 || w < 760 ? 126 : 150
  const fit = Math.max(1, Math.min((w - 14) / 16.55, (h - margin) / 10.8))
  const k = fit * view.zoom
  const cx = w / 2,
    cy = h / 2
  const tx = cx + view.x - 6.43 * k,
    ty = cy + view.y - (depth / 2) * k
  const px = tx + selected.x * k,
    py = ty + selected.y * k
  const radians = (selected.heading * Math.PI) / 180
  // Keep the rotation handle reachable at high zoom and near the floor boundary.
  function available(v: number, pos: number, extent: number, inset: number) {
    if (Math.abs(v) < 1e-6) return Infinity
    return (v > 0 ? extent - inset - pos : pos - inset) / Math.abs(v)
  }
  const reach = Math.max(
    36,
    Math.min(
      Math.max(66, k * 2.65),
      available(Math.sin(radians), px, w, 17),
      available(-Math.cos(radians), py, h, 72),
    ),
  )

  useLayoutEffect(() => {
    const obs = new ResizeObserver(([{ contentRect }]) => {
      resize({ w: contentRect.width, h: contentRect.height })
      setView(home)
    })
    obs.observe(ref.current!)
    return () => obs.disconnect()
  }, [])
  useLayoutEffect(() => {
    if (
      !furnishing &&
      !routing &&
      !editing &&
      !drag.current &&
      (px < 30 || py < 65 || px > w - 30 || py > h - 65)
    ) {
      setView((v) => ({ ...v, x: (6.43 - selected.x) * k, y: (depth / 2 - selected.y) * k }))
    }
  }, [id, selected.x, selected.y])

  function bounded({ zoom, x, y }: View) {
    return {
      zoom,
      x: clamp(x, -7 * fit * zoom, 7 * fit * zoom),
      y: clamp(y, -4.8 * fit * zoom, 4.8 * fit * zoom),
    }
  }
  function zoomAt(next: number, px = cx, py = cy) {
    const zoom = clamp(Math.round(next * 100) / 100, 0.6, 4)
    const factor = zoom / view.zoom
    setView(
      bounded({ zoom, x: (view.x + cx - px) * factor + px - cx, y: (view.y + cy - py) * factor + py - cy }),
    )
  }
  function point(e: { clientX: number; clientY: number }) {
    const rect = ref.current!.getBoundingClientRect()
    return { x: (e.clientX - rect.x - tx) / k, y: (e.clientY - rect.y - ty) / k }
  }
  function down(e: PointerEvent, item?: Camera | 'turn' | Target, fixture?: Fixture, node?: Node) {
    if (drag.current || e.button > 1) return
    e.stopPropagation()
    e.preventDefault()
    if (mode || furnishing || routing) ref.current!.focus({ preventScroll: true })
    const p = point(e)
    ref.current!.setPointerCapture(e.pointerId)
    begin()
    const action: Gesture = {
      pointer: e.pointerId,
      origin: { x: e.clientX, y: e.clientY },
      move: (_, dx, dy) => setView(bounded({ ...view, x: view.x + dx * k, y: view.y + dy * k })),
    }
    drag.current = action
    if (hand || e.button === 1) return
    if (routing) {
      const { points } = routing
      const at = node && points[node.index]
      if (!node) action.tap = (p) => inside(p) && routing.insert(points.length, constrain(p))
      else if (node.kind === 'insert') {
        action.tap = action.move = (p) => routing.insert(node.index, constrain(p))
      } else if (node.kind === 'point' && at) {
        const stack = stacked(points, node.index)
        const again = routing.chosen === node.index
        routing.select(node.index)
        // A second click on a pile steps to the point underneath.
        action.tap = () => again && routing.select(stack[(stack.indexOf(node.index) + 1) % stack.length])
        action.move = (_, dx, dy) =>
          routing.move(node.index, constrain({ x: at.x + dx, y: at.y + dy }), e.altKey)
      } else if (at) {
        action.tap = action.move = ({ x, y }) => {
          if (Math.hypot(x - at.x, y - at.y) * k < 12) return
          const heading = (Math.round((Math.atan2(x - at.x, at.y - y) * 180) / Math.PI) + 360) % 360
          routing.aim(node.index, heading)
        }
      }
      return
    }
    if (furnishing) {
      if (fixture) {
        furnishing.select(fixture.id)
        action.move = (_, dx, dy) => furnishing.move(fixture, dx, dy)
      }
      return
    }
    if (mode) {
      if (typeof item === 'string' && item !== 'turn') {
        const separate = item === 'split' && mode.target !== 'split'
        if (!separate) mode.choose(item)
        const snap = (distance: number) => (Math.round((distance * 100) / mode.step) * mode.step) / 100
        action.move = (_, dx, dy) => {
          if (separate) {
            const wall = dy < 0 ? 'south3' : 'north2'
            mode.choose(wall)
            change(translate(project, wall, 0, snap(dy)))
          } else if (isDoor(item)) change(dragDoor(project, item, snap(dx), snap(dy), Math.min(0.65, 22 / k)))
          else change(translate(project, item, snap(dx), snap(dy)))
        }
      }
    } else if (item === 'turn' || e.shiftKey) {
      const aim = ({ x, y }: Point) => {
        if (Math.hypot(x - selected.x, y - selected.y) * k < 12) return
        const heading = (Math.round((Math.atan2(x - selected.x, selected.y - y) * 180) / Math.PI) + 360) % 360
        change(editCamera(project, id, { heading }))
      }
      action.move = aim
      action.tap = aim
    } else if (typeof item === 'object') {
      select(item.id)
      action.move = (_, dx, dy) =>
        change(editCamera(project, item.id, constrain({ x: item.x + dx, y: item.y + dy })))
    } else if (inside(p)) {
      action.tap = (p) => change(editCamera(project, id, constrain(p)))
    }
  }
  function move(e: PointerEvent) {
    const action = drag.current
    if (action?.pointer !== e.pointerId) return
    const p = point(e)
    const dx = (e.clientX - action.origin.x) / k,
      dy = (e.clientY - action.origin.y) / k
    if (Math.hypot(dx, dy) * k > 3) action.dragged = true
    if (action.dragged) action.move(p, dx, dy)
  }
  function stop(e: PointerEvent, tap: boolean) {
    const action = drag.current
    if (action?.pointer !== e.pointerId) return
    if (tap && !action.dragged) action.tap?.(point(e))
    drag.current = null
    end()
  }

  return (
    <>
      <svg
        className={`floor-plan ${hand ? 'panning' : ''}`}
        tabIndex={-1}
        ref={ref}
        aria-label="301호 평면도"
        role="group"
        onDragOver={(e) => {
          if (!editing && e.dataTransfer.types.includes('application/x-lecoroom-camera') && inside(point(e)))
            e.preventDefault()
        }}
        onDrop={(e) => {
          e.preventDefault()
          const key = e.dataTransfer.getData('application/x-lecoroom-camera') as Id
          const p = point(e)
          if (editing || !ids.includes(key) || !inside(p)) return
          change(editCamera(project, key, constrain(p)))
          select(key)
        }}
        onPointerDown={(e) => down(e)}
        onPointerMove={move}
        onPointerUp={(e) => stop(e, true)}
        onLostPointerCapture={(e) => stop(e, false)}
        onPointerCancel={(e) => stop(e, false)}
        onWheel={(e) => {
          if (drag.current || e.ctrlKey) return
          const rect = e.currentTarget.getBoundingClientRect()
          zoomAt(view.zoom * (e.deltaY > 0 ? 0.9 : 1.1), e.clientX - rect.x, e.clientY - rect.y)
        }}
      >
        <g transform={`translate(${tx} ${ty}) scale(${k})`}>
          <Drawing project={project} scale={k} editing={editing} furnished={!!furnishing || !!routing} />
          {routing ? (
            <RouteLayer
              routing={routing}
              items={project.furniture}
              scale={k}
              press={(e, node) => down(e, undefined, undefined, node)}
            />
          ) : furnishing ? (
            <Symbols
              items={project.furniture}
              chosen={furnishing.chosen}
              press={(e, f) => down(e, undefined, f)}
            />
          ) : mode ? (
            <>
              <g pointerEvents="none" opacity=".6">
                <Cone camera={selected} scale={k} />
                <g transform={`translate(${selected.x} ${selected.y}) scale(${Math.min(1 / k, 0.033)})`}>
                  <circle r="12" fill="#324159" stroke="white" strokeWidth={2} />
                  <text y="4.5" textAnchor="middle" fontWeight={700} fontSize={13} fill="white">
                    {selected.id}
                  </text>
                </g>
              </g>
              <WallsEditor
                project={project}
                scale={k}
                active={mode.target}
                start={(key) => (e) => down(e, key)}
              />
            </>
          ) : (
            <>
              <Cone camera={selected} scale={k} />
              {project.cameras
                .filter((c) => c.id !== id)
                .map((c) => (
                  <Marker camera={c} key={c.id} scale={k} active={false} start={(e) => down(e, c)} />
                ))}
              <Bearing camera={selected} scale={k} length={reach} start={(e) => down(e, 'turn')} />
              <Marker camera={selected} scale={k} active start={(e) => down(e, selected)} />
            </>
          )}
        </g>
      </svg>
      <div className="north" aria-label="도면 북쪽">
        N
        <svg width="20" height="25" viewBox="0 0 20 25" aria-hidden="true">
          <path d="M10 1 1 23l9-5 9 5Z" fill="#a9b5c8" />
          <path d="M10 1 1 23l9-5Z" fill="#3a485e" />
        </svg>
      </div>
      <div className="scale" style={{ width: k }}>
        1 m
      </div>
      <div className="floating zoom">
        <button aria-label="축소" disabled={view.zoom <= 0.6} onClick={() => zoomAt(view.zoom - 0.2)}>
          <Minus />
        </button>
        <button className="zoom-label" title="100%로 재설정" onClick={() => setView(home)}>
          {Math.round(view.zoom * 100)}%
        </button>
        <button aria-label="확대" disabled={view.zoom >= 4} onClick={() => zoomAt(view.zoom + 0.2)}>
          <Plus />
        </button>
        <span className="divider" />
        <button aria-label="화면에 맞추기" title="화면에 맞추기" onClick={() => setView(home)}>
          <Maximize />
        </button>
      </div>
    </>
  )
}
