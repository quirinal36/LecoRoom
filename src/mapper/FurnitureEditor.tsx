import { useEffect, useRef, useState } from 'react'
import {
  Armchair,
  ArrowLeft,
  Box,
  ConciergeBell,
  Copy,
  Download,
  Eye,
  ImagePlus,
  Plus,
  Redo2,
  RotateCw,
  Trash2,
  Undo2,
  X,
} from 'lucide-react'
import Plan from './Plan'
import { kinds, types, fits, item, station, transform, maxItems, type Fixture, type Kind } from './furniture'
import { publicTour, tourSchema, type TourData } from './project'
import { round } from './room'
import { walkArea } from './navigation'
import type { Editor } from './useProject'
import Tour from '../tour/Tour'
import { titleOf, contents, placeDesk, staffFits } from '../tour/space'
import './furniture.css'

const uid = () => crypto.randomUUID()
const dimensions = [
  ['x', 'X 위치'],
  ['y', 'Y 위치'],
  ['z', '바닥에서'],
  ['width', '너비'],
  ['depth', '깊이'],
  ['height', '높이'],
  ['angle', '회전'],
] as const
export function Measure({
  label,
  value,
  degree,
  commit,
}: {
  label: string
  value: number
  degree: boolean
  commit: (n: number) => void
}) {
  const n = degree ? value : Math.round(value * 100)
  const [draft, setDraft] = useState(String(n))
  useEffect(() => setDraft(String(n)), [n])
  return (
    <label>
      {label}
      <span>
        <input
          type="number"
          aria-label={label}
          step="1"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={() => {
            setDraft(String(n))
            if (draft !== '' && isFinite(+draft) && +draft !== n)
              commit(degree ? Math.round(+draft) : round(+draft / 100))
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur()
            if (e.key === 'Escape') setDraft(String(n))
          }}
        />
        {degree ? '°' : 'cm'}
      </span>
    </label>
  )
}

// Re-encode selected product images to keep the public file small and omit EXIF.
async function thumbnail(file: File) {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 15_000_000) throw Error()
  const bitmap = await createImageBitmap(file)
  const canvas = document.createElement('canvas')
  const size = Math.min(1, 640 / Math.max(bitmap.width, bitmap.height))
  canvas.width = Math.max(1, Math.round(bitmap.width * size))
  canvas.height = Math.max(1, Math.round(bitmap.height * size))
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()
  const url = canvas.toDataURL('image/webp', 0.78)
  if (url.length > 200000) throw Error()
  return url
}

// Returns false when the public file would not be accepted by the booking site.
export function downloadTour(data: TourData) {
  if (!tourSchema.safeParse(data).success) return false
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([JSON.stringify(data)], { type: 'application/json' }))
  a.download = '301-tour.json'
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
  return true
}

export default function FurnitureEditor({
  editor,
  close,
  download,
}: {
  editor: Editor
  close: () => void
  download: () => void
}) {
  const { project, change, travel, canTravel, failed } = editor
  const list = project.furniture
  const [id, select] = useState(list[0]?.id ?? '')
  const [linked, link] = useState(true)
  const [preview, show] = useState(false)
  const [notice, warn] = useState('')
  const [kind, pick] = useState<Kind | 'station'>('station')
  const [count, setCount] = useState(1)
  const copy = useRef<Fixture[]>([])
  const latest = useRef(editor)
  latest.current = editor
  const active = list.find((f) => f.id === id)
  const group = (f: Fixture) => (linked && f.group ? list.filter((p) => p.group === f.group) : [f])
  const current = active ? group(active) : []
  const data = publicTour(project)
  const desk = list.find((f) => f.kind === 'counter')

  function update(changes: Fixture[], extra = false) {
    if (!changes.every(fits)) {
      warn('집기 전체가 외벽과 천장 안에 들어오도록 조정해 주세요.')
      return
    }
    if (extra && list.length + changes.length > maxItems) {
      warn('한 도면에 집기 300개까지 배치할 수 있습니다.')
      return
    }
    warn('')
    change({
      ...project,
      furniture: extra ? [...list, ...changes] : list.map((f) => changes.find((c) => c.id === f.id) ?? f),
    })
    if (extra) select(changes[0].id)
  }
  function patch(values: Partial<Fixture>) {
    if (active) update([{ ...active, ...values }])
  }
  function move(f: Fixture, dx = 0, dy = 0, degrees = 0) {
    const items = group(f)
    const pivot =
      items.length > 1
        ? {
            x: round(items.reduce((sum, p) => sum + p.x, 0) / items.length),
            y: round(items.reduce((sum, p) => sum + p.y, 0) / items.length),
          }
        : f
    update(transform(items, pivot, dx, dy, degrees))
  }
  function measure(key: (typeof dimensions)[number][0], value: number) {
    if (!active) return
    if (key === 'angle') move(active, 0, 0, value - active.angle)
    else if (key === 'x') move(active, value - active.x, 0)
    else if (key === 'y') move(active, 0, value - active.y)
    else if (key === 'z' ? value < 0 : value < 0.03 || value > 5)
      warn('크기는 3~500cm, 바닥에서의 높이는 0cm 이상으로 입력해 주세요.')
    else if (key === 'height' && active.kind === 'desk' && current.length > 1) {
      update(
        current.map((f) =>
          f === active
            ? { ...f, height: value }
            : f.kind === 'monitor'
              ? { ...f, z: round(f.z + value - active.height) }
              : f,
        ),
      )
    } else patch({ [key]: value })
  }
  function add() {
    const row = Array.from({ length: count }, (_, i) =>
      kind === 'station'
        ? station(uid(), 1.14 + i * 0.98, 2.66)
        : [item(kind, uid(), 1.14 + i * (item(kind, '', 0, 0).width + 0.1), 2.66)],
    )
    update(row.flat(), true)
  }
  // Bring the desk in where the first screen puts it by itself, to be moved from there.
  function addDesk() {
    const placed = placeDesk(project)
    if (!placed || placed.plan.furniture.length > maxItems) {
      warn('로비에 데스크를 놓을 자리가 없습니다. 아래 목록에서 컨시어지 데스크를 골라 추가해 주세요.')
      return
    }
    warn('')
    change(placed.plan)
    select(placed.desk.id)
  }
  function duplicate(items: Fixture[]) {
    if (!items.length) return
    const key = items.length > 1 ? uid() : ''
    const clones = items.map((f) => ({ ...f, id: uid(), group: key, name: (f.name + ' 복사').slice(0, 60) }))
    for (const [dx, dy] of [
      [0.28, 0.28],
      [-0.28, 0.28],
      [0.28, -0.28],
      [-0.28, -0.28],
      [0, 0],
    ]) {
      const next = transform(clones, clones[0], dx, dy)
      if (next.every(fits)) {
        update(next, true)
        return
      }
    }
  }
  function remove() {
    if (!active) return
    change({ ...project, furniture: list.filter((f) => !current.includes(f)) })
    select('')
  }
  async function upload(file: File) {
    if (!active) return
    const key = active.id
    try {
      const image = await thumbnail(file)
      const { project, change } = latest.current
      change({ ...project, furniture: project.furniture.map((f) => (f.id === key ? { ...f, image } : f)) })
      warn('')
    } catch {
      warn('15MB 이하인 JPG, PNG, WebP 사진을 사용해 주세요. 큰 사진은 크기를 줄여 주세요.')
    }
  }
  function exportTour() {
    if (!downloadTour(data)) warn('공개 파일은 1.5MB까지 가능합니다. 소개 사진을 줄여 주세요.')
  }
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (
        preview ||
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLSelectElement ||
        e.target instanceof HTMLTextAreaElement
      )
        return
      if (e.key === 'Escape') {
        close()
        return
      }
      if (e.ctrlKey || e.metaKey) {
        switch (e.code) {
          case 'KeyZ':
            travel(e.shiftKey, true)
            break
          case 'KeyY':
            travel(true, true)
            break
          case 'KeyC':
            copy.current = current
            warn('집기를 복사했습니다. Ctrl+V로 붙여넣으세요.')
            break
          case 'KeyV':
            duplicate(copy.current)
            break
          case 'KeyD':
            duplicate(current)
            break
          default:
            return
        }
        e.preventDefault()
        return
      }
      if (!active) return
      const s = e.shiftKey ? 0.1 : 0.01
      if (e.key.startsWith('Arrow')) {
        e.preventDefault()
        move(
          active,
          e.key === 'ArrowRight' ? s : e.key === 'ArrowLeft' ? -s : 0,
          e.key === 'ArrowDown' ? s : e.key === 'ArrowUp' ? -s : 0,
        )
      } else if (e.code === 'KeyR') move(active, 0, 0, 90)
      else if (e.key === 'Delete' && !e.repeat) remove()
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })
  return (
    <div className="fe">
      <div className="fe-top">
        <button className="secondary" onClick={close}>
          <ArrowLeft />
          편집 완료
        </button>
        <h2>
          <Armchair />
          301호 집기 배치
        </h2>
        <span className={failed ? 'error' : ''}>{failed ? '저장 실패 · 백업 필요' : '자동 저장됨'}</span>
        <button className="secondary" onClick={download}>
          <Download />
          전체 백업
        </button>
        <button className="secondary" onClick={exportTour}>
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
          furnishing={{ chosen: current.map((f) => f.id), select, move }}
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
          <button
            aria-label="90도 회전"
            title="90도 회전 (R)"
            disabled={!active}
            onClick={() => active && move(active, 0, 0, 90)}
          >
            <RotateCw />
          </button>
          <button
            aria-label="복제"
            title="복제 (Ctrl+D)"
            disabled={!active}
            onClick={() => duplicate(current)}
          >
            <Copy />
          </button>
          <button aria-label="삭제" title="삭제 (Delete)" disabled={!active} onClick={remove}>
            <Trash2 />
          </button>
        </div>
        <div className="fe-count">
          {(['방 3', '방 2'] as const).map((area) => (
            <b key={area}>
              {titleOf(area)} · {area}　PC {contents(data, area).filter((f) => f.kind === 'pc').length}대
            </b>
          ))}
        </div>
        <div className="hints">끌어서 배치　방향키 1cm　Shift 10cm　R 회전</div>
      </section>
      <div className="fe-inspector">
        <div className="fe-add">
          <select aria-label="추가할 집기" value={kind} onChange={(e) => pick(e.target.value as typeof kind)}>
            <option value="station">PC 좌석 세트</option>
            {kinds.map((k) => (
              <option key={k} value={k}>
                {types[k]}
              </option>
            ))}
          </select>
          <select aria-label="추가 수량" value={count} onChange={(e) => setCount(+e.target.value)}>
            {[1, 2, 3, 4, 5, 6].map((n) => (
              <option key={n} value={n}>
                {n}개
              </option>
            ))}
          </select>
          <button className="primary" onClick={add}>
            <Plus />
            추가
          </button>
        </div>
        {!desk && (
          <div className="fe-desk">
            <p>
              첫 화면의 컨시어지 데스크는 지금 자동으로 배치됩니다. 도면에 놓으면 직접 옮기고 돌릴 수
              있습니다.
            </p>
            <button className="secondary" onClick={addDesk}>
              <ConciergeBell />
              컨시어지 데스크를 도면에 놓기
            </button>
          </div>
        )}
        {notice && (
          <p role="status" className="fe-notice">
            {notice}
          </p>
        )}
        <label>
          배치 목록 · {list.length}개
          <select aria-label="배치 목록" value={active?.id ?? ''} onChange={(e) => select(e.target.value)}>
            <option value="" disabled>
              도면이나 목록에서 집기를 선택하세요
            </option>
            {list.map((f, i) => (
              <option value={f.id} key={f.id}>
                {i + 1}. {titleOf(walkArea(project.layout, f))}　{f.name || types[f.kind]}
                {!f.visible ? ' (비공개)' : ''}
              </option>
            ))}
          </select>
        </label>
        {active && (
          <>
            {active.group && (
              <label className="fe-link">
                <input type="checkbox" checked={linked} onChange={(e) => link(e.target.checked)} />
                좌석 세트로 이동·회전·복제·삭제
              </label>
            )}
            <div className="fe-fields">
              <label>
                이름
                <input
                  aria-label="집기 이름"
                  maxLength={60}
                  value={active.name}
                  onChange={(e) => patch({ name: e.target.value })}
                />
              </label>
              <label>
                분류
                <select value={active.kind} onChange={(e) => patch({ kind: e.target.value as Kind })}>
                  {kinds.map((k) => (
                    <option key={k} value={k}>
                      {types[k]}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <div className="fe-measures" key={active.id}>
              {dimensions.map(([key, label]) => (
                <Measure
                  key={key}
                  label={label}
                  degree={key === 'angle'}
                  value={active[key]}
                  commit={(v) => measure(key, v)}
                />
              ))}
            </div>
            {active.kind === 'counter' && (
              <small className={staffFits(project, active) ? '' : 'fe-notice'}>
                {staffFits(project, active)
                  ? '금색 선이 손님을 맞는 앞면이고, 파란 점이 직원이 서는 자리입니다.'
                  : '직원이 서는 자리(파란 점)가 벽이나 다른 집기와 겹칩니다. 데스크를 옮기거나 돌려 주세요.'}
              </small>
            )}
            <div className="fe-divider" />
            <label className="fe-link">
              <input
                type="checkbox"
                checked={active.visible}
                onChange={(e) => patch({ visible: e.target.checked })}
              />
              방문자에게 이 집기 표시
            </label>
            <label>
              제품 사양
              <input
                value={active.spec}
                maxLength={200}
                onChange={(e) => patch({ spec: e.target.value })}
                placeholder="모델명, 성능 등"
              />
            </label>
            <label>
              용도와 사용 안내
              <textarea
                maxLength={600}
                value={active.info}
                rows={3}
                onChange={(e) => patch({ info: e.target.value })}
              />
            </label>
            <div className="fe-photo">
              {active.image && (
                <>
                  <img src={active.image} alt="소개 사진" />
                  <button aria-label="소개 사진 제거" onClick={() => patch({ image: '' })}>
                    <X />
                  </button>
                </>
              )}
              <label>
                <ImagePlus />
                {active.image ? '사진 변경' : '소개 사진 추가'}
                <input
                  type="file"
                  aria-label="소개 사진"
                  hidden
                  accept="image/jpeg,image/png,image/webp"
                  onChange={(e) => {
                    const f = e.target.files?.[0]
                    e.target.value = ''
                    if (f) void upload(f)
                  }}
                />
              </label>
            </div>
            <small>
              기본 배치는 사진을 바탕으로 추정했습니다. 공개용 파일에는 표시한 집기와 소개 사진만 포함됩니다.
              모든 장비는 추가 비용 없이 이용합니다.
            </small>
          </>
        )}
      </div>
      {preview && <Tour data={data} close={() => show(false)} />}
    </div>
  )
}
