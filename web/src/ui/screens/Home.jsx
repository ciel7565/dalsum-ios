import { dateLine } from '../../i18n.js';
import { useState } from 'preact/hooks';
import { Icon } from '../icons.jsx';
import { Cover, MoodFace, MoonGlyph } from '../art.jsx';
import { SessionRow, Section, minsOf } from '../common.jsx';
import { nav } from '../ui.js';
import { useStore, actions, stats, todaySlots, todayMinutes } from '../../store.js';
import { todayPicks, MOODS, CATS, catById, sessionById, COURSES, QUOTES, TIPS } from '../../data/catalog.js';
import { slotOf, SLOT_LABEL, moonPhase, dayIndex, dateKey, WEEK } from '../../lib/util.js';
import { P } from '../../platform.js';
import { LiveScene } from '../../fx/Scene.jsx';
import { heroScene, sceneById } from '../../data/scenes.js';
import { ToolGlyph } from '../../fx/Glyphs.jsx';

const GREET = { morning: '좋은 아침이에요', day: '잠깐 숨 고를 시간이에요', night: '오늘도 애썼어요' };
const SLOTS = ['morning', 'day', 'night'];

export function Home() {
  const st = useStore();
  const now = new Date();
  const [slot, setSlot] = useState(slotOf(now));
  const picks = todayPicks(now);
  const pick = picks[slot];
  const cat = catById(pick.cat);
  const slots = todaySlots();
  const s = stats();
  const mp = moonPhase(now);
  const hs = heroScene(slot, mp.illum), hg = sceneById(hs);
  const di = dayIndex(now);
  const todayMood = st.moods.find((m) => m.k === dateKey(now)) || null;
  const name = st.profile.name;
  const mins = todayMinutes(), goal = st.profile.goalMin || 10;
  const recent = [];
  for (const h of st.history) { if (h.sid && recent.indexOf(h.sid) < 0 && sessionById(h.sid)) recent.push(h.sid); if (recent.length >= 3) break; }
  let course = null;
  for (const c of COURSES) { const p = st.courses[c.id]; if (p && p.done.length < c.days.length && (!course || (p.last || 0) > (st.courses[course.id].last || 0))) course = c; }
  const quote = QUOTES[di % QUOTES.length], tip = TIPS[di % TIPS.length];
  const doneCount = SLOTS.filter((k) => slots[k]).length;

  return (
    <div class="screen home">
      <header class="top">
        <span class="top-date" translate="no">{dateLine(now, `${now.getMonth() + 1}월 ${now.getDate()}일 ${WEEK[now.getDay()]}요일`)}</span>
        <span class="top-actions">
          <button class="icon-btn" onClick={() => nav.push('reminders')} aria-label="알림 설정"><Icon name="bell" /></button>
          <button class="icon-btn" onClick={() => nav.push('settings')} aria-label="설정"><Icon name="sliders" /></button>
        </span>
      </header>
      <h1 class="greet">{name ? name + '님, ' : ''}{GREET[slotOf(now)]}</h1>

      <section class="hero">
        <LiveScene scene={hs} cls="hero-scn" phase={mp.phase} pos={[0.5, hg.hy]} />
        <div class="hero-shade" />
        <div class="hero-top">
          <button class="chip-glass" onClick={() => nav.push('moon')} aria-label={'오늘의 달: ' + mp.name}><MoonGlyph phase={mp.phase} size={15} />{mp.name}</button>
          <button class="chip-glass" onClick={() => nav.push('scenery', { scene: hs })} aria-label={hg.name + ' 풍경 감상'}><Icon name="expand" size={15} />풍경</button>
        </div>
        <div class="hero-text" key={slot}>
          <span class="eyebrow">오늘의 {SLOT_LABEL[slot]} · {hg.name}</span>
          <h2>{pick.title}</h2>
          <p>{pick.desc}</p>
          <span class="hero-meta">{cat.name} · {minsOf(pick)}분{slots[slot] ? ' · 마침' : ''}</span>
        </div>
        <div class="hero-bottom">
          <div class="slot-tabs" role="tablist" aria-label="아침, 낮, 밤">
            {SLOTS.map((k) => (
              <button role="tab" aria-selected={k === slot ? 'true' : 'false'} class={(k === slot ? 'on' : '') + (slots[k] ? ' done' : '')} onClick={() => setSlot(k)}>
                {slots[k] && <Icon name="check" size={13} sw={2.4} />}{SLOT_LABEL[k]}
              </button>
            ))}
          </div>
          <button class="btn moon" onClick={() => nav.sheet('session', { id: pick.id })}><Icon name="play" size={16} />시작하기</button>
        </div>
      </section>

      <div class="goal">
        <div class="goal-text"><span>오늘 <b>{mins}분</b> / 목표 {goal}분</span><span>{doneCount === 3 ? '세 번 모두 채웠어요' : s.streak > 0 ? '연속 ' + s.streak + '일째' : '오늘 첫 숨을 쉬어 볼까요'}</span></div>
        <div class="bar"><i style={{ width: Math.min(100, (mins / goal) * 100) + '%' }} /></div>
      </div>

      <section class="card mood">
        <h3>지금 마음은 어떤가요?</h3>
        <div class="mood-row">
          {MOODS.map((m) => (
            <button class={'mood-btn' + (todayMood && todayMood.v === m.v ? ' on' : '')} aria-label={m.label} aria-pressed={todayMood && todayMood.v === m.v ? 'true' : 'false'}
              onClick={() => { actions.mood(m.v); if (st.settings.haptics) P.haptic('light'); }}>
              <MoodFace v={m.v} />
            </button>
          ))}
        </div>
        {todayMood && (
          <div class="mood-rec">
            <p>“{MOODS[todayMood.v - 1].label}” — 이런 시간은 어때요?</p>
            {MOODS[todayMood.v - 1].rec.map((id) => sessionById(id)).filter(Boolean).map((x) => <SessionRow s={x} />)}
          </div>
        )}
      </section>

      <div class="tools">
        <button onClick={() => nav.push('timer')}><ToolGlyph kind="timer" /><span>자유 명상</span></button>
        <button onClick={() => nav.push('breath')}><ToolGlyph kind="breath" /><span>호흡</span></button>
        <button onClick={() => nav.push('sounds')}><ToolGlyph kind="wave" /><span>소리</span></button>
        <button onClick={() => nav.push('scenery', { scene: hs })}><ToolGlyph kind="scene" /><span>풍경</span></button>
      </div>

      {course && (() => {
        const p = st.courses[course.id], day = p.done.length, sess = sessionById(course.days[Math.min(day, course.days.length - 1)][0]);
        return (
          <Section title="이어서 하기">
            <button class="card course-next" onClick={() => nav.push('course', { id: course.id })}>
              <Cover id={course.id} hue={course.hue} motif="hill" size={56} />
              <span class="srow-main"><b>{course.title}</b><span>{day + 1}일차 · {sess ? sess.title : ''}</span></span>
              <span class="ring-num">{day}/{course.days.length}</span>
            </button>
          </Section>
        );
      })()}

      {recent.length > 0 && (
        <Section title="최근에 한 명상" more="기록" onMore={() => nav.push('history')}>
          <div class="card list">{recent.map((id) => <SessionRow s={sessionById(id)} />)}</div>
        </Section>
      )}

      <Section title="주제별" more="모두 보기" onMore={() => nav.tab('explore')}>
        <div class="cat-grid">
          {CATS.map((c) => (
            <button class="cat-tile" onClick={() => nav.push('category', { id: c.id })}>
              <Cover id={c.id} hue={c.hue} motif={c.motif} wide={74} radius={12} />
              <b>{c.name}</b>
            </button>
          ))}
        </div>
      </Section>

      <section class="quote">
        <p>{quote}</p>
        <button class="link" onClick={async () => { const r = await P.share({ title: '달숨', text: quote + '\n— 달숨' }); if (r === 'copied') nav.toast('문장을 복사했어요'); }}><Icon name="share" size={15} />나누기</button>
      </section>

      <section class="card tip">
        <span class="eyebrow">오늘의 작은 요령</span>
        <b>{tip[0]}</b>
        <p>{tip[1]}</p>
      </section>
    </div>
  );
}
