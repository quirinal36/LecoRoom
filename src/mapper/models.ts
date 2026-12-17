import * as T from 'three'
import type { Fixture } from './furniture'

// Parts are fractions of the editable bounding box in local X, floor Y and height.
// A single coloured instance buffer serves every workstation and its accessories.
// By day the room is mirrored in them: laminate, lacquered steel and moulded plastic have a soft sheen.
export function models(items: Fixture[], day = false) {
  const parts: { id: string; matrix: T.Matrix4; color: number }[] = []
  const charcoal = 0x222b3a,
    metal = 0x596575,
    black = 0x131b29,
    wood = 0xd5a269,
    white = 0xfaf8f1,
    steel = 0x3a3d42,
    shell = 0x1d1e21,
    ink = 0x1c1d20,
    keys = 0x34363c,
    blue = 0x2563b8
  const sides = [-1, 1]
  for (const f of items) {
    const { width: w, height: h, depth: d } = f
    const parent = new T.Matrix4().makeRotationY((-f.angle * Math.PI) / 180).setPosition(f.x, f.z, f.y)
    // Lean tips the top of a part towards the back, splay towards the left.
    function part(
      x: number,
      y: number,
      z: number,
      a: number,
      b: number,
      c: number,
      color: number,
      lean = 0,
      splay = 0,
    ) {
      const m = new T.Matrix4().compose(
        new T.Vector3(x * w, (z + c / 2) * h, y * d),
        new T.Quaternion().setFromEuler(new T.Euler(lean, 0, splay)),
        new T.Vector3(w * a, h * c, d * b),
      )
      parts.push({ id: f.id, matrix: parent.clone().multiply(m), color })
    }
    function screen(bottom: number, height: number, depth: number) {
      part(0, 0, bottom, 1, depth, height, black)
      part(0.4, depth * 0.54, bottom + height * 0.025, 0.035, 0.03, height * 0.016, 0x57fdcc)
    }
    switch (f.kind) {
      case 'counter':
        // Built in finer detail by buildCounter().
        break
      case 'desk':
        // Desker desk: black laminate on birch plywood, with slim steel legs at the corners.
        part(0, 0, 0.945, 1, 1, 0.035, 0xd8bf8e)
        part(0, 0, 0.98, 1, 1, 0.02, 0x25272b)
        for (const s of sides) {
          for (const t of sides) part(s * 0.472, t * 0.462, 0, 0.045, 0.058, 0.945, steel)
          part(0, s * 0.462, 0.885, 0.9, 0.03, 0.06, steel)
        }
        // Full-size black keyboard straight on the desk: palm rest, then the main
        // keys, the navigation keys and the number pad, each in six rows.
        part(-0.13, 0.2, 1, 0.5, 0.25, 0.012, ink, 0.05)
        part(-0.13, 0.305, 1, 0.5, 0.045, 0.008, 0x121316)
        for (let row = 0; row < 6; row++)
          for (const [x, wide] of [
            [-0.215, 0.31],
            [-0.01, 0.068],
            [0.078, 0.086],
          ])
            part(x, 0.105 + row * 0.034, 1.0155 - row * 0.0016, wide, 0.027, 0.007, keys, 0.05)
        // Mouse on a black pad with a red stitched edge.
        part(0.31, 0.2, 1, 0.3, 0.32, 0.003, 0xc8322d)
        part(0.31, 0.2, 1, 0.282, 0.296, 0.005, 0x101114)
        part(0.3, 0.21, 1.005, 0.07, 0.15, 0.026, ink)
        part(0.3, 0.222, 1.031, 0.058, 0.1, 0.014, ink)
        part(0.3, 0.158, 1.031, 0.01, 0.028, 0.006, 0x6d7178)
        break
      case 'bench':
      case 'table':
        part(0, 0, 0.93, 1, 1, 0.055, wood)
        part(0, 0, 0.985, 1, 1, 0.015, 0xebc591)
        for (const sign of sides) {
          for (const t of sides) part(sign * 0.445, t * 0.39, 0.02, 0.038, 0.072, 0.91, charcoal)
          part(sign * 0.445, 0, 0, 0.05, 0.89, 0.055, black)
        }
        part(0, -0.37, 0.64, 0.88, 0.048, 0.24, wood)
        break
      case 'chair':
        // One-piece black shell on four thin splayed legs.
        part(0, -0.03, 0.54, 0.94, 0.8, 0.035, shell)
        part(0, -0.43, 0.515, 0.9, 0.1, 0.03, shell, 0.45)
        part(0, 0.37, 0.55, 0.9, 0.07, 0.2, shell, 0.5)
        part(0, 0.455, 0.7, 0.84, 0.05, 0.3, shell, 0.12)
        for (const s of sides)
          for (const t of sides) part(s * 0.36, t * 0.34, 0, 0.05, 0.05, 0.55, black, -t * 0.16, s * 0.16)
        break
      case 'inkjet':
        // Tank printer: flat scanner lid, tilted panel, output tray and ink tanks at the front right.
        part(0, -0.04, 0, 1, 0.88, 0.74, ink)
        part(0, -0.04, 0.74, 0.97, 0.86, 0.2, 0x26272b)
        part(-0.06, -0.06, 0.94, 0.6, 0.7, 0.06, ink)
        part(-0.12, 0.4, 0.42, 0.62, 0.05, 0.3, 0x2c2d31, -0.5)
        part(-0.12, 0.415, 0.5, 0.14, 0.03, 0.14, 0x7f93a3, -0.5)
        part(-0.1, 0.42, 0.1, 0.58, 0.16, 0.05, 0x26272b)
        part(0.4, 0.36, 0, 0.2, 0.2, 0.7, 0x26272b)
        for (let i = 0; i < 4; i++) part(0.335 + i * 0.043, 0.465, 0.12, 0.028, 0.01, 0.22, 0xcfd3d6)
        break
      case 'laser':
        part(0, 0, 0, 1, 0.94, 0.62, 0xe6e7e8)
        part(0, 0.475, 0.05, 0.86, 0.02, 0.2, 0xcfd1d4)
        part(0, 0.2, 0.4, 0.8, 0.5, 0.03, 0x2b2d31)
        part(0, -0.04, 0.62, 1, 0.9, 0.2, 0x3a3d42)
        part(0, -0.06, 0.82, 0.86, 0.6, 0.18, 0xe6e7e8)
        part(0.02, 0.44, 0.66, 0.5, 0.06, 0.2, 0x2b2d31, -0.5)
        part(0.02, 0.455, 0.72, 0.16, 0.03, 0.1, 0x7f93a3, -0.5)
        break
      case 'monitor':
        // Thin panel on a flat rectangular foot, with a slim neck behind it.
        part(0, 0.08, 0, 0.42, 0.82, 0.022, ink)
        part(0, -0.19, 0.02, 0.1, 0.13, 0.5, ink)
        part(0, -0.11, 0.42, 0.2, 0.12, 0.2, ink)
        screen(0.2, 0.8, 0.12)
        break
      case 'pc':
        part(0, 0, 0, 1, 0.96, 1, black)
        part(0, 0.485, 0.04, 0.87, 0.03, 0.92, charcoal)
        for (let i = 0; i < 7; i++) part(0, 0.503, 0.11 + i * 0.07, 0.64, 0.016, 0.027, black)
        part(0.26, 0.505, 0.85, 0.16, 0.02, 0.045, 0x44e7cf)
        break
      case 'display':
        for (const s of sides) {
          part(s * 0.31, 0, 0, 0.07, 1, 0.045, charcoal)
          part(s * 0.24, 0, 0.04, 0.03, 0.15, 0.63, metal)
        }
        part(0, 0, 0.28, 0.64, 0.61, 0.03, charcoal)
        screen(0.52, 0.48, 0.19)
        break
      case 'board':
        part(0, 0, 0, 1, 0.72, 1, metal)
        part(0, 0.38, 0.026, 0.97, 0.06, 0.95, white)
        part(0, 0.43, 0.02, 0.88, 0.15, 0.022, metal)
        for (const s of sides) part(0.24 * s, 0.46, 0.042, 0.075, 0.07, 0.012, s > 0 ? blue : 0xba3c37)
        break
      case 'shelf':
        part(0, -0.46, 0, 1, 0.08, 1, 0x926342)
        for (const s of sides) part(0.48 * s, 0, 0, 0.04, 1, 1, wood)
        for (let i = 0; i <= 4; i++) {
          part(0, 0, i * 0.24, 0.97, 1, 0.04, wood)
          if (i < 4)
            for (let j = 0; j < 9 - i; j++)
              part(
                -0.414 + j * 0.087,
                0,
                0.04 + i * 0.24,
                0.077,
                0.8,
                0.13 + 0.025 * ((j + i) % 3),
                [metal, 0x58838d, white, 0xdc8554, blue][(j + 2 * i) % 5],
              )
        }
        break
      case 'projector':
        part(0, 0, 0.44, 0.17, 0.2, 0.56, metal)
        part(0, 0, 0, 1, 0.96, 0.45, white)
        part(-0.25, 0.49, 0.1, 0.27, 0.06, 0.24, black)
        break
      default:
        part(0, 0, 0, 1, 1, 1, 0x99b6c4)
    }
  }
  const mesh = new T.InstancedMesh(
    new T.BoxGeometry(),
    new T.MeshStandardMaterial({ roughness: day ? 0.5 : 0.78 }),
    parts.length,
  )
  mesh.userData.ids = parts.map((p) => p.id)
  mesh.castShadow = true
  mesh.receiveShadow = true
  parts.forEach(({ matrix, color }, i) => {
    mesh.setMatrixAt(i, matrix)
    mesh.setColorAt(i, new T.Color(color))
  })
  return mesh
}
