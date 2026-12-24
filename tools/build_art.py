"""render_toys.py, render_sewn.py, render_icons.py가 그린 큰 그림을 게임에서 쓰는 크기의 WebP와 아이콘으로 줄인다.

  python3 tools/build_art.py <렌더링 폴더>

폴더 안에는 toy/<동물>-<idle|joy|sad>.png, head/<동물>-idle.png, head/puppy-joy.png,
toy/<동물>+-<idle|joy|sad>.png, claw/claw-<동물|동물+|empty>.png, parts/*.png, sewn/*.png, frame-off.png, pile-tall.png, pile-wide.png 이 있어야 한다.

  python3 tools/build_art.py icons <render_icons.py가 그린 폴더>

이 폴더에는 render_sewn.py가 그린 logo.png와 아이콘 그림이 있어야 한다.
"""

import random
import sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter

ROOT = Path(__file__).resolve().parents[1]
ASSETS, PUBLIC = ROOT / "src" / "assets", ROOT / "public"
ANIMALS = ("puppy", "cat", "rabbit", "bear", "panda", "chick")
# 천을 물들일 색. styles.css의 색과 같다
CLOTH = {"cream": "#fff1da", "sky": "#8fd3ec", "coral": "#e4442f", "butter": "#ffd05a", "sea": "#1d5674"}
# 판에 까는 천. plain은 렌더링한 바다색 그대로다
MATS = {
    "puppy": "#263f8c",
    "cat": "#48318a",
    "rabbit": "#8c2b55",
    "bear": "#523322",
    "panda": "#22573a",
    "chick": "#8a4212",
    "gold": "#8d6610",
}
BUTTONS = {"red": "#e4442f", "yellow": "#ffd05a", "blue": "#7dbcf5", "green": "#86d3a4", "ivory": "#fff1da"}


def save(image, name, quality=84):
    path = ASSETS / f"{name}.webp"
    path.parent.mkdir(exist_ok=True)
    image.save(path, quality=quality, method=6)
    print(f"{name}  {image.width}x{image.height}  {path.stat().st_size / 1024:.1f}KB")


def linear(value):
    value = np.asarray(value, float) / 255
    return np.where(value <= 0.04045, value / 12.92, ((value + 0.055) / 1.055) ** 2.4)


def shown(light):
    return 255 * np.where(light <= 0.0031308, light * 12.92, 1.055 * light ** (1 / 2.4) - 0.055)


def dyed(art, color):
    """한가운데 천이 정한 색이 되게 물들인다. 흰 실은 희게 남는다"""
    pixels = np.array(art.convert("RGBA")).astype(float)
    side = len(pixels)
    middle = pixels[int(side * 0.4) : int(side * 0.6), int(side * 0.4) : int(side * 0.6), :3]
    now = linear(middle).reshape(-1, 3).mean(0)
    want = linear([int(color[i : i + 2], 16) for i in (1, 3, 5)])
    pixels[..., :3] = shown(linear(pixels[..., :3]) ** (np.log(want) / np.log(now)))
    return Image.fromarray(pixels.round().astype("uint8"))


def lit(art, power=0.76, warm=False):
    """털이 삼킨 빛을 돌려준다. 눈과 검은 털은 그대로 둔다. warm이면 붉은 곳만 밝힌다"""
    pixels = np.array(art.convert("RGBA")).astype(float)
    light = linear(pixels[..., :3])
    tone = np.maximum((light * (0.2126, 0.7152, 0.0722)).sum(-1, keepdims=True), 0.001)
    share = np.clip((tone - 0.02) / 0.1, 0, 1)
    if warm:
        share = np.clip((light[..., :1] / np.maximum(light[..., 2:], 0.001) - 1.2) / 0.8, 0, 1)
    pixels[..., :3] = shown(np.clip(light * (1 + (tone ** (power - 1) - 1) * share), 0, 1))
    return Image.fromarray(pixels.round().astype("uint8"))


def fit(art, side, fill=0.97):
    """정사각형 칸에 꽉 차게 넣는다"""
    k = side * fill / max(art.size)
    small = art.resize((round(art.width * k), round(art.height * k)), Image.LANCZOS)
    out = Image.new("RGBA", (side, side))
    out.alpha_composite(small, ((side - small.width) // 2, (side - small.height) // 2))
    return out


def seated(art, side):
    """진열판 홈에 놓인 인형 얼굴. 바닥에 닿은 그림자까지 그림에 넣어 화면에서 따로 그리지 않는다"""
    out = Image.new("RGBA", (side, side))
    figure = fit(art, side, 0.93)
    dark = Image.new("RGBA", (side, side), (4, 20, 30, 0))
    dark.putalpha(figure.getchannel("A").point(lambda a: a * 0.6))
    shade = Image.new("RGBA", (side, side), (4, 20, 30, 0))
    shade.paste(dark, (0, round(side * 0.035)))
    out.alpha_composite(shade.filter(ImageFilter.GaussianBlur(side * 0.022)))
    lifted = Image.new("RGBA", (side, side))
    lifted.paste(figure, (0, -round(side * 0.012)))
    out.alpha_composite(lifted)
    return out


def toy(source, name):
    """표정과 목도리만 다르고 몸은 같으므로 한 동물의 그림은 모두 같은 자리에서 자른다"""
    box = None
    for wear, folder in (("", ""), ("+", "scarf-")):
        for pose in ("idle", "joy", "sad"):
            art = lit(Image.open(source / "toy" / f"{name}{wear}-{pose}.png"))
            box = box or [v / art.width for v in art.getchannel("A").point(lambda a: 255 * (a > 8)).getbbox()]
            art = art.crop([round(v * art.width) for v in box])
            height = 520
            art = art.resize((round(art.width * height / art.height), height), Image.LANCZOS)
            save(art, f"{folder}{'body' if pose == 'idle' else pose}/{name}", 66)
        art = lit(Image.open(source / "claw" / f"claw-{name}{wear}.png"))
        save(art.resize((520, 650), Image.LANCZOS), f"{folder}claw/{name}", 70)
    face = lit(Image.open(source / "head" / f"{name}-idle.png"))
    face = face.crop(face.getchannel("A").point(lambda a: 255 * (a > 24)).getbbox())
    for side in (160, 288):
        save(seated(face, side), f"tiles/{name}-{side}", 80)
    art = lit(Image.open(source / "parts" / f"capsule-{name}.png"))
    save(fit(art.crop(art.getbbox()), 400, 1), f"capsule/{name}")


def velvet(source):
    """막 한 줄. 로비의 인형 더미 뒤에 걸린 막과 같은 색으로 맞춘다"""
    row = Image.open(source / "parts" / "curtain.png").convert("RGB").resize((1024, 1), Image.BOX)
    light = linear(np.array(row))
    want = linear([159, 226, 243])
    return Image.fromarray(shown(light ** (np.log(want) / np.log(np.median(light, axis=(0, 1))))).round().astype("uint8"))


def panel(source):
    for name, color in BUTTONS.items():
        art = dyed(Image.open(source / "parts" / f"button-{name}.png"), color)
        save(art.resize((192, 192), Image.LANCZOS), f"button/{name}", 82)
    for name, color in CLOTH.items():
        art = dyed(Image.open(source / "sewn" / f"{name}.png"), color)
        save(art.resize((440, 440), Image.LANCZOS), f"sewn/{name}", 74)
    art = lit(Image.open(source / "claw" / "claw-empty.png"))
    save(art.resize((390, 488), Image.LANCZOS), "claw/empty")
    # 막은 위아래로 똑같으므로 한 줄만 있으면 된다
    save(velvet(source).resize((1024, 8)), "machine/curtain", 90)


def resized(source, file, size, name, quality):
    art = Image.open(source / file)
    art = lit(art, 0.62, warm=True) if file == "frame-off.png" else art.convert("RGB")
    save(art.resize(size, Image.LANCZOS), f"machine/{name}", quality)


def woven(name, x, y):
    """천마다 다른 무늬. 0은 바탕, 1은 도드라진 실"""
    at = lambda v, n: (v * n) % 1 - 0.5
    return {
        "puppy": lambda: at(x + y, 42) < 0,
        "cat": lambda: np.hypot(at(x, 28), at(y + (np.floor(x * 28) % 2) / 56, 28)) < 0.2,
        "rabbit": lambda: (np.floor(x * 36) % 2 + np.floor(y * 36) % 2) / 2,
        "bear": lambda: (np.abs(at(x, 9)) < 0.08) * 0.7 + (np.abs(at(y, 9)) < 0.08) * 0.7,
        "panda": lambda: at(x, 30) < -0.08,
        "chick": lambda: at(y + np.abs(at(x, 13)) / 22, 26) < -0.1,
        "gold": lambda: (np.abs(at(x, 20)) + np.abs(at(y, 20)) < 0.24) * 1.7,
    }[name]()


def mat(source, name):
    """진열판의 바다색 펠트만 다른 천으로 바꾼 판과, 고를 때 보여 줄 작은 조각"""
    side = 1140
    art = lit(Image.open(source / "frame-off.png"), 0.62, warm=True).resize((side, side), Image.LANCZOS)
    alpha = art.getchannel("A")
    art = art.convert("RGB")
    if name != "plain":
        pixels = np.asarray(art).astype(float)
        light = linear(pixels)
        felt = np.clip((pixels[..., 2] - pixels[..., 0] - 18) / 26, 0, 1)
        tone = (light * (0.2126, 0.7152, 0.0722)).sum(-1)
        tone /= np.median(tone[felt > 0.9])
        y, x = np.mgrid[0:side, 0:side] / side
        want = linear([int(MATS[name][i : i + 2], 16) for i in (1, 3, 5)])
        dyed_felt = want * (tone**0.92 * (0.9 + 0.22 * woven(name, x, y)))[..., None]
        light = dyed_felt * felt[..., None] + light * (1 - felt[..., None])
        art = Image.fromarray(shown(np.clip(light, 0, 1)).round().astype("uint8"))
        art.putalpha(alpha)
        save(art, f"mat/{name}", 74)
    cell = side / 7.6
    corner = round(cell * 3.05)
    patch = art.crop((corner, corner, corner + round(cell * 1.5), corner + round(cell * 1.5)))
    save(patch.convert("RGB").resize((128, 128), Image.LANCZOS), f"mat/{name}-patch", 80)


def grain():
    """펠트 매트의 거친 결. 네 변이 이어진다"""
    random.seed(7)
    side = 256
    noise = Image.frombytes("L", (side, side), bytes(random.randrange(256) for _ in range(side * side)))
    wide = Image.new("L", (side * 3, side * 3))
    for x in range(3):
        for y in range(3):
            wide.paste(noise, (x * side, y * side))
    soft = wide.filter(ImageFilter.GaussianBlur(0.9)).crop((side, side, side * 2, side * 2))
    alpha = soft.point(lambda v: max(0, min(255, round((v - 104) * 7))))
    out = Image.new("RGBA", (side, side), (255, 255, 255, 0))
    out.putalpha(alpha.point(lambda v: v // 86 * 127))
    path = ASSETS / "machine" / "grain.webp"
    out.save(path, lossless=True, quality=100, method=6)
    print(f"machine/grain  {path.stat().st_size / 1024:.1f}KB")


def icons(source):
    """브라우저 탭과 홈 화면 아이콘. 홈 화면 것은 기기가 모서리를 깎으므로 바탕을 끝까지 채운다"""
    face = lit(Image.open(source / "head" / "puppy-joy.png"))
    face = face.crop(face.getbbox())
    fit(face, 64, 1).save(PUBLIC / "favicon.png", optimize=True)
    side = 512
    full = velvet(source).convert("RGBA").crop((0, 0, side, 1)).resize((side, side), Image.LANCZOS)
    # 동그랗게 깎는 기기에서도 귀가 남게 가운데 72%에 넣는다
    full.alpha_composite(fit(face, side, 0.72))
    for name, px in (("icon-512", 512), ("icon-192", 192), ("apple-touch-icon", 180)):
        full.convert("RGB").resize((px, px), Image.LANCZOS).save(PUBLIC / f"{name}.png", optimize=True)


def signs(source):
    """로고와 메뉴·자원·아이템 그림"""
    logo = lit(Image.open(source / "logo.png"), 0.7)
    logo = logo.crop(logo.getbbox())
    for width in (640, 960):
        size = (width, round(width * logo.height / logo.width))
        save(logo.resize(size, Image.LANCZOS), f"logo-{width}", 82)
    for path in sorted(source.glob("*.png")):
        if path.stem != "logo":
            art = Image.open(path).convert("RGBA")
            save(fit(art.crop(art.getbbox()), 160, 1), f"icon/{path.stem}", 78)


if __name__ == "__main__":
    if sys.argv[1] == "icons":
        signs(Path(sys.argv[2]))
        sys.exit()
    renders = Path(sys.argv[1])
    with ProcessPoolExecutor(max_workers=6) as pool:
        jobs = [pool.submit(toy, renders, name) for name in ANIMALS]
        jobs += [pool.submit(mat, renders, name) for name in ("plain", *MATS)]
        jobs += [pool.submit(panel, renders), pool.submit(grain), pool.submit(icons, renders)]
        for job in (
            ("frame-off.png", (1140, 1140), "frame-1140", 80),
            ("frame-off.png", (1600, 1600), "frame-1600", 80),
            ("pile-tall.png", (1170, 1800), "pile-tall", 56),
            ("pile-tall.png", (780, 1200), "pile-tall-780", 62),
            ("pile-wide.png", (2200, 1375), "pile-wide", 54),
            ("pile-wide.png", (1440, 900), "pile-wide-1440", 60),
        ):
            jobs.append(pool.submit(resized, renders, *job))
        for job in jobs:
            job.result()
