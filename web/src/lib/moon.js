// 달의 위상을 날짜만으로 계산한다(외부 자료 없이 공식만 쓴다).
// 달과 해의 황경(하늘에서 동서 방향으로 잰 위치)을 구해 둘의 차이(이각)로 위상을 정한다.
// 달 황경은 주기항 59개, 해 황경은 중심차 3항까지 쓴다. 삭·망 시각이 몇 분 안쪽으로 맞는다.
const RAD = Math.PI / 180;
const DAY = 86400000;
const SYN = 29.530588853; // 평균 삭망월(일)
const DT = 69; // 지구 자전이 느려져 생긴 시계 차이(초). 2020년대 값으로 둔다

// [D, M, M', F, 계수(백만분의 1도)] — D 이각, M 해의 근점, M' 달의 근점, F 달의 위도 인수
const LT = [
  [0, 0, 1, 0, 6288774], [2, 0, -1, 0, 1274027], [2, 0, 0, 0, 658314], [0, 0, 2, 0, 213618], [0, 1, 0, 0, -185116],
  [0, 0, 0, 2, -114332], [2, 0, -2, 0, 58793], [2, -1, -1, 0, 57066], [2, 0, 1, 0, 53322], [2, -1, 0, 0, 45758],
  [0, 1, -1, 0, -40923], [1, 0, 0, 0, -34720], [0, 1, 1, 0, -30383], [2, 0, 0, -2, 15327], [0, 0, 1, 2, -12528],
  [0, 0, 1, -2, 10980], [4, 0, -1, 0, 10675], [0, 0, 3, 0, 10034], [4, 0, -2, 0, 8548], [2, 1, -1, 0, -7888],
  [2, 1, 0, 0, -6766], [1, 0, -1, 0, -5163], [1, 1, 0, 0, 4987], [2, -1, 1, 0, 4036], [2, 0, 2, 0, 3994],
  [4, 0, 0, 0, 3861], [2, 0, -3, 0, 3665], [0, 1, -2, 0, -2689], [2, 0, -1, 2, -2602], [2, -1, -2, 0, 2390],
  [1, 0, 1, 0, -2348], [2, -2, 0, 0, 2236], [0, 1, 2, 0, -2120], [0, 2, 0, 0, -2069], [2, -2, -1, 0, 2048],
  [2, 0, 1, -2, -1773], [2, 0, 0, 2, -1595], [4, -1, -1, 0, 1215], [0, 0, 2, 2, -1110], [3, 0, -1, 0, -892],
  [2, 1, 1, 0, -810], [4, -1, -2, 0, 759], [0, 2, -1, 0, -713], [2, 2, -1, 0, -700], [2, 1, -2, 0, 691],
  [2, -1, 0, -2, 596], [4, 0, 1, 0, 549], [0, 0, 4, 0, 537], [4, -1, 0, 0, 520], [1, 0, -2, 0, -487],
  [2, 1, 0, -2, -399], [0, 0, 2, -2, -381], [1, 1, 1, 0, 351], [3, 0, -2, 0, -340], [4, 0, -3, 0, 330],
  [2, -1, 2, 0, 327], [0, 2, 1, 0, -323], [1, 1, -1, 0, 299], [2, 0, 3, 0, 294],
];

const n360 = (x) => ((x % 360) + 360) % 360;
const n180 = (x) => { x = n360(x); return x > 180 ? x - 360 : x; };

// 이각(0 삭 · 90 상현 · 180 망 · 270 하현)과 달의 황위(도)
function sunMoon(ms) {
  const T = (ms / DAY + 2440587.5 + DT / 86400 - 2451545) / 36525;
  const T2 = T * T, T3 = T2 * T, T4 = T3 * T;
  const L1 = 218.3164477 + 481267.88123421 * T - 0.0015786 * T2 + T3 / 538841 - T4 / 65194000;
  const D = (297.8501921 + 445267.1114034 * T - 0.0018819 * T2 + T3 / 545868 - T4 / 113065000) * RAD;
  const M = (357.5291092 + 35999.0502909 * T - 0.0001536 * T2 + T3 / 24490000) * RAD;
  const M1 = (134.9633964 + 477198.8675055 * T + 0.0087414 * T2 + T3 / 69699 - T4 / 14712000) * RAD;
  const F = (93.272095 + 483202.0175233 * T - 0.0036539 * T2 - T3 / 3526000 + T4 / 863310000) * RAD;
  const E = 1 - 0.002516 * T - 0.0000074 * T2;
  let s = 3958 * Math.sin((119.75 + 131.849 * T) * RAD) + 1962 * Math.sin(L1 * RAD - F) + 318 * Math.sin((53.09 + 479264.29 * T) * RAD);
  for (let i = 0; i < LT.length; i++) {
    const r = LT[i], m = r[1];
    s += r[4] * (m ? (m * m === 1 ? E : E * E) : 1) * Math.sin(r[0] * D + m * M + r[2] * M1 + r[3] * F);
  }
  const moon = L1 + s / 1e6;
  const sun = 280.46646 + 36000.76983 * T + 0.0003032 * T2
    + (1.914602 - 0.004817 * T - 0.000014 * T2) * Math.sin(M) + (0.019993 - 0.000101 * T) * Math.sin(2 * M) + 0.000289 * Math.sin(3 * M) - 0.00569;
  const beta = 5.128 * Math.sin(F) + 0.2806 * Math.sin(M1 + F) + 0.2777 * Math.sin(M1 - F) + 0.1732 * Math.sin(2 * D - F);
  return { e: n360(moon - sun), beta };
}

// ms 가까이에서 이각이 target 도가 되는 시각. 평균 속도로 다가가기를 되풀이한다(8번이면 1초 안쪽)
function solve(ms, target) {
  for (let i = 0; i < 8; i++) ms += (n180(target - sunMoon(ms).e) / 360) * SYN * DAY;
  return ms;
}

export const PHASE_NAMES4 = ['삭', '상현', '보름', '하현'];

function nameOf(p) {
  if (p < 0.03 || p > 0.97) return '삭';
  if (p < 0.22) return '초승달';
  if (p < 0.28) return '상현달';
  if (p < 0.47) return '차오르는 달';
  if (p < 0.53) return '보름달';
  if (p < 0.72) return '기우는 달';
  if (p < 0.78) return '하현달';
  return '그믐달';
}

// phase: 0 삭 → 0.25 상현 → 0.5 보름 → 0.75 하현, illum: 밝게 보이는 넓이의 비율(0..1)
export function moonInfo(date = new Date()) {
  const r = sunMoon(+date), phase = r.e / 360;
  const illum = (1 - Math.cos(r.beta * RAD) * Math.cos(r.e * RAD)) / 2;
  return { phase, illum, name: nameOf(phase) };
}

// 마지막 삭부터 지난 날 수(월령)
export function moonAge(date = new Date()) {
  const t0 = +date;
  let t = solve(t0 - (sunMoon(t0).e / 360) * SYN * DAY, 0);
  if (t > t0) t = solve(t - SYN * DAY, 0);
  return (t0 - t) / DAY;
}

// date 뒤에 오는 삭·상현·보름·하현을 가까운 순서로 n개. kind: 0 삭 · 1 상현 · 2 보름 · 3 하현
export function nextPhases(date = new Date(), n = 4) {
  const t0 = +date, e = sunMoon(t0).e, out = [];
  for (let k = 0; k < 4; k++) {
    let t = solve(t0 + (n360(k * 90 - e) / 360) * SYN * DAY, k * 90);
    if (t <= t0) t = solve(t + SYN * DAY, k * 90);
    out.push({ kind: k, date: new Date(t) });
  }
  out.sort((a, b) => a.date - b.date);
  for (let i = 0; out.length < n; i++) out.push({ kind: out[i].kind, date: new Date(solve(+out[i].date + SYN * DAY, out[i].kind * 90)) });
  return out.slice(0, n);
}

// 달력 한 달 치. 날마다 밤 9시(기기 시각)의 위상, 그리고 그날 삭·상현·보름·하현이 들면 kind(없으면 -1)
export function monthMoons(year, month) {
  const days = new Date(year, month + 1, 0).getDate(), out = [];
  for (let d = 1; d <= days; d++) {
    const i = moonInfo(new Date(year, month, d, 21));
    out.push({ d, phase: i.phase, illum: i.illum, kind: -1 });
  }
  for (const p of nextPhases(new Date(year, month, 1), 6)) {
    if (p.date.getFullYear() === year && p.date.getMonth() === month) out[p.date.getDate() - 1].kind = p.kind;
  }
  return out;
}
