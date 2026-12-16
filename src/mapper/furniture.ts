import { z } from 'zod'
import { ceiling, depth, inside, round, type Layout, type Point } from './room'

export const kinds = [
  'desk',
  'chair',
  'pc',
  'monitor',
  'table',
  'bench',
  'board',
  'display',
  'shelf',
  'projector',
  'inkjet',
  'laser',
  'counter',
  'other',
] as const
export type Kind = (typeof kinds)[number]
export const types: Record<Kind, string> = {
  desk: 'PC 책상',
  chair: '의자',
  pc: 'PC',
  monitor: '모니터',
  table: '테이블',
  bench: '벤치',
  board: '화이트보드',
  display: '이동식 디스플레이',
  shelf: '책장',
  projector: '프로젝터',
  inkjet: '잉크젯 복합기',
  laser: '레이저 복합기',
  counter: '컨시어지 데스크',
  other: '기타 집기',
}
export const specs = 'AMD 3400급 · RAM 16GB · SSD 512GB'
const sizes: Record<Kind, [number, number, number, number]> = {
  // Desker desks are 0.7 m deep.
  desk: [0.9, 0.7, 0.74, 0],
  chair: [0.47, 0.5, 0.8, 0],
  pc: [0.17, 0.41, 0.43, 0.04],
  monitor: [0.55, 0.18, 0.43, 0.74],
  table: [1.4, 0.64, 0.74, 0],
  bench: [1.6, 0.42, 0.46, 0],
  board: [1.8, 0.09, 1.1, 0.87],
  display: [1.25, 0.43, 1.77, 0],
  shelf: [1, 0.34, 1.64, 0],
  projector: [0.34, 0.29, 0.32, ceiling - 0.32],
  inkjet: [0.38, 0.35, 0.24, 0.66],
  laser: [0.42, 0.4, 0.34, 0.66],
  counter: [1.6, 0.56, 1.06, 0],
  other: [0.5, 0.45, 0.66, 0],
}
const about: Partial<Record<Kind, string>> = {
  pc: '1인 1PC로 영상 편집과 AI 음악 제작, Unity·Roblox·Blender 실습을 할 수 있어요.',
  desk: '상판 깊이가 70cm인 Desker 책상이라 모니터와 키보드, 교재를 함께 펼쳐 놓고 실습할 수 있어요.',
  chair: '개인 실습용 의자입니다. 앉은 시점에서 화면을 끌면 주변과 통로가 보입니다.',
  monitor: '개인 실습용 PC와 연결된 모니터입니다.',
  board: '수업 중 판서와 아이디어 정리에 사용할 수 있어요.',
  display: '발표 자료나 실습 화면을 함께 볼 수 있어요.',
  projector: '수업 자료를 큰 화면으로 공유할 때 사용해요.',
  inkjet: '컬러 인쇄와 스캔, 복사, 팩스를 할 수 있는 잉크젯 복합기입니다.',
  counter: '방문 안내와 예약 상담을 받는 로비 데스크입니다.',
  laser: '문서를 빠르게 인쇄하고 복사할 수 있는 레이저 복합기입니다.',
}
// Selling points shown when a visitor points at a fixture in the tour.
const computer = [
  '동영상 편집도 가능한 실습용 PC',
  'AMD Ryzen 3400급 CPU',
  'RAM 16GB',
  'SSD로 빠른 부팅과 프로그램 로딩',
]
export const perks: Partial<Record<Kind, string[]>> = {
  pc: computer,
  monitor: computer,
  desk: ['데스커 브랜드 책상', '70cm의 넓은 개인 실습 공간'],
  inkjet: ['스캔 · 복사 · 팩스', '컬러 잉크젯 복합기'],
}
export const maxItems = 300
export const maxTourBytes = 1_500_000
const size = z.number().min(0.03).max(5)
const key = z
  .string()
  .max(64)
  .regex(/^[\w-]*$/)
const base = z.object({
  id: key.min(1),
  group: key,
  kind: z.enum(kinds),
  name: z.string().max(60),
  info: z.string().max(600),
  spec: z.string().max(200),
  image: z
    .string()
    .max(200000)
    .regex(/^(?:data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/]+=*)?$/),
  visible: z.boolean(),
  x: z.number(),
  y: z.number(),
  z: z.number().min(0),
  width: size,
  depth: size,
  height: size,
  angle: z.number().min(0).lt(360),
})
export type Fixture = z.infer<typeof base>

export function rotate(x: number, y: number, angle: number) {
  const a = (angle * Math.PI) / 180
  return { x: x * Math.cos(a) - y * Math.sin(a), y: y * Math.cos(a) + x * Math.sin(a) }
}
export function fits(f: Fixture) {
  if (f.z < 0 || f.height + f.z > ceiling + 1e-8) return false
  for (const x of [-0.5, 0.5])
    for (const y of [-0.5, 0.5]) {
      const p = rotate(x * f.width, y * f.depth, f.angle)
      if (!inside({ x: f.x + p.x, y: f.y + p.y })) return false
    }
  return true
}
export const furnitureSchema = z
  .array(base.refine(fits))
  .max(maxItems)
  .refine((list) => new Set(list.map((f) => f.id)).size === list.length)
export function item(kind: Kind, id: string, x: number, y: number, angle = 0): Fixture {
  const [width, depth, height, z] = sizes[kind]
  return {
    kind,
    id,
    x: round(x),
    y: round(y),
    angle,
    width,
    depth,
    height,
    z,
    group: '',
    name: types[kind],
    info: about[kind] ?? '',
    spec: kind === 'pc' ? specs : '',
    visible: true,
    image: '',
  }
}

export function transform(items: Fixture[], pivot: Point, dx: number, dy: number, degrees = 0) {
  return items.map((f) => {
    const p = rotate(f.x - pivot.x, f.y - pivot.y, degrees)
    return {
      ...f,
      x: round(pivot.x + p.x + dx),
      y: round(pivot.y + p.y + dy),
      angle: (((f.angle + degrees) % 360) + 360) % 360,
    }
  })
}
export function station(group: string, x: number, y: number, angle = 0, label = '') {
  const parts = [
    item('desk', group + '-desk', 0, 0),
    item('chair', group + '-chair', -0.04, 0.52),
    item('pc', group + '-pc', 0.29, 0.025),
    item('monitor', group + '-monitor', -0.04, -0.16),
  ]
  return transform(parts, { x: 0, y: 0 }, x, y, angle).map((f) => ({
    ...f,
    group,
    name: (label ? label + ' ' : '') + f.name,
  }))
}

// Photo-based starting layout, editable independently of the confirmed camera poses.
export function furnish(l: Layout) {
  const out: Fixture[] = []
  function row(
    room: 'A' | 'B',
    start: number,
    n: number,
    x: number,
    y: number,
    angle: number,
    pitch: number,
  ) {
    for (let i = 0; i < n; i++) {
      const id = room + String(start + i).padStart(2, '0')
      const set = station(id, x + i * pitch, y, angle, id)
      if (set.every(fits)) out.push(...set)
    }
  }
  row('A', 1, 6, 6.69, 0.48, 0, 0.94)
  row('A', 7, 4, 7.82, l.south3 * 0.43, 0, 0.94)
  row('A', 11, 5, 7.35, l.south3 - 0.45, 180, 0.94)
  row('B', 1, 5, 8.07, l.north2 + 0.46, 0, 0.95)
  row('B', 6, 2, 9.03, (depth + l.north2) / 2 - 0.24, 0, 0.95)
  row('B', 8, 5, 7.71, depth - 0.48, 180, 0.93)
  out.push(
    item('board', 'board-a', l.west3 + 0.11, 1.65, 270),
    item('board', 'board-b', l.west2 + 0.11, 6.93, 270),
    item('display', 'screen-a', 12.32, 2.28, 90),
    item('display', 'screen-b', 12.12, 6.73, 90),
    item('projector', 'projection-a', 8.36, 2.1, 270),
    item('shelf', 'books', 12.8, 0.84, 98),
    item('bench', 'lobby-bench', 1.54, 0.36),
    // Both printers stand on cabinets by the lobby wall; move them in the editor if needed.
    ...(['inkjet', 'laser'] as const).flatMap((kind, i) => [
      { ...item('other', kind + '-stand', 0.38, l.lobby - 1.9 + i * 0.8, 270), name: '복합기 받침대' },
      item(kind, kind, 0.38, l.lobby - 1.9 + i * 0.8, 270),
    ]),
    {
      ...item('table', 'glass-table', l.left + 0.36, (l.top + l.bottom) / 2, 270),
      width: 1.25,
      depth: 0.5,
      height: 0.48,
    },
    { ...item('table', 'room-table', 1.65, l.lobby + 0.45), width: 2.35 },
    ...[0.96, 1.65, 2.34].map((x, i) => ({
      ...item('chair', 'c' + i, x, l.lobby + 1.03),
      info: '테이블 앞에 놓인 의자입니다.',
    })),
  )
  return out.filter(fits)
}
