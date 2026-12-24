"""화면의 판·단추·로고를 인형과 같은 천으로 꿰맨다.

  Blender -b -P tools/render_sewn.py -- patch <폴더> <크기> <샘플> [이름 ...]
  Blender -b -P tools/render_sewn.py -- knob  <폴더> <크기> <샘플> [이름 ...]
  Blender -b -P tools/render_sewn.py -- logo  <파일> <가로> <샘플>

patch가 그린 정사각형은 CSS border-image로 아홉 조각 내어 늘인다. 가운데 조각과 변의 털·바늘땀은
한 변이 2인 타일마다 똑같이 되풀이되므로 이어 붙인 자리가 보이지 않는다. knob은 둥근 누름 단추다.
털은 빛을 많이 먹어 색이 짙게 나오므로 build_art.py가 정한 색에 맞춰 다시 물들인다.
"""

import math
import os
import sys

import bmesh
import bpy
import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import plush
from plush import cloth, figure, linear, place, strands
from render_icons import MAL, RANG, bent, box, melt, ring, tube, turned
from render_toys import aim, camera, link, reset, rounded, shoot, sky, softbox

HALF, MARGIN = 2.0, 0.2
#          천, 실, 솜 높이, 모서리 둥글기, 바늘땀까지 거리
PATCHES = {
    "cream": ("#fff4e0", "#c8321e", 0.34, 0.80, 0.24),
    "sky": ("#a6def0", "#fffdf6", 0.36, 0.86, 0.26),
    "coral": ("#ff9a88", "#ffd9cf", 0.60, 0.98, 0.30),
    "butter": ("#ffd65e", "#fff6d8", 0.50, 0.98, 0.28),
    "sea": ("#3a7a9c", "#9fd0e4", -0.22, 0.72, 0.20),
}
KNOBS = {"red": "#ff7a66", "yellow": "#ffdf80", "blue": "#a8d0fa", "green": "#a5e2bd", "ivory": "#fff6e6"}


def patch(color, thread, puff, radius, seam):
    """(x, z)에 놓여 앞(-y)으로 부푼 방석. 솜 높이가 음수면 안으로 들어간 주머니다"""
    wide = 0.62 if puff > 0 else 0.30

    def deep(p):
        q = np.abs(p) - (HALF - radius)
        return radius - np.hypot(*np.maximum(q, 0).T) - np.minimum(q.max(1), 0)

    def height(d):
        rise = 1 - np.clip(d / wide, 0, 1)
        dome = np.sqrt(np.clip(1 - rise**2.2, 0, 1))
        return abs(puff) * dome * np.sign(puff) - 0.055 * np.exp(-(((d - seam) / 0.05) ** 2)) * (puff > 0)

    mesh = bmesh.new()
    loops = [(d, float(height(np.array(d)))) for d in np.linspace(0.15 if puff < 0 else 0.0, 0.98, 60)]
    if puff < 0:  # 주머니 둘레의 도톰한 크림색 바이어스
        path = rounded(HALF - 0.08, radius - 0.08, 20)
        tube(path, 0.085, cloth("piping", "#fff3de", 0.8, 0.5, 0.3), -0.02, True)
    rows = [
        [mesh.verts.new((x, -h, z)) for x, z in rounded(HALF - d, max(radius - d, 0.004), 20)] for d, h in loops
    ]
    for a, b in zip(rows, rows[1:]):
        for k in range(len(a)):
            n = (k + 1) % len(a)
            mesh.faces.new((a[k], a[n], b[n], b[k]))
    mesh.faces.new(rows[-1])
    bmesh.ops.recalc_face_normals(mesh, faces=mesh.faces)
    data = bpy.data.meshes.new("patch")
    mesh.to_mesh(data)
    data.shade_smooth()
    link("patch", data, cloth(color, color, 0.95, 0.4, 0.2))

    # 털은 한 타일에 심고 아홉 번 되풀이한다
    rng = np.random.default_rng(5)
    count = 60000
    spot, noise, shade = rng.uniform(-1, 1, (count, 2)), rng.normal(size=(count, 3)) * 0.30, rng.random(count)
    size = 0.034 * (0.7 + 0.5 * rng.random(count))
    for k in range(3):
        for _ in range(3):
            i, j = rng.integers(-9, 10, 2)
            noise[:, k] += 0.035 * np.sin(math.pi * (spot @ (i, j)) + rng.random() * 6.28)
    tufts = []
    for i in (-1, 0, 1):
        for j in (-1, 0, 1):
            at = spot + (2 * i, 2 * j)
            keep = deep(at) > (0.17 if puff < 0 else 0.012)
            at, way, long, tone = at[keep], noise[keep], size[keep], shade[keep]
            step = 0.004
            slope = np.stack([(height(deep(at + s)) - height(deep(at - s))) / (2 * step) for s in ((step, 0), (0, step))], 1)
            slope = np.clip(slope, -4, 4)
            normal = np.stack([-slope[:, 0], -np.ones(len(at)), -slope[:, 1]], 1)
            normal /= np.linalg.norm(normal, axis=1)[:, None]
            root = np.stack([at[:, 0], -height(deep(at)), at[:, 1]], 1)
            way = normal + way
            way /= np.linalg.norm(way, axis=1)[:, None]
            points = np.stack([root + way * (long * t)[:, None] for t in (0, 0.34, 0.68, 1)], 1)
            tint = np.ones((len(at), 4))
            tint[:, :3] = np.clip(np.array(linear(color)) * (0.94 + 0.12 * tone)[:, None], 0, 1)
            tufts.append((points.reshape(-1, 3), np.tile(np.array([0.0062, 0.0056, 0.0044, 0.0018]), len(at)), tint))
    link("nap", strands("nap", tufts))

    # 바늘땀. 곧은 변은 0.4마다 하나, 모서리는 호를 따라 고르게
    track = HALF - seam
    yarn = cloth("yarn" + thread, thread, 0.8, 0.5, 0.3)
    if radius == HALF:
        for k in range(28):
            angle = k * math.pi / 14
            stitch(track * math.sin(angle), float(height(np.array(seam))), track * math.cos(angle), angle, yarn)
        return
    turn = radius - seam
    lift = float(height(np.array(seam)))
    dots = [(-0.8 + 0.4 * k, track, 0.0) for k in range(5)]
    straight, arc = HALF - radius - 1, turn * math.pi / 2
    total = 2 * straight + arc
    many = max(2, round(total / 0.4))
    for k in range(many):
        way = (k + 0.5) * total / many
        if way < straight:
            dots.append((1 + way, track, 0.0))
        elif way > straight + arc:
            dots.append((track, 1 + total - way, math.pi / 2))
        else:
            angle = (way - straight) / turn
            dots.append((HALF - radius + turn * math.sin(angle), HALF - radius + turn * math.cos(angle), angle))
    for quarter in range(4):
        c, s = math.cos(quarter * math.pi / 2), math.sin(quarter * math.pi / 2)
        for x, z, angle in dots:
            stitch(x * c + z * s, lift, z * c - x * s, angle + quarter * math.pi / 2, yarn)


def stitch(x, y, z, angle, yarn):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=16, ring_count=10, location=(x, -y - 0.022, z))
    item = bpy.context.object
    item.scale, item.rotation_euler = (0.135, 0.040, 0.040), (0, angle, 0)
    bpy.ops.object.shade_smooth()
    item.data.materials.append(yarn)


def daylight():
    sky((0.97, 0.985, 1), 0.78)
    sun = bpy.data.lights.new("sun", "SUN")
    sun.energy, sun.angle, sun.color = 2.5, 0.5, (1, 0.965, 0.90)
    aim(link("sun", sun), (-2.6, -5.2, 6.4), (0, 0, 0))


def render_patches(folder, size, samples, names):
    for name in names:
        reset()
        patch(*PATCHES[name])
        daylight()
        camera((0, -12, 0), (0, 0, 0), flat=2 * (HALF + MARGIN))
        shoot(f"{folder}/{name}.png", size, size, samples)


def render_knobs(folder, size, samples, names):
    for name in names:
        reset()
        patch(KNOBS[name], "#fffdf6" if name != "ivory" else "#c8321e", 0.74, HALF, 0.42)
        daylight()
        camera((0, -12, 0), (0, 0, 0), flat=2 * (HALF + 0.08))
        shoot(f"{folder}/button-{name}.png", size, size, samples)


# ---- 로고: 솜을 넣은 글자 ----


def strokes(letter):
    for one in letter:
        if one == "이응":
            yield ring(0.94, 0.56, 0.66, 0.54), True
        elif one[-1] == "닫음":
            x0, z0, x1, z1 = one[0][0], one[2][1], one[1][0], one[0][1]
            yield box((x0 + x1) / 2, (z0 + z1) / 2, x1 - x0, z1 - z0, 0.18), True
        else:
            yield bent(one), False


def fused(letter, radius, y, flat_):
    items = [tube(path, radius, None, y, closed, flat_) for path, closed in strokes(letter)]
    bpy.ops.object.select_all(action="DESELECT")
    for item in items:
        item.select_set(True)
    bpy.context.view_layer.objects.active = items[0]
    bpy.ops.object.convert(target="MESH")
    bpy.ops.object.join()
    item = melt(bpy.context.object, 6)
    bpy.context.view_layer.objects.active = item
    bpy.ops.object.convert(target="MESH")
    item = bpy.context.object
    item.data.transform(item.matrix_world)
    item.matrix_world.identity()
    item.data.materials.clear()
    item.data.shade_smooth()
    return item


def fluffy(letter, color, radius, y, flat_, length, density):
    item = fused(letter, radius, y, flat_)
    paint = plush.flat(np.array(linear(color)))
    sheet = (item, None, paint, length, np.array((0, 0, -0.3)), None, True)
    return item, link("nap", strands("nap", [plush.grow(sheet, [], density, 1.1)]))


def render_logo(path, width, samples):
    reset()
    for letter, at, turn in ((MAL, (-2.52, 0, -1.30), -0.07), (RANG, (0.20, 0, -1.46), 0.06)):
        items = [
            *fluffy(letter, "#ffffff", 0.25, 0, 0.95, 0.036, 22000),
            *fluffy(letter, "#ff7f6b", 0.41, 0.34, 0.55, 0.030, 12000),
        ]
        if letter is RANG:
            items.append(place(figure("puppy", "joy", False), (0.94, -0.36, 0.55), size=0.60))
        pivot = turned(items, 0, turn, 0)
        pivot.location = at
    sky((0.98, 0.99, 1), 1.02)
    softbox((-3.4, -7, 7.0), (0, 0, 0), 1000, 3.4, (1, 0.98, 0.95))
    softbox((5, -5, 1.0), (0, 0, 0), 160, 5, (0.88, 0.94, 1))
    camera((0, -12, 1.6), (-0.03, 0, 0.16), flat=6.4)
    shoot(path, width, round(width * 0.66), samples)


if __name__ == "__main__":
    kind, out, *rest = sys.argv[sys.argv.index("--") + 1 :]
    if kind == "logo":
        render_logo(out, int(rest[0]), int(rest[1]))
    elif kind == "knob":
        render_knobs(out, int(rest[0]), int(rest[1]), rest[2:] or list(KNOBS))
    else:
        render_patches(out, int(rest[0]), int(rest[1]), rest[2:] or list(PATCHES))
