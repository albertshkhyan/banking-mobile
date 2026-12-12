#!/usr/bin/env python3
"""Prepare the Meshy AI iPhone 13 Pro model for the web showcase.

The source GLB is an exploded phone in one mesh: two bodies 0.4 units apart. The one at +z carries
the screen (on the face toward the other body); the one at -z carries the real back, with the
cameras and logo (also on the face toward the other body). Each is a whole phone-shaped shell, and
they differ in size by about 10 %.

This keeps both as separate nodes in one GLB:
  Front  the screen body, turned so its glass faces +z, its proportions corrected to a real
         iPhone 13 Pro (the model is about 12 % too wide), centred, 1 unit tall.
  Back   the camera body, turned so its back faces -z and fitted to the front body's outline and
         thickness. The page shows one or the other, switching when the phone is edge-on.
Meshy's texture atlas is hundreds of small islands with no padding between them, so filtering and
mipmaps pull the gutter colour across island edges, which draws thin lines like cracks over the
glass. Each texture's islands are bled outward into the gutters first (pad_texture). Its vertex
normals are smoothed across hard edges too (the flat glass leans 20-45 degrees toward the rounded
sides), which a moving light shows as creases; they are rebuilt from the faces (smooth_normals). And the
back glass is two planes 0.1 % of the height apart, whose thin steps catch the light like hairline
cracks; it is flattened onto one (flatten_back). The atlas islands also touch with no gap, so the
steel frame's metalness bleeds into the glass along every seam and draws bright lines; the back
glass gets its own material, a plain frosted glass, with the same colour and normal maps.
It shrinks the embedded textures, measures the flat glass from a depth render, and writes the
screen rectangle the page lays the live app over.

    python3 motion/scripts/iphone-model.py ~/Downloads/Meshy_AI_Iphone_13_Pro_20261119_texture.glb

Writes showcase/iphone.glb and showcase/iphone.json. Output is the same on every run.
"""
import io
import json
import struct
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage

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


def pad_texture(img, uv, tris):
    """Fill every texel outside the UV islands with the colour of the nearest texel inside one.

    The islands are eroded by a texel first: their outermost texels already carry bleed from the
    bake.
    """
    w, h = img.size
    mask = Image.new('L', (w, h), 0)
    draw = ImageDraw.Draw(mask)
    for tri in uv[tris] * (w, h):
        draw.polygon([tuple(p) for p in tri], fill=255)
    inside = ndimage.binary_erosion(np.array(mask) > 0, iterations=1)
    _, (iy, ix) = ndimage.distance_transform_edt(~inside, return_indices=True)
    return Image.fromarray(np.array(img)[iy, ix])


def smooth_normals(pos, nrm, uv, tris, max_angle=40):
    """Rebuild vertex normals from the faces, smoothing only across edges under max_angle degrees.

    Corners are grouped by position (welded across UV seams). A vertex whose corners end up with
    different normals is split. The old normals only decide which way each face points.
    """
    cross = np.cross(pos[tris[:, 1]] - pos[tris[:, 0]], pos[tris[:, 2]] - pos[tris[:, 0]])
    outward = np.sign((cross[:, None, :] * nrm[tris]).sum((1, 2)))
    cross *= np.where(outward == 0, 1, outward)[:, None]
    unit = cross / (np.linalg.norm(cross, axis=1, keepdims=True) + 1e-20)

    corner_vertex = tris.ravel()
    corner_face = np.repeat(np.arange(len(tris)), 3)
    _, welded = np.unique(np.round(pos / 1e-5).astype(np.int64), axis=0, return_inverse=True)
    order = np.argsort(welded.ravel()[corner_vertex], kind='stable')
    groups = np.split(order, np.flatnonzero(np.diff(welded.ravel()[corner_vertex][order])) + 1)
    corner_normal = np.empty((len(corner_vertex), 3))
    limit = np.cos(np.radians(max_angle))
    for group in groups:
        faces = corner_face[group]
        together = unit[faces] @ unit[faces].T > limit
        corner_normal[group] = together @ cross[faces]
    corner_normal /= np.linalg.norm(corner_normal, axis=1, keepdims=True)

    key = np.column_stack([corner_vertex, np.round(corner_normal * 127).astype(np.int64)])
    _, first, new_index = np.unique(key, axis=0, return_index=True, return_inverse=True)
    source = corner_vertex[first]
    return pos[source], corner_normal[first], uv[source], new_index.reshape(-1, 3)


def jpeg(img, size, quality):
    img = img.resize((size, size), Image.LANCZOS) if img.width != size else img
    buf = io.BytesIO()
    img.save(buf, 'JPEG', quality=quality, optimize=True, progressive=False)
    return buf.getvalue()


def write_glb(path, parts, textures, materials):
    """parts: (name, positions, normals, uvs, [(indices, material), ...]) per node."""
    chunks, views, accessors = [], [], []
    offset = 0

    def add(blob, target=None, stride=None):
        nonlocal offset
        pad = (-len(blob)) % 4
        view = {'buffer': 0, 'byteOffset': offset, 'byteLength': len(blob)}
        if target:
            view['target'] = target
        if stride:
            view['byteStride'] = stride
        views.append(view)
        chunks.append(blob + b'\0' * pad)
        offset += len(blob) + pad
        return len(views) - 1

    def add_accessor(arr, kind, comp, target, minmax=False, normalized=False, width=None):
        # Vertex attributes are padded to a 4-byte stride, as glTF requires.
        stride = None
        if width is not None and arr.shape[1] < width:
            arr = np.concatenate([arr, np.zeros((len(arr), width - arr.shape[1]), arr.dtype)], 1)
            stride = arr.dtype.itemsize * width
        acc = {'bufferView': add(np.ascontiguousarray(arr).tobytes(), target, stride),
               'componentType': comp, 'count': int(arr.shape[0]), 'type': kind}
        if normalized:
            acc['normalized'] = True
        if width is not None and stride:
            arr = arr[:, :3]
        if minmax:
            acc['min'] = arr.min(0).tolist()
            acc['max'] = arr.max(0).tolist()
        accessors.append(acc)
        return len(accessors) - 1

    meshes = []
    for name, positions, normals, uvs, groups in parts:
        # KHR_mesh_quantization: positions (all within ±1) and UVs as 16-bit, normals as 8-bit.
        q_pos = np.round(np.clip(positions, -1, 1) * 32767).astype('<i2')
        q_nrm = np.round(np.clip(normals, -1, 1) * 127).astype('i1')
        q_uv = np.round(np.clip(uvs, 0, 1) * 65535).astype('<u2')
        pos_i = add_accessor(q_pos, 'VEC3', 5122, 34962, True, True, 4)
        nrm_i = add_accessor(q_nrm, 'VEC3', 5120, 34962, False, True, 4)
        uv_i = add_accessor(q_uv, 'VEC2', 5123, 34962, False, True)
        primitives = []
        for indices, material in groups:
            idx = indices.astype('<u2' if positions.shape[0] < 65536 else '<u4').reshape(-1, 1)
            comp = 5123 if idx.dtype == np.dtype('<u2') else 5125
            primitives.append({
                'attributes': {'POSITION': pos_i, 'NORMAL': nrm_i, 'TEXCOORD_0': uv_i},
                'indices': add_accessor(idx, 'SCALAR', comp, 34963),
                'material': material, 'mode': 4})
        meshes.append({'name': name, 'primitives': primitives})
    images = [{'mimeType': 'image/jpeg', 'bufferView': add(blob)} for blob in textures]

    gltf = {
        'asset': {'version': '2.0', 'generator': 'banking-mobile iphone-model.py'},
        'extensionsUsed': ['KHR_mesh_quantization'],
        'extensionsRequired': ['KHR_mesh_quantization'],
        'scene': 0,
        'scenes': [{'nodes': list(range(len(meshes)))}],
        'nodes': [{'mesh': i, 'name': m['name']} for i, m in enumerate(meshes)],
        'meshes': meshes,
        'materials': materials,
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


def body(pos, nrm, uv, tris, front):
    """One of the two bodies: the triangles wholly on one side of z = 0, re-indexed."""
    side = pos[tris][:, :, 2]
    tris = tris[(side > 0).all(1) if front else (side < 0).all(1)]
    used = np.unique(tris)
    remap = np.full(len(pos), -1)
    remap[used] = np.arange(len(used))
    return pos[used], nrm[used], uv[used], remap[tris]


def facing_away(nrm, tris, sign):
    """Triangles whose average normal points along sign * z: the face that body never shows."""
    nz = nrm[tris][:, :, 2].mean(1) * sign
    return nz > 0.6


def drop(pos, nrm, uv, tris, mask):
    tris = tris[~mask]
    used = np.unique(tris)
    remap = np.full(len(pos), -1)
    remap[used] = np.arange(len(used))
    return pos[used], nrm[used], uv[used], remap[tris]


def scale_normals(nrm, factors):
    nrm = nrm / factors
    return nrm / np.linalg.norm(nrm, axis=1, keepdims=True)


def flatten_back(pos, nrm, uv, tris):
    """Snap the back glass onto its main plane. The camera body's back faces +z here.

    The plane is the level holding the most flat area. Vertices up to 1.5 per mille of the height
    behind it, or 1 per mille in front (short of the frame's lip and the camera bump), move onto
    it.
    """
    cross = np.cross(pos[tris[:, 1]] - pos[tris[:, 0]], pos[tris[:, 2]] - pos[tris[:, 0]])
    area = np.linalg.norm(cross, axis=1)
    flat = cross[:, 2] > 0.99 * area
    hist, edges = np.histogram(pos[tris[flat]][:, :, 2].mean(1), bins=60, weights=area[flat])
    peak = hist.argmax()
    plane = (edges[peak] + edges[peak + 1]) / 2
    height = np.ptp(pos[:, 1])
    offset = pos[:, 2] - plane
    on_flat = np.zeros(len(pos), bool)
    on_flat[tris[flat].ravel()] = True
    snap = on_flat & (offset > -0.0015 * height) & (offset < 0.001 * height)
    pos = pos.copy()
    pos[snap, 2] = plane
    return pos, nrm, uv, tris


def on_back_plane(pos, tris):
    """The back glass of the fitted camera body: the triangles lying flat at its rearmost level."""
    z = pos[tris][:, :, 2]
    level = np.median(z[(np.ptp(z, axis=1) < 1e-6)].ravel())
    return (np.abs(z - level) < 1e-6).all(1)


def fit_back(pos, nrm, uv, tris, front_pos):
    """Turn the camera body so its back faces -z, then fit it to the front body.

    Its outline is scaled to the front's width and height. Its thickness comes from the lower half,
    clear of the camera bump, and is scaled to the front's, so the two match edge-on; the bump
    then stands out behind, as on the real phone.
    """
    pos = pos * np.array([-1, 1, -1])
    nrm = nrm * np.array([-1, 1, -1])
    lower = pos[pos[:, 1] < pos[:, 1].min() + 0.4 * np.ptp(pos[:, 1])]
    lo = np.array([pos[:, 0].min(), pos[:, 1].min(), lower[:, 2].min()])
    hi = np.array([pos[:, 0].max(), pos[:, 1].max(), lower[:, 2].max()])
    f_lo, f_hi = front_pos.min(0), front_pos.max(0)
    factors = (f_hi - f_lo) / (hi - lo)
    pos = (pos - (lo + hi) / 2) * factors + (f_lo + f_hi) / 2
    nrm = scale_normals(nrm, factors)
    # Shown only while its back faces the camera, so its front face is never seen.
    return drop(pos, nrm, uv, tris, facing_away(nrm, tris, +1))


def main(src):
    gltf, data, bin_start = read_glb(src)
    prim = gltf['meshes'][0]['primitives'][0]
    pos = accessor(gltf, data, bin_start, prim['attributes']['POSITION'], '<f4', 3)
    nrm = accessor(gltf, data, bin_start, prim['attributes']['NORMAL'], '<f4', 3)
    uv = accessor(gltf, data, bin_start, prim['attributes']['TEXCOORD_0'], '<f4', 2)
    tris = accessor(gltf, data, bin_start, prim['indices'], '<u4', 1).reshape(-1, 3)

    src_pos, src_nrm, src_uv, src_tris = pos, nrm, uv, tris
    # The front phone is the one at +z; its glass faces -z.
    pos, nrm, uv, tris = body(pos, nrm, uv, tris, front=True)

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

    # Shown only while its glass faces the camera: drop its back face.
    front = drop(pos, nrm, uv, tris, facing_away(nrm, tris, -1))
    back = fit_back(*flatten_back(*body(src_pos, src_nrm, src_uv, src_tris, front=False)), pos)

    front, back = smooth_normals(*front), smooth_normals(*back)

    textures = [pad_texture(image(gltf, data, bin_start, i), src_uv, src_tris) for i in range(3)]
    textures = [jpeg(img, s, q) for img, s, q in zip(textures, TEX_SIZES, JPEG_QUALITY)]
    materials = [{
        'name': 'iPhone',
        'pbrMetallicRoughness': {
            'baseColorTexture': {'index': 0}, 'metallicRoughnessTexture': {'index': 1},
            'metallicFactor': 1.0, 'roughnessFactor': 1.0},
        'normalTexture': {'index': 2},
    }, {
        # Frosted back glass: the roughness the map gives it (about 0.4), without the seams.
        'name': 'Back glass',
        'pbrMetallicRoughness': {
            'baseColorTexture': {'index': 0}, 'metallicFactor': 0.0, 'roughnessFactor': 0.4},
        'normalTexture': {'index': 2},
    }]
    back_glass = on_back_plane(back[0], back[3])
    OUT_DIR.mkdir(exist_ok=True)
    write_glb(OUT_DIR / 'iphone.glb', [
        ('Front', *front[:3], [(front[3], 0)]),
        ('Back', *back[:3], [(back[3][~back_glass], 0), (back[3][back_glass], 1)]),
    ], textures, materials)

    rounded = lambda d: {k: round(v, 5) for k, v in d.items()}
    meta = {
        'source': Path(src).name,
        'device': rounded({'width': size[0], 'height': size[1], 'depth': size[2]}),
        'glass': rounded(glass),
        'screen': rounded(screen),
        'screenAspect': round(screen['width'] / screen['height'], 4),
        'triangles': {'front': int(len(front[3])), 'back': int(len(back[3])),
                      'backGlass': int(back_glass.sum())},
    }
    (OUT_DIR / 'iphone.json').write_text(json.dumps(meta, indent=2) + '\n')
    print(json.dumps(meta, indent=2))
    print('iphone.glb', round((OUT_DIR / 'iphone.glb').stat().st_size / 1e6, 2), 'MB')


if __name__ == '__main__':
    main(sys.argv[1] if len(sys.argv) > 1 else
         Path.home() / 'Downloads/Meshy_AI_Iphone_13_Pro_20261119_texture.glb')
