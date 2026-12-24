"""봉제 인형 여섯 마리. 천 조각마다 짧은 털을 심고 단추 눈과 실로 수놓은 입을 단다.

머리 가운데가 (0, 0, 0)이고 앞은 -y다. figure()로 만들어 place()로 놓는다.
render_toys.py와 render_icons.py가 함께 쓴다.
"""

import math

import bmesh
import bpy
import numpy as np
from mathutils import Euler, Matrix, Vector
from mathutils.bvhtree import BVHTree

ANIMALS = ["puppy", "cat", "rabbit", "bear", "panda", "chick"]
SIDES = (-1, 1)
#        털, 짙은 털, 밝은 털, 볼
FUR = {
    "puppy": ("#bfe0fb", "#8fbdec", "#fffdf6", "#ffc0cc"),
    "cat": ("#d6c6f7", "#a78fe0", "#fffaff", "#ffbcdc"),
    "rabbit": ("#ffd9e2", "#ffb3c8", "#fffdfd", "#ff9fba"),
    "bear": ("#e8c29c", "#c79a72", "#fff6e8", "#ffb39c"),
    "panda": ("#fffefb", "#5a565e", "#ffffff", "#ffc4bd"),
    "chick": ("#fff3b0", "#ffd77a", "#fffbe0", "#ffbf90"),
}
#        목도리의 두 색
SCARF = {
    "puppy": ("#ef5b49", "#fff4e2"),
    "cat": ("#ffcf4d", "#fff8e6"),
    "rabbit": ("#58bfae", "#f4fffb"),
    "bear": ("#3f8f5c", "#fff1d6"),
    "panda": ("#c9518f", "#ffe3ef"),
    "chick": ("#3b86c8", "#f4fbff"),
}
#       눈의 자리 (x, z)와 크기
EYES = {
    "puppy": (0.43, -0.13, 0.165),
    "cat": (0.44, -0.14, 0.168),
    "rabbit": (0.42, -0.14, 0.162),
    "bear": (0.42, -0.10, 0.150),
    "panda": (0.42, -0.12, 0.146),
    "chick": (0.43, -0.12, 0.160),
}

random = np.random.default_rng(3)
cloths = {}
sheets = []  # 털을 심을 천 조각
trims = []  # 눈, 코, 수놓은 실
trees = []  # 얼굴 장식을 붙일 면


def linear(color):
    values = [int(color[i : i + 2], 16) / 255 for i in (1, 3, 5)]
    return np.array([v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4 for v in values])


def link(name, data, material=None):
    item = bpy.data.objects.new(name, data)
    bpy.context.collection.objects.link(item)
    if material:
        data.materials.append(material)
    return item


# ---- 재질 ----


def cloth(key, color, rough=0.85, sheen=0.5, gleam=0.5, glow=0):
    if key not in cloths:
        material = bpy.data.materials.new(key)
        material.use_nodes = True
        shader = material.node_tree.nodes["Principled BSDF"].inputs
        shader["Base Color"].default_value = (*linear(color), 1)
        shader["Roughness"].default_value = rough
        shader["Sheen Weight"].default_value = sheen
        shader["Specular IOR Level"].default_value = gleam
        shader["Emission Color"].default_value = (*linear(color), 1)
        shader["Emission Strength"].default_value = glow
        cloths[key] = material
    return cloths[key]


def tinted(key):
    """조각마다 칠해 둔 색(tint)을 쓰는 털(fur)과 바탕 천(base)"""
    if key in cloths:
        return cloths[key]
    material = bpy.data.materials.new(key)
    material.use_nodes = True
    tree = material.node_tree
    tint = tree.nodes.new("ShaderNodeAttribute")
    tint.attribute_name = "tint"
    if key == "base":
        shader = tree.nodes["Principled BSDF"].inputs
        shader["Roughness"].default_value = 1
        tree.links.new(tint.outputs["Color"], shader["Base Color"])
    else:
        # 뿌리는 조금 어둡고 끝은 밝아 털이 촘촘해 보인다
        along, depth = tree.nodes.new("ShaderNodeHairInfo"), tree.nodes.new("ShaderNodeMapRange")
        depth.inputs["To Min"].default_value, depth.inputs["To Max"].default_value = 0.90, 1.06
        color = tree.nodes.new("ShaderNodeVectorMath")
        color.operation = "SCALE"
        front, through = tree.nodes.new("ShaderNodeBsdfDiffuse"), tree.nodes.new("ShaderNodeBsdfTranslucent")
        both = tree.nodes.new("ShaderNodeMixShader")
        both.inputs[0].default_value = 0.30
        for a, b in (
            (along.outputs["Intercept"], depth.inputs["Value"]),
            (tint.outputs["Color"], color.inputs[0]),
            (depth.outputs[0], color.inputs["Scale"]),
            (color.outputs[0], front.inputs[0]),
            (color.outputs[0], through.inputs[0]),
            (front.outputs[0], both.inputs[1]),
            (through.outputs[0], both.inputs[2]),
            (both.outputs[0], tree.nodes["Material Output"].inputs[0]),
        ):
            tree.links.new(a, b)
    cloths[key] = material
    return material


# ---- 색칠. p는 점 여러 개의 자리, n은 그 점의 방향 ----


def soft(x):
    x = np.clip(x, 0, 1)
    return x * x * (3 - 2 * x)


def spot(p, x, z, rx, rz, edge=0.2, turn=0):
    """앞에서 본 타원의 안쪽은 1, 바깥은 0"""
    c, s = math.cos(turn), math.sin(turn)
    u, v = p[:, 0] - x, p[:, 2] - z
    far = np.hypot((u * c + v * s) / rx, (v * c - u * s) / rz)
    return soft((1 - far) / edge + 0.5) * (p[:, 1] < 0.15)


def over(color, mask, top):
    return color * (1 - mask[:, None]) + top * mask[:, None]


def flat(color):
    return lambda p, n: np.tile(color, (len(p), 1))


def patched(color, top, *spot_args, facing=-0.3):
    """앞면에만 다른 색을 덧댄 조각"""
    return lambda p, n: over(flat(color)(p, n), spot(p, *spot_args) * (n[:, 1] < facing), top)


# ---- 조각 ----


def shell(at, scale, turn=(0, 0, 0), power=2.0, bend=None):
    """솜을 채운 조각. power가 2보다 크면 네모에 가깝게 통통하다"""
    mesh = bmesh.new()
    bmesh.ops.create_icosphere(mesh, subdivisions=5, radius=1)
    for vert in mesh.verts:
        c = vert.co
        c = c * (abs(c.x) ** power + abs(c.y) ** power + abs(c.z) ** power) ** (-1 / power)
        c = Vector(bend(c)) if bend else c
        vert.co = (c.x * scale[0], c.y * scale[1], c.z * scale[2])
    data = bpy.data.meshes.new("shell")
    mesh.to_mesh(data)
    mesh.free()
    data.shade_smooth()
    place_at = Matrix.Translation(at) @ Euler(turn).to_matrix().to_4x4()
    data.transform(place_at)
    back = np.array(place_at.inverted())
    inside = lambda p: (np.abs((p @ back[:3, :3].T + back[:3, 3]) / scale) ** power).sum(1) < 0.86
    return link("shell", data), inside


def ring(z, rx, ry, thick, ribs=46):
    """목에 두른 뜨개 고리. 코가 만드는 골이 세로로 난다"""
    mesh = bmesh.new()
    around, across = ribs * 8, 28
    rows = []
    for i in range(around):
        a = 2 * math.pi * i / around
        row = []
        for k in range(across):
            b = 2 * math.pi * k / across
            r = thick * (1 + 0.07 * math.cos(a * ribs))
            out = r * math.cos(b) * 0.92
            row.append(mesh.verts.new(((rx + out) * math.cos(a), (ry + out) * math.sin(a), z - 0.07 * math.sin(-a) + r * math.sin(b))))
        rows.append(row)
    for i in range(around):
        a, b = rows[i], rows[(i + 1) % around]
        for k in range(across):
            n = (k + 1) % across
            mesh.faces.new((a[k], b[k], b[n], a[n]))
    bmesh.ops.recalc_face_normals(mesh, faces=mesh.faces)
    data = bpy.data.meshes.new("ring")
    mesh.to_mesh(data)
    mesh.free()
    data.shade_smooth()

    def inside(p):
        angle = np.arctan2(p[:, 1] / ry, p[:, 0] / rx)
        far = np.hypot(np.hypot(p[:, 0] - rx * np.cos(angle), p[:, 1] - ry * np.sin(angle)), p[:, 2] - z + 0.07 * np.sin(-angle))
        return far < thick * 0.86

    return link("ring", data), inside


def sew(piece, paint, length=0.030, comb=(0, 0, -0.35), trim=None, hides=True):
    """조각에 털을 심도록 올려 둔다. comb은 털을 빗은 쪽, trim은 짧게 깎을 곳"""
    sheets.append((*piece, paint, length, np.array(comb), trim, hides))


def shaved(name):
    """눈이 묻히지 않게 둘레의 털을 깎는다"""
    x, z, _ = EYES[name]

    def trim(p):
        keep = np.ones(len(p))
        for s in SIDES:
            keep *= 0.18 + 0.82 * soft((np.hypot(p[:, 0] - s * x, p[:, 2] - z) - 0.15) / 0.14)
        return np.where(p[:, 1] < 0, keep, 1)

    return trim


def short(p):
    """입을 수놓을 자리"""
    return 0.30 + 0.70 * soft((np.hypot(p[:, 0] / 0.22, (p[:, 2] + 0.38) / 0.18) - 0.6) / 0.6)


def lay(*pieces):
    trees.extend(BVHTree.FromObject(item, bpy.context.evaluated_depsgraph_get()) for item, _ in pieces)


def touch(x, z):
    """앞에서 (x, z)를 찔렀을 때 처음 닿는 점과 그 자리의 방향"""
    best = None
    for tree in trees:
        point, normal, _, _ = tree.ray_cast(Vector((x, -6, z)), Vector((0, 1, 0)))
        if point and (best is None or point.y < best[0].y):
            best = (point, normal)
    return best or (Vector((x, -0.3, z)), Vector((0, -1, 0)))


# ---- 얼굴에 다는 것 ----


def knob(at, scale, material, turn=(0, 0, 0)):
    item, _ = shell(at, scale, turn)
    item.data.materials.append(material)
    trims.append(item)
    return item


def button(x, z, r, material, rz=None, flatness=0.62, lift=0.03):
    """단추 눈과 코"""
    point, normal = touch(x, z)
    item = knob((0, 0, 0), (r, r * flatness, rz or r), material)
    turn = (-normal).to_track_quat("Y", "Z").to_matrix().to_4x4()
    item.data.transform(Matrix.Translation(point + normal * (lift + r * flatness * 0.25)) @ turn)


def thread(points, radius, material, lift=0.03, steps=14):
    """점들을 부드럽게 이어 수놓은 실"""
    p = [Vector((*point, 0)) for point in points]
    p = [p[0] * 2 - p[1], *p, p[-1] * 2 - p[-2]]
    path = []
    for a, b, c, d in zip(p, p[1:], p[2:], p[3:]):
        for k in range(steps):
            t = k / steps
            path.append(0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t**2 + (3 * b - a - 3 * c + d) * t**3))
    path.append(p[-2])
    curve = bpy.data.curves.new("thread", "CURVE")
    curve.dimensions, curve.bevel_depth, curve.bevel_resolution, curve.use_fill_caps = "3D", radius, 5, True
    line = curve.splines.new("POLY")
    line.points.add(len(path) - 1)
    for i, (point, at) in enumerate(zip(line.points, path)):
        spot_at, normal = touch(at.x, at.y)
        point.co = (*(spot_at + normal * lift), 1)
        point.radius = min(1, 0.55 + 0.45 * min(i, len(path) - 1 - i) / (len(path) * 0.12))
    trims.append(link("thread", curve, material))


def felt(x, z, rx, rz, material, cut=None, lift=0.035, puff=0.02):
    """오려 붙인 펠트. cut 위쪽은 잘라 웃는 입이나 혀를 만든다"""
    rings, steps = 8, 40
    mesh = bmesh.new()
    rows = []
    for i in range(rings + 1):
        r = i / rings
        row = []
        for k in range(steps if i else 1):
            angle = 2 * math.pi * k / steps
            v = r * math.sin(angle)
            v = min(v, cut) if cut is not None else v
            point, normal = touch(x + r * math.cos(angle) * rx, z + v * rz)
            row.append(mesh.verts.new(point + normal * (lift + puff * math.sqrt(1 - r * r) - (0.04 if i == rings else 0))))
        rows.append(row)
    for k in range(steps):
        n = (k + 1) % steps
        mesh.faces.new((rows[0][0], rows[1][k], rows[1][n]))
        for a, b in zip(rows[1:], rows[2:]):
            mesh.faces.new((a[k], b[k], b[n], a[n]))
    bmesh.ops.recalc_face_normals(mesh, faces=mesh.faces)
    data = bpy.data.meshes.new("felt")
    mesh.to_mesh(data)
    mesh.free()
    data.shade_smooth()
    trims.append(link("felt", data, material))


# ---- 털 ----


def grow(sheet, others, density, thick):
    """조각 위에 고르게 털을 심어 (점, 굵기, 색)으로 돌려준다. 다른 조각에 묻히는 자리는 뺀다"""
    item, _, paint, length, comb, trim, _ = sheet
    data = item.data
    data.calc_loop_triangles()
    verts, normals = np.empty(len(data.vertices) * 3), np.empty(len(data.vertices) * 3)
    data.vertices.foreach_get("co", verts)
    data.vertices.foreach_get("normal", normals)
    verts, normals = verts.reshape(-1, 3), normals.reshape(-1, 3)
    faces = np.empty(len(data.loop_triangles) * 3, dtype=int)
    data.loop_triangles.foreach_get("vertices", faces)
    faces = faces.reshape(-1, 3)

    base = np.ones((len(verts), 4))
    base[:, :3] = paint(verts, normals) * 0.75
    data.color_attributes.new("tint", "FLOAT_COLOR", "POINT").data.foreach_set("color", base.ravel())
    data.materials.append(tinted("base"))

    a, b, c = (verts[faces[:, k]] for k in range(3))
    area = np.linalg.norm(np.cross(b - a, c - a), axis=1)
    pick = random.choice(len(faces), int(area.sum() / 2 * density), p=area / area.sum())
    u, v = np.sqrt(random.random(len(pick))), random.random(len(pick))
    weight = np.stack([1 - u, u * (1 - v), u * v], 1)[:, :, None]
    p, n = (verts[faces[pick]] * weight).sum(1), (normals[faces[pick]] * weight).sum(1)
    n /= np.linalg.norm(n, axis=1)[:, None]
    seen = n[:, 1] < 0.8
    for inside in others:
        seen &= ~inside(p)
    p, n = p[seen], n[seen]
    count = len(p)

    size = length * (0.72 + 0.5 * random.random(count)) * (trim(p) if trim else 1)
    flow = np.zeros((count, 3))  # 결을 조금씩 흩뜨려 천에서 자란 털처럼 보이게 한다
    for wave, amount in ((21, 0.06), (43, 0.10)):
        for k in range(3):
            flow[:, k] += amount * np.sin(p @ (random.normal(size=3) * wave) + random.random() * 6.28)
    way = n + comb * 0.8 + flow * 0.55 + random.normal(size=(count, 3)) * 0.16
    way -= n * np.minimum(0, (way * n).sum(1) - 0.35)[:, None]
    way /= np.linalg.norm(way, axis=1)[:, None]
    droop = comb * 0.9 + flow * 0.35
    points = np.stack([p - n * 0.006 + way * (size * t)[:, None] + droop * (size * t * t * 0.55)[:, None] for t in (0, 0.34, 0.68, 1)], 1)
    tint = np.ones((count, 4))
    tint[:, :3] = np.clip(paint(p, n) * (0.93 + 0.14 * random.random(count))[:, None], 0, 1)
    return points.reshape(-1, 3), np.tile(np.array([0.0036, 0.0033, 0.0026, 0.0012]) * thick, count), tint


# ---- 여섯 마리 ----


def head(name, pose):
    fur, deep, pale, blush = (linear(color) for color in FUR[name])
    ex, ez, er = EYES[name]
    ink = cloth("ink", "#120c14", 0.32, 0, 0.22)
    line, wool = cloth("line", "#3a2430", 0.8), cloth("wool", "#fffaf2", 0.9)
    shine = cloth("shine", "#ffffff", 0.4, 0, 0.5, 1.4)
    throat, tongue = cloth("throat", "#9c2342", 0.9), cloth("tongue", "#ff8398")
    joy, sad = pose == "joy", pose == "sad"
    round_ = lambda c: (c.x * (1 - 0.035 * c.z), c.y, c.z * 1.04)
    down = (0, 0, -0.2)

    def eyes(stitch=line):
        for s in SIDES:
            x = s * ex
            if joy:
                thread([(x + a, ez + b) for a, b in ((-0.165, -0.06), (-0.095, 0.045), (0, 0.085), (0.095, 0.045), (0.165, -0.06))], 0.034, stitch)
                continue
            button(x, ez, er, ink, er * 1.14)
            depth, k = touch(x, ez)[0].y, er / 0.125
            for dx, dz, r in ((-0.040, 0.052, 0.038), (0.044, -0.050, 0.018)):
                knob((x + dx * k, depth - 0.12 * k, ez + dz * k), (r * k, r * 0.4, r * k), shine)
            if sad:
                thread([(x - s * 0.16, ez + 0.32), (x, ez + 0.285), (x + s * 0.14, ez + 0.215)], 0.026, stitch)

    def smile(z, w=0.16, drop=0.075, lick=False):
        if joy:
            felt(0, z - 0.05, w * 1.05, 0.18, throat, 0.25)
            felt(0, z - 0.15, w * 0.62, 0.07, tongue, lift=0.05)
        elif sad:
            thread([(-w * 0.7, z - 0.10), (0, z - 0.02), (w * 0.7, z - 0.10)], 0.021, line)
        else:
            thread([(0, z + drop), (0, z)], 0.018, line)
            thread([(-w, z + 0.015), (-w * 0.53, z - 0.05), (0, z), (w * 0.53, z - 0.05), (w, z + 0.015)], 0.021, line)
            if lick:
                felt(0, z - 0.105, 0.07, 0.09, tongue, 0.4, lift=0.03, puff=0.03)

    def blushed(color, p, x, z, rx=0.20, rz=0.14):
        for s in SIDES:
            color = over(color, spot(p, s * x, z, rx, rz, 1.4) * 0.62, blush)
        return color

    if name == "puppy":
        face, nose = shell((0, 0, 0), (1.0, 0.86, 0.89), power=2.25, bend=round_), shell((0, -0.74, -0.31), (0.40, 0.22, 0.26), power=2.2)
        lay(face, nose)

        def paint(p, n):
            color = flat(fur)(p, n)
            return blushed(over(color, spot(p, ex, ez + 0.05, 0.30, 0.34, 0.2, -0.2), deep), p, 0.66, -0.40)

        sew(face, paint, trim=shaved(name))
        sew(nose, flat(pale), 0.034, down, short)
        for s in SIDES:
            ear = shell((s * 0.82, -0.22, 0.16), (0.22, 0.16, 0.56), (0.10, s * -0.14, s * 0.3), 2.3, lambda c: (c.x * (1.05 - 0.30 * c.z), c.y, c.z))
            sew(ear, flat(deep), comb=(0, 0, -0.7))
        eyes()
        button(0, -0.19, 0.14, ink, 0.10, 0.7, 0.015)
        smile(-0.36, 0.17, lick=True)

    elif name in ("cat", "rabbit"):
        cat = name == "cat"
        face = shell((0, 0, 0), (1.03, 0.86, 0.86) if cat else (0.97, 0.85, 0.86), power=2.2, bend=round_)
        lips = [shell((s * 0.125, -0.78, -0.32), (0.19, 0.14, 0.155)) for s in SIDES]
        lay(face, *lips)

        def paint(p, n):
            color = flat(fur)(p, n)
            if cat:
                for x, z, rz, turn in ((0, 0.62, 0.24, 0), (-0.23, 0.58, 0.19, 0.12), (0.23, 0.58, 0.19, -0.12)):
                    color = over(color, spot(p, x, z, 0.062, rz, 0.35, turn), deep)
                for s in SIDES:
                    for z in (-0.02, -0.20):
                        color = over(color, spot(p, s * 0.94, z, 0.16, 0.045, 0.4, s * -0.15), deep)
            return blushed(color, p, 0.66, -0.40)

        sew(face, paint, trim=shaved(name))
        for lip in lips:
            sew(lip, flat(pale), 0.030, down)
        if cat:
            tip = lambda c: (c.x * max(0.05, (1 - c.z) * 0.62 + 0.08), c.y * max(0.25, (1 - c.z) * 0.5 + 0.1), c.z)
            for s in SIDES:
                ear = shell((s * 0.62, 0, 0.80), (0.36, 0.17, 0.44), (0, s * 0.34, 0), bend=tip)
                sew(ear, patched(fur, (blush + pale) / 2, s * 0.655, 0.80, 0.17, 0.25, 0.3, s * -0.34), 0.045, (0, 0, 0.5), hides=False)
                for a, b in ((-0.27, -0.24), (-0.36, -0.40)):
                    thread([(s * 0.46, a), (s * 0.60, (a + b) / 2 + 0.01), (s * 0.80, b)], 0.011, wool, 0.055)
        else:
            up = (0, 0, 0.4)
            sew(shell((-0.40, 0.02, 0.95), (0.25, 0.15, 0.42), (0, -0.18, 0), 2.2), patched(fur, pale, -0.41, 0.96, 0.135, 0.30, 0.25, 0.18, facing=-0.2), comb=up)
            sew(shell((0.38, 0.03, 0.88), (0.25, 0.15, 0.34), (0, 0.18, 0), 2.2), patched(fur, pale, 0.38, 0.86, 0.12, 0.25, 0.25, -0.18, facing=-0.2), comb=up)
            sew(shell((0.61, -0.10, 1.05), (0.225, 0.13, 0.33), (0, 1.98, 0), 2.2), patched(fur, pale, 0.65, 1.03, 0.21, 0.11, 0.25, -0.40, facing=-0.2), comb=(0.4, 0, -0.2))
            if pose == "idle":
                for s in SIDES:
                    felt(s * 0.043, -0.445, 0.040, 0.062, wool, lift=0.03, puff=0.03)
        eyes()
        button(0, -0.205, 0.085, cloth("rose", "#ff6496", 0.4, 0.2), 0.062, 0.7, 0.02)
        smile(-0.335, 0.16, 0.09)

    elif name in ("bear", "panda"):
        bear = name == "bear"
        face = shell((0, 0, 0), (1.0, 0.86, 0.89), power=2.3, bend=round_)
        nose = shell((0, -0.74, -0.30), (0.36, 0.22, 0.25), power=2.1) if bear else shell((0, -0.76, -0.29), (0.29, 0.16, 0.20), power=2.1)
        lay(face, nose)

        def paint(p, n):
            color = flat(fur)(p, n)
            if not bear:
                for s in SIDES:
                    color = over(color, spot(p, s * 0.44, -0.05, 0.24, 0.305, 0.16, s * 0.55), deep)
            return blushed(color, p, 0.66, -0.40)

        sew(face, paint, trim=shaved(name))
        sew(nose, flat(pale), 0.034, down, short)
        for s in SIDES:
            ear = shell((s * 0.72, 0.05, 0.70), (0.32, 0.19, 0.31), power=2.1)
            sew(ear, patched(fur, pale, s * 0.73, 0.70, 0.17, 0.165, 0.3, facing=-0.4) if bear else flat(deep), comb=(0, 0, 0.2))
        eyes(line if bear else wool)
        button(0, -0.19, 0.15 if bear else 0.115, ink, 0.105 if bear else 0.078, 0.7, 0.015)
        smile(-0.36, 0.15)

    else:
        face = shell((0, 0, 0), (0.98, 0.87, 0.91), power=2.12, bend=round_)
        lay(face)
        sew(face, lambda p, n: blushed(flat(fur)(p, n), p, 0.66, -0.40), trim=shaved(name))
        for x, high, lean in ((-0.15, 0.25, -0.5), (0, 0.32, 0.05), (0.16, 0.24, 0.6)):
            sew(shell((x, 0, 0.98), (0.095, 0.09, high), (0, lean, 0)), flat(fur * 0.6 + deep * 0.4), comb=(0, 0, 0.6))
        eyes()
        beak = cloth("beak", "#ff8a08", 0.8, 0)
        gape = {"idle": 0.17, "joy": 0.30, "sad": 0}[pose]
        knob((0, -0.90, -0.16), (0.235, 0.24, 0.10), beak, (0.24, 0, 0))
        knob((0, -0.86, -0.25 - gape * 0.62), (0.175, 0.19, 0.07), beak, (-0.25 - gape * 0.6, 0, 0))
        if gape:
            felt(0, -0.26 - gape * 0.25, 0.175, 0.06 + gape * 0.30, throat, lift=0.03)
            felt(0, -0.27 - gape * 0.38, 0.10, 0.05 + gape * 0.1, tongue, lift=0.07)


def body(name):
    fur, deep, pale, blush = (linear(color) for color in FUR[name])
    limb = deep if name == "panda" else fur
    belly = fur * 0.4 + pale * 0.6 if name == "chick" else pale
    trunk = shell((0, 0.06, -1.22), (0.60, 0.50, 0.60), power=2.2, bend=lambda c: (c.x * (1 - 0.16 * c.z), c.y, c.z))
    sew(trunk, patched(fur, belly, 0, -1.24, 0.36, 0.40, 0.25, facing=0))
    if name == "chick":
        beak = cloth("beak", "#ff8a08", 0.8, 0)
        for s in SIDES:
            sew(shell((s * 0.66, -0.04, -1.10), (0.17, 0.24, 0.34), (0, s * -0.55, 0)), flat((fur + deep) / 2))
            for x in (-0.13, 0, 0.13):
                knob((s * 0.30 + x, -0.42, -1.80), (0.085, 0.24, 0.07), beak, (0, 0, x * 2.4))
        return

    def sole(s):
        def paint(p, n):
            pads = spot(p, s * 0.40, -1.70, 0.115, 0.10, 0.3)
            for x, z in ((-0.11, -1.545), (0, -1.515), (0.11, -1.545)):
                pads = np.maximum(pads, spot(p, s * 0.40 + x, z, 0.042, 0.048, 0.4))
            return over(flat(limb)(p, n), pads * (n[:, 1] < -0.3), blush if name == "panda" else pale)

        return paint

    for s in SIDES:
        sew(shell((s * 0.60, -0.20, -1.05), (0.19, 0.22, 0.36), (0.45, s * -0.60, 0), 2.2), flat(limb))
        sew(shell((s * 0.37, -0.40, -1.66), (0.25, 0.30, 0.27), (0, 0, s * 0.18), 2.3), sole(s))
    if name == "cat":
        for k in range(9):
            t = k / 8
            sew(shell((0.56 + 0.34 * math.sin(t * 2.3), 0.30, -1.62 + t * 0.95), (0.135, 0.13, 0.17), (0, 0.5 - t * 0.9, 0)), flat(fur if k % 3 else deep))
    elif name == "puppy":
        sew(shell((0.66, 0.28, -1.30), (0.13, 0.13, 0.30), (0, 0.7, 0)), flat(deep))


def scarf(name):
    """줄무늬 목도리. 매듭 하나와 앞으로 늘어진 두 자락"""
    one, two = (linear(color) for color in SCARF[name])
    knit = lambda way: lambda p, n: over(flat(one)(p, n), soft((np.sin(way(p)) - 0.25) / 0.3), two)
    round_ = knit(lambda p: np.arctan2(p[:, 1], p[:, 0]) * 9)
    sew(ring(-0.80, 0.50, 0.46, 0.155), round_, 0.016)
    for x, z, lean, tall in ((0.36, -1.20, -0.16, 0.36), (0.17, -1.13, 0.12, 0.29)):
        tail = shell((x, -0.66, z), (0.135, 0.060, tall), (0.10, lean, 0), 3.2)
        sew(tail, knit(lambda p, x=x: p[:, 2] * 27 + 1.2), 0.016)
        low = z - tall * 0.98
        for k in range(5):
            sew(shell((x - math.sin(lean) * tall + (k - 2) * 0.054, -0.665, low - 0.03), (0.026, 0.026, 0.075), (0.1, lean, 0)), flat(one), 0.012)
    sew(shell((0.27, -0.66, -0.84), (0.135, 0.10, 0.125), (0, 0.3, 0), 2.4), flat(one), 0.016)


def strands(name, tufts):
    """심은 털을 한 덩어리의 가닥 데이터로 묶는다"""
    points, radii, tints = (np.concatenate(column) for column in zip(*tufts))
    fur = bpy.data.hair_curves.new(name)
    fur.add_curves([4] * len(tints))
    fur.points.foreach_set("position", points.ravel())
    radius = fur.attributes.get("radius") or fur.attributes.new("radius", "FLOAT", "POINT")
    radius.data.foreach_set("value", radii)
    fur.attributes.new("tint", "FLOAT_COLOR", "CURVE").data.foreach_set("color", tints.ravel())
    fur.materials.append(tinted("fur"))
    return fur


def figure(name, pose="idle", whole=True, density=30000, thick=1.0, dressed=False):
    """인형 하나를 (몸, 털) 데이터로 만든다. 여러 번 놓아도 데이터는 하나다"""
    sheets.clear()
    trims.clear()
    trees.clear()
    head(name, pose)
    if whole:
        body(name)
    if dressed:
        scarf(name)
    tufts = [
        grow(sheet, [other[1] for other in sheets if other is not sheet and other[6]], density, thick) for sheet in sheets
    ]
    fur = strands(f"{name}-fur", tufts)

    bpy.ops.object.select_all(action="DESELECT")
    for item in trims:
        item.select_set(True)
    bpy.context.view_layer.objects.active = trims[0]
    bpy.ops.object.convert(target="MESH")
    for item in (sheet[0] for sheet in sheets):
        item.select_set(True)
    bpy.context.view_layer.objects.active = sheets[0][0]
    bpy.ops.object.join()
    solid = bpy.context.object
    data = solid.data
    data.use_fake_user = True
    bpy.data.objects.remove(solid, do_unlink=True)
    return data, fur


def place(doll, at=(0, 0, 0), turn=(0, 0, 0), size=1.0):
    pivot = link("doll", None)
    for data in doll:
        link("part", data).parent = pivot
    pivot.location, pivot.rotation_euler, pivot.scale = at, turn, (size,) * 3
    return pivot


def reset():
    cloths.clear()
