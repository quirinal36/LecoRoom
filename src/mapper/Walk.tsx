import { useMemo } from 'react'
import { useWalk } from './useWalk'
import {
  ArrowDown,
  ArrowUp,
  Camera,
  Footprints,
  MapPin,
  MousePointer2,
  RotateCcw,
  RotateCw,
} from 'lucide-react'
import { Cone, Drawing } from './Drawing'
import { PhotoPreview, type PhotoControls } from './Inspector'
import Viewer from './Viewer'
import { ids } from './project'
import { lookAround, walkArea, walkStep } from './navigation'
import './walk.css'

const pad = [
  ['forward', '앞으로 걷기', ArrowUp],
  ['left', '왼쪽으로 회전', RotateCcw],
  ['back', '뒤로 걷기', ArrowDown],
  ['right', '오른쪽으로 회전', RotateCw],
] as const

type Props = Pick<PhotoControls, 'editor' | 'step' | 'preview'> & { paused: boolean; match: () => void }

export default function Walk({ editor, step, preview, paused, match }: Props) {
  const { project, id } = editor
  const source = project.cameras[ids.indexOf(id)]
  const { pose, setPose, obstacles, pressed, input, reset } = useWalk(project, source, paused)
  const drawing = useMemo(() => <Drawing project={project} editing={false} scale={24} compact />, [project])
  const area = project.showPartitions ? walkArea(project.layout, pose) : '301호'
  return (
    <>
      <section className="stage walk-stage" aria-label="301호 둘러보기">
        <Viewer
          editor={editor}
          pov
          locked
          walk={{ pose, look: (yaw, pitch) => setPose((p) => lookAround(p, yaw, pitch)) }}
        />
        <button
          className="floating walk-home"
          onClick={() => reset.current()}
          title="출발 위치와 방향으로 복귀 (Esc)"
        >
          <RotateCcw /> {id} 위치로
        </button>
        <button className="floating walk-match" onClick={match} title="출발 카메라로 돌아가 사진 겹치기">
          <Camera />
          사진 맞추기
        </button>
        <div className="walk-pad" role="group" aria-label="이동 및 회전">
          {pad.map(([action, label, Icon]) => (
            <button
              key={action}
              aria-label={label}
              title={label}
              className={pressed.has(action) ? 'down' : ''}
              onPointerDown={(e) => {
                if (e.button !== 0) return
                e.currentTarget.setPointerCapture(e.pointerId)
                input.current('touch' + e.pointerId, action)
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
        <div className="walk-guide">
          <MousePointer2 />
          드래그로 둘러보기
        </div>
        <div className="walk-location">
          <MapPin />
          {area}
        </div>
      </section>
      <aside className="inspector walk-inspector" aria-label="둘러보기 안내">
        <section className="walk-location-panel">
          <div className="walk-title row">
            <h2>
              <Footprints />
              현재 위치
            </h2>
            <strong>{area}</strong>
          </div>
          <svg className="walk-map" viewBox="-0.7 -0.7 15 10.7" role="img" aria-label="이동 위치와 보는 방향">
            {drawing}
            <Cone camera={pose} scale={24} />
            <g transform={`translate(${pose.x} ${pose.y}) rotate(${pose.heading})`}>
              <circle r="0.42" fill="#2456ed" stroke="white" strokeWidth=".08" />
              <path d="M0 -.27L.2 .21 0 .12 -.2 .21Z" fill="white" />
            </g>
          </svg>
          <div className="walk-readout">
            <span>
              X <b>{pose.x.toFixed(2)}</b> m
            </span>
            <span>
              Y <b>{pose.y.toFixed(2)}</b> m
            </span>
            <span>
              방향 <b>{Math.round(pose.heading) % 360}°</b>
            </span>
          </div>
        </section>
        <div className="walk-help">
          <span>
            <kbd>↑</kbd>
            <kbd>↓</kbd>앞뒤 이동
          </span>
          <span>
            <kbd>←</kbd>
            <kbd>→</kbd>회전
          </span>
          <span>
            <kbd>A</kbd>
            <kbd>D</kbd>옆걸음
          </span>
          <span>
            <kbd>Shift</kbd>빠르게
          </span>
        </div>
        <PhotoPreview editor={editor} step={step} preview={preview} walking />
      </aside>
    </>
  )
}
