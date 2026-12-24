"""로고 글자와 메뉴·자원·아이템 그림을 인형과 같은 말랑한 재질로 그린다.

  Blender -b -P tools/render_icons.py -- logo  <파일> <가로> <샘플>
  Blender -b -P tools/render_icons.py -- icons <폴더> <크기> <샘플> [이름 ...]

그다음 tools/build_art.py가 게임에서 쓰는 크기의 WebP로 줄인다.
"""

import math
import os
import sys

import bmesh
import bpy
from mathutils import Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import render_toys as toys
from render_toys import SIDES, ball, camera, figure, fuse, join, lathe, link, reset, rod, shoot, softbox, sky, vinyl

RED, YELLOW, BLUE, GREEN, PINK, VIOLET = "#e2331f", "#ffc21c", "#2c86ea", "#1fa36b", "#ff7aa8", "#8350e6"
IVORY, INK, STEEL, ORANGE = "#fbf3df", "#163544", "#cfd9da", "#ff8a1c"


def skin(color, rough=0.32):
    return vinyl(color, color, rough, 0.16, 0.05, 0.45)


# ---- 덩어리 ----


def plate(points, material, thick=0.34, puff=0.14, y=0, holes=()):
    """앞에서 본 모양(x, z)을 베개처럼 도톰하게 부풀린다"""
    curve = bpy.data.curves.new("plate", "CURVE")
    curve.dimensions, curve.fill_mode = "2D", "BOTH"
    curve.extrude, curve.bevel_depth, curve.bevel_resolution, curve.offset = thick / 2, puff, 7, -puff
    for loop in (points, *holes):
        line = curve.splines.new("POLY")
        line.points.add(len(loop) - 1)
        for point, (x, z) in zip(line.points, loop):
            point.co = (x, z, 0, 1)
        line.use_cyclic_u = True
    item = link("plate", curve, material)
    item.rotation_euler = (math.pi / 2, 0, 0)
    item.location = (0, y, 0)
    return melt(item)


def melt(item, rounds=9):
    """꺾인 곳의 주름을 녹여 이음매 없는 덩어리로 만든다"""
    bpy.ops.object.select_all(action="DESELECT")
    item.select_set(True)
    bpy.context.view_layer.objects.active = item
    bpy.ops.object.convert(target="MESH")
    item = bpy.context.object
    remesh = item.modifiers.new("remesh", "REMESH")
    remesh.mode, remesh.voxel_size, remesh.use_smooth_shade = "VOXEL", 0.018, True
    even = item.modifiers.new("even", "SMOOTH")
    even.factor, even.iterations = 0.6, rounds
    return item


def smooth(points, rounds=3):
    """모서리를 둥글린다"""
    for _ in range(rounds):
        cut = []
        for a, b in zip(points, points[1:] + points[:1]):
            cut += [(a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25), (a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75)]
        points = cut
    return points


def ring(cx, cz, rx, rz=None, steps=72):
    rz = rz or rx
    return [(cx + rx * math.cos(2 * math.pi * k / steps), cz + rz * math.sin(2 * math.pi * k / steps)) for k in range(steps)]


def box(cx, cz, w, h, r, steps=9):
    points = []
    for sx, sz, start in ((1, 1, 0), (-1, 1, 90), (-1, -1, 180), (1, -1, 270)):
        for k in range(steps + 1):
            angle = math.radians(start + 90 * k / steps)
            points.append((cx + sx * (w / 2 - r) + r * math.cos(angle), cz + sz * (h / 2 - r) + r * math.sin(angle)))
    return points


def star(cx, cz, out, deep=0.56, rounds=3):
    return smooth([(cx + (out if k % 2 == 0 else out * deep) * math.sin(math.pi * k / 5), cz + (out if k % 2 == 0 else out * deep) * math.cos(math.pi * k / 5)) for k in range(10)], rounds)


def tube(path, radius, material, y=0, closed=False, flat=1.0):
    """(x, z)를 잇는 통통한 줄"""
    curve = bpy.data.curves.new("tube", "CURVE")
    curve.dimensions, curve.bevel_depth, curve.bevel_resolution = "3D", radius, 10
    curve.use_fill_caps = True
    line = curve.splines.new("POLY")
    line.points.add(len(path) - 1)
    for point, (x, z) in zip(line.points, path):
        point.co = (x, 0, z, 1)
    line.use_cyclic_u, line.use_smooth = closed, True
    item = link("tube", curve, material)
    item.scale = (1, flat, 1)
    item.location = (0, y, 0)
    if closed:
        return item
    ends = [blob((x, y, z), (radius, radius * flat, radius), material) for x, z in (path[0], path[-1])]
    bpy.ops.object.select_all(action="DESELECT")
    item.select_set(True)
    bpy.context.view_layer.objects.active = item
    bpy.ops.object.convert(target="MESH")
    return join([bpy.context.object, *ends])


def blob(at, scale, material, turn=(0, 0, 0)):
    item = ball(at, scale, turn)
    bpy.ops.object.shade_smooth()
    item.data.materials.append(material)
    return item


def turned(items, x=0, y=0, z=0):
    """여러 물체를 한꺼번에 기울인다"""
    pivot = bpy.data.objects.new("pivot", None)
    bpy.context.collection.objects.link(pivot)
    for item in items:
        item.parent = pivot
    pivot.rotation_euler = (x, y, z)
    return pivot


# ---- 아이콘. 모두 가운데가 (0, 0)이고 반지름 1 안에 들어온다 ----


def heart():
    lobes = [ball((s * 0.31, 0, 0.02), (0.47, 0.40, 0.88), (0, s * 0.66, 0)) for s in SIDES]
    fuse(lobes, skin(RED))


def star_():
    plate(star(0, -0.05, 1.12, 0.60), skin(YELLOW), 0.26, 0.26)


def coin():
    plate(ring(0, 0, 0.98), skin(YELLOW), 0.24, 0.10)
    plate(ring(0, 0, 0.78), skin("#f2a70c"), 0.24, 0.04, -0.07)
    plate(star(0, -0.02, 0.56, 0.60), skin("#ffdf6b"), 0.24, 0.10, -0.16)


def home():
    plate(box(0, -0.08, 1.62, 1.70, 0.24), skin(RED), 0.9, 0.12)
    plate(box(0, 0.12, 1.16, 0.92, 0.14), skin("#123a4d", 0.2), 0.2, 0.05, -0.52)
    for x, color in ((-0.32, BLUE), (0.05, YELLOW), (0.36, PINK)):
        blob((x, -0.64, -0.12), (0.25, 0.10, 0.23), skin(color))
    plate(box(0, 0.88, 1.36, 0.26, 0.12), skin(YELLOW), 0.7, 0.08)
    plate(box(0.0, -0.66, 0.9, 0.2, 0.09), skin(IVORY), 0.2, 0.05, -0.54)
    rod((0, -0.62, 0.55), (0, -0.62, 0.30), 0.035, skin(STEEL))


def bag():
    plate(smooth([(-0.80, 0.42), (0.80, 0.42), (0.94, -0.98), (-0.94, -0.98)], 2), skin(PINK), 0.66, 0.16)
    arch = [(0.48 * math.cos(t), 0.38 + 0.54 * math.sin(t)) for t in [math.pi * k / 24 for k in range(25)]]
    tube(arch, 0.085, skin(IVORY), -0.36)
    plate(star(0, -0.28, 0.40, 0.60), skin(YELLOW), 0.2, 0.09, -0.42)


def island():
    grass = lathe([(0.98 * math.cos(t), 0.60 * math.sin(t)) for t in [math.pi / 2 * k / 20 for k in range(20)]], skin(GREEN))
    base = lathe([(0.98, 0.0), (1.02, -0.06), (0.98, -0.16), (0.74, -0.42), (0.5, -0.52)], skin("#c9803f"))
    for item in (grass, base):
        item.location = (0, 0, -0.42)
    rod((0.05, -0.1, 0.0), (0.05, -0.1, 1.04), 0.05, skin(IVORY))
    plate(smooth([(0.06, 1.08), (0.98, 0.76), (0.06, 0.34)], 1), skin(RED), 0.12, 0.06, -0.1)
    blob((-0.52, -0.42, -0.10), (0.24, 0.2, 0.24), skin("#54c98a"))


def friends():
    for name, x, y, turn, size in (("chick", 0.50, 0.7, -0.10, 0.62), ("puppy", -0.34, -0.3, 0.10, 0.70)):
        toy = figure(name, "joy")
        toy.scale = (size, size, size)
        toy.location, toy.rotation_euler = (x, y, -0.04 if name == "puppy" else 0.12), (0, turn, 0)


def book():
    back = plate(box(0, 0, 1.44, 1.84, 0.18), skin(VIOLET), 0.10, 0.08, 0.30)
    pages = plate(box(0.06, 0, 1.30, 1.64, 0.08), skin(IVORY, 0.7), 0.44, 0.03, 0.06)
    front = plate(box(0, 0, 1.44, 1.84, 0.18), skin(VIOLET), 0.10, 0.08, -0.22)
    spine = plate(box(-0.64, 0, 0.22, 1.84, 0.10), skin("#5a2dc0"), 0.5, 0.06, 0.04)
    paw = [blob((0.06, -0.36, -0.14), (0.28, 0.09, 0.23), skin(YELLOW))]
    paw += [blob((0.06 + x, -0.36, z), (0.105, 0.07, 0.13), skin(YELLOW)) for x, z in ((-0.30, 0.14), (-0.10, 0.30), (0.14, 0.30), (0.34, 0.14))]
    turned([back, pages, front, spine, *paw], 0, 0.12, -0.42)


def calendar():
    items = [plate(box(0, -0.06, 1.70, 1.62, 0.22), skin(IVORY, 0.5), 0.40, 0.10)]
    items.append(plate(box(0, 0.58, 1.70, 0.50, 0.20), skin(RED), 0.46, 0.10))
    for x in (-0.44, 0.44):
        items.append(tube([(x, 0.62), (x, 1.0)], 0.09, skin(INK), -0.20))
    items.append(tube([(-0.36, -0.30), (-0.08, -0.56), (0.44, 0.02)], 0.12, skin(GREEN), -0.30, flat=0.7))
    turned(items, 0, 0.06, -0.24)


def ticket():
    w, h, r = 0.98, 0.60, 0.20
    side = [(w - r * math.sin(t), r * math.cos(t)) for t in [math.pi * k / 14 for k in range(15)]]
    points = [(w - 0.1, h), (w, h - 0.1), *side, (w, -h + 0.1), (w - 0.1, -h)]
    points += [(-x, z) for x, z in reversed(points)]
    items = [plate(points, skin(BLUE), 0.20, 0.09)]
    items.append(plate(star(-0.22, -0.02, 0.36, 0.60), skin(YELLOW), 0.16, 0.08, -0.14))
    for z in (-0.36, -0.12, 0.12, 0.36):
        items.append(blob((0.42, -0.17, z), (0.05, 0.05, 0.07), skin(IVORY)))
    turned(items, 0, -0.36, -0.16)


def trophy():
    gold = skin(YELLOW)
    cup = [(0.10, -0.42), (0.30, -0.34), (0.54, -0.06), (0.64, 0.34), (0.66, 0.80), (0.72, 0.88), (0.66, 0.93), (0.58, 0.88), (0.54, 0.6), (0.2, 0.3)]
    lathe(cup, gold)
    lathe([(0.10, -0.40), (0.13, -0.62), (0.34, -0.70), (0.34, -0.74)], gold)
    lathe([(0.50, -0.98), (0.52, -0.94), (0.50, -0.74), (0.44, -0.70)], skin(RED))
    for s in SIDES:
        arc = [(s * (0.60 + 0.36 * math.sin(t)), 0.40 + 0.30 * math.cos(t)) for t in [math.pi * k / 20 for k in range(21)]]
        tube(arc, 0.075, gold)
    plate(star(0, 0.34, 0.30, 0.60), skin(IVORY), 0.10, 0.06, -0.62)


def gear():
    points = []
    for k in range(8):
        for shift, r in ((-15, 0.98), (15, 0.98), (17, 0.70), (28, 0.70)):
            angle = math.radians(45 * k + shift)
            points.append((r * math.sin(angle), r * math.cos(angle)))
    plate(smooth(points, 2), skin("#9fb4bb"), 0.34, 0.12, holes=[ring(0, 0, 0.44)])
    tube(ring(0, 0, 0.40), 0.10, skin("#6f8891"), -0.16, closed=True)


def ask():
    arc = [(0.46 * math.cos(t), 0.40 + 0.44 * math.sin(t)) for t in [math.radians(170 - 220 * k / 26) for k in range(27)]]
    tube([*arc, (0.06, -0.10), (0.0, -0.34)], 0.20, skin(ORANGE))
    blob((0, 0, -0.80), (0.23, 0.23, 0.23), skin(ORANGE))


def target():
    for r, color, y in ((0.98, RED, 0), (0.74, IVORY, -0.09), (0.50, RED, -0.18), (0.24, YELLOW, -0.27)):
        plate(ring(0, 0, r), skin(color), 0.20, 0.07, y)


def gift():
    items = [plate(box(0, -0.30, 1.50, 1.16, 0.14), skin(GREEN), 0.9, 0.08), plate(box(0, 0.34, 1.72, 0.40, 0.14), skin("#28bd7e"), 1.06, 0.08)]
    items += [plate(box(0, -0.30, 0.30, 1.18, 0.06), skin(YELLOW), 1.0, 0.05), plate(box(0, 0.34, 0.32, 0.42, 0.06), skin(YELLOW), 1.16, 0.05)]
    for s in SIDES:
        loop = [(s * (0.34 + 0.30 * math.cos(t)), 0.76 + 0.17 * math.sin(t)) for t in [2 * math.pi * k / 40 for k in range(40)]]
        items.append(tube(loop, 0.10, skin(YELLOW), -0.1, closed=True))
    items.append(blob((0, -0.1, 0.66), (0.15, 0.15, 0.13), skin(YELLOW)))
    turned(items, 0, 0, -0.42)


def crown():
    points = [(-0.80, -0.62), (-0.96, 0.44), (-0.46, 0.02), (0, 0.74), (0.46, 0.02), (0.96, 0.44), (0.80, -0.62)]
    plate(smooth(points, 2), skin(YELLOW), 0.34, 0.12)
    for x, z, color in ((-0.92, 0.50, RED), (0, 0.80, BLUE), (0.92, 0.50, RED)):
        blob((x, 0, z), (0.16, 0.16, 0.16), skin(color))
    plate(box(0, -0.52, 1.60, 0.28, 0.12), skin(RED), 0.42, 0.06, -0.04)


def bulb():
    glass = [(0.70 * math.sin(t), 0.26 - 0.70 * math.cos(t)) for t in [math.radians(38 + 142 * k / 30) for k in range(30)]]
    lathe([(0.30, -0.44), *glass], skin("#ffd23f", 0.18))
    for z in (-0.52, -0.68, -0.84):
        lathe([(0.30, z - 0.07), (0.35, z), (0.30, z + 0.07)], skin(STEEL))
    lathe([(0.24, -0.92), (0.16, -1.0)], skin(INK))
    tube([(-0.20, 0.30), (-0.08, 0.10), (0.08, 0.30), (0.20, 0.10)], 0.05, skin(ORANGE), -0.70)


def shuffle():
    for turn, color in ((0, BLUE), (math.pi, "#ffb11c")):
        c, s = math.cos(turn), math.sin(turn)
        spin = lambda x, z: (x * c - z * s, x * s + z * c)
        arc = [spin(0.66 * math.cos(t), 0.66 * math.sin(t)) for t in [math.radians(168 - 118 * k / 24) for k in range(25)]]
        tube(arc, 0.19, skin(color))
        head = [spin(x, z) for x, z in ((0.10, 0.90), (0.94, 0.76), (0.76, -0.06))]
        plate(smooth(head, 2), skin(color), 0.18, 0.14)


def clock():
    body, items = skin(GREEN), []
    items.append(plate(ring(0, -0.08, 0.86), body, 0.44, 0.14))
    items.append(plate(ring(0, -0.08, 0.64), skin(IVORY, 0.5), 0.2, 0.05, -0.24))
    items.append(tube([(0, 0.30), (0, -0.08), (0.28, -0.24)], 0.075, skin(INK), -0.40))
    for s in SIDES:
        items.append(blob((s * 0.58, 0, 0.72), (0.30, 0.24, 0.20), skin(YELLOW), (0, s * 0.70, 0)))
        items.append(tube([(s * 0.50, -0.70), (s * 0.66, -0.94)], 0.11, skin(INK)))
    turned(items, 0, 0.05, 0)


def hammer():
    items = [rod_((0, 0, -1.02), (0, 0, 0.36), 0.13, skin("#c9803f"))]
    head = lathe([(0.30, -0.62), (0.40, -0.60), (0.42, -0.40), (0.34, -0.36), (0.34, 0.36), (0.42, 0.40), (0.40, 0.60), (0.30, 0.62)], skin(RED))
    head.rotation_euler, head.location = (0, math.pi / 2, 0), (0, 0, 0.50)
    ends = []
    for s in SIDES:
        ends.append(blob((s * 0.60, 0, 0.50), (0.12, 0.40, 0.40), skin(YELLOW)))
    turned([*items, head, *ends], 0, 0.55, -0.30)


def rod_(a, b, radius, material):
    rod(a, b, radius, material)
    return bpy.context.object


def share():
    plate(smooth([(-1.0, 0.16), (0.98, 0.94), (0.36, -0.92), (-0.10, -0.22)], 1), skin(BLUE), 0.16, 0.10)
    plate(smooth([(-0.12, -0.20), (0.80, 0.76), (-0.30, -0.02)], 1), skin("#1a5cb0"), 0.10, 0.04, -0.16)
    plate(smooth([(-0.30, -0.20), (0.06, -0.36), (-0.34, -0.86)], 1), skin("#1a5cb0"), 0.10, 0.06, 0.10)


ICONS = {
    "heart": heart, "star": star_, "coin": coin, "home": home, "bag": bag, "world": island, "friends": friends,
    "book": book, "calendar": calendar, "ticket": ticket, "trophy": trophy, "gear": gear, "help": ask, "target": target,
    "gift": gift, "crown": crown, "bulb": bulb, "shuffle": shuffle, "clock": clock, "hammer": hammer, "share": share,
}


def light():
    sky((1, 0.98, 0.95), 0.72)
    softbox((-2.8, -4.6, 5.0), (0, 0, 0), 330, 3.0, (1, 0.97, 0.92))
    softbox((4, -3.4, 1.0), (0, 0, 0), 80, 3.5, (0.86, 0.93, 1))
    softbox((1.2, 3.6, 3.4), (0, 0, 0), 150, 2.6, (1, 1, 1))


def render_icons(folder, size, samples, names):
    for name in names:
        reset()
        toys.surfaces.clear()
        ICONS[name]()
        light()
        camera((0, -9, 2.5), (0, 0, 0), flat=2.5)
        shoot(f"{folder}/{name}.png", size, size, samples)


# ---- 로고 ----

# 글자마다 획을 (x, z)로 적는다. 칸의 높이는 2.75
MAL = [
    [(0.05, 2.70), (1.12, 2.70), (1.12, 1.62), (0.05, 1.62), "닫음"],
    [(1.72, 2.84), (1.72, 1.52)],
    [(1.72, 2.18), (2.14, 2.18)],
    [(0.22, 1.02), (1.72, 1.02), (1.72, 0.52), (0.22, 0.52), (0.22, 0.02), (1.80, 0.02)],
]
RANG = [
    [(0.02, 2.70), (1.10, 2.70), (1.10, 2.18), (0.02, 2.18), (0.02, 1.66), (1.18, 1.66)],
    [(1.74, 2.84), (1.74, 1.36)],
    [(1.74, 2.12), (2.16, 2.12)],
    "이응",
]


def bent(points, r=0.16):
    """꺾인 곳을 둥글게 돌아가는 길"""
    path = [points[0]]
    for a, b, c in zip(points, points[1:], points[2:]):
        a, b, c = Vector(a), Vector(b), Vector(c)
        start, end = b + (a - b).normalized() * r, b + (c - b).normalized() * r
        for k in range(9):
            t = k / 8
            path.append(tuple(start * (1 - t) ** 2 + b * 2 * t * (1 - t) + end * t * t))
    return [*path, points[-1]]


def letter(strokes, at, turn, front, back, rim):
    items = []
    for one in strokes:
        if one == "이응":
            path, closed = ring(0.94, 0.56, 0.66, 0.54), True
        elif one[-1] == "닫음":
            x0, z0, x1, z1 = one[0][0], one[2][1], one[1][0], one[0][1]
            path, closed = box((x0 + x1) / 2, (z0 + z1) / 2, x1 - x0, z1 - z0, 0.18), True
        else:
            path, closed = bent(one), False
        items.append(tube(path, 0.215, front, 0, closed, 0.9))
        items.append(tube(path, 0.36, back, 0.42, closed, 0.6))
        items.append(tube(path, 0.45, rim, 0.72, closed, 0.5))
        if one == "이응":
            toy = figure("puppy", "joy")
            toy.scale = (0.60, 0.60, 0.60)
            toy.location = (0.94, -0.12, 0.60)
            items.append(toy)
    pivot = turned(items, 0, turn, 0)
    pivot.location = at


def render_logo(path, width, samples):
    reset()
    toys.surfaces.clear()
    front, back, rim = vinyl("front", "#fff6df", 0.26, 0.22, 0.05, 0.6), skin(RED, 0.3), vinyl("rim", "#4a0a06", 0.55, 0, 0, 0)
    letter(MAL, (-2.52, 0, -1.30), -0.07, front, back, rim)
    letter(RANG, (0.20, 0, -1.46), 0.06, front, back, rim)
    sky((1, 0.98, 0.95), 0.62)
    softbox((-3.4, -7, 7.0), (0, 0, 0), 900, 5, (1, 0.97, 0.92))
    softbox((5, -5, 1.0), (0, 0, 0), 180, 5, (0.86, 0.93, 1))
    camera((0, -12, 2.2), (-0.03, 0, 0.22), flat=6.3)
    shoot(path, width, round(width * 0.66), samples)


if __name__ == "__main__":
    kind, out, *rest = sys.argv[sys.argv.index("--") + 1 :]
    if kind == "logo":
        render_logo(out, int(rest[0]), int(rest[1]))
    else:
        render_icons(out, int(rest[0]), int(rest[1]), rest[2:] or list(ICONS))
