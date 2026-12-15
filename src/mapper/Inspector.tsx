import { useState } from 'react'
import {
  ArrowLeftRight,
  Camera as CameraIcon,
  Check,
  ChevronLeft,
  ChevronRight,
  CircleCheck,
  Expand,
  RotateCcw,
} from 'lucide-react'
import { ceiling, clamp, constrain, depth, eastAt, round } from './room'
import { editCamera, files, ids, initial, photo, type Camera } from './project'
import type { Editor } from './useProject'
import StructurePanel from './StructurePanel'
import type { EditMode } from './architecture'

type Field = 'x' | 'y' | 'height' | 'heading' | 'pitch' | 'hfov'
type Config = [Field, string, number, number]
const angles: Config[] = [
  ['heading', '촬영 방향', 0, 359],
  ['hfov', '수평 화각', 20, 145],
  ['pitch', '상하 각도', -85, 85],
]
function NumberBox({
  config,
  value,
  update,
  angle = false,
}: {
  config: Config
  value: number
  update: (v: number) => void
  angle?: boolean
}) {
  const [draft, setDraft] = useState<string | null>(null)
  const [field, label, min, max] = config
  const formatted = angle ? String(value) : value.toFixed(2)
  return (
    <div className="number-box">
      <input
        type="number"
        name={field}
        inputMode={angle ? 'numeric' : 'decimal'}
        aria-label={label}
        min={min}
        max={max}
        step={angle ? 1 : 0.01}
        value={draft ?? formatted}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur()
          if (e.key === 'Escape') {
            e.currentTarget.value = formatted
            e.currentTarget.blur()
          }
        }}
        onBlur={(e) => {
          const v = e.currentTarget.valueAsNumber
          if (Number.isFinite(v)) update(clamp(angle ? Math.round(v) : round(v), min, max))
          setDraft(null)
        }}
      />
      <span>{angle ? '°' : 'm'}</span>
    </div>
  )
}

export type PhotoControls = {
  editor: Editor
  mode: EditMode | null
  step: (offset: number) => void
  preview: () => void
  swap: () => void
  confirm: () => void
}
export function PhotoPreview({
  editor,
  step,
  preview,
  walking = false,
}: Pick<PhotoControls, 'editor' | 'step' | 'preview'> & { walking?: boolean }) {
  const { id, project } = editor
  const { confirmed } = project.cameras[ids.indexOf(id)]
  const [missing, setMissing] = useState<string>()
  return (
    <>
      <div className="photo-head row">
        <h2>
          <CameraIcon />
          {walking ? '출발 사진' : '카메라'} {id}
        </h2>
        <span className={`state ${confirmed ? 'done' : ''}`}>{confirmed ? '확정' : '미확정'}</span>
        <div className="arrows row">
          <button
            aria-label="이전 사진"
            title={walking ? '이전 사진 위치에서 시작' : '이전 사진 (←)'}
            onClick={() => step(-1)}
          >
            <ChevronLeft />
          </button>
          <button
            aria-label="다음 사진"
            title={walking ? '다음 사진 위치에서 시작' : '다음 사진 (→)'}
            onClick={() => step(1)}
          >
            <ChevronRight />
          </button>
        </div>
      </div>
      <button className="preview" onClick={preview} aria-label={photo(id) + ' 크게 보기'}>
        {missing === id ? (
          <span className="missing">room_imgs/{photo(id)} 파일을 확인하세요.</span>
        ) : (
          <img key={id} src={files + photo(id)} onError={() => setMissing(id)} alt={photo(id)} />
        )}
        <span className="filename">{photo(id)}</span>
        <span className="expand">
          <Expand />
        </span>
      </button>
    </>
  )
}

export default function Inspector({ editor, step, preview, confirm, swap, mode }: PhotoControls) {
  const { project, id, change, begin, end } = editor
  const index = ids.indexOf(id)
  const camera = project.cameras[index]
  const { confirmed } = camera
  const dimensions: Config[] = [
    ['x', 'X 좌표', 0, eastAt(camera.y)],
    ['y', 'Y 좌표', 0, depth],
    ['height', '높이', 0.1, ceiling - 0.05],
  ]
  function update(field: Field, value: number) {
    const patch: Partial<Camera> =
      field === 'x' || field === 'y' ? constrain({ ...camera, [field]: value }) : { [field]: value }
    change(editCamera(project, id, patch))
  }
  return (
    <aside
      className={'inspector' + (mode ? ' architecture' : '')}
      aria-label={mode ? '벽·문 편집' : '카메라 설정'}
    >
      <PhotoPreview editor={editor} step={step} preview={preview} />
      {mode ? (
        <StructurePanel editor={editor} mode={mode} />
      ) : (
        <>
          <div className="settings" key={id}>
            <div className="row">
              <h3>카메라 설정</h3>
              <button className="swap-camera" onClick={swap}>
                <ArrowLeftRight />
                위치 교환
              </button>
              <button
                className="reset-camera"
                title="이 카메라의 초기 추정값 복원"
                onClick={() => change(editCamera(project, id, initial.cameras[index]))}
              >
                <RotateCcw />
                초기화
              </button>
            </div>
            <div className="coordinates">
              {dimensions.map((config) => (
                <label key={config[0]}>
                  {config[1]}
                  <NumberBox config={config} value={camera[config[0]]} update={(v) => update(config[0], v)} />
                </label>
              ))}
            </div>
            <div className="angles">
              {angles.map((config) => {
                const [field, label, min, max] = config
                const value = camera[field]
                return (
                  <div className="angle row" key={field}>
                    <label htmlFor={field}>{label}</label>
                    <input
                      type="range"
                      min={min}
                      max={max}
                      id={field}
                      aria-label={label + ' 슬라이더'}
                      value={value}
                      style={{ backgroundSize: ((value - min) / (max - min)) * 100 + '% 100%' }}
                      onPointerDown={begin}
                      onPointerUp={end}
                      onPointerCancel={end}
                      onLostPointerCapture={end}
                      onChange={(e) => update(field, e.target.valueAsNumber)}
                    />
                    <NumberBox angle config={config} value={value} update={(v) => update(field, v)} />
                  </div>
                )
              })}
            </div>
          </div>
          <button className={'confirm ' + (confirmed ? 'reopen' : 'primary')} onClick={confirm}>
            {confirmed ? (
              <>
                <CircleCheck />
                확정 취소
              </>
            ) : (
              <>
                <Check />
                확정하고 다음 사진
              </>
            )}
          </button>
        </>
      )}
    </aside>
  )
}
