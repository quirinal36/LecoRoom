import * as T from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { buildOutside } from './outside'
import { buildStreet, type Outlook } from './street'
import {
  bottomWidth,
  ceiling,
  columns,
  depth,
  eastAt,
  footprint,
  inside,
  structure,
  wallSpan,
  thickness,
  type DoorPlan,
  type Layout,
} from './room'
import type { Camera } from './project'
import type { Fixture } from './furniture'
import { models } from './models'
import { finer, shapes } from './shapes'
import { screens } from './screens'
import { walkArea } from './navigation'
import { film, finish, floorShade, floorUV, paneUV, wallUV } from './finishes'
import { exposure, stamp, unit, unwrap, type Bake } from './lightmap'
import { createDaylight } from './daylight'
import { buildGuide, type Films } from '../tour/npc'
import { buildCounter } from '../tour/counter'

const frame = 0x23272e
// Not a legal fixture id, so it can never be mistaken for one.
export const guideId = '@guide'
type Surface = T.MeshStandardMaterial | T.MeshLambertMaterial | T.MeshBasicMaterial
type Area = ReturnType<typeof walkArea>
// Sampled from the room photos after balancing each one on its ceiling: the walls
// are all near white and differ mainly in hue. The lobby and glass room are tiled.
const coats: Partial<Record<Area, [kind: 'paint' | 'wallpaper', tint: number]>> = {
  '방 1': ['wallpaper', 0xf3f1ea],
  '방 2': ['paint', 0xd3dbe4],
  '방 2 창고': ['paint', 0xd3dbe4],
  '방 3': ['paint', 0xdedcd8],
}

// Recessed downlights in the lobby and LED panels in the rooms, as in the photos.
// Counts follow each room's size, so the fixtures stay put when a partition moves.
export function fixtures(l: Layout, show: boolean) {
  const spread = (lo: number, hi: number, n: number) =>
    Array.from({ length: n }, (_, i) => lo + ((hi - lo) * (i + 0.5)) / n)
  const grid = (x: number, x2: number, y: number, y2: number, pitchX: number, pitchY: number) =>
    spread(x, x2, Math.max(1, Math.round((x2 - x) / pitchX))).flatMap((px) =>
      spread(y, y2, Math.max(1, Math.round((y2 - y) / pitchY))).map((py) => ({ x: px, y: py })),
    )
  if (!show) return { panels: grid(0, bottomWidth, 0, depth, 3.1, 2.3), spots: [] }
  const { east1, west2, west3, north2, south3, lobby } = l
  return {
    panels: [
      ...grid(0, east1, lobby, depth, 2.5, 1.9),
      ...grid(east1, west2, lobby, depth, 2.5, 1.9),
      ...grid(west2, eastAt(depth), north2, depth, 2.5, 1.9),
      ...grid(west3, eastAt(south3), 0, south3, 2.5, 1.9),
    ],
    spots: [
      ...grid(0, west3, 0, lobby, 1.4, 1.4),
      ...(west2 - west3 > 0.6 && lobby - south3 > 0.6 ? grid(west3, west2, south3, lobby, 1.4, 1.4) : []),
    ],
  }
}

function dispose(group: T.Object3D) {
  const materials = new Set<T.Material>()
  group.traverse((obj) => {
    if (obj instanceof T.InstancedMesh) obj.dispose()
    if (obj instanceof T.Mesh || obj instanceof T.Line) {
      obj.geometry.dispose()
      // A wall between two rooms carries one material per face.
      for (const material of [obj.material].flat()) {
        if (materials.has(material)) continue
        materials.add(material)
        material.map?.dispose()
        material.aoMap?.dispose()
        material.dispose()
      }
    }
  })
  group.clear()
}

export function buildRoom(
  layout: Layout,
  settings: DoorPlan,
  show: boolean,
  pov: boolean,
  items: Fixture[],
  visitor: boolean,
  reflections: T.Texture,
  light?: Bake,
) {
  const group = new T.Group()
  const { walls, doors } = structure(layout, show, settings)
  // Each wall face takes the finish of the room it looks into. Without partitions
  // the floor is one open hall, so it keeps a single coat of paint.
  const made = new Map<string, Surface>()
  function coat(x: number, y: number) {
    const [kind, tint] = show
      ? (coats[walkArea(layout, { x, y })] ?? (['tile', 0xffffff] as const))
      : (['paint', 0xf7f6f1] as const)
    const key = kind + tint
    if (!made.has(key)) made.set(key, finish(kind, tint, light))
    return made.get(key)!
  }
  // Clear panes: a faint tint, with the reflection carrying most of the look.
  // Only glass samples the environment; on matt surfaces it costs more than it shows.
  const glazing = (color: number, opacity: number) =>
    new T.MeshStandardMaterial({
      color,
      roughness: 0.14,
      // By day the scene supplies the room itself to mirror.
      ...(light?.day ? {} : { envMap: reflections, envMapIntensity: 3 }),
      transparent: true,
      opacity,
      depthWrite: false,
    })
  // By day a photograph of the street stands behind the windows, and the glass is all but clear.
  const pane = glazing(0x9db3ae, 0.16),
    daylight = light?.day ? glazing(0xc3d0da, 0.14) : glazing(0xb6c7d6, 0.3),
    frost = film()
  function box(
    x: number,
    y: number,
    base: number,
    width: number,
    length: number,
    height: number,
    color: number | Surface,
    angle = 0,
  ) {
    const mesh = new T.Mesh(
      new T.BoxGeometry(width, height, length),
      typeof color === 'number'
        ? new T.MeshStandardMaterial({ color, roughness: color === frame ? 0.55 : 0.85 })
        : color,
    )
    if (mesh.material.map) wallUV(mesh.geometry)
    mesh.position.set(x, base + height / 2, y)
    mesh.rotation.y = -angle
    mesh.castShadow = !mesh.material.transparent
    mesh.receiveShadow = true
    group.add(mesh)
    return mesh
  }
  const shape = new T.Shape(footprint.map(([x, y]) => new T.Vector2(x, -y)))
  const slab = new T.Mesh(
    new T.ExtrudeGeometry(shape, { depth: 0.18, bevelEnabled: false }),
    finish('floor', 0xffffff, light),
  )
  floorUV(slab.geometry)
  // The bake already contains the contact shading.
  if (!light) slab.material.aoMap = floorShade(walls, items)
  slab.userData.plan = 'floor'
  slab.rotation.x = -Math.PI / 2
  slab.position.y = -0.18
  slab.receiveShadow = true
  group.add(slab)
  if (show) {
    // Room 1 is carpeted. It lies just above the tiles and shares their contact shading.
    const { east1, lobby } = layout
    const outline = [
      [0, lobby],
      [east1, lobby],
      [east1, depth],
      [0, depth],
    ]
    const rug = new T.Mesh(
      new T.ShapeGeometry(new T.Shape(outline.map(([x, y]) => new T.Vector2(x, -y)))),
      finish('carpet', 0xffffff, light),
    )
    floorUV(rug.geometry)
    rug.material.aoMap = slab.material.aoMap
    rug.userData.plan = 'floor'
    rug.rotation.x = -Math.PI / 2
    rug.position.y = 0.004
    rug.receiveShadow = true
    group.add(rug)
  }
  if (show && !pov && !visitor) {
    const { east1, west2, lobby } = layout
    box((east1 + west2) / 2, (depth + lobby) / 2, 0, west2 - east1, depth - lobby, 0.001, 0xa8dfc8)
  }
  if (pov) {
    const overhead = box(6.8, 4.65, ceiling, 14, 10, 0.12, finish('ceiling', 0xffffff, light))
    overhead.userData.plan = 'ceiling'
    const uv = overhead.geometry.getAttribute('uv'),
      pos = overhead.geometry.getAttribute('position')
    for (let i = 0; i < uv.count; i++) uv.setXY(i, (pos.getX(i) + 6.8) / 2.4, (pos.getZ(i) + 4.65) / 2.4)
    // Bright enough to stay white after tone mapping.
    const glow = new T.MeshStandardMaterial({ emissive: 0xffffff, emissiveIntensity: 6 }),
      bezel = new T.MeshStandardMaterial({ color: 0xc7d1db, roughness: 0.85 })
    const lights = fixtures(layout, show)
    for (const { x, y } of lights.panels) {
      box(x, y, ceiling - 0.045, 1.18, 0.37, 0.045, bezel)
      box(x, y, ceiling - 0.052, 1.1, 0.31, 0.012, glow)
    }
    const rim = new T.CylinderGeometry(0.095, 0.095, 0.01, 24),
      lens = new T.CylinderGeometry(0.072, 0.072, 0.014, 24)
    for (const { x, y } of lights.spots)
      for (const [shape, material] of [
        [rim, bezel],
        [lens, glow],
      ] as const) {
        const lamp = new T.Mesh(shape, material)
        lamp.position.set(x, ceiling - shape.parameters.height / 2, y)
        group.add(lamp)
      }
  }
  const mauve = new (light?.day ? T.MeshStandardMaterial : T.MeshLambertMaterial)({ color: 0x7d6a70 })
  for (const segment of walls) {
    const { x, y, x2, y2, kind } = segment
    const { length, angle, trim, flush } = wallSpan(segment)
    const width = thickness[kind]
    const dx = (x2 - x) / length,
      dy = (y2 - y) / length
    // Cut the run wherever the room on either side changes, and give each face of
    // every piece its own finish. The outside face repeats the inside one.
    function clad(base: number, height: number, extra: number) {
      const end = flush ? 0 : extra / 2
      const sides = (t: number) =>
        [1, -1].map((side) => {
          const px = x + dx * t - dy * side * 0.3,
            py = y + dy * t + dx * side * 0.3
          return inside({ x: px, y: py }) ? coat(px, py) : undefined
        })
      const cuts = [layout.west3, layout.west2, layout.east1]
        .map((v) => (v - x) / dx)
        .concat([layout.lobby, layout.north2, layout.south3].map((v) => (v - y) / dy))
        .filter((t) => show && t > 0.01 && t < length - 0.01)
        .sort((a, b) => a - b)
      let from = -end
      ;[...cuts, length + end].forEach((to, i, all) => {
        const [front, back] = sides((Math.max(from, 0) + Math.min(to, length)) / 2)
        const next = all[i + 1]
        const [ahead, behind] = next === undefined ? [] : sides((to + Math.min(next, length)) / 2)
        if (next !== undefined && ahead === front && behind === back) return
        const a = front ?? back!,
          b = back ?? front!
        const mesh = new T.Mesh(
          new T.BoxGeometry(to - from, height, width + extra),
          a === b ? a : [a, a, a, a, a, b],
        )
        wallUV(mesh.geometry)
        mesh.position.set(x + (dx * (from + to)) / 2, base + height / 2, y + (dy * (from + to)) / 2)
        mesh.rotation.y = -angle
        mesh.castShadow = mesh.receiveShadow = true
        group.add(mesh)
        from = to
      })
    }
    const line = (base: number, height: number, color: number | Surface, extra = 0) =>
      box(
        (x + x2) / 2,
        (y + y2) / 2,
        base,
        flush ? length : length + extra,
        width + extra,
        height,
        color,
        angle,
      )
    if (kind === 'wall' || kind === 'partition') {
      clad(0, ceiling, trim)
      line(0, 0.085, 0xcac9c4, width + 0.02)
      line(ceiling, 0.035, 0x465875, width + 0.01)
    } else {
      const count = Math.ceil(length / 1.42)
      if (kind === 'glass') {
        line(0, ceiling, pane)
        paneUV(line(0, 2.12, frost, 0.006).geometry, count)
      } else {
        // Below the sill the south side is a wall; the east front carries printed film.
        line(1, ceiling - 1, daylight)
        if (y === y2) clad(0, 1, 0)
        else line(0, 1, mauve)
      }
      for (let i = 0; i <= count; i++) {
        box(
          x + ((x2 - x) * i) / count,
          y + ((y2 - y) * i) / count,
          0,
          0.052,
          width + 0.024,
          ceiling,
          frame,
          angle,
        )
      }
      for (const h of [0, kind === 'window' ? 1 : 2.12, ceiling - 0.06]) line(h, 0.06, frame, trim)
    }
  }
  for (const { x, y } of columns) box(x, y, 0, 0.7, 0.7, ceiling + 0.04, coat(x - 0.3, y ? y - 0.3 : 0.3))
  for (const { id, x, y, angle, size, openAngle: open } of doors) {
    const rad = (angle * Math.PI) / 180
    const dx = Math.cos(rad) * size,
      dy = Math.sin(rad) * size
    for (const t of [0, 1]) box(x + dx * t, y + dy * t, 0, 0.09, 0.135, 2.15, frame, rad)
    box(x + dx / 2, y + dy / 2, 2.1, size + 0.08, 0.135, 0.07, frame, rad)
    if (pov) box(x + dx / 2, y + dy / 2, 2.17, size, 0.115, ceiling - 2.17, 0xecebe7, rad)
    // The leaf swings from the same hinge as the arc on the floor plan.
    const along = (
      t: number,
      base: number,
      width: number,
      height: number,
      color: number | Surface,
      thick = 0.045,
    ) => box(x + Math.cos(open) * t, y + Math.sin(open) * t, base, width, thick, height, color, open)
    const glass = id === 'entry'
    const middle = size / 2
    // Classroom doors are navy with a narrow frosted light beside the handle.
    along(middle, 0.065, size - 0.12, 1.975, glass ? pane : 0x252a3a)
    if (!glass) along(size - 0.3, 0.78, 0.11, 1.12, 0xc9d3d2, 0.051)
    for (const edge of [0.06, size - 0.06]) along(edge, 0.02, 0.055, 2.07, frame)
    for (const base of [0.02, 2.03]) along(middle, base, size - 0.08, 0.06, frame)
    along(size - 0.14, 0.93, 0.135, 0.045, 0x172536, 0.16)
    // The way in opens on the building's corridor, where no sun or sky reaches. Unseen itself,
    // this keeps both from coming in through the glass door.
    if (glass && light?.day)
      box(
        x + dx / 2 - Math.sin(rad) * 0.5,
        y + dy / 2 + Math.cos(rad) * 0.5,
        0,
        size + 1.6,
        0.05,
        ceiling,
        new T.MeshBasicMaterial({ color: 0, colorWrite: false, depthWrite: false }),
        rad,
      )
  }
  if (light) unwrap(group)
  return group
}

function gizmo({ x, y, heading, height, hfov, pitch }: Camera) {
  const group = new T.Group()
  // Camera-local metres: the lens looks along the negative Z axis.
  const d = 1.6,
    w = d * Math.tan((hfov * Math.PI) / 360),
    h = (w * 2252) / 4000
  const corners = [
    [-w, -h, -d],
    [w, -h, -d],
    [w, h, -d],
    [-w, h, -d],
  ]
  const faces: number[] = [],
    edges: number[] = []
  corners.forEach((a, i) => {
    const b = corners[(i + 1) % 4]
    faces.push(0, 0, 0, ...a, ...b)
    edges.push(0, 0, 0, ...a, ...a, ...b)
  })
  function geometry(points: number[]) {
    return new T.BufferGeometry().setAttribute('position', new T.Float32BufferAttribute(points, 3))
  }
  group.add(
    new T.Mesh(
      geometry(faces),
      new T.MeshBasicMaterial({
        color: 0x2860ff,
        toneMapped: false,
        transparent: true,
        opacity: 0.16,
        side: T.DoubleSide,
        depthWrite: false,
      }),
    ),
  )
  group.add(
    new T.LineSegments(geometry(edges), new T.LineBasicMaterial({ color: 0x2051ee, toneMapped: false })),
  )
  group.add(new T.Mesh(new T.BoxGeometry(0.4, 0.3, 0.36), new T.MeshStandardMaterial({ color: 0x2356ed })))
  group.position.set(x, height, y)
  group.rotation.set((pitch * Math.PI) / 180, (-heading * Math.PI) / 180, 0, 'YXZ')
  return group
}

export function createScene(
  canvas: HTMLCanvasElement,
  pov: boolean,
  walking = false,
  visitor = false,
  // `unit` is how the bake stores its light; `day` that it was made for the afternoon, when
  // `street` is the photograph of what the east windows look out on.
  baked?: { url: string; stamp: string; unit?: number; day?: boolean; street?: Outlook },
  // Called once the room looks as it will stay: with its baked light, or without any to wait for.
  ready?: () => void,
) {
  const renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: true })
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
  // Neutral keeps wall and furniture colours as authored and only rolls off the highlights.
  renderer.toneMapping = T.NeutralToneMapping
  const scene = new T.Scene()
  // A neutral studio gives the glass something to reflect.
  const studio = new RoomEnvironment()
  const pmrem = new T.PMREMGenerator(renderer)
  const reflections = pmrem.fromScene(studio, 0.04, 0.1, 100, { size: 128 })
  pmrem.dispose()
  studio.dispose()
  const center = new T.Vector3(6.6, 0.85, 4.65)
  const camera = pov
    ? new T.PerspectiveCamera(64, 4000 / 2252, 0.025, 1500)
    : new T.OrthographicCamera(-10, 10, 8, -8, 0.05, 120)
  const controls = pov ? null : new OrbitControls(camera, canvas)
  if (controls) {
    camera.position.copy(center).add(visitor ? new T.Vector3(3.2, 24, 15) : new T.Vector3(6, 21, 16))
    controls.target.copy(center)
    controls.maxPolarAngle = Math.PI * 0.49
    controls.minZoom = 0.55
    controls.maxZoom = 4
    controls.update()
    controls.saveState()
  }
  let room: T.Group | undefined
  let furniture: T.InstancedMesh | undefined
  let selection: T.Mesh | undefined
  let light: T.Texture | undefined
  let latest: [Layout, DoorPlan, boolean, Fixture[], Fixture[]] | undefined
  let closed = false
  // Indoors this stands in for bounced light: the lamps already light the floor,
  // so upward faces get less of it than the ceiling does.
  const sky = pov
    ? new T.HemisphereLight(0xcacdd2, 0xf1f0ee, 2.08)
    : new T.HemisphereLight(0xffffff, 0xdddfe2, 1.5)
  const sun = new T.DirectionalLight(0xfffbf3, pov ? 0.28 : 1.8)
  sun.position.set(2, 14, 10)
  sun.target.position.copy(center)
  scene.add(sun, sun.target, sky)
  // The lights that stand in for a bake.
  const lamps: T.Light[] = [sun, sky]
  let day: ReturnType<typeof createDaylight> | undefined
  let street: ReturnType<typeof buildStreet> | undefined
  if (pov) {
    scene.background = new T.Color(0xe2effc)
    // The street the windows look out on: under the afternoon sun, or else painted with its own light.
    if (baked?.day) street = buildStreet(baked.street)
    scene.add(street?.group ?? buildOutside())
    if (street && camera instanceof T.PerspectiveCamera) {
      scene.background = street.sky
      day = createDaylight(renderer, scene, camera, street, reflections.texture)
    }
    // Wide soft cones shine down, so walls darken toward the ceiling. Four lamps stand in
    // for the sixteen panels: the room looks the same, and every light is paid for per pixel.
    for (const x of [3.2, 9.9])
      for (const z of [2.3, 7]) {
        const lamp = new T.SpotLight(0xfffaf3, 22, 0, Math.PI / 2, 1)
        lamp.position.set(x, ceiling - 0.06, z)
        lamp.target.position.set(x, 0, z)
        scene.add(lamp, lamp.target)
        lamps.push(lamp)
      }
  } else {
    renderer.shadowMap.enabled = true
    renderer.shadowMap.type = T.PCFShadowMap
    sun.castShadow = true
    Object.assign(sun.shadow.camera, { left: -11, right: 11, bottom: -11, top: 11, near: 0.2, far: 45 })
    sun.shadow.mapSize.set(2048, 2048)
    sun.shadow.normalBias = 0.018
    sun.shadow.bias = -0.0002
  }
  let cameras: Camera[] = []
  let active: T.Group | undefined
  // The lobby guide and the page's hook for whatever it pins to the picture.
  let guide: ReturnType<typeof buildGuide> | undefined
  let after: (() => void) | undefined
  let timer = 0,
    next = 0,
    visible = true
  let horizontalFov = 108
  function lens() {
    if (!(camera instanceof T.PerspectiveCamera)) return
    const vertical =
      (2 * Math.atan(Math.tan((horizontalFov * Math.PI) / 360) / camera.aspect) * 180) / Math.PI
    camera.fov = walking ? Math.min(vertical, 90) : vertical
    camera.updateProjectionMatrix()
  }
  function draw() {
    guide?.pose(performance.now() / 1000, camera.position.x, camera.position.z)
    if (day?.lit) day.render()
    else renderer.render(scene, camera)
    after?.()
    if (!controls) return
    for (const c of cameras) {
      const button = canvas.parentElement?.querySelector<HTMLElement>(`[data-id="${c.id}"]`)
      if (!button) continue
      const p = new T.Vector3(c.x, c.height, c.y).project(camera)
      button.style.left = (p.x + 1) * 50 + '%'
      button.style.top = (1 - p.y) * 50 + '%'
    }
  }
  function resize() {
    const { clientWidth: w, clientHeight: h } = canvas
    if (!w || !h) return
    renderer.setSize(w, h, false)
    day?.resize(w, h)
    if (camera instanceof T.OrthographicCamera) {
      const span = visitor ? Math.max(12.8, (17.4 * h) / w) : Math.max(16, (19 * h) / w)
      camera.top = span / 2
      camera.bottom = -span / 2
      camera.right = (span * w) / h / 2
      camera.left = -camera.right
    } else if (walking) {
      camera.aspect = w / h
      lens()
    }
    camera.updateProjectionMatrix()
    draw()
  }
  const observer = new ResizeObserver(resize)
  observer.observe(canvas)
  // The guide's idle motion redraws the room, so it rests while the canvas is out of
  // sight and slows down on a machine that needs long for a frame.
  const sight = new IntersectionObserver(([entry]) => (visible = entry.isIntersecting))
  sight.observe(canvas)
  function idle() {
    if (closed || !guide) return
    const began = performance.now()
    if (visible && !document.hidden) draw()
    timer = window.setTimeout(
      () => (next = requestAnimationFrame(idle)),
      Math.max(34, (performance.now() - began) * 4),
    )
  }
  controls?.addEventListener('change', draw)
  resize()
  const world = {
    // `published` is the arrangement the light may have been baked for, when `items` differs from it
    // only by the place the page itself made for the concierge desk.
    setRoom(layout: Layout, doors: DoorPlan, show: boolean, items: Fixture[] = [], published = items) {
      latest = [layout, doors, show, items, published]
      // Use the bake only for the arrangement it was made for.
      const map = show && baked?.stamp === stamp(layout, doors, published) ? light : undefined
      const lit: Bake | undefined = map && {
        map,
        intensity: (exposure * unit) / (baked?.unit ?? unit),
        day: !!day,
      }
      if (room) {
        scene.remove(room)
        dispose(room)
      }
      room = new T.Group()
      const shell = buildRoom(layout, doors, show, pov, items, visitor, reflections.texture, lit)
      if (visitor && !pov) shell.scale.y = 0.24
      // By day the workstations of the classrooms stand in their real shapes; the rest are still boxes.
      const fine = lit?.day ? items.filter((f) => finer(layout, f)) : []
      furniture = models(fine.length ? items.filter((f) => !fine.includes(f)) : items, lit?.day)
      room.add(
        shell,
        furniture,
        screens(items, {
          reflections: reflections.texture,
          day: lit?.day,
          redraw: () => closed || draw(),
          closed: () => closed,
        }),
      )
      if (fine.length) room.add(shapes(fine))
      for (const f of items) {
        if (f.kind !== 'counter') continue
        const desk = buildCounter(f, reflections.texture, () => closed || draw())
        desk.position.set(f.x, f.z, f.y)
        desk.rotation.y = (-f.angle * Math.PI) / 180
        desk.traverse((part) => (part.userData.fixture = f.id))
        room.add(desk)
      }
      scene.add(room)
      day?.light(!!lit, layout, room, lamps)
      draw()
    },
    pick(clientX: number, clientY: number): string | undefined {
      if (!room || !furniture) return
      const rect = canvas.getBoundingClientRect()
      const ray = new T.Raycaster()
      ray.setFromCamera(
        new T.Vector2(
          ((clientX - rect.left) * 2) / rect.width - 1,
          1 - ((clientY - rect.top) * 2) / rect.height,
        ),
        camera,
      )
      const person = guide ? (ray.intersectObject(guide.group, true)[0]?.distance ?? Infinity) : Infinity
      for (const hit of ray.intersectObject(room, true)) {
        if (hit.distance > person) break
        const { fixture } = hit.object.userData
        if (fixture) {
          // Not the light and shadow the desk casts around itself.
          if (hit.object instanceof T.Mesh && !hit.object.material.transparent) return fixture
          continue
        }
        if (hit.object instanceof T.InstancedMesh && hit.instanceId !== undefined)
          return hit.object.userData.ids[hit.instanceId]
        if (hit.object instanceof T.Mesh && !hit.object.material.transparent) return
      }
      if (person < Infinity) return guideId
    },
    // Stand the guide at a spot on the floor plan, or take her away.
    setGuide(spot?: { x: number; y: number; name: string; model?: string | Films }) {
      if (guide) {
        scene.remove(guide.group)
        dispose(guide.group)
        guide.dispose()
        guide = undefined
      }
      clearTimeout(timer)
      cancelAnimationFrame(next)
      if (spot) {
        guide = buildGuide(spot.name, spot.model, () => closed || draw())
        guide.group.position.set(spot.x, 0, spot.y)
        scene.add(guide.group)
        if (!matchMedia('(prefers-reduced-motion: reduce)').matches) idle()
      }
      draw()
    },
    // The guide gestures while its line is read.
    speak(seconds: number) {
      guide?.speak(seconds)
    },
    // Where a point of the room falls on the canvas, in CSS pixels. Nothing when it is behind the lens.
    locate(x: number, height: number, y: number) {
      const p = new T.Vector3(x, height, y).project(camera)
      if (p.z > 1 || Math.abs(p.x) > 1 || Math.abs(p.y) > 1) return
      return { left: ((p.x + 1) * canvas.clientWidth) / 2, top: ((1 - p.y) * canvas.clientHeight) / 2 }
    },
    // Called after every frame, for overlays that follow the picture.
    watch(fn?: () => void) {
      after = fn
    },
    highlight(f?: Fixture) {
      if (selection) {
        scene.remove(selection)
        dispose(selection)
        selection = undefined
      }
      if (f) {
        selection = new T.Mesh(
          new T.BoxGeometry(f.width + 0.04, f.height + 0.04, f.depth + 0.04),
          new T.MeshBasicMaterial({
            color: 0x19d9bb,
            toneMapped: false,
            transparent: true,
            opacity: 0.4,
            depthWrite: false,
          }),
        )
        selection.position.set(f.x, f.z + f.height / 2, f.y)
        selection.rotation.y = (-f.angle * Math.PI) / 180
        scene.add(selection)
      }
      draw()
    },
    update(list: Camera[], selected: Camera) {
      cameras = list
      if (camera instanceof T.PerspectiveCamera) {
        const { x, y, height, heading, hfov, pitch } = selected
        camera.position.set(x, height, y)
        camera.rotation.set((pitch * Math.PI) / 180, (-heading * Math.PI) / 180, 0, 'YXZ')
        horizontalFov = hfov
        lens()
      } else if (!visitor) {
        if (active) {
          scene.remove(active)
          dispose(active)
        }
        active = gizmo(selected)
        scene.add(active)
      }
      draw()
    },
    reset() {
      controls?.reset()
    },
    cleanup() {
      observer.disconnect()
      sight.disconnect()
      clearTimeout(timer)
      cancelAnimationFrame(next)
      guide?.dispose()
      after = undefined
      controls?.dispose()
      day?.dispose()
      street?.close()
      sun.shadow.dispose()
      reflections.dispose()
      light?.dispose()
      closed = true
      dispose(scene)
      renderer.dispose()
    },
  }
  // The street's photograph arrives on its own. The floor and the glass mirror it once it has, and
  // the room does not look as it will stay until then.
  const photo = street?.arrived
  photo?.then(() => {
    if (closed) return
    day?.renew()
    draw()
  })
  const settled = () => (photo ? void photo.then(() => closed || ready?.()) : ready?.())
  if (baked && pov)
    new T.TextureLoader().load(
      baked.url,
      (texture) => {
        if (closed) return texture.dispose()
        texture.colorSpace = T.SRGBColorSpace
        texture.channel = 1
        light = texture
        if (latest) world.setRoom(...latest)
        settled()
      },
      undefined,
      () => closed || settled(),
    )
  else settled()
  return world
}
