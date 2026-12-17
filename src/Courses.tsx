import { GraduationCap, Mail, Phone } from 'lucide-react'
import { courses, courseInfo } from './lib/courses'
import { company } from './lib/company'

export default function Courses() {
  return (
    <section className="courses" id="courses" tabIndex={-1}>
      <div className="coursesHead">
        <span className="eyebrow">
          <GraduationCap size={16} />
          AI 강사 상주
        </span>
        <h2>실습실 대관에 AI 강의를 추가하세요</h2>
        <p>{courseInfo}</p>
        <a className="courseLink" href="#reserve">
          날짜와 강의 선택하기
        </a>
      </div>
      <ol className="courseList">
        {courses.map((c, i) => (
          <li className="course" key={c.id} id={'course-' + c.id}>
            <img
              className="courseImage"
              src={`/courses/${c.id}.webp`}
              alt=""
              loading="lazy"
              decoding="async"
            />
            <div className="courseBody">
              <span className="courseNo">{String(i + 1).padStart(2, '0')}</span>
              <h3>{c.title}</h3>
              <p>{c.summary}</p>
              <p className="courseMeta">
                <b>{c.audience}</b>
                <span>6시간 · 팀당 60만 원 (부가세 별도)</span>
              </p>
              <ul>
                {c.steps.map((s) => (
                  <li key={s}>{s}</li>
                ))}
              </ul>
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
