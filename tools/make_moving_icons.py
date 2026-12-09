#!/usr/bin/env python3
"""개포6·7 이사 대시보드 PWA 아이콘 생성 — 인라인 트럭 SVG와 맞춘 민트/파스텔 톤."""
from PIL import Image, ImageDraw
import os

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "assets")

MINT_LIGHT = (185, 227, 207)   # #B9E3CF
MINT_DARK = (111, 191, 160)    # #6FBFA0
CREAM = (255, 252, 244)        # #FFFCF4
BOX_CREAM = (250, 240, 219)    # #FAF0DB
MINT = (119, 191, 163)         # #77BFA3
MINT_DEEP = (90, 164, 136)     # #5AA488
MINT_INK = (46, 107, 87)       # #2E6B57
GLASS = (220, 239, 228)        # #DCEFE4
TIRE = (65, 83, 74)            # #41534A
HUB = (244, 237, 221)          # #F4EDDD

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


def draw_truck(img, scale=1.0):
    """100 단위 좌표계로 트럭을 그린다. scale<1 이면 중앙 기준 축소(마스커블 여백)."""
    size = img.size[0]
    u = size / 100.0

    def P(x, y):
        cx, cy = 50.0, 50.0
        x = cx + (x - cx) * scale
        y = cy + (y - cy) * scale
        return (x * u, y * u)

    def R(x0, y0, x1, y1):
        (a, b), (c, d) = P(x0, y0), P(x1, y1)
        return [a, b, c, d]

    layer = Image.new("RGBA", img.size, (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    stroke = max(1, int(u * 1.1))

    # 바닥 그림자
    d.ellipse(R(6, 73.5, 87, 79.5), fill=(46, 107, 87, 38))

    # 뒤에 쌓인 이삿짐 상자
    d.rounded_rectangle(R(6, 58, 19.5, 74), radius=int(u * 1.8), fill=BOX_CREAM + (255,),
                        outline=MINT_INK + (95,), width=stroke)
    d.line([P(6.2, 66), P(19.3, 66)], fill=MINT_INK + (70,), width=stroke)
    d.rounded_rectangle(R(10, 44.5, 19.5, 58), radius=int(u * 1.8), fill=BOX_CREAM + (255,),
                        outline=MINT_INK + (95,), width=stroke)
    d.line([P(10.2, 51), P(19.3, 51)], fill=MINT_INK + (70,), width=stroke)

    # 짐칸
    d.rounded_rectangle(R(20, 33, 62, 74), radius=int(u * 4), fill=CREAM + (255,),
                        outline=MINT_INK + (95,), width=stroke)
    # 민트 스트라이프
    d.rectangle(R(20.6, 58.5, 61.4, 66.5), fill=MINT + (235,))
    # 스트라이프 위 작은 표식
    d.rounded_rectangle(R(36.5, 61.4, 45.5, 63.6), radius=max(1, int(u * 1.1)),
                        fill=(255, 255, 255, 225))

    # 운전석
    cab = [P(62, 40.5), P(75.5, 40.5), P(88, 57.5), P(88, 74), P(62, 74)]
    d.polygon(cab, fill=CREAM + (255,))
    d.line(cab + [cab[0]], fill=MINT_INK + (95,), width=stroke, joint="curve")
    # 창문
    d.rounded_rectangle(R(75, 47.5, 84.5, 57), radius=int(u * 1.7), fill=GLASS + (255,),
                        outline=MINT_DEEP + (140,), width=max(1, stroke - 1))

    # 바퀴
    for cx in (33, 78.5):
        d.ellipse(R(cx - 7.4, 66.6, cx + 7.4, 81.4), fill=TIRE + (255,))
        d.ellipse(R(cx - 3.2, 70.8, cx + 3.2, 77.2), fill=HUB + (255,))

    img.alpha_composite(layer)


def build(size, radius_ratio, content_scale, maskable=False):
    big = bg_gradient(S).convert("RGBA")
    # 부드러운 하이라이트
    hl = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    ImageDraw.Draw(hl).ellipse([-S * 0.25, -S * 0.45, S * 0.95, S * 0.55], fill=(255, 255, 255, 46))
    big.alpha_composite(hl)
    draw_truck(big, scale=content_scale)
    if maskable:
        art = big  # 마스커블은 꽉 찬 배경 유지
    else:
        art = Image.new("RGBA", (S, S), (0, 0, 0, 0))
        art.paste(big, (0, 0), rounded_mask(S, radius_ratio))
    return art.resize((size, size), Image.LANCZOS)


def main():
    os.makedirs(OUT, exist_ok=True)
    jobs = [
        ("moving-icon-192.png", 192, 0.235, 0.98, False),
        ("moving-icon-512.png", 512, 0.235, 0.98, False),
        ("moving-icon-maskable-512.png", 512, 0.5, 0.80, True),
    ]
    for name, size, r, cs, maskable in jobs:
        img = build(size, r, cs, maskable)
        path = os.path.join(OUT, name)
        img.save(path, "PNG", optimize=True)
        print(path, img.size, os.path.getsize(path), "bytes")


if __name__ == "__main__":
    main()
