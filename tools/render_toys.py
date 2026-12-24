"""뽑기 기계와 그 안의 봉제 인형을 Blender로 그린다. 인형을 만드는 법은 plush.py에 있다.

  Blender -b -P tools/render_toys.py -- toy   <폴더> <크기> <샘플> <idle|joy|sad> [동물 ...]
  Blender -b -P tools/render_toys.py -- head  <폴더> <크기> <샘플> <idle|joy|sad> [동물 ...]
  Blender -b -P tools/render_toys.py -- claw  <폴더> <크기> <샘플> [동물 ...]
    동물 이름 뒤에 +를 붙이면 목도리를 두른 모습을 <동물>+ 이름으로 그린다.
  Blender -b -P tools/render_toys.py -- frame <파일> <크기> <샘플> <on|off>
  Blender -b -P tools/render_toys.py -- pile  <파일> <가로> <세로> <샘플>
  Blender -b -P tools/render_toys.py -- parts <폴더> <크기> <샘플>

그다음 tools/build_art.py가 게임에서 쓰는 크기의 WebP로 줄인다.
"""

import math
import os
import random
import sys

import bmesh
import bpy
import numpy as np
from mathutils import Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import plush
from plush import ANIMALS, SIDES, figure, place, strands

WALL, FELT, RIM, SOCKET, BULB = "#93d3e8", "#2a6886", "#ffb1a3", "#c9412f", "#ffd75a"
#        뽑기 캡슐의 아래쪽과 이음매
CAPSULE = {
    "puppy": ("#2c86ea", "#1550a8"),
    "cat": ("#8350e6", "#4d22a6"),
    "rabbit": ("#ff7aa8", "#d9336f"),
    "bear": ("#a8522a", "#6e2d12"),
    "panda": ("#f7f4ea", "#1d2b2a"),
    "chick": ("#ffc814", "#f07a00"),
}

materials = {}


# ---- 재질과 덩어리 ----


def linear(color):
    values = [int(color[i : i + 2], 16) / 255 for i in (1, 3, 5)]
    return (*(v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4 for v in values), 1)


def vinyl(key, color, rough=0.46, glow=0.30, sheen=0.18, coat=0.10, metal=0):
    """단추, 캡슐, 아이콘에 쓰는 매끈한 플라스틱"""
    if key in materials:
        return materials[key]
    material = bpy.data.materials.new(key)
    material.use_nodes = True
    shader = material.node_tree.nodes["Principled BSDF"].inputs
    shader["Base Color"].default_value = linear(color)
    shader["Roughness"].default_value = rough
    shader["Metallic"].default_value = metal
    shader["Subsurface Weight"].default_value = glow
    shader["Subsurface Radius"].default_value = (0.5, 0.3, 0.25)
    shader["Subsurface Scale"].default_value = 0.22
    shader["Sheen Weight"].default_value = sheen
    shader["Sheen Roughness"].default_value = 0.4
    shader["Coat Weight"].default_value = coat
    shader["Coat Roughness"].default_value = 0.35
    materials[key] = material
    return material


def link(name, data, material=None):
    item = bpy.data.objects.new(name, data)
    bpy.context.collection.objects.link(item)
    if material:
        data.materials.append(material)
    return item


def ball(at, scale, turn=(0, 0, 0)):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=48, ring_count=24, location=at, rotation=turn)
    item = bpy.context.object
    item.scale = scale
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    return item


def join(items):
    bpy.ops.object.select_all(action="DESELECT")
    for item in items:
        item.select_set(True)
    bpy.context.view_layer.objects.active = items[0]
    bpy.ops.object.join()
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    return bpy.context.object


def fuse(items, material):
    """겹쳐 놓은 공들을 이음매 없는 한 덩어리로 만든다"""
    item = join(items)
    remesh = item.modifiers.new("remesh", "REMESH")
    remesh.mode, remesh.voxel_size, remesh.use_smooth_shade = "VOXEL", 0.021, True
    smooth = item.modifiers.new("smooth", "SMOOTH")
    smooth.factor, smooth.iterations = 0.6, 34
    item.data.materials.clear()
    item.data.materials.append(material)
    return item


# ---- 카메라와 빛 ----


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    materials.clear()
    plush.reset()


def aim(item, at, target):
    item.location = at
    item.rotation_euler = (Vector(target) - Vector(at)).to_track_quat("-Z", "Y").to_euler()


def sky(color, strength):
    world = bpy.data.worlds.new("sky")
    world.use_nodes = True
    background = world.node_tree.nodes["Background"].inputs
    background[0].default_value, background[1].default_value = (*color, 1), strength
    bpy.context.scene.world = world


def softbox(at, target, power, size, color):
    lamp = bpy.data.lights.new("softbox", "AREA")
    lamp.energy, lamp.size, lamp.color = power, size, color
    aim(link("softbox", lamp), at, target)


def studio():
    sky((1, 0.985, 0.97), 0.92)
    target = (0, 0, 0.6)
    softbox((-2.6, -5.2, 4.2), target, 560, 3.6, (1, 0.97, 0.92))
    softbox((4, -3, 1.2), target, 70, 3.5, (0.86, 0.93, 1))
    softbox((2.4, 3.2, 3.6), target, 260, 2.2, (1, 0.98, 0.95))
    softbox((-2.6, 3, 2.6), target, 160, 2.0, (0.9, 0.95, 1))


def camera(at, target, lens=85, flat=None):
    lens_data = bpy.data.cameras.new("camera")
    lens_data.lens = lens
    if flat:
        lens_data.type, lens_data.ortho_scale = "ORTHO", flat
    item = link("camera", lens_data)
    aim(item, at, target)
    bpy.context.scene.camera = item


def shoot(path, width, height, samples, clear=True):
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.samples, scene.cycles.use_denoising = samples, True
    cycles = bpy.context.preferences.addons["cycles"].preferences
    cycles.compute_device_type = "METAL"
    cycles.get_devices()
    for device in cycles.devices:
        device.use = True
    scene.cycles.device = "GPU"
    scene.view_settings.view_transform = "Khronos PBR Neutral"
    scene.render.film_transparent = clear
    scene.render.image_settings.color_mode = "RGBA" if clear else "RGB"
    scene.render.resolution_x, scene.render.resolution_y = width, height
    scene.render.filepath = os.path.abspath(path)
    bpy.ops.render.render(write_still=True)


# ---- 장면 ----


def render_toy(folder, size, samples, pose, names, whole=True):
    """온몸(toy)은 화면 곳곳에, 얼굴(head)은 보드의 블록에 쓴다"""
    for name in names:
        reset()
        place(figure(name.rstrip("+"), pose, whole, dressed=name.endswith("+")))
        studio()
        if whole:
            camera((0, -9, 0.3), (0, 0, -0.30), flat=3.7)
        else:
            camera((0, -9, 0.95), (0, 0, 0.21), flat=2.62)
        shoot(f"{folder}/{name}-{pose}.png", size, size, samples)


def rod(a, b, radius, material):
    a, b = Vector(a), Vector(b)
    bpy.ops.mesh.primitive_cylinder_add(
        vertices=40, radius=radius, depth=(b - a).length, location=(a + b) / 2, rotation=(b - a).to_track_quat("Z", "Y").to_euler()
    )
    bpy.ops.object.shade_smooth()
    bpy.context.object.data.materials.append(material)


def claw_arm(top, wide, reach, tip):
    """줄, 뭉치, 손가락 세 개. reach는 손가락이 벌어지는 정도, tip은 손끝 높이"""
    steel = vinyl("steel", "#dfe6e6", 0.18, 0, 0, metal=1)
    grip = vinyl("grip", "#d8392a", 0.35, 0, 0, 0.4)
    rod((0, 0, top + 0.62), (0, 0, top + 6), 0.085, vinyl("cable", "#b9c4c6", 0.5, 0, 0))
    rod((0, 0, top + 0.40), (0, 0, top + 0.92), 0.40, grip)
    rod((0, 0, top + 0.28), (0, 0, top + 0.42), 0.50, steel)
    for degrees in (205, 335, 90):
        x, y = math.cos(math.radians(degrees)), math.sin(math.radians(degrees)) * 0.86
        curve = bpy.data.curves.new("finger", "CURVE")
        curve.dimensions, curve.bevel_depth, curve.bevel_resolution = "3D", 0.085, 6
        curve.use_fill_caps = True
        line = curve.splines.new("BEZIER")
        line.bezier_points.add(3)
        middle = tip + (top - tip) * 0.5
        path = ((0.36, top + 0.33), (wide * 1.12, top * 0.92), (wide * 1.26, middle), (wide * reach, tip))
        for point, (out, z) in zip(line.bezier_points, path):
            point.co = (x * out, y * out, z)
            point.handle_left_type = point.handle_right_type = "AUTO"
        link("finger", curve, steel)
        bpy.ops.mesh.primitive_uv_sphere_add(radius=0.14, location=(x * wide * reach, y * wide * reach, tip))
        bpy.ops.object.shade_smooth()
        bpy.context.object.data.materials.append(grip)


def render_claw(folder, size, samples, names):
    """대표 동물을 들어 올린 집게(동물 이름)와 보드로 내려가는 빈 집게(empty)"""
    for name in names:
        reset()
        if name == "empty":
            top, wide = 1.55, 1.0
            claw_arm(top, wide, 0.98, 0.20)
        else:
            # 집게가 머리를 쥐고 몸은 아래로 늘어진다
            place(figure(name.rstrip("+"), "joy", dressed=name.endswith("+")), (0, 0, 1.86), (0.05, 0, -0.10))
            top, wide = 2.66, 1.04
            claw_arm(top, wide, 0.90, 1.12)
        studio()
        flat, middle = (4.45, 1.28) if name == "empty" else (5.0, 2.15)
        camera((0, -9, middle + 0.7), (0, 0, middle), flat=flat)
        shoot(f"{folder}/claw-{name}.png", size, round(size * 1.25), samples)


CELLS, EDGE = 7, 0.30
HALF = CELLS / 2


def rounded(half, radius, steps=14):
    points = []
    corners = ((1, 1, 0), (-1, 1, 90), (-1, -1, 180), (1, -1, 270))
    for sx, sy, start in corners:
        for k in range(steps + 1):
            angle = math.radians(start + 90 * k / steps)
            points.append((sx * (half - radius) + radius * math.cos(angle), sy * (half - radius) + radius * math.sin(angle)))
    return points


def bulb_at(k):
    """60개 가운데 k번째 전구. 맨 위 가운데에서 시계 방향으로 돈다"""
    middle = HALF + EDGE * 0.52
    side = 2 * middle
    way = ((k + 0.5) * 4 * side / 60 + side / 2) % (4 * side)
    t = way % side - middle
    x, y = ((t, middle), (middle, -t), (-t, -middle), (-middle, t))[int(way // side)]
    corner = middle - 0.30
    if abs(x) > corner and abs(y) > corner:
        dx, dy = abs(x) - corner, abs(y) - corner
        pull = max(dx, dy) / math.hypot(dx, dy)
        x, y = math.copysign(corner + dx * pull, x), math.copysign(corner + dy * pull, y)
    return x, y


def rim_nap(inner, outer, puff, count=170000):
    rng = np.random.default_rng(11)
    after = np.roll(np.arange(len(inner)), -1)
    long = np.linalg.norm(outer[after] - outer, axis=1)
    k, along = rng.choice(len(inner), count, p=long / long.sum()), rng.random((count, 1))
    a, b = inner[k] + (inner[after[k]] - inner[k]) * along, outer[k] + (outer[after[k]] - outer[k]) * along
    t = rng.uniform(0.02, 0.98, count)
    top = np.array([puff(v) for v in t])
    slope = np.array([(puff(min(1, v + 0.01)) - puff(max(0, v - 0.01))) / 0.02 for v in t]) * 0.24
    side = (b - a) / np.linalg.norm(b - a, axis=1)[:, None]
    root = np.column_stack([a + (b - a) * t[:, None], -0.05 + 0.24 * top])
    way = np.column_stack([-side * (slope / EDGE)[:, None], np.ones(count)])
    way /= np.linalg.norm(way, axis=1)[:, None]
    way += rng.normal(size=(count, 3)) * 0.3
    size = 0.028 * (0.7 + 0.5 * rng.random(count))
    points = np.stack([root + way * (size * s)[:, None] for s in (0, 0.34, 0.68, 1)], 1)
    tint = np.ones((count, 4))
    tint[:, :3] = np.clip(np.array(linear(RIM)[:3]) * (0.93 + 0.14 * rng.random(count))[:, None], 0, 1)
    return strands("nap", [(points.reshape(-1, 3), np.tile(np.array([0.0062, 0.0056, 0.0044, 0.0018]), count), tint)])


def render_frame(path, size, samples, mode):
    """인형이 앉는 진열판과, 1초에 하나씩 꺼지는 전구 60개 테두리"""
    reset()
    per = 26
    count = CELLS * per
    mesh = bmesh.new()

    def dent(x, y):
        u, v = (x + HALF) % 1 - 0.5, (y + HALF) % 1 - 0.5
        far = (abs(u / 0.455) ** 3 + abs(v / 0.455) ** 3) ** (1 / 3)
        t = min(1, max(0, (1 - far) / 0.34))
        return -0.20 * t * t * (3 - 2 * t)

    grid = []
    for j in range(count + 1):
        y = -HALF + j / per
        grid.append([mesh.verts.new((-HALF + i / per, y, dent(min(HALF - 1e-6, -HALF + i / per), min(HALF - 1e-6, y)))) for i in range(count + 1)])
    for a, b in zip(grid, grid[1:]):
        for i in range(count):
            mesh.faces.new((a[i], a[i + 1], b[i + 1], b[i]))
    data = bpy.data.meshes.new("tray")
    mesh.to_mesh(data)
    data.shade_smooth()
    link("tray", data, vinyl("felt", FELT, 0.66, 0, 0.2))

    # 솜을 넣고 짧은 털을 입힌 둘레
    inner, outer = rounded(HALF - 0.02, 0.16), rounded(HALF + EDGE - 0.02, 0.52)
    puff = lambda t: (1 - abs(2 * t - 1) ** 2.8) ** (1 / 2.8)
    mesh = bmesh.new()
    loops = [
        [mesh.verts.new((a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, -0.05 + 0.24 * puff(t))) for a, b in zip(inner, outer)]
        for t in (0.5 - 0.5 * math.cos(math.pi * k / 24) for k in range(25))
    ]
    for a, b in zip(loops, loops[1:]):
        for k in range(len(a)):
            n = (k + 1) % len(a)
            mesh.faces.new((a[k], a[n], b[n], b[k]))
    bmesh.ops.recalc_face_normals(mesh, faces=mesh.faces)
    data = bpy.data.meshes.new("rim")
    mesh.to_mesh(data)
    data.shade_smooth()
    link("rim", data, vinyl("rim", RIM, 0.9, 0, 0.4, 0))
    link("nap", rim_nap(np.array(inner), np.array(outer), puff))

    lamp = vinyl("bulb", BULB if mode == "on" else "#c79c66", 0.18, 0, 0)
    if mode == "on":
        shader = lamp.node_tree.nodes["Principled BSDF"].inputs
        shader["Emission Color"].default_value = linear("#ffb52a")
        shader["Emission Strength"].default_value = 1.25
    socket = vinyl("socket", SOCKET, 0.35, 0, 0)
    for k in range(60):
        x, y = bulb_at(k)
        bpy.ops.mesh.primitive_uv_sphere_add(segments=24, ring_count=12, location=(x, y, 0.215), radius=0.088)
        bpy.ops.object.shade_smooth()
        bpy.context.object.data.materials.append(lamp)
        bpy.ops.mesh.primitive_torus_add(location=(x, y, 0.187), major_radius=0.098, minor_radius=0.020)
        bpy.ops.object.shade_smooth()
        bpy.context.object.data.materials.append(socket)

    sky((1, 1, 1), 0.42)
    sun = bpy.data.lights.new("sun", "SUN")
    sun.energy, sun.angle, sun.color = 2.6, 0.6, (1, 0.96, 0.88)
    aim(link("sun", sun), (-2.4, 5.4, 6.2), (0, 0, 0))
    camera((0, 0, 10), (0, 0, 0), flat=2 * (HALF + EDGE))
    shoot(path, size, size, samples)


def heap(count, half, near, far):
    """공으로 보고 쌓는다. 말랑하니 조금은 서로 눌린다"""
    radius, squash = 0.93, 0.86
    spots = [[random.uniform(-half, half), random.uniform(near, far), 1 + k * 0.55 * 46 / count] for k in range(count)]
    for step in range(420):
        for p in spots:
            p[2] -= 0.075 * (1 - step / 560)
            p[0] -= p[0] * 0.0006
        spots.sort(key=lambda p: p[2])
        for i, a in enumerate(spots):
            for b in spots[i + 1 :]:
                dz = b[2] - a[2]
                if dz > 2 * radius:
                    break
                dx, dy = b[0] - a[0], (b[1] - a[1]) / squash
                gap = math.sqrt(dx * dx + dy * dy + dz * dz) + 1e-6
                if gap < 2 * radius:
                    push = (2 * radius - gap) * 0.42 / gap
                    for axis, move in enumerate((dx * push, dy * push * squash, dz * push)):
                        a[axis] -= move
                        b[axis] += move
        for p in spots:
            p[0] = max(-half - 0.6, min(half + 0.6, p[0]))
            p[1] = max(near, min(far, p[1]))
            p[2] = max(radius * 0.9, p[2])
    return spots


PLEAT = math.pi / 1.25


def curtain(velvet, y0=5.2):
    """주름 잡힌 벨벳 막"""
    mesh = bmesh.new()
    low, high = [], []
    for i in range(1441):
        x = PLEAT * (i / 60 - 12)
        y = y0 - 0.34 * abs(math.sin(x * 1.25)) ** 0.7
        low.append(mesh.verts.new((x, y, -1)))
        high.append(mesh.verts.new((x, y, 40)))
    for i in range(1440):
        mesh.faces.new((low[i], low[i + 1], high[i + 1], high[i]))
    data = bpy.data.meshes.new("curtain")
    mesh.to_mesh(data)
    data.shade_smooth()
    link("curtain", data, velvet)


def lathe(profile, material, steps=96):
    """(반지름, 높이) 줄을 한 바퀴 돌려 만든 둥근 물건"""
    mesh = bmesh.new()
    loops = [
        [mesh.verts.new((r * math.cos(2 * math.pi * k / steps), r * math.sin(2 * math.pi * k / steps), z)) for k in range(steps)]
        for r, z in profile
    ]
    for a, b in zip(loops, loops[1:]):
        for k in range(steps):
            n = (k + 1) % steps
            mesh.faces.new((a[k], a[n], b[n], b[k]))
    mesh.faces.new(loops[-1])
    bmesh.ops.recalc_face_normals(mesh, faces=mesh.faces)
    data = bpy.data.meshes.new("lathe")
    mesh.to_mesh(data)
    data.shade_smooth()
    return link("lathe", data, material)


def render_parts(folder, size, samples):
    """아직 안 연 뽑기 캡슐과 옆으로 이어 붙이는 막"""
    for name in ANIMALS:
        reset()
        curve = [math.pi / 2 * k / 24 for k in range(25)]
        low = lathe([(math.cos(t), -math.sin(t)) for t in curve[:-1]], vinyl("low", CAPSULE[name][0], 0.28, 0.2, 0, 0.5))
        top = lathe([(0.985 * math.cos(t), 0.985 * math.sin(t)) for t in curve[:-1]], vinyl("top", "#f6f1e4", 0.22, 0.35, 0, 0.6))
        seam = lathe([(1.0, -0.07), (1.045, -0.05), (1.045, 0.05), (1.0, 0.07)], vinyl("seam", CAPSULE[name][1], 0.35, 0.1, 0, 0.3))
        for piece in (low, top, seam):
            piece.location = (0, 0, 1)
            piece.rotation_euler = (0.22, -0.30, 0)
        studio()
        camera((0, -9, 1.9), (0, 0, 1.0), flat=2.16)
        shoot(f"{folder}/capsule-{name}.png", size, size, samples)
    reset()
    curtain(vinyl("velvet", WALL, 0.8, 0, 0.35), 0)
    sky((0.75, 0.95, 0.95), 0.34)
    sun = bpy.data.lights.new("sun", "SUN")
    sun.energy, sun.angle, sun.color = 2.2, 0.8, (1, 0.93, 0.82)
    aim(link("sun", sun), (-3, -6, 7), (0, 0, 0))
    camera((0, -20, 20), (0, 0, 20), flat=4 * PLEAT)
    shoot(f"{folder}/curtain.png", size * 2, size // 4, samples, clear=False)


def render_pile(path, width, height, samples):
    """기계 안에 가득 쌓인 인형. 로비를 채우는 그림"""
    reset()
    random.seed(23)
    wide = width > height
    half = 9.6 if wide else 5.3
    faces = [(name, pose) for name in ANIMALS for pose in ("idle", "joy")]
    # 멀리서 보는 그림이라 털을 성기고 굵게 심는다
    originals = {face: figure(*face, density=7000, thick=1.5) for face in faces}

    velvet = vinyl("velvet", WALL, 0.8, 0, 0.35)
    bpy.ops.mesh.primitive_plane_add(size=90, location=(0, 0, 0))
    bpy.context.object.data.materials.append(velvet)
    curtain(velvet)

    placed, bag = [], []
    # 집게가 내려오는 자리는 낮게 비워 매달린 인형이 막 앞에 또렷이 보이게 한다
    low, high, away, width_of = (2.6, 6.3, -2.0, 4.4) if wide else (7.6, 11.2, 0.6, 3.6)
    spots = [p for p in heap(118 if wide else 138, half, -1.3, 2.6) if p[2] < low + (high - low) * min(1, abs(p[0] - away) / width_of)]
    for spot in sorted(spots, key=lambda p: p[1]):
        if len(bag) < len(faces):
            bag += random.sample(faces, len(faces))
        beside = {name for at, name in placed if math.dist(at, spot) < 2.4}
        face = next((face for face in bag if face[0] not in beside), bag[0])
        bag.remove(face)
        placed.append((spot, face[0]))
        roll = random.choice(SIDES) * random.uniform(0.7, 1.2) if random.random() < 0.10 else random.gauss(0, 0.26)
        place(originals[face], spot, (random.uniform(-0.22, 0.10), roll, random.uniform(-0.36, 0.36)), 0.98)

    sky((0.97, 0.98, 1), 0.62)
    span = 6 if wide else 3
    softbox((-span * 0.6, -7, 15), (0, 0, 4), 3000 if wide else 2400, 6, (1, 0.92, 0.80))
    softbox((span * 1.2, -10, 5), (0, 0, 4), 520, 7, (0.90, 0.95, 1))
    if wide:
        camera((0, -31, 6.4), (0, 0, 4.9), lens=62)
    else:
        camera((0, -31, 9.2), (0, 0, 7.5), lens=67)
    shoot(path, width, height, samples, clear=False)


if __name__ == "__main__":
    kind, out, *rest = sys.argv[sys.argv.index("--") + 1 :]
    if kind in ("toy", "head"):
        render_toy(out, int(rest[0]), int(rest[1]), rest[2], rest[3:] or ANIMALS, kind == "toy")
    elif kind == "claw":
        render_claw(out, int(rest[0]), int(rest[1]), rest[2:] or [*ANIMALS, "empty"])
    elif kind == "frame":
        render_frame(out, int(rest[0]), int(rest[1]), rest[2])
    elif kind == "pile":
        render_pile(out, int(rest[0]), int(rest[1]), int(rest[2]))
    elif kind == "parts":
        render_parts(out, int(rest[0]), int(rest[1]))
