import type { PointerEvent } from 'react'
import { types, type Fixture } from './furniture'

export function Symbols({
  items,
  chosen = [],
  press,
  select,
}: {
  items: Fixture[]
  chosen?: string[]
  press?: (e: PointerEvent, f: Fixture) => void
  select?: (f: Fixture) => void
}) {
  // Put accessories on top of desks so both remain selectable.
  const layer = (f: Fixture) => (f.kind === 'pc' ? 1 : f.z)
  return (
    <g letterSpacing={0}>
      {[...items]
        .sort((a, b) => layer(a) - layer(b))
        .map((f) => {
          const { id, x, y, angle, width: w, depth: d, kind } = f
          const active = chosen.includes(id)
          const fill =
            kind === 'desk'
              ? '#667990'
              : kind === 'chair'
                ? '#e1e9f3'
                : kind === 'monitor'
                  ? '#8addf3'
                  : kind === 'table' || kind === 'bench'
                    ? '#f1c997'
                    : kind === 'board'
                      ? 'white'
                      : '#34445e'
          return (
            <g
              key={id}
              transform={'translate(' + x + ' ' + y + ') rotate(' + angle + ')'}
              opacity={f.visible ? 1 : 0.42}
              style={{ cursor: press ? 'move' : 'pointer' }}
              data-fixture={id}
              onPointerDown={(e) => press?.(e, f)}
              onClick={() => select?.(f)}
            >
              <title>{f.name || types[kind]}</title>
              <rect
                x={-w / 2}
                y={-d / 2}
                width={w}
                height={d}
                rx={kind === 'chair' ? 0.105 : 0.035}
                fill={active ? '#45cdb6' : fill}
                stroke={active ? '#005fea' : '#304763'}
                strokeWidth={active ? 0.045 : 0.019}
              />
              {kind === 'chair' && (
                <path
                  d={
                    'M' +
                    -w * 0.4 +
                    ' ' +
                    d * 0.24 +
                    'q0 ' +
                    d * 0.24 +
                    ' ' +
                    w * 0.4 +
                    ' ' +
                    d * 0.19 +
                    't' +
                    w * 0.4 +
                    ' ' +
                    -d * 0.19
                  }
                  fill="none"
                  stroke="#41566e"
                  strokeWidth=".055"
                />
              )}
              {kind === 'desk' && (
                <rect x={-w * 0.32} y={d * 0.14} width={w * 0.46} height={d * 0.2} rx=".02" fill="#dbe6f8" />
              )}
              {kind === 'monitor' && (
                <rect
                  x={-w * 0.48}
                  y={-d * 0.46}
                  width={w * 0.96}
                  height={d * 0.26}
                  rx=".025"
                  fill="#283550"
                />
              )}
              {kind === 'pc' && <circle cy={d * 0.23} r=".033" fill="#9af1cf" />}
            </g>
          )
        })}
    </g>
  )
}
