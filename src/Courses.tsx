import { useState } from 'react'
import { ArrowUpRight, Box, Clapperboard, GraduationCap, Mail, Phone, Play } from 'lucide-react'
import { courses, type Course } from './lib/courses'
import { company } from './lib/company'

// The preview loads from YouTube only after the visitor presses play.
function Preview({ c }: { c: Course }) {
  const [playing, setPlaying] = useState(false)
  if (!c.video)
    return (
      <div className="preview soon">
        <Clapperboard size={22} />
        맛보기 영상 준비 중
      </div>
    )
  if (playing)
    return (
      <div className="preview">
        <iframe
          src={'https://www.youtube-nocookie.com/embed/' + c.video + '?autoplay=1&rel=0'}
          title={c.title + ' 맛보기 강의'}
          allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
          allowFullScreen
        />
      </div>
    )
  return (
    <button className="preview" onClick={() => setPlaying(true)} aria-label={c.title + ' 맛보기 강의 재생'}>
      <img src={'https://i.ytimg.com/vi/' + c.video + '/hqdefault.jpg'} alt="" loading="lazy" />
      <span className="play">
        <Play size={20} fill="currentColor" />
        맛보기 강의
      </span>
    </button>
  )
}

export default function Courses({ tour }: { tour: () => void }) {
  return (
    <section className="courses" id="courses" tabIndex={-1}>
      <div className="coursesHead">
        <span className="eyebrow">
          <GraduationCap size={16} />
          AI 강사 상주
        </span>
        <h2>공간만 빌려드리지 않습니다. 강의까지 맡길 수 있습니다.</h2>
        <p>
          렛츠코딩라운지에는 AI 강의를 진행할 수 있는 강사가 항상 상주합니다. 실습실을 예약하면서 아래 강의를
          함께 요청해 보세요.
        </p>
      </div>
      <ol className="courseList">
        {courses.map((c, i) => (
          <li className="course" key={c.id} id={'course-' + c.id}>
            <Preview c={c} />
            <div className="courseBody">
              <span className="courseNo">{String(i + 1).padStart(2, '0')}</span>
              <h3>{c.title}</h3>
              <p>{c.summary}</p>
              <p className="courseMeta">
                <b>{c.audience}</b>
                {c.length && <span>{c.length}</span>}
              </p>
              <ul>
                {c.steps.map((s) => (
                  <li key={s}>{s}</li>
                ))}
              </ul>
              {c.tour && (
                <button className="courseLink" onClick={tour}>
                  <Box size={15} />
                  완성된 3D 투어 직접 보기
                </button>
              )}
              {c.link && (
                <a className="courseLink" href={c.link.href} target="_blank" rel="noopener">
                  {c.link.label}
                  <ArrowUpRight size={15} />
                </a>
              )}
            </div>
          </li>
        ))}
      </ol>
      <div className="courseAsk">
        <p>
          <b>강의 문의</b>
          인원, 일정, 수준에 맞춰 강의 구성을 조정해 드립니다.
        </p>
        <a className="outline" href={'tel:' + company.phone}>
          <Phone size={16} />
          {company.phone}
        </a>
        <a
          className="outline"
          href={'mailto:' + company.email + '?subject=' + encodeURIComponent('AI 강의 문의')}
        >
          <Mail size={16} />
          이메일 문의
        </a>
      </div>
    </section>
  )
}
