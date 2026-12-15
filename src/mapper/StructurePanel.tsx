import { useState } from 'react'
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ChevronDown,
  DoorOpen,
  LockKeyhole,
  Minus,
  Plus,
  Rows2,
  Link2,
  Unlink2,
} from 'lucide-react'
import {
  names,
  isDoor,
  position,
  translate,
  updateDoor,
  resizePassage,
  updateGlassPassage,
  dockGlass,
  type EditMode,
  type Target,
} from './architecture'
import {
  doorIds,
  doorway,
  sidesFor,
  storageBay,
  glassPassage,
  exposedGlassSides,
  handles,
  type Side,
} from './room'
import type { Editor } from './useProject'
import './structure.css'

type Axis = 'x' | 'y' | 'width'
const icons = { x: [ArrowLeft, ArrowRight], y: [ArrowUp, ArrowDown], width: [Minus, Plus] }
function Measure({
  axis,
  label,
  value,
  step,
  onChange,
}: {
  axis: Axis
  label: string
  value: number
  step: number
  onChange: (n: number) => void
}) {
  const [draft, setDraft] = useState<string>()
  const [Less, More] = icons[axis]
  const cm = Math.round(value * 100)
  return (
    <div className="measure">
      <label htmlFor={'measure-' + axis}>{label}</label>
      <div className="stepper">
        <button aria-label={label + ' 감소'} onClick={() => onChange((cm - step) / 100)}>
          <Less />
        </button>
        <div>
          <input
            type="number"
            inputMode="numeric"
            id={'measure-' + axis}
            name={'measure-' + axis}
            value={draft ?? cm}
            step={step}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') e.currentTarget.blur()
              if (e.key === 'Escape') {
                e.currentTarget.value = String(cm)
                e.currentTarget.blur()
              }
            }}
            onBlur={(e) => {
              const v = e.currentTarget.valueAsNumber
              if (Number.isFinite(v) && v !== cm) onChange(Math.round(v) / 100)
              setDraft(undefined)
            }}
          />
          <span>cm</span>
        </div>
        <button aria-label={label + ' 증가'} onClick={() => onChange((cm + step) / 100)}>
          <More />
        </button>
      </div>
    </div>
  )
}

const sideNames = { left: '왼쪽 벽', right: '오른쪽 벽', top: '위쪽 벽', bottom: '아래쪽 벽' }
export default function StructurePanel({ editor, mode }: { editor: Editor; mode: EditMode }) {
  const { target, choose, step, setStep } = mode
  const { project, change } = editor
  const { layout, doors } = project
  const door = isDoor(target) ? target : null
  const opening = door ? doorway(layout, doors, door) : null
  const { x, y } = position(project, target)
  const [lastWall, rememberWall] = useState<Target>('glassPassage')
  const [lastDoor, rememberDoor] = useState<Target>('entry')
  const vertical = opening?.axis === 'y'
  const hinge = door && doors[door].hingeAtEnd
  const outward = door && doors[door].outward
  const glassControl = ['glass', 'left', 'right', 'top', 'bottom', 'nw', 'se', 'west3'].includes(target)
  const between = ['north2', 'south3', 'split'].includes(target)
  const gap = Math.round((layout.north2 - layout.south3) * 100)
  const storageWall = target === 'east1' || target === 'west2'
  const bay = storageBay(layout)
  const inGlass = target === 'glassPassage'
  const isPassage = inGlass || target === 'passage'
  const gapInWall = inGlass ? glassPassage(layout) : bay
  const offset = inGlass ? layout.glassPassageOffset : layout.passageOffset
  function movePassage(delta: number) {
    change(translate(project, target, x === undefined ? 0 : delta, y === undefined ? 0 : delta))
  }
  const inStorage = project.cameras
    .filter((c) => c.x > layout.east1 && c.x < layout.west2 && c.y > layout.lobby)
    .map((c) => c.id)
  return (
    <section className="structure-panel" aria-label="벽과 문 설정">
      <div className="row structure-title">
        <h3>벽·문 편집</h3>
        <span>
          <LockKeyhole />
          카메라 고정
        </span>
      </div>
      <div className="row select-target">
        <div className="mode-switch">
          <button
            aria-pressed={!door}
            onClick={() => {
              if (door) {
                rememberDoor(door)
                choose(lastWall)
              }
            }}
          >
            <Rows2 />벽
          </button>
          <button
            aria-pressed={!!door}
            onClick={() => {
              if (!door) {
                rememberWall(target)
                choose(lastDoor)
              }
            }}
          >
            <DoorOpen />문
          </button>
        </div>
        <label className="item-select">
          <select aria-label="편집 대상" value={target} onChange={(e) => choose(e.target.value as Target)}>
            {(door ? doorIds : handles).map((key) => (
              <option key={key} value={key}>
                {names[key]}
              </option>
            ))}
          </select>
          <ChevronDown />
        </label>
      </div>
      <div key={target} className="measurements">
        {glassControl && (
          <div className="wall-relation">
            <span>유리방 오른쪽</span>
            <button
              aria-pressed={layout.attached}
              onClick={() => change(dockGlass(project, !layout.attached))}
              title={layout.attached ? '방 3 벽에서 떼기' : '방 3 벽에 붙이기'}
            >
              {layout.attached ? (
                <>
                  <Link2 />방 3 벽에 붙음
                </>
              ) : (
                <>
                  <Unlink2 />
                  분리됨
                </>
              )}
            </button>
          </div>
        )}
        {between && (
          <div className="wall-relation">
            <span>
              방 사이 간격 <b>{gap} cm</b>
            </span>
            {gap > 0 ? (
              <button
                onClick={() =>
                  change(
                    target === 'south3' && layout.north2 <= layout.lobby
                      ? translate(project, 'south3', 0, gap / 100)
                      : translate(project, 'north2', 0, -gap / 100),
                  )
                }
              >
                벽 맞붙이기
              </button>
            ) : (
              <button onClick={() => choose(target === 'split' ? 'north2' : 'split')}>
                {target === 'split' ? '따로 조정' : '함께 이동'}
              </button>
            )}
          </div>
        )}
        {x !== undefined && (
          <Measure
            axis="x"
            label={
              door
                ? '문 왼쪽 X'
                : isPassage
                  ? '통로 왼쪽 X'
                  : target === 'east1'
                    ? '방 1 너비'
                    : '가로 위치 X'
            }
            value={x}
            step={step}
            onChange={(v) => change(translate(project, target, v - x, 0))}
          />
        )}
        {y !== undefined && (
          <Measure
            axis="y"
            label={door ? '문 위쪽 Y' : isPassage ? '통로 위쪽 Y' : '세로 위치 Y'}
            value={y}
            step={step}
            onChange={(v) => change(translate(project, target, 0, v - y))}
          />
        )}
        {storageWall && (
          <>
            <Measure
              axis="width"
              label="창고 폭"
              value={bay.width}
              step={step}
              onChange={(v) =>
                change(translate(project, target, target === 'east1' ? bay.width - v : v - bay.width, 0))
              }
            />
            <div className="wall-relation">
              <span>방 2 창고 통로</span>
              <button className="passage-link" onClick={() => choose('passage')}>
                {Math.round(layout.passageWidth * 100)} cm · 통로 편집 <ChevronDown />
              </button>
            </div>
          </>
        )}
        {isPassage && (
          <>
            <Measure
              axis="width"
              label="통로 폭"
              value={inGlass ? layout.glassPassageWidth : layout.passageWidth}
              step={step}
              onChange={(v) =>
                change(
                  inGlass ? updateGlassPassage(project, { glassPassageWidth: v }) : resizePassage(project, v),
                )
              }
            />
            <div className={inGlass ? 'wall-relation passage-options' : 'wall-relation'}>
              {inGlass && (
                <label className="item-select">
                  <select
                    aria-label="유리방 통로가 있는 벽"
                    value={layout.glassPassageSide}
                    onChange={(e) =>
                      change(updateGlassPassage(project, { glassPassageSide: e.target.value as Side }))
                    }
                  >
                    {exposedGlassSides(layout).map((side) => (
                      <option key={side} value={side}>
                        {sideNames[side]}
                      </option>
                    ))}
                  </select>
                  <ChevronDown />
                </label>
              )}
              <button
                aria-pressed={offset === gapInWall.maxOffset}
                onClick={() => movePassage(offset - gapInWall.maxOffset)}
              >
                {x === undefined ? (
                  <>
                    <ArrowUp /> 위쪽에 붙이기
                  </>
                ) : (
                  <>
                    <ArrowLeft /> 왼쪽에 붙이기
                  </>
                )}
              </button>
              <button aria-pressed={offset === 0} onClick={() => movePassage(offset)}>
                {x === undefined ? (
                  <>
                    <ArrowDown /> 아래쪽에 붙이기
                  </>
                ) : (
                  <>
                    <ArrowRight /> 오른쪽에 붙이기
                  </>
                )}
              </button>
            </div>
          </>
        )}
        {door && (
          <Measure
            axis="width"
            label="문 폭"
            value={doors[door].width}
            step={step}
            onChange={(width) => change(updateDoor(project, door, { width }))}
          />
        )}
        {door && (
          <div className="door-options">
            {sidesFor(layout, door).length > 1 && (
              <label className="item-select">
                <select
                  aria-label={names[door] + '이 있는 벽'}
                  value={doors[door].side}
                  onChange={(e) => change(updateDoor(project, door, { side: e.target.value as Side }))}
                >
                  {sidesFor(layout, door).map((side) => (
                    <option key={side} value={side}>
                      {sideNames[side]}
                    </option>
                  ))}
                </select>
                <ChevronDown />
              </label>
            )}
            <button
              title="경첩 위치 바꾸기"
              onClick={() => change(updateDoor(project, door, { hingeAtEnd: !hinge }))}
            >
              경첩 <b>{vertical ? (hinge ? '아래' : '위') : hinge ? '오른쪽' : '왼쪽'}</b>
            </button>
            <button
              title="문 열림 방향 바꾸기"
              onClick={() => change(updateDoor(project, door, { outward: !outward }))}
            >
              열림 <b>{outward ? '바깥쪽' : '안쪽'}</b>
            </button>
          </div>
        )}
      </div>
      <div className="row precision">
        이동 간격
        <div className="mode-switch">
          {[1, 5, 10].map((n) => (
            <button key={n} aria-pressed={step === n} onClick={() => setStep(n)}>
              {n} cm
            </button>
          ))}
        </div>
      </div>
      <p>
        {storageWall ? (
          <>
            {target === 'east1'
              ? '방 1의 오른쪽 가벽을 옮겨 창고 폭을 조절하세요.'
              : '창고와 방 2 사이의 가벽을 옮겨 창고 폭을 조절하세요.'}{' '}
            {inStorage.length > 0 && (
              <strong>창고 안의 카메라 {inStorage.join(', ')} 위치는 편집 완료 후 조정할 수 있습니다.</strong>
            )}
          </>
        ) : inGlass ? (
          '로비에서 유리방으로 바로 들어가는 통로입니다. 평면도에서 초록색 치수를 끌거나 버튼으로 벽 끝에 붙이세요.'
        ) : target === 'passage' ? (
          '창고와 방 2 사이에 문짝이 없는 통로입니다. 평면도에서 통로 폭이 적힌 손잡이를 위아래로 끌어 옮기세요.'
        ) : door === 'room2' && sidesFor(layout, door).length === 1 ? (
          '창고 위로 남은 벽이 짧아 방 2 문을 위쪽 벽에 배치했습니다. 로비 쪽 벽을 늘리면 문을 왼쪽으로 옮길 수 있습니다.'
        ) : door && door !== 'entry' ? (
          '문을 다른 벽 가까이 끌면 그 벽으로 옮겨집니다. 문 위치는 모서리와 다른 문을 피해 조정됩니다.'
        ) : between ? (
          '방 3의 아래 벽은 위로, 방 2의 위 벽은 아래로 당기면 두 방 사이에 통로가 생깁니다.'
        ) : glassControl && layout.attached ? (
          '방 3 왼쪽 벽을 옮기면 유리방 오른쪽 끝도 따라갑니다. 연결 버튼을 누르면 따로 조정할 수 있습니다.'
        ) : (
          '도면 왼쪽 위를 기준으로 X는 오른쪽, Y는 아래쪽 거리입니다. 방향키로 미세 조정할 수 있습니다.'
        )}
      </p>
    </section>
  )
}
