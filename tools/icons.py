# 달숨 아이콘 만들기: 흑칠 바탕 + 실제 달 지도로 그린 달 + 하루 세 번(아침·낮·밤)을 뜻하는 자개 빛 호와 점 셋
# 쓰는 법: python3 tools/icons.py web/icons ios/icons android/res   (Pillow 와 numpy 가 필요하다)
# 달 지도(web/img/moon.webp)는 tools/render/moonmap.py 가 만든다. 왼쪽부터 밝기·가로 기울기·세로 기울기 세 칸이다.
import math, os, sys
import numpy as np
from PIL import Image, ImageDraw

MAP = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'web', 'img', 'moon.webp')

NIGHT = (13, 12, 17); LIFT = (32, 29, 43)
MOON_HI = (255, 250, 238); MOON = (243, 234, 208)
TEAL = (154, 219, 208); LILAC = (183, 196, 242); PINK = (228, 183, 220); GOLD = (243, 220, 171)
ARC = ((0.0, TEAL), (0.27, LILAC), (0.5, PINK), (1.0, GOLD))   # 호를 따라 흐르는 자개 빛

def ramp(stops, t):
    t = min(max(t, 0.0), 1.0)
    for (p0, c0), (p1, c1) in zip(stops, stops[1:]):
        if t <= p1:
            k = (t - p0) / (p1 - p0)
            return tuple(int(round(c0[i] + (c1[i] - c0[i]) * k)) for i in range(3))
    return stops[-1][1]

def radial(n):
    """가운데 0 → 반지름에서 255 로 고르게 밝아지는 둥근 그림.
    Pillow 의 radial_gradient 는 모서리에서야 255 가 되므로(변 가운데는 181) 반지름에 맞춰 늘린다."""
    return Image.radial_gradient('L').point(lambda v: min(255, v * 255 // 181)).resize((n, n), Image.BICUBIC)

def soft(S, cx, cy, radius, strength):
    """가운데가 진하고 가장자리로 옅어지는 둥근 번짐(투명도로 쓸 흑백 그림)"""
    n = int(radius * 2)
    g = radial(n).point(lambda v: int((255 - v) * strength))
    a = Image.new('L', (S, S), 0); a.paste(g, (int(cx - radius), int(cy - radius))); return a

def tint(S, rgb, alpha):
    layer = Image.new('RGBA', (S, S), rgb + (0,)); layer.putalpha(alpha); return layer

def real_moon(d, phase=0.445):
    """지름 d 픽셀의 달(투명 바탕). 보름 조금 전이라 한쪽 가장자리에 옅은 그늘이 지고, 크레이터의 굴곡이 살아난다."""
    src = Image.open(MAP).convert('L'); W = src.size[1]
    alb, ga, gb = [np.asarray(src.crop((i * W, 0, (i + 1) * W, W)).resize((d, d), Image.LANCZOS), np.float32) / 255 for i in range(3)]
    ga, gb = (ga - 0.5) * 1.1, (gb - 0.5) * 1.1                      # 기울기는 0.5 를 가운데로 담겨 있다
    yy, xx = np.mgrid[0:d, 0:d]; X = (xx + 0.5) / d * 2 - 1; Y = (yy + 0.5) / d * 2 - 1
    rr = np.hypot(X, Y); Z = np.sqrt(np.clip(1 - rr * rr, 0, 1)); P = np.stack([X, Y, Z], -1)
    n = P - np.stack([ga, gb, -(ga * X + gb * Y) / np.maximum(Z, 0.05)], -1); n /= np.linalg.norm(n, axis=-1, keepdims=True)
    ph = 2 * math.pi * phase; sx = math.sin(ph); L = np.array([sx * 0.93, -abs(sx) * 0.37, -math.cos(ph)]); L /= np.linalg.norm(L)
    step = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
    mu0 = n @ L; mu = np.clip(n[..., 2], 0.02, 1)
    ls = np.clip(2 * mu0 / (np.maximum(mu0, 0) + mu), 0, 1.3) * step(-0.02, 0.10, P @ L)   # 달 표면처럼 가장자리까지 고르게 밝은 반사
    v = np.clip(alb * ls * 1.2, 0, 1) ** (1 / 2.2); v = 0.05 + 0.95 * v                # 그늘진 쪽도 흑칠 바탕에서 윤곽이 보이게
    rgb = v[..., None] * np.array(MOON_HI, np.float32)
    a = step(1.0, 1.0 - 3.0 / d, rr) * 255
    return Image.fromarray(np.dstack([rgb, a]).clip(0, 255).astype(np.uint8), 'RGBA')

def art(size, scale=1.0):
    S = size * 4   # 네 배 크기로 그린 뒤 줄여서 가장자리를 매끄럽게 한다
    cx, cy = S * 0.5, S * (0.5 + 0.055 * scale)
    r = S * 0.235 * scale
    im = Image.new('RGBA', (S, S), NIGHT + (255,))
    # 가운데가 살짝 밝은 옻칠 바탕, 달 뒤의 옅은 빛
    im = Image.alpha_composite(im, tint(S, LIFT, soft(S, S * 0.5, S * 0.47, S * 0.86, 1.0)))
    im = Image.alpha_composite(im, tint(S, MOON, soft(S, cx, cy, r * 2.3, 0.20)))
    # 달: 앱 안의 달과 같은 지도로 그린다
    d = int(round(r * 2)); im.alpha_composite(real_moon(d), (int(round(cx - d / 2)), int(round(cy - d / 2))))
    # 호와 점 셋 (모두 불투명하게 그린다: 반투명 색을 바로 그리면 그 자리가 뚫린다)
    d = ImageDraw.Draw(im)
    R = r * 1.52; w = max(2, int(S * 0.0125 * scale)); a0, a1 = 204.0, 336.0
    a = a0
    while a < a1:
        d.arc([cx - R, cy - R, cx + R, cy + R], start=a, end=min(a + 1.4, a1), fill=ramp(ARC, (a - a0) / (a1 - a0)) + (255,), width=w)
        a += 1.0
    for ang, col in ((a0, TEAL), (a1, GOLD)):   # 둥근 끝
        t = math.radians(ang); px, py = cx + (R - w / 2) * math.cos(t), cy + (R - w / 2) * math.sin(t)
        d.ellipse([px - w / 2, py - w / 2, px + w / 2, py + w / 2], fill=col + (255,))
    for ang, col in ((216, TEAL), (270, PINK), (324, GOLD)):
        t = math.radians(ang); px, py = cx + (R - w / 2) * math.cos(t), cy + (R - w / 2) * math.sin(t)
        pr = S * 0.027 * scale
        d.ellipse([px - pr * 1.55, py - pr * 1.55, px + pr * 1.55, py + pr * 1.55], fill=NIGHT + (255,))
        d.ellipse([px - pr, py - pr, px + pr, py + pr], fill=col + (255,))
    return im.resize((size, size), Image.LANCZOS)

def rounded(im, frac=0.225):
    S = im.size[0] * 4
    m = Image.new('L', (S, S), 0)
    ImageDraw.Draw(m).rounded_rectangle([0, 0, S - 1, S - 1], radius=int(S * frac), fill=255)
    out = im.copy(); out.putalpha(m.resize(im.size, Image.LANCZOS)); return out

def main(web, ios, android=None):
    os.makedirs(web, exist_ok=True); os.makedirs(ios, exist_ok=True)
    rounded(art(192)).save(os.path.join(web, 'icon-192.png'), optimize=True)
    rounded(art(512)).save(os.path.join(web, 'icon-512.png'), optimize=True)
    art(512, 0.72).convert('RGB').save(os.path.join(web, 'icon-maskable-512.png'), optimize=True)
    art(180).convert('RGB').save(os.path.join(web, 'icon-180.png'), optimize=True)
    for name, px in (('AppIcon60x60@2x.png', 120), ('AppIcon60x60@3x.png', 180), ('AppIcon76x76@2x~ipad.png', 152), ('AppIcon83.5x83.5@2x~ipad.png', 167), ('AppIcon1024.png', 1024)):
        art(px).convert('RGB').save(os.path.join(ios, name), optimize=True)
    if android:   # 런처 아이콘의 앞 그림(108dp 를 가장 촘촘한 화면 기준 432픽셀로). 가운데 3분의 2만 보이므로 그림을 작게 둔다
        os.makedirs(os.path.join(android, 'mipmap-xxxhdpi'), exist_ok=True)
        art(432, 0.66).convert('RGB').save(os.path.join(android, 'mipmap-xxxhdpi', 'ic_launcher_art.png'), optimize=True)
    print('icons ok')

if __name__ == '__main__':
    main(*sys.argv[1:4])
