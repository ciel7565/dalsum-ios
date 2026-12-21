import { useState } from 'preact/hooks';
import { Icon } from '../icons.jsx';
import { Cover } from '../art.jsx';
import { SessionRow, Section, Page, Sheet, Seg, AmbPicker, Empty, minsOf } from '../common.jsx';
import { nav } from '../ui.js';
import { useStore, actions } from '../../store.js';
import { CATS, catById, sessionById, SESSIONS, LENGTHS } from '../../data/catalog.js';
import { player } from '../../player.js';

export const CAT_DESC = {
  morning: '하루를 여는 짧은 깨우기', breath: '숨에 주의를 두는 기본 연습', calm: '불안이 올라올 때 붙잡을 자리', heavy: '무거운 마음 곁에 머무르기',
  kind: '고마움과 다정함을 기르는 시간', work: '일하는 사이 1~5분', body: '몸의 감각을 차례로 살피기', sleep: '잠으로 넘어가는 느린 안내와 이야기',
};
const FILTERS = [{ id: 'all', name: '전체' }, { id: 'fav', name: '즐겨찾기' }, { id: 'new', name: '새로 나온' }, { id: 'short', name: '5분 이하' }, { id: 'story', name: '이야기' }];

export function Explore() {
  const st = useStore();
  const [q, setQ] = useState('');
  const [f, setF] = useState('all');
  const kw = q.trim();
  const match = (s) => {
    if (kw && (s.title + ' ' + s.desc + ' ' + catById(s.cat).name).indexOf(kw) < 0) return false;
    if (f === 'fav') return st.favorites.indexOf(s.id) >= 0;
    if (f === 'new') return !!s.isNew;
    if (f === 'short') return minsOf(s) <= 5;
    if (f === 'story') return s.kind === 'story';
    return true;
  };
  const flat = kw || f !== 'all';
  const found = flat ? SESSIONS.filter(match) : [];
  return (
    <div class="screen">
      <header class="top"><h1 class="top-title">둘러보기</h1></header>
      <label class="search">
        <Icon name="search" size={18} />
        <input type="search" value={q} placeholder="제목이나 주제로 찾기" onInput={(e) => setQ(e.target.value)} aria-label="명상 찾기" />
        {q && <button class="icon-btn sm" onClick={() => setQ('')} aria-label="지우기"><Icon name="x" size={16} /></button>}
      </label>
      <div class="hscroll filters">
        {FILTERS.map((o) => <button class={'chip' + (f === o.id ? ' on' : '')} aria-pressed={f === o.id ? 'true' : 'false'} onClick={() => setF(o.id)}>{o.name}</button>)}
      </div>
      {flat ? (
        found.length ? <div class="card list">{found.map((s) => <SessionRow s={s} sub={catById(s.cat).name + ' · ' + s.desc} />)}</div>
          : <Empty icon="search" title={f === 'fav' && !kw ? '아직 즐겨찾기가 없어요' : '찾는 명상이 없어요'} body={f === 'fav' && !kw ? '명상을 열고 하트를 누르면 여기에 모입니다.' : '다른 낱말로 찾거나 조건을 바꿔 보세요.'} action="조건 지우기" onAction={() => { setQ(''); setF('all'); }} />
      ) : CATS.map((c) => {
        const list = SESSIONS.filter((s) => s.cat === c.id);
        return (
          <Section title={c.name} more={'모두 ' + list.length} onMore={() => nav.push('category', { id: c.id })}>
            <div class="card list">{list.slice(0, 3).map((s) => <SessionRow s={s} />)}</div>
          </Section>
        );
      })}
    </div>
  );
}

export function CategoryPage({ id }) {
  useStore();
  const c = catById(id) || CATS[0];
  const list = SESSIONS.filter((s) => s.cat === c.id);
  const guides = list.filter((s) => s.kind !== 'story'), stories = list.filter((s) => s.kind === 'story');
  return (
    <Page title={c.name}>
      <div class="band"><Cover id={c.id} hue={c.hue} motif={c.motif} wide={132} radius={18} /></div>
      <p class="lead">{CAT_DESC[c.id]} · {list.length}편</p>
      <div class="card list">{guides.map((s) => <SessionRow s={s} />)}</div>
      {stories.length > 0 && <Section title="잠자리 이야기"><div class="card list">{stories.map((s) => <SessionRow s={s} />)}</div></Section>}
    </Page>
  );
}

// 명상을 누르면 올라오는 시작 창: 길이와 배경음을 고르고 시작한다
export function SessionSheet({ id, course, lesson }) {
  const st = useStore();
  const s = sessionById(id);
  const [len, setLen] = useState(st.settings.lengthId);
  const [amb, setAmb] = useState(s ? (s.amb || st.settings.defaultAmbient || '') : '');
  if (!s) return null;
  const cat = catById(s.cat), fav = st.favorites.indexOf(s.id) >= 0;
  const start = () => {
    if (len !== st.settings.lengthId) actions.set('lengthId', len);
    nav.closeSheet();
    player.startGuided(s, { lengthId: len, amb, course });
  };
  return (
    <Sheet onClose={() => nav.closeSheet()} title={s.title}>
      <div class="ss-head">
        <Cover id={s.id} hue={cat.hue} motif={cat.motif} size={68} radius={16} />
        <div>
          <span class="eyebrow">{course ? course.label : cat.name}{s.kind === 'story' ? ' · 이야기' : ''}</span>
          <p>{s.desc}</p>
        </div>
        <button class={'icon-btn fav' + (fav ? ' on' : '')} onClick={() => actions.toggleFav(s.id)} aria-label={fav ? '즐겨찾기에서 빼기' : '즐겨찾기에 담기'} aria-pressed={fav ? 'true' : 'false'}><Icon name={fav ? 'heartFill' : 'heart'} /></button>
      </div>
      {lesson && <p class="lesson">{lesson}</p>}
      <h4>길이</h4>
      <Seg options={LENGTHS.map((l) => ({ id: l.id, name: l.name, sub: minsOf(s, l.id) + '분' }))} value={len} onChange={setLen} />
      <h4>배경음</h4>
      <AmbPicker value={amb} onChange={setAmb} />
      <button class="btn block" onClick={start}><Icon name="play" size={16} />시작하기</button>
      <p class="hint">안내는 고른 언어의 음성으로 읽어 드려요. 그 언어 음성이 기기에 없으면 자막으로 진행돼요.</p>
    </Sheet>
  );
}
