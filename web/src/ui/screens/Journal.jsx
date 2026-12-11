import { useState, useEffect } from 'preact/hooks';
import { Icon } from '../icons.jsx';
import { MoodFace, MOOD_COLORS } from '../art.jsx';
import { Page, Seg, Chips, Empty, MonthGrid, Section } from '../common.jsx';
import { nav, ui } from '../ui.js';
import { useStore, actions } from '../../store.js';
import { MOODS, EMOTIONS, PROMPTS, sessionById } from '../../data/catalog.js';
import { dateKey, addDays, dayIndex, fmtDateK, fmtTimeK, pad2, WEEK } from '../../lib/util.js';
import { P } from '../../platform.js';

const VIEWS = [{ id: 'list', name: '목록' }, { id: 'cal', name: '달력' }, { id: 'flow', name: '흐름' }];
const preview = (j) => j.text || (j.thanks && j.thanks.join(' · ')) || '기분만 남긴 날';

function JItem({ j }) {
  const d = new Date(j.at);
  return (
    <button class="jitem" onClick={() => nav.push('journalEdit', { id: j.id })}>
      <span class="jdate"><b>{d.getDate()}</b><span>{WEEK[d.getDay()]}</span></span>
      <span class="jmain">
        <span class="jmeta">
          {j.mood ? <i class="dot" style={{ background: MOOD_COLORS[j.mood - 1] }} /> : null}
          {j.mood ? MOODS[j.mood - 1].label : fmtTimeK(d)}{j.tags && j.tags.length ? ' · ' + j.tags.join(', ') : ''}
        </span>
        <span class="jtext">{preview(j)}</span>
      </span>
    </button>
  );
}

function JList({ list, kw }) {
  if (!list.length) return kw ? <Empty icon="search" title="찾는 글이 없어요" body="다른 낱말로 찾아보세요." /> : <Empty icon="book" title="아직 쓴 일기가 없어요" body="명상을 마친 뒤 떠오른 것을 한 줄만 적어도 충분합니다. 일기는 이 기기에만 저장돼요." action="첫 일기 쓰기" onAction={() => nav.push('journalEdit', {})} />;
  const groups = [];
  for (const j of list) {
    const d = new Date(j.at), key = d.getFullYear() + '년 ' + (d.getMonth() + 1) + '월';
    if (!groups.length || groups[groups.length - 1].key !== key) groups.push({ key, items: [] });
    groups[groups.length - 1].items.push(j);
  }
  return groups.map((g) => <Section title={g.key}><div class="card list">{g.items.map((j) => <JItem j={j} />)}</div></Section>);
}

function JCal({ list }) {
  const [ym, setYm] = useState(() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1); });
  const [sel, setSel] = useState(dateKey());
  const by = {};
  for (const j of list) { const k = dateKey(new Date(j.at)); (by[k] = by[k] || []).push(j); }
  const today = dateKey();
  const day = by[sel] || [];
  return (
    <div>
      <div class="card pad">
        <MonthGrid ym={ym} onMove={setYm} cell={(d, k) => {
          const a = by[k], m = a && a.find((x) => x.mood);
          return (
            <button class={'cal-d' + (k === sel ? ' sel' : '') + (k === today ? ' today' : '')} disabled={k > today} onClick={() => setSel(k)} aria-label={d + '일' + (a ? ', 일기 ' + a.length + '편' : '')}>
              {d}{a && <i class="dot" style={{ background: m ? MOOD_COLORS[m.mood - 1] : 'var(--faint)' }} />}
            </button>
          );
        }} />
      </div>
      <Section title={fmtDateK(new Date(sel.replace(/-/g, '/')))}>
        {day.length ? <div class="card list">{day.map((j) => <JItem j={j} />)}</div>
          : <button class="card prompt" onClick={() => nav.push('journalEdit', { date: sel })}><p>이 날은 비어 있어요.</p><span class="link">이 날짜로 쓰기</span></button>}
      </Section>
    </div>
  );
}

function JFlow({ st }) {
  const map = {};
  for (const m of st.moods) map[m.k] = [m.v];
  const tagN = {};
  const since = dateKey(addDays(new Date(), -29));
  for (const j of st.journal) {
    const k = dateKey(new Date(j.at));
    if (j.mood) (map[k] = map[k] || []).push(j.mood);
    if (k >= since) for (const t of j.tags || []) tagN[t] = (tagN[t] || 0) + 1;
  }
  const pts = [];
  for (let i = 29; i >= 0; i--) { const a = map[dateKey(addDays(new Date(), -i))]; if (a) pts.push([10 + (29 - i) * (280 / 29), 100 - (a.reduce((x, y) => x + y, 0) / a.length - 1) * 20, Math.round(a.reduce((x, y) => x + y, 0) / a.length)]); }
  const tags = Object.keys(tagN).sort((a, b) => tagN[b] - tagN[a]).slice(0, 6);
  if (!pts.length && !tags.length) return <Empty icon="chart" title="아직 그릴 흐름이 없어요" body="오늘 화면에서 기분을 고르거나 일기에 기분을 남기면 30일 흐름이 여기에 그려집니다." />;
  const avg = pts.length ? pts.reduce((x, p) => x + (100 - p[1]) / 20 + 1, 0) / pts.length : 0;
  return (
    <div>
      <Section title="지난 30일의 기분">
        <div class="card pad">
          <svg viewBox="0 0 300 118" class="flow" role="img" aria-label={'지난 30일 기분 기록 ' + pts.length + '일, 평균 ' + avg.toFixed(1) + '점'}>
            {[1, 2, 3, 4, 5].map((v) => <line x1="10" x2="290" y1={100 - (v - 1) * 20} y2={100 - (v - 1) * 20} class="grid" />)}
            {pts.length > 1 && <polyline points={pts.map((p) => p[0].toFixed(1) + ',' + p[1].toFixed(1)).join(' ')} class="line" />}
            {pts.map((p) => <circle cx={p[0]} cy={p[1]} r="3.6" fill={MOOD_COLORS[p[2] - 1]} class="pt" />)}
            <text x="10" y="116" class="ax">30일 전</text><text x="290" y="116" class="ax" text-anchor="end">오늘</text>
          </svg>
          <p class="hint">기록한 날 {pts.length}일 · 평균 “{MOODS[Math.max(0, Math.min(4, Math.round(avg) - 1))].label}”에 가까워요</p>
        </div>
      </Section>
      {tags.length > 0 && (
        <Section title="자주 남긴 감정">
          <div class="card pad">
            {tags.map((t) => <div class="hbar"><span>{t}</span><span class="bar"><i style={{ width: (tagN[t] / tagN[tags[0]]) * 100 + '%' }} /></span><b>{tagN[t]}</b></div>)}
          </div>
        </Section>
      )}
    </div>
  );
}

export function Journal() {
  const st = useStore();
  const [view, setView] = useState('list');
  const [q, setQ] = useState('');
  const prompt = PROMPTS[dayIndex() % PROMPTS.length];
  const kw = q.trim();
  const sorted = st.journal.slice().sort((a, b) => b.at - a.at);
  const list = kw ? sorted.filter((j) => ((j.text || '') + ' ' + (j.tags || []).join(' ') + ' ' + (j.thanks || []).join(' ')).indexOf(kw) >= 0) : sorted;
  return (
    <div class="screen">
      <header class="top">
        <h1 class="top-title">일기</h1>
        <span class="top-actions"><button class="icon-btn" onClick={() => nav.push('journalEdit', {})} aria-label="새 일기 쓰기"><Icon name="plus" /></button></span>
      </header>
      <button class="card prompt" onClick={() => nav.push('journalEdit', { prompt })}>
        <span class="eyebrow">오늘의 질문</span>
        <p>{prompt}</p>
        <span class="link">이 질문으로 쓰기</span>
      </button>
      <Seg options={VIEWS} value={view} onChange={setView} />
      {view === 'list' && st.journal.length > 3 && (
        <label class="search">
          <Icon name="search" size={18} />
          <input type="search" value={q} placeholder="일기에서 찾기" onInput={(e) => setQ(e.target.value)} aria-label="일기에서 찾기" />
        </label>
      )}
      {view === 'list' && <JList list={list} kw={kw} />}
      {view === 'cal' && <JCal list={sorted} />}
      {view === 'flow' && <JFlow st={st} />}
    </div>
  );
}

const toLocal = (t) => { const d = new Date(t); return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()) + 'T' + pad2(d.getHours()) + ':' + pad2(d.getMinutes()); };

export function JournalEdit({ id, sid, prompt, date }) {
  const st = useStore();
  const orig = id ? st.journal.find((j) => j.id === id) : null;
  const todayMood = st.moods.find((m) => m.k === dateKey());
  const [mood, setMood] = useState(orig ? orig.mood || 0 : (!date && todayMood ? todayMood.v : 0));
  const [tags, setTags] = useState(orig ? orig.tags || [] : []);
  const [text, setText] = useState(orig ? orig.text || '' : '');
  const [thanks, setThanks] = useState(() => { const a = orig && orig.thanks ? orig.thanks.slice(0, 3) : []; while (a.length < 3) a.push(''); return a; });
  const [at, setAt] = useState(() => (orig ? orig.at : date ? new Date(date.replace(/-/g, '/') + ' 21:00').getTime() : Date.now()));
  const [dirty, setDirty] = useState(false);
  const sess = sessionById(orig ? orig.sid : sid);
  const q = orig ? orig.prompt : prompt;
  const ch = (fn) => (v) => { setDirty(true); fn(v); };
  const leave = () => nav.pop(true);
  useEffect(() => {
    ui.guard = dirty ? () => { nav.confirm({ title: '저장하지 않고 나갈까요?', body: '쓰던 내용은 사라집니다.', ok: '나가기', danger: true, onOk: leave }); return true; } : null;
    return () => { ui.guard = null; };
  }, [dirty]);
  const save = () => {
    const th = thanks.map((t) => t.trim()).filter(Boolean);
    if (!text.trim() && !mood && !tags.length && !th.length) { nav.toast('기분이나 글 가운데 하나는 남겨 주세요'); return; }
    const j = { at, mood, tags, text: text.trim(), thanks: th, sid: sess ? sess.id : '', prompt: q || '' };
    if (orig) j.id = orig.id;
    actions.saveJournal(j);
    if (!orig && mood && dateKey(new Date(at)) === dateKey()) actions.mood(mood);
    leave();
    nav.toast('일기를 저장했어요');
  };
  const share = async () => {
    const body = fmtDateK(new Date(at)) + '\n' + (q ? 'Q. ' + q + '\n' : '') + text.trim() + (thanks.filter((t) => t.trim()).length ? '\n\n고마운 것\n- ' + thanks.filter((t) => t.trim()).join('\n- ') : '');
    const r = await P.share({ title: '달숨 일기', text: body });
    if (r === 'copied') nav.toast('글을 복사했어요');
  };
  return (
    <Page title={orig ? '일기 고치기' : '새 일기'} right={[
      <button class="icon-btn" onClick={share} aria-label="나누기"><Icon name="share" size={20} /></button>,
      orig && <button class="icon-btn" aria-label="지우기" onClick={() => nav.confirm({ title: '이 일기를 지울까요?', body: '지운 일기는 되돌릴 수 없어요.', ok: '지우기', danger: true, onOk: () => { actions.deleteJournal(orig.id); leave(); nav.toast('일기를 지웠어요'); } })}><Icon name="trash" size={20} /></button>,
    ]}>
      <label class="field inline"><span>언제</span><input type="datetime-local" value={toLocal(at)} max={toLocal(Date.now())} onChange={(e) => { const t = new Date(e.target.value).getTime(); if (!isNaN(t)) { setDirty(true); setAt(Math.min(t, Date.now())); } }} /></label>
      {sess && <p class="linked"><Icon name="moon" size={15} />“{sess.title}” 뒤에 쓰는 글</p>}
      <h4>기분</h4>
      <div class="mood-row">
        {MOODS.map((m) => <button class={'mood-btn' + (mood === m.v ? ' on' : '')} aria-label={m.label} aria-pressed={mood === m.v ? 'true' : 'false'} onClick={() => ch(setMood)(mood === m.v ? 0 : m.v)}><MoodFace v={m.v} /></button>)}
      </div>
      {mood > 0 && <p class="hint center">{MOODS[mood - 1].label}</p>}
      <h4>지금 가까운 감정</h4>
      <Chips options={EMOTIONS} value={tags} onChange={ch(setTags)} multi />
      <h4>{q || '오늘 떠오른 것'}</h4>
      <textarea class="area" rows="7" value={text} placeholder="잘 쓰려고 하지 않아도 됩니다. 한 줄이어도 충분해요." onInput={(e) => ch(setText)(e.target.value)} aria-label="일기 내용" />
      <h4>고마운 것 세 가지 <small>골라서 적어요</small></h4>
      {thanks.map((t, i) => <input class="input" type="text" value={t} maxLength={80} placeholder={['따뜻한 물 한 잔', '먼저 건넨 인사', '무사히 지나간 하루'][i]} aria-label={'고마운 것 ' + (i + 1)} onInput={(e) => { const a = thanks.slice(); a[i] = e.target.value; ch(setThanks)(a); }} />)}
      <button class="btn block" onClick={save}>저장하기</button>
    </Page>
  );
}
