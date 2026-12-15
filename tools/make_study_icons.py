#!/usr/bin/env python3
"""겨울방학 공부 대시보드 PWA 아이콘 생성 — 밝은 파스텔 핑크 톤에 몽글이 얼굴 + 별."""
from PIL import Image, ImageDraw
import os

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "assets")

BG_TOP = (255, 244, 248)     # #FFF4F8 (페이지 배경색과 같게)
BG_BOT = (255, 207, 224)     # #FFCFE0
FACE_LIGHT = (255, 253, 249)  # #FFFDF9
FACE_DARK = (255, 224, 198)   # #FFE0C6
BLUSH = (255, 185, 209)       # #FFB9D1
INK = (91, 67, 64)            # #5B4340
STAR = (255, 214, 115)        # #FFD673
STAR_D = (240, 178, 44)       # #F0B22C

S = 1024  # 작업 해상도(슈퍼샘플 후 축소)


def bg_gradient(size):
    """위에서 아래로 연한 핑크 그라데이션."""
    small = Image.new("RGB", (8, 64))
    px = small.load()
    for y in range(64):
        t = y / 63.0
        px_col = tuple(round(BG_TOP[i] + (BG_BOT[i] - BG_TOP[i]) * t) for i in range(3))
        for x in range(8):
            px[x, y] = px_col
    return small.resize((size, size), Image.BICUBIC)


def rounded_mask(size, radius_ratio):
    mask = Image.new("L", (size, size), 0)
    ImageDraw.Draw(mask).rounded_rectangle([0, 0, size - 1, size - 1], radius=int(size * radius_ratio), fill=255)
    return mask


def radial(draw, box, light, dark, steps=26):
    """타원 안쪽이 밝고 가장자리가 어두운 부드러운 면."""
    x0, y0, x1, y1 = box
    cx, cy = (x0 + x1) / 2.0, (y0 + y1) / 2.0
    for i in range(steps, 0, -1):
        t = i / float(steps)
        col = tuple(round(light[k] + (dark[k] - light[k]) * t) for k in range(3))
        draw.ellipse(
            [cx - (cx - x0) * t, cy - (cy - y0) * t, cx + (x1 - cx) * t, cy + (y1 - cy) * t],
            fill=col
        )


def star_points(cx, cy, r):
    """5꼭짓점 별 좌표."""
    import math
    pts = []
    for i in range(10):
        ang = math.radians(-90 + i * 36)
        rr = r if i % 2 == 0 else r * 0.44
        pts.append((cx + rr * math.cos(ang), cy + rr * math.sin(ang)))
    return pts


def draw_manggeul(img, scale=1.0):
    """100 단위 좌표계로 몽글이 얼굴을 그린다."""
    size = img.size[0]
    u = size / 100.0

    def P(x, y):
        cx, cy = 50.0, 50.0
        return ((cx + (x - cx) * scale) * u, (cy + (y - cy) * scale) * u)

    layer = Image.new("RGBA", img.size, (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)

    # 귀
    for ex in (31.0, 69.0):
        d.ellipse([P(ex - 10.5, 15.0)[0], P(ex - 10.5, 15.0)[1],
                   P(ex + 10.5, 37.5)[0], P(ex + 10.5, 37.5)[1]], fill=FACE_LIGHT + (255,))
        d.ellipse([P(ex - 5, 19)[0], P(ex - 5, 19)[1], P(ex + 5, 32)[0], P(ex + 5, 32)[1]],
                  fill=BLUSH + (255,))

    # 얼굴
    radial(d, [P(17, 23)[0], P(17, 23)[1], P(83, 86)[0], P(83, 86)[1]], FACE_LIGHT, FACE_DARK)

    # 볼
    for bx in (31.5, 68.5):
        d.ellipse([P(bx - 6.6, 58.5)[0], P(bx - 6.6, 58.5)[1],
                   P(bx + 6.6, 64.5)[0], P(bx + 6.6, 64.5)[1]], fill=BLUSH + (205,))

    # 눈 (반짝이는 눈)
    for ex in (41.0, 59.0):
        d.ellipse([P(ex - 4.3, 48.0)[0], P(ex - 4.3, 48.0)[1],
                   P(ex + 4.3, 57.0)[0], P(ex + 4.3, 57.0)[1]], fill=INK + (255,))
        d.ellipse([P(ex + 0.2, 49.2)[0], P(ex + 0.2, 49.2)[1],
                   P(ex + 3.0, 52.0)[0], P(ex + 3.0, 52.0)[1]], fill=(255, 255, 255, 255))

    # 코
    d.ellipse([P(48.5, 58.5)[0], P(48.5, 58.5)[1], P(51.5, 61.0)[0], P(51.5, 61.0)[1]],
              fill=(247, 155, 182, 255))

    # 입 (작게 웃는 ω)
    w = max(2, int(u * 0.9))
    d.arc([P(44, 62)[0], P(44, 62)[1], P(56, 69)[0], P(56, 69)[1]], 20, 160, fill=(189, 138, 151, 255), width=w)

    img.alpha_composite(layer)


def draw_star(img, cx, cy, r):
    u = img.size[0] / 100.0
    d = ImageDraw.Draw(img)
    pts = [(x * u, y * u) for x, y in star_points(cx, cy, r)]
    d.polygon(pts, fill=STAR + (255,))
    inner = [(cx + (x - cx) * 0.34, cy + (y - cy) * 0.34) for x, y in pts]
    d.polygon([(x * u, y * u) for x, y in inner], fill=STAR_D + (255,))


def build(size, radius_ratio, content_scale, maskable=False, star=True):
    big = bg_gradient(S).convert("RGBA")
    hl = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    ImageDraw.Draw(hl).ellipse([-S * 0.28, -S * 0.5, S * 0.9, S * 0.5], fill=(255, 255, 255, 54))
    big.alpha_composite(hl)
    draw_manggeul(big, scale=content_scale)
    if star:
        draw_star(big, 79.0, 20.0, 8.0)
    if maskable:
        art = big
    else:
        art = Image.new("RGBA", (S, S), (0, 0, 0, 0))
        art.paste(big, (0, 0), rounded_mask(S, radius_ratio))
    return art.resize((size, size), Image.LANCZOS)


def main():
    os.makedirs(OUT, exist_ok=True)
    jobs = [
        ("study-icon-180.png", 180, 0.235, 0.88, False),
        ("study-icon-192.png", 192, 0.235, 0.88, False),
        ("study-icon-512.png", 512, 0.235, 0.88, False),
        ("study-icon-maskable-512.png", 512, 0.5, 0.72, True),
    ]
    for name, size, r, cs, maskable in jobs:
        img = build(size, r, cs, maskable)
        path = os.path.join(OUT, name)
        img.save(path, "PNG", optimize=True)
        print(path, img.size, os.path.getsize(path), "bytes")


if __name__ == "__main__":
    main()
