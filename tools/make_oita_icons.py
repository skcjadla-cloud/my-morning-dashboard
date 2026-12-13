#!/usr/bin/env python3
"""오이타·벳푸 여행 대시보드 PWA 아이콘 생성 — 크림·민트 톤에 종이비행기 모티프."""
from PIL import Image, ImageDraw
import os

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "assets")

MINT_LIGHT = (185, 227, 207)   # #B9E3CF
MINT_DARK = (111, 191, 160)    # #6FBFA0
CREAM = (255, 252, 244)        # #FFFCF4
MINT_INK = (46, 107, 87)       # #2E6B57
PEACH = (233, 181, 138)        # #E9B58A

S = 1024  # 작업 해상도(슈퍼샘플 후 축소)


def bg_gradient(size):
    """대각선 민트 그라데이션 (작게 만들어 확대)."""
    small = Image.new("RGB", (48, 48))
    px = small.load()
    for y in range(48):
        for x in range(48):
            t = ((x / 47) * 0.45 + (y / 47) * 0.55)
            px[x, y] = tuple(
                round(MINT_LIGHT[i] + (MINT_DARK[i] - MINT_LIGHT[i]) * t) for i in range(3)
            )
    return small.resize((size, size), Image.BICUBIC)


def rounded_mask(size, radius_ratio):
    mask = Image.new("L", (size, size), 0)
    d = ImageDraw.Draw(mask)
    r = int(size * radius_ratio)
    d.rounded_rectangle([0, 0, size - 1, size - 1], radius=r, fill=255)
    return mask


def draw_plane(img, scale=1.0):
    """100 단위 좌표계로 종이비행기를 그린다. scale<1 이면 중앙 기준 축소(마스커블 여백)."""
    size = img.size[0]
    u = size / 100.0

    def P(x, y):
        cx, cy = 50.0, 50.0
        x = cx + (x - cx) * scale
        y = cy + (y - cy) * scale
        return (x * u, y * u)

    layer = Image.new("RGBA", img.size, (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    stroke = max(1, int(u * 1.6))

    # 비행 궤적 점선
    for i, (x, y, r) in enumerate([(16, 72, 1.5), (23, 66, 1.9), (30, 60.5, 2.3)]):
        d.ellipse([P(x - r, y - r)[0], P(x - r, y - r)[1], P(x + r, y + r)[0], P(x + r, y + r)[1]],
                  fill=(255, 252, 244, 200))

    # 종이비행기 몸통(위 날개)
    top = [P(84, 22), P(20, 50), P(50, 57), P(84, 22)]
    d.polygon(top, fill=CREAM + (255,))
    d.line(top, fill=MINT_INK + (170,), width=stroke, joint="curve")

    # 아래 접힌 날개
    low = [P(84, 22), P(50, 57), P(45, 80), P(56, 62), P(84, 22)]
    d.polygon(low, fill=(255, 249, 236, 255))
    d.line(low, fill=MINT_INK + (150,), width=stroke, joint="curve")

    # 가운데 접힘선
    d.line([P(50, 57), P(84, 22)], fill=MINT_INK + (120,), width=max(1, stroke - 1))

    # 작은 복숭아색 점(여행지 표시)
    d.ellipse([P(62, 68)[0], P(62, 68)[1], P(68, 74)[0], P(68, 74)[1]], fill=PEACH + (235,))

    img.alpha_composite(layer)


def build(size, radius_ratio, content_scale, maskable=False):
    big = bg_gradient(S).convert("RGBA")
    hl = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    ImageDraw.Draw(hl).ellipse([-S * 0.25, -S * 0.45, S * 0.95, S * 0.55], fill=(255, 255, 255, 46))
    big.alpha_composite(hl)
    draw_plane(big, scale=content_scale)
    if maskable:
        art = big
    else:
        art = Image.new("RGBA", (S, S), (0, 0, 0, 0))
        art.paste(big, (0, 0), rounded_mask(S, radius_ratio))
    return art.resize((size, size), Image.LANCZOS)


def main():
    os.makedirs(OUT, exist_ok=True)
    jobs = [
        ("oita-icon-192.png", 192, 0.235, 0.90, False),
        ("oita-icon-512.png", 512, 0.235, 0.90, False),
        ("oita-icon-maskable-512.png", 512, 0.5, 0.74, True),
    ]
    for name, size, r, cs, maskable in jobs:
        img = build(size, r, cs, maskable)
        path = os.path.join(OUT, name)
        img.save(path, "PNG", optimize=True)
        print(path, img.size, os.path.getsize(path), "bytes")


if __name__ == "__main__":
    main()
