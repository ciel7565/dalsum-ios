"""렌더 결과(선형 빛 값)를 화면용 그림으로 현상한다: 노출 → 별 → 빛 번짐 → 필름 곡선 → 색 → 비네트 → 입자.
쓰는 법: python tools/render/post.py sheet <폴더> <결과.png> [장면,장면]   미리보기 한 장으로 모아 보기
        python tools/render/post.py export <폴더>                      web/img/scenes 와 web/src/data/scenes.gen.js 만들기"""
import sys, os, json, math, base64, io, glob, numpy as np
from PIL import Image, ImageFilter
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import lib as L

LUM = np.array([0.2126, 0.7152, 0.0722], np.float32)
aces = lambda x: np.clip(x * (2.51 * x + 0.03) / (x * (2.43 * x + 0.59) + 0.14), 0, 1)       # 필름 곡선(밝은 곳을 부드럽게 눌러 준다)
srgb = lambda x: np.where(x <= 0.0031308, 12.92 * x, 1.055 * np.power(np.maximum(x, 1e-9), 1 / 2.4) - 0.055)


def blur(a, s):
    if s < 0.3: return a
    p = min(int(3 * s) + 1, min(a.shape[:2]) - 1); b = np.pad(a, ((p, p), (p, p)) + ((0, 0),) * (a.ndim - 2), mode='reflect')
    g = np.exp(-2 * (np.pi * s) ** 2 * (np.fft.rfftfreq(b.shape[1])[None, :] ** 2 + np.fft.fftfreq(b.shape[0])[:, None] ** 2))
    if a.ndim == 3: g = g[..., None]
    return np.fft.irfft2(np.fft.rfft2(b, axes=(0, 1)) * g, s=b.shape[:2], axes=(0, 1))[p:-p, p:-p].astype(np.float32)


def resize(a, w, h): return np.stack([np.asarray(Image.fromarray(np.ascontiguousarray(a[..., i])).resize((w, h), Image.BILINEAR)) for i in range(a.shape[-1])], -1)


def starfield(H, W, sky, info, k):
    """별과 은하수. 하늘인 곳에만, 지평선 가까이와 달 둘레는 옅게."""
    st = info['stars']; rng = np.random.default_rng(st.get('seed', 5)); n = int(st.get('n', 1500) * W * H / (720 * 1280)); m = 4 * n; amp = st.get('amp', 0.5)
    x = rng.random(m) * (W - 1.01); y = rng.random(m) * (H - 1.01); out = np.zeros((H, W, 3), np.float32); yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    band = lambda X, Y: 0 * X
    if st.get('mw'):
        ang, cx, cy, wd = st['mw']; band = lambda X, Y: np.exp(-((((X - cx * W) * math.cos(ang) + (Y - cy * H) * math.sin(ang)) / H) / wd) ** 2)
        N1 = L.tile_sample(L.fbm2(256, 1.5, 21), xx / H * 1.1, yy / H * 1.1); N2 = L.tile_sample(L.fbm2(256, 1.7, 22), xx / H * 1.6, yy / H * 1.6)
        core = band(xx, yy); lane = np.clip(0.55 + 0.9 * N2, 0, 1) * core ** 4; cloud = np.clip(0.45 + 0.6 * N1, 0, 2)
        out += (core * cloud * (1 - 0.8 * lane))[..., None] * np.array([0.55, 0.62, 0.86], np.float32) * amp * 0.07
        out += (core ** 3 * cloud * (1 - lane))[..., None] * np.array([0.9, 0.72, 0.55], np.float32) * amp * 0.035
    keep = rng.random(m) < (0.22 + 0.78 * band(x, y)) * 0.5; x, y = x[keep], y[keep]; q = len(x)
    b = amp * np.clip(0.035 * (0.3 + rng.pareto(1.25, q)), 0, 9.0); t = rng.random(q)[:, None]
    col = (1 - t) * np.array([0.72, 0.83, 1.0]) + t * np.array([1.0, 0.86, 0.70]); xi = x.astype(int); yi = y.astype(int); fx = (x - xi)[:, None]; fy = (y - yi)[:, None]
    pt = np.zeros((H, W, 3), np.float32)
    for dy, dx, wgt in ((0, 0, (1 - fx) * (1 - fy)), (0, 1, fx * (1 - fy)), (1, 0, (1 - fx) * fy), (1, 1, fx * fy)): np.add.at(pt, (yi + dy, xi + dx), (b[:, None] * col * wgt).astype(np.float32))
    out += blur(pt, 0.55 * max(k, 0.6)) * 1.6 + blur(np.where(pt > 0.25, pt, 0), 2.2 * k) * 0.5
    hy = (1 - info.get('hv', 0.3)) * H; msk = np.clip(sky, 0, 1) ** 3 * np.clip((hy - yy) / (0.13 * H), 0, 1) ** 0.8
    if info.get('fx', {}).get('moon'): mx, my, mr = info['fx']['moon']; msk = msk * np.clip(np.hypot(xx - mx * W, yy - my * H) / (0.16 * H), 0, 1) ** 2
    return out * msk[..., None]


def develop(d, name):
    info = json.load(open(f'{d}/{name}.json'))
    if os.path.exists(f'{d}/{name}.png'):   # 광선 추적이 아니라 직접 계산해 둔 그림(tools/render/rainwin.py)은 그대로 쓴다
        return np.asarray(Image.open(f'{d}/{name}.png').convert('RGB')), np.asarray(Image.open(f'{d}/{name}-aux.png').convert('RGB')).astype(np.float32) / 255, info
    img = np.nan_to_num(L.read_exr(f'{d}/{name}.exr'), nan=0.0, posinf=0.0); H, W = img.shape[:2]; k = W / 720
    ax = np.clip(resize(L.read_exr(f'{d}/{name}-aux.exr'), W, H), 0, 1); yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    lum = np.clip(img @ LUM, 0, 1e4); sky = ax[..., 2] > 0.6
    if info.get('sky_key') and sky.mean() > 0.02: E = info['sky_key'] / float(np.median(lum[sky]))          # 하늘이 있는 장면: 하늘 밝기의 중간값을 목표에 맞춘다
    elif info.get('pkey'): E = info['pkey'][1] / float(np.percentile(lum, info['pkey'][0]))                 # 불빛 장면: 밝은 쪽(예: 위에서 3%)을 목표에 맞춘다
    else: E = info.get('key', 0.18) / math.exp(float(np.mean(np.log(np.clip(lum, 1e-4, None)))))            # 그 밖: 화면 전체의 평균 밝기
    img = img * E
    if info.get('stars'): img = img + starfield(H, W, ax[..., 2], info, k)
    hi = np.clip(img - info.get('bloom_thr', 1.0), 0, 40.0); b = info.get('bloom', 0.35)                     # 빛 번짐: 아주 밝은 곳만 골라 세 가지 크기로 퍼뜨린다
    img = img + b * (0.5 * blur(hi, 3 * k) + 0.3 * blur(hi, 12 * k) + 0.2 * blur(hi, 45 * k))
    x = aces(img); g = (x @ LUM)[..., None]; x = np.clip(g + (x - g) * info.get('sat', 1.0), 0, 1)
    r2 = ((xx / W - 0.5) * 0.9) ** 2 + (yy / H - 0.5) ** 2; x = x * (1 - info.get('vig', 0.22) * np.clip(r2 / 0.45, 0, 1) ** 1.5)[..., None]
    x = srgb(x); rng = np.random.default_rng(1); x = x + (rng.normal(0, 0.006, (H, W, 1)) + (rng.random((H, W, 3)) - 0.5) / 255).astype(np.float32)
    return (np.clip(x, 0, 1) * 255 + 0.5).astype(np.uint8), ax, info


def names(d): return sorted(os.path.basename(p)[:-5] for p in glob.glob(f'{d}/*.json'))


def sheet(d, out, only=None, cols=6):
    ims = [(n, develop(d, n)) for n in (only or names(d))]; n = len(ims); cols = min(n, cols); rows = (n + cols - 1) // cols; h, w = ims[0][1][0].shape[:2]
    S = Image.new('RGB', (cols * (w + 6) + 6, rows * (h + 6) + 6), (40, 40, 40)); A = Image.new('RGB', S.size, (40, 40, 40))
    for i, (nm, (im, ax, info)) in enumerate(ims):
        p = (6 + (i % cols) * (w + 6), 6 + (i // cols) * (h + 6)); S.paste(Image.fromarray(im), p); A.paste(Image.fromarray((ax * 255).astype(np.uint8)), p)
    S.save(out); A.save(out.replace('.png', '-aux.png')); print('sheet', out, [nm for nm, _ in ims])


def moon_stamp(im, fx):
    """작은 그림(목록용)에는 보름달을 미리 그려 넣는다. 큰 그림의 달은 앱이 그날 모양으로 그린다."""
    H, W = im.shape[:2]; x, y, r = fx['moon']; R = max(2, int(round(r * W)))
    m = np.asarray(Image.open('web/img/moon-256.webp').convert('RGBA').resize((2 * R, 2 * R), Image.LANCZOS), np.float32) / 255
    out = im.astype(np.float32) / 255; x0, y0 = int(round(x * W)) - R, int(round(y * H)) - R; glow = np.zeros((H, W), np.float32); glow[y0:y0 + 2 * R, x0:x0 + 2 * R] = m[..., 3]
    out += (0.5 * blur(glow, 0.6 * R) + 0.35 * blur(glow, 2.5 * R))[..., None] * np.array([0.75, 0.85, 1.0], np.float32)
    a = m[..., 3:4]; out[y0:y0 + 2 * R, x0:x0 + 2 * R] = out[y0:y0 + 2 * R, x0:x0 + 2 * R] * (1 - a) + np.clip(m[..., :3] * 1.25, 0, 1) * a
    return (np.clip(out, 0, 1) * 255 + 0.5).astype(np.uint8)


def export(d, out='web/img/scenes', gen='web/src/data/scenes.gen.js', only=None):
    os.makedirs(out, exist_ok=True); G = {}; tot = 0
    for n in (only or names(d)):
        im, ax, info = develop(d, n); H, W = im.shape[:2]; fx = info.get('fx', {}); I = Image.fromarray(im)
        if info.get('soft'): I = I.filter(ImageFilter.GaussianBlur(info['soft'])); im = np.asarray(I)   # 초점 밖 불빛처럼 흐리게
        I.save(f'{out}/{n}-l.webp', quality=info.get('q', 84), method=6)                                     # 큰 그림(전체 화면용)
        M_ = Image.fromarray(moon_stamp(im, fx)) if fx.get('moon') else I
        M_.resize((450, 800), Image.LANCZOS).save(f'{out}/{n}-m.webp', quality=80, method=6)                 # 작은 그림(카드용)
        M_.resize((243, 432), Image.LANCZOS).save(f'{out}/{n}-s.webp', quality=78, method=6)                 # 아주 작은 그림(목록의 네모 표지·풍경 고르기용)
        A = Image.fromarray((np.clip(blur(ax, 1.5 * W / 720), 0, 1) * 255 + 0.5).astype(np.uint8)).resize((360, 640), Image.BILINEAR)
        A.save(f'{out}/{n}-a.webp', quality=90, method=6)                                                    # 움직임용 보조 그림(빨강 가까움·초록 물·파랑 하늘)
        buf = io.BytesIO(); I.resize((18, 32), Image.LANCZOS).save(buf, 'WEBP', quality=55); avg = im.reshape(-1, 3).mean(0)
        sz = [os.path.getsize(f'{out}/{n}-{t}.webp') for t in 'lmsa']; tot += sum(sz)
        G[n] = dict(w=W, h=H, zn=info['zn'], hv=round(float(info['hv']), 4), fx=fx, avg='#%02x%02x%02x' % tuple(int(v) for v in avg), lq='data:image/webp;base64,' + base64.b64encode(buf.getvalue()).decode())
        print(f'{n:12s} l {sz[0] // 1024:4d} KB  m {sz[1] // 1024:3d} KB  s {sz[2] / 1024:4.1f} KB  a {sz[3] // 1024:3d} KB')
    open(gen, 'w', encoding='utf-8').write('// tools/render/post.py 가 만든 파일입니다. 손으로 고치지 마세요.\n// 장면별 크기, 흐릿한 미리 그림(lq), 움직임에 쓰는 값(zn 가까움 기준 거리, hv 지평선 높이, fx 효과)\nexport const GEN = ' + json.dumps(G, ensure_ascii=False, indent=1) + ';\n')
    print('total', tot // 1024, 'KB ·', len(G), 'scenes →', gen)


if __name__ == '__main__':
    if sys.argv[1] == 'sheet': sheet(sys.argv[2], sys.argv[3], sys.argv[4].split(',') if len(sys.argv) > 4 else None)
    elif sys.argv[1] == 'export': export(sys.argv[2], only=sys.argv[3].split(',') if len(sys.argv) > 3 else None)
