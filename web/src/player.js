import { plusLocked, openPlus } from './plus.js';
// 재생 조종부: 안내 명상 / 자유 명상(타이머) / 호흡 / 배경음 가운데 하나를 진행하고 기록한다
import { useState, useEffect } from 'preact/hooks';
import { engine } from './audio/engine.js';
import { soundById } from './audio/sounds.js';
import { P } from './platform.js';
import { getState, actions, stats, onSettings } from './store.js';
import { lang, ttsLang, scriptLine } from './i18n.js';
import { flatten, speakMs, LENGTHS, BREATHS, catById, SESSIONS } from './data/catalog.js';
import { slotOf, syllables, pauseMarks, uid } from './lib/util.js';
import { effectivePitch } from './voice-style.js';

const speed = P.mock || 1;
// iOS에서는 화면이 꺼지면 이 코드가 멈출 수 있다. 그래서 말·종·배경음 끄기의 "계획"을 시작할 때 기기 쪽에 넘겨 두고,
// 여기서는 같은 계획을 따라가며 화면과 기록만 맞춘다. 같은 명령이 늦게 가거나 두 번 가도 결과가 같도록 엔진 시계의 시각으로 말한다.
const NATIVE = !!engine.native;
const nativeSpeech = () => NATIVE && !P.mock && !st.silent; // 기기 쪽이 말을 이어 가는 중인가
const idle = () => ({ mode: null, status: 'idle', kind: '', sid: '', title: '', sub: '', hue: 232, minimized: false, items: [], idx: 0, subtitle: '', totalMs: 0, posMs: 0, amb: '', mix: {}, sleep: false, silent: false, result: null, course: null, sleepEnds: 0, dur: 0, pos: 0, pat: null, cyc: 0, lengthId: '' });
const st = idle();
const subs = new Set();
function set(patch) { Object.assign(st, patch); subs.forEach((f) => f()); }
export function usePlayer() {
  const [, s] = useState(0);
  useEffect(() => { const f = () => s((n) => n + 1); subs.add(f); return () => subs.delete(f); }, []);
  return st;
}

let token = 0, timers = [], tickId = 0, itemWall = 0, pausedWall = 0, starts = [], runT0 = 0, lastPhase = -1, idleTimer = 0, pendingVoice = false, pendingIdx = -1; // pendingIdx: 바뀐 음성으로 이어 읽을 다음 문장(쉼 대기 중)
let start0 = 0, endAt = null, wall0 = 0, needSpeak = false, plan = null;
const later = (fn, ms) => { const id = setTimeout(fn, ms); timers.push(id); return id; };
// 엔진 시계(초). 멈춤 동안에는 서 있으므로 "실제로 한 시간"과 예약 시각을 모두 이 시계로 잰다.
const clock = () => (engine.ctx ? engine.now() : performance.now() / 1000);
const activeSec = () => Math.max(0, ((endAt != null ? endAt : clock()) - start0) * (st.mode === 'guided' ? speed : 1));
function baseReset() { timers.forEach(clearTimeout); timers = []; clearInterval(tickId); tickId = 0; pendingVoice = false; pendingIdx = -1; engine.cancelFx(); P.tts.stop(); }
function idleSoon() { clearTimeout(idleTimer); idleTimer = setTimeout(() => { if (st.status === 'idle' && engine.active.length === 0) engine.suspend(); }, 4000); }
function startTick() { clearInterval(tickId); tickId = setInterval(tick, 250); }
function begin() { start0 = clock(); endAt = null; wall0 = Date.now(); needSpeak = false; plan = null; }
// 진행 중 메모: 앱이 꺼졌다 켜져도(iOS) 기기 쪽 기록과 맞춰 마저 남길 수 있게 저장해 둔다
function remember(id) { actions.pending({ id, sid: st.sid || '', kind: st.kind, title: st.title, slot: st.slot, course: st.course, start0, wall0 }); }

function logRun(completed, wall) {
  const sec = Math.round(activeSec());
  actions.pending(null);
  if (st.mode === 'sound' || !st.mode || sec < 30) return null;
  const entry = { sid: st.sid || '', kind: st.kind, title: st.title, sec, completed, slot: st.slot };
  // 화면이 멈춘 사이 기기 쪽에서 먼저 끝났으면 그때를 기록 시각으로 삼는다
  const ended = wall || (engine.endedWall >= wall0 ? engine.endedWall : 0);
  if (ended && ended < Date.now() - 5000) entry.at = ended;
  const r = actions.log(entry);
  if (completed && st.course) actions.courseDay(st.course.id, st.course.day);
  return r;
}
function mkResult(logged, keep) {
  return { sid: st.sid, title: st.title, kind: st.kind, sec: logged ? logged.entry.sec : Math.round(activeSec()), earned: logged ? logged.earned : [], keep: !!keep, course: st.course, streak: stats().streak, sleep: st.sleep };
}
async function halt(quick) {
  if (st.status === 'idle') return null;
  const wasDone = st.status === 'done';
  token++;
  baseReset();
  const logged = wasDone ? null : logRun(false);
  engine.cancelFade();
  engine.stopAll(quick ? 0.4 : 1.2);
  await engine.resume();
  P.playback.stop(); P.keepAwake(false);
  needSpeak = false;
  set(idle());
  idleSoon();
  return logged;
}

function tick() {
  if (st.status !== 'playing') return;
  if (st.mode === 'guided') {
    const lim = st.idx + 1 < starts.length ? starts[st.idx + 1] : st.totalMs;
    set({ posMs: Math.min(lim, starts[st.idx] + Math.max(0, performance.now() - itemWall) * speed) });
  } else if (st.mode === 'timer') {
    const pos = Math.max(0, clock() - runT0);
    if (st.dur && pos >= st.dur) finishSimple(6.5); else set({ pos });
  } else if (st.mode === 'breath') {
    const pos = clock() - runT0;
    if (pos >= st.dur) { finishSimple(1.2); return; }
    const ph = breathPhase();
    if (ph.i !== lastPhase) { lastPhase = ph.i; if (ph.i >= 0 && getState().settings.haptics && !document.hidden) P.haptic(ph.i === 0 ? 'medium' : 'light'); }
    set({ pos: Math.max(0, pos) });
  }
}

// ── 안내 명상
// 안내가 끝난 뒤의 순서: 종 → tail초 기다림 → (잠들기 명상이면 keep초 더 들려준 뒤) fade초에 걸쳐 배경음을 줄이고 마침
function endPlan() {
  const s = getState().settings;
  const bell = s.bell !== 'none' ? s.bell : '';
  const keep = st.sleep && st.amb && s.sleepKeepMin > 0 ? s.sleepKeepMin * 60 : 0;
  return { bell, vol: s.bellVol == null ? 0.42 : s.bellVol, tail: bell ? 4.2 : 0.9, keep, fade: keep ? 45 : 8 };
}
async function startGuided(session, opt = {}) {
  if (plusLocked('sessions', session.id)) { openPlus('locked'); return; }   // 플러스 명상인데 아직 열지 않았으면 플러스 화면을 띄운다
  await halt(true);
  const my = ++token;
  const s = getState().settings;
  const len = LENGTHS.find((l) => l.id === (opt.lengthId || s.lengthId)) || LENGTHS[1];
  // 고른 언어의 대본 번역이 있으면 그 문장과 그 언어 음성으로 읽는다.
  // 번역이 빠진 문장이 하나라도 있으면 섞어 읽지 않고 한국어 대본+한국어 음성으로 진행한다.
  let items = flatten(session.script, len.scale), vlang = 'ko-KR';
  if (lang() !== 'ko') {
    const tr = items.map((it) => scriptLine(it.t));
    if (tr.every(Boolean)) { items = items.map((it, i) => Object.assign({}, it, { t: tr[i] })); vlang = ttsLang(); }
  }
  const rate = s.rate * (session.pace || 1);   // pace: 이 명상만 더 천천히 읽는 배율
  const ps = s.pauseScale == null ? 1.4 : s.pauseScale;   // 문장 사이 쉼 배율(차분한 기본 1.4)
  items = items.map((it) => Object.assign({}, it, { p0: it.p, p: Math.round(it.p * ps) + 300 }));
  const cps = vlang === 'ko-KR' ? getState().ttsCal.cps : 5;
  starts = []; let acc = 0;
  for (const it of items) { starts.push(acc); acc += speakMs(it.t, cps, rate) + it.p; }
  const amb = opt.amb !== undefined ? opt.amb : (session.amb || s.defaultAmbient || '');
  const cat = catById(session.cat);
  begin();
  set(Object.assign(idle(), { mode: 'guided', status: 'playing', kind: session.kind === 'story' ? 'story' : 'guided', sid: session.id, title: session.title, sub: cat.name, hue: cat.hue, slot: slotOf(), sleep: session.cat === 'sleep', items, rate, pace: session.pace || 1, vlang, totalMs: acc, amb, course: opt.course || null, lengthId: len.id }));
  await engine.unlock();
  if (my !== token) return;
  start0 = clock();
  plan = endPlan();
  const id = uid();
  remember(id);
  engine.setTone(s.toneBright || 0);
  engine.setAmbientVolume(s.duckAmbient === false ? s.ambientVol : s.ambientVol * (s.duckLevel == null ? 0.55 : s.duckLevel), 0.05);   // 안내 음성이 배경음에 묻히지 않게 낮춘다
  engine.setMix(amb ? { [amb]: 1 } : {}, 4);
  let lead = 1400;
  if (s.startBell && s.bell !== 'none') { engine.bell(s.bell, 0, s.bellVol == null ? 0.45 : s.bellVol); lead = 3400; }
  P.playback.start({ title: session.title, sub: cat.name, playing: true, id });
  P.keepAwake(s.keepAwake && session.cat !== 'sleep');
  startTick();
  itemWall = performance.now() + lead / speed;
  if (NATIVE && !P.mock) speakFrom(0, lead / 1000); // 첫 문장 전의 기다림까지 기기 쪽에 맡긴다
  else later(() => { if (my === token && st.status === 'playing') speakFrom(0); }, lead / speed);
}
async function speakFrom(i, lead) {
  const s = getState().settings, my = token;
  pendingVoice = false; pendingIdx = -1; // 지금 설정으로 읽으므로, 첫 문장 전에 바뀐 설정 때문에 다음 문장을 또 끊지 않는다
  i = Math.max(0, Math.min(st.items.length - 1, i));
  needSpeak = false;
  if (!lead) { itemWall = performance.now(); set({ idx: i, subtitle: st.items[i].t, posMs: starts[i] }); }
  const r = await P.tts.play(st.items, { start: i, rate: st.rate || s.rate, lang: st.vlang || 'ko-KR', pitch: effectivePitch(s), volume: s.voiceVol, voice: s.voiceId, lead: lead || 0, end: NATIVE && plan ? engine.nativeEnd(plan) : null });
  if (my === token && r && r.voiced === false && !st.silent) set({ silent: true, silentLang: st.vlang || 'ko-KR' });
}
function calibrate(i, ms) {
  const it = st.items[i];
  if (!it) return;
  const syl = syllables(it.t), speak = ms - pauseMarks(it.t) * 170 - 250, rate = st.rate || getState().settings.rate;
  if (syl < 8 || speak < 600 || speak > 40000) return;
  const cps = syl / (speak / 1000) / rate;
  if (cps > 2 && cps < 12) actions.calibrate(cps);
}
P.on('tts', (e) => {
  if (st.mode !== 'guided' || st.status !== 'playing') return;
  if (e.type === 'start') { itemWall = performance.now(); set({ idx: e.i, subtitle: st.items[e.i] ? st.items[e.i].t : '', posMs: starts[e.i] || 0 }); }
  else if (e.type === 'done') {
    if (!e.est && !P.mock) calibrate(e.i, typeof e.ms === 'number' ? e.ms : performance.now() - itemWall);
    if (pendingVoice && e.i + 1 < st.items.length) {
      // 바뀐 음성은 다음 문장부터. 다만 문장 사이 쉼은 건너뛰지 않고 그만큼 기다렸다 읽는다.
      pendingVoice = false; P.tts.stop();
      const nx = e.i + 1, my = token; pendingIdx = nx;
      later(() => { if (my === token && st.status === 'playing' && pendingIdx === nx) speakFrom(nx); }, (st.items[e.i].p || 0) / speed);
    } else pendingVoice = false;
  }
  else if (e.type === 'end') finishGuided(e);
});

// ── 설정 실시간 반영 (1.7.0): 재생 중에 설정을 바꿔도 바로 적용한다
const VOICE_KEYS = ['rate', 'pitch', 'voiceVol', 'voiceId', 'pauseScale', 'voiceStyle', 'emotion', 'toneSemi', 'tonePreset'];
function duckedVol(s) { return s.duckAmbient === false ? s.ambientVol : s.ambientVol * (s.duckLevel == null ? 0.55 : s.duckLevel); }
function applyAmbient(s) {
  // 취침 페이드 중에도 새 크기는 엔진에 알려 둔다(줄이는 궤적은 엔진이 지키고, 끝나면 새 크기로 돌아온다).
  const duck = st.mode === 'guided' && (st.status === 'playing' || st.status === 'paused');
  engine.setAmbientVolume(duck ? duckedVol(s) : s.ambientVol, 0.25);
}
// 쉼을 기다리며 다음 문장을 예약해 둔 채 멈추면, 이을 때 그 문장부터 새 음성으로 읽게 표시해 둔다
function parkPending() {
  if (pendingIdx < 0) return;
  const i = pendingIdx; pendingIdx = -1; needSpeak = true;
  set({ idx: i, subtitle: st.items[i] ? st.items[i].t : '', posMs: starts[i] || 0 });
}
function retimeRemaining(s) {
  // 남은 문장의 쉼·예상 시각을 새 쉼 배율·빠르기로 다시 계산한다
  const ps = s.pauseScale == null ? 1.4 : s.pauseScale;
  const cps = st.vlang === 'ko-KR' ? getState().ttsCal.cps : 5;
  st.rate = s.rate * (st.pace || 1);
  let acc = starts[st.idx] || 0;
  for (let i = st.idx; i < st.items.length; i++) {
    const it = st.items[i];
    it.p = Math.round((it.p0 == null ? it.p : it.p0) * ps) + 300;
    starts[i] = acc;
    acc += speakMs(it.t, cps, st.rate) + it.p;
  }
  set({ totalMs: acc });
}
onSettings((changed, s) => {
  if (changed.indexOf('toneBright') >= 0) engine.setTone(s.toneBright || 0);
  if (changed.some((k) => ['ambientVol', 'duckAmbient', 'duckLevel'].indexOf(k) >= 0)) applyAmbient(s);
  if (st.mode === 'guided' && (st.status === 'playing' || st.status === 'paused')) {
    if (changed.some((k) => ['bell', 'bellVol', 'sleepKeepMin'].indexOf(k) >= 0)) {
      plan = endPlan();
      if (NATIVE) P.tts.setEnd(engine.nativeEnd(plan));
    }
    if (changed.some((k) => VOICE_KEYS.indexOf(k) >= 0)) {
      retimeRemaining(s);
      if (st.status === 'playing') pendingVoice = true; // 현재 문장은 그대로 두고 다음 문장부터 새 음성으로
      else needSpeak = true; // 멈춘 상태면 이을 때 새 설정으로
    }
  }
  if (changed.indexOf('keepAwake') >= 0 && st.status === 'playing' && st.mode !== 'breath') P.keepAwake(s.keepAwake && !st.sleep);
  if (changed.indexOf('defaultAmbient') >= 0 && st.mode === 'guided' && st.status === 'playing' && !st.amb && s.defaultAmbient) player.setAmb(s.defaultAmbient);
});

// e.at(엔진 시계)·e.wall(벽시계)은 iOS의 기기 쪽이 말을 마친 때를 알려 주는 값이다. 있으면 종과 배경음 줄이기는 이미 기기 쪽이 진행 중이다.
function finishGuided(e) {
  const my = token, p = plan || endPlan();
  const byDevice = !!e && typeof e.at === 'number';
  const at = byDevice ? e.at : clock();
  endAt = at;
  set({ status: 'ending', posMs: st.totalMs, subtitle: '' });
  if (p.bell && !byDevice) engine.bell(p.bell, at, p.vol);
  later(() => {
    if (my !== token) return;
    const logged = logRun(true, byDevice ? e.wall : 0);
    const fadeAt = at + p.tail + p.keep;
    const keep = p.keep > 0 && engine.active.length > 0 && fadeAt + p.fade - clock() > 1;
    // 마침 화면을 닫아 배경음만 남긴 뒤라면(dismiss) 줄이기가 끝날 때 재생 표시도 함께 내린다
    if (keep) engine.scheduleFade(0, p.fade, () => { if (my !== token) return; P.playback.stop(); if (st.mode === 'sound') set(idle()); else set({ sleepEnds: 0 }); idleSoon(); }, fadeAt);
    else { engine.stopAll(6); P.playback.stop(); }
    P.keepAwake(false);
    clearInterval(tickId);
    set({ status: 'done', minimized: false, sleepEnds: keep ? Date.now() + (fadeAt + p.fade - clock()) * 1000 : 0, result: mkResult(logged, keep) });
    P.haptic('success');
    const s2 = getState().settings;
    if (s2.autoNext && !st.sleep && st.sid) {   // 같은 갈래의 다음 명상을 5초 뒤 이어서 재생(잠들기 명상 제외)
      const pool = SESSIONS.filter((x) => x.cat === (SESSIONS.find((y) => y.id === st.sid) || {}).cat);
      const nx = pool[(pool.findIndex((x) => x.id === st.sid) + 1) % pool.length];
      if (nx && nx.id !== st.sid) later(() => { if (my === token && st.status === 'done') startGuided(nx); }, 5000 / speed);
    }
  }, (Math.max(0, at + p.tail - clock()) * 1000) / speed);
}

// ── 자유 명상(타이머)·호흡 공통 마무리. tail: 끝난 뒤 배경음을 끄기까지의 여유(초)
function finishSimple(tail) {
  const my = token, end = runT0 + st.dur;
  endAt = Math.min(clock(), end);
  set({ status: 'ending', pos: st.dur });
  later(() => {
    if (my !== token) return;
    const logged = logRun(true);
    engine.stopAll(5); P.playback.stop(); P.keepAwake(false);
    clearInterval(tickId);
    set({ status: 'done', minimized: false, result: mkResult(logged, false) });
    P.haptic('success');
  }, Math.max(0, end + tail - clock()) * 1000);
}
async function startTimer(opt) {
  await halt(true);
  const my = ++token, s = getState().settings;
  const dur = Math.round((opt.min || 0) * 60), amb = opt.amb || '';
  begin();
  runT0 = clock() + 0.4;
  set(Object.assign(idle(), { mode: 'timer', status: 'playing', kind: 'timer', title: '자유 명상', sub: dur ? opt.min + '분' : '시간 제한 없음', slot: slotOf(), amb, dur, interval: opt.intervalMin || 0 }));
  await engine.unlock();
  if (my !== token) return;
  start0 = clock();
  const id = uid();
  remember(id);
  engine.setAmbientVolume(s.ambientVol, 0.05);
  engine.setMix(amb ? { [amb]: 1 } : {}, 2.5);
  runT0 = start0 + 0.4;
  const bell = s.bell === 'none' ? null : s.bell;
  if (bell) {
    engine.bell(bell, runT0, 0.6);
    const limit = dur || 3 * 3600;
    if (opt.intervalMin) for (let t = opt.intervalMin * 60; t < limit - 5; t += opt.intervalMin * 60) engine.bell('chime', runT0 + t, 0.4);
    if (dur) { engine.bell(bell, runT0 + dur, 0.6); engine.bell(bell, runT0 + dur + 2.6, 0.5); engine.bell(bell, runT0 + dur + 5.2, 0.45); }
  }
  if (dur) engine.planEnd(runT0 + dur + 6.5, 5, runT0 + dur);
  P.playback.start({ title: '자유 명상', sub: st.sub, playing: true, id });
  P.keepAwake(s.keepAwake);
  startTick();
}
async function startBreath(opt) {
  await halt(true);
  const my = ++token, s = getState().settings;
  // opt.ph: 직접 정한 박자(들이쉬기·멈추기·내쉬기·멈추기, 초). 들숨과 날숨은 1초 이상이어야 한다
  const own = Array.isArray(opt.ph) && opt.ph.length === 4 ? opt.ph.map((v, i) => Math.max(i % 2 ? 0 : 1, Math.min(20, Math.round(+v || 0)))) : null;
  const pat = own ? { id: 'custom', name: '나만의 호흡', desc: '직접 정한 박자로 숨을 쉽니다.', ph: own } : BREATHS.find((b) => b.id === opt.id) || BREATHS[0];
  const cyc = pat.ph.reduce((a, b) => a + b, 0);
  const n = Math.max(1, Math.round(((opt.min || 3) * 60) / cyc));
  const amb = opt.amb || '';
  begin(); lastPhase = -1;
  runT0 = clock() + 3.2; // 소리 준비가 끝나면 아래에서 다시 맞춘다
  set(Object.assign(idle(), { mode: 'breath', status: 'playing', kind: 'breath', title: pat.name, sub: '호흡', slot: slotOf(), hue: 200, amb, dur: n * cyc, cyc, pat }));
  await engine.unlock();
  if (my !== token) return;
  start0 = clock();
  const id = uid();
  remember(id);
  engine.setAmbientVolume(s.ambientVol, 0.05);
  engine.setMix(amb ? { [amb]: 1 } : {}, 2.5);
  runT0 = start0 + 3.2; // 3초 준비
  if (s.breathTones) for (let k = 0; k < n; k++) {
    const c0 = runT0 + k * cyc;
    engine.tone(196, 294, c0, pat.ph[0], 0.09);
    engine.tone(294, 196, c0 + pat.ph[0] + pat.ph[1], pat.ph[2], 0.09);
  }
  engine.planEnd(runT0 + n * cyc + 1.2, 5, runT0 + n * cyc);
  P.playback.start({ title: pat.name, sub: '호흡', playing: true, id });
  P.keepAwake(true);
  startTick();
}
// 현재 호흡 단계: {pre}(시작 전 남은 초) 또는 {i: 0들숨 1멈춤 2날숨 3멈춤, p: 진행률, left: 남은 초, cycle}
function breathPhase() {
  const t = clock() - runT0;
  if (!st.pat) return { i: -1, p: 0, left: 0, cycle: 0 };
  if (t < 0) return { i: -1, pre: -t, p: 0, left: -t, cycle: 0 };
  let c = t % st.cyc;
  for (let i = 0; i < 4; i++) { const d = st.pat.ph[i]; if (c < d) return { i, p: c / d, left: d - c, cycle: Math.floor(t / st.cyc) }; c -= d; }
  return { i: 0, p: 0, left: 0, cycle: 0 };
}

// ── 배경음(믹서)
async function playSound(mix, title) {
  const ids = Object.keys(mix);
  if (!ids.length) { if (st.mode === 'sound') await halt(false); return; }
  if (st.mode !== 'sound') { await halt(true); ++token; begin(); }
  const s = getState().settings;
  const name = title || (ids.length === 1 ? (soundById(ids[0]) || {}).name : '나만의 섞음 · ' + ids.length + '가지');
  set({ mode: 'sound', status: 'playing', kind: 'sound', title: name, sub: '배경음', mix, minimized: true, result: null });
  await engine.unlock();
  engine.setAmbientVolume(s.ambientVol, 0.05);
  engine.setMix(mix, 1.2);
  P.playback.start({ title: name, sub: '배경음', playing: true });
}
function setSleepTimer(min) {
  if (!min) { engine.cancelFade(); set({ sleepEnds: 0 }); return; }
  const my = token;
  engine.scheduleFade(min * 60, 30, () => { if (my === token) { P.playback.stop(); set(idle()); idleSoon(); } });
  set({ sleepEnds: Date.now() + min * 60000 + 30000 });
}

async function pause() {
  if (st.status !== 'playing') return;
  timers.forEach(clearTimeout); timers = [];
  if (pendingVoice) { pendingVoice = false; needSpeak = true; P.tts.stop(); } // 바뀐 음성은 이을 때 현재 문장부터 적용
  parkPending();
  if (st.mode === 'sound' && st.sleepEnds) { engine.cancelFade(); st.sleepEnds = 0; }
  pausedWall = performance.now();
  if (NATIVE) {
    // 말을 그 자리에서 멈춰 둔다(잠금 화면의 멈춤과 같은 동작). 소리 없이 자막만 넘기는 중이면 그 진행만 세운다.
    if (!nativeSpeech()) P.tts.stop();
    await P.playback.pause();
  } else { P.tts.stop(); await engine.suspend(); }
  set({ status: 'paused' });
  P.playback.update({ title: st.title, sub: st.sub, playing: false });
}
async function resume() {
  if (st.status !== 'paused') return;
  if (NATIVE) await P.playback.resume(); else await engine.resume();
  const cont = nativeSpeech() && !needSpeak; // 기기 쪽이 멈춘 자리에서 말을 잇는다
  if (cont) itemWall += performance.now() - pausedWall;
  set({ status: 'playing' });
  if (st.mode === 'guided' && !cont) speakFrom(st.idx);
  P.playback.update({ title: st.title, sub: st.sub, playing: true });
}
// 잠금 화면·이어폰 버튼, 전화 같은 끼어들기(iOS)는 기기 쪽이 이미 멈추거나 이어 놓고 알려 준다. 화면 상태만 따라간다.
function mirror(action) {
  if (action === 'pause' && st.status === 'playing') {
    if (st.mode === 'sound' && st.sleepEnds) { engine.cancelFade(); st.sleepEnds = 0; }
    if (!nativeSpeech()) P.tts.stop();
    parkPending();
    pausedWall = performance.now();
    set({ status: 'paused' });
  } else if (action === 'play' && st.status === 'paused') {
    const cont = nativeSpeech() && !needSpeak;
    if (cont) itemWall += performance.now() - pausedWall;
    set({ status: 'playing' });
    if (st.mode === 'guided' && !cont) speakFrom(st.idx);
  }
}
// 화면이 꺼져 타이머가 느려져도 기기 쪽이 1초마다 깨워 준다(Android·iOS)
P.on('tick', () => { if (tickId) tick(); });
P.on('remote', (e) => {
  if (e.done && (e.action === 'pause' || e.action === 'play')) { mirror(e.action); return; }
  if (e.action === 'stop') player.stop(); else if (e.action === 'pause') pause(); else if (e.action === 'play') resume(); else player.toggle();
});
// 앱이 다시 앞에 왔을 때. iOS는 그동안 기기 쪽에서 진행된 일(session)을 함께 알려 준다.
P.on('resume', (e) => {
  const n = e && e.session;
  if (n && st.status !== 'idle' && st.status !== 'done') {
    if (n.stopped) { player.stop(); return; }
    mirror(n.paused ? 'pause' : 'play');
    if (st.mode === 'guided' && st.status === 'playing' && n.tts) {
      if (typeof n.tts.endAt === 'number') finishGuided({ at: n.tts.endAt, wall: n.tts.wall });
      else if (n.tts.i >= 0 && n.tts.i !== st.idx && st.items[n.tts.i]) { itemWall = performance.now(); set({ idx: n.tts.i, subtitle: st.items[n.tts.i].t, posMs: starts[n.tts.i] }); }
    }
  }
  // 꺼지기까지 남은 시간 표시는 엔진 시계의 계획에서 다시 계산한다(잠금 화면에서 멈췄다 이은 만큼 밀린다)
  const f = engine.fadePlan;
  if (st.sleepEnds && f) set({ sleepEnds: Date.now() + Math.max(0, f.at + f.fade - engine.now()) * 1000 });
  if (tickId) tick();
});
// 앱이 꺼졌다 다시 켜졌을 때(iOS): 저장해 둔 진행 중 메모와 기기 쪽의 마지막 재생 기록이 같은 것이면 기록을 마저 남긴다
export async function recoverPending() {
  const p = getState().pending;
  if (!p) return;
  let r = null;
  try { r = await P.playback.last(); } catch (e) {}
  actions.pending(null);
  if (!r || r.id !== p.id || typeof r.endRef !== 'number') return;
  const sec = Math.round(r.endRef - p.start0);
  if (!(sec >= 30) || sec > 12 * 3600) return;
  actions.log({ sid: p.sid, kind: p.kind, title: p.title, sec, completed: !!r.completed, slot: p.slot, at: r.endedWall || p.wall0 });
  if (r.completed && p.course) actions.courseDay(p.course.id, p.course.day);
}

export const player = {
  state: st,
  startGuided, startTimer, startBreath, playSound, setSleepTimer, breathPhase, pause, resume,
  toggle() { if (st.status === 'playing') pause(); else if (st.status === 'paused') resume(); },
  // 그만하기: 30초 이상 했으면 기록을 남기고 그 내용을 돌려준다
  stop() { return halt(false); },
  seek(d) {
    if (st.mode !== 'guided' || (st.status !== 'playing' && st.status !== 'paused')) return;
    pendingVoice = false; pendingIdx = -1;
    const i = Math.max(0, Math.min(st.items.length - 1, st.idx + d));
    if (st.status === 'playing') { P.tts.stop(); speakFrom(i); }
    else { if (nativeSpeech()) { P.tts.stop(); needSpeak = true; } set({ idx: i, subtitle: st.items[i].t, posMs: starts[i] }); }
  },
  minimize(v) { set({ minimized: v }); },
  setAmb(id) {
    set({ amb: id });
    engine.setMix(id ? { [id]: 1 } : {}, 1.5);
    if (st.mode === 'guided') { plan = endPlan(); if (NATIVE) P.tts.setEnd(engine.nativeEnd(plan)); }
  },
  setAmbVol(v) {
    const left = st.sleepEnds ? (st.sleepEnds - Date.now()) / 1000 : 0;
    actions.set('ambientVol', v); // 실제 볼륨은 설정 실시간 반영이 덕킹까지 계산해 적용한다
    if (left > 5 && st.mode === 'sound') setSleepTimer(Math.max(0.1, (left - 30) / 60));
  },
  // 마침 화면 닫기. 잠들기 명상 뒤 배경음이 이어지는 중이면 배경음 재생 상태로 넘긴다.
  dismiss() {
    if (st.status !== 'done') return;
    if (st.result && st.result.keep && st.sleepEnds && engine.active.length) {
      const snd = soundById(st.amb);
      set({ mode: 'sound', status: 'playing', kind: 'sound', sid: '', title: snd ? snd.name : '배경음', sub: '배경음', result: null, minimized: true, mix: { [st.amb]: 1 } });
    } else { token++; engine.cancelFade(); engine.stopAll(1); set(idle()); idleSoon(); }
  },
};
