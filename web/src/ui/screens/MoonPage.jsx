// 달: 지금의 달, 다가오는 삭·상현·보름·하현, 달 달력, 달의 바다 이름
import { useMemo, useState } from 'preact/hooks';
import { Page, MonthGrid, Section } from '../common.jsx';
import { MoonGlyph } from '../art.jsx';
import { Moon3D } from '../../fx/Moon3D.jsx';
import { moonInfo, moonAge, nextPhases, monthMoons } from '../../lib/moon.js';
import { WEEK, dateKey } from '../../lib/util.js';

const KIND = ['삭', '상현달', '보름달', '하현달'];
// 달 앞면의 큰 바다와 크레이터. [이름, 가로, 세로] — 원반 한가운데가 0, 가장자리가 1, 북쪽이 위(북반구에서 보는 모습).
// 달 그림(img/moon*.webp)을 그릴 때 쓴 것과 같은 자리이며, 실제 위치를 어림한 값이다.
const MARKS = [
  ['비의 바다', -0.23, 0.54], ['맑음의 바다', 0.26, 0.47], ['고요의 바다', 0.51, 0.15], ['위난의 바다', 0.82, 0.29], ['풍요의 바다', 0.77, -0.14],
  ['구름의 바다', -0.27, -0.36], ['폭풍의 대양', -0.80, 0.31], ['티코 크레이터', -0.14, -0.69], ['코페르니쿠스 크레이터', -0.34, 0.17],
];
const pad = (n) => (n < 10 ? '0' : '') + n;
const fmtDay = (d) => (d.getMonth() + 1) + '월 ' + d.getDate() + '일 (' + WEEK[d.getDay()] + ')';
const fmtWhen = (d) => fmtDay(d) + ' ' + (d.getHours() < 12 ? '오전 ' : '오후 ') + (d.getHours() % 12 || 12) + ':' + pad(d.getMinutes());
const dayDiff = (a, b) => Math.round((new Date(a.getFullYear(), a.getMonth(), a.getDate()) - new Date(b.getFullYear(), b.getMonth(), b.getDate())) / 86400000);
const SIZE = 232;

export function MoonPage() {
  const now = useMemo(() => new Date(), []);
  const [at, setAt] = useState(null);                 // 달력에서 고른 날(밤 9시). 없으면 지금
  const [ym, setYm] = useState(() => new Date(now.getFullYear(), now.getMonth(), 1));
  const [names, setNames] = useState(false);
  const when = at || now, mi = moonInfo(when), age = moonAge(when);
  const days = useMemo(() => monthMoons(ym.getFullYear(), ym.getMonth()), [ym]);
  const next = useMemo(() => nextPhases(now, 4), [now]);
  const selKey = at ? dateKey(at) : '', todayKey = dateKey(now);
  const cell = (d, key) => {
    const m = days[d - 1];
    return (
      <button type="button" class={'cal-d moon-d' + (key === selKey ? ' sel' : '') + (key === todayKey ? ' today' : '')} aria-pressed={key === selKey ? 'true' : 'false'}
        aria-label={d + '일' + (m.kind >= 0 ? ' ' + KIND[m.kind] : '')} onClick={() => { setNames(false); setAt(key === todayKey ? null : new Date(ym.getFullYear(), ym.getMonth(), d, 21)); }}>
        <MoonGlyph phase={m.phase} size={20} />
        <span>{d}</span>
        {m.kind >= 0 && <i class="moon-dot" />}
      </button>
    );
  };
  return (
    <Page title="달">
      <div class="moonp-hero">
        <div class="moonp-disc" style={{ width: SIZE + 'px', height: SIZE + 'px' }}>
          <Moon3D layer="page" size={SIZE} phase={names ? 0.5 : mi.phase} parallax={!names} />
          {names && MARKS.map((m, i) => <span class="moonp-mark" style={{ left: (50 + m[1] * 48) + '%', top: (50 - m[2] * 48) + '%' }}>{i + 1}</span>)}
        </div>
        <h2>{names ? '달의 바다' : mi.name}</h2>
        <p class="moonp-sub">{names ? '보름달에 보이는 앞면입니다' : '밝기 ' + Math.round(mi.illum * 100) + '% · 월령 ' + age.toFixed(1) + '일'}</p>
        <p class="moonp-when">{names ? '자리와 모양은 어림입니다' : at ? fmtDay(at) + ' 밤 9시' : '지금'}</p>
        {names && <ol class="moonp-legend">{MARKS.map((m) => <li>{m[0]}</li>)}</ol>}
        <div class="moonp-acts">
          <button type="button" class={'chip-glass' + (names ? ' on' : '')} aria-pressed={names ? 'true' : 'false'} onClick={() => setNames(!names)}>바다 이름 보기</button>
          {at && !names && <button type="button" class="chip-glass" onClick={() => setAt(null)}>지금으로</button>}
        </div>
      </div>
      <Section title="다가오는 달">
        <div class="card list moon-cal">
          {next.map((p) => {
            const dd = dayDiff(p.date, now);
            return (
              <div class="row">
                <span class="row-icon"><MoonGlyph phase={p.kind * 0.25} size={22} /></span>
                <span class="row-main"><b>{KIND[p.kind]}</b><span>{fmtWhen(p.date)}</span></span>
                <span class="row-ctl faint">{dd <= 0 ? '오늘' : dd === 1 ? '내일' : dd + '일 뒤'}</span>
              </div>
            );
          })}
        </div>
      </Section>
      <Section title="달 달력">
        <div class="card pad moon-cal"><MonthGrid ym={ym} onMove={setYm} cell={cell} future /></div>
        <p class="hint">달력의 달은 그날 밤 9시의 모양이고, 금빛 점은 삭·상현·보름·하현이 드는 날입니다. 북반구에서 보이는 모습입니다. 달의 위상으로 계산한 달력이라 음력 날짜와는 하루쯤 다를 수 있어요.</p>
      </Section>
    </Page>
  );
}
