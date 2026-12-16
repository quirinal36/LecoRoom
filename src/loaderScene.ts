// Room 301 drawn in light: its walls, its 27 seats, and the guide waking up at the desk.
// output/LecoRoom-loader.html is the study this comes from.
const walls: [number, number, number, number, number][] = [
  [0, 0, 13.6, 0, 0],
  [0, 0, 0, 0.26, 0],
  [0, 1.26, 0, 9.3, 0],
  [0, 9.3, 2.7, 9.3, 0],
  [2.7, 9.3, 9, 9.3, 1],
  [9, 9.3, 12.3, 9.3, 0],
  [13.6, 0, 12.3, 9.3, 1],
  [4.55, 0, 4.55, 4.32, 2],
  [4.56, 5.6, 4.56, 9.3, 2],
  [5.92, 4.32, 5.92, 4.43, 2],
  [5.92, 5.38, 5.92, 8.28, 2],
  [4.55, 4.32, 4.68, 4.32, 2],
  [5.63, 4.32, 5.92, 4.32, 2],
  [5.92, 4.32, 12.996, 4.32, 2],
  [0, 5.6, 3.49, 5.6, 3],
  [4.44, 5.6, 5.92, 5.6, 2],
  [2.41, 2.15, 2.41, 3.95, 3],
  [2.41, 2.15, 3.47, 2.15, 3],
  [2.41, 3.95, 4.55, 3.95, 3],
]
const seats: [number, number, number?][] = [
  [5.74, 0.94, 1],
  [7.63, 0.48],
  [8.57, 0.48],
  [9.51, 0.48],
  [10.45, 0.48],
  [11.39, 0.48],
  [7.82, 1.86],
  [8.76, 1.86],
  [9.7, 1.86],
  [10.64, 1.86],
  [7.87, 3.84, 2],
  [8.85, 3.86, 2],
  [9.84, 3.87, 2],
  [10.84, 3.86, 2],
  [11.82, 3.87, 2],
  [8.07, 4.78],
  [9.02, 4.78],
  [9.97, 4.78],
  [10.92, 4.78],
  [11.87, 4.78],
  [9.03, 6.57],
  [9.98, 6.57],
  [7.46, 8.39, 1],
  [8.64, 8.82, 2],
  [9.57, 8.82, 2],
  [10.5, 8.82, 2],
  [11.43, 8.82, 2],
]
type Point = [number, number]
// The context being drawn on. Only one loading screen is up at a time.
let c: CanvasRenderingContext2D
const { cos, sin, PI, hypot, abs, min, max } = Math,
  tau = PI * 2
const clamp = (x: number) => max(0, min(1, x)),
  mix = (a: number, b: number, t: number) => a + (b - a) * t
// 0 before a, 1 after b, smooth between.
function rise(t: number, a: number, b: number) {
  const s = clamp((t - a) / (b - a))
  return s * s * (3 - 2 * s)
}
const ice = '#a0faff',
  blue = '#3eaeff',
  cyan = '#2bdcff',
  gold = '#ffb15c',
  white = '#eefeff'
function path(points: Point[], color: string, a = 1, w = 1, fill = false) {
  if (a <= 0) return
  c.globalAlpha = clamp(a)
  c.beginPath()
  for (const p of points) c.lineTo(p[0], p[1])
  if (fill) {
    c.fillStyle = color
    c.fill()
  } else {
    c.lineWidth = w
    c.strokeStyle = color
    c.stroke()
  }
}
function dot([x, y]: Point, sz: number, color: string, a = 1) {
  c.fillStyle = color
  c.globalAlpha = clamp(a)
  c.fillRect(x - sz / 2, y - sz / 2, sz, sz)
}
function glow([x, y]: Point, r: number, color: string, a: number) {
  if (r <= 0 || a <= 0) return
  const g = c.createRadialGradient(x, y, 0, x, y, r)
  g.addColorStop(0, color)
  g.addColorStop(0.26, color + '56')
  g.addColorStop(1, color + '00')
  c.globalAlpha = clamp(a)
  c.fillStyle = g
  c.fillRect(x - r, y - r, r * 2, r * 2)
}
function arc(
  x: number,
  y: number,
  r: number,
  flat: number,
  start: number,
  end: number,
  color: string,
  a: number,
  w = 1,
  tilt = 0,
) {
  if (end <= start || a <= 0) return
  c.beginPath()
  c.ellipse(x, y, r, flat * r, tilt, start, end)
  c.globalAlpha = clamp(a)
  c.strokeStyle = color
  c.lineWidth = w
  c.stroke()
}
// t is how far the story has come, 0 to 1. spin only turns the ornaments, so the picture
// stays alive while a slow stage holds t still.
export function draw(canvas: HTMLCanvasElement, t: number, spin: number) {
  const context = canvas.getContext('2d')
  if (!context || !canvas.width || !canvas.height) return
  c = context
  const narrow = clamp((1.55 - canvas.width / canvas.height) * 1.5)
  const scale = min(canvas.width / (1040 - 110 * narrow), canvas.height / 604)
  c.setTransform(scale, 0, 0, scale, canvas.width / 2, canvas.height * 0.465)
  const X = canvas.width / scale / 2,
    Y = canvas.height / scale
  c.clearRect(-X, -Y, 2 * X, Y * 2)
  c.globalCompositeOperation = 'lighter'
  const open = rise(t, 0.11, 0.39),
    focus = rise(t, 0.72, 0.97),
    finish = rise(t, 0.91, 0.99)
  const angle = -0.85 + 0.37 * open + 0.12 * focus,
    cs = cos(angle),
    sn = sin(angle)
  const unit = 60 - 9 * open + 14 * focus,
    flat = 0.48 - 0.045 * open - 0.1 * focus
  const side = open * (1 - focus)
  function proj(x: number, y: number, z = 0): Point {
    const dx = x - 1.56 - 4.95 * side,
      dy = y - 2.9 - 1.74 * side
    return [
      (dx * cs - dy * sn) * unit,
      (dx * sn + dy * cs) * flat * unit +
        (1.6 + 0.6 * focus - z) * unit * Math.sqrt(1 - flat * flat) -
        side * 31,
    ]
  }
  const base = proj(1.56, 2.9),
    center = proj(1.56, 2.9, 1.6 + 0.6 * focus)
  const alpha = 1 - 0.8 * focus
  for (let i = -22; i <= 22; i++) {
    const a = (i % 5 ? 0.046 : 0.115) * (0.52 + 0.48 * side)
    path([proj(i, -19), proj(i, 29)], blue, a)
    path([proj(-17, i), proj(29, i)], blue, a)
  }
  for (let i = -7; i < 12; i++)
    for (let j = -5; j < 9; j++) {
      const p = proj(i * 2, j * 2),
        q = sin(i * 16 + j * 119)
      dot(p, q > 0.55 ? 2.6 : 1.6, ice, (0.23 + 0.13 * q) * (0.42 + 0.58 * side))
    }
  for (let i = 0; i < 3; i++) {
    const r = unit * (1.6 + i * 0.44 + open * 0.7)
    arc(...base, r, flat, 0, tau, cyan, 0.48 - i * 0.105, 1)
    arc(...base, r, flat, -spin * 6 + i * 2, -spin * 6 + i * 2 + 1.2, white, 0.78, 1.7)
  }
  glow(base, 130, blue, 0.32)
  // Extrude a cutaway drawing. The near walls are lowered to expose the seats.
  if (t > 0.12) {
    const floor: Point[] = [
      [0, 0],
      [13.6, 0],
      [12.3, 9.3],
      [0, 9.3],
      [0, 0],
    ]
    path(
      floor.map((p) => proj(...p)),
      blue,
      0.051 * open * alpha,
      0,
      true,
    )
    for (let i = 1; i <= 3; i++)
      path(
        floor.map((p) => proj(...p, -0.088 * i)),
        blue,
        (0.26 * open * alpha) / i,
        1.5,
      )
    walls.forEach(([x, y, u, v, k], i) => {
      const s = 0.12 + min(0.14, i * 0.008),
        f = rise(t, s, s + 0.116),
        h = rise(t, s + 0.065, s + 0.205)
      if (!f) return
      const m = mix(x, u, f),
        n = mix(y, v, f),
        z = h * ((x === 0 && u === 0) || y === 9.3 ? 0.56 : k === 2 ? 1.68 : 2.55)
      const a = proj(x, y),
        b = proj(m, n),
        d = proj(x, y, z),
        e = proj(m, n, z)
      const tint = k % 2 ? cyan : blue,
        brt = alpha * (0.6 + 0.4 * h)
      path([a, b, e, d], tint, (k % 2 ? 0.074 : 0.115) * brt, 0, true)
      path([a, b], cyan, 0.24 * brt, 5)
      path([a, b], white, 0.84 * brt, 1.2)
      path([a, d, e, b], tint, 0.82 * brt, 1.25)
      path([d, e], ice, 0.85 * brt, 1.2)
      if (h > 0) {
        path([proj(x, y, z * 0.94), proj(m, n, z * 0.94)], ice, 0.34 * brt, 0.7)
        const steps = Math.ceil(hypot(x - m, y - n) / (k % 2 ? 0.85 : 0.28))
        for (let j = 0; j <= steps; j++) {
          let px = mix(x, m, j / steps),
            py = mix(y, n, j / steps)
          path([proj(px, py, 0), proj(px, py, z)], tint, (k % 2 ? 0.36 : 0.12) * brt, 0.75)
        }
      }
      for (const p of [a, d, e]) dot(p, 3, ice, brt)
      if (h < 1) {
        glow(e, 16, cyan, f)
        dot(e, 4, white, f)
      }
    })
    // Each newly connected desk sends a short pulse back to reception.
    seats.forEach(([x, y, rot = 0], i) => {
      const s = 0.39 + (0.29 * i) / 26,
        up = rise(t, s, s + 0.07)
      if (!up) return
      const sign = rot === 2 ? -1 : 1
      const local = (a: number, b: number, z = 0) =>
        rot === 1 ? proj(x - b, y + a, z * up) : proj(x + a * sign, y + b * sign, z * up)
      const w = rot === 1 ? 0.78 : 0.44
      const desk = [
        local(-w, -0.34, 0.74),
        local(w, -0.34, 0.74),
        local(w, 0.34, 0.74),
        local(-w, 0.34, 0.74),
      ]
      const a = alpha * up,
        tint = i < 15 ? ice : '#6ac2ff'
      path(desk, tint, 0.135 * a, 0, true)
      path([...desk, desk[0]], tint, 0.76 * a, 1)
      for (const off of [-w + 0.045, w - 0.045]) {
        path(
          [local(off, -0.29, 0.72), local(off, -0.29), local(off, 0.3), local(off, 0.3, 0.72)],
          blue,
          0.52 * a,
          0.88,
        )
      }
      const monitor = [
        local(-0.28, -0.19, 0.93),
        local(0.28, -0.19, 0.93),
        local(0.28, -0.19, 1.26),
        local(-0.28, -0.19, 1.26),
      ]
      path(monitor, cyan, 0.28 * a, 0, true)
      path([...monitor, monitor[0]], ice, 0.89 * a, 1)
      path([local(0, -0.19, 0.74), local(0, -0.19, 0.93)], white, 0.87 * a, 2)
      const pulse = clamp((t - s - 0.045) / 0.185),
        p = local(0, -0.19, 1.25)
      glow(p, 25, cyan, a * (1 - pulse))
      if (pulse > 0 && pulse < 1) {
        const trail: Point[] = []
        for (let j = 0; j <= 12; j++) {
          const v = max(0, pulse - 0.012 * (12 - j))
          trail.push(
            proj(mix(x, 1.56, v), mix(y, 2.9, v), 1.23 + 0.37 * v + sin(PI * v) * (1.22 + (i % 4) * 0.36)),
          )
        }
        const q = trail[12],
          b = sin(PI * pulse)
        path(trail, gold, 0.72 * b, 1.18)
        dot(q, 3.5, white, b)
        glow(q, 12, gold, b)
      }
    })
    for (const [x, y, r] of [
      [12.95, 1.3, 'A'],
      [12.2, 7, 'B'],
    ] as const) {
      const a = rise(t, 0.33, 0.41) * (1 - rise(t, 0.72, 0.79))
      const p = proj(x, y, 1.43),
        lx = r === 'A' ? 346 : 415,
        ly = p[1] - 48
      path([p, [p[0] + 48, ly], [lx + 35, ly]], ice, 0.62 * a, 1)
      dot(p, 4, white, a)
      c.globalAlpha = a
      c.textAlign = 'center'
      c.font = '600 ' + (15 + 8 * narrow) + 'px Consolas, monospace'
      c.fillStyle = ice
      c.fillText(r + ' / ' + (r === 'A' ? '15' : '12'), lx, ly - 9)
    }
  }
  // Local point cloud, orbit tracks and the 27 distinct segments of the outer dial.
  const born = rise(t, 0, 0.14),
    wake = rise(t, 0.66, 0.95)
  const radius =
    (0.33 + 0.67 * born) *
    (89 - 47 * open + 82 * wake + 19 * focus) *
    (1 + 0.045 * sin(PI * finish)) *
    (1 + narrow * (0.52 - 0.46 * side))
  const [x, y] = center,
    R = radius
  const pulse = 0.5 + 0.5 * cos(spin * 32)
  path([base, center], cyan, 0.26, 1.3)
  for (let i = 0; i < 3; i++) {
    const f = (spin * 3 + i / 3) % 1
    arc(...base, unit * (1.7 + f * 1.8), flat, 0, tau, ice, 0.21 * (1 - f), 1)
  }
  c.globalCompositeOperation = 'source-over'
  const shade = c.createRadialGradient(x, y, 0, x, y, 1.42 * R)
  shade.addColorStop(0, '#040c18')
  shade.addColorStop(0.53, '#06101ee9')
  shade.addColorStop(1, '#05122100')
  c.globalAlpha = 1
  c.fillStyle = shade
  c.fillRect(x - 1.5 * R, y - 1.5 * R, 3 * R, 3 * R)
  c.globalCompositeOperation = 'lighter'
  glow(center, R * 1.97, blue, 0.22)
  glow(center, R * 0.91, gold, 0.2 + 0.13 * pulse)
  for (let i = 0; i < 7; i++) {
    const f = rise(t, i * 0.012, i * 0.012 + 0.116)
    const angle = spin * (i % 2 === 0 ? 1.5 : -1.4) + i * 1.73
    const r = R * (0.5 + i * 0.098) + 18 * (1 - f)
    arc(x, y, r, 1, angle, angle + tau * f, blue, 0.18 + 0.04 * (i % 3), 0.85)
    for (let j = 0; j < 5; j++) {
      const a = angle + (j * tau) / 5
      arc(
        x,
        y,
        r,
        1,
        a,
        a + f * (0.09 + (0.45 * ((i + 2 * j) % 4)) / 3),
        i % 3 ? ice : gold,
        0.45 + i * 0.04,
        i === 5 ? 2.5 : 1,
      )
    }
  }
  // Latitude bands have real front and back depth, with staggered points on each.
  for (let i = -9; i <= 9; i++) {
    const h = i / 10,
      size = Math.sqrt(1 - h * h),
      f = rise(t, 0.012 * abs(i), 0.12 + 0.012 * abs(i))
    const count = Math.round(60 * size),
      angle = spin * (i % 2 ? -1 : 1) * 1.74 + i * 13.26
    const radius = (0.47 + 0.29 * open + 0.14 * wake) * R
    for (let j = 0; j < count * f; j++) {
      const a = angle + (j * tau) / count
      const dx = size * cos(a),
        dz = size * sin(a),
        dy = h * 0.93 - 0.37 * dz
      if (dx * dx + dy * dy < 0.26) continue
      const b = (0.55 + dz * 0.43) * (0.72 + 0.28 * sin(i * 12 + j * 81 + spin * 18))
      dot([x + radius * dx, y + radius * dy], max(1, 2.5 * b), i % 3 ? gold : ice, b)
    }
  }
  for (let j = 0; j < 3; j++) {
    const a = -0.42 + j * 0.5 + 0.21 * sin(spin * 6 + j)
    const r = R * (1.1 + 0.07 * j),
      k = 0.25 + 0.08 * j
    arc(x, y, r, k, 0, tau, j ? cyan : gold, 0.34, 0.9, a)
    const b = 3 * spin * PI + j * 2
    arc(x, y, r, k, b - 0.74, b, ice, 0.96, 1.6, a)
    const p: Point = [
      x + r * (cos(a) * cos(b) - k * sin(a) * sin(b)),
      y + r * (sin(a) * cos(b) + k * cos(a) * sin(b)),
    ]
    dot(p, 3, white)
    glow(p, 10, cyan, 0.75)
  }
  for (let i = 0; i < 27; i++) {
    const a = (i / 27 - 0.25) * tau,
      f = rise(t, 0.6 + (0.29 * i) / 26, 0.64 + (0.29 * i) / 26)
    const r = R * 1.17 + (1 - f) * 13
    arc(x, y, r, 1, a + 0.016, a + tau / 27 - 0.016, ice, 0.13 * born, 1)
    arc(x, y, r, 1, a + 0.016, a + (tau / 27) * f - 0.016, i % 3 ? gold : white, 0.96, 2.7)
    arc(
      x,
      y,
      r * 0.94,
      1,
      a + 0.016,
      a + (tau / 27) * f - 0.016,
      i % 3 ? gold : cyan,
      0.24,
      R * (i % 3 ? 0.042 : 0.077),
    )
    if (f > 0 && f < 1) glow([x + r * cos(a + 0.1), y + r * sin(a + 0.1)], 15, gold, sin(PI * f))
    for (let j = 0; j < 5; j++) {
      const b = a + (tau * j) / 135,
        v = R * 1.27
      const p = (l: number): Point => [x + (v + l) * cos(b), y + (v + l) * sin(b)]
      path([p(0), p(j === 0 ? 6 : 2)], ice, (0.18 + 0.6 * f) * born, j === 0 ? 1.5 : 0.9)
    }
  }
  // The two brackets separate to reveal the lounge's slash.
  const mark = rise(t, 0.885, 0.98),
    l = R * 0.285
  glow(center, R * 0.58, gold, 0.7 * (1 - mark))
  glow(center, R * 0.23, white, 0.85 * (1 - mark))
  const beam = R * (0.26 + 2.06 * sin(PI * mark))
  path(
    [
      [x - beam, y],
      [x + beam, y],
    ],
    gold,
    0.46 * (1 - mark),
    1.2,
  )
  for (const sign of [-1, 1]) {
    const d = l * sign * mark
    path(
      [
        [x + d * 0.53, y - l * 0.51],
        [x + d * 1.03, y],
        [x + d * 0.53, y + l * 0.51],
      ],
      white,
      mark,
      4.5,
    )
  }
  path(
    [
      [x + 0.18 * l, y - 0.76 * l],
      [x - 0.18 * l, y + 0.76 * l],
    ],
    gold,
    mark,
    4.5,
  )
  arc(x, y, R * (1.1 + 0.6 * finish), 1, 0, tau, ice, 0.6 * sin(PI * finish), 1.7)
  c.globalAlpha = 1
}
