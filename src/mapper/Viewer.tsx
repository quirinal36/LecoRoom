import { useLayoutEffect, useRef, useState } from 'react'
import { Maximize, ScanEye } from 'lucide-react'
import { clamp } from './room'
import { createScene } from './scene'
import { editCamera, files, ids, photo, type Camera } from './project'
import type { Editor } from './useProject'

type ViewerProps = {
  editor: Editor
  pov: boolean
  locked: boolean
  walk?: { pose: Camera; look: (heading: number, pitch: number) => void }
}
export default function Viewer({ editor, pov, locked, walk }: ViewerProps) {
  const { id, project, select, change, begin, end } = editor
  const { layout, doors, showPartitions, cameras } = project
  const current = walk?.pose ?? cameras[ids.indexOf(id)]
  const walking = !!walk
  const ref = useRef<HTMLCanvasElement>(null)
  const scene = useRef<ReturnType<typeof createScene> | null>(null)
  const [error, setError] = useState(false)
  const [opacity, setOpacity] = useState(0)
  useLayoutEffect(() => {
    try {
      scene.current = createScene(ref.current!, pov, walking)
    } catch (e) {
      console.warn(e)
      setError(true)
    }
    return () => {
      scene.current?.cleanup()
      scene.current = null
    }
  }, [pov, walking])
  useLayoutEffect(() => {
    scene.current?.setRoom(layout, doors, showPartitions, project.furniture)
  }, [layout, doors, showPartitions, pov, walking, project.furniture])
  useLayoutEffect(() => {
    scene.current?.update(cameras, current)
  }, [pov, cameras, current, walking])
  const drag = useRef<{ x: number; y: number; heading: number; pitch: number } | null>(null)
  return (
    <div className={'viewer' + (pov ? ' pov' : '') + (walking ? ' walking' : locked ? ' locked' : '')}>
      <div className="frame">
        <canvas
          ref={ref}
          aria-label={walking ? '301호 둘러보기' : pov ? '가상 촬영 화면' : '301호 3D 모형'}
          onPointerDown={(e) => {
            if ((locked && !walk) || !pov || drag.current || e.button !== 0) return
            e.currentTarget.setPointerCapture(e.pointerId)
            drag.current = { x: e.clientX, y: e.clientY, heading: current.heading, pitch: current.pitch }
            if (!walk) begin()
          }}
          onPointerMove={(e) => {
            const start = drag.current
            if ((locked && !walk) || !start || !e.currentTarget.hasPointerCapture(e.pointerId)) return
            const factor = current.hfov / e.currentTarget.clientWidth
            if (walk) {
              walk.look((start.x - e.clientX) * factor, (e.clientY - start.y) * factor)
              start.x = e.clientX
              start.y = e.clientY
              return
            }
            change(
              editCamera(project, id, {
                heading: ((Math.round(start.heading - (e.clientX - start.x) * factor) % 360) + 360) % 360,
                pitch: clamp(Math.round(start.pitch + (e.clientY - start.y) * factor), -85, 85),
              }),
            )
          }}
          onLostPointerCapture={() => {
            drag.current = null
            if (!walk) end()
          }}
        />
        {!pov &&
          !error &&
          cameras.map((c) => (
            <button
              key={c.id}
              className={`pin3d ${c.id === id ? 'active' : c.confirmed ? 'confirmed' : ''}`}
              data-id={c.id}
              aria-label={`3D 카메라 ${c.id}`}
              onClick={() => select(c.id)}
            >
              {c.id}
            </button>
          ))}
        {pov && !error && (
          <>
            {!walking && (
              <img className="overlay" alt="" style={{ opacity: opacity / 100 }} src={files + photo(id)} />
            )}
            <span className="crosshair" />
          </>
        )}
      </div>
      {pov && !walking && !error && (
        <label className="overlay-control">
          사진 겹치기
          <input
            type="range"
            min="0"
            max="100"
            aria-label="사진 불투명도"
            style={{ backgroundSize: opacity + '% 100%' }}
            value={opacity}
            onChange={(e) => setOpacity(e.target.valueAsNumber)}
          />
          <span>{opacity}%</span>
        </label>
      )}
      {!pov && (
        <button
          className="reset-view floating"
          onClick={() => scene.current?.reset()}
          title="기본 시점"
          aria-label="기본 시점"
        >
          <Maximize />
        </button>
      )}
      {error && (
        <div className="webgl-error">
          <ScanEye />
          3D를 표시하려면 WebGL 2를 지원하는 브라우저에서 그래픽 가속을 켜세요. 평면도에서는 계속 편집할 수
          있습니다.
        </div>
      )}
    </div>
  )
}
