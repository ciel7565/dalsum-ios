"""달숨 풍경 렌더 도구 (Blender bpy + Cycles).
사진을 쓰지 않고 장면(바다·능선·나무·정물)을 직접 만들어 광선 추적으로 계산한다.
좌표: 카메라는 +Y 를 보고, +X 가 오른쪽, +Z 가 위. 길이는 미터."""
import math, numpy as np, bpy, bmesh
from mathutils import Vector

_AUX = {}
rad = math.radians


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True); _AUX.clear(); return bpy.context.scene


def setup(sc, w, h, spp, bounces=5, clamp=6.0, adaptive=0.025, denoise=True, threads=2):
    sc.render.engine = 'CYCLES'; c = sc.cycles; c.device = 'CPU'
    c.samples = spp; c.use_adaptive_sampling = adaptive > 0; c.adaptive_threshold = adaptive or 0.01
    c.max_bounces = bounces; c.diffuse_bounces = min(bounces, 4); c.glossy_bounces = min(bounces, 4)
    c.transmission_bounces = bounces; c.transparent_max_bounces = 16
    c.sample_clamp_indirect = clamp; c.caustics_reflective = False; c.caustics_refractive = False
    c.use_denoising = denoise; c.denoiser = 'OPENIMAGEDENOISE'
    r = sc.render; r.resolution_x = w; r.resolution_y = h; r.resolution_percentage = 100
    r.threads_mode = 'FIXED'; r.threads = threads


# ── 노드 도우미
def M(nt, op, a, b=None, c=None):
    """수학 노드 하나. 인자는 숫자이거나 다른 노드의 출력."""
    n = nt.nodes.new('ShaderNodeMath'); n.operation = op
    for i, x in enumerate((a, b, c)):
        if x is None: continue
        if isinstance(x, (int, float)): n.inputs[i].default_value = float(x)
        else: nt.links.new(x, n.inputs[i])
    return n.outputs[0]


def ramp(nt, v, a, b, lo=0.0, hi=1.0):
    """a..b 구간을 lo..hi 로 부드럽게 잇는다(a < b)."""
    n = nt.nodes.new('ShaderNodeMapRange'); n.interpolation_type = 'SMOOTHSTEP'; nt.links.new(v, n.inputs[0])
    for i, x in zip((1, 2, 3, 4), (a, b, lo, hi)): n.inputs[i].default_value = x
    return n.outputs[0]


def mat(name):
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree; nt.nodes.clear()
    return m, nt, nt.nodes.new('ShaderNodeOutputMaterial')


def principled(nt, color=(0.8, 0.8, 0.8), rough=0.5, **kw):
    p = nt.nodes.new('ShaderNodeBsdfPrincipled')
    for k, v in dict(Base_Color=color, Roughness=rough, **kw).items():
        s = p.inputs[k.replace('_', ' ')]
        if isinstance(v, bpy.types.NodeSocket): nt.links.new(v, s)
        elif s.type == 'RGBA': s.default_value = (*v, 1)
        else: s.default_value = v
    return p


def bump(nt, scale, strength, dist, detail=4.0, stretch=None):
    N = nt.nodes.new; src = N('ShaderNodeNewGeometry').outputs['Position']
    if stretch:
        mp = N('ShaderNodeMapping'); mp.inputs['Scale'].default_value = stretch; nt.links.new(src, mp.inputs['Vector']); src = mp.outputs[0]
    nz = N('ShaderNodeTexNoise'); nz.inputs['Scale'].default_value = scale; nz.inputs['Detail'].default_value = detail
    nt.links.new(src, nz.inputs['Vector']); b = N('ShaderNodeBump'); nt.links.new(nz.outputs['Factor'], b.inputs['Height'])
    b.inputs['Strength'].default_value = strength; b.inputs['Distance'].default_value = dist; return b


def add_haze(nt, sh, k, mist=0.0, h0=0.0, hs=100.0, color=None):
    """거리 안개. 멀수록, 낮을수록 짙다: fac = 1 - exp(-(d/k)·(1 + mist·exp((h0-z)/hs))).
    color 가 없으면 그 자리가 투명해져 뒤의 하늘빛이 비친다(먼 산이 하늘색으로 녹는 효과)."""
    N = nt.nodes.new; t = M(nt, 'DIVIDE', N('ShaderNodeCameraData').outputs['View Distance'], k)
    if mist:
        sep = N('ShaderNodeSeparateXYZ'); nt.links.new(N('ShaderNodeNewGeometry').outputs['Position'], sep.inputs[0])
        e = M(nt, 'MINIMUM', M(nt, 'EXPONENT', M(nt, 'DIVIDE', M(nt, 'SUBTRACT', h0, sep.outputs['Z']), hs)), 40.0)
        t = M(nt, 'MULTIPLY', t, M(nt, 'MULTIPLY_ADD', e, mist, 1.0))
    fac = M(nt, 'SUBTRACT', 1.0, M(nt, 'EXPONENT', M(nt, 'MULTIPLY', t, -1.0)))
    if color is None: hz = N('ShaderNodeBsdfTransparent')
    else: hz = N('ShaderNodeEmission'); hz.inputs['Color'].default_value = (*color, 1)
    mix = N('ShaderNodeMixShader'); nt.links.new(fac, mix.inputs[0]); nt.links.new(sh, mix.inputs[1]); nt.links.new(hz.outputs[0], mix.inputs[2])
    return mix.outputs[0]


def pbr_mat(name, color, rough, haze=None, bump_=None, **kw):
    m, nt, out = mat(name); p = principled(nt, color=color, rough=rough, **kw)
    if bump_: nt.links.new(bump(nt, *bump_).outputs['Normal'], p.inputs['Normal'])
    sh = add_haze(nt, p.outputs[0], **haze) if haze else p.outputs[0]
    nt.links.new(sh, out.inputs['Surface']); return m


def emit_mat(color, strength):
    m, nt, out = mat('emit'); e = nt.nodes.new('ShaderNodeEmission'); e.inputs['Color'].default_value = (*color, 1)
    e.inputs['Strength'].default_value = strength; nt.links.new(e.outputs[0], out.inputs['Surface']); return m


def glass_mat(ior=1.333):
    m, nt, out = mat('glass'); g = nt.nodes.new('ShaderNodeBsdfGlass'); g.inputs['IOR'].default_value = ior
    g.inputs['Roughness'].default_value = 0.0; nt.links.new(g.outputs[0], out.inputs['Surface']); return m


def water_mat(body=(0.012, 0.035, 0.05), rough_near=0.05, far=(0.25, 0.04), micro=0.02, micro_scale=8.0, stretch=None, haze=None):
    """물. 멀수록 거칠게 해서, 화면 한 점 안에 뭉개진 잔물결이 빛을 길게 흩는 모습(윤슬)을 낸다."""
    m, nt, out = mat('water'); d = nt.nodes.new('ShaderNodeCameraData').outputs['View Distance']
    r = M(nt, 'ADD', M(nt, 'ADD', rough_near, ramp(nt, d, 6, 30, 0, far[0])), ramp(nt, d, 30, 300, 0, far[1]))
    p = principled(nt, color=body, rough=r, IOR=1.333)
    if micro:
        b = bump(nt, micro_scale, 1.0, micro, 3.0, stretch); nt.links.new(ramp(nt, d, 2, 40, 1.0, 0.0), b.inputs['Strength'])
        nt.links.new(b.outputs['Normal'], p.inputs['Normal'])
    sh = add_haze(nt, p.outputs[0], **haze) if haze else p.outputs[0]
    nt.links.new(sh, out.inputs['Surface']); return m


def tree_mat(color, snow=0.0, haze=None, rough=0.85):
    """나무. snow 가 있으면 위를 보는 면에 눈이 얹힌다."""
    m, nt, out = mat('tree'); N = nt.nodes.new; col = color
    if snow > 0:
        g = N('ShaderNodeNewGeometry'); sep = N('ShaderNodeSeparateXYZ'); nt.links.new(g.outputs['Normal'], sep.inputs[0])
        nz = N('ShaderNodeTexNoise'); nz.inputs['Scale'].default_value = 1.3; nt.links.new(g.outputs['Position'], nz.inputs['Vector'])
        f = ramp(nt, M(nt, 'ADD', sep.outputs['Z'], M(nt, 'MULTIPLY', nz.outputs['Factor'], 0.5)), 0.95 - snow, 1.15 - snow)
        mx = N('ShaderNodeMix'); mx.data_type = 'RGBA'; nt.links.new(f, mx.inputs[0])
        mx.inputs[6].default_value = (*color, 1); mx.inputs[7].default_value = (0.82, 0.86, 0.92, 1); col = mx.outputs[2]
    p = principled(nt, color=col, rough=rough); sh = add_haze(nt, p.outputs[0], **haze) if haze else p.outputs[0]
    nt.links.new(sh, out.inputs['Surface']); return m


# ── 하늘과 빛
def sun_dir(elev, az):
    """해·달이 있는 쪽의 방향. az 는 +Y 가 0, 오른쪽(+X)이 양수(도)."""
    e, a = rad(elev), rad(az); return Vector((math.cos(e) * math.sin(a), math.cos(e) * math.cos(a), math.sin(e)))


def _world(sc):
    w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True; w.node_tree.nodes.clear(); return w.node_tree


def sky_probe(sc, az=0.0, elev=1.2, path='/tmp/dalsum-sky-probe.exr'):
    """지평선 바로 위 하늘빛을 재 온다(가로 24칸짜리 아주 작은 그림을 한 번 계산해 중간값을 쓴다)."""
    r = sc.render; c = sc.cycles; keep = (r.resolution_x, r.resolution_y, c.samples, c.use_denoising, sc.camera)
    ob = camera(sc, (0, 0, 0), look=tuple(sun_dir(elev, az) * 100), lens=85)
    r.resolution_x, r.resolution_y, c.samples, c.use_denoising = 24, 2, 8, False
    render(sc, path); col = np.median(read_exr(path).reshape(-1, 3), 0)
    bpy.data.objects.remove(ob); r.resolution_x, r.resolution_y, c.samples, c.use_denoising, sc.camera = keep
    return tuple(float(v) for v in col)


def world_sky(sc, elev, rot=0.0, strength=0.05, aerosol=1.5, air=1.0, ozone=1.0, size=0.545, disc=True, az=0.0):
    """물리 기반 하늘(대기 산란 계산). elev·rot 은 해의 고도와 방위(도), size 는 해의 겉보기 지름(도).
    지평선 아래는 지평선 바로 위의 하늘빛 한 가지로 채운다. 그래야 안개 낀 먼 산과 수평선이 하늘로 자연스럽게 녹는다."""
    def build(below):
        nt = _world(sc); N = nt.nodes.new
        sky = N('ShaderNodeTexSky'); sky.sky_type = 'MULTIPLE_SCATTERING'; sky.sun_elevation = rad(elev); sky.sun_rotation = rad(rot)
        sky.sun_disc = disc; sky.sun_size = rad(size); sky.air_density = air; sky.aerosol_density = aerosol; sky.ozone_density = ozone
        col = sky.outputs['Color']
        if below is not None:
            sep = N('ShaderNodeSeparateXYZ'); nt.links.new(N('ShaderNodeTexCoord').outputs['Generated'], sep.inputs[0])
            mx = N('ShaderNodeMix'); mx.data_type = 'RGBA'; nt.links.new(M(nt, 'LESS_THAN', sep.outputs['Z'], 0.0), mx.inputs[0])
            nt.links.new(col, mx.inputs[6]); mx.inputs[7].default_value = (*below, 1); col = mx.outputs[2]
        bg = N('ShaderNodeBackground'); bg.inputs['Strength'].default_value = strength; nt.links.new(col, bg.inputs['Color'])
        nt.links.new(bg.outputs[0], N('ShaderNodeOutputWorld').inputs['Surface'])
    build(None); hz = tuple(v / strength for v in sky_probe(sc, az)); build(hz); return hz


def world_gradient(sc, stops, glows=(), strength=1.0):
    """고도(도)에 따른 색 띠로 만든 하늘. glows: [(방향, 좁기, 색, 세기)] 로 해·달 둘레의 빛무리를 더한다."""
    nt = _world(sc); N = nt.nodes.new; tc = N('ShaderNodeTexCoord').outputs['Generated']
    sep = N('ShaderNodeSeparateXYZ'); nt.links.new(tc, sep.inputs[0]); z = sep.outputs['Z']
    # 지평선 근처를 촘촘히 쓰려고 sqrt 로 편다
    t = M(nt, 'MULTIPLY_ADD', M(nt, 'MULTIPLY', M(nt, 'POWER', M(nt, 'ABSOLUTE', z), 0.5), M(nt, 'SIGN', z)), 0.5, 0.5)
    cr = N('ShaderNodeValToRGB'); nt.links.new(t, cr.inputs['Factor']); els = cr.color_ramp.elements
    for i, (e, c) in enumerate(stops):
        p = 0.5 + 0.5 * math.copysign(math.sqrt(abs(math.sin(rad(e)))), e)
        el = els[i] if i < 2 else els.new(p); el.position = p; el.color = (*c, 1)
    bg = N('ShaderNodeBackground'); bg.inputs['Strength'].default_value = strength; nt.links.new(cr.outputs['Color'], bg.inputs['Color']); sh = bg.outputs[0]
    for d, ex, col, st in glows:
        dn = N('ShaderNodeVectorMath'); dn.operation = 'DOT_PRODUCT'; nt.links.new(tc, dn.inputs[0]); dn.inputs[1].default_value = Vector(d).normalized()
        g = N('ShaderNodeBackground'); g.inputs['Color'].default_value = (*col, 1)
        nt.links.new(M(nt, 'MULTIPLY', M(nt, 'POWER', M(nt, 'MAXIMUM', dn.outputs['Value'], 0.0), ex), st), g.inputs['Strength'])
        a = N('ShaderNodeAddShader'); nt.links.new(sh, a.inputs[0]); nt.links.new(g.outputs[0], a.inputs[1]); sh = a.outputs[0]
    nt.links.new(sh, N('ShaderNodeOutputWorld').inputs['Surface'])


def _lamp(sc, kind, energy, color):
    L = bpy.data.lights.new(kind, kind); L.energy = energy; L.color = color
    ob = bpy.data.objects.new(kind, L); sc.collection.objects.link(ob); return L, ob


def _aim(ob, loc, look):
    ob.location = loc; ob.rotation_euler = (Vector(look) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()


def sun_lamp(sc, elev, az, strength, angle=0.53, color=(1, 1, 1)):
    d = sun_dir(elev, az); L, ob = _lamp(sc, 'SUN', strength, color); L.angle = rad(angle)
    ob.rotation_euler = (-d).to_track_quat('-Z', 'Y').to_euler(); return d


def area_lamp(sc, loc, look, size, energy, color=(1, 1, 1)):
    L, ob = _lamp(sc, 'AREA', energy, color); L.shape = 'RECTANGLE'; L.size, L.size_y = size; _aim(ob, loc, look)


def spot_lamp(sc, loc, look, cone, energy, color=(1, 1, 1), radius=0.1):
    L, ob = _lamp(sc, 'SPOT', energy, color); L.spot_size = rad(cone); L.spot_blend = 1.0; L.shadow_soft_size = radius; _aim(ob, loc, look)


def point_lamp(sc, loc, energy, color=(1, 1, 1), radius=0.2):
    L, ob = _lamp(sc, 'POINT', energy, color); L.shadow_soft_size = radius; ob.location = loc


def camera(sc, loc, rot=None, look=None, lens=40, shift_y=0.0, dof=None, clip=(0.05, 3e5)):
    cd = bpy.data.cameras.new('cam'); ob = bpy.data.objects.new('cam', cd); sc.collection.objects.link(ob); sc.camera = ob
    if look is not None: _aim(ob, loc, look)
    else: ob.location = loc; ob.rotation_euler = rot or (math.pi / 2, 0, 0)
    cd.lens = lens; cd.sensor_width = 36; cd.shift_y = shift_y; cd.clip_start, cd.clip_end = clip
    if dof: cd.dof.use_dof = True; cd.dof.focus_distance, cd.dof.aperture_fstop = dof
    return ob


# ── 메시
def mesh_obj(sc, name, V, F, material=None, smooth=True, aux=0.0):
    me = bpy.data.meshes.new(name); me.from_pydata(np.asarray(V, float), [], F if isinstance(F, list) else np.asarray(F)); me.update()
    if smooth: me.shade_smooth()
    if material: me.materials.append(material)
    ob = bpy.data.objects.new(name, me); sc.collection.objects.link(ob); ob['aux'] = aux; return ob


def grid_mesh(sc, name, X, Y, Z, material=None, aux=0.0):
    R, C = X.shape; i = np.arange(R * C).reshape(R, C)
    F = np.stack([i[:-1, :-1], i[:-1, 1:], i[1:, 1:], i[1:, :-1]], -1).reshape(-1, 4)
    return mesh_obj(sc, name, np.stack([X, Y, Z], -1).reshape(-1, 3), F, material, True, aux)


def quad(sc, name, pts, material, aux=0.0):
    return mesh_obj(sc, name, pts, [(0, 1, 2, 3)], material, False, aux)


_BV = np.array([[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0], [0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]], float)
_BF = np.array([[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]])


def boxes(sc, name, lo, hi, material, aux=0.0):
    lo = np.atleast_2d(np.asarray(lo, float)); hi = np.atleast_2d(np.asarray(hi, float)); n = len(lo)
    V = (lo[:, None, :] + _BV[None] * (hi - lo)[:, None, :]).reshape(-1, 3)
    return mesh_obj(sc, name, V, (_BF[None] + (np.arange(n) * 8)[:, None, None]).reshape(-1, 4), material, False, aux)


def ico(sub=2):
    bm = bmesh.new(); bmesh.ops.create_icosphere(bm, subdivisions=sub, radius=1.0)
    V = np.array([v.co[:] for v in bm.verts]); F = np.array([[v.index for v in f.verts] for f in bm.faces]); bm.free(); return V, F


def spheres(sc, name, C, R, material, sub=2, aux=0.0):
    V0, F0 = ico(sub); C = np.asarray(C, float); n = len(C); R = np.asarray(R, float).reshape(n, -1)[:, None, :]
    V = (C[:, None, :] + V0[None] * R).reshape(-1, 3)
    return mesh_obj(sc, name, V, (F0[None] + (np.arange(n) * len(V0))[:, None, None]).reshape(-1, 3), material, True, aux)


def stone(sc, name, loc, size, seed, material, sub=4):
    V, F = ico(sub); rng = np.random.default_rng(seed); D = np.zeros(len(V))
    for i in range(12):
        d = rng.normal(size=3); d /= np.linalg.norm(d)
        D += rng.uniform(0.05, 0.15) / (1 + 0.35 * i) * np.cos((V @ d) * rng.uniform(1.2, 2.4) * (1 + 0.5 * i) + rng.uniform(0, 6.283))
    return mesh_obj(sc, name, V * (1 + D)[:, None] * np.asarray(size, float)[None, :] + np.asarray(loc, float)[None, :], F, material)


def spline(pts, n=96):
    """점들을 부드럽게 잇는 곡선(Catmull-Rom)."""
    P = np.asarray(pts, float); t = np.linspace(0, len(P) - 1, n); i = np.clip(np.floor(t).astype(int), 0, len(P) - 2); f = (t - i)[:, None]
    p0 = P[np.clip(i - 1, 0, len(P) - 1)]; p1 = P[i]; p2 = P[i + 1]; p3 = P[np.clip(i + 2, 0, len(P) - 1)]
    return 0.5 * (2 * p1 + (p2 - p0) * f + (2 * p0 - 5 * p1 + 4 * p2 - p3) * f * f + (3 * p1 - p0 - 3 * p2 + p3) * f ** 3)


def lathe(sc, name, prof, material, seg=128, wob=0.0, loc=(0, 0, 0)):
    """물레: (반지름, 높이) 옆선을 돌려 그릇을 만든다. wob 는 손으로 빚은 듯한 미세한 찌그러짐."""
    prof = np.asarray(prof, float); R = len(prof); th = np.linspace(0, 2 * np.pi, seg, endpoint=False)[None, :]
    r = prof[:, 0:1] * (1 + wob * (0.6 * np.cos(2 * th + 0.7 + 3 * prof[:, 1:2]) + 0.4 * np.cos(3 * th + 2.1)))
    V = np.stack([r * np.cos(th) + loc[0], r * np.sin(th) + loc[1], prof[:, 1:2] + loc[2] + 0 * th], -1).reshape(-1, 3)
    i = np.arange(R * seg).reshape(R, seg); j = np.roll(i, -1, axis=1)
    return mesh_obj(sc, name, V, np.stack([i[:-1], j[:-1], j[1:], i[1:]], -1).reshape(-1, 4), material)


# ── 잡음과 지형
def fbm1(n, a=1.25, seed=0, kmin=1.0):
    rng = np.random.default_rng(seed); k = np.abs(np.fft.fftfreq(n) * n); k[0] = 1e9; amp = k ** -a; amp[k < kmin] = 0
    z = np.fft.ifft(amp * np.exp(2j * np.pi * rng.random(n))).real; return z / z.std()


def fbm2(n=256, a=1.8, seed=0, kmin=1.0):
    """이어 붙여도 이음매가 없는 2차원 잡음 타일(표준편차 1)."""
    rng = np.random.default_rng(seed); f = np.fft.fftfreq(n) * n; k = np.hypot(*np.meshgrid(f, f)); k[0, 0] = 1e9
    amp = k ** -a; amp[k < kmin] = 0; z = np.fft.ifft2(amp * np.exp(2j * np.pi * rng.random((n, n)))).real; return z / z.std()


def tile_sample(T, u, v):
    n = T.shape[0]; u, v = np.broadcast_arrays(u, v); x = (u % 1.0) * n; y = (v % 1.0) * n
    x0 = np.floor(x).astype(int) % n; y0 = np.floor(y).astype(int) % n; x1 = (x0 + 1) % n; y1 = (y0 + 1) % n; fx = x - np.floor(x); fy = y - np.floor(y)
    return (T[y0, x0] * (1 - fx) + T[y0, x1] * fx) * (1 - fy) + (T[y1, x0] * (1 - fx) + T[y1, x1] * fx) * fy


def proj_grid(W, H, lens, shift_y, hc, cols=800, rows=640, dmax=60000.0, pitch=0.0, v0=-0.04, v1=9.0, u0=-0.08, u1=1.08):
    """화면에서 고르게 보이도록 바닥(z=0)에 까는 격자. 가까운 곳은 촘촘하고 먼 곳은 성기다."""
    s = 36.0 / lens; vh = 0.5 - shift_y - math.tan(pitch) / s
    v = np.linspace(v0, min(v1, vh - hc / (dmax * s)), rows)[:, None]; u = np.linspace(u0, u1, cols)[None, :]
    nx = (u - 0.5) * (W / H) * s; ny = (v - 0.5 + shift_y) * s; ca, sa = math.cos(pitch), math.sin(pitch)
    t = hc / -(ny * ca + sa); X = nx * t; Y = (ca - ny * sa) * t + 0 * nx
    cell = np.maximum(np.gradient(np.hypot(X, Y), axis=0), np.gradient(X, axis=1))
    return X, Y, cell


BANDS = [(100, 400, 0.05), (25, 100, 0.06), (6.4, 25, 0.045), (1.6, 6.4, 0.022), (0.4, 1.6, 0.008), (0.1, 0.4, 0.0025)]


def ocean(X, Y, cell, wind=0.3, seed=1, gain=1.0, p=2.0):
    """파도 높이. 파장 띠마다 따로 만든 타일을 겹치되, 격자가 못 따라가는 잔물결은 뺀다(나머지는 재질의 거칠기가 맡는다)."""
    Z = np.zeros_like(X)
    for i, (l0, l1, rms) in enumerate(BANDS):
        w = np.clip((l1 / 3 - cell) / (l1 / 3 - l0 / 3), 0, 1)
        if w.max() <= 0: continue
        n = 256; Lt = 4.0 * l1; rng = np.random.default_rng(seed + i); f = np.fft.fftfreq(n) * n
        KX, KY = np.meshgrid(f, f); k = np.hypot(KX, KY); k[0, 0] = 1e9; lam = Lt / k
        amp = k ** -2.0 * ((lam >= l0) & (lam <= l1)) * np.abs(np.cos(np.arctan2(KY, KX) - wind)) ** p
        T = np.fft.ifft2(amp * np.exp(2j * np.pi * rng.random((n, n)))).real; T *= rms / (T.std() + 1e-12)
        ca, sa = math.cos(0.7 * i), math.sin(0.7 * i)
        Z += w * tile_sample(T, (X * ca + Y * sa) / Lt, (Y * ca - X * sa) / Lt)
    return Z * gain


def ridge(sc, name, y0, cz, amp, width, depth, seed, material, drop, nx=520, ny=90, x0=0.0, rough=1.9, fine=0.05, gully=0.35):
    """y0 거리에 놓인 능선 한 줄. 마루선(하늘과 닿는 선)은 완만하게 굽이치는 1차원 잡음, 비탈은 카메라 쪽으로 흘러내린다."""
    x = np.linspace(x0 - width / 2, x0 + width / 2, nx)[None, :]; t = np.linspace(0, 1, ny)[:, None]; dn = 1 - t
    crest = cz + amp * (fbm1(nx, rough, seed, kmin=1) + fine * fbm1(nx, 1.5, seed + 3, kmin=5))[None, :]
    G = tile_sample(fbm2(256, 1.5, seed + 7), x / (1.3 * depth), dn * 0.8)
    Z = crest - drop * dn ** 1.25 + gully * amp * G * np.minimum(1, dn * 5)
    X = x + 0 * t; Y = y0 - depth * dn + 0 * x
    return grid_mesh(sc, name, X, Y, Z, material), X, Y, Z


def scatter(X, Y, Z, n, seed=0, r0=0.0, r1=1.0):
    """격자 면 위의 무작위 점 n 개. r0..r1 은 행(아래 0, 마루 1) 범위."""
    rng = np.random.default_rng(seed); R, C = X.shape
    r = (r0 + (r1 - r0) * rng.random(n)) * (R - 1.001); c = rng.random(n) * (C - 1.001); ri = r.astype(int); ci = c.astype(int); fr = r - ri; fc = c - ci
    s = lambda A: (A[ri, ci] * (1 - fc) + A[ri, ci + 1] * fc) * (1 - fr) + (A[ri + 1, ci] * (1 - fc) + A[ri + 1, ci + 1] * fc) * fr
    return np.stack([s(X), s(Y), s(Z)], -1)


def conifers(sc, P, Hh, material, seed=0, tiers=6, seg=8, name='trees', width=0.2):
    """침엽수 숲. 나무 한 그루는 가지 층을 겹겹이 쌓은 모양이다(층마다 가지 끝이 처진 별 모양 치마). 전부 한 덩어리 메시로 만든다."""
    rng = np.random.default_rng(seed); P = np.asarray(P, float); Hh = np.asarray(Hh, float); n = len(P)
    th = np.linspace(0, 2 * np.pi, seg, endpoint=False)[None, :]; js = np.arange(seg)[None, :]; tip = (js % 2 == 0); V = []; F = []; base = 0
    fat = width * (0.8 + 0.4 * rng.random((n, 1)))
    for t in range(tiers):
        u = t / tiers; f0 = 0.07 + 0.82 * u; f1 = 1.0 if t == tiers - 1 else min(1.0, f0 + 0.34 - 0.14 * u)
        ang = th + rng.random((n, 1)) * 6.283 + 0.2 * rng.normal(size=(n, seg))
        rr = Hh[:, None] * fat * (1 - u) ** 0.85 * np.where(tip, 1.0, 0.55) * (0.75 + 0.5 * rng.random((n, seg)))
        zz = P[:, 2:3] + Hh[:, None] * (f0 - np.where(tip, 0.045, 0.0) * (1 - u) - 0.02 * rng.random((n, seg)))
        ring = np.stack([P[:, 0:1] + rr * np.cos(ang), P[:, 1:2] + rr * np.sin(ang), zz], -1)
        apex = np.stack([P[:, 0], P[:, 1], P[:, 2] + Hh * f1], -1)[:, None, :]
        V.append(np.concatenate([ring, apex], 1).reshape(-1, 3)); idx = base + (np.arange(n) * (seg + 1))[:, None]
        F.append(np.stack([idx + js, idx + (js + 1) % seg, idx + seg + 0 * js], -1).reshape(-1, 3)); base += n * (seg + 1)
    return mesh_obj(sc, name, np.concatenate(V), np.concatenate(F), material, smooth=False)


# ── 계산과 읽기
def render(sc, path):
    r = sc.render; s = r.image_settings; s.media_type = 'IMAGE'; s.file_format = 'OPEN_EXR'; s.color_mode = 'RGB'; s.color_depth = '16'; s.exr_codec = 'ZIP'
    r.filepath = path; bpy.ops.render.render(write_still=True)


def _aux_mat(zn, flag):
    if (zn, flag) not in _AUX:
        m, nt, out = mat('aux'); N = nt.nodes.new
        c = N('ShaderNodeCombineXYZ'); c.inputs[1].default_value = flag
        nt.links.new(M(nt, 'MINIMUM', M(nt, 'DIVIDE', zn, N('ShaderNodeCameraData').outputs['View Z Depth']), 1.0), c.inputs[0])
        e = N('ShaderNodeEmission'); nt.links.new(c.outputs[0], e.inputs['Color']); nt.links.new(e.outputs[0], out.inputs['Surface']); _AUX[(zn, flag)] = m
    return _AUX[(zn, flag)]


def render_aux(sc, path, zn):
    """움직임에 쓸 보조 그림. 빨강 = 가까움(zn/거리), 초록 = 물, 파랑 = 하늘. 절반 크기로 빠르게 계산한다."""
    for ob in sc.objects:
        if ob.type == 'LIGHT': ob.hide_render = True
        elif ob.type == 'MESH':
            if ob.get('aux_hide'): ob.hide_render = True; continue
            ob.data.materials.clear(); ob.data.materials.append(_aux_mat(float(zn), float(ob.get('aux', 0.0))))
    nt = _world(sc); bg = nt.nodes.new('ShaderNodeBackground'); bg.inputs['Color'].default_value = (0, 0, 1, 1)
    nt.links.new(bg.outputs[0], nt.nodes.new('ShaderNodeOutputWorld').inputs['Surface'])
    c = sc.cycles; c.samples = 6; c.use_adaptive_sampling = False; c.use_denoising = False; c.max_bounces = 0
    sc.camera.data.dof.use_dof = False; sc.render.resolution_percentage = 50; render(sc, path)


def read_exr(path):
    """선형 빛 값 그대로 읽는다. (높이, 너비, 3), 첫 줄이 맨 위."""
    img = bpy.data.images.load(path); w, h = img.size; a = np.empty(w * h * 4, np.float32); img.pixels.foreach_get(a); bpy.data.images.remove(img)
    return a.reshape(h, w, 4)[::-1, :, :3].copy()
