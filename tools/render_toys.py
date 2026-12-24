"""말랑이 인형과 뽑기 기계를 Blender로 그린다. 게임에 나오는 그림은 모두 여기서 시작한다.

  Blender -b -P tools/render_toys.py -- toy   <폴더> <크기> <샘플> <idle|joy|sad> [동물 ...]
  Blender -b -P tools/render_toys.py -- claw  <폴더> <크기> <샘플> [동물 ...]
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
from mathutils import Vector
from mathutils.bvhtree import BVHTree

ANIMALS = ["puppy", "cat", "rabbit", "bear", "panda", "chick"]
FELT, ENAMEL, SOCKET, BULB = "#1b4a63", "#e2391f", "#7d1a10", "#ffd75a"
BUTTONS = {"red": "#e2331f", "yellow": "#ffc21c", "blue": "#2c86ea", "green": "#1fa36b", "ivory": "#f4ecd6"}
#        몸, 짙은 색, 밝은 색, 볼
SKIN = {
    "puppy": ("#2c86ea", "#1550a8", "#dcefff", "#ff86a6"),
    "cat": ("#8350e6", "#4d22a6", "#eadfff", "#ff86c0"),
    "rabbit": ("#ff7aa8", "#d9336f", "#fff0f4", "#ff3f7c"),
    "bear": ("#a8522a", "#6e2d12", "#f3c79a", "#e8542f"),
    "panda": ("#f7f4ea", "#1d2b2a", "#ffffff", "#ff9d8f"),
    "chick": ("#ffc814", "#f07a00", "#fff0b0", "#ff7a2a"),
}
SIDES = (-1, 1)

materials = {}
parts = []
surfaces = []


# ---- 재질과 덩어리 ----


def linear(color):
    values = [int(color[i : i + 2], 16) / 255 for i in (1, 3, 5)]
    return (*(v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4 for v in values), 1)


def vinyl(key, color, rough=0.46, glow=0.30, sheen=0.18, coat=0.10, metal=0):
    """빛이 살짝 스미는 말랑한 고무"""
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


def cone(at, radius, height, turn):
    bpy.ops.mesh.primitive_cone_add(
        vertices=40, radius1=radius, radius2=radius * 0.16, depth=height, location=at, rotation=turn
    )
    bpy.context.object.scale = (1, 0.6, 1)
    return bpy.context.object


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
    parts.append(item)
    return item


# ---- 표면에 인쇄한 얼굴 ----


def printable(item):
    surfaces.append(BVHTree.FromObject(item, bpy.context.evaluated_depsgraph_get()))


def touch(x, z):
    """앞에서 (x, z)를 찔렀을 때 처음 닿는 점과 그 자리의 방향"""
    best = None
    for tree in surfaces:
        point, normal, _, _ = tree.ray_cast(Vector((x, -6, z)), Vector((0, 1, 0)))
        if point and (best is None or point.y < best[0].y):
            best = (point, normal)
    return best or (Vector((x, -0.3, z)), Vector((0, -1, 0)))


def dot(x, z, rx, rz, material, turn=0, puff=0.012, cut=None):
    """몸을 따라 휘는 둥근 무늬. cut 위쪽은 잘라 반쯤 감은 눈이나 웃는 입을 만든다"""
    rings, steps = 9, 48
    mesh = bmesh.new()
    rows = []
    for i in range(rings + 1):
        r = i / rings
        row = []
        for k in range(steps if i else 1):
            angle = 2 * math.pi * k / steps
            u, v = r * math.cos(angle) * rx, r * math.sin(angle)
            v = (min(v, cut) if cut is not None else v) * rz
            point, normal = touch(
                x + u * math.cos(turn) - v * math.sin(turn),
                z + u * math.sin(turn) + v * math.cos(turn),
            )
            lift = 0.005 + puff * math.sqrt(max(0, 1 - r * r)) - (0.02 if i == rings else 0)
            row.append(mesh.verts.new(point + normal * lift))
        rows.append(row)
    for k in range(steps):
        mesh.faces.new((rows[0][0], rows[1][k], rows[1][(k + 1) % steps]))
        for a, b in zip(rows[1:], rows[2:]):
            mesh.faces.new((a[k], b[k], b[(k + 1) % steps], a[(k + 1) % steps]))
    bmesh.ops.recalc_face_normals(mesh, faces=mesh.faces)
    data = bpy.data.meshes.new("dot")
    mesh.to_mesh(data)
    data.shade_smooth()
    parts.append(link("dot", data, material))


def stroke(points, radius, material, taper=True, steps=26):
    """점들을 부드럽게 이어 몸에 붙인 붓선"""
    p = [Vector((*point, 0)) for point in points]
    p = [p[0] * 2 - p[1], *p, p[-1] * 2 - p[-2]]
    path = []
    for a, b, c, d in zip(p, p[1:], p[2:], p[3:]):
        for k in range(steps):
            t = k / steps
            path.append(
                0.5
                * (
                    2 * b
                    + (c - a) * t
                    + (2 * a - 5 * b + 4 * c - d) * t * t
                    + (3 * b - a - 3 * c + d) * t**3
                )
            )
    path.append(p[-2])
    curve = bpy.data.curves.new("stroke", "CURVE")
    curve.dimensions, curve.bevel_depth, curve.bevel_resolution = "3D", radius, 6
    curve.use_fill_caps = True
    line = curve.splines.new("POLY")
    line.points.add(len(path) - 1)
    for i, (point, spot) in enumerate(zip(line.points, path)):
        at, normal = touch(spot.x, spot.y)
        point.co = (*(at + normal * radius * 0.15), 1)
        end = min(i, len(path) - 1 - i) / (len(path) * 0.16)
        point.radius = min(1, 0.35 + 0.65 * end) if taper else 1
    parts.append(link("stroke", curve, material))


# ---- 여섯 마리 ----


def build(name, pose):
    materials.clear()
    surfaces.clear()
    parts.clear()
    skin, dark, light, cheek = SKIN[name]
    body, deep = vinyl("body", skin), vinyl("deep", dark)
    pale, blush = vinyl("pale", light, 0.5), vinyl("blush", cheek, 0.6)
    ink = vinyl("ink", "#17131c", 0.28, 0, 0)
    white, red = vinyl("white", "#ffffff", 0.4, 0.1), vinyl("red", "#ff5470", 0.4)
    throat, rose = vinyl("throat", "#6b1026", 0.5, 0, 0), vinyl("rose", "#ff86c0")
    joy, sad = pose == "joy", pose == "sad"

    def feet(x, y=-0.66, rx=0.24):
        return [ball((s * x, y, 0.13), (rx, 0.26, 0.15)) for s in SIDES]

    def eyes(x, z, r=0.118, shape="dot", material=ink):
        for s in SIDES:
            if joy:
                stroke([(s * x - 0.155, z - 0.05), (s * x, z + 0.095), (s * x + 0.155, z - 0.05)], 0.046, material)
            elif sad:
                stroke([(s * x - 0.14, z + 0.02 - s * 0.05), (s * x, z - 0.05), (s * x + 0.14, z + 0.02 + s * 0.05)], 0.044, material)
            elif shape == "half":
                dot(s * x, z, r * 1.35, r * 1.35, material, cut=0.12)
                stroke([(s * x - r * 1.6, z + 0.02), (s * x, z + 0.034), (s * x + r * 1.6, z + 0.02)], 0.036, material)
            elif shape == "shut":
                stroke([(s * x - 0.145, z + 0.045), (s * x, z - 0.055), (s * x + 0.145, z + 0.045)], 0.046, material)
            else:
                dot(s * x, z, r, r * 1.18, material)

    def mouth(z, w=0.17, tongue=False):
        if joy:
            dot(0, z - 0.05, w * 1.12, 0.15, throat, cut=0.35)
            dot(0, z - 0.125, w * 0.62, 0.055, red, puff=0.02)
        elif sad:
            stroke([(-w * 0.8, z - 0.06), (0, z + 0.03), (w * 0.8, z - 0.06)], 0.034, ink)
        else:
            stroke([(-w, z + 0.045), (-w * 0.52, z - 0.045), (0, z + 0.04), (w * 0.52, z - 0.045), (w, z + 0.045)], 0.034, ink)
            if tongue:
                dot(w * 0.5, z - 0.135, 0.085, 0.115, red, puff=0.04)

    def cheeks(x, z, r=0.11):
        for s in SIDES:
            dot(s * x, z, r * 1.45, r * 0.95, blush, puff=0.006)

    if name == "puppy":
        main = fuse(
            [ball((0, 0, 0.58), (0.98, 0.80, 0.58)), ball((0, -0.01, 0.84), (0.97, 0.82, 0.60)), ball((0, -0.02, 1.08), (0.90, 0.78, 0.60))]
            + feet(0.42, -0.62)
            + [ball((0.92, 0.35, 0.45), (0.14, 0.14, 0.14)), ball((1.04, 0.35, 0.62), (0.12, 0.12, 0.16))],
            body,
        )
        for s in SIDES:
            fuse([ball((s * 0.80, -0.06, 1.42), (0.27, 0.26, 0.18), (0, s * 0.5, 0)), ball((s * 1.02, -0.12, 1.02), (0.20, 0.27, 0.42), (0, s * -0.12, 0))], deep)
        printable(main)
        dot(0.44, 1.02, 0.32, 0.36, deep, -0.25, 0.004)
        printable(fuse([ball((s * 0.16, -0.80, 0.70), (0.28, 0.17, 0.215)) for s in SIDES], pale))
        eyes(0.44, 1.03)
        dot(0, 0.87, 0.165, 0.115, ink, puff=0.06)
        mouth(0.65, tongue=True)
        cheeks(0.74, 0.70)

    elif name == "cat":
        tail = [ball((-0.86 - 0.16 * math.sin(t * 0.55), -0.30 + t * 0.03, 0.18 + t * 0.13), (0.135,) * 3) for t in [k / 3 for k in range(19)]]
        main = fuse(
            [ball((0, 0, 0.52), (1.02, 0.82, 0.54)), ball((0, -0.01, 0.76), (0.96, 0.82, 0.60)), ball((0, -0.02, 1.02), (0.86, 0.78, 0.60))]
            + [cone((s * 0.56, -0.02, 1.60), 0.34, 0.60, (0, s * 0.34, 0)) for s in SIDES]
            + feet(0.36, rx=0.22)
            + tail,
            body,
        )
        printable(main)
        for s in SIDES:
            dot(s * 0.585, 1.55, 0.13, 0.19, blush, s * -0.34, 0.004)
            for z in (0.80, 0.64):
                stroke([(s * 0.92, z + 0.035), (s * 0.74, z)], 0.034, deep)
        for x, top, low in ((-0.20, 1.46, 1.24), (0, 1.52, 1.22), (0.20, 1.46, 1.24)):
            stroke([(x, top), (x * 0.86, (top + low) / 2), (x * 0.8, low)], 0.045, deep)
        eyes(0.40, 0.95, 0.135, "half")
        dot(0, 0.75, 0.10, 0.068, rose, puff=0.035)
        mouth(0.59, 0.16)

    elif name == "rabbit":
        main = fuse(
            [ball((0, 0, 0.56), (0.94, 0.80, 0.58)), ball((0, -0.01, 0.80), (0.91, 0.81, 0.60)), ball((0, -0.02, 1.02), (0.84, 0.78, 0.56))]
            + feet(0.36)
            + [ball((-0.38, 0.04, 1.72), (0.23, 0.17, 0.40), (0, -0.20, 0)), ball((0.38, 0.02, 1.60), (0.22, 0.17, 0.28), (0, 0.22, 0))],
            body,
        )
        fold = fuse([ball((0.62, -0.10, 1.80), (0.25, 0.17, 0.18), (0, 0.5, 0)), ball((0.86, -0.22, 1.56), (0.20, 0.14, 0.30), (0, -0.35, 0))], body)
        printable(main)
        printable(fold)
        dot(-0.395, 1.76, 0.11, 0.25, pale, 0.20, 0.004)
        dot(0.875, 1.55, 0.095, 0.18, pale, 0.32, 0.004)
        eyes(0.50, 0.96, 0.108)
        dot(0, 0.82, 0.095, 0.066, deep, puff=0.035)
        mouth(0.68, 0.145)
        if pose == "idle":
            for s in SIDES:
                dot(s * 0.062, 0.535, 0.058, 0.088, white, puff=0.025)
        cheeks(0.72, 0.70, 0.115)

    elif name == "bear":
        main = fuse(
            [ball((s * 0.22, 0, 0.58), (0.82, 0.82, 0.60)) for s in SIDES]
            + [ball((s * 0.20, -0.02, 1.08), (0.76, 0.80, 0.58)) for s in SIDES]
            + [ball((0, -0.01, 0.84), (1.03, 0.84, 0.70)), ball((0, -0.02, 1.18), (0.80, 0.76, 0.50))]
            + [ball((s * 0.74, -0.02, 1.56), (0.27, 0.18, 0.27)) for s in SIDES]
            + feet(0.46, -0.64, 0.27),
            body,
        )
        printable(main)
        for s in SIDES:
            dot(s * 0.75, 1.58, 0.15, 0.15, pale, 0, 0.004)
            stroke([(s * 0.36, 1.31), (s * 0.49, 1.35), (s * 0.62, 1.31)], 0.052, deep)
        printable(fuse([ball((0, -0.80, 0.72), (0.47, 0.19, 0.31))], pale))
        eyes(0.48, 1.08, 0.10, "shut")
        dot(0, 0.87, 0.19, 0.13, ink, puff=0.06)
        if pose == "idle":
            stroke([(0, 0.76), (0, 0.63)], 0.030, ink, False)
            stroke([(-0.15, 0.60), (0, 0.63), (0.15, 0.60)], 0.034, ink)
        else:
            mouth(0.68)

    elif name == "panda":
        main = fuse([ball((0, 0, 0.62), (1.04, 0.86, 0.63)), ball((0, -0.01, 0.82), (1.0, 0.85, 0.63)), ball((0, -0.02, 1.0), (0.92, 0.82, 0.60))], body)
        for s in SIDES:
            fuse([ball((s * 0.68, -0.02, 1.46), (0.27, 0.20, 0.26))], deep)
            fuse([ball((s * 0.40, -0.72, 0.14), (0.27, 0.27, 0.17))], deep)
            fuse([ball((s * 0.86, -0.42, 0.46), (0.20, 0.24, 0.30), (0.3, s * 0.5, 0))], deep)
        printable(main)
        for s in SIDES:
            dot(s * 0.44, 0.96, 0.24, 0.32, deep, s * 0.62, 0.006)
        if pose == "idle":
            for s in SIDES:
                dot(s * 0.41, 0.98, 0.105, 0.115, white)
                dot(s * 0.395, 0.97, 0.062, 0.068, ink, puff=0.02)
            stroke([(-0.14, 0.60), (0.14, 0.60)], 0.034, ink)
        else:
            eyes(0.42, 0.97, 0.085, material=white)
            mouth(0.62, 0.15)
        dot(0, 0.77, 0.125, 0.082, ink, puff=0.05)
        cheeks(0.70, 0.60, 0.10)

    elif name == "chick":
        main = fuse(
            [
                ball((0, 0, 0.60), (0.94, 0.82, 0.62)),
                ball((0, -0.01, 0.84), (0.89, 0.82, 0.62)),
                ball((0, -0.02, 1.06), (0.78, 0.76, 0.58)),
                ball((0, 0, 1.36), (0.52, 0.50, 0.36)),
                ball((0, 0, 1.58), (0.26, 0.25, 0.22)),
            ]
            + [ball((x, 0, 1.80 + h), (0.075, 0.075, 0.19), (0, x * 2.2, 0)) for x, h in ((-0.12, -0.03), (0.01, 0.05), (0.14, -0.05))]
            + [ball((s * 0.98, -0.10, 0.86), (0.13, 0.22, 0.30), (0, s * 0.75, 0)) for s in SIDES],
            body,
        )
        for s in SIDES:
            fuse([ball((s * 0.30 + x, -0.74, 0.07), (0.10, 0.22, 0.07), (0, 0, x * 2.2)) for x in (-0.13, 0, 0.13)], deep)
        printable(main)
        eyes(0.42, 1.08, 0.112)
        beak = vinyl("beak", "#ff6a00", 0.42)
        dot(0, 0.80, 0.25, 0.21, throat, puff=0)
        dot(0, 0.71, 0.14, 0.09, red, puff=0.02)
        fuse([ball((0, -0.84, 0.98), (0.29, 0.27, 0.10), (0.34, 0, 0))], beak)
        fuse([ball((0, -0.84, 0.585), (0.23, 0.22, 0.085), (-0.34, 0, 0))], beak)
        cheeks(0.64, 0.84, 0.105)

    return list(parts)


def figure(name, pose):
    """옮기고 돌리기 쉽게 한 물체로 굳힌 인형"""
    pieces = build(name, pose)
    graph = bpy.context.evaluated_depsgraph_get()
    solid = []
    for piece in pieces:
        data = bpy.data.meshes.new_from_object(piece.evaluated_get(graph), depsgraph=graph)
        copy = link(name, data)
        copy.matrix_world = piece.matrix_world.copy()
        solid.append(copy)
    for piece in pieces:
        bpy.data.objects.remove(piece, do_unlink=True)
    item = join(solid)
    bpy.ops.object.origin_set(type="ORIGIN_GEOMETRY", center="BOUNDS")
    return item


# ---- 카메라와 빛 ----


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    materials.clear()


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
    sky((1, 0.98, 0.95), 0.62)
    target = (0, 0, 0.8)
    softbox((-2.8, -4.2, 5.0), target, 300, 3.4, (1, 0.97, 0.92))
    softbox((4, -3, 1.4), target, 60, 3.5, (0.86, 0.93, 1))
    softbox((1.2, 3.6, 3.8), target, 120, 2.6, (1, 1, 1))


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


def render_toy(folder, size, samples, pose, names):
    for name in names:
        reset()
        build(name, pose)
        studio()
        camera((0, -9, 1.9), (0, -0.1, 1.02), flat=2.56)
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
    grip = vinyl("grip", ENAMEL, 0.35, 0, 0, 0.4)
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
            toy = figure(name, "joy")
            toy.location = (0, 0, toy.dimensions.z / 2)
            toy.rotation_euler = (0.05, 0, -0.10)
            top, wide = toy.dimensions.z, toy.dimensions.x / 2
            claw_arm(top, wide, 0.90, 0.26)
        studio()
        middle = (top + 1.0) / 2
        camera((0, -9, middle + 0.7), (0, 0, middle), flat=4.45)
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

    inner, outer = rounded(HALF - 0.02, 0.16), rounded(HALF + EDGE, 0.52)
    mesh = bmesh.new()
    loops = [
        [mesh.verts.new((a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, z)) for a, b in zip(inner, outer)]
        for t, z in ((0, -0.25), (0, 0.10), (0.05, 0.17), (0.5, 0.185), (0.95, 0.17), (1, 0.10), (1, -0.25))
    ]
    for a, b in zip(loops, loops[1:]):
        for k in range(len(a)):
            n = (k + 1) % len(a)
            mesh.faces.new((a[k], a[n], b[n], b[k]))
    bmesh.ops.recalc_face_normals(mesh, faces=mesh.faces)
    data = bpy.data.meshes.new("rim")
    mesh.to_mesh(data)
    data.shade_smooth()
    rim = link("rim", data, vinyl("enamel", ENAMEL, 0.30, 0, 0, 0.6))
    rounder = rim.modifiers.new("round", "SUBSURF")
    rounder.levels = rounder.render_levels = 2

    lamp = vinyl("bulb", BULB if mode == "on" else "#8d7a56", 0.18, 0, 0)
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
    """조작판의 누름 단추, 아직 안 연 뽑기 캡슐, 옆으로 이어 붙이는 막"""
    for name, color in BUTTONS.items():
        reset()
        lathe([(1.0, 0), (1.0, 0.10), (0.97, 0.15), (0.90, 0.17), (0.86, 0.15), (0.84, 0.05)], vinyl("ring", "#0e2a37", 0.35, 0, 0, 0.3))
        arc = [(0.80 - 0.10 * (1 - math.cos(t)), 0.42 + 0.10 * math.sin(t)) for t in [math.pi / 2 * k / 8 for k in range(9)]]
        crown = [(0.70 * math.cos(t), 0.52 + 0.07 * math.sin(t)) for t in [math.pi / 2 * k / 12 for k in range(1, 12)]]
        lathe([(0.80, 0), *arc, *crown], vinyl("cap", color, 0.30, 0.12, 0, 0.35))
        studio()
        camera((0, -3.4, 9), (0, 0, 0.26), flat=2.06)
        shoot(f"{folder}/button-{name}.png", size, size, samples)
    for name in ANIMALS:
        reset()
        curve = [math.pi / 2 * k / 24 for k in range(25)]
        low = lathe([(math.cos(t), -math.sin(t)) for t in curve[:-1]], vinyl("low", SKIN[name][0], 0.28, 0.2, 0, 0.5))
        top = lathe([(0.985 * math.cos(t), 0.985 * math.sin(t)) for t in curve[:-1]], vinyl("top", "#f6f1e4", 0.22, 0.35, 0, 0.6))
        seam = lathe([(1.0, -0.07), (1.045, -0.05), (1.045, 0.05), (1.0, 0.07)], vinyl("seam", SKIN[name][1], 0.35, 0.1, 0, 0.3))
        for piece in (low, top, seam):
            piece.location = (0, 0, 1)
            piece.rotation_euler = (0.22, -0.30, 0)
        studio()
        camera((0, -9, 1.9), (0, 0, 1.0), flat=2.16)
        shoot(f"{folder}/capsule-{name}.png", size, size, samples)
    reset()
    curtain(vinyl("velvet", FELT, 0.8, 0, 0.35), 0)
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
    half = 9.6 if wide else 3.5
    faces = [(name, pose) for name in ANIMALS for pose in ("idle", "joy")]
    originals = {face: figure(*face) for face in faces}
    for item in originals.values():
        item.hide_render = True

    velvet = vinyl("velvet", FELT, 0.8, 0, 0.35)
    bpy.ops.mesh.primitive_plane_add(size=90, location=(0, 0, 0))
    bpy.context.object.data.materials.append(velvet)
    curtain(velvet)

    placed, bag = [], []
    for spot in sorted(heap(118 if wide else 46, half, -1.3, 2.6), key=lambda p: p[1]):
        if len(bag) < len(faces):
            bag += random.sample(faces, len(faces))
        beside = {name for at, name in placed if math.dist(at, spot) < 2.4}
        face = next((face for face in bag if face[0] not in beside), bag[0])
        bag.remove(face)
        placed.append((spot, face[0]))
        toy = link("toy", originals[face].data)
        toy.location = spot
        fallen = random.random() < 0.12
        roll = random.choice(SIDES) * random.uniform(1.2, 2.6) if fallen else random.gauss(0, 0.36)
        toy.rotation_euler = (random.uniform(-0.30, 0.12), roll, random.uniform(-0.42, 0.42))

    sky((0.75, 0.95, 0.95), 0.26)
    span = 6 if wide else 3
    softbox((-span * 0.6, -7, 15), (0, 0, 4), 2600 if wide else 2100, 6, (1, 0.90, 0.74))
    softbox((span * 1.2, -10, 5), (0, 0, 4), 520, 7, (0.80, 0.93, 1))
    if wide:
        camera((0, -31, 6.4), (0, 0, 4.9), lens=62)
    else:
        camera((0, -31, 6.6), (0, 0, 4.75), lens=100)
    shoot(path, width, height, samples, clear=False)


if __name__ == "__main__":
    kind, out, *rest = sys.argv[sys.argv.index("--") + 1 :]
    if kind == "toy":
        render_toy(out, int(rest[0]), int(rest[1]), rest[2], rest[3:] or ANIMALS)
    elif kind == "claw":
        render_claw(out, int(rest[0]), int(rest[1]), rest[2:] or [*ANIMALS, "empty"])
    elif kind == "frame":
        render_frame(out, int(rest[0]), int(rest[1]), rest[2])
    elif kind == "pile":
        render_pile(out, int(rest[0]), int(rest[1]), int(rest[2]))
    elif kind == "parts":
        render_parts(out, int(rest[0]), int(rest[1]))
