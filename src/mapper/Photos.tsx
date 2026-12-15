import { useEffect, useRef, useState, type ReactNode } from 'react'
import { ArrowLeftRight, Check, ChevronLeft, ChevronRight, CircleHelp, Images, X } from 'lucide-react'
import { files, ids, photo, type Id } from './project'
import type { Editor } from './useProject'

export function Filmstrip({
  editor,
  help,
  pick,
}: {
  editor: Editor
  help: () => void
  pick: (id: Id) => void
}) {
  const { project, id } = editor
  const count = project.cameras.filter((c) => c.confirmed).length
  const active = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    const frame = active.current?.parentElement
    if (!frame || !active.current) return
    const el = active.current
    if (
      el.offsetLeft < frame.scrollLeft ||
      el.offsetLeft + el.offsetWidth + 5 > frame.scrollLeft + frame.clientWidth
    )
      frame.scrollLeft = el.offsetLeft - frame.clientWidth / 2 + el.offsetWidth / 2
  }, [id])
  return (
    <section className="strip" aria-label="현장 사진">
      <div className="strip-head row">
        <h2>
          <Images />
          현장 사진
        </h2>
        <span className="count">{ids.length}</span>
        <span className="divider" />
        <div className="progress" aria-hidden="true">
          <i style={{ width: (count / ids.length) * 100 + '%' }} />
        </div>
        <span className="total" aria-live="polite">
          <b>{count}</b> / {ids.length} 확정
        </span>
        <button onClick={help} title="사용법 및 단축키">
          <CircleHelp />
          사용법
        </button>
      </div>
      <div className="photos">
        {project.cameras.map((c) => (
          <button
            key={c.id}
            aria-label={photo(c.id) + ' 선택'}
            aria-pressed={id === c.id}
            ref={id === c.id ? active : null}
            onClick={() => pick(c.id)}
            draggable
            onDragStart={(e) => {
              e.dataTransfer.setData('application/x-lecoroom-camera', c.id)
              e.dataTransfer.effectAllowed = 'move'
            }}
          >
            <img draggable={false} src={files + photo(c.id)} alt={photo(c.id)} />
            <b>{c.id}</b>
            {c.confirmed && (
              <i>
                <Check />
              </i>
            )}
          </button>
        ))}
      </div>
    </section>
  )
}

function Modal({
  label,
  close,
  children,
  className = '',
}: {
  label: string
  close: () => void
  children: ReactNode
  className?: string
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    ref.current!.showModal()
  }, [])
  return (
    <dialog
      className={className}
      ref={ref}
      aria-label={label}
      onCancel={close}
      onClick={(e) => {
        if (e.target === e.currentTarget) close()
      }}
    >
      <div>
        <div className="row dialog-head">
          <h2>{label}</h2>
          <button onClick={close} aria-label="닫기">
            <X />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  )
}

export function Help({ close }: { close: () => void }) {
  return (
    <Modal label="301호 공간 편집 사용법" close={close}>
      <ol className="help">
        <li>
          <b>카메라 시점에서 301호를 걸어 보세요.</b>
          ↑↓로 앞뒤 이동, ←→로 회전, A·D로 옆걸음, Shift로 빠르게 이동합니다. 화면을 끌어 주변을 둘러보세요.
          Esc로 출발 지점에 돌아가고 사진을 선택해 다른 위치에서 시작할 수 있습니다. 걸어도 촬영 정보는
          유지됩니다.
        </li>
        <li>
          <b>사진과 같은 문자의 카메라를 선택하세요.</b>
          아래 사진을 평면도로 끌어 놓거나, 사진을 고른 뒤 촬영 지점을 클릭하세요. 마커를 끌어 미세 조정할 수
          있습니다.
        </li>
        <li>
          <b>파란 원을 끌어 촬영 방향을 맞추세요.</b>
          Shift를 누르고 바라본 지점을 클릭해도 됩니다. 촬영 각도를 편집하려면 벽·문 편집을 마친 뒤 ‘카메라
          시점’에서 ‘사진 맞추기’를 눌러 화면을 끌어 보세요.
        </li>
        <li>
          <b>벽·문 편집에서 구조를 맞추세요.</b>방 2와 방 3의 왼쪽 가벽은 각각 움직입니다. 맞닿은 가로벽은
          화살표 방향으로 당겨 통로를 만드세요. 유리방 오른쪽은 방 3의 벽에 붙어 있습니다. 연결 버튼을 눌러
          분리할 수 있습니다. 주황색 문 손잡이를 다른 벽 가까이 끌면 문이 옮겨집니다. 편집 중에는 카메라가
          고정됩니다.
        </li>
        <li>
          <b>유리방과 방 2 창고의 통로를 조정하세요.</b>
          초록색 치수를 끌어 통로를 옮기고 폭을 입력하거나 벽 끝에 붙일 수 있습니다. 유리방 통로는 위쪽 벽
          오른쪽 끝에, 창고 통로는 아래쪽 외벽에 붙여 95cm로 시작합니다. 창고 양쪽 가벽은 따로 움직입니다.
        </li>
        <li>
          <b>확정한 뒤 JSON을 내보내세요.</b>
          편집 내용은 이 브라우저에 저장됩니다. 확정한 카메라의 설정을 바꾸면 미확정으로 돌아갑니다. JSON에는
          사진 파일명, 카메라와 벽, 문 배치가 저장됩니다. 도면 치수는 mm, 벽·문 조절은 cm, 카메라 위치는
          m입니다.
        </li>
      </ol>
      <div className="shortcuts">
        <span>편집 중 Shift + 방향키 10cm</span>
        <span>Enter 확정</span>
        <span>Ctrl + Z 실행 취소</span>
      </div>
    </Modal>
  )
}

export function Lightbox({ id, step, close }: { id: Id; step: (n: number) => void; close: () => void }) {
  const [zoom, setZoom] = useState(false)
  useEffect(() => setZoom(false), [id])
  return (
    <Modal className="lightbox" label={photo(id)} close={close}>
      <div className="light-photo">
        <button
          className={zoom ? 'enlarged' : ''}
          aria-label={zoom ? '사진 축소' : '사진 확대'}
          onClick={() => setZoom(!zoom)}
          onPointerMove={(e) => {
            const bounds = e.currentTarget.getBoundingClientRect()
            e.currentTarget.style.setProperty(
              '--origin',
              ((e.clientX - bounds.x) * 100) / bounds.width +
                '% ' +
                ((e.clientY - bounds.y) * 100) / bounds.height +
                '%',
            )
          }}
        >
          <img src={files + photo(id)} alt={photo(id)} />
        </button>
        <button aria-label="이전 사진" onClick={() => step(-1)}>
          <ChevronLeft />
        </button>
        <button aria-label="다음 사진" onClick={() => step(1)}>
          <ChevronRight />
        </button>
      </div>
    </Modal>
  )
}

export function Swap({ editor, close }: { editor: Editor; close: () => void }) {
  const { project, id, change } = editor
  const source = project.cameras[ids.indexOf(id)]
  function swap(target: Id) {
    const other = project.cameras[ids.indexOf(target)]
    const cameras = project.cameras.map((c) =>
      c.id === id
        ? { ...other, id, confirmed: false }
        : c.id === target
          ? { ...source, id: target, confirmed: false }
          : c,
    )
    change({ ...project, cameras })
    close()
  }
  return (
    <Modal label={photo(id) + ' 위치 교환'} close={close}>
      <p>두 사진의 촬영 위치와 각도, 화각을 맞바꿉니다. 두 사진 모두 미확정이 됩니다.</p>
      <div className="swap-grid">
        {ids
          .filter((key) => key !== id)
          .map((key) => (
            <button key={key} onClick={() => swap(key)}>
              <img src={files + photo(key)} alt="" />
              <ArrowLeftRight />
              {photo(key)}
            </button>
          ))}
      </div>
    </Modal>
  )
}
