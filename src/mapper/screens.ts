import * as T from 'three'
import type { Fixture } from './furniture'

// One shared texture for all displays: the studio's start screen, drawn here so
// nothing has to load. The title is large enough to read from across the room.
export function screens(items: Fixture[]) {
  const screens = items.filter((f) => f.kind === 'monitor' || f.kind === 'display')
  const canvas = document.createElement('canvas')
  canvas.width = 768
  canvas.height = 448
  const g = canvas.getContext('2d')!
  const sans = 'Pretendard, "Malgun Gothic", "Apple SD Gothic Neo", sans-serif'
  function fill(x: number, y: number, w: number, h: number, from: string, to = from, radius = 0) {
    const shade = g.createLinearGradient(x, y, x + w, y + h)
    shade.addColorStop(0, from)
    shade.addColorStop(1, to)
    g.fillStyle = shade
    g.beginPath()
    g.roundRect(x, y, w, h, radius)
    g.fill()
  }
  function text(x: number, y: number, label: string, color: string, font: string) {
    g.fillStyle = color
    g.font = font + ' ' + sans
    g.fillText(label, x, y)
  }
  fill(0, 0, 768, 448, '#131a40', '#1d2a6b')
  // Logo: the angle brackets from the lounge sign.
  fill(40, 44, 76, 76, '#4f7cff', '#7b5cff', 18)
  g.strokeStyle = 'white'
  g.lineWidth = 7
  g.lineCap = g.lineJoin = 'round'
  g.stroke(new Path2D('M68 66 L54 82 L68 98 M88 66 L102 82 L88 98'))
  text(136, 96, '렛츠코딩스튜디오', 'white', '800 58px')
  text(138, 132, "LET'S CODING STUDIO", '#8fb4ff', '600 19px')
  text(40, 196, '오늘 만들 작품을 골라 보세요', '#d9e3ff', '600 25px')
  const works: [title: string, from: string, to: string][] = [
    ['AI 코딩', '#ff8a5c', '#ffcf5c'],
    ['게임 만들기', '#37c8a5', '#3d8bff'],
    ['3D 모델링', '#a56bff', '#ff6fb1'],
    ['작품 공유', '#3fa9ff', '#6a6cff'],
  ]
  works.forEach(([title, from, to], i) => {
    const x = 40 + i * 176
    fill(x, 222, 160, 168, '#f4f7ff', '#f4f7ff', 16)
    fill(x + 10, 232, 140, 96, from, to, 10)
    text(x + 14, 362, title, '#1a2350', '700 22px')
  })
  text(40, 424, '● 접속됨   301호', '#7bead6', '600 17px')
  const texture = new T.CanvasTexture(canvas)
  texture.colorSpace = T.SRGBColorSpace
  const mesh = new T.InstancedMesh(
    new T.PlaneGeometry(),
    new T.MeshBasicMaterial({ map: texture, toneMapped: false }),
    screens.length,
  )
  mesh.userData.ids = screens.map((f) => f.id)
  screens.forEach((f, i) => {
    const monitor = f.kind === 'monitor'
    const h = monitor ? 0.8 : 0.48
    const front = (monitor ? 0.12 : 0.19) * 0.51
    const m = new T.Matrix4().makeRotationY((-f.angle * Math.PI) / 180).setPosition(f.x, f.z, f.y)
    m.multiply(
      new T.Matrix4()
        .makeScale(f.width * 0.947, f.height * h * 0.88, 1)
        .setPosition(0, f.height * (1 - h * 0.49), f.depth * front),
    )
    mesh.setMatrixAt(i, m)
  })
  return mesh
}
