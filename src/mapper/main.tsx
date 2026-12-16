import { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import {
  Axis3D,
  Box,
  Check,
  ChevronDown,
  CircleAlert,
  CircleCheck,
  Download,
  ExternalLink,
  FileUp,
  Footprints,
  Hand,
  Layers,
  Map as MapIcon,
  MousePointer2,
  Move,
  PencilRuler,
  Redo2,
  RotateCw,
  Route,
  ScanEye,
  Armchair,
  Undo2,
} from 'lucide-react'
import Inspector from './Inspector'
import { Filmstrip, Help, Lightbox, Swap } from './Photos'
import Plan from './Plan'
import Viewer from './Viewer'
import Walk from './Walk'
import { useProject, type Editor } from './useProject'
import { translate, names, position, type Target } from './architecture'
import { editCamera, files, ids, nextPending, parseProject, pdf, serialize, type Id } from './project'
import './mapper.css'
import FurnitureEditor from './FurnitureEditor'
import RouteEditor from './RouteEditor'

const views = [
  ['plan', '평면도', MapIcon],
  ['model', '3D 보기', Box],
  ['pov', '카메라 시점', ScanEye],
] as const
type View = (typeof views)[number][0]
type Modal = 'help' | 'preview' | 'swap' | null

function Brand() {
  return (
    <div className="brand row">
      <svg width="34" height="36" viewBox="0 0 34 36" aria-hidden="true">
        <path d="M17 0 33 8.7 17 17.3 1 8.7Z" fill="#5285ff" />
        <path d="M.8 10.6 8 14.5V23l8 4.4V36L.8 27.5Z" fill="#275cee" />
        <path d="M18 19.1 33.2 10.7V27.4L18 36Z" fill="#193fc9" />
        <path d="m10.1 15.6 5.9 3.5v6.1l-5.9-3.4Z" fill="#5285ff" />
      </svg>
      <strong>LecoRoom</strong>
      <span className="divider" />
      <h1>301호 공간 편집</h1>
    </div>
  )
}

function LayersMenu({ editor, edit }: { editor: Editor; edit: () => void }) {
  const { project, change } = editor
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    function outside(e: Event) {
      if (!root.current?.contains(e.target as Node)) setOpen(false)
    }
    function esc(e: KeyboardEvent) {
      if (e.key === 'Escape') setOpen(false)
    }
    window.addEventListener('pointerdown', outside)
    window.addEventListener('keydown', esc)
    return () => {
      window.removeEventListener('pointerdown', outside)
      window.removeEventListener('keydown', esc)
    }
  }, [open])
  return (
    <div className="layers row" ref={root}>
      <button className="floating layers-toggle edit-start" onClick={edit}>
        <PencilRuler />
        벽·문 편집
      </button>
      <button
        className="floating layers-toggle"
        aria-label="도면 설정"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <Layers />
        <span>도면 설정</span>
        <ChevronDown />
      </button>
      {open && (
        <div className="floating layers-menu">
          <label>
            <input
              type="checkbox"
              checked={project.showPartitions}
              onChange={(e) => change({ ...project, showPartitions: e.target.checked })}
            />
            가벽·유리방 표시
          </label>
          <a target="_blank" href={files + pdf} rel="noreferrer">
            <ExternalLink />
            원본 평면도 PDF
          </a>
          <p>내부 칸막이와 문은 사진에서 추정한 위치입니다. 도면 치수 단위는 mm입니다.</p>
        </div>
      )}
    </div>
  )
}

function App() {
  const editor = useProject()
  const { id, select, project, change, travel } = editor
  const [view, setView] = useState<View>('plan')
  const [walking, setWalking] = useState(false)
  const [furnishing, setFurnishing] = useState(false)
  const [routing, setRouting] = useState(false)
  const [hand, setHand] = useState(false)
  const [editing, setEditing] = useState(
    () => project.showPartitions && project.cameras.every((c) => c.confirmed),
  )
  const [target, choose] = useState<Target>('glassPassage')
  const [stepCm, setStep] = useState(1)
  const [modal, setModal] = useState<Modal>(null)
  const [toast, setToast] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const wallMode = editing && project.showPartitions
  const mode = wallMode ? { target, choose, step: stepCm, setStep } : null
  const current = project.cameras[ids.indexOf(id)]
  const plan = view === 'plan'
  const coordinates = position(project, target)
  function switchView(mode: View) {
    setView(mode)
    setWalking(mode === 'pov')
    setHand(false)
  }
  function pick(key: Id) {
    select(key)
    setHand(false)
  }
  function step(n: number) {
    pick(ids[(ids.indexOf(id) + n + ids.length) % ids.length])
  }
  function confirm() {
    const next = editCamera(project, id, { confirmed: !current.confirmed })
    change(next)
    setEditing(false)
    if (!current.confirmed) {
      const target = nextPending(next, id)
      if (target === id) setToast('12장 모두 확정했습니다. JSON으로 내보내세요.')
      pick(target)
    }
  }
  async function load(file: File) {
    try {
      const data = parseProject(await file.text())
      change(data)
      switchView('plan')
      setEditing(data.showPartitions && data.cameras.every((c) => c.confirmed))
      select(data.cameras.find((c) => !c.confirmed)?.id ?? 'A')
      setToast('301호 도면과 카메라 12대를 불러왔습니다.')
    } catch {
      setToast('불러올 수 없습니다. 301호 매핑 JSON과 카메라 12대의 정보를 확인하세요.')
    }
  }
  function download() {
    const url = URL.createObjectURL(new Blob([serialize(project)], { type: 'application/json' }))
    const link = document.createElement('a')
    link.href = url
    link.download = '301-cameras.json'
    link.click()
    window.setTimeout(() => URL.revokeObjectURL(url), 1500)
  }

  useEffect(() => {
    if (!toast) return
    const timer = window.setTimeout(() => setToast(''), 4000)
    return () => window.clearTimeout(timer)
  }, [toast])
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (
        furnishing ||
        routing ||
        (walking && !modal) ||
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLSelectElement ||
        modal === 'help' ||
        modal === 'swap'
      )
        return
      if ((e.ctrlKey || e.metaKey) && !modal) {
        if (e.key.toLowerCase() === 'z' || e.key.toLowerCase() === 'y') {
          e.preventDefault()
          travel(e.shiftKey || e.key.toLowerCase() === 'y', wallMode)
        }
        return
      }
      if (e.altKey) return
      if (e.key === 'Escape' && !modal) {
        setEditing(false)
        setHand(false)
      }
      if (wallMode && !modal && e.key.startsWith('Arrow')) {
        e.preventDefault()
        const dist = (e.shiftKey ? 10 : stepCm) / 100
        const dx = e.key === 'ArrowLeft' ? -dist : e.key === 'ArrowRight' ? dist : 0
        const dy = e.key === 'ArrowUp' ? -dist : e.key === 'ArrowDown' ? dist : 0
        change(translate(project, target, dx, dy))
        return
      }
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        e.preventDefault()
        step(e.key === 'ArrowLeft' ? -1 : 1)
      }
      if (
        e.key === 'Enter' &&
        !e.repeat &&
        !modal &&
        !current.confirmed &&
        !editing &&
        !(e.target instanceof HTMLButtonElement)
      ) {
        e.preventDefault()
        confirm()
      }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })
  if (furnishing)
    return <FurnitureEditor editor={editor} close={() => setFurnishing(false)} download={download} />
  if (routing) return <RouteEditor editor={editor} close={() => setRouting(false)} download={download} />
  return (
    <main>
      <header>
        <Brand />
        <nav aria-label="보기 방식">
          {views.map(([mode, label, Icon]) => (
            <button key={mode} aria-pressed={mode === view} onClick={() => switchView(mode)}>
              <Icon />
              {label}
            </button>
          ))}
          <button onClick={() => setFurnishing(true)}>
            <Armchair />
            집기 배치
          </button>
          <button onClick={() => setRouting(true)}>
            <Route />
            투어 동선
          </button>
        </nav>
        <div className="actions row">
          <span className={'saved' + (editor.failed ? ' error' : '')} title="이 브라우저의 로컬 저장소">
            {editor.failed ? (
              <>
                <CircleAlert />
                저장 실패
              </>
            ) : (
              <>
                <CircleCheck />
                자동 저장됨
              </>
            )}
          </span>
          <input
            ref={input}
            type="file"
            accept=".json,application/json"
            hidden
            onChange={(e) => {
              const file = e.target.files?.[0]
              e.target.value = ''
              if (file) void load(file)
            }}
          />
          <button className="secondary" title="JSON 불러오기" onClick={() => input.current?.click()}>
            <FileUp />
            불러오기
          </button>
          <button className="primary" title="JSON 내보내기" onClick={download}>
            <Download />
            내보내기
          </button>
        </div>
      </header>
      {walking ? (
        <Walk
          editor={editor}
          step={step}
          preview={() => setModal('preview')}
          paused={!!modal}
          match={() => setWalking(false)}
        />
      ) : (
        <>
          <section className="stage" aria-label="301호 작업 공간">
            {plan ? (
              <Plan editor={editor} hand={hand} mode={mode} />
            ) : (
              <Viewer editor={editor} pov={view === 'pov'} key={view} locked={wallMode} />
            )}
            <div className="floating tools">
              {view === 'pov' && (
                <button
                  title="방향키로 둘러보기"
                  aria-label="둘러보기"
                  className="walk-return"
                  onClick={() => setWalking(true)}
                >
                  <Footprints />
                  <span>둘러보기</span>
                </button>
              )}
              {plan && (
                <>
                  <button
                    aria-label="선택"
                    title={wallMode ? '벽과 문 선택' : '카메라 선택 및 배치'}
                    aria-pressed={!hand}
                    onClick={() => setHand(false)}
                  >
                    <MousePointer2 />
                  </button>
                  <button
                    aria-label="이동"
                    title="평면도 이동"
                    aria-pressed={hand}
                    onClick={() => setHand(true)}
                  >
                    <Hand />
                  </button>
                  <span className="divider" />
                </>
              )}
              <button
                aria-label="실행 취소"
                title="실행 취소 (Ctrl+Z)"
                disabled={!editor.canTravel(false, wallMode)}
                onClick={() => travel(false, wallMode)}
              >
                <Undo2 />
              </button>
              <button
                aria-label="다시 실행"
                title="다시 실행 (Ctrl+Shift+Z)"
                disabled={!editor.canTravel(true, wallMode)}
                onClick={() => travel(true, wallMode)}
              >
                <Redo2 />
              </button>
            </div>
            {wallMode ? (
              <button
                className="finish primary"
                onClick={() => {
                  setHand(false)
                  setEditing(false)
                }}
              >
                <Check />
                편집 완료
              </button>
            ) : (
              <LayersMenu
                editor={editor}
                edit={() => {
                  setHand(false)
                  if (!project.showPartitions) change({ ...project, showPartitions: true })
                  setEditing(true)
                }}
              />
            )}
            <div className={'hints' + (plan && wallMode ? ' readout' : '')}>
              {wallMode && plan ? (
                <>
                  <PencilRuler />
                  {names[target]}
                  <span className="divider" />
                  {coordinates.x !== undefined && <b>X {Math.round(coordinates.x * 100)}</b>}
                  {coordinates.y !== undefined && <b>Y {Math.round(coordinates.y * 100)}</b>}
                  cm
                </>
              ) : wallMode ? (
                <>
                  <PencilRuler />
                  {view === 'pov' ? '사진을 겹쳐 벽과 문 위치 확인' : '드래그로 회전 · 방향키로 조정'}
                </>
              ) : plan ? (
                hand ? (
                  <>
                    <Hand />
                    드래그로 평면도 이동
                  </>
                ) : (
                  <>
                    <Move />
                    카메라 이동
                    <span className="divider" />
                    <RotateCw />
                    파란 끝점으로 회전
                  </>
                )
              ) : view === 'model' ? (
                <>
                  <Axis3D />
                  드래그로 회전
                  <span className="divider" />
                  휠로 확대·축소
                </>
              ) : (
                <>
                  <ScanEye />
                  드래그로 촬영 방향 조정
                </>
              )}
            </div>
          </section>
          <Inspector
            editor={editor}
            mode={mode}
            step={step}
            preview={() => setModal('preview')}
            confirm={confirm}
            swap={() => setModal('swap')}
          />
        </>
      )}
      <Filmstrip editor={editor} help={() => setModal('help')} pick={pick} />
      {modal === 'help' && <Help close={() => setModal(null)} />}
      {modal === 'preview' && <Lightbox id={id} step={step} close={() => setModal(null)} />}
      {modal === 'swap' && <Swap editor={editor} close={() => setModal(null)} />}
      {toast && (
        <div className="toast" role="status">
          {toast}
        </div>
      )}
    </main>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
