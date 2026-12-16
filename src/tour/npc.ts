import * as T from 'three'

// The lobby guide: a small stylised figure that turns to face the visitor.
// Local +Z is the way the figure looks; sizes are in metres.
export function buildGuide(name: string) {
  const group = new T.Group()
  const coat = (color: number) => new T.MeshLambertMaterial({ color })
  const skin = coat(0xf1c7a4),
    hoodie = coat(0x2f62ee),
    navy = coat(0x1d2a4a),
    dark = coat(0x2a1f1b),
    white = coat(0xfbfbf8)
  function part(geometry: T.BufferGeometry, material: T.Material, x: number, y: number, z: number) {
    const mesh = new T.Mesh(geometry, material)
    mesh.position.set(x, y, z)
    return mesh
  }
  const body = new T.Group()
  for (const side of [-1, 1]) {
    body.add(part(new T.CylinderGeometry(0.066, 0.058, 0.66, 12), navy, side * 0.085, 0.4, 0))
    body.add(part(new T.BoxGeometry(0.1, 0.07, 0.22), white, side * 0.085, 0.035, 0.035))
  }
  body.add(part(new T.CapsuleGeometry(0.175, 0.36, 6, 16), hoodie, 0, 1, 0))
  // A staff badge on a lanyard.
  body.add(part(new T.BoxGeometry(0.075, 0.1, 0.012), white, 0.02, 1.02, 0.172))
  body.add(part(new T.CylinderGeometry(0.052, 0.06, 0.07, 12), skin, 0, 1.33, 0))
  const head = new T.Group()
  head.position.y = 1.5
  head.add(part(new T.SphereGeometry(0.155, 24, 18), skin, 0, 0, 0))
  // Hair covers the top and back of the head.
  const hair = part(
    new T.SphereGeometry(0.166, 24, 18, 0, Math.PI * 2, 0, Math.PI * 0.56),
    dark,
    0,
    0.012,
    -0.018,
  )
  hair.rotation.x = -0.32
  head.add(hair)
  for (const side of [-1, 1])
    head.add(part(new T.SphereGeometry(0.017, 10, 8), dark, side * 0.055, 0.01, 0.144))
  const smile = part(new T.TorusGeometry(0.036, 0.007, 6, 14, Math.PI * 0.8), dark, 0, -0.04, 0.142)
  smile.rotation.z = Math.PI * 1.1
  head.add(smile)
  body.add(head)
  // Arms hang from the shoulders; the right one waves.
  const arms = [-1, 1].map((side) => {
    const arm = new T.Group()
    arm.position.set(side * 0.2, 1.2, 0)
    arm.add(part(new T.CapsuleGeometry(0.05, 0.36, 4, 10), hoodie, 0, -0.2, 0))
    arm.add(part(new T.SphereGeometry(0.052, 10, 8), skin, 0, -0.45, 0))
    arm.rotation.z = side * 0.16
    body.add(arm)
    return arm
  })
  group.add(body)

  const canvas = document.createElement('canvas')
  canvas.width = 512
  canvas.height = 128
  const pen = canvas.getContext('2d')!
  pen.fillStyle = '#16264aee'
  pen.beginPath()
  pen.roundRect(4, 4, 504, 120, 60)
  pen.fill()
  pen.fillStyle = '#62e6c4'
  pen.beginPath()
  pen.arc(64, 64, 15, 0, Math.PI * 2)
  pen.fill()
  pen.fillStyle = 'white'
  pen.font = "700 58px 'Pretendard Variable', 'Malgun Gothic', sans-serif"
  pen.textBaseline = 'middle'
  pen.fillText(name, 98, 68, 380)
  const texture = new T.CanvasTexture(canvas)
  texture.colorSpace = T.SRGBColorSpace
  const tag = new T.Sprite(new T.SpriteMaterial({ map: texture, toneMapped: false }))
  tag.scale.set(0.64, 0.16, 1)
  tag.position.y = 1.88
  group.add(tag)
  group.traverse((obj) => (obj.userData.guide = true))
  return {
    group,
    // Face a point on the floor plan and play the idle motion for a moment in time.
    pose(seconds: number, x: number, z: number) {
      body.rotation.y = Math.atan2(x - group.position.x, z - group.position.z)
      body.position.y = Math.sin(seconds * 1.9) * 0.008
      head.rotation.z = Math.sin(seconds * 0.9) * 0.05
      const wave = Math.max(0, Math.sin(seconds * 0.7)) ** 3
      arms[1].rotation.z = 0.16 + wave * 2.5 + Math.sin(seconds * 9) * 0.22 * wave
    },
    dispose() {
      texture.dispose()
      tag.material.dispose()
    },
  }
}
