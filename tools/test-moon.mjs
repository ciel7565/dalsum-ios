// 달 위상 계산 점검(화면 없이 node 만으로 돈다): 알려진 삭·망 시각과 견주고, 값의 모양을 확인한다.
import { moonInfo, moonAge, nextPhases, monthMoons } from '../web/src/lib/moon.js';

let fail = 0;
const ok = (name, cond, extra = '') => { console.log((cond ? '  ok  ' : '  FAIL ') + name + (extra ? ' — ' + extra : '')); if (!cond) fail++; };
const MIN = 60000, DAY = 86400000;

// 기준 시각(세계시). 천문 계산 책과 일·월식 기록에 나오는 값이다. TD 로 적힌 두 값은 그해의 시계 차이를 뺐다.
const REF = [
  ['1977-02-18 삭', Date.UTC(1977, 1, 18, 3, 37, 42) - 48000, 0],
  ['2000-01-06 삭', Date.UTC(2000, 0, 6, 18, 14), 0],
  ['2000-01-21 보름', Date.UTC(2000, 0, 21, 4, 40), 2],
  ['2024-04-08 삭', Date.UTC(2024, 3, 8, 18, 21), 0],
  ['2044-01-21 하현', Date.UTC(2044, 0, 21, 23, 47, 7) - 80000, 3],
];
for (const [name, ref, kind] of REF) {
  const hit = nextPhases(new Date(ref - 2 * DAY), 8).find((p) => p.kind === kind);
  const diff = (hit.date - ref) / MIN;
  ok(name + ' 시각이 4분 안쪽으로 맞는다', Math.abs(diff) < 4, '차이 ' + diff.toFixed(2) + '분');
}

const now = new Date(Date.UTC(2026, 10, 28, 6));
const seq = nextPhases(now, 12);
ok('다음 위상 12개가 시간 순서대로 온다', seq.every((p, i) => !i || p.date > seq[i - 1].date));
ok('삭 → 상현 → 보름 → 하현 차례가 지켜진다', seq.every((p, i) => !i || p.kind === (seq[i - 1].kind + 1) % 4));
const gaps = seq.slice(4).map((p, i) => (p.date - seq[i].date) / DAY);
ok('같은 위상 사이는 29.2~29.9일', gaps.every((g) => g > 29.2 && g < 29.9), gaps.map((g) => g.toFixed(2)).join(' '));
const full = seq.find((p) => p.kind === 2), nw = seq.find((p) => p.kind === 0);
const fi = moonInfo(full.date), ni = moonInfo(nw.date);
ok('보름에는 위상 0.5 · 밝기 99% 이상', Math.abs(fi.phase - 0.5) < 1e-4 && fi.illum > 0.99 && fi.name === '보름달', JSON.stringify(fi));
ok('삭에는 밝기 1% 이하', ni.illum < 0.01 && ni.name === '삭', JSON.stringify(ni));
const age = moonAge(now);
ok('월령은 0~29.9일', age >= 0 && age < 29.9, age.toFixed(2));
ok('삭 직후의 월령은 0에 가깝다', moonAge(new Date(+nw.date + 3600000)) < 0.05);
const mm = monthMoons(2026, 10);
ok('2026년 11월은 30칸 · 위상 표시 4~5개', mm.length === 30 && [4, 5].includes(mm.filter((x) => x.kind >= 0).length), mm.filter((x) => x.kind >= 0).map((x) => x.d + ':' + x.kind).join(' '));
ok('한 달 동안 위상이 한 바퀴 돈다', Math.max(...mm.map((x) => x.illum)) > 0.97 && Math.min(...mm.map((x) => x.illum)) < 0.03);

console.log('  (참고) 지금부터의 위상: ' + seq.slice(0, 4).map((p) => ['삭', '상현', '보름', '하현'][p.kind] + ' ' + p.date.toISOString().slice(0, 16) + 'Z').join(' · '));
console.log(fail ? '\n실패 ' + fail + '건' : '\n모두 통과');
process.exit(fail ? 1 : 0);
