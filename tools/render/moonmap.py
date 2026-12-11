"""달 지도 만들기: 지구에서 보이는 달 앞면을 계산해서 그린다(사진을 쓰지 않는다).
바다(어두운 평원)와 큰 크레이터의 자리는 실제 달의 위도·경도를 본떴다. 좌표는 어림값이다.
결과: web/img/moon.webp  = [밝기 | 기울기x | 기울기y] 세 칸을 옆으로 붙인 흑백 그림
      web/img/moon-256.webp = 보름달 한 장(3D를 못 쓰는 기기용)
쓰는 법: python tools/render/moonmap.py [미리보기.png]"""
import sys, os, numpy as np
from PIL import Image

N, OUT, S = 1024, 768, 0.8
rng = np.random.default_rng(7)
G = 64
T = rng.random((G, G, G)).astype(np.float32)

def vnoise(p):
    q = np.floor(p).astype(np.int64); f = (p - q).astype(np.float32); f = f * f * (3 - 2 * f); q &= G - 1
    x0, y0, z0 = q[..., 0], q[..., 1], q[..., 2]; x1, y1, z1 = (x0 + 1) & (G - 1), (y0 + 1) & (G - 1), (z0 + 1) & (G - 1)
    fx, fy, fz = f[..., 0], f[..., 1], f[..., 2]
    c00 = T[x0, y0, z0] * (1 - fx) + T[x1, y0, z0] * fx; c10 = T[x0, y1, z0] * (1 - fx) + T[x1, y1, z0] * fx
    c01 = T[x0, y0, z1] * (1 - fx) + T[x1, y0, z1] * fx; c11 = T[x0, y1, z1] * (1 - fx) + T[x1, y1, z1] * fx
    return (c00 * (1 - fy) + c10 * fy) * (1 - fz) + (c01 * (1 - fy) + c11 * fy) * fz

def fbm(p, octv=5, gain=0.5):
    s, a, tot = 0, 0.5, 0
    for i in range(octv):
        s = s + a * vnoise(p * (2.03 ** i) + 17.3 * i); tot += a; a *= gain
    return s / tot

def sstep(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)

ax = (np.arange(N) + 0.5) / N * 2 - 1
X, Y = np.meshgrid(ax, -ax)
r = np.sqrt(X * X + Y * Y); inside = r < 1
k = np.where(r > 0.9995, 0.9995 / np.maximum(r, 1e-6), 1.0)
Xc, Yc = X * k, Y * k; Zc = np.sqrt(np.clip(1 - Xc * Xc - Yc * Yc, 0, 1))
P = np.stack([Xc, Yc, Zc], -1)
lat = np.degrees(np.arcsin(np.clip(Yc, -1, 1))); lon = np.degrees(np.arctan2(Xc, Zc))

def unit(la, lo):
    la, lo = np.radians(la), np.radians(lo); return np.array([np.cos(la) * np.sin(lo), np.sin(la), np.cos(la) * np.cos(lo)])

def polar(la, lo):
    """중심에서 잰 각거리(도)와 방위(북=0, 동=90)"""
    c = unit(la, lo); d = np.clip(P @ c, -1, 1); rho = np.degrees(np.arccos(d))
    e = np.cross([0, 1, 0], c); e /= np.linalg.norm(e); n = np.cross(c, e)
    v = P - d[..., None] * c
    return rho, np.degrees(np.arctan2(v @ e, v @ n)) % 360

# ── 바다: (위도, 경도 동쪽+, 동서 반지름, 남북 반지름, 어두운 정도)
MARIA = [(33, -16, 19.5, 18, 1.0), (28, 17.5, 11.5, 11, 1.0), (8.5, 31, 13, 11.5, 1.0), (15, 24, 6, 5, 1.0),
    (17, 59, 9.5, 7.5, 1.0), (-6, 51.5, 10, 14, 0.9), (-14, 54, 5, 6, 0.9), (-15.2, 35, 5.6, 5.6, 0.9),
    (-5.5, 27, 3.5, 4.5, 0.7), (13.3, 3.6, 4, 3.6, 0.75), (2, 0.5, 3.6, 2.8, 0.55), (11, -8.5, 4.5, 4.2, 0.7),
    (7, -30, 9, 7, 0.8), (-10, -23, 6, 5.5, 0.85), (-21, -16.5, 12, 11, 0.9), (-24.4, -38.6, 7, 7, 1.0),
    (18, -57, 15, 17, 0.9), (33, -55, 11, 9, 0.85), (3, -48, 12, 11, 0.85), (-8, -45, 8, 8, 0.75),
    (25, -40, 10, 9, 0.9), (45, -52, 8, 7, 0.8), (56, -30, 9, 3.2, 0.7), (57.5, -12, 9, 3.4, 0.7),
    (57, 6, 9, 3.6, 0.7), (54, 24, 8, 3.8, 0.7), (51, 38, 5, 3.5, 0.7), (44.5, -31.5, 4.2, 4, 0.95),
    (37.5, 31, 5.5, 4, 0.5), (45, 27, 2.6, 2.4, 0.6), (-32, -28, 4.5, 3.2, 0.6), (5, 66, 3.5, 4, 0.5),
    (13, 86, 6, 5, 0.7), (-1.5, 87, 6, 6.5, 0.75), (57, 81, 5, 4.5, 0.7), (-40, 88, 10, 9, 0.45)]
edge = 0.5 * (fbm(P * 6.0, 4) - 0.5) + 0.13 * (fbm(P * 23.0 + 3, 3) - 0.5)
acc = np.zeros((N, N)); wdk = np.zeros((N, N))
for la, lo, ra, rb, dk in MARIA:   # 부드러운 합집합: 가까운 바다끼리 자연스럽게 이어진다
    d = np.sqrt(((lon - lo) * np.cos(np.radians(la)) / ra) ** 2 + ((lat - la) / rb) ** 2)
    e = np.exp(-7.0 * d); acc += e; wdk += e * dk
mare = ((wdk / (acc + 1e-30)) * sstep(1.10, 0.84, -np.log(acc + 1e-30) / 7.0 + edge)).astype(np.float32)
aH = 0.60 + 0.16 * (fbm(P * 3.1 + 5) - 0.5) + 0.11 * (fbm(P * 11.0 + 9) - 0.5) + 0.05 * sstep(-10, -60, lat)
aM = 0.285 + 0.09 * (fbm(P * 4.2 + 2) - 0.5) + 0.05 * (fbm(P * 15.0 + 4) - 0.5)
alb = aH - (aH - aM) * mare
H = (0.0016 * (fbm(P * 19.0 + 1, 6) - 0.5) + 0.0009 * (fbm(P * 55.0 + 8, 4) - 0.5)) * (1 - 0.8 * mare) - 0.0012 * mare
H = H.astype(np.float64)

# ── 산맥: 비의 바다 남동쪽 가장자리(아펜니노)와 북쪽(알프스 쪽)
rho, th = polar(33, -16)
arc = np.exp(-((rho - 19.0) / 1.1) ** 2) * (sstep(95, 110, th) * sstep(172, 150, th) + 0.6 * sstep(20, 35, th) * sstep(75, 60, th))
H += 0.0042 * arc * (0.6 + 0.8 * fbm(P * 40.0)); alb += 0.14 * arc * (1 - alb)

# ── 크레이터
def stamp(la, lo, R, age=1.0, fresh=0.0, dark=0.0):
    global alb
    c = unit(la, lo)
    if c[2] < 0.04: return
    Ra = np.radians(R); hw = int(2.4 * Ra * N / 2) + 2
    cx, cy = (c[0] + 1) / 2 * N, (1 - c[1]) / 2 * N
    x0, x1, y0, y1 = max(0, int(cx - hw)), min(N, int(cx + hw) + 1), max(0, int(cy - hw)), min(N, int(cy + hw) + 1)
    if x1 <= x0 or y1 <= y0: return
    t = np.arccos(np.clip(P[y0:y1, x0:x1] @ c, -1, 1)) / Ra
    kd = np.interp(R, [0.3, 0.6, 1.5, 3.0, 5.0], [0.20, 0.19, 0.12, 0.085, 0.06]); D = 2 * Ra * kd * age
    tf = float(np.clip((R - 0.5) / 2.0, 0, 0.66)); rim = 0.24 * D
    hin = rim - (D + rim) * np.clip((1 - t * t) / (1 - tf * tf), 0, 1) ** 0.9
    hout = rim * np.clip((2.3 - t) / 1.3, 0, 1) ** 3
    h = np.where(t < 1, hin, hout)
    if R > 0.9: h = h + 0.28 * D * np.exp(-(t / 0.13) ** 2)
    H[y0:y1, x0:x1] += h
    a = alb[y0:y1, x0:x1]
    if fresh > 0: a += fresh * np.exp(-(t / 1.6) ** 2) * (0.95 - a)
    if dark > 0: a += dark * sstep(0.95, 0.75, t) * (0.25 - a)

# 무작위 작은 크레이터(바다 안에는 드물게)
V = rng.normal(size=(5600, 3)); V /= np.linalg.norm(V, axis=1, keepdims=True); V = V[V[:, 2] > 0.05]
Rr = np.clip(0.3 * rng.random(len(V)) ** -0.5, 0.3, 3.6)
order = np.argsort(-Rr)
for i in order:
    v = V[i]; la, lo = np.degrees(np.arcsin(v[1])), np.degrees(np.arctan2(v[0], v[2]))
    m = mare[int((1 - v[1]) / 2 * N) % N, int((v[0] + 1) / 2 * N) % N]
    if m > 0.5 and (rng.random() < 0.8 or Rr[i] > 1.2): continue
    stamp(la, lo, Rr[i], age=rng.uniform(0.25, 1.0), fresh=0.35 if rng.random() < 0.18 and Rr[i] < 0.8 else 0.0)
# 이름 있는 큰 크레이터: (위도, 경도, 지름 km)
BIG = [(-58.4, -14.4, 225), (-9.2, -1.8, 153), (-13.4, -2.8, 119), (-18.2, -1.9, 96), (-11.2, 4.1, 129), (-5.5, 4.8, 150),
    (-50, -6.2, 163), (-49.5, -21.7, 145), (-17.5, -39.9, 110), (31.8, 29.9, 95), (46.7, 44.4, 87), (46.7, 39.1, 69),
    (50.2, 17.4, 87), (44.3, 16.3, 67), (29.7, -4.0, 81), (-25.3, 60.4, 177), (27.7, 55.5, 126), (-45, 41.5, 190),
    (-41.8, 14, 114), (-41.1, 6, 126), (-20.7, -22.2, 61), (-21.2, 33, 124), (-11.4, 26.4, 100), (63.5, -62.8, 130), (-66.8, -69.4, 303)]
for la, lo, dkm in BIG: stamp(la, lo, dkm / 60.6, age=0.9)
# 바닥이 어두운 크레이터
for la, lo, R in [(51.6, -9.4, 1.65), (-5.2, -68.6, 2.6), (-3, -74.5, 1.4), (-44.3, -55, 2.2), (53.9, 57, 2.0), (-13.8, -50, 0.75), (9, 15.4, 1.3)]:
    stamp(la, lo, R, age=0.7, dark=0.9)
# 빛줄기(광조)가 있는 젊은 크레이터: (위도, 경도, 반지름°, 줄기 길이°, 줄기 수, 밝기, 빈 방위)
RAYS = [(-43.3, -11.4, 1.4, 34, 13, 0.95, None), (9.6, -20.1, 1.5, 11, 12, 0.7, None), (8.1, -38.0, 0.55, 7, 10, 0.65, None),
    (23.7, -47.4, 0.7, 6, 9, 0.95, None), (16.1, 46.8, 0.47, 7, 8, 0.8, 235), (-8.9, 61.1, 2.1, 7, 9, 0.45, None),
    (-32.5, 54.2, 0.6, 14, 8, 0.6, None), (-24.5, -63.7, 0.4, 9, 8, 0.6, None), (73.4, -10.1, 0.85, 12, 9, 0.55, None),
    (61.8, 50.3, 0.5, 8, 8, 0.5, None), (16.3, 16.0, 0.45, 5, 7, 0.5, None), (2.8, 17.3, 0.3, 4, 6, 0.55, None),
    (14.5, 9.1, 0.65, 4, 6, 0.4, None), (-0.4, 32.7, 0.12, 2.5, 6, 0.7, None), (8.1, -77.6, 0.7, 10, 7, 0.5, None)]
streak = fbm(P * 30.0 + 21, 4)
for la, lo, R, L, n, br, gap in RAYS:
    stamp(la, lo, max(R, 0.3), age=1.0, fresh=0.0)
    rho, th = polar(la, lo); I = np.zeros((N, N), np.float32)
    for j in range(n):
        a0 = (j + rng.uniform(-0.35, 0.35)) * 360 / n
        if gap is not None and abs((a0 - gap + 180) % 360 - 180) < 55: continue
        dth = (th - a0 + 180) % 360 - 180
        Lj = L * rng.uniform(0.45, 1.25); wj = rng.uniform(2.8, 7.5) * (1 + 4.0 / (1 + rho))
        I = np.maximum(I, np.exp(-(dth / wj) ** 2) * np.exp(-rho / Lj) * (0.2 + 1.1 * streak) * (0.5 if L < 20 else 1.0))
    I = np.maximum(I * sstep(0.6 * R, 1.5 * R, rho), 0.9 * np.exp(-(rho / (1.9 * R)) ** 2))
    if la < -40: I *= 1 - 0.45 * np.exp(-((rho - 2.2 * R) / (0.7 * R)) ** 2)
    alb += br * np.clip(I, 0, 1) * (0.97 - alb) * 0.85

alb = np.clip(alb, 0.05, 1.0)
hx = np.gradient(H, axis=1) * (N / 2); hy = -np.gradient(H, axis=0) * (N / 2)
ga = (1 - Xc * Xc) * hx - Xc * Yc * hy; gb = -Xc * Yc * hx + (1 - Yc * Yc) * hy
lim = sstep(1.0, 0.97, r); ga *= lim; gb *= lim
np.save('build/r/moon/alb.npy', alb.astype(np.float32)); np.save('build/r/moon/g.npy', np.stack([ga, gb]).astype(np.float32))

def lit(phase, size=400, kexag=1.0):
    ph = 2 * np.pi * phase; sx = np.sin(ph)
    Lv = np.array([sx * 0.93, -abs(sx) * 0.37, -np.cos(ph)]); Lv /= np.linalg.norm(Lv)
    g = np.stack([ga, gb, -(ga * Xc + gb * Yc) / np.maximum(Zc, 0.05)], -1) * kexag
    n = P - g; n /= np.linalg.norm(n, axis=-1, keepdims=True)
    mu0 = n @ Lv; mu = np.clip(n[..., 2], 0.02, 1)
    ls = np.clip(2 * mu0 / (np.maximum(mu0, 0) + mu), 0, 1.3) * sstep(-0.02, 0.10, P @ Lv)
    v = np.clip(alb * ls * 1.15, 0, 1) ** (1 / 2.2) * inside
    return Image.fromarray((v * 255).astype(np.uint8)).resize((size, size), Image.LANCZOS)

def panel(a):
    return Image.fromarray((np.clip(a, 0, 1) * 255 + 0.5).astype(np.uint8)).resize((OUT, OUT), Image.LANCZOS)
sheet = Image.new('L', (OUT * 3, OUT))
for i, a in enumerate([alb, 0.5 + 0.5 * np.clip(ga / S, -1, 1), 0.5 + 0.5 * np.clip(gb / S, -1, 1)]): sheet.paste(panel(a), (OUT * i, 0))
os.makedirs('web/img', exist_ok=True)
sheet.save('web/img/moon.webp', quality=88, method=6)
full = lit(0.5, 256).convert('RGB'); al = Image.fromarray((sstep(1.0, 0.985, r) * 255).astype(np.uint8)).resize((256, 256), Image.LANCZOS)
full.putalpha(al); full.save('web/img/moon-256.webp', quality=90, method=6)
print('moon.webp', os.path.getsize('web/img/moon.webp'), 'moon-256.webp', os.path.getsize('web/img/moon-256.webp'))
if len(sys.argv) > 1:
    pv = Image.new('L', (1600, 400))
    for i, ph in enumerate([0.5, 0.36, 0.25, 0.09]): pv.paste(lit(ph), (400 * i, 0))
    pv.save(sys.argv[1])
