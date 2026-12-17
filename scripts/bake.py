# Bakes the tour's lighting with Cycles.
#   blender -b -P scripts/bake.py -- output/bake/scene.json src/tour/lightmap.jpg [samples]
# The scene file comes from scripts/bake-export.ts. Lengths are metres and powers are
# Blender watts; the tour scales the result with `exposure` in src/mapper/lightmap.ts.
import json
import math
import os
import sys

import bpy
import numpy as np
from mathutils import Vector

source, target, *rest = sys.argv[sys.argv.index('--') + 1:]
samples = int(rest[0]) if rest else 384
data = json.load(open(source, encoding='utf-8'))
size = data['atlas']
# With a sun, the room is baked for an afternoon: the tour draws the sunlight itself.
day = data.get('sun')

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.engine = 'CYCLES'
scene.cycles.samples = samples
scene.cycles.max_bounces = 6
scene.cycles.diffuse_bounces = 5
try:
    devices = bpy.context.preferences.addons['cycles'].preferences
    devices.compute_device_type = 'OPTIX'
    devices.get_devices()
    for device in devices.devices:
        device.use = True
    scene.cycles.device = 'GPU'
except Exception as error:  # The CPU gives the same picture, only later.
    print('GPU unavailable:', error)


# three.js is Y up with the plan on X and Z; Blender is Z up.
def place(x, y, z):
    return (x, -z, y)


def build(name, parts, image=None):
    points, faces, colors, uvs = [], [], [], []
    for part in parts:
        base = len(points)
        p = part['positions']
        points += [place(*p[i:i + 3]) for i in range(0, len(p), 3)]
        colors += [part['color']] * (len(p) // 3)
        if image:
            uvs += [part['uvs'][i:i + 2] for i in range(0, len(part['uvs']), 2)]
        index = part['index']
        faces += [[base + n for n in index[i:i + 3]] for i in range(0, len(index), 3)]
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(points, [], faces)
    tint = mesh.color_attributes.new('tint', 'FLOAT_COLOR', 'POINT')
    tint.data.foreach_set('color', np.c_[np.array(colors), np.ones(len(colors))].ravel())
    if image:
        layer = mesh.uv_layers.new(name='lightmap')
        corners = np.zeros(len(mesh.loops), dtype=np.int32)
        mesh.loops.foreach_get('vertex_index', corners)
        layer.data.foreach_set('uv', np.array(uvs)[corners].ravel())
    material = bpy.data.materials.new(name)
    material.use_nodes = True
    nodes = material.node_tree.nodes
    shader = next(n for n in nodes if n.type == 'BSDF_PRINCIPLED')
    shader.inputs['Roughness'].default_value = 0.9
    color = nodes.new('ShaderNodeVertexColor')
    color.layer_name = 'tint'
    material.node_tree.links.new(color.outputs['Color'], shader.inputs['Base Color'])
    if image:
        # Cycles bakes into the selected image node.
        node = nodes.new('ShaderNodeTexImage')
        node.image = image
        nodes.active = node
    mesh.materials.append(material)
    item = bpy.data.objects.new(name, mesh)
    scene.collection.objects.link(item)
    return item


image = bpy.data.images.new('lightmap', size, size, alpha=False, float_buffer=True)
image.colorspace_settings.name = 'Non-Color'
room = build('room', data['surfaces'], image)
build('blockers', data['blockers'])
lamps = []


def lamp(name, x, y, power, shape, width, length=None):
    light = bpy.data.lights.new(name, 'AREA')
    light.shape = shape
    light.size = width
    if length:
        light.size_y = length
    light.energy = power
    light.color = (1.0, 0.97, 0.93)
    item = bpy.data.objects.new(name, light)
    item.location = place(x, data['ceiling'] - 0.07, y)
    scene.collection.objects.link(item)
    lamps.append(item)


for p in data['lights']['panels']:
    lamp('panel', p['x'], p['y'], 30, 'RECTANGLE', 1.1, 0.31)
for p in data['lights']['spots']:
    lamp('spot', p['x'], p['y'], 11, 'DISK', 0.14)

# The sky through the windows: overcast, or the blue of a clear afternoon.
world = bpy.data.worlds.new('sky')
world.use_nodes = True
sky = world.node_tree.nodes['Background']
sky.inputs['Color'].default_value = (*day['blue'], 1.0) if day else (0.82, 0.9, 1.0, 1.0)
sky.inputs['Strength'].default_value = day['sky'] if day else 1.2
scene.world = world

bake = scene.render.bake
bake.use_pass_color = False
bake.margin = 6
bpy.context.view_layer.objects.active = room
room.select_set(True)


def gather(direct, indirect):
    bake.use_pass_direct, bake.use_pass_indirect = direct, indirect
    bpy.ops.object.bake(type='DIFFUSE')
    pixels = np.empty(size * size * 4, dtype=np.float32)
    image.pixels.foreach_get(pixels)
    return pixels.reshape(size, size, 4)[:, :, :3].copy()


light = gather(True, True)
if day and day['sun'] > 0:
    # Only what the sunlight gives after its first bounce. The patches of sun themselves are
    # left out, because the tour draws them, and their shadows, sharper than a lightmap can.
    sun = bpy.data.lights.new('sun', 'SUN')
    sun.energy = day['sun']
    sun.color = day['color']
    sun.angle = math.radians(2)
    item = bpy.data.objects.new('sun', sun)
    item.rotation_euler = Vector(place(*day['toward'])).to_track_quat('Z', 'Y').to_euler()
    scene.collection.objects.link(item)
    for other in lamps:
        other.hide_render = True
    sky.inputs['Strength'].default_value = 0
    bounce = gather(False, True)
    print('sunlight after a bounce: median %.3f of %.3f' % (
        np.median(bounce[bounce.sum(axis=2) > 0]), np.median(light[light.sum(axis=2) > 0])))
    light += bounce

# Light is stored as an sRGB picture: one watt per square metre maps to `unit`, and
# anything brighter than 1 / unit clips, which only happens right under a lamp.
# By day the windows are brighter than any lamp, so the unit is whatever keeps them in range.
unit = 0.5
if day:
    unit = min(unit, round(0.98 / float(np.percentile(light[light.sum(axis=2) > 0], 99.8)), 3))
light = np.clip(light * unit, 0, 1)
# A one-texel blur takes off the last of the sampling noise.
for axis in (0, 1):
    light = 0.25 * np.roll(light, 1, axis) + 0.5 * light + 0.25 * np.roll(light, -1, axis)
light = light.reshape(-1, 3)
seen = light[light.sum(axis=1) > 0]
print('lightmap: unit %.3f, median %.3f, 95th percentile %.3f, clipped %.2f%%' % (
    unit, np.median(seen), np.percentile(seen, 95), 100 * (seen >= 1).mean()))
encoded = np.where(light <= 0.0031308, light * 12.92, 1.055 * light ** (1 / 2.4) - 0.055)
picture = bpy.data.images.new('picture', size, size, alpha=False)
picture.pixels.foreach_set(np.c_[encoded, np.ones(len(encoded))].astype(np.float32).ravel())
picture.filepath_raw = os.path.abspath(target)
picture.file_format = 'JPEG'
picture.save(quality=88)
with open(os.path.splitext(target)[0] + '.json', 'w', encoding='utf-8') as stamp:
    json.dump({'stamp': data['stamp'], **({'unit': unit} if day else {})}, stamp)
    stamp.write('\n')
print('saved', target)
