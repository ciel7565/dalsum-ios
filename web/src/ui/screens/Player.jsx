import { useEffect, useRef, useState } from 'preact/hooks';
import { Icon } from '../icons.jsx';
import { Moon, MoodFace } from '../art.jsx';
import { Sheet, AmbPicker, Range, Chips, SessionRow, useTick } from '../common.jsx';
import { VOICE_STYLES, applyStyleEmotion, toneLabel, TONE_PRESETS, applyTonePreset, semiLabel } from '../../voice-style.js';
import { nav, ui, useUi } from '../ui.js';
import { useStore, actions } from '../../store.js';
import { player, usePlayer } from '../../player.js';
import { MOODS, PHASE_NAMES, SESSIONS, sessionById, todayPicks } from '../../data/catalog.js';
import { fmtClock, slotOf, moonPhase } from '../../lib/util.js';
import { P } from '../../platform.js';
import { Moon3D } from '../../fx/Moon3D.jsx';
import { YeonsuFlow, stageItem } from '../YeonsuFlow.jsx';
import { moondust } from '../../fx/particles.js';
import { motion } from '../../fx/motion.js';
import { LiveScene } from '../../fx/Scene.jsx';
import { SCENES, sceneOf, sceneById, heroScene } from '../../data/scenes.js';
import { SceneSheet } from './Scenery.jsx';

// 자개 빛 그라디언트(진행 고리와 마침 고리에 쓴다)
const NacreStops = () => [<stop offset="0" stop-color="#9ADBD0" />, <stop offset="0.35" stop-color="#B7C4F2" />, <stop offset="0.68" stop-color="#E4B7DC" />, <stop offset="1" stop-color="#F3DCAB" />];

const stopAndTell = async () => {
  const r = await player.stop();
  if (r && r.entry) nav.toast(Math.max(1, Math.round(r.entry.sec / 60)) + '분을 기록에 남겼어요');
};

// 호흡 모드의 달: 들숨에 커지고 날숨에 작아진다(화면 갱신마다 크기를 직접 바꾼다)
function BreathOrb() {
  const ref = useRef(null), bv = useRef(0);
  useEffect(() => {
    let raf = 0;
    const loop = () => {
      const ph = player.breathPhase();
      const e = (x) => 0.5 - Math.cos(Math.PI * x) / 2;
      const s = ph.i === 0 ? 0.62 + 0.38 * e(ph.p) : ph.i === 1 ? 1 : ph.i === 2 ? 1 - 0.38 * e(ph.p) : 0.62;
      bv.current = (s - 0.62) / 0.38; // 진주의 빛무리도 같은 숨을 따른다
      if (ref.current) ref.current.style.transform = 'scale(' + s.toFixed(3) + ')';
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);
  return <div class="orb" ref={ref}><Moon3D kind="pearl" layer="player" size={220} breathFn={() => bv.current} /></div>;
}

function AmbSheet({ ps, st }) {
  return (
    <Sheet title="소리" onClose={() => nav.closeSheet()}>
      <h4>배경음</h4>
      <AmbPicker value={ps.amb} onChange={(v) => player.setAmb(v)} />
      <div class="mixer-row"><Icon name="wave" size={20} /><Range value={st.settings.ambientVol} min={0} max={1} step={0.05} label="배경음 크기" onInput={(v) => player.setAmbVol(v)} /></div>
      {ps.mode === 'guided' && <>
        <h4>목소리 <small>다음 문장부터 바뀌어요</small></h4>
        <Chips options={VOICE_STYLES.map((x) => ({ id: x.id, name: x.name }))} value={st.settings.voiceStyle || 'calm'} onChange={(v) => actions.setMany(applyStyleEmotion(v, st.settings.emotion))} />
        <div class="mixer-row"><Icon name="volume" size={20} /><Range value={st.settings.voiceVol} min={0.2} max={1} step={0.05} label="목소리 크기" onInput={(v) => actions.set('voiceVol', v)} /></div>
        <div class="mixer-row"><span class="mixer-lab">빠르기 {Math.round(st.settings.rate * 100)}%</span><Range value={st.settings.rate} min={0.6} max={1.3} step={0.05} label="말 빠르기" onInput={(v) => actions.set('rate', v)} /></div>
        <h4>목소리 톤 <small>{semiLabel(st.settings.toneSemi || 0)} · 다음 문장부터</small></h4>
        <Chips options={TONE_PRESETS.map((x) => ({ id: x.id, name: x.name }))} value={st.settings.tonePreset || 'mid'} onChange={(v) => actions.setMany(applyTonePreset(v))} />
        <div class="mixer-row"><span class="mixer-lab">톤 반음 {st.settings.toneSemi || 0}</span><Range value={st.settings.toneSemi || 0} min={-12} max={12} step={1} label="톤 반음 조절" onInput={(v) => actions.setMany({ toneSemi: v, tonePreset: 'custom' })} /></div>
        <div class="mixer-row"><span class="mixer-lab">높낮이 {Math.round(st.settings.pitch * 100)}%</span><Range value={st.settings.pitch} min={0.7} max={1.3} step={0.05} label="목소리 높낮이" onInput={(v) => actions.set('pitch', v)} /></div>
      </>}
      <h4>음색 밝기 <small>{toneLabel(st.settings.toneBright || 0)} · 바로 바뀌어요</small></h4>
      <div class="mixer-row"><Icon name="wave" size={20} /><Range value={st.settings.toneBright || 0} min={-1} max={1} step={0.1} label="음색 밝기" onInput={(v) => actions.set('toneBright', v)} /></div>
    </Sheet>
  );
}

function Done({ ps, st }) {
  const r = ps.result || {};
  const mins = Math.max(1, Math.round((r.sec || 0) / 60));
  const mood = st.moods[0] && new Date(st.moods[0].at).toDateString() === new Date().toDateString() ? st.moods[0].v : 0;
  let next = null;
  if (!r.sleep) {
    const picks = todayPicks(new Date()), order = ['morning', 'day', 'night'];
    const cand = [picks[slotOf()]].concat(order.map((k) => picks[k]), SESSIONS);
    next = cand.find((s) => s && s.id !== r.sid && s.cat !== 'sleep') || null;
  }
  const close = () => player.dismiss();
  const dust = useRef(null), rich = motion.rich();
  useEffect(() => (rich && dust.current ? moondust(dust.current, { cy: 114 / 560 }) : undefined), [rich]);
  return (
    <div class="player done">
      {rich && <canvas class="dust" ref={dust} aria-hidden="true" />}
      <div class="done-moon">
        <Moon3D layer="player" size={124} phase={0.5} detail={0.9} />
        <svg class="done-ring" viewBox="0 0 168 168" aria-hidden="true">
          <defs><linearGradient id="doneGrad" x1="0" y1="0" x2="1" y2="1"><NacreStops /></linearGradient></defs>
          <circle cx="84" cy="84" r="82" stroke="url(#doneGrad)" transform="rotate(-90 84 84)" />
        </svg>
      </div>
      <h1>{r.sleep ? '편안한 밤 되세요' : '잘 머물렀어요'}</h1>
      <p class="done-sub">{r.title} · {mins}분{r.streak > 0 ? ' · 연속 ' + r.streak + '일째' : ''}</p>
      {r.course && <p class="done-note">{r.course.label}를 마쳤어요</p>}
      {r.keep && <p class="done-note">배경음은 {st.settings.sleepKeepMin}분 더 흐르다가 서서히 꺼집니다. 화면을 꺼도 괜찮아요.</p>}
      {(r.earned || []).map((b) => <p class="done-badge"><Icon name="medal" size={18} />새 배지 · {b.name}</p>)}
      {!r.sleep && (
        <div class="done-mood">
          <span>지금 마음은 어떤가요?</span>
          <div class="mood-row">
            {MOODS.map((m) => <button class={'mood-btn' + (mood === m.v ? ' on' : '')} aria-label={m.label} aria-pressed={mood === m.v ? 'true' : 'false'} onClick={() => actions.mood(m.v)}><MoodFace v={m.v} size={32} /></button>)}
          </div>
        </div>
      )}
      <div class="done-btns">
        {!r.sleep && <button class="btn ghost on-night" onClick={() => { close(); nav.push('journalEdit', { sid: r.sid || '' }); }}><Icon name="edit" size={16} />일기 쓰기</button>}
        <button class="btn moon" onClick={close}>닫기</button>
      </div>
      {next && <div class="done-next"><span class="eyebrow">이어서 하기 좋은 것</span><SessionRow s={next} onClick={() => { close(); nav.sheet('session', { id: next.id }); }} /></div>}
    </div>
  );
}

export function PlayerOverlay() {
  const ps = usePlayer();
  const st = useStore();
  useUi(); // 소리 시트가 열리고 닫힐 때 다시 그린다
  const open = !!(ps.mode && ps.mode !== 'sound' && !ps.minimized && ps.status !== 'idle');
  // 닫히는 순간: 밤하늘 바탕만 잠깐 남겨 뒤 화면으로 스며들게 한다(누를 수 없는 얇은 막. '가볍게'에서는 쓰지 않는다)
  // 재생 화면이 사라지는 바로 그 그리기에서 막을 함께 내보낸다(한 박자 늦으면 그 사이 뒤 화면이 번쩍인다)
  const live = useRef({ open: false, veil: 0, timer: 0 }).current, [, redraw] = useState(0);
  if (live.open && !open && motion.rich()) {
    live.veil = Date.now(); clearTimeout(live.timer);
    live.timer = setTimeout(() => { live.veil = 0; redraw((n) => n + 1); }, 380);
  }
  if (open) live.veil = 0;
  live.open = open;
  if (!open) return live.veil ? <div class="player-veil" key={live.veil} aria-hidden="true" /> : null;
  if (ps.status === 'done') return <Done ps={ps} st={st} />;
  const playing = ps.status === 'playing', ending = ps.status === 'ending';
  const fav = ps.sid && st.favorites.indexOf(ps.sid) >= 0;
  const g = ps.mode === 'guided', t = ps.mode === 'timer', b = ps.mode === 'breath';
  // 뒤에 펼칠 풍경: 고른 것이 있으면 그것, 없으면 명상에 어울리는 것. '달만'이면 예전처럼 달 하나만 둔다
  const pref = st.settings.playerScene || 'auto';
  const bg = pref === 'moon' ? '' : SCENES.some((x) => x.id === pref) ? pref : g ? sceneOf(ps.sid) : b ? 'ripple' : heroScene(slotOf(), moonPhase().illum);
  const ph = b ? player.breathPhase() : null;
  const prog = g ? (ps.totalMs ? ps.posMs / ps.totalMs : 0) : ps.dur ? Math.min(1, ps.pos / ps.dur) : 0;
  const R = 132, C = 2 * Math.PI * R;
  return (
    <div class={'player ' + ps.mode + (playing ? '' : ' paused') + (bg ? ' has-scn' + (sceneById(bg).fx.moon ? ' has-moon' : '') : '')}>
      {bg && <LiveScene scene={bg} layer="player" cls="player-scn" fps={24} still={!playing && !ending} phase={moonPhase().phase} />}
      <header class="player-head">
        <button class="icon-btn" onClick={() => player.minimize(true)} aria-label="작게 접기"><Icon name="chevD" /></button>
        <div class="player-title"><b>{ps.title}</b><span>{ps.sub}</span></div>
        {g ? <button class={'icon-btn fav' + (fav ? ' on' : '')} onClick={() => actions.toggleFav(ps.sid)} aria-label={fav ? '즐겨찾기에서 빼기' : '즐겨찾기에 담기'} aria-pressed={fav ? 'true' : 'false'}><Icon name={fav ? 'heartFill' : 'heart'} /></button> : <span class="icon-btn" />}
      </header>

      <div class="stage">
        {bg && <span class="porthole" />}
        {!b && [<i class="ripple" />, <i class="ripple r2" />, <i class="ripple r3" />]}
        <svg class="stage-ring" viewBox="0 0 280 280" aria-hidden="true">
          <defs><linearGradient id="ringGrad" x1="0" y1="0" x2="1" y2="1"><NacreStops /></linearGradient></defs>
          <circle cx="140" cy="140" r={R} class="ring-bg" />
          <circle cx="140" cy="140" r={R} class="ring-fg" stroke="url(#ringGrad)" stroke-dasharray={C.toFixed(1)} stroke-dashoffset={(C * (1 - prog)).toFixed(1)} transform="rotate(-90 140 140)" />
          <g class="ring-head-g" style={{ transform: 'rotate(' + (prog * 360).toFixed(2) + 'deg)', transformOrigin: '140px 140px' }}>
            <circle cx="140" cy={140 - R} r="7" class="ring-halo" /><circle cx="140" cy={140 - R} r="2.6" class="ring-head" />
          </g>
        </svg>
        {b ? <BreathOrb /> : stageItem(ps) ? <YeonsuFlow it={stageItem(ps)} veil={!!bg} /> : bg ? null : <div class="orb breathe"><Moon3D layer="player" size={g ? 190 : 170} phase={g ? moonPhase().phase : 0.5} detail={g ? 1 : 0.3} still={!playing && !ending} /></div>}
        {t && <div class="stage-num" aria-live="off"><b>{fmtClock(ps.dur ? Math.max(0, ps.dur - ps.pos) : ps.pos)}</b><span>{ps.dur ? '남음' : '지남'}</span></div>}
        {b && ph && <div class="stage-num"><b class="word">{ph.i < 0 ? '준비' : PHASE_NAMES[ph.i]}</b><span>{Math.max(1, Math.ceil(ph.left))}</span></div>}
      </div>

      <div class={'caption cap-' + (st.settings.subtitleSize || 'normal')} aria-live="polite">
        {g && st.settings.subtitles && <p key={ps.idx}>{ending ? '' : ps.subtitle}</p>}
        {g && ps.silent && <span class="caption-note">고른 언어의 음성을 찾지 못해 자막으로 진행하고 있어요. 기기 설정에서 음성을 내려받으면 목소리가 나옵니다</span>}
        {t && <p class="soft">{ending ? '종소리가 끝나면 천천히 돌아옵니다' : '숨이 드나드는 자리에 주의를 둡니다'}</p>}
        {b && <p class="soft">{ps.pat ? ps.pat.desc : ''}</p>}
      </div>

      <div class="player-foot">
        {g && <div class="scrub"><div class="bar"><i style={{ width: prog * 100 + '%' }} /></div><div class="scrub-t"><span>{fmtClock(ps.posMs / 1000)}</span><span>{ps.idx + 1} / {ps.items.length} 문장 · 약 {fmtClock(ps.totalMs / 1000)}</span></div></div>}
        {b && <div class="scrub"><div class="scrub-t"><span>{fmtClock(Math.max(0, ps.pos))}</span><span>{ph ? Math.min(ph.cycle + 1, Math.round(ps.dur / ps.cyc)) : 1} / {Math.round(ps.dur / ps.cyc)} 번째 숨</span><span>{fmtClock(ps.dur)}</span></div></div>}
        <div class="ctl">
          {g ? <button class="icon-btn lg" onClick={() => player.seek(-1)} disabled={ending} aria-label="앞 문장"><Icon name="prev" size={26} /></button> : <span class="icon-btn lg" />}
          <button class="play-btn" onClick={() => player.toggle()} disabled={ending} aria-label={playing ? '잠시 멈춤' : '이어서'}><Icon name={playing || ending ? 'pause' : 'play'} size={30} /></button>
          {g ? <button class="icon-btn lg" onClick={() => player.seek(1)} disabled={ending} aria-label="다음 문장"><Icon name="next" size={26} /></button> : <span class="icon-btn lg" />}
        </div>
        <div class="ctl2">
          <button onClick={() => nav.sheet('amb')}><Icon name="wave" size={20} /><span>소리</span></button>
          <button onClick={() => nav.sheet('scene')}><Icon name="scene" size={20} /><span>풍경</span></button>
          {g && <button onClick={() => actions.set('subtitles', !st.settings.subtitles)} aria-pressed={st.settings.subtitles ? 'true' : 'false'} class={st.settings.subtitles ? 'on' : ''}><Icon name="subtitle" size={20} /><span>자막</span></button>}
          <button onClick={stopAndTell}><Icon name="stop" size={20} /><span>마치기</span></button>
        </div>
      </div>
      {ui.sheet && ui.sheet.name === 'amb' && <AmbSheet ps={ps} st={st} />}
      {ui.sheet && ui.sheet.name === 'scene' && <SceneSheet />}
    </div>
  );
}

export function MiniPlayer() {
  const ps = usePlayer();
  useTick(ps.sleepEnds ? 20000 : 0);
  if (!ps.mode || ps.status === 'idle' || ps.status === 'done') return null;
  if (ps.mode !== 'sound' && !ps.minimized) return null;
  const sound = ps.mode === 'sound', playing = ps.status === 'playing' || ps.status === 'ending';
  const left = ps.sleepEnds ? Math.max(1, Math.round((ps.sleepEnds - Date.now()) / 60000)) : 0;
  const sub = sound ? (left ? '약 ' + left + '분 뒤 서서히 꺼짐' : playing ? '배경음 재생 중' : '잠시 멈춤') : ps.sub + (playing ? '' : ' · 잠시 멈춤');
  const open = () => { if (sound) { const top = nav.top(); if (!top || top.name !== 'sounds') nav.push('sounds'); } else player.minimize(false); };
  return (
    <div class="mini" role="region" aria-label="재생 중">
      <button class="mini-main" onClick={open} aria-label={ps.title + ' 열기'}>
        <span class="mini-moon"><Moon size={30} phase={0.5} /></span>
        <span class="mini-text"><b>{ps.title}</b><span>{sub}</span></span>
      </button>
      <button class="icon-btn" onClick={() => player.toggle()} aria-label={playing ? '잠시 멈춤' : '이어서'}><Icon name={playing ? 'pause' : 'play'} size={22} /></button>
      <button class="icon-btn" onClick={stopAndTell} aria-label="끄기"><Icon name="x" size={20} /></button>
    </div>
  );
}
