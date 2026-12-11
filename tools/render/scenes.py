"""달숨 풍경 12장. 쓰는 법: python tools/render/scenes.py --scene dawn-sea,lake --w 720 --h 1280 --spp 72 --out build/r/out
장면마다 <이름>.exr(선형 빛 값), <이름>-aux.exr(거리·물·하늘 표시), <이름>.json(후처리와 앱이 쓰는 값)을 남긴다.
화면 좌표 약속: fx 안의 [x, y] 는 왼쪽 위가 (0, 0), 오른쪽 아래가 (1, 1)."""
import sys, os, json, math, time, argparse, traceback, numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import lib as L
from lib import rad, M

SCENES = {}


def scene(f): SCENES[f.__name__.replace('_', '-')] = f; return f


def sea(sc, W, H, lens, sh, hc, body, k, wind, seed, gain=1.0):
    X, Y, cell = L.proj_grid(W, H, lens, sh, hc)
    L.grid_mesh(sc, 'sea', X, Y, L.ocean(X, Y, cell, wind=wind, seed=seed, gain=gain), L.water_mat(body=body, haze=dict(k=k)), aux=1.0)


@scene
def dawn_sea(sc, W, H, spp):
    """새벽 바다: 수평선 바로 위의 해와 윤슬."""
    L.setup(sc, W, H, spp, bounces=4); lens, hc, sh, el = 40, 2.5, 0.14, 2.6; s = 36 / lens; hv = 0.5 - sh
    L.world_sky(sc, elev=el, strength=0.05, aerosol=2.4, size=1.0); L.camera(sc, (0, 0, hc), lens=lens, shift_y=sh)
    sea(sc, W, H, lens, sh, hc, (0.010, 0.030, 0.045), 2500, 1.1, 3)
    return dict(zn=7.0, key=0.20, hv=hv, sat=1.08, bloom=0.5, fx=dict(water=1, warm=1, mist=0.25, sun=[0.5, 1 - hv - math.tan(rad(el)) / s]))


@scene
def moon_sea(sc, W, H, spp):
    """달빛 바다. 달 원반은 앱이 그날의 모양으로 직접 그리므로 여기서는 물에 비친 달빛과 옅은 달무리만 계산한다."""
    L.setup(sc, W, H, spp, bounces=4); lens, hc, sh, el = 40, 2.5, 0.14, 10.5; s = 36 / lens; hv = 0.5 - sh; hz = (0.020, 0.030, 0.058)
    md = L.sun_lamp(sc, el, 0, 0.15, angle=2.2, color=(0.86, 0.92, 1.0))
    L.world_gradient(sc, [(-90, hz), (0, hz), (5, (0.016, 0.025, 0.052)), (18, (0.008, 0.014, 0.036)), (45, (0.004, 0.008, 0.024)), (90, (0.003, 0.006, 0.02))],
                     glows=[(md, 150, (0.7, 0.8, 1.0), 0.05), (md, 12, (0.5, 0.62, 0.9), 0.035)])
    L.camera(sc, (0, 0, hc), lens=lens, shift_y=sh); sea(sc, W, H, lens, sh, hc, (0.004, 0.008, 0.014), 3000, 0.6, 5, 0.8)
    return dict(zn=7.0, sky_key=0.04, hv=hv, bloom=0.45, bloom_thr=1.5, q=90, stars=dict(n=260, amp=0.25, seed=4),
                fx=dict(water=1, stars=1, moon=[0.5, 1 - hv - math.tan(rad(el)) / s, 0.038]))


def island(sc, name, cx, cy, a, b, h, seed, material, n=(240, 120)):
    x = np.linspace(-a, a, n[0])[None, :]; y = np.linspace(-b, b, n[1])[:, None]; q = np.clip(1 - (x / a) ** 2 - (y / b) ** 2, 0, 1)
    lump = L.tile_sample(L.fbm2(256, 1.9, seed), x / (2.4 * a) + 0.5, y / (2.4 * a) + 0.5)
    z = h * q ** 0.85 * (1 + 0.24 * lump) + 3.5 * L.tile_sample(L.fbm2(256, 0.9, seed + 1), x / 200.0, y / 200.0) * q ** 0.3 - 2.0
    return L.grid_mesh(sc, name, x + cx + 0 * y, y + cy + 0 * x, z, material)


@scene
def island_dusk(sc, W, H, spp):
    """해 질 녘 다도해: 섬과 섬 사이로 지는 해."""
    L.setup(sc, W, H, spp, bounces=4); lens, hc, sh, el, az = 32, 3.0, 0.17, 1.6, -1.5; s = 36 / lens; hv = 0.5 - sh
    L.world_sky(sc, elev=el, rot=az, strength=0.05, aerosol=1.8, ozone=1.6, size=1.0); L.camera(sc, (0, 0, hc), lens=lens, shift_y=sh)
    sea(sc, W, H, lens, sh, hc, (0.010, 0.022, 0.04), 4000, 2.2, 9, 0.75)
    rock = L.pbr_mat('rock', (0.022, 0.028, 0.02), 0.9, haze=dict(k=90000), bump_=(0.05, 1.0, 5.0))
    for i, v in enumerate([(280, 1400, 252, 160, 119), (-990, 4500, 675, 300, 202), (-150, 12000, 700, 300, 140), (1900, 14000, 900, 400, 200), (-2600, 16000, 1200, 500, 260)]):
        island(sc, f'isl{i}', *v, 20 + i, rock)
    return dict(zn=8.0, sky_key=0.42, hv=hv, sat=1.1, bloom=0.5, fx=dict(water=1, warm=1, mist=0.2, sun=[0.5 + math.tan(rad(az)) / (s * W / H), 1 - hv - math.tan(rad(el)) / s]))


@scene
def day_ridge(sc, W, H, spp):
    """안개 낀 능선: 겹겹의 산이 멀어질수록 하늘빛으로 옅어지고, 골짜기에는 안개가 고인다."""
    L.setup(sc, W, H, spp, bounces=4); lens, hc, sh = 50, 520.0, -0.12; s = 36 / lens; hv = 0.5 - sh
    sky = L.world_sky(sc, elev=6.0, rot=-27.0, strength=0.05, aerosol=2.0, size=0.8); L.camera(sc, (0, 0, hc), lens=lens, shift_y=sh)
    hz = dict(k=16000, mist=1.5, h0=40.0, hs=45.0, color=tuple(v * 0.05 * m for v, m in zip(sky, (0.56, 0.80, 1.16))))   # 먼 산은 하늘보다 조금 푸르게
    ground = L.pbr_mat('ground', (0.03, 0.04, 0.025), 0.95, haze=hz, bump_=(0.03, 1.0, 8.0)); tree = L.pbr_mat('tree', (0.012, 0.028, 0.012), 0.85, haze=hz)
    for i, (y, cz) in enumerate([(900, 215), (1500, 150), (2400, 110), (3800, 120), (6000, 180), (9500, 260), (15000, 380), (24000, 720), (40000, 1350)]):
        ob, X, Y, Z = L.ridge(sc, f'r{i}', y, cz, 0.017 * y, 1.2 * y, 0.45 * y, 40 + i, ground, drop=cz + 100)
        if i < 3:
            n = [7000, 16000, 9000][i]; P = L.scatter(X, Y, Z, n, 60 + i, r0=[0.5, 0.45, 0.75][i])
            L.conifers(sc, P, np.random.default_rng(i).uniform(13, 22, n), tree, seed=i, name=f't{i}', tiers=5, seg=6)
    return dict(zn=600.0, sky_key=0.6, hv=hv, sat=1.05, bloom=0.3, fx=dict(mist=0.6))


@scene
def lake(sc, W, H, spp):
    """동트기 전 호수: 거울 같은 물, 물안개, 건너편 숲과 겹겹의 산."""
    L.setup(sc, W, H, spp, bounces=5); lens, hc, sh = 35, 1.6, 0.05; s = 36 / lens; hv = 0.5 - sh
    L.world_gradient(sc, [(-90, (0.9, 0.62, 0.48)), (0, (1.0, 0.62, 0.40)), (4, (1.0, 0.68, 0.52)), (10, (0.86, 0.66, 0.70)), (22, (0.52, 0.60, 0.86)), (50, (0.27, 0.41, 0.76)), (90, (0.18, 0.30, 0.64))],
                     glows=[(L.sun_dir(3, 28), 10, (1.0, 0.7, 0.45), 0.5)])
    L.camera(sc, (0, 0, hc), lens=lens, shift_y=sh); hz = dict(k=2600, mist=4.0, h0=0.0, hs=7.0, color=(0.80, 0.63, 0.61))
    X, Y, cell = L.proj_grid(W, H, lens, sh, hc, cols=400, rows=400, dmax=20000.0)
    L.grid_mesh(sc, 'lake', X, Y, 0 * X, L.water_mat(body=(0.01, 0.018, 0.02), rough_near=0.012, far=(0.03, 0.05), micro=0.004, micro_scale=3.0, stretch=(0.25, 2.5, 1.0), haze=hz), aux=1.0)
    ground = L.pbr_mat('ground', (0.03, 0.04, 0.028), 0.95, haze=hz, bump_=(0.04, 1.0, 6.0)); tree = L.pbr_mat('tree', (0.014, 0.03, 0.016), 0.85, haze=hz)
    for i, (y, dv) in enumerate(zip([700, 1150, 1900, 3200, 6000], [0.085, 0.105, 0.125, 0.14, 0.15])):
        cz = hc + dv * s * y; ob, X, Y, Z = L.ridge(sc, f'r{i}', y, cz, 0.016 * y, 1.6 * y, 0.35 * y, 70 + i, ground, drop=cz)
        if i < 2:
            n = [9000, 12000][i]; L.conifers(sc, L.scatter(X, Y, Z, n, 75 + i, r0=[0.0, 0.4][i]), np.random.default_rng(3 + i).uniform(12, 21, n), tree, seed=i, name=f't{i}', tiers=5, seg=6)
    rock = L.pbr_mat('rock', (0.035, 0.035, 0.034), 0.38, bump_=(18.0, 0.6, 0.015))
    for i, (p, z) in enumerate([((-0.95, 4.4, -0.06), (0.36, 0.30, 0.17)), ((1.35, 7.6, -0.08), (0.50, 0.40, 0.22)), ((0.4, 11.5, -0.05), (0.30, 0.26, 0.13))]): L.stone(sc, f'st{i}', p, z, 10 + i, rock, sub=5)
    return dict(zn=4.0, sky_key=0.42, hv=hv, sat=1.14, bloom=0.25, fx=dict(water=1, mist=0.7))


@scene
def stars(sc, W, H, spp):
    """별밤: 숲 능선 위의 은하수(별은 후처리에서 뿌린다)."""
    L.setup(sc, W, H, spp, bounces=3); lens, hc, a = 24, 30.0, rad(18); s = 36 / lens; hv = 0.5 - math.tan(a) / s
    L.world_gradient(sc, [(-90, (0.012, 0.015, 0.026)), (0, (0.014, 0.017, 0.030)), (6, (0.009, 0.012, 0.026)), (25, (0.004, 0.007, 0.018)), (90, (0.002, 0.004, 0.012))],
                     glows=[(L.sun_dir(0, 25), 5, (1.0, 0.7, 0.4), 0.012)])
    L.camera(sc, (0, 0, hc), rot=(math.pi / 2 + a, 0, 0), lens=lens); cz = lambda v, y: hc + y * math.tan(a + math.atan((v - 0.5) * s))
    dark = L.pbr_mat('dark', (0.01, 0.012, 0.012), 0.95, haze=dict(k=9000))
    for i, (y, v) in enumerate([(380, 0.215), (900, 0.262), (2400, 0.288)]):
        ob, X, Y, Z = L.ridge(sc, f'r{i}', y, cz(v, y), 0.016 * y, 2.4 * y, 0.5 * y, 80 + i, dark, drop=cz(v, y) + 60)
        if i < 2: n = [2600, 5000][i]; L.conifers(sc, L.scatter(X, Y, Z, n, 90 + i, r0=[0.3, 0.5][i]), np.random.default_rng(7 + i).uniform(14, 26, n), dark, seed=i, name=f't{i}', width=0.17)
    return dict(zn=300.0, sky_key=0.035, hv=hv, bloom=0.4, q=90, stars=dict(n=2600, amp=0.5, seed=11, mw=(rad(62), 0.55, 0.30, 0.085)), fx=dict(stars=1))


@scene
def ripple(sc, W, H, spp):
    """잔잔한 물 위로 퍼지는 물결."""
    L.setup(sc, W, H, spp, bounces=4); lens, hc, a = 50, 1.2, rad(-35); s = 36 / lens
    L.world_gradient(sc, [(-90, (0.0, 0.0, 0.0)), (0, (1.0, 0.72, 0.48)), (12, (1.0, 0.74, 0.52)), (24, (0.55, 0.60, 0.62)), (38, (0.16, 0.24, 0.30)), (55, (0.035, 0.06, 0.09)), (90, (0.012, 0.02, 0.035))])
    L.camera(sc, (0, 0, hc), rot=(math.pi / 2 + a, 0, 0), lens=lens)
    X, Y, cell = L.proj_grid(W, H, lens, 0, hc, cols=700, rows=1000, pitch=a, v0=-0.03, v1=1.03)

    def gp(u, v):
        ny = (v - 0.5) * s; t = hc / -(ny * math.cos(a) + math.sin(a)); return (u - 0.5) * s * W / H * t, (math.cos(a) - ny * math.sin(a)) * t
    Z = 0.0006 * L.tile_sample(L.fbm2(256, 1.4, 3), X / 1.7, Y / 1.7)
    for u, v, lam, A, front, dec in [(0.50, 0.40, 0.115, 0.0055, 1.25, 0.9), (0.82, 0.80, 0.08, 0.0018, 0.6, 0.5)]:
        cx, cy = gp(u, v); r = np.hypot(X - cx, Y - cy)
        Z = Z + A * np.exp(-r / dec) / (1 + np.exp((r - front) / 0.03)) * np.cos(2 * np.pi * (r - front) / lam)
    L.grid_mesh(sc, 'water', X, Y, Z, L.water_mat(body=(0.004, 0.010, 0.013), rough_near=0.015, far=(0.0, 0.0), micro=0.0), aux=1.0)
    return dict(zn=1.4, key=0.11, hv=-1, bloom=0.3, fx=dict(water=2, ring=[0.5, 0.6]))


@scene
def snow_night(sc, W, H, spp):
    """눈 덮인 밤의 숲과 불 켜진 오두막."""
    L.setup(sc, W, H, spp, bounces=5); lens, hc, sh = 35, 1.7, 0.08; s = 36 / lens; hv = 0.5 - sh
    L.sun_lamp(sc, 28, -50, 0.25, angle=3.0, color=(0.78, 0.86, 1.0))
    L.world_gradient(sc, [(-90, (0.04, 0.05, 0.09)), (0, (0.05, 0.065, 0.11)), (8, (0.04, 0.055, 0.10)), (30, (0.022, 0.034, 0.07)), (90, (0.012, 0.02, 0.045))])
    L.camera(sc, (0, 0, hc), lens=lens, shift_y=sh); T1 = L.fbm2(256, 1.9, 31); T2 = L.fbm2(256, 2.3, 32)
    zf0 = lambda x, y: 0.8 * L.tile_sample(T1, x / 140.0, y / 140.0) + 0.05 * L.tile_sample(T2, x / 16.0, y / 16.0) + 0.012 * y
    z0 = float(zf0(np.array([0.0]), np.array([3.0]))[0]); zf = lambda x, y: zf0(np.asarray(x, float), np.asarray(y, float)) - z0
    yy = 1.2 * (420 / 1.2) ** np.linspace(0, 1, 520)[:, None]; xx = np.linspace(-0.5, 0.5, 420)[None, :]; X = yy * xx; Y = yy + 0 * xx
    hz = dict(k=700, mist=1.5, h0=0.0, hs=12.0, color=(0.045, 0.058, 0.10)); snow = L.pbr_mat('snow', (0.82, 0.86, 0.92), 0.55, haze=hz, bump_=(40.0, 0.05, 0.003))
    L.grid_mesh(sc, 'snow', X, Y, zf(X, Y), snow)
    rng = np.random.default_rng(5); ty = 58 + 200 * rng.random(240) ** 0.8; tx = (rng.random(240) - 0.5) * ty * 1.1
    keep = np.abs(tx - 0.143 * ty) > 4 + 0.05 * ty; tx, ty = np.r_[tx[keep], -19.0, 21.0], np.r_[ty[keep], 50.0, 54.0]
    Hh = np.r_[rng.uniform(7, 16, int(keep.sum())), 15.0, 13.5]; P = np.stack([tx, ty, zf(tx, ty) - 0.3], -1)
    L.conifers(sc, P, Hh, L.tree_mat((0.012, 0.026, 0.014), snow=0.6, haze=hz), seed=2, tiers=9, seg=10, width=0.21)
    wood = L.pbr_mat('wood', (0.05, 0.032, 0.022), 0.8, haze=hz); tr = (0.02 * Hh)[:, None] * np.array([[1, 1, 0]])
    L.boxes(sc, 'trunks', P - tr - [0, 0, 0.3], P + tr + np.stack([0 * Hh, 0 * Hh, 0.2 * Hh], -1), wood)
    cx, cy = 6.0, 42.0; zb = float(zf(cx, cy)) - 0.2    # 오두막
    x0, x1, y0, y1, ze, zr = cx - 3.0, cx + 3.0, cy - 2.4, cy + 2.4, zb + 2.4, zb + 4.1
    L.boxes(sc, 'cabin', [(cx - 2.6, cy - 2, zb - 0.3), (cx + 1.2, cy + 0.2, ze)], [(cx + 2.6, cy + 2, zb + 2.5), (cx + 1.7, cy + 0.7, zr + 0.5)], wood)
    L.mesh_obj(sc, 'roof', [(x0, y0, ze), (x1, y0, ze), (x1, y1, ze), (x0, y1, ze), (x0, cy, zr), (x1, cy, zr)], [(0, 1, 5, 4), (2, 3, 4, 5), (0, 4, 3), (1, 2, 5), (0, 3, 2, 1)], snow, smooth=False)
    L.boxes(sc, 'window', [(cx - 0.6, cy - 2.03, zb + 0.9)], [(cx + 0.6, cy - 2.0, zb + 1.9)], L.emit_mat((1.0, 0.60, 0.26), 9.0))
    L.boxes(sc, 'muntin', [(cx - 0.03, cy - 2.06, zb + 0.9), (cx - 0.6, cy - 2.06, zb + 1.37)], [(cx + 0.03, cy - 2.03, zb + 1.9), (cx + 0.6, cy - 2.03, zb + 1.43)], wood)
    L.point_lamp(sc, (cx, cy - 3.0, zb + 1.5), 260, (1.0, 0.62, 0.3), 0.25)
    dark = L.pbr_mat('far', (0.012, 0.02, 0.02), 0.9, haze=hz)     # 먼 숲
    ob, RX, RY, RZ = L.ridge(sc, 'far', 330, float(zf(0, 330)) + 16, 6, 520, 70, 3, dark, drop=22)
    L.conifers(sc, L.scatter(RX, RY, RZ, 1100, 4, r0=0.3), rng.uniform(10, 19, 1100), L.tree_mat((0.012, 0.026, 0.014), snow=0.5, haze=hz), seed=3, name='ft')
    return dict(zn=3.0, sky_key=0.05, hv=hv, sat=0.92, bloom=0.6, bloom_thr=0.9, q=88, stars=dict(n=420, amp=0.3, seed=7),
                fx=dict(snow=1, flick=1, glow=[0.5 + (cx / (cy - 2)) / (s * W / H), 1 - hv - ((zb + 1.4 - hc) / (cy - 2)) / s]))


def _cap(nr=7, ns=14, phi=rad(72)):
    """유리에 맺힌 물방울 하나(바닥 반지름 1). 납작한 면이 카메라 쪽(-Y), 볼록한 면이 바깥(+Y)."""
    R = 1 / math.sin(phi); V = [(0.0, R * (1 - math.cos(phi)), 0.0)]; th = np.linspace(0, 2 * np.pi, ns, endpoint=False); F = []
    for k in range(1, nr + 1):
        p = phi * k / nr; V += [(R * math.sin(p) * math.cos(t), R * (math.cos(p) - math.cos(phi)), R * math.sin(p) * math.sin(t)) for t in th]
    V.append((0.0, 0.0, 0.0)); c = len(V) - 1; ring = lambda k, j: 1 + (k - 1) * ns + j % ns
    for j in range(ns):
        F.append((0, ring(1, j + 1), ring(1, j))); F.append((c, ring(nr, j), ring(nr, j + 1)))
        for k in range(1, nr): F += [(ring(k, j), ring(k, j + 1), ring(k + 1, j + 1)), (ring(k, j), ring(k + 1, j + 1), ring(k + 1, j))]
    return np.array(V), np.array(F)


@scene
def rain_window(sc, W, H, spp):
    """비 맺힌 창: 초점은 유리의 물방울에, 밤거리 불빛은 둥글게 번진다(얕은 심도)."""
    L.setup(sc, W, H, max(64, 3 * spp), bounces=8, adaptive=0, clamp=20); lens, fd, fst = 50, 0.30, 4.0; s = 36 / lens
    L.world_gradient(sc, [(-90, (0.004, 0.006, 0.012)), (0, (0.012, 0.016, 0.03)), (20, (0.008, 0.012, 0.028)), (90, (0.003, 0.005, 0.014))])
    L.camera(sc, (0, 0, 0), lens=lens, dof=(fd, fst), clip=(0.01, 1e4)); rng = np.random.default_rng(12)
    cols = [(1.0, 0.56, 0.20), (1.0, 0.80, 0.52), (1.0, 0.93, 0.82), (1.0, 0.10, 0.05), (0.25, 1.0, 0.75), (1.0, 0.3, 0.7)]
    coc = math.degrees(0.5 * (lens / fst / 1000) / fd)       # 초점이 안 맞아 번지는 원의 각반지름(도)

    Lg = []; pick = [0, 0, 0, 0, 1, 1, 1, 2, 4, 5]   # (가로, 세로(아래 0), 크기°, 색 번호, 밝기)
    for i in range(40):   # 거리의 불빛: 화면 가운데 높이에 띠처럼 모인다
        Lg.append((rng.uniform(-0.05, 1.05), float(np.clip(0.60 + 0.16 * rng.normal(), 0.34, 0.97)), rng.uniform(0.2, 0.5), pick[rng.integers(10)], float(np.clip(rng.lognormal(-1.0, 0.75), 0.12, 1.7))))
    for i in range(6): Lg.append((rng.uniform(0.15, 0.85), rng.uniform(0.2, 0.4), rng.uniform(0.2, 0.35), 3, rng.uniform(0.5, 1.0)))   # 차의 꼬리등
    for i in range(3): Lg.append((rng.uniform(0.2, 0.8), rng.uniform(0.4, 0.5), 0.35, 2, rng.uniform(1.4, 2.0)))                   # 전조등
    for i, (u, v, sz, ci, B) in enumerate(Lg):
        d = 40.0; p = (d * (u - 0.5) * (W / H) * s, d, d * (v - 0.5) * s)
        L.spheres(sc, f'l{i}', [p], [d * math.tan(rad(sz))], L.emit_mat(cols[ci], B * ((sz + coc) / sz) ** 2))
    m = 1100; hw, hh = 0.58 * s * W / H * fd, 0.56 * s * fd; px = rng.uniform(-hw, hw, m); pz = rng.uniform(-hh, hh, m)
    a = np.clip(0.0009 * (1 + rng.pareto(2.2, m)), 0.0008, 0.0065); o = np.argsort(-a); px, pz, a = px[o], pz[o], a[o]; ok = np.ones(m, bool)
    for i in range(1, m):   # 큰 방울부터 놓고, 겹치는 작은 방울은 뺀다
        if (np.hypot(px[:i] - px[i], pz[:i] - pz[i])[ok[:i]] < 0.9 * (a[:i][ok[:i]] + a[i])).any(): ok[i] = False
    px, pz, a = px[ok], pz[ok], a[ok]
    for _ in range(3):      # 흘러내린 자국
        k = rng.integers(25, 70); x = rng.uniform(-hw, hw) + np.cumsum(rng.normal(0, 0.0007, k)); z = rng.uniform(-0.3 * hh, hh) - 0.0015 * np.arange(k)
        r = rng.uniform(0.0006, 0.0009, k); r[-1] = 0.0028; px, pz, a = np.r_[px, x], np.r_[pz, z], np.r_[a, r]
    V0, F0 = _cap(); n = len(a); big = 0.25 * a / 0.0065; sc_ = np.stack([a, 0.73 * a * (1 - big), a * (1 + big)], -1)   # 큰 방울일수록 납작하고 아래로 길다
    V = (np.stack([px, np.full(n, fd), pz], -1)[:, None, :] + V0[None] * sc_[:, None, :]).reshape(-1, 3)
    L.mesh_obj(sc, 'drops', V, (F0[None] + (np.arange(n) * len(V0))[:, None, None]).reshape(-1, 3), L.glass_mat())
    return dict(zn=fd, pkey=(99, 1.0), hv=-1, sat=1.05, bloom=0.5, bloom_thr=1.0, q=88, fx=dict(rain=1, bokeh=1))


@scene
def moon_jar(sc, W, H, spp):
    """백자 달항아리 정물: 흑칠 탁자와 어두운 벽."""
    L.setup(sc, W, H, spp, bounces=6); lens = 70
    L.world_gradient(sc, [(-90, (0.004, 0.0035, 0.003)), (90, (0.006, 0.005, 0.004))]); L.camera(sc, (0, -2.8, 0.42), lens=lens, shift_y=-0.02, dof=(2.8, 5.6))
    prof = L.spline([(0.079, 0.0), (0.082, 0.004), (0.095, 0.02), (0.135, 0.06), (0.180, 0.115), (0.210, 0.175), (0.220, 0.228), (0.212, 0.285), (0.185, 0.345), (0.142, 0.398),
                     (0.110, 0.428), (0.099, 0.441), (0.100, 0.449), (0.103, 0.452), (0.098, 0.452), (0.094, 0.444), (0.094, 0.43), (0.02, 0.425)], 140)
    jm, nt, out = L.mat('glaze'); nz = nt.nodes.new('ShaderNodeTexNoise'); nz.inputs['Scale'].default_value = 3.0; nz.inputs['Detail'].default_value = 5.0
    mx = nt.nodes.new('ShaderNodeMix'); mx.data_type = 'RGBA'; nt.links.new(nz.outputs['Factor'], mx.inputs[0]); mx.inputs[6].default_value = (0.88, 0.855, 0.80, 1); mx.inputs[7].default_value = (0.79, 0.80, 0.78, 1)
    p = L.principled(nt, color=mx.outputs[2], rough=0.26, Coat_Weight=0.7, Coat_Roughness=0.06)
    nt.links.new(L.bump(nt, 220.0, 0.04, 0.001).outputs['Normal'], p.inputs['Normal']); nt.links.new(p.outputs[0], out.inputs['Surface'])
    L.lathe(sc, 'jar', prof, jm, wob=0.008)
    L.quad(sc, 'table', [(-4, -5, 0), (4, -5, 0), (4, 1.2, 0), (-4, 1.2, 0)], L.pbr_mat('lacquer', (0.008, 0.007, 0.008), 0.10, Coat_Weight=1.0, Coat_Roughness=0.03))
    L.quad(sc, 'wall', [(-4, 1.2, 0), (4, 1.2, 0), (4, 1.2, 4), (-4, 1.2, 4)], L.pbr_mat('wall', (0.085, 0.06, 0.045), 0.9, bump_=(30.0, 0.2, 0.004)))
    L.area_lamp(sc, (-1.7, -1.3, 1.9), (0, 0, 0.25), (1.2, 1.6), 230, (1.0, 0.88, 0.75)); L.area_lamp(sc, (1.9, 0.5, 0.9), (0, 0, 0.25), (0.5, 1.2), 50, (0.62, 0.76, 1.0))
    L.spot_lamp(sc, (0.25, -0.3, 2.3), (0.1, 1.2, 0.95), 55, 90, (1.0, 0.8, 0.6))
    return dict(zn=2.6, key=0.06, hv=-1, bloom=0.25, q=90, fx=dict(dust=1, warm=1))


@scene
def sunbeam(sc, W, H, spp):
    """창살을 지나 벽과 마루에 비낀 볕, 낮은 찻상."""
    L.setup(sc, W, H, spp, bounces=6, clamp=4); lens = 35
    L.sun_lamp(sc, 14, -120, 7.0, angle=0.6, color=(1.0, 0.74, 0.48))
    L.world_gradient(sc, [(-90, (0.2, 0.18, 0.15)), (0, (0.6, 0.5, 0.42)), (90, (0.25, 0.32, 0.45))], strength=0.5); L.camera(sc, (0.35, -0.9, 0.8), lens=lens, shift_y=0.02)
    plaster = L.pbr_mat('plaster', (0.72, 0.67, 0.58), 0.92, bump_=(35.0, 0.18, 0.004)); dark = L.pbr_mat('darkwood', (0.07, 0.04, 0.022), 0.45)
    wm, nt, out = L.mat('wood'); N = nt.nodes.new; g = N('ShaderNodeNewGeometry'); mp = N('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (0.6, 14.0, 1.0)
    nt.links.new(g.outputs['Position'], mp.inputs['Vector']); nz = N('ShaderNodeTexNoise'); nz.inputs['Scale'].default_value = 3.0; nz.inputs['Detail'].default_value = 6.0; nt.links.new(mp.outputs[0], nz.inputs['Vector'])
    mx = N('ShaderNodeMix'); mx.data_type = 'RGBA'; mx.inputs[6].default_value = (0.15, 0.08, 0.038, 1); mx.inputs[7].default_value = (0.36, 0.21, 0.105, 1)
    nt.links.new(M(nt, 'MULTIPLY_ADD', g.outputs['Random Per Island'], 0.5, M(nt, 'MULTIPLY', nz.outputs['Factor'], 0.5)), mx.inputs[0])
    nt.links.new(L.principled(nt, color=mx.outputs[2], rough=0.34, Coat_Weight=0.25, Coat_Roughness=0.15).outputs[0], out.inputs['Surface'])
    ys = np.arange(-3.0, 3.0, 0.14); L.boxes(sc, 'floor', np.stack([0 * ys - 4, ys, 0 * ys - 0.05], -1), np.stack([0 * ys + 5, ys + 0.137, 0 * ys], -1), wm)
    L.quad(sc, 'wall', [(-4, 3, 0), (5, 3, 0), (5, 3, 4), (-4, 3, 4)], plaster)
    y0, y1, z0, z1 = 0.0, 2.6, 0.3, 2.5    # 왼쪽 벽의 창 구멍
    L.boxes(sc, 'shell', [(-2.1, -3, 0), (-2.1, -3, z1), (-2.1, -3, z0), (-2.1, y1, z0), (-4, -3.2, 3.0), (5, -3, 0), (-4, -3.2, 0)],
            [(-2.0, 3, z0), (-2.0, 3, 3.0), (-2.0, y0, z1), (-2.0, 3, z1), (5.2, 3.2, 3.2), (5.2, 3, 3), (5.2, -3, 3)], plaster)
    by = np.arange(y0, y1 + 0.01, 0.085); bz = np.arange(z0, z1 + 0.01, 0.17)
    L.boxes(sc, 'lattice', np.r_[np.stack([0 * by - 2.06, by - 0.009, 0 * by + z0], -1), np.stack([0 * bz - 2.06, 0 * bz + y0, bz - 0.009], -1)],
            np.r_[np.stack([0 * by - 2.04, by + 0.009, 0 * by + z1], -1), np.stack([0 * bz - 2.04, 0 * bz + y1, bz + 0.009], -1)], dark)
    L.boxes(sc, 'table', [(0.08, 1.70, 0.19), (0.14, 1.76, 0.0)], [(0.76, 2.16, 0.23), (0.70, 2.10, 0.19)], dark)
    L.lathe(sc, 'cup', L.spline([(0.028, 0.0), (0.040, 0.006), (0.046, 0.03), (0.048, 0.068), (0.046, 0.07), (0.044, 0.066), (0.043, 0.056), (0.002, 0.054)], 40),
            L.pbr_mat('celadon', (0.50, 0.66, 0.58), 0.22, Coat_Weight=0.6, Coat_Roughness=0.05), seg=64, loc=(0.34, 1.90, 0.23))
    L.lathe(sc, 'vase', L.spline([(0.03, 0.0), (0.045, 0.01), (0.055, 0.06), (0.05, 0.11), (0.022, 0.15), (0.016, 0.19), (0.02, 0.2), (0.014, 0.2), (0.012, 0.19), (0.001, 0.185)], 48),
            L.pbr_mat('porcelain', (0.85, 0.83, 0.78), 0.25, Coat_Weight=0.6, Coat_Roughness=0.06), seg=64, loc=(0.57, 1.99, 0.23))
    return dict(zn=2.2, key=0.12, hv=-1, sat=1.05, bloom=0.3, fx=dict(dust=1, warm=1))


@scene
def sand(sc, W, H, spp):
    """고른 모래와 돌: 낮은 볕이 갈퀴 자국을 가로질러 비춘다."""
    L.setup(sc, W, H, spp, bounces=4); lens, hc, a = 45, 1.15, rad(-30)
    L.sun_lamp(sc, 15, -30, 4.0, angle=0.8, color=(1.0, 0.78, 0.56))
    L.world_gradient(sc, [(-90, (0.2, 0.2, 0.22)), (0, (0.55, 0.5, 0.48)), (30, (0.35, 0.42, 0.55)), (90, (0.2, 0.3, 0.5))], strength=0.5)
    L.camera(sc, (0, 0, hc), rot=(math.pi / 2 + a, 0, 0), lens=lens, dof=(2.0, 4.0))
    X, Y, cell = L.proj_grid(W, H, lens, 0, hc, cols=760, rows=1150, pitch=a, v0=-0.03, v1=1.03)
    st = [(-0.35, 2.3, 0.42, 0.34, 0.26), (0.55, 3.6, 0.30, 0.26, 0.2), (0.15, 1.75, 0.13, 0.11, 0.08)]; ph = Y.copy()
    for x, y, sx, sy, sz in st:   # 돌 둘레는 동심원, 멀어지면 곧은 줄
        r = np.hypot((X - x) / sx, (Y - y) / sy) * (sx + sy) / 2; w = np.clip((0.34 + (sx + sy) / 2 - r) / 0.16, 0, 1); w = w * w * (3 - 2 * w); ph = ph * (1 - w) + r * w
    Z = 0.008 * (0.5 + 0.5 * np.cos(2 * np.pi * ph / 0.06)) * np.clip((0.018 - cell) / 0.008, 0, 1) + 0.0006 * L.tile_sample(L.fbm2(256, 1.0, 8), X / 0.5, Y / 0.5)
    L.grid_mesh(sc, 'sand', X, Y, Z, L.pbr_mat('sand', (0.62, 0.56, 0.47), 0.9, bump_=(900.0, 0.3, 0.0008)))
    rock = L.pbr_mat('rock', (0.09, 0.09, 0.085), 0.7, bump_=(22.0, 0.6, 0.01))
    for i, (x, y, sx, sy, sz) in enumerate(st): L.stone(sc, f'st{i}', (x, y, 0.3 * sz), (sx, sy, sz), 30 + i, rock)
    return dict(zn=0.95, key=0.2, hv=-1, sat=0.95, bloom=0.15, fx=dict(dust=1, warm=1))


if __name__ == '__main__':
    ap = argparse.ArgumentParser(); ap.add_argument('--scene', default='all'); ap.add_argument('--w', type=int, default=720); ap.add_argument('--h', type=int, default=1280)
    ap.add_argument('--spp', type=int, default=72); ap.add_argument('--out', default='build/r/out'); A = ap.parse_args(); os.makedirs(A.out, exist_ok=True)
    for name in (list(SCENES) if A.scene == 'all' else A.scene.split(',')):
        t = time.time()
        try:
            sc = L.reset(); info = SCENES[name](sc, A.w, A.h, A.spp); t1 = time.time(); L.render(sc, f'{A.out}/{name}.exr'); t2 = time.time()
            L.render_aux(sc, f'{A.out}/{name}-aux.exr', info['zn']); json.dump(info, open(f'{A.out}/{name}.json', 'w'))
            msg = f'{name} ok build {t1 - t:.0f}s render {t2 - t1:.0f}s aux {time.time() - t2:.0f}s'
        except Exception as e:
            msg = f'{name} FAIL {type(e).__name__}: {e} @ ' + traceback.format_exc().strip().splitlines()[-3].strip()[:160]
        open(f'{A.out}/status.txt', 'a').write(msg + '\n')
