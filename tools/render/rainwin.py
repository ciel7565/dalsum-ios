# 비 오는 창. 이 그림만은 광선 추적 대신 직접 계산한다: 초점 밖 도시 불빛(빛망울) 위에,
# 유리에 맺힌 물방울이 뒤 풍경을 작게 뒤집어 비추는 모습을 그린다.
#   쓰는 법: python tools/render/rainwin.py build/r/final   → rain-window.png, rain-window-aux.png
import sys
import numpy as np
from PIL import Image, ImageFilter

W, H = 720, 1280
rng = np.random.default_rng(11)
yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)


def sstep(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def gblur(a, s):
    lo, hi = float(a.min()), float(a.max()) + 1e-6
    im = Image.fromarray(((a - lo) / (hi - lo) * 255 + 0.5).astype(np.uint8)).filter(ImageFilter.GaussianBlur(s))
    return np.asarray(im).astype(np.float32) / 255 * (hi - lo) + lo


# ① 바탕: 남색 밤, 아래쪽으로 거리 불빛이 번진다
v = yy / H
bg = np.stack([0.026 + 0.040 * v, 0.040 + 0.046 * v, 0.078 + 0.050 * v], -1).astype(np.float32)
bg += np.exp(-((v - 0.68) / 0.22) ** 2)[..., None] * np.array([0.085, 0.050, 0.030], np.float32)
near = np.full((H, W), 0.10, np.float32)

COLS = [(1.00, 0.70, 0.38), (1.00, 0.89, 0.72), (1.00, 0.27, 0.18), (0.34, 0.86, 0.76), (0.72, 0.83, 1.00), (0.90, 0.40, 0.78)]
CW = np.array([5, 4, 2, 1.1, 2, 0.5]); CW = CW / CW.sum()


def disc(cx, cy, r, col, inten, nz):
    x0, x1, y0, y1 = int(max(0, cx - r - 4)), int(min(W, cx + r + 5)), int(max(0, cy - r - 4)), int(min(H, cy + r + 5))
    if x0 >= x1 or y0 >= y1: return
    d = np.hypot(xx[y0:y1, x0:x1] - cx, yy[y0:y1, x0:x1] - cy)
    a = sstep(r + 1.8, r - 1.8, d)
    ring = 1 + 0.28 * np.exp(-((r - d) / (0.06 * r + 1.5)) ** 2)          # 빛망울 가장자리는 조금 더 밝다
    src = (a * ring * (0.88 + 0.12 * (d / r) ** 2))[..., None] * (np.array(col, np.float32) * inten)
    bg[y0:y1, x0:x1] = 1 - (1 - bg[y0:y1, x0:x1]) * (1 - np.clip(src, 0, 0.97))
    near[y0:y1, x0:x1] = np.maximum(near[y0:y1, x0:x1], a * nz)


L = []
for _ in range(58):
    nz = rng.uniform(0.12, 0.7)
    L.append((nz, rng.uniform(-20, W + 20), np.clip(rng.normal(0.58, 0.20), 0.08, 1.0) * H, 38 + 18 * (1 - nz) + rng.uniform(-6, 8), COLS[rng.choice(6, p=CW)], rng.uniform(0.16, 0.62)))
for _ in range(7):                                                             # 자동차 불빛은 둘씩 나란히
    nz, r, y, x = rng.uniform(0.4, 0.75), rng.uniform(34, 46), rng.uniform(0.70, 0.93) * H, rng.uniform(40, W - 40)
    c, k = (COLS[2], 0.62) if rng.random() < 0.55 else (COLS[1], 0.7)
    L += [(nz, x, y, r, c, k), (nz, x + r * rng.uniform(2.3, 3.0), y + rng.uniform(-4, 4), r, c, k)]
for _ in range(5):                                                             # 아주 크고 옅은 빛
    L.append((0.05, rng.uniform(0, W), rng.uniform(0.3, 0.9) * H, rng.uniform(90, 140), COLS[rng.choice(6, p=CW)], rng.uniform(0.05, 0.10)))
for nz, x, y, r, c, k in sorted(L, key=lambda t: t[0]): disc(x, y, r, c, k, nz)

bg = np.stack([gblur(bg[..., i], 1.1) for i in range(3)], -1)
bg = np.clip(bg + 0.22 * np.stack([gblur(bg[..., i], 34) for i in range(3)], -1), 0, 1)   # 번짐
bgs = np.stack([gblur(bg[..., i], 1.6) for i in range(3)], -1)
out = bg.copy()


# ② 물방울: 볼록 렌즈처럼 뒤 풍경이 뒤집혀 작게 맺힌다. 위 가장자리는 어둡고 아래에 밝은 테가 돈다.
def drop(cx, cy, rx, ry, tail=0.0):
    x0, x1, y0, y1 = int(max(0, cx - rx - 3)), int(min(W, cx + rx + 4)), int(max(0, cy - ry - 3)), int(min(H, cy + ry + 4))
    if x0 >= x1 or y0 >= y1: return
    u, w = (xx[y0:y1, x0:x1] - cx) / rx, (yy[y0:y1, x0:x1] - cy) / ry
    if tail: u = u / (1 - 0.5 * tail * np.clip(-w, 0, 1))                    # 흘러내리는 방울은 위가 좁다
    rho = np.sqrt(u * u + w * w); e = 0.9 / max(rx, 1.4)
    a = sstep(1 + e, 1 - e, rho)
    K = (60 / rx + 4) * (1 + 0.6 * rho * rho)
    c = bgs[np.clip(cy - w * ry * K, 0, H - 1).astype(int), np.clip(cx - u * rx * K, 0, W - 1).astype(int)]
    c = c * np.clip(1 - (0.50 + 0.30 * -w) * sstep(0.42, 1.0, rho), 0.06, 1.2)[..., None] * 1.1
    c = c + (0.24 * sstep(0.5, 0.95, rho) * np.clip(w, 0, 1))[..., None] * (c.mean(-1, keepdims=True) + 0.05)
    hl = np.exp(-(((u + 0.34) / 0.20) ** 2 + ((w + 0.46) / 0.15) ** 2))
    c = c + hl[..., None] * np.array([0.72, 0.80, 0.94], np.float32) * (0.5 if rx > 2.4 else 0.17)
    out[y0:y1, x0:x1] = out[y0:y1, x0:x1] * (1 - a[..., None]) + c * a[..., None]


big = []
def place(n, r0, r1, tail=0.0, gap=4):
    k = 0
    while k < n:
        r, x, y = rng.uniform(r0, r1), rng.uniform(0, W), rng.uniform(0, H)
        if any(np.hypot(x - bx, y - by) < r + br + gap for bx, by, br in big): continue
        big.append((x, y, r)); k += 1
        if tail:                                                               # 흘러내린 자국: 위쪽에 남은 잔 방울들
            ty = y - r * 1.4
            while ty > y - rng.uniform(120, 420):
                tr = rng.uniform(1.2, 2.8); drop(x + rng.normal(0, 1.2), ty, tr, tr * 1.1); ty -= rng.uniform(5, 26)
        drop(x, y, r, r * (1.22 if tail else rng.uniform(0.95, 1.08)), tail)

for _ in range(360):
    r = rng.uniform(1.2, 2.5); drop(rng.uniform(0, W), rng.uniform(0, H), r, r * rng.uniform(0.95, 1.1))
for _ in range(150):
    r = rng.uniform(2.5, 4.8); drop(rng.uniform(0, W), rng.uniform(0, H), r, r * rng.uniform(0.95, 1.1))
place(7, 11, 16, tail=1.0, gap=30)
place(32, 5.5, 9.5)

# ③ 마무리: 가장자리 어둡게, 고운 입자
rr = ((xx / W - 0.5) ** 2 + (yy / H - 0.5) ** 2 * 1.4)
out = out * (1 - 0.42 * rr)[..., None] + rng.normal(0, 0.007, (H, W, 1)).astype(np.float32)
d = sys.argv[1]
Image.fromarray((np.clip(out, 0, 1) * 255 + 0.5).astype(np.uint8)).save(f'{d}/rain-window.png')
ax = np.stack([gblur(near, 5), np.zeros_like(near), np.zeros_like(near)], -1)
Image.fromarray((np.clip(ax, 0, 1) * 255 + 0.5).astype(np.uint8)).save(f'{d}/rain-window-aux.png')
print('rain-window', out.shape, 'mean', np.round(out.reshape(-1, 3).mean(0), 3))
