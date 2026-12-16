import type { CSSProperties } from 'react'

// What the first screen is waiting for, in the order it happens.
const steps = ['예약 일정을 확인하는 중', '301호 문을 여는 중', '책상과 의자를 놓는 중', '조명을 켜는 중']
export type Step = 0 | 1 | 2 | 3

// The guide walks to the door of room 301 while the first screen loads. Every stage of
// loading draws this in the same place, starting where the stage before it stopped.
export default function Loader({ step, done, gone }: { step: Step; done?: boolean; gone?: () => void }) {
  const span = { '--from': step / steps.length, '--to': (step + 0.9) / steps.length } as CSSProperties
  return (
    <div
      className={'loader' + (done ? ' done' : '')}
      role="status"
      style={span}
      onTransitionEnd={(e) => {
        if (done && e.target === e.currentTarget) gone?.()
      }}
    >
      <div className="loaderTrack" aria-hidden="true">
        <span className="loaderFill" />
        <span className="walker">
          <span />
          <span />
          <span />
          <span />
        </span>
        <span className="loaderDoor">301</span>
      </div>
      <b>{steps[step]}…</b>
      <ol aria-label={'전체 ' + steps.length + '단계 중 ' + (step + 1) + '단계'}>
        {steps.map((name, i) => (
          <li key={name} className={i < step ? 'past' : i === step ? 'now' : ''} />
        ))}
      </ol>
    </div>
  )
}
