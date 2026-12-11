// 달·진주 구슬·살아 움직이는 풍경을 그리는 셰이더(WebGL1 · GLSL ES 1.00).
//  · 달: 미리 계산해 둔 달 지도(밝기 + 기울기 두 장)를 읽어 오늘의 위상대로 빛을 비춘다
//  · 풍경: 미리 계산해 둔 그림에 깊이 그림을 곁들여, 기울이면 앞뒤가 어긋나 보이게 하고 물·안개·별·눈·빗방울을 움직인다
const HEAD = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
float h31(vec3 p){ p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
vec3 h33(vec3 p){ p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yxx) * p.zyx); }
`;

// 달 지도 읽기 + 빛 계산. MOON_TEX 는 지도가 올라간 텍스처 이름(쓰는 쪽에서 #define 한다).
// 지도는 가로로 세 칸: [밝기 | 동서 기울기 | 남북 기울기]. 기울기는 (값 - 0.5) × 1.6 으로 푼다.
const MOON_FN = `
vec3 moonDisc(vec2 s, float z, float phase, float detail, vec2 tilt, float t){
  vec3 n0 = vec3(s, z);
  // 달이 아주 조금 고개를 젓는다(칭동). 지도 읽는 자리를 공처럼 돌려서 흉내 낸다
  float ay = tilt.x * 0.09 + 0.035 * sin(t * 0.11);
  float ax = -tilt.y * 0.07 + 0.025 * sin(t * 0.083 + 1.3);
  vec3 nr = n0;
  nr.xz = vec2(nr.x * cos(ay) - nr.z * sin(ay), nr.x * sin(ay) + nr.z * cos(ay));
  nr.yz = vec2(nr.y * cos(ax) - nr.z * sin(ax), nr.y * sin(ax) + nr.z * cos(ax));
  vec2 sm = nr.xy;
  float ml = length(sm);
  if (nr.z < 0.0 && ml > 0.0) sm /= ml;
  float u = clamp(sm.x * 0.5 + 0.5, 0.5 / 768.0, 1.0 - 0.5 / 768.0);
  float v = clamp(sm.y * 0.5 + 0.5, 0.0, 1.0);
  float alb = texture2D(MOON_TEX, vec2(u / 3.0, v)).r;
  float ga = (texture2D(MOON_TEX, vec2((u + 1.0) / 3.0, v)).r - 0.5) * 1.6;
  float gb = (texture2D(MOON_TEX, vec2((u + 2.0) / 3.0, v)).r - 0.5) * 1.6;
  vec3 g = vec3(ga, gb, -(ga * sm.x + gb * sm.y) / max(nr.z, 0.05));
  vec3 n = normalize(n0 - g * detail);
  alb = mix(0.6, alb, min(detail, 1.0));
  float ph = 6.28318 * phase; float sx = sin(ph);
  vec3 L = normalize(vec3(sx * 0.93 + tilt.x * 0.10, -abs(sx) * 0.37 - tilt.y * 0.06, -cos(ph)));
  float mu0 = dot(n, L); float mu = max(z, 0.02);
  // 달 표면은 가장자리까지 고르게 밝다(가루 같은 흙이 빛을 사방으로 되돌린다)
  float ls = clamp(2.0 * mu0 / (max(mu0, 0.0) + mu), 0.0, 1.3) * smoothstep(-0.02, 0.10, dot(n0, L));
  float e = alb * ls * 1.15;
  e = e < 0.7 ? e : 0.7 + 0.3 * (1.0 - exp(-(e - 0.7) / 0.3));
  e = pow(e, 0.4545);
  vec3 c = e * mix(vec3(0.90, 0.86, 0.80), vec3(1.0, 0.975, 0.93), e);
  c += pow(alb, 1.4) * vec3(0.040, 0.052, 0.078) * (1.0 - 0.8 * (0.5 - 0.5 * cos(ph)));   // 지구빛: 어두운 쪽이 희미하게 비친다
  return c;
}
`;

// 달(또는 진주 구슬) 하나와 달무리·별. pearl 이면 지도를 쓰지 않는 구슬만 그린다.
export const moonFrag = (pearl) => HEAD + (pearl ? '#define PEARL\n' : 'uniform sampler2D u_img0;\n#define MOON_TEX u_img0\n' + MOON_FN) + `
uniform vec2 u_res; uniform vec2 u_center; uniform vec2 u_tilt;
uniform float u_time; uniform float u_phase; uniform float u_breath; uniform float u_radius;
uniform float u_detail; uniform float u_halo; uniform float u_stars; uniform float u_fade; uniform float u_floor;
vec3 nacre(float t){
  t = fract(t) * 4.0;
  vec3 a = vec3(0.604, 0.859, 0.816); vec3 b = vec3(0.718, 0.769, 0.949); vec3 c = vec3(0.894, 0.718, 0.863); vec3 d = vec3(0.953, 0.863, 0.671);
  return t < 1.0 ? mix(a, b, t) : t < 2.0 ? mix(b, c, t - 1.0) : t < 3.0 ? mix(c, d, t - 2.0) : mix(d, a, t - 3.0);
}
float stars(vec2 p, float sc, float seed){
  vec2 g = p * sc; vec2 id = floor(g); vec2 f = fract(g) - 0.5;
  vec3 r = h33(vec3(id, seed));
  float d = length(f - (r.xy - 0.5) * 0.7);
  float tw = 0.6 + 0.4 * sin(u_time * (0.7 + 2.2 * r.x) + 6.2832 * r.y);
  float sz = 0.035 + 0.06 * r.z;
  return step(0.70, r.z) * tw * smoothstep(sz, 0.0, d) * (0.35 + 0.65 * r.x);
}
void main(){
  float m = min(u_res.x, u_res.y);
  vec2 fc = gl_FragCoord.xy;
  vec2 q = (fc - 0.5 * u_res) / (0.5 * m) - u_center - u_tilt * 0.035;
#ifdef PEARL
  float R = u_radius;
  float lit = 1.0;
#else
  float R = u_radius * (1.0 + 0.028 * u_breath);
  float lit = 0.5 - 0.5 * cos(6.28318 * u_phase);
#endif
  float d = length(q);
  float px = 2.0 / m;

  vec2 sp = fc / m + u_tilt * 0.012;
  float st = (stars(sp, 13.0, 1.0) + 0.7 * stars(sp + 3.7, 27.0, 2.0)) * u_stars;
  float fl = mix(1.0, smoothstep(0.0, max(u_floor, 0.001), fc.y / u_res.y), step(0.001, u_floor));
  st *= smoothstep(R * 1.05, R * 2.1, d) * fl;
  vec3 col = vec3(0.86, 0.90, 1.0) * st;

  float x = max(d - R, 0.0) / R;
  float gI = (0.22 + 0.78 * lit) * u_halo;
  float glow = (exp(-x * 5.0) * 0.34 + exp(-x * 1.6) * 0.16) * (0.82 + 0.36 * u_breath);
  float rr = 0.50 + 0.22 * u_breath;
  float ring = exp(-pow((x - rr) / 0.20, 2.0));
  vec3 irid = nacre(atan(q.y, q.x) / 6.28318 + u_time * 0.012 + x * 0.30);
  float win = mix(1.0, smoothstep(1.0, 0.70, length((fc - 0.5 * u_res) / (0.5 * u_res))), u_fade) * fl;
  col += (vec3(1.0, 0.95, 0.84) * glow * gI + irid * ring * 0.085 * gI * (0.6 + 0.6 * u_breath)) * win;
  float a = clamp(max(col.r, max(col.g, col.b)), 0.0, 1.0);

  if (d < R + px) {
    vec2 s = q / R;
    float z = sqrt(max(1.0 - dot(s, s), 0.0));
    vec3 c;
#ifdef PEARL
    vec3 n0 = vec3(s, z);
    vec3 Lp = normalize(vec3(-0.45, 0.60, 0.66));
    float diff = 0.5 + 0.5 * dot(n0, Lp);
    float fres = pow(1.0 - z, 2.2);
    vec3 base = mix(vec3(0.78, 0.76, 0.80), vec3(1.0, 0.985, 0.95), diff);
    vec3 film = nacre(fres * 0.8 + s.x * 0.16 + s.y * 0.11 + u_time * 0.03 + u_breath * 0.2);
    c = mix(base, base * film * 1.08, 0.28 + 0.55 * fres);
    c *= 0.86 + 0.14 * z;
    float spec = pow(max(dot(reflect(-Lp, n0), vec3(0.0, 0.0, 1.0)), 0.0), 40.0);
    c += spec * 0.35;
    c *= 0.90 + 0.10 * u_breath;
#else
    c = moonDisc(s, z, u_phase, u_detail, u_tilt, u_time) * (1.0 + 0.05 * u_breath);
#endif
    float edge = smoothstep(R + px * 0.5, R - px, d);
    col = mix(col, min(c, vec3(1.0)), edge);
    a = mix(a, 1.0, edge);
  }
  col += (fract(sin(dot(fc, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) * (1.5 / 255.0) * step(0.004, a);
  gl_FragColor = vec4(clamp(col, 0.0, 1.0), a);
}
`;

// 풍경. fx(그림마다 켜 둘 움직임)에 따라 필요한 부분만 넣어 셰이더를 만든다 — 안 쓰는 계산은 아예 들어가지 않는다.
//  u_img0 풍경 그림 · u_img1 곁들임 그림(R 가까움 · G 물 · B 하늘) · u_img2 달 지도(달이 뜨는 풍경만)
const SCENE = `
float h21(vec2 p){ vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float vn(vec2 p){
  vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h21(i), h21(i + vec2(1.0, 0.0)), f.x), mix(h21(i + vec2(0.0, 1.0)), h21(i + vec2(1.0, 1.0)), f.x), f.y);
}
uniform sampler2D u_img0; uniform sampler2D u_img1;
uniform vec2 u_res; uniform vec2 u_tilt; uniform vec2 u_pos; uniform vec2 u_sun; uniform vec2 u_glow; uniform vec2 u_ring; uniform vec2 u_mb;
uniform vec3 u_moon; uniform vec3 u_mistc;
uniform float u_time; uniform float u_par; uniform float u_zoom; uniform float u_asp; uniform float u_hv; uniform float u_phase;
uniform float u_dim; uniform float u_breath; uniform float u_mist; uniform float u_warm;
#ifdef RAIN
// 유리를 타고 내리는 물방울 한 겹. xy: 빛이 꺾이는 방향, z: 물방울이 있는 정도
vec3 rainLayer(vec2 uv, float t, float cols, float seed){
  float cx = floor(uv.x * cols);
  float r0 = h21(vec2(cx, seed));
  // 줄마다 빠르기가 다르고, 미끄러지다 멈칫한다
  float yy = uv.y * cols * 0.3 + t * (0.10 + 0.22 * r0) + 0.25 * sin(t * (0.5 + r0) + r0 * 40.0) + r0 * 17.0;
  vec3 r = h33(vec3(cx, floor(yy), seed));
  vec2 f = vec2(fract(uv.x * cols), fract(yy)) - 0.5;
  vec2 q = vec2(f.x - (r.x - 0.5) * 0.5 - 0.08 * sin(yy * 5.0 + r.y * 6.0), f.y / 0.3);
  float rad = 0.11 + 0.13 * r.z;
  float on = step(0.52, r.y);
  float drop = smoothstep(rad, rad * 0.5, length(q * vec2(1.0, 0.82))) * on;
  float trail = smoothstep(rad * 0.55, 0.0, abs(q.x)) * smoothstep(0.0, 0.25, q.y) * smoothstep(1.6, 0.3, q.y) * on * 0.35;
  return vec3(q / rad * drop + vec2(sign(q.x) * trail, 0.0), max(drop, trail));
}
// 유리에 맺혀 가만히 있는 잔 물방울
vec3 dew(vec2 uv, float t){
  vec2 g = uv * 30.0;
  vec3 r = h33(vec3(floor(g), 9.0));
  vec2 f = fract(g) - 0.5 - (r.xy - 0.5) * 0.6;
  float rad = 0.07 + 0.13 * r.z;
  float m = smoothstep(rad, rad * 0.4, length(f)) * step(0.5, r.z) * (0.55 + 0.45 * sin(t * 0.21 + r.x * 6.283));
  return vec3(f / rad * m, m);
}
#endif
void main(){
  vec2 fc = gl_FragCoord.xy;
  float t = u_time;
  // 그림을 화면에 꽉 채워 맞춘다(CSS 의 object-fit: cover 와 같은 자리)
  float ca = u_res.x / u_res.y;
  vec2 sc = ca > u_asp ? vec2(1.0, u_asp / ca) : vec2(ca / u_asp, 1.0);
  vec2 uv = u_pos * (1.0 - sc) + 0.5 * sc + (fc / u_res - 0.5) * sc / u_zoom;
  vec2 sq = (fc - 0.5 * u_res) / u_res.y;
  // 깊이에 따라 어긋나게: 먼 것은 기울인 쪽으로, 가까운 것은 반대쪽으로 조금 밀린다
  vec2 off = (u_tilt * vec2(1.0, 0.6) + vec2(sin(t * 0.13), cos(t * 0.11)) * 0.3) * u_par;
  float d = texture2D(u_img1, uv).r;
  vec2 p = uv + off * (d - 0.4);
  d = texture2D(u_img1, p).r;
  p = uv + off * (d - 0.4);
  vec3 ax = texture2D(u_img1, p).rgb;
  d = ax.r;
#ifdef WATER
  // 물: 수평선에서 멀어질수록(화면 아래로 갈수록) 크게, 천천히 일렁인다
  float dy = clamp((u_hv - p.y) / u_hv, 0.0, 1.0);
  vec2 wq = vec2((p.x - 0.5) / (dy + 0.07), 1.0 / (dy + 0.07));
  vec2 wn = vec2(vn(wq * vec2(3.0, 1.4) + vec2(t * 0.02, t * 0.06)), vn(wq * vec2(5.0, 2.3) + vec2(-t * 0.015, t * 0.09) + 7.3)) - 0.5;
  p += wn * vec2(0.5, 1.0) * (0.0012 + 0.006 * dy) * ax.g;
#endif
#ifdef RIPPLE
  // 물결: 한 점에서 동그랗게 퍼져 나간다(비스듬히 내려다보므로 세로로 눌린 동그라미)
  vec2 rv = (p - u_ring) * vec2(1.0, 2.0 / u_asp);
  float rl = length(rv);
  p += rv / (rl + 0.001) * sin(rl * 46.0 - t * 1.5) * exp(-rl * 3.0) * 0.0035 * ax.g;
  p += (vec2(vn(p * 9.0 + t * 0.05), vn(p * 9.0 - t * 0.04 + 5.1)) - 0.5) * 0.004 * ax.g;
#endif
#ifdef RAIN
  vec2 ru = sq + vec2(1.0, 0.0);
  vec3 rn = rainLayer(ru, t, 9.0, 1.0) + rainLayer(ru + 0.37, t * 1.3, 17.0, 2.0) * 0.7 + dew(ru, t) * 0.8;
  p += rn.xy * vec2(0.022, 0.022 * u_asp);
#endif
  vec3 col = texture2D(u_img0, p).rgb;
  float lum = dot(col, vec3(0.299, 0.587, 0.114));
#ifdef WATER
  // 윤슬: 밝게 비친 자리가 반짝인다(자리는 그대로 두고 밝기만 바뀐다)
  float gt = t * 1.4; float gk = fract(gt); gk = gk * gk * (3.0 - 2.0 * gk);
  vec2 gq = wq * vec2(11.0, 5.0);
  float gli = mix(vn(gq + floor(gt) * 17.0), vn(gq + (floor(gt) + 1.0) * 17.0), gk);
  col *= 1.0 + ax.g * (gli - 0.45) * 0.9 * smoothstep(0.16, 0.6, lum);
#endif
#ifdef RAIN
  col = col * (1.0 - 0.10 * min(rn.z, 1.0)) + (min(rn.z, 1.0) * 0.04 + smoothstep(0.5, 1.3, rn.y) * 0.07);
#endif
#ifdef BOKEH
  col *= 1.0 + 0.10 * sin(t * 0.45 + vn(p * 5.0) * 6.283) * smoothstep(0.35, 0.85, lum);
#endif
#ifdef STARS
  // 별: 별만 골라 깜박이게 하고, 가끔 별똥별이 지나간다
  vec2 px = vec2(2.6 / 720.0, 2.6 / 1280.0);
  float nb = dot(texture2D(u_img0, p + vec2(px.x, 0.0)).rgb + texture2D(u_img0, p - vec2(px.x, 0.0)).rgb + texture2D(u_img0, p + vec2(0.0, px.y)).rgb + texture2D(u_img0, p - vec2(0.0, px.y)).rgb, vec3(0.299, 0.587, 0.114)) * 0.25;
  float star = ax.b * smoothstep(0.03, 0.12, lum - nb);   // 둘레보다 뚜렷이 밝은 점만 별로 본다(달빛에 밝아진 하늘은 건드리지 않는다)
  col *= 1.0 + star * (vn(sq * 90.0 + vec2(t * 1.3, -t * 0.9)) - 0.5) * 1.5;
  float sn = floor(t / 19.0); float sl = t - sn * 19.0;
  vec3 sr = h33(vec3(sn, 4.0, 9.0));
  if (sl < 1.2 && sr.z > 0.3) {
    vec2 dir = normalize(vec2(mix(-0.9, 0.9, sr.x), -0.55));
    vec2 pa = sq - (vec2(mix(-0.18, 0.18, sr.y), 0.40 - 0.1 * sr.x) + dir * sl * 0.22);
    float pr = clamp(dot(pa, -dir), 0.0, 0.11);
    float dd = length(pa + dir * pr);
    col += vec3(0.86, 0.92, 1.0) * exp(-dd * dd / 0.0000035) * (1.0 - pr / 0.11) * smoothstep(0.0, 0.2, sl) * smoothstep(1.2, 0.5, sl) * ax.b * 0.9;
  }
#endif
#ifdef MOON
  // 달: 오늘의 위상대로 그리고, 밝기에 맞춰 달무리를 두른다
  vec2 ms = (p - u_moon.xy) / vec2(u_moon.z, u_moon.z * u_asp);
  float md = length(ms);
  float mlit = 0.5 - 0.5 * cos(6.28318 * u_phase);
  float hx = max(md - 1.0, 0.0);
  col += vec3(0.78, 0.85, 1.0) * (exp(-hx * 1.5) * 0.20 + exp(-hx * 0.35) * 0.07) * (0.15 + 0.85 * mlit);
  if (md < 1.06) {
    float mpx = 1.5 * sc.x / (u_moon.z * u_res.x * u_zoom);
    vec3 mc = moonDisc(ms, sqrt(max(1.0 - md * md, 0.0)), u_phase, 1.0, u_tilt * 0.5, t);
    col = mix(col, col * 0.35 + mc, smoothstep(1.0 + mpx, 1.0 - mpx, md));
  }
#endif
#ifdef SUN
  vec2 sv = (p - u_sun) * vec2(1.0, 1.0 / u_asp);
  col += vec3(1.0, 0.72, 0.42) * exp(-length(sv) * 4.5) * 0.07 * (0.5 + 0.5 * sin(t * 0.35));
#endif
#ifdef MIST
  // 안개: 띠 모양으로 천천히 흘러간다. 가까운 것 앞에는 끼지 않는다
  float mn = vn(vec2(p.x * 2.2 + t * 0.012, p.y * 7.0)) * 0.6 + vn(vec2(p.x * 5.1 - t * 0.02, p.y * 15.0 + 3.1)) * 0.4;
  float mk = exp(-pow((p.y - u_mb.x) / u_mb.y, 2.0)) * smoothstep(0.35, 0.8, mn) * u_mist * (1.0 - d * 0.9);
  col = mix(col, u_mistc, clamp(mk, 0.0, 0.6));
#endif
#ifdef FLICK
  // 불빛: 창가의 빛이 살짝 흔들린다
  vec2 gv = (p - u_glow) * vec2(1.0, 1.0 / u_asp);
  col *= 1.0 + (vn(vec2(t * 2.3, 1.7)) * 0.6 + vn(vec2(t * 6.1, 9.2)) * 0.4 - 0.5) * 0.5 * exp(-dot(gv, gv) / 0.02);
#endif
#ifdef SNOW
  // 눈: 세 겹. 먼 겹은 작고 느리며, 가까운 물체 뒤로는 가려진다
  for (int i = 0; i < 3; i++) {
    float k = float(i) * 0.5;
    vec2 g = sq * mix(26.0, 7.0, k) + vec2(sin(t * 0.21 + k * 4.2 + sq.y * 2.0) * 0.35 + t * 0.12 * (k - 0.5), t * mix(0.35, 0.95, k)) + k * 27.4;
    vec3 r = h33(vec3(floor(g), k + 1.0));
    float rad = mix(0.05, 0.12, r.z) * (1.0 + 0.25 * k);
    float flake = smoothstep(rad, rad * 0.25, length(fract(g) - 0.5 - (r.xy - 0.5) * 0.7)) * step(0.45, r.z);
    float nz = mix(0.15, 1.0, k);
    col += vec3(0.92, 0.95, 1.0) * flake * mix(0.4, 0.85, k) * (1.0 - smoothstep(nz - 0.05, nz + 0.15, d));
  }
#endif
#ifdef DUST
  // 먼지: 빛 속에서만 보이는 아주 작은 알갱이가 천천히 떠다닌다
  vec3 dc = mix(vec3(0.85, 0.90, 1.0), vec3(1.0, 0.86, 0.62), u_warm);
  for (int j = 0; j < 2; j++) {
    float k = float(j);
    vec2 g = sq * mix(17.0, 9.0, k) + vec2(t * 0.02 + sin(t * 0.13 + k * 2.0) * 0.2, -t * (0.03 + 0.02 * k)) + k * 11.3;
    vec3 r = h33(vec3(floor(g), k + 5.0));
    float rad = 0.03 + 0.05 * r.z;
    float mote = smoothstep(rad, 0.0, length(fract(g) - 0.5 - (r.xy - 0.5) * 0.7)) * step(0.62, r.z) * (0.5 + 0.5 * sin(t * (0.8 + r.x) + r.y * 6.283));
    col += dc * mote * (0.05 + lum * 0.9);
  }
#endif
  col *= u_dim * (1.0 + 0.035 * u_breath);
  col += (h21(fc + fract(t * 7.0) * 113.0) - 0.5) * 0.014;   // 필름 알갱이
  gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
`;

// fx 의 값으로 켤 부분을 고른다. water 2 는 '물결'(한 점에서 퍼지는 동그라미)
export function sceneFrag(fx) {
  const on = [];
  if (fx.water === 1) on.push('WATER');
  if (fx.water === 2) on.push('RIPPLE');
  for (const k of ['mist', 'stars', 'snow', 'flick', 'rain', 'bokeh', 'dust', 'sun', 'moon']) if (fx[k]) on.push(k.toUpperCase());
  return HEAD + on.map((k) => '#define ' + k + '\n').join('') + (fx.moon ? 'uniform sampler2D u_img2;\n#define MOON_TEX u_img2\n' + MOON_FN : '') + SCENE;
}
