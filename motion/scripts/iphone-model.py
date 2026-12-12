#!/usr/bin/env python3
"""Prepare the Meshy AI iPhone 13 Pro model for the web showcase.

The source GLB holds two phones in one mesh, back to back, with their screens facing each other.
This keeps the front phone (the one whose glass faces -z), turns it to face +z, corrects its
proportions to a real iPhone 13 Pro (the model is about 12 % too wide), centres it, scales it to
1 unit tall, and shrinks the embedded textures. It also measures the flat glass from a depth render
and writes the screen rectangle the page lays the live app over.

    python3 motion/scripts/iphone-model.py ~/Downloads/Meshy_AI_Iphone_13_Pro_20261119_texture.glb

Writes showcase/iphone.glb and showcase/iphone.json. Output is the same on every run.
"""
import io
import json
import struct
import sys
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
OUT_DIR = ROOT / 'showcase'

# Real iPhone 13 Pro: 71.5 x 146.7 mm. The model's front phone is 1.01 x 1.853 units.
X_SCALE = 0.9
# Black border between the glass edge and the lit display, as a share of the device width.
BEZEL = 0.02
# Texture sizes: base colour, metal/roughness, normal.
TEX_SIZES = (2048, 1024, 2048)
JPEG_QUALITY = (86, 85, 88)


def read_glb(path):
    data = Path(path).read_bytes()
    json_len = struct.unpack('<I', data[12:16])[0]
    gltf = json.loads(data[20:20 + json_len])
    bin_start = 20 + json_len + 8
    return gltf, data, bin_start


def accessor(gltf, data, bin_start, index, dtype, width):
    acc = gltf['accessors'][index]
    view = gltf['bufferViews'][acc['bufferView']]
    start = bin_start + view.get('byteOffset', 0) + acc.get('byteOffset', 0)
    size = acc['count'] * width * np.dtype(dtype).itemsize
    return np.frombuffer(data[start:start + size], dtype).reshape(acc['count'], width).copy()


def image(gltf, data, bin_start, index):
    view = gltf['bufferViews'][gltf['images'][index]['bufferView']]
    start = bin_start + view.get('byteOffset', 0)
    return Image.open(io.BytesIO(data[start:start + view['byteLength']])).convert('RGB')


def depth_render(pos, tris, res=1400):
    """Orthographic depth from +z. Returns depth (max z per pixel), its origin and pixels per unit."""
    lo, hi = pos.min(0), pos.max(0)
    scale = res / (hi[1] - lo[1])
    w, h = int((hi[0] - lo[0]) * scale) + 2, int((hi[1] - lo[1]) * scale) + 2
    xs, ys, zs = (pos[:, 0] - lo[0]) * scale, (hi[1] - pos[:, 1]) * scale, pos[:, 2]
    depth = np.full((h, w), -np.inf)
    for t in tris:
        x, y, z = xs[t], ys[t], zs[t]
        x0, x1 = max(0, int(x.min())), min(w - 1, int(np.ceil(x.max())))
        y0, y1 = max(0, int(y.min())), min(h - 1, int(np.ceil(y.max())))
        if x1 < x0 or y1 < y0:
            continue
        gx, gy = np.meshgrid(np.arange(x0, x1 + 1) + 0.5, np.arange(y0, y1 + 1) + 0.5)
        d = (y[1] - y[2]) * (x[0] - x[2]) + (x[2] - x[1]) * (y[0] - y[2])
        if abs(d) < 1e-12:
            continue
        a = ((y[1] - y[2]) * (gx - x[2]) + (x[2] - x[1]) * (gy - y[2])) / d
        b = ((y[2] - y[0]) * (gx - x[2]) + (x[0] - x[2]) * (gy - y[2])) / d
        c = 1 - a - b
        inside = (a >= -1e-6) & (b >= -1e-6) & (c >= -1e-6)
        zz = a * z[0] + b * z[1] + c * z[2]
        sub = depth[y0:y1 + 1, x0:x1 + 1]
        nearer = inside & (zz > sub)
        sub[nearer] = zz[nearer]
    return depth, lo, hi, scale


def measure_glass(pos, tris):
    """Bounds and corner radius of the flat front glass, in model units."""
    depth, lo, hi, scale = depth_render(pos, tris)
    front = depth.max()
    flat = depth >= front - 0.002 * (hi[1] - lo[1])
    rows = np.where(flat.sum(1) > flat.shape[1] * 0.5)[0]
    cols = np.where(flat.sum(0) > flat.shape[0] * 0.5)[0]
    x0, x1, y0, y1 = cols.min(), cols.max() + 1, rows.min(), rows.max() + 1
    # Corner radius: how far down from the top edge the flat area reaches the left edge.
    reach = next(k for k in range(y1 - y0) if flat[y0 + k, x0])
    return {
        'left': float(lo[0] + x0 / scale), 'right': float(lo[0] + x1 / scale),
        'top': float(hi[1] - y0 / scale), 'bottom': float(hi[1] - y1 / scale),
        'radius': float(reach / scale), 'z': float(front),
    }


def jpeg(img, size, quality):
    img = img.resize((size, size), Image.LANCZOS) if img.width != size else img
    buf = io.BytesIO()
    img.save(buf, 'JPEG', quality=quality, optimize=True, progressive=False)
    return buf.getvalue()


def write_glb(path, positions, normals, uvs, indices, textures, material):
    chunks, views, accessors = [], [], []
    offset = 0

    def add(blob, target=None):
        nonlocal offset
        pad = (-len(blob)) % 4
        view = {'buffer': 0, 'byteOffset': offset, 'byteLength': len(blob)}
        if target:
            view['target'] = target
        views.append(view)
        chunks.append(blob + b'\0' * pad)
        offset += len(blob) + pad
        return len(views) - 1

    def add_accessor(arr, kind, comp, target, minmax=False):
        acc = {'bufferView': add(arr.tobytes(), target), 'componentType': comp,
               'count': int(arr.shape[0]), 'type': kind}
        if minmax:
            acc['min'] = arr.min(0).tolist()
            acc['max'] = arr.max(0).tolist()
        accessors.append(acc)
        return len(accessors) - 1

    pos_i = add_accessor(positions.astype('<f4'), 'VEC3', 5126, 34962, True)
    nrm_i = add_accessor(normals.astype('<f4'), 'VEC3', 5126, 34962)
    uv_i = add_accessor(uvs.astype('<f4'), 'VEC2', 5126, 34962)
    idx = indices.astype('<u2' if positions.shape[0] < 65536 else '<u4').reshape(-1, 1)
    idx_i = add_accessor(idx, 'SCALAR', 5123 if idx.dtype == np.dtype('<u2') else 5125, 34963)
    images = [{'mimeType': 'image/jpeg', 'bufferView': add(blob)} for blob in textures]

    gltf = {
        'asset': {'version': '2.0', 'generator': 'banking-mobile iphone-model.py'},
        'scene': 0,
        'scenes': [{'nodes': [0]}],
        'nodes': [{'mesh': 0, 'name': 'iPhone'}],
        'meshes': [{'name': 'iPhone', 'primitives': [{
            'attributes': {'POSITION': pos_i, 'NORMAL': nrm_i, 'TEXCOORD_0': uv_i},
            'indices': idx_i, 'material': 0, 'mode': 4}]}],
        'materials': [material],
        'samplers': [{'magFilter': 9729, 'minFilter': 9987, 'wrapS': 10497, 'wrapT': 10497}],
        'images': images,
        'textures': [{'sampler': 0, 'source': i} for i in range(len(images))],
        'accessors': accessors,
        'bufferViews': views,
        'buffers': [{'byteLength': offset}],
    }
    js = json.dumps(gltf, separators=(',', ':')).encode()
    js += b' ' * ((-len(js)) % 4)
    binary = b''.join(chunks)
    total = 12 + 8 + len(js) + 8 + len(binary)
    out = struct.pack('<III', 0x46546C67, 2, total)
    out += struct.pack('<II', len(js), 0x4E4F534A) + js
    out += struct.pack('<II', len(binary), 0x004E4942) + binary
    Path(path).write_bytes(out)


def main(src):
    gltf, data, bin_start = read_glb(src)
    prim = gltf['meshes'][0]['primitives'][0]
    pos = accessor(gltf, data, bin_start, prim['attributes']['POSITION'], '<f4', 3)
    nrm = accessor(gltf, data, bin_start, prim['attributes']['NORMAL'], '<f4', 3)
    uv = accessor(gltf, data, bin_start, prim['attributes']['TEXCOORD_0'], '<f4', 2)
    tris = accessor(gltf, data, bin_start, prim['indices'], '<u4', 1).reshape(-1, 3)

    # The front phone is the one at +z; its glass faces -z.
    keep = (pos[tris][:, :, 2] > 0).all(1)
    tris = tris[keep]
    used = np.unique(tris)
    remap = np.full(len(pos), -1)
    remap[used] = np.arange(len(used))
    tris, pos, nrm, uv = remap[tris], pos[used], nrm[used], uv[used]

    # Turn it half a turn around y so the glass faces +z, then fix the width.
    pos = pos * np.array([-1, 1, -1])
    nrm = nrm * np.array([-1, 1, -1])
    pos[:, 0] *= X_SCALE
    nrm[:, 0] /= X_SCALE
    nrm /= np.linalg.norm(nrm, axis=1, keepdims=True)

    # Centre on the body and scale to 1 unit tall.
    lo, hi = pos.min(0), pos.max(0)
    pos = (pos - (lo + hi) / 2) / (hi[1] - lo[1])

    glass = measure_glass(pos, tris)
    size = pos.max(0) - pos.min(0)
    inset = BEZEL * size[0]
    screen = {
        'width': glass['right'] - glass['left'] - 2 * inset,
        'height': glass['top'] - glass['bottom'] - 2 * inset,
        'centerX': (glass['left'] + glass['right']) / 2,
        'centerY': (glass['top'] + glass['bottom']) / 2,
        'z': glass['z'],
        'radius': max(0.0, glass['radius'] - inset * 0.6),
    }

    textures = [jpeg(image(gltf, data, bin_start, i), s, q)
                for i, s, q in zip(range(3), TEX_SIZES, JPEG_QUALITY)]
    material = {
        'name': 'iPhone',
        'pbrMetallicRoughness': {
            'baseColorTexture': {'index': 0}, 'metallicRoughnessTexture': {'index': 1},
            'metallicFactor': 1.0, 'roughnessFactor': 1.0},
        'normalTexture': {'index': 2},
    }
    OUT_DIR.mkdir(exist_ok=True)
    write_glb(OUT_DIR / 'iphone.glb', pos, nrm, uv, tris, textures, material)

    rounded = lambda d: {k: round(v, 5) for k, v in d.items()}
    meta = {
        'source': Path(src).name,
        'device': rounded({'width': size[0], 'height': size[1], 'depth': size[2]}),
        'glass': rounded(glass),
        'screen': rounded(screen),
        'screenAspect': round(screen['width'] / screen['height'], 4),
        'triangles': int(len(tris)),
    }
    (OUT_DIR / 'iphone.json').write_text(json.dumps(meta, indent=2) + '\n')
    print(json.dumps(meta, indent=2))
    print('iphone.glb', round((OUT_DIR / 'iphone.glb').stat().st_size / 1e6, 2), 'MB')


if __name__ == '__main__':
    main(sys.argv[1] if len(sys.argv) > 1 else
         Path.home() / 'Downloads/Meshy_AI_Iphone_13_Pro_20261119_texture.glb')
