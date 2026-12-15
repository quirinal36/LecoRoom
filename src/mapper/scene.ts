import * as T from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import {
  ceiling,
  columns,
  depth,
  footprint,
  structure,
  wallSpan,
  thickness,
  topWidth,
  bottomWidth,
  eastAt,
  type DoorPlan,
  type Layout,
} from './room'
import type { Camera } from './project'
import type { Fixture } from './furniture'
import { models } from './models'
import { screens } from './screens'

function dispose(group: T.Object3D) {
  group.traverse((obj) => {
    if (obj instanceof T.InstancedMesh) obj.dispose()
    if (obj instanceof T.Mesh || obj instanceof T.Line) {
      obj.material.map?.dispose()
      obj.geometry.dispose()
      obj.material.dispose()
    }
  })
  group.clear()
}

function buildRoom(layout: Layout, settings: DoorPlan, show: boolean, pov: boolean) {
  const group = new T.Group()
  function box(
    x: number,
    y: number,
    base: number,
    width: number,
    length: number,
    height: number,
    color: number,
    angle = 0,
    opacity = 1,
  ) {
    const mesh = new T.Mesh(
      new T.BoxGeometry(width, height, length),
      new T.MeshStandardMaterial({
        color,
        roughness: 0.85,
        transparent: opacity < 1,
        opacity,
        depthWrite: opacity === 1,
      }),
    )
    mesh.position.set(x, base + height / 2, y)
    mesh.rotation.y = -angle
    mesh.castShadow = opacity === 1
    mesh.receiveShadow = true
    group.add(mesh)
  }
  const shape = new T.Shape(footprint.map(([x, y]) => new T.Vector2(x, -y)))
  const slab = new T.Mesh(
    new T.ExtrudeGeometry(shape, { depth: 0.18, bevelEnabled: false }),
    new T.MeshStandardMaterial({ color: 0xdde3ed }),
  )
  slab.rotation.x = -Math.PI / 2
  slab.position.y = -0.18
  slab.receiveShadow = true
  group.add(slab)
  if (show && !pov) {
    const { east1, west2, lobby } = layout
    box((east1 + west2) / 2, (depth + lobby) / 2, 0, west2 - east1, depth - lobby, 0.001, 0xa8dfc8)
  }
  if (pov) {
    box(6.8, 4.65, ceiling, 14, 10, 0.12, 0xf1f3f9)
    for (const x of [1.45, 4.4, 7.4, 10.58])
      for (const y of [1.1, 3.22, 5.74, 8.1]) {
        box(x, y, ceiling - 0.045, 1.18, 0.37, 0.045, 0xc7d1db)
        box(x, y, ceiling - 0.052, 1.1, 0.31, 0.012, 0xffffff)
      }
  }
  for (let i = 1; i < depth; i++) {
    const width = eastAt(i)
    box(width / 2, i, 0, width, 0.009, 0.002, 0xbcc6d3)
  }
  for (let i = 1; i < topWidth; i++) {
    const len = Math.min(depth, ((topWidth - i) * depth) / (topWidth - bottomWidth))
    box(i, len / 2, 0, 0.009, len, 0.002, 0xbcc6d3)
  }

  const { walls, doors } = structure(layout, show, settings)
  for (const segment of walls) {
    const { x, y, x2, y2, kind } = segment
    const { length, angle, trim, flush } = wallSpan(segment)
    const width = thickness[kind]
    const line = (base: number, height: number, color: number, opacity = 1, extra = 0) =>
      box(
        (x + x2) / 2,
        (y + y2) / 2,
        base,
        flush ? length : length + extra,
        width + extra,
        height,
        color,
        angle,
        opacity,
      )
    if (kind === 'wall' || kind === 'partition') {
      line(0, ceiling, kind === 'wall' ? 0xd4ddea : 0xf6f8fa, 1, trim)
      line(0, 0.105, 0x637088, 1, width + 0.02)
      line(ceiling, 0.035, 0x465875, 1, width + 0.01)
    } else {
      const count = Math.ceil(length / 1.42)
      line(0, ceiling, kind === 'glass' ? 0x6acad3 : 0x9ecef8, kind === 'glass' ? 0.25 : 0.38)
      for (let i = 0; i <= count; i++) {
        box(
          x + ((x2 - x) * i) / count,
          y + ((y2 - y) * i) / count,
          0,
          0.052,
          width + 0.024,
          ceiling,
          0x364659,
          angle,
        )
      }
      for (const h of [0, kind === 'window' ? 1 : 2.12, ceiling - 0.06]) line(h, 0.06, 0x364659, 1, trim)
    }
  }
  for (const { x, y } of columns) box(x, y, 0, 0.7, 0.7, ceiling + 0.04, 0x8292a9)
  for (const { id, x, y, angle, size, openAngle: open } of doors) {
    const rad = (angle * Math.PI) / 180
    const dx = Math.cos(rad) * size,
      dy = Math.sin(rad) * size
    for (const t of [0, 1]) box(x + dx * t, y + dy * t, 0, 0.09, 0.135, 2.15, 0x42536c, rad)
    box(x + dx / 2, y + dy / 2, 2.1, size + 0.08, 0.135, 0.07, 0x42536c, rad)
    if (pov) box(x + dx / 2, y + dy / 2, 2.17, size, 0.115, ceiling - 2.17, 0xdce4f1, rad)
    // The leaf swings from the same hinge as the arc on the floor plan.
    const along = (
      t: number,
      base: number,
      width: number,
      height: number,
      color: number,
      alpha = 1,
      thick = 0.045,
    ) => box(x + Math.cos(open) * t, y + Math.sin(open) * t, base, width, thick, height, color, open, alpha)
    const glass = id === 'entry' || id === 'room1'
    const middle = size / 2
    along(middle, 0.065, size - 0.12, 1.975, glass ? 0x92d3dd : 0x7a899d, glass ? 0.33 : 1)
    for (const edge of [0.06, size - 0.06]) along(edge, 0.02, 0.055, 2.07, 0x334358)
    for (const base of [0.02, 2.03]) along(middle, base, size - 0.08, 0.06, 0x334358)
    along(size - 0.14, 0.93, 0.135, 0.045, 0x172536, 1, 0.16)
  }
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
        transparent: true,
        opacity: 0.16,
        side: T.DoubleSide,
        depthWrite: false,
      }),
    ),
  )
  group.add(new T.LineSegments(geometry(edges), new T.LineBasicMaterial({ color: 0x2051ee })))
  group.add(new T.Mesh(new T.BoxGeometry(0.4, 0.3, 0.36), new T.MeshStandardMaterial({ color: 0x2356ed })))
  group.position.set(x, height, y)
  group.rotation.set((pitch * Math.PI) / 180, (-heading * Math.PI) / 180, 0, 'YXZ')
  return group
}

export function createScene(canvas: HTMLCanvasElement, pov: boolean, walking = false, visitor = false) {
  const renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: true })
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
  const scene = new T.Scene()
  const center = new T.Vector3(6.6, 0.85, 4.65)
  const camera = pov
    ? new T.PerspectiveCamera(64, 4000 / 2252, 0.025, 70)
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
  const sky = new T.HemisphereLight(0xffffff, 0xb8c9e5, pov ? 2.4 : 1.9)
  const sun = new T.DirectionalLight(0xfffbf3, pov ? 1.2 : 2.05)
  sun.position.set(2, 14, 10)
  sun.target.position.copy(center)
  scene.add(sun, sun.target, sky)
  if (pov) {
    scene.background = new T.Color(0xe2effc)
    for (const x of [3, 10])
      for (const z of [2.3, 7.3]) {
        const light = new T.PointLight(0xfff7e7, 5, 8)
        light.position.set(x, 3.13, z)
        scene.add(light)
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
  let horizontalFov = 108
  function lens() {
    if (!(camera instanceof T.PerspectiveCamera)) return
    const vertical =
      (2 * Math.atan(Math.tan((horizontalFov * Math.PI) / 360) / camera.aspect) * 180) / Math.PI
    camera.fov = walking ? Math.min(vertical, 90) : vertical
    camera.updateProjectionMatrix()
  }
  function draw() {
    renderer.render(scene, camera)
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
  controls?.addEventListener('change', draw)
  resize()
  return {
    setRoom(layout: Layout, doors: DoorPlan, show: boolean, items: Fixture[] = []) {
      if (room) {
        scene.remove(room)
        dispose(room)
      }
      room = new T.Group()
      const shell = buildRoom(layout, doors, show, pov)
      if (visitor && !pov) shell.scale.y = 0.24
      furniture = models(items)
      room.add(shell, furniture, screens(items))
      scene.add(room)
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
      for (const hit of ray.intersectObject(room, true)) {
        if (hit.object instanceof T.InstancedMesh && hit.instanceId !== undefined)
          return hit.object.userData.ids[hit.instanceId]
        if (hit.object instanceof T.Mesh && !hit.object.material.transparent) break
      }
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
          new T.MeshBasicMaterial({ color: 0x19d9bb, transparent: true, opacity: 0.4, depthWrite: false }),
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
      controls?.dispose()
      sun.shadow.dispose()
      dispose(scene)
      renderer.dispose()
    },
  }
}
