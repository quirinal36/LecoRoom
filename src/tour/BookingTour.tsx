import { useEffect, useRef, useState } from 'react'
import { Upload } from 'lucide-react'
import { api, errorText } from '../api'
import type { Room } from '../lib/booking'
import { initial, publicTour, tourSchema, type TourData } from '../mapper/project'
import { maxTourBytes } from '../mapper/furniture'
import Tour, { type Embedded } from './Tour'
import Loader from '../Loader'

const sample = publicTour(initial)
type Props = { admin: boolean; close: () => void; reserve: (room?: Room) => void; embedded?: Embedded }

export default function BookingTour({ admin, close, reserve, embedded }: Props) {
  const [published, setPublished] = useState<TourData | null>()
  const [draft, setDraft] = useState<TourData>()
  const [status, message] = useState('')
  const [pending, setPending] = useState(false)
  const file = useRef<HTMLInputElement>(null)
  useEffect(() => {
    let ignore = false
    api<TourData | null>('/tour')
      .then((data) => {
        if (!ignore) setPublished(data && tourSchema.parse(data))
      })
      .catch(() => {
        if (!ignore) {
          message('저장된 투어를 읽지 못해 기본 배치를 표시합니다.')
          setPublished(null)
        }
      })
    return () => {
      ignore = true
    }
  }, [])
  async function preview(input: File) {
    try {
      if (input.size > maxTourBytes) throw Error()
      const content = tourSchema.parse(JSON.parse(await input.text()))
      setDraft(content)
      message('게시 전 미리보기입니다. 집기 ' + content.furniture.length + '개와 소개 사진을 확인해 주세요.')
    } catch {
      message('공간 편집기에서 내보낸 301-tour.json 파일을 선택해 주세요. 최대 1.5MB입니다.')
    }
  }
  async function publish() {
    if (!draft || pending) return
    setPending(true)
    try {
      await api('/admin/tour', draft)
      setPublished(draft)
      setDraft(undefined)
      message('공개 투어를 업데이트했습니다.')
    } catch (e) {
      message(errorText(e))
    } finally {
      setPending(false)
    }
  }
  if (published === undefined)
    return embedded ? (
      <Loader step={2} />
    ) : (
      <div className="tour-loading" role="status">
        공개 배치를 확인하는 중…<button onClick={close}>닫기</button>
      </div>
    )
  return (
    <Tour
      data={draft ?? published ?? sample}
      key={draft ? 'draft' : 'live'}
      close={close}
      reserve={reserve}
      embedded={embedded}
      estimated={!published && !draft}
      admin={
        admin ? (
          <div className="vt-admin">
            <b>운영자 · 공개 배치 관리</b>
            <input
              ref={file}
              type="file"
              accept="application/json,.json"
              hidden
              onChange={(e) => {
                const f = e.target.files?.[0]
                e.target.value = ''
                if (f) void preview(f)
              }}
            />
            {status && <p role="status">{status}</p>}
            {draft ? (
              <>
                <button
                  disabled={pending}
                  onClick={() => {
                    setDraft(undefined)
                    message('')
                  }}
                >
                  미리보기 취소
                </button>
                <button disabled={pending} onClick={publish}>
                  {pending ? '게시 중…' : '이 배치로 공개 투어 교체'}
                </button>
              </>
            ) : (
              <button onClick={() => file.current?.click()}>
                <Upload />
                공개용 파일 불러오기
              </button>
            )}
          </div>
        ) : null
      }
    />
  )
}
