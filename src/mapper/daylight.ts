import * as T from 'three'
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js'
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js'
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js'
import { FXAAPass } from 'three/addons/postprocessing/FXAAPass.js'
import { afternoon, exposure, sunward, unit } from './lightmap'
import { walkArea } from './navigation'
import { ceiling, depth, eastAt, type Layout } from './room'

// The room on an afternoon. The lightmap holds the sky, the lamps and any sunlight after
// its first bounce; this adds what a bake cannot hold: the sun and its shadows, the room
// mirrored in its own floor and glass, and the way a camera would record all of it.
const look = {
  // The sky's brightness against the room's, as the bake took it. A camera set for the room shows
  // the street washed with light: its photograph is graded for this by scripts/street-photo.py.
  // What is modelled of the street is lit by the same sky, and by the sun if it is out.
  sky: 2.4,
  street: 1,
  exposure: 0.6,
  occlusion: { radius: 0.42, intensity: 0.85 },
  curve: 0.45,
  saturation: 1.15,
  vignette: 0.26,
  grain: 0.022,
}
// What the afternoon costs. Its passes run for every pixel of every frame, so on a sharp screen
// they are drawn at no more than this many pixels to the CSS pixel and stretched to fit. The
// shading in the corners is soft and is worked out at half that again.
const sharpest = 1.25
const occlusionScale = 0.5

type Area = ReturnType<typeof walkArea>
type Extent = [west: number, north: number, east: number, south: number]
// The box each room is mirrored as. The sloping east front is taken at its middle.
function extent(l: Layout, area: Area): Extent {
  switch (area) {
    case '유리방':
      return [l.left, l.top, l.right, l.bottom]
    case '방 1':
      return [0, l.lobby, l.east1, depth]
    case '방 2 창고':
      return [l.east1, l.lobby, l.west2, depth]
    case '방 2':
      return [l.west2, l.north2, eastAt((l.north2 + depth) / 2), depth]
    case '방 3':
      return [l.west3, 0, eastAt(l.south3 / 2), l.south3]
    default:
      return [0, 0, l.west3, l.lobby]
  }
}

function swap(text: string, from: string, to: string) {
  if (!text.includes(from)) throw new Error('three.js no longer has: ' + from)
  return text.replace(from, to)
}

// Ambient occlusion from what is solid only. Glass would otherwise shade whatever is seen through it.
class Occlusion extends GTAOPass {
  setSize(width: number, height: number) {
    super.setSize(Math.ceil(width * occlusionScale), Math.ceil(height * occlusionScale))
  }
  _overrideVisibility() {
    const hidden = (this as unknown as { _visibilityCache: T.Object3D[] })._visibilityCache
    this.scene.traverse((item) => {
      const clear =
        item instanceof T.Mesh &&
        [item.material].flat().some((m: T.Material) => m.transparent || !m.depthWrite)
      if (!item.visible || !(clear || item instanceof T.Points || item instanceof T.Line)) return
      item.visible = false
      hidden.push(item)
    })
  }
}

// Tone, a little contrast and colour, the darkening towards the corners of a lens, and film grain.
const develop = {
  uniforms: {
    tDiffuse: { value: null },
    toneMappingExposure: { value: look.exposure },
    curve: { value: look.curve },
    saturation: { value: look.saturation },
    vignette: { value: look.vignette },
    grain: { value: look.grain },
  },
  vertexShader: /* glsl */ `
    precision highp float;
    uniform mat4 modelViewMatrix;
    uniform mat4 projectionMatrix;
    attribute vec3 position;
    attribute vec2 uv;
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );
    }`,
  fragmentShader: /* glsl */ `
    precision highp float;
    uniform sampler2D tDiffuse;
    uniform float curve;
    uniform float saturation;
    uniform float vignette;
    uniform float grain;
    #include <tonemapping_pars_fragment>
    #include <colorspace_pars_fragment>
    varying vec2 vUv;
    float speck( vec2 p ) {
      vec3 q = fract( vec3( p.xyx ) * 0.1031 );
      q += dot( q, q.yzx + 33.33 );
      return fract( ( q.x + q.y ) * q.z );
    }
    void main() {
      vec3 color = texture2D( tDiffuse, vUv ).rgb;
      vec2 off = ( vUv - 0.5 ) * vec2( 1.0, 0.82 );
      color *= 1.0 - vignette * smoothstep( 0.22, 0.78, length( off ) );
      color = AgXToneMapping( color );
      color = mix( vec3( dot( color, vec3( 0.2126, 0.7152, 0.0722 ) ) ), color, saturation );
      color = sRGBTransferOETF( vec4( max( color, 0.0 ), 1.0 ) ).rgb;
      color = mix( color, smoothstep( 0.0, 1.0, color ), curve );
      // Grain shows in the mid-tones and leaves the whites and blacks clean.
      float tone = dot( color, vec3( 0.333 ) );
      color += ( speck( gl_FragCoord.xy ) - 0.5 ) * grain * ( 1.0 - abs( tone - 0.5 ) );
      gl_FragColor = vec4( color, 1.0 );
    }`,
}

export function createDaylight(
  renderer: T.WebGLRenderer,
  scene: T.Scene,
  camera: T.PerspectiveCamera,
  // The street of street.ts: what stands in it, its sky, and how bright and hazy it is drawn.
  street: { group: T.Object3D; sky: T.Texture; air: Record<'sky' | 'gain' | 'photo', { value: number }> },
  // Mirrored until the room has been photographed from inside.
  studio: T.Texture,
) {
  // Blender's sun of one watt per square metre lights a floor as the lightmap would show it.
  // Under cloud there is none, and nothing casts a shadow but what the bake holds.
  const sunny = afternoon.sun > 0
  const sun = new T.DirectionalLight(afternoon.colour, (afternoon.sun * unit * exposure) / Math.PI)
  const centre = new T.Vector3(6.6, 0.85, 4.65)
  sun.position.copy(centre).addScaledVector(sunward(), 30)
  sun.target.position.copy(centre)
  sun.castShadow = true
  Object.assign(sun.shadow.camera, { left: -10, right: 10, bottom: -10, top: 10, near: 4, far: 60 })
  sun.shadow.mapSize.set(4096, 4096)
  sun.shadow.bias = -0.0004
  sun.shadow.normalBias = 0.02
  sun.shadow.radius = 2.5
  sun.visible = false
  scene.add(sun, sun.target)

  // One picture of each room from its middle, taken when the visitor first walks in. It lights the
  // furniture, and every surface mirrors it as a box the size of the room, so that the window
  // in the floor lies under the window in the wall.
  const box = {
    probeMin: { value: new T.Vector3() },
    probeMax: { value: new T.Vector3() },
    probeAt: { value: new T.Vector3() },
  }
  const cube = new T.WebGLCubeRenderTarget(256, { type: T.HalfFloatType })
  const eye = new T.CubeCamera(0.05, 1500, cube)
  const pmrem = new T.PMREMGenerator(renderer)
  // The street is lit and mirrored by its own sky, never by the room.
  const heaven = pmrem.fromEquirectangular(street.sky)
  street.group.traverse((item) => {
    if (!(item instanceof T.Mesh)) return
    for (const m of [item.material].flat())
      if (m instanceof T.MeshStandardMaterial) {
        m.envMap = heaven.texture
        m.envMapIntensity = look.sky
      }
  })
  const taken = new Map<Area, { at: T.Vector3; span: Extent; view: T.WebGLRenderTarget }>()
  const mirrors = new Set<T.MeshStandardMaterial>()
  let layout: Layout | undefined
  let here: Area | undefined
  let lit = false
  // Whether the street's photograph is in, so that what the rooms mirror is final.
  let settled = false
  function show(map: T.Texture, at: T.Vector3, [west, north, east, south]: Extent) {
    for (const m of mirrors) m.envMap = map
    scene.environment = map
    box.probeAt.value.copy(at)
    box.probeMin.value.set(west, 0, north)
    box.probeMax.value.set(east, ceiling, south)
  }
  function capture(area: Area) {
    const span = extent(layout!, area)
    const at = new T.Vector3((span[0] + span[2]) / 2, 1.5, (span[1] + span[3]) / 2)
    eye.position.copy(at)
    let view: T.WebGLRenderTarget | undefined
    // Twice: the second picture has the first one's light on the furniture and in the floor.
    for (const _ of [1, 2]) {
      eye.update(renderer, scene)
      const next = pmrem.fromCubemap(cube.texture)
      show(next.texture, at, span)
      view?.dispose()
      view = next
    }
    const shot = { at, span, view: view! }
    taken.set(area, shot)
    return shot
  }
  function enter(area: Area) {
    here = area
    const shot = taken.get(area) ?? capture(area)
    show(shot.view.texture, shot.at, shot.span)
  }
  // Every room is photographed while the page is still loading: taking a picture stalls the
  // walk for a moment, and would otherwise do so at each door.
  const areas: Area[] = ['로비', '유리방', '방 1', '방 2 창고', '방 2', '방 3']
  function captureAll() {
    if (!lit || !settled || !layout) return
    for (const area of areas) if (!taken.has(area)) capture(area)
    if (here) enter(here)
  }
  function forget() {
    for (const { view } of taken.values()) view.dispose()
    taken.clear()
    mirrors.clear()
    here = undefined
  }

  const size = renderer.getDrawingBufferSize(new T.Vector2())
  const composer = new EffectComposer(
    renderer,
    new T.WebGLRenderTarget(size.x, size.y, { type: T.HalfFloatType }),
  )
  const sharpness = () => Math.min(renderer.getPixelRatio(), sharpest)
  const occlusion = new Occlusion(scene, camera, size.x, size.y)
  occlusion.updateGtaoMaterial({ radius: look.occlusion.radius, samples: 12 })
  occlusion.blendIntensity = look.occlusion.intensity
  const finish = new ShaderPass(new T.RawShaderMaterial(develop), 'tDiffuse')
  // Edges are smoothed once the picture is developed, in place of drawing every pixel four times.
  for (const pass of [new RenderPass(scene, camera), occlusion, finish, new FXAAPass()])
    composer.addPass(pass)
  composer.setPixelRatio(sharpness())

  return {
    get lit() {
      return lit
    },
    // Called with every new room: by day when its light was baked for the afternoon, or else with
    // its lamps on as before. `lamps` are the lights that stand in for a bake.
    light(on: boolean, plan: Layout, room: T.Object3D, lamps: T.Light[]) {
      forget()
      lit = on
      layout = plan
      for (const lamp of lamps) lamp.visible = !on
      sun.visible = on && sunny
      scene.backgroundIntensity = on ? look.sky : 1
      street.air.sky.value = on ? look.sky : 1
      street.air.gain.value = on ? look.street : 1
      street.air.photo.value = on ? look.sky : 1
      scene.environment = on ? studio : null
      renderer.shadowMap.enabled = on && sunny
      renderer.shadowMap.type = T.PCFShadowMap
      // Nothing that casts a shadow moves.
      renderer.shadowMap.autoUpdate = false
      renderer.shadowMap.needsUpdate = true
      if (!on) return
      // Every material gains its mirror below before the rooms are photographed.
      queueMicrotask(captureAll)
      room.traverse((item) => {
        if (!(item instanceof T.Mesh)) return
        for (const m of [item.material].flat())
          if (m instanceof T.MeshStandardMaterial && !m.transparent && !m.envMap) {
            // A baked surface has its light already and takes only the mirror image.
            const baked = !!m.lightMap
            mirrors.add(m)
            m.envMap = studio
            m.customProgramCacheKey = () => 'daylight' + baked
            m.onBeforeCompile = (shader) => {
              Object.assign(shader.uniforms, box)
              shader.vertexShader = swap(
                swap(
                  shader.vertexShader,
                  '#include <common>',
                  '#include <common>\nvarying vec3 vProbeWorld;',
                ),
                '#include <worldpos_vertex>',
                '#include <worldpos_vertex>\nvProbeWorld = worldPosition.xyz;',
              )
              const lookup = 'reflectVec = transformDirectionByInverseViewMatrix( reflectVec, viewMatrix );'
              let fragment = swap(
                shader.fragmentShader,
                '#include <envmap_physical_pars_fragment>',
                'uniform vec3 probeMin;\nuniform vec3 probeMax;\nuniform vec3 probeAt;\nvarying vec3 vProbeWorld;\n' +
                  swap(
                    T.ShaderChunk.envmap_physical_pars_fragment,
                    lookup,
                    lookup +
                      /* glsl */ `
                      // Follow the reflection to the wall it meets, and look that way from where the picture was taken.
                      if ( all( greaterThan( vProbeWorld, probeMin - 0.08 ) ) && all( lessThan( vProbeWorld, probeMax + 0.08 ) ) ) {
                        vec3 ahead = max( ( probeMax - vProbeWorld ) / reflectVec, ( probeMin - vProbeWorld ) / reflectVec );
                        float reach = min( min( ahead.x, ahead.y ), ahead.z );
                        reflectVec = normalize( vProbeWorld + reflectVec * max( reach, 0.0 ) - probeAt );
                      }`,
                  ),
              )
              if (baked)
                fragment = swap(
                  fragment,
                  '#include <lights_fragment_maps>',
                  swap(
                    T.ShaderChunk.lights_fragment_maps,
                    'iblIrradiance += getIBLIrradiance( geometryNormal );',
                    '',
                  ),
                )
              shader.fragmentShader = fragment
            }
          }
      })
    },
    // What lies outside has changed: the rooms are photographed again as the visitor comes to them.
    renew() {
      for (const { view } of taken.values()) view.dispose()
      taken.clear()
      here = undefined
      settled = true
      captureAll()
    },
    render() {
      const area = walkArea(layout!, { x: camera.position.x, y: camera.position.z })
      if (area !== here) enter(area)
      composer.render()
    },
    resize(width: number, height: number) {
      composer.setPixelRatio(sharpness())
      composer.setSize(width, height)
    },
    dispose() {
      forget()
      scene.environment = null
      sun.shadow.dispose()
      heaven.dispose()
      street.sky.dispose()
      cube.dispose()
      pmrem.dispose()
      composer.dispose()
    },
  }
}
