import { useState } from 'preact/hooks';
import { Icon } from '../icons.jsx';
import { Page, Row, Section, Seg, SessionRow, Empty, MonthGrid } from '../common.jsx';
import { nav } from '../ui.js';
import { useStore, actions, stats, weekSeries } from '../../store.js';
import { BADGES, sessionById, catById } from '../../data/catalog.js';
import { dateKey, fmtDur, fmtTimeK, WEEK, SLOT_LABEL } from '../../lib/util.js';

const KIND = { guided: '안내 명상', story: '이야기', timer: '자유 명상', breath: '호흡' };

function NameEdit({ st }) {
  const [edit, setEdit] = useState(false);
  const [v, setV] = useState(st.profile.name);
  if (!edit) return <button class="name-btn" onClick={() => { setV(st.profile.name); setEdit(true); }}><h1 class="greet">{st.profile.name || '이름을 정해 주세요'}</h1><Icon name="edit" size={16} /></button>;
  const done = () => { actions.profile({ name: v.trim().slice(0, 12) }); setEdit(false); };
  return (
    <form class="name-form" onSubmit={(e) => { e.preventDefault(); done(); }}>
      <input class="input" type="text" value={v} maxLength={12} placeholder="불리고 싶은 이름" aria-label="이름" onInput={(e) => setV(e.target.value)} ref={(el) => el && el.focus()} />
      <button class="btn sm" type="submit">저장</button>
    </form>
  );
}

// '1시간 5분' 같은 글에서 숫자는 크게, 단위는 작게 보여 준다
function Dur({ t }) {
  const ps = String(t).split(/(\d+)/).filter((x) => x.trim());
  return ps.map((x, i) => (/^\d+$/.test(x) ? x : [<small>{x.trim()}</small>, i < ps.length - 1 ? ' ' : null]));
}

export function Me() {
  const st = useStore();
  const s = stats();
  const [ym, setYm] = useState(() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1); });
  const week = weekSeries(), goal = st.profile.goalMin || 10;
  const max = Math.max(goal, 1, ...week.map((w) => w.min));
  const since = Math.max(1, Math.floor((Date.now() - st.profile.createdAt) / 86400000) + 1);
  const earned = BADGES.filter((b) => st.badges[b.id]).length;
  const slotTotal = s.bySlot.morning + s.bySlot.day + s.bySlot.night;
  const today = dateKey();
  return (
    <div class="screen">
      <header class="top"><span class="top-date">달숨과 함께한 지 {since}일</span>
        <span class="top-actions"><button class="icon-btn" onClick={() => nav.push('settings')} aria-label="설정"><Icon name="sliders" /></button></span>
      </header>
      <NameEdit st={st} />
      <div class="tiles">
        <div><b><Dur t={fmtDur(s.sec).replace('1분 미만', '0분')} /></b><span>모은 시간</span></div>
        <div><b>{s.sessions}<small>번</small></b><span>마친 횟수</span></div>
        <div><b>{s.streak}<small>일</small></b><span>지금 연속</span></div>
        <div><b>{s.longest}<small>일</small></b><span>가장 길게</span></div>
      </div>

      <Section title="이번 7일">
        <div class="card pad">
          <div class="week" role="img" aria-label={'지난 7일 명상 시간: ' + week.map((w) => WEEK[w.d.getDay()] + ' ' + w.min + '분').join(', ')}>
            <i class="goal-line" style={{ bottom: 22 + (goal / max) * 96 + 'px' }}><span>목표 {goal}분</span></i>
            {week.map((w) => (
              <div class={'wcol' + (dateKey(w.d) === today ? ' today' : '')}>
                <span class="wval">{w.min || ''}</span>
                <i style={{ height: Math.max(w.min ? 4 : 2, (w.min / max) * 96) + 'px' }} class={w.min >= goal ? 'hit' : w.min ? '' : 'zero'} />
                <span class="wday">{WEEK[w.d.getDay()]}</span>
              </div>
            ))}
          </div>
        </div>
      </Section>

      <Section title="한 달 돌아보기">
        <div class="card pad">
          <MonthGrid ym={ym} onMove={setYm} cell={(d, k) => {
            const r = s.days[k], m = r ? Math.round(r.sec / 60) : 0, lv = !r ? 0 : m < 5 ? 1 : m < 15 ? 2 : 3;
            return <span class={'cal-d heat lv' + lv + (k === today ? ' today' : '')} aria-label={d + '일 ' + m + '분'}>{d}</span>;
          }} />
          <p class="hint">색이 짙을수록 오래 머문 날입니다 · 이번 달 {Object.keys(s.days).filter((k) => k.slice(0, 7) === dateKey(ym).slice(0, 7)).length}일</p>
        </div>
      </Section>

      {slotTotal > 0 && (
        <Section title="주로 언제 하나요">
          <div class="card pad">
            {['morning', 'day', 'night'].map((k) => <div class="hbar"><span>{SLOT_LABEL[k]}</span><span class="bar"><i style={{ width: (s.bySlot[k] / slotTotal) * 100 + '%' }} /></span><b>{s.bySlot[k]}</b></div>)}
          </div>
        </Section>
      )}

      <div class="card list menu">
        <Row icon="medal" title="배지" desc={earned + ' / ' + BADGES.length + '개'} onClick={() => nav.push('badges')} />
        <Row icon="heart" title="즐겨찾기" desc={st.favorites.length + '편'} onClick={() => nav.push('favorites')} />
        <Row icon="list" title="기록" desc={s.sessions + '번'} onClick={() => nav.push('history')} />
        <Row icon="bell" title="알림" desc={st.reminders.filter((r) => r.enabled).length ? st.reminders.filter((r) => r.enabled).map((r) => r.label).join(', ') : '꺼짐'} onClick={() => nav.push('reminders')} />
        <Row icon="sliders" title="설정" desc="화면, 목소리, 종소리, 백업" onClick={() => nav.push('settings')} />
        <Row icon="info" title="달숨 정보" onClick={() => nav.push('about')} />
      </div>
    </div>
  );
}

export function BadgesPage() {
  const st = useStore();
  return (
    <Page title="배지">
      <p class="lead">꾸준히 머문 자리에 남는 작은 표시입니다.</p>
      <div class="badges">
        {BADGES.map((b) => {
          const t = st.badges[b.id];
          return (
            <div class={'badge' + (t ? ' on' : '')}>
              <span class="badge-ic"><Icon name={t ? 'medal' : 'target'} size={24} sw={1.4} /></span>
              <b>{b.name}</b><span>{b.desc}</span>
              {t && <em>{new Date(t).getMonth() + 1}월 {new Date(t).getDate()}일</em>}
            </div>
          );
        })}
      </div>
    </Page>
  );
}

export function FavoritesPage() {
  const st = useStore();
  const sort = st.settings.favSort || 'recent';
  let list = st.favorites.map((id) => sessionById(id)).filter(Boolean);
  if (sort === 'name') list = list.slice().sort((a, b) => a.title.localeCompare(b.title, 'ko'));
  else if (sort === 'cat') list = list.slice().sort((a, b) => catById(a.cat).name.localeCompare(catById(b.cat).name, 'ko') || a.title.localeCompare(b.title, 'ko'));
  return (
    <Page title="즐겨찾기">
      {list.length > 1 && <Seg options={[{ id: 'recent', name: '최근 담은 순' }, { id: 'name', name: '이름순' }, { id: 'cat', name: '갈래순' }]} value={sort} onChange={(v) => actions.set('favSort', v)} small />}
      {list.length ? <div class="card list">{list.map((x) => <SessionRow s={x} />)}</div>
        : <Empty icon="heart" title="아직 담은 명상이 없어요" body="명상을 열고 하트를 누르면 여기에 모입니다." action="둘러보기" onAction={() => nav.tab('explore')} />}
    </Page>
  );
}

export function HistoryPage() {
  const st = useStore();
  const [n, setN] = useState(40);
  const list = st.history;
  if (!list.length) return <Page title="기록"><Empty icon="list" title="아직 기록이 없어요" body="30초 넘게 머문 명상과 호흡이 여기에 남습니다." action="오늘의 명상 보기" onAction={() => nav.tab('home')} /></Page>;
  const groups = [];
  for (const h of list.slice(0, n)) {
    const d = new Date(h.at), key = dateKey(d);
    if (!groups.length || groups[groups.length - 1].key !== key) groups.push({ key, d, items: [] });
    groups[groups.length - 1].items.push(h);
  }
  return (
    <Page title="기록">
      {groups.map((g) => (
        <Section title={(g.d.getMonth() + 1) + '월 ' + g.d.getDate() + '일 ' + WEEK[g.d.getDay()] + '요일'}>
          <div class="card list">
            {g.items.map((h) => {
              const sess = h.sid && sessionById(h.sid);
              return <Row title={h.title} desc={(KIND[h.kind] || '') + ' · ' + fmtTimeK(new Date(h.at)) + (h.completed ? '' : ' · 중간에 마침')} onClick={sess ? () => nav.sheet('session', { id: sess.id }) : undefined}>{fmtDur(h.sec)}</Row>;
            })}
          </div>
        </Section>
      ))}
      {list.length > n && <button class="btn ghost block" onClick={() => setN(n + 60)}>더 보기</button>}
    </Page>
  );
}
