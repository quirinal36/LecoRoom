"""Pack the lobby guide for the web.

Takes the rigged model as generated and writes src/tour/guide.glb with smaller
textures, without the unused tangents, and with the clips of other exports of
the same rig added under short names:

    python scripts/guide.py idle=base.glb wave=wave.glb talk=talk.glb

The first file gives the mesh and its clip; the others give only their clip.
"""

import io
import json
import struct
import sys

from PIL import Image

OUT = 'src/tour/guide.glb'
# Longest side of each texture, by the material slot it fills.
SIZES = {'baseColorTexture': 2048, 'normalTexture': 1024, 'metallicRoughnessTexture': 512}


def read(path):
    data = open(path, 'rb').read()
    size = struct.unpack('<I', data[12:16])[0]
    return json.loads(data[20 : 20 + size]), data[28 + size :]


def view_bytes(doc, blob, index):
    view = doc['bufferViews'][index]
    start = view.get('byteOffset', 0)
    return blob[start : start + view['byteLength']]


def main(args):
    sources = [arg.split('=', 1) for arg in args]
    (first, base), others = sources[0], sources[1:]
    doc, blob = read(base)
    views, chunks = [], []

    def add(data, like=None):
        entry = {k: v for k, v in (like or {}).items() if k in ('byteStride', 'target')}
        views.append(entry)
        chunks.append(data)
        return len(views) - 1

    accessors = []

    def carry(source, source_blob, index):
        accessor = dict(source['accessors'][index])
        old = source['bufferViews'][accessor['bufferView']]
        accessor['bufferView'] = add(view_bytes(source, source_blob, accessor['bufferView']), old)
        accessors.append(accessor)
        return len(accessors) - 1

    for mesh in doc['meshes']:
        for part in mesh['primitives']:
            part['attributes'].pop('TANGENT', None)
            part['attributes'] = {k: carry(doc, blob, v) for k, v in part['attributes'].items()}
            part['indices'] = carry(doc, blob, part['indices'])
    for skin in doc['skins']:
        skin['inverseBindMatrices'] = carry(doc, blob, skin['inverseBindMatrices'])

    names = {node.get('name'): i for i, node in enumerate(doc['nodes'])}
    clips = []
    for name, path in [(first, base), *others]:
        source, source_blob = (doc, blob) if path == base else read(path)
        clip = source['animations'][0]
        moved = {}
        for sampler in clip['samplers']:
            for key in ('input', 'output'):
                if sampler[key] not in moved:
                    moved[sampler[key]] = carry(source, source_blob, sampler[key])
                sampler[key] = moved[sampler[key]]
        for channel in clip['channels']:
            channel['target']['node'] = names[source['nodes'][channel['target']['node']]['name']]
        clip['name'] = name
        clips.append(clip)
    doc['animations'] = clips

    slots = {}
    for material in doc['materials']:
        maps = {**material.get('pbrMetallicRoughness', {}), **material}
        for slot in SIZES:
            if slot in maps:
                slots[doc['textures'][maps[slot]['index']]['source']] = slot
    for i, image in enumerate(doc['images']):
        picture = Image.open(io.BytesIO(view_bytes(doc, blob, image['bufferView']))).convert('RGB')
        picture.thumbnail((SIZES[slots[i]],) * 2, Image.LANCZOS)
        packed = io.BytesIO()
        picture.save(packed, 'JPEG', quality=86, optimize=True)
        image['bufferView'] = add(packed.getvalue())
        image['mimeType'] = 'image/jpeg'

    body = bytearray()
    for view, data in zip(views, chunks):
        body += b'\0' * (-len(body) % 4)
        view.update(buffer=0, byteOffset=len(body), byteLength=len(data))
        body += data
    body += b'\0' * (-len(body) % 4)
    doc.update(accessors=accessors, bufferViews=views, buffers=[{'byteLength': len(body)}])
    text = json.dumps(doc, separators=(',', ':')).encode()
    text += b' ' * (-len(text) % 4)
    with open(OUT, 'wb') as out:
        out.write(struct.pack('<4sII', b'glTF', 2, 28 + len(text) + len(body)))
        out.write(struct.pack('<I4s', len(text), b'JSON') + text)
        out.write(struct.pack('<I4s', len(body), b'BIN\0') + body)
    print(OUT, round((28 + len(text) + len(body)) / 1e6, 2), 'MB', [c['name'] for c in clips])


main(sys.argv[1:])
