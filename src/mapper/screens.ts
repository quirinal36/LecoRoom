import * as T from 'three'
import type { Fixture } from './furniture'

// One shared texture for all displays. Draw a sample project in the editor so
// the screens stay readable when the visitor sits down, without loading assets.
export function screens(items: Fixture[]) {
  const screens = items.filter((f) => f.kind === 'monitor' || f.kind === 'display')
  const canvas = document.createElement('canvas')
  canvas.width = 768
  canvas.height = 448
  const g = canvas.getContext('2d')!
  function rect(x: number, y: number, w: number, h: number, color: string) {
    g.fillStyle = color
    g.fillRect(x, y, w, h)
  }
  function text(x: number, y: number, label: string, color = '#d5e2ff', size = 14) {
    g.fillStyle = color
    g.font = size + 'px monospace'
    g.fillText(label, x, y)
  }
  rect(0, 0, 768, 448, '#182339')
  rect(0, 0, 768, 38, '#0b172a')
  text(20, 25, 'LECO  /  Studio', '#7bead6', 16)
  text(602, 24, '301   •   Preview')
  for (let i = 0; i < 3; i++) rect(16 + 24 * i, 51, 15, 13, ['#ffa89d', '#ffd07a', '#6ee0ca'][i])
  text(109, 62, 'scene.ts')
  rect(0, 78, 354, 336, '#132036')
  const lines = [
    '// Creative coding',
    'const scene = new Scene()',
    'const sky = new Sky()',
    'scene.add(sky)',
    '',
    'function draw(time) {',
    '  cube.rotateY(time)',
    '  light.position.set(2, 5, 4)',
    '  render(scene, camera)',
    '}',
    '',
    'animate(draw)',
  ]
  lines.forEach((line, i) => {
    text(15, 109 + i * 23, String(i + 1), '#657899')
    text(47, 109 + i * 23, line, ['#88d6bc', '#80b9ff', '#d7e0ff', '#f6c18a'][i % 4], 16)
  })
  const grad = g.createLinearGradient(0, 78, 0, 414)
  grad.addColorStop(0, '#2540aa')
  grad.addColorStop(1, '#288fcd')
  g.fillStyle = grad
  g.fillRect(363, 78, 405, 336)
  g.strokeStyle = '#86dfff50'
  for (let i = 0; i < 17; i++) {
    g.beginPath()
    g.moveTo(363 + i * 25, 324)
    g.lineTo(363 + (i - 4) * 50, 414)
    g.stroke()
    if (i < 6) rect(363, 324 + i * i * 3, 405, 1, '#90edff55')
  }
  function face(path: string, color: string) {
    g.fillStyle = color
    g.fill(new Path2D(path))
  }
  face('M565 138 L661 189 L565 240 L469 189Z', '#acffef')
  face('M469 189 L565 240 L565 346 L469 295Z', '#32d2be')
  face('M565 240 L661 189 L661 295 L565 346Z', '#157c98')
  text(381, 102, '3D VIEW', '#c6edff', 13)
  rect(0, 414, 768, 34, '#0c5a88')
  text(17, 437, '✓ Ready')
  text(632, 437, 'UTF-8  •  TS')
  const texture = new T.CanvasTexture(canvas)
  texture.colorSpace = T.SRGBColorSpace
  const mesh = new T.InstancedMesh(
    new T.PlaneGeometry(),
    new T.MeshBasicMaterial({ map: texture }),
    screens.length,
  )
  mesh.userData.ids = screens.map((f) => f.id)
  screens.forEach((f, i) => {
    const monitor = f.kind === 'monitor'
    const h = monitor ? 0.8 : 0.48
    const front = (monitor ? 0.23 : 0.19) * 0.51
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
