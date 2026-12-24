"""블록 타일과 로비 그림을 원본 PNG에서 다시 만든다.

실행: python3 tools/build_art.py   (Pillow 필요, 앱 의존성은 아님)
출력: src/assets/tiles/<동물>-{160,288}.webp, src/assets/body/<동물>.webp, src/assets/party-hero{,-960}.webp,
      public/{favicon,icon-192,icon-512,apple-touch-icon}.png
"""

from pathlib import Path

from PIL import Image, ImageChops, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parent.parent / "src" / "assets"
PUBLIC = ROOT.parent.parent / "public"
S = 1152  # 4배로 그려서 줄인다

# 바탕색(위, 아래, 옆면)과 얼굴이 가운데 오도록 하는 배율·중심(원본 512 기준)
ANIMALS = {
    "puppy": (((124, 205, 255), (46, 143, 232), (24, 98, 184)), 0.84, (256, 214)),
    "cat": (((190, 160, 255), (129, 92, 232), (88, 55, 184)), 0.93, (260, 236)),
    "rabbit": (((255, 168, 200), (244, 92, 148), (194, 50, 106)), 1.03, (256, 222)),
    "bear": (((255, 222, 110), (246, 178, 34), (196, 128, 10)), 0.82, (257, 262)),
    "panda": (((136, 226, 170), (44, 178, 112), (18, 128, 76)), 0.86, (256, 264)),
    "chick": (((255, 164, 130), (240, 92, 62), (188, 54, 32)), 1.05, (256, 196)),
}


def gradient(top, bottom):
    ramp = Image.linear_gradient("L").resize((S, S))
    return Image.composite(Image.new("RGB", (S, S), bottom), Image.new("RGB", (S, S), top), ramp)


def rounded(box, radius):
    mask = Image.new("L", (S, S), 0)
    ImageDraw.Draw(mask).rounded_rectangle(box, radius, fill=255)
    return mask


def tile(name):
    (top, bottom, side), scale, (cx, cy) = ANIMALS[name]
    pad, lip, radius = 28, 74, 318
    face_box = (pad, pad, S - pad, S - pad - lip)
    body = rounded((pad, pad + 24, S - pad, S - pad), radius)
    face = rounded(face_box, radius)
    out = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    out.paste(Image.new("RGB", (S, S), side), (0, 0), body)
    out.paste(gradient(top, bottom), (0, 0), face)

    # 윗면 가장자리의 얇은 빛. 얼굴 위에는 광택을 얹지 않아 선이 흐려지지 않는다
    inner = rounded((pad + 20, pad + 30, S - pad - 20, S - pad - lip + 18), radius - 20)
    rim = ImageChops.subtract(face, inner)
    fade = Image.linear_gradient("L").transpose(Image.FLIP_TOP_BOTTOM).resize((S, S))
    rim = ImageChops.multiply(rim, fade).point(lambda v: int(v * 0.8))
    out.paste(Image.new("RGB", (S, S), (255, 255, 255)), (0, 0), rim)

    art = Image.open(ROOT / f"{name}.png").convert("RGBA")
    if name in ("puppy", "cat", "rabbit"):
        art = drop_floor_shadow(art, 440)
    size = round(S * scale * 1.04)
    art = art.resize((size, size), Image.LANCZOS)
    k = size / 512
    at = (round(S / 2 - cx * k), round((S - lip) / 2 - cy * k) + 10)
    layer = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    layer.paste(art, at, art)
    clip = ImageChops.multiply(layer.getchannel("A"), face)

    shade = ImageChops.offset(clip, 0, 26).filter(ImageFilter.GaussianBlur(26))
    shade = ImageChops.multiply(shade, face).point(lambda v: int(v * 0.34))
    out.paste(Image.new("RGB", (S, S), side), (0, 0), shade)
    layer.putalpha(clip)
    out.alpha_composite(layer)

    for px in (160, 288):
        small = out.resize((px, px), Image.LANCZOS)
        small.save(ROOT / "tiles" / f"{name}-{px}.webp", quality=90, method=6)
    return out


def drop_floor_shadow(art, top, gaps=False):
    """발밑 분홍 그림자를 지운다. 바깥 투명 영역에서 번져 들어가므로 외곽선 안쪽은 건드리지 않는다."""
    px = art.load()
    w, h = art.size

    def pink(x, y):
        r, g, b, a = px[x, y]
        return a > 0 and (a < 200 or (r > 236 and g < 226 and r - b > 34))

    def paper(x, y):
        """다리 사이에 갇힌 흰 바탕."""
        r, g, b, a = px[x, y]
        return gaps and a > 0 and min(r, g, b) > 200

    queue = [
        (x, y)
        for y in range(top, h)
        for x in range(w)
        if pink(x, y)
        and any(
            not (0 <= x + dx < w and 0 <= y + dy < h) or px[x + dx, y + dy][3] < 12
            for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1))
        )
    ]
    seen = set(queue)
    while queue:
        x, y = queue.pop()
        for nx, ny in ((x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)):
            if not (0 <= nx < w and top - 70 <= ny < h) or (nx, ny) in seen:
                continue
            if (ny >= top and pink(nx, ny)) or paper(nx, ny):
                seen.add((nx, ny))
                queue.append((nx, ny))
    for x, y in seen:
        px[x, y] = (0, 0, 0, 0)

    # 그림자 테두리에 남은 부스러기 제거
    left = {(x, y) for y in range(top, h) for x in range(w) if px[x, y][3] > 0}
    while left:
        blob, stack, rooted = [], [left.pop()], False
        while stack:
            x, y = stack.pop()
            blob.append((x, y))
            rooted = rooted or y == top
            for near in ((x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)):
                if near in left:
                    left.discard(near)
                    stack.append(near)
        if not rooted and len(blob) < 1000:
            for x, y in blob:
                px[x, y] = (0, 0, 0, 0)
    if gaps:
        return art

    # 발에 붙은 실 같은 테두리: 5px보다 가는 곳만 지운다
    solid = art.getchannel("A").point(lambda v: 255 if v > 0 else 0)
    thick = solid.filter(ImageFilter.MinFilter(5)).filter(ImageFilter.MaxFilter(5))
    keep = Image.new("L", art.size, 255)
    keep.paste(thick.crop((0, top + 14, w, h)), (0, top + 14))
    art.putalpha(ImageChops.multiply(art.getchannel("A"), keep))
    return art


def enlarge(art, height):
    """원본(512px)보다 크게 보이는 자리에서 선이 흐려지지 않게 키우고 다듬는다."""
    k = height / art.height
    big = art.resize((round(art.width * k), height), Image.LANCZOS)
    return big.filter(ImageFilter.UnsharpMask(1.6, 70, 2))


def body(name):
    """게임 중 응원하는 동물과 결과 화면의 전신 그림. 여백과 바닥 그림자를 덜어낸다."""
    art = Image.open(ROOT / f"{name}.png").convert("RGBA")
    if name in ("puppy", "cat", "rabbit"):
        art = drop_floor_shadow(art, 440)
    enlarge(art.crop(art.getbbox()), 720).save(ROOT / "body" / f"{name}.webp", quality=84, method=6)


def hero():
    """단체 그림의 잘린 바닥 그림자를 지우고 여백을 덜어낸 뒤 고해상도 화면용으로 키운다."""
    art = drop_floor_shadow(Image.open(ROOT / "party.png").convert("RGBA"), 670, gaps=True)
    art = art.crop(art.getbbox())
    enlarge(art, round(art.height * 1.5)).save(ROOT / "party-hero.webp", quality=80, method=6)
    phone = art.resize((960, round(art.height * 960 / art.width)), Image.LANCZOS)
    phone.save(ROOT / "party-hero-960.webp", quality=80, method=6)


def icons():
    """브라우저 탭과 홈 화면 아이콘. 홈 화면 것은 기기가 모서리를 깎으므로 바탕을 끝까지 채운다."""
    face = tile("puppy")
    for name, px in (("favicon", 64), ("icon-192", 192)):
        face.resize((px, px), Image.LANCZOS).save(PUBLIC / f"{name}.png", optimize=True)

    # 동그랗게 깎는 기기에서도 얼굴과 발이 남게 가운데 70%에 넣는다
    (top, bottom, _), _, _ = ANIMALS["puppy"]
    art = drop_floor_shadow(Image.open(ROOT / "puppy.png").convert("RGBA"), 440)
    art = art.crop(art.getbbox())
    art = art.resize((round(art.width * S * 0.7 / art.height), round(S * 0.7)), Image.LANCZOS)
    full = gradient(top, bottom).convert("RGBA")
    full.alpha_composite(art, ((S - art.width) // 2, (S - art.height) // 2))
    for name, px in (("apple-touch-icon", 180), ("icon-512", 512)):
        full.convert("RGB").resize((px, px), Image.LANCZOS).save(
            PUBLIC / f"{name}.png", optimize=True
        )


if __name__ == "__main__":
    for folder in ("tiles", "body"):
        (ROOT / folder).mkdir(exist_ok=True)
    for animal in ANIMALS:
        tile(animal)
        body(animal)
    hero()
    icons()
    for f in sorted([*ROOT.glob("*/*.webp"), *ROOT.glob("party-hero*.webp"), *PUBLIC.glob("*.png")]):
        print(f.name, Image.open(f).size, f"{f.stat().st_size / 1024:.1f}KB")
