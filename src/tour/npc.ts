import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'

const up = new T.Vector3(0, 1, 0)
// The shortest way round from one heading to another.
const turn = (from: number, to: number) => Math.atan2(Math.sin(to - from), Math.cos(to - from))

type Tracked = { bone: T.Object3D; rest: T.Quaternion }
const forward = new T.Vector3()
const now = new T.Quaternion()
// The heading a bone has been turned to, on the floor plan.
function heading({ bone, rest }: Tracked) {
  forward.set(0, 0, 1).applyQuaternion(bone.getWorldQuaternion(now).multiply(rest))
  return Math.atan2(forward.x, forward.z)
}

// A plain figure for when the model cannot be fetched. Local +Z is the way it looks.
function standIn() {
  const body = new T.Group()
  const coat = (color: number) => new T.MeshLambertMaterial({ color })
  const skin = coat(0xf1c7a4),
    suit = coat(0x1c2440)
  function part(geometry: T.BufferGeometry, material: T.Material, x: number, y: number) {
    const mesh = new T.Mesh(geometry, material)
    mesh.position.set(x, y, 0)
    body.add(mesh)
  }
  for (const side of [-1, 1]) part(new T.CylinderGeometry(0.06, 0.05, 0.7, 12), skin, side * 0.08, 0.35)
  part(new T.CapsuleGeometry(0.17, 0.42, 6, 16), suit, 0, 1.02)
  part(new T.SphereGeometry(0.12, 24, 18), skin, 0, 1.52)
  return body
}

// How the filmed guide sits in her frame: the frame is this many metres tall,
// and her soles are this far above its lower edge.
const frame = { tall: 1.721, wide: 0.625, soles: 0.03 }

// Films of the guide against a green screen: one to stand waiting, and others to wave or talk.
export type Films = { idle: string; wave?: string; talk?: string }
type Clip = keyof Films

// The films stood up as one flat cut-out, fading from one to the next.
// The green is keyed out here rather than in the file: no browser but Chrome plays a see-through film.
function reel(films: Films, ready: () => void, failed: () => void) {
  const blank = new T.Texture()
  const uniforms = { from: { value: blank }, to: { value: blank }, blend: { value: 1 } }
  const material = new T.ShaderMaterial({
    uniforms,
    transparent: true,
    vertexShader: `
      varying vec2 at;
      void main() {
        at = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      uniform sampler2D from;
      uniform sampler2D to;
      uniform float blend;
      varying vec2 at;
      // The figure without her screen, colour already weighted by how solid she is there.
      vec4 keyed(sampler2D film) {
        vec3 c = texture2D(film, at).rgb;
        // How much greener than anything else: the screen is, cloth and skin are not.
        float green = c.g - max(c.r, c.b);
        float alpha = 1.0 - smoothstep(0.0, 0.13, green);
        // Green that spilt on to her outline.
        c.g = min(c.g, max(c.r, c.b));
        return vec4(pow(c, vec3(2.2)) * alpha, alpha);
      }
      void main() {
        vec4 c = blend < 1.0 ? mix(keyed(from), keyed(to), blend) : keyed(to);
        if (c.a < 0.03) discard;
        gl_FragColor = vec4(c.rgb / c.a, c.a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  })
  const sheet = new T.Mesh(new T.PlaneGeometry(frame.wide, frame.tall), material)
  sheet.position.y = frame.tall / 2 - frame.soles
  sheet.raycast = () => {}

  const clips: Partial<Record<Clip, { video: HTMLVideoElement; map: T.VideoTexture }>> = {}
  let showing: Clip | undefined
  let leaving: Clip | undefined
  function show(clip: Clip) {
    const next = clips[clip]
    if (!next || clip === showing || next.video.readyState < 2) return
    next.video.currentTime = 0
    // A browser may refuse to start a film by itself; the first frame still stands there.
    next.video.play().catch(() => {})
    if (leaving && leaving !== clip) clips[leaving]!.video.pause()
    leaving = showing
    showing = clip
    uniforms.from.value = uniforms.to.value
    uniforms.to.value = next.map
    uniforms.blend.value = leaving ? 0 : 1
  }
  for (const clip of ['idle', 'wave', 'talk'] as const) {
    const src = films[clip]
    if (!src) continue
    const video = document.createElement('video')
    video.muted = video.playsInline = true
    video.loop = clip !== 'wave'
    video.preload = 'auto'
    video.src = src
    if (clip === 'idle') {
      video.addEventListener('error', failed, { once: true })
      video.addEventListener(
        'loadeddata',
        () => {
          clips.idle = { video, map: new T.VideoTexture(video) }
          show('idle')
          ready()
        },
        { once: true },
      )
    } else
      video.addEventListener(
        'canplaythrough',
        () => (clips[clip] = { video, map: new T.VideoTexture(video) }),
        {
          once: true,
        },
      )
    if (clip === 'wave') video.addEventListener('ended', () => show('idle'))
  }
  return {
    sheet,
    show,
    showing: () => showing,
    has: (clip: Clip) => !!clips[clip],
    step(dt: number) {
      if (uniforms.blend.value >= 1) return
      uniforms.blend.value = Math.min(1, uniforms.blend.value + dt / 0.35)
      if (uniforms.blend.value >= 1 && leaving) {
        clips[leaving]!.video.pause()
        leaving = undefined
      }
    },
    dispose() {
      for (const { video, map } of Object.values(clips)) {
        video.pause()
        video.removeAttribute('src')
        video.load()
        map.dispose()
      }
      material.dispose()
    },
  }
}

// The lobby guide: a rigged, animated figure that turns to face the visitor.
// Sizes are in metres. `changed` is called when the figure looks different without being asked to.
export function buildGuide(name: string, model?: string | Films, changed?: () => void) {
  const group = new T.Group()
  // Everything that turns to the visitor hangs from here.
  const body = new T.Group()
  group.add(body)
  let mixer: T.AnimationMixer | undefined
  // The chest and the head, each with the inverse of how it stands in the model at rest:
  // a clip may hold the body at an angle, so where they face is measured, not assumed.
  let chest: Tracked | undefined
  let head: Tracked | undefined
  let actions: Record<string, T.AnimationAction> = {}
  let playing = ''
  let closed = false
  let last = 0
  // Until this moment the guide is talking.
  let until = 0
  // A cut-out has no side to show, so it faces the visitor squarely at once.
  let flat = false
  let film: ReturnType<typeof reel> | undefined
  // Whether whoever walked in has been waved to.
  let greeted = false

  // A soft shadow keeps the feet on the floor.
  const shade = document.createElement('canvas')
  shade.width = shade.height = 128
  const ink = shade.getContext('2d')!
  const fade = ink.createRadialGradient(64, 64, 4, 64, 64, 64)
  fade.addColorStop(0, '#0008')
  fade.addColorStop(1, '#0000')
  ink.fillStyle = fade
  ink.fillRect(0, 0, 128, 128)
  const shadow = new T.Mesh(
    new T.CircleGeometry(0.36, 32),
    new T.MeshBasicMaterial({ map: new T.CanvasTexture(shade), transparent: true, depthWrite: false }),
  )
  shadow.rotation.x = -Math.PI / 2
  shadow.position.y = 0.012
  group.add(shadow)

  // Pointing at the guide tests this plain shape, not thousands of moving triangles.
  const reach = new T.Mesh(
    new T.CylinderGeometry(0.24, 0.24, 1.7, 10),
    new T.MeshBasicMaterial({ visible: false }),
  )
  reach.position.y = 0.85
  group.add(reach)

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
  tag.scale.set(0.56, 0.14, 1)
  tag.position.y = 1.86
  group.add(tag)

  function play(clip: string, once = false) {
    const next = actions[clip]
    if (!next || playing === clip) return
    next.reset()
    next.setLoop(once ? T.LoopOnce : T.LoopRepeat, Infinity)
    next.clampWhenFinished = true
    next.fadeIn(0.35).play()
    actions[playing]?.fadeOut(0.35)
    playing = clip
  }
  if (typeof model === 'object') {
    const made = reel(
      model,
      () => {
        if (closed) return
        film = made
        flat = true
        body.add(made.sheet)
        changed?.()
      },
      () => {
        if (closed) return
        body.add(standIn())
        changed?.()
      },
    )
  } else if (model)
    new GLTFLoader().load(
      model,
      (file) => {
        if (closed) return
        file.scene.traverse((obj) => {
          if (!(obj instanceof T.Mesh)) return
          // The bind pose's bounds do not follow the animation.
          obj.frustumCulled = false
          obj.raycast = () => {}
          // A generated metal map only darkens cloth and skin.
          obj.material.metalnessMap = null
          obj.material.metalness = 0
          obj.material.side = T.FrontSide
        })
        file.scene.updateMatrixWorld(true)
        const track = (name: string) => {
          const bone = file.scene.getObjectByName(name)
          return bone && { bone, rest: bone.getWorldQuaternion(new T.Quaternion()).invert() }
        }
        chest = track('Spine02')
        head = track('Head')
        mixer = new T.AnimationMixer(file.scene)
        actions = Object.fromEntries(file.animations.map((clip) => [clip.name, mixer!.clipAction(clip)]))
        mixer.addEventListener('finished', () => play('idle'))
        body.add(file.scene)
        // A wave for whoever just walked in.
        play(actions.wave ? 'wave' : 'idle', true)
        changed?.()
      },
      undefined,
      () => {
        if (closed) return
        body.add(standIn())
        changed?.()
      },
    )
  else body.add(standIn())
  return {
    group,
    // Turn towards a point on the floor plan and move on to a moment in time.
    pose(seconds: number, x: number, z: number) {
      const dt = Math.min(0.5, Math.max(0, seconds - last))
      last = seconds
      const facing = Math.atan2(x - group.position.x, z - group.position.z)
      if (playing === 'talk' && seconds > until) play('idle')
      if (film) {
        // A wave for whoever just walked in, once its film has arrived.
        if (!greeted && film.has('wave') && film.showing() === 'idle') {
          film.show('wave')
          greeted = true
        }
        if (film.showing() === 'talk' && seconds > until) film.show('idle')
        film.step(dt)
      }
      mixer?.update(dt)
      // The chest follows the visitor unhurriedly; the head gets there first.
      body.updateWorldMatrix(true, true)
      body.rotation.y +=
        turn(chest ? heading(chest) : body.rotation.y, facing) * (flat ? 1 : Math.min(1, dt * 2.4))
      if (head) {
        body.updateWorldMatrix(true, true)
        const rest = T.MathUtils.clamp(turn(heading(head), facing), -1.1, 1.1) * 0.85
        const frame = head.bone.parent!.getWorldQuaternion(new T.Quaternion())
        const look = new T.Quaternion().setFromAxisAngle(up, rest)
        head.bone.quaternion.premultiply(frame.clone().invert().multiply(look).multiply(frame))
      }
    },
    // Gesture as if speaking, for about as long as the line takes to read.
    speak(seconds: number) {
      until = last + seconds
      if (film) film.show('talk')
      else play('talk')
    },
    dispose() {
      closed = true
      mixer?.stopAllAction()
      film?.dispose()
      texture.dispose()
      tag.material.dispose()
      group.traverse((obj) => {
        if (!(obj instanceof T.Mesh)) return
        for (const map of ['normalMap', 'roughnessMap', 'emissiveMap']) obj.material[map]?.dispose()
      })
    },
  }
}
