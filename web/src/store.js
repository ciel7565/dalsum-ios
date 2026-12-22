// 앱 상태(설정·기록·일기 등)와 저장. 모든 자료는 이 기기 안에만 보관된다.
import { useState, useEffect } from 'preact/hooks';
import { P } from './platform.js';
import { BADGES, COURSES, CHALLENGE_DAYS } from './data/catalog.js';
import { dateKey, addDays, parseKey, uid, slotOf } from './lib/util.js';

const DEFAULT = () => ({
  v: 1,
  profile: { name: '', createdAt: Date.now(), goalMin: 10 },
  onboarded: false,
  settings: {
    theme: 'time', voiceId: '', rate: 0.82, pitch: 0.9, voiceVol: 1, ambientVol: 0.45, defaultAmbient: '', pauseScale: 1.4, duckAmbient: true, autoNext: false,
    voiceStyle: 'calm', emotion: 'none', toneBright: -0.1, bellVol: 0.45, duckLevel: 0.55, tonePreset: 'mid', toneSemi: 0, myTones: [],
    bell: 'bowl', startBell: true, subtitles: true, subtitleSize: 'normal', favSort: 'recent', keepAwake: true, haptics: true, breathTones: true,
    lengthId: 'normal', sleepKeepMin: 20, motion: 'rich', playerScene: 'auto', breathCustom: [4, 0, 6, 0], lang: '', plusCode: '',
  },
  reminders: [
    { id: 'morning', label: '아침 명상', body: '하루를 여는 숨 한 번, 어떠세요?', hour: 7, minute: 30, days: [1, 1, 1, 1, 1, 1, 1], enabled: false },
    { id: 'day', label: '낮 숨 고르기', body: '잠깐 멈추고 어깨를 내려 볼까요?', hour: 13, minute: 0, days: [0, 1, 1, 1, 1, 1, 0], enabled: false },
    { id: 'night', label: '잠들기 전', body: '오늘을 내려놓을 시간이에요.', hour: 22, minute: 30, days: [1, 1, 1, 1, 1, 1, 1], enabled: false },
  ],
  history: [], favorites: [], journal: [], moods: [],
  courses: {}, challenge: null, mixes: [], badges: {}, ttsCal: { cps: 5, n: 0 },
  pending: null, // 진행 중인 명상의 메모. 앱이 꺼졌다 켜져도 기록을 마저 남기기 위한 것(iOS)
});

let state = DEFAULT();
const subs = new Set();
const settingsSubs = new Set();
// 설정이 바뀔 때 바뀐 키 목록과 새 설정을 알려 준다(재생 중 실시간 반영용)
export function onSettings(fn) { settingsSubs.add(fn); return () => settingsSubs.delete(fn); }
function notifySettings(prev, next) {
  const changed = Object.keys(next).filter((k) => prev[k] !== next[k]);
  if (changed.length) settingsSubs.forEach((f) => { try { f(changed, next, prev); } catch (e) { console.error(e); } });
}
let saveTimer = 0;
let statsCache = null;

const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const numIn = (v, a, b, d) => { const n = +v; return Number.isFinite(n) ? Math.min(b, Math.max(a, n)) : d; };
function merge(base, inc) {
  if (!isObj(inc)) inc = {};
  const out = Object.assign({}, base, inc);
  out.profile = Object.assign({}, base.profile, isObj(inc.profile) ? inc.profile : {});
  out.settings = Object.assign({}, base.settings, isObj(inc.settings) ? inc.settings : {});
  // 1.5.0: 옛 기본값(빠르기 0.9·높낮이 1·배경음 0.55)을 그대로 쓰던 기기만 차분한 명상 음성으로 옮긴다. 직접 바꾼 값은 건드리지 않는다.
  if (inc.settings && inc.settings.rate === 0.9 && inc.settings.pitch === 1) { out.settings.rate = 0.82; out.settings.pitch = 0.9; }
  if (inc.settings && inc.settings.ambientVol === 0.55) out.settings.ambientVol = 0.45;
  out.ttsCal = Object.assign({}, base.ttsCal, isObj(inc.ttsCal) ? inc.ttsCal : {});
  for (const k of ['history', 'favorites', 'journal', 'moods', 'mixes', 'reminders']) if (!Array.isArray(out[k])) out[k] = base[k];
  for (const k of ['courses', 'badges']) if (!isObj(out[k])) out[k] = {};
  // 백업 파일이 깨졌거나 손으로 고쳐진 값이어도 화면이 NaN·오류로 멈추지 않게 범위 안으로 다듬는다
  const s = out.settings, d = base.settings;
  s.rate = numIn(s.rate, 0.6, 1.3, d.rate); s.pitch = numIn(s.pitch, 0.7, 1.3, d.pitch);
  s.voiceVol = numIn(s.voiceVol, 0, 1, d.voiceVol); s.ambientVol = numIn(s.ambientVol, 0, 1, d.ambientVol);
  s.pauseScale = numIn(s.pauseScale, 0.6, 2.2, d.pauseScale); s.duckLevel = numIn(s.duckLevel, 0.2, 1, d.duckLevel);
  s.bellVol = numIn(s.bellVol, 0.1, 1, d.bellVol); s.toneBright = numIn(s.toneBright, -1, 1, d.toneBright);
  s.toneSemi = Math.round(numIn(s.toneSemi, -12, 12, 0)); s.sleepKeepMin = numIn(s.sleepKeepMin, 0, 120, d.sleepKeepMin);
  s.myTones = (Array.isArray(s.myTones) ? s.myTones : []).filter(isObj).slice(0, 12).map((x, i) => ({
    id: typeof x.id === 'string' && x.id ? x.id : 'tone-' + i, name: typeof x.name === 'string' && x.name ? x.name : '내 톤 ' + (i + 1),
    toneSemi: Math.round(numIn(x.toneSemi, -12, 12, 0)), toneBright: numIn(x.toneBright, -1, 1, 0),
    rate: numIn(x.rate, 0.6, 1.3, d.rate), pitch: numIn(x.pitch, 0.7, 1.3, d.pitch),
    voiceStyle: typeof x.voiceStyle === 'string' ? x.voiceStyle : d.voiceStyle,
    emotion: typeof x.emotion === 'string' ? x.emotion : d.emotion, pauseScale: numIn(x.pauseScale, 0.6, 2.2, d.pauseScale),
  }));
  s.breathCustom = [0, 1, 2, 3].map((i) => numIn(Array.isArray(s.breathCustom) ? s.breathCustom[i] : null, 0, 20, d.breathCustom[i]));
  out.profile.name = typeof out.profile.name === 'string' ? out.profile.name : '';
  out.profile.goalMin = numIn(out.profile.goalMin, 1, 120, base.profile.goalMin);
  out.ttsCal.cps = numIn(out.ttsCal.cps, 2, 12, base.ttsCal.cps); out.ttsCal.n = numIn(out.ttsCal.n, 0, 40, 0);
  out.history = out.history.filter((h) => isObj(h) && Number.isFinite(+h.at) && Number.isFinite(+h.sec));
  out.journal = out.journal.filter(isObj); out.moods = out.moods.filter(isObj);
  out.favorites = out.favorites.filter((x) => typeof x === 'string');
  out.mixes = out.mixes.filter((m) => isObj(m) && isObj(m.mix));
  out.reminders = out.reminders.filter(isObj).map((r) => Object.assign({}, r, {
    hour: Math.round(numIn(r.hour, 0, 23, 7)), minute: Math.round(numIn(r.minute, 0, 59, 0)),
    days: [0, 1, 2, 3, 4, 5, 6].map((i) => (Array.isArray(r.days) && r.days[i] ? 1 : 0)),
  }));
  return out;
}
function persist() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => { try { P.saveState(JSON.stringify(state)); } catch (e) {} }, 300);
}
export function flush() { clearTimeout(saveTimer); try { P.saveState(JSON.stringify(state)); } catch (e) {} }
export function update(fn) {
  const prevSettings = state.settings;
  const draft = Object.assign({}, state);
  fn(draft);
  state = draft;
  statsCache = null;
  persist();
  subs.forEach((f) => f());
  if (state.settings !== prevSettings) notifySettings(prevSettings, state.settings);
}
export const getState = () => state;
export async function initStore() {
  try {
    const raw = await P.loadState();
    if (raw) state = merge(DEFAULT(), JSON.parse(raw));
  } catch (e) { state = DEFAULT(); }
  statsCache = null;
}
export function useStore() {
  const [, set] = useState(0);
  useEffect(() => { const f = () => set((n) => n + 1); subs.add(f); return () => subs.delete(f); }, []);
  return state;
}

// ── 통계
const COUNT_KINDS = { guided: 1, story: 1, timer: 1, breath: 1 };
export function stats() {
  if (statsCache) return statsCache;
  const days = {}; // 날짜 → {sec, slots:{}}
  const bySlot = { morning: 0, day: 0, night: 0 }, byKind = { guided: 0, story: 0, timer: 0, breath: 0 };
  let sec = 0, sessions = 0;
  for (const h of state.history) {
    if (!COUNT_KINDS[h.kind] || h.sec < 30) continue;
    const k = dateKey(new Date(h.at));
    const d = (days[k] = days[k] || { sec: 0, n: 0, slots: {} });
    d.sec += h.sec; d.n++; d.slots[h.slot] = 1;
    sec += h.sec; sessions++;
    if (bySlot[h.slot] != null) bySlot[h.slot]++;
    byKind[h.kind]++;
  }
  const keys = Object.keys(days).sort();
  let longest = 0, run = 0, prev = null;
  for (const k of keys) {
    run = prev && dateKey(addDays(parseKey(prev), 1)) === k ? run + 1 : 1;
    if (run > longest) longest = run;
    prev = k;
  }
  let streak = 0;
  let cur = new Date();
  if (!days[dateKey(cur)]) cur = addDays(cur, -1); // 오늘 아직 안 했어도 어제까지의 연속은 살아 있다
  while (days[dateKey(cur)]) { streak++; cur = addDays(cur, -1); }
  let fullDays = 0;
  for (const k of keys) if (days[k].slots.morning && days[k].slots.day && days[k].slots.night) fullDays++;
  let coursesDone = 0;
  for (const c of COURSES) { const p = state.courses[c.id]; if (p && p.done && p.done.length >= c.days.length) coursesDone++; }
  statsCache = { days, minutes: Math.round(sec / 60), sec, sessions, streak, longest, fullDays, bySlot, byKind, journal: state.journal.length, coursesDone, activeDays: keys.length };
  return statsCache;
}
export function todaySlots() { const d = stats().days[dateKey()]; return d ? d.slots : {}; }
export function todayMinutes() { const d = stats().days[dateKey()]; return d ? Math.round(d.sec / 60) : 0; }
export function weekSeries() {
  const out = [];
  for (let i = 6; i >= 0; i--) { const d = addDays(new Date(), -i); const r = stats().days[dateKey(d)]; out.push({ d, min: r ? Math.round(r.sec / 60) : 0 }); }
  return out;
}
export function challengeInfo() {
  const c = state.challenge;
  if (!c) return null;
  const start = parseKey(c.start);
  const stamps = [];
  let done = 0;
  for (let i = 0; i < CHALLENGE_DAYS; i++) { const k = dateKey(addDays(start, i)); const ok = !!stats().days[k]; if (ok) done++; stamps.push({ k, ok, past: k < dateKey(), today: k === dateKey() }); }
  return { start: c.start, stamps, done, finished: dateKey() > dateKey(addDays(start, CHALLENGE_DAYS - 1)) };
}

// ── 동작
function checkBadges(d) {
  const s = stats();
  const earned = [];
  const b = Object.assign({}, d.badges);
  for (const x of BADGES) if (!b[x.id] && x.test(s)) { b[x.id] = Date.now(); earned.push(x); }
  d.badges = b;
  return earned;
}
export const actions = {
  set(key, val) { update((d) => { d.settings = Object.assign({}, d.settings, { [key]: val }); }); },
  setMany(patch) { update((d) => { d.settings = Object.assign({}, d.settings, patch); }); },
  saveMyTone() { const s = state.settings; const list = Array.isArray(s.myTones) ? s.myTones : []; const no = list.reduce((m, x) => { const k = /^내 톤 (\d+)$/.exec(x.name || ''); return k ? Math.max(m, +k[1]) : m; }, 0) + 1; const item = { id: uid(), name: '내 톤 ' + no, toneSemi: s.toneSemi || 0, toneBright: s.toneBright || 0, rate: s.rate, pitch: s.pitch, voiceStyle: s.voiceStyle, emotion: s.emotion, pauseScale: s.pauseScale }; update((d) => { d.settings = Object.assign({}, d.settings, { myTones: [item].concat(list).slice(0, 12) }); }); return item; },
  deleteMyTone(id) { update((d) => { d.settings = Object.assign({}, d.settings, { myTones: (d.settings.myTones || []).filter((x) => x.id !== id) }); }); },
  profile(patch) { update((d) => { d.profile = Object.assign({}, d.profile, patch); }); },
  onboarded() { update((d) => { d.onboarded = true; }); },
  // 명상 기록. 새로 얻은 배지 목록을 돌려준다.
  log(entry) {
    let earned = [];
    const e = Object.assign({ id: uid(), at: Date.now(), slot: slotOf(), completed: true }, entry);
    update((d) => { d.history = [e].concat(d.history).slice(0, 3000); });
    update((d) => { earned = checkBadges(d); });
    return { entry: e, earned };
  },
  pending(p) { if (p || state.pending) update((d) => { d.pending = p || null; }); },
  toggleFav(sid) { update((d) => { d.favorites = d.favorites.indexOf(sid) >= 0 ? d.favorites.filter((x) => x !== sid) : [sid].concat(d.favorites); }); },
  mood(v) { update((d) => { const k = dateKey(); d.moods = [{ k, v, at: Date.now() }].concat(d.moods.filter((m) => m.k !== k)).slice(0, 800); }); },
  saveJournal(j) {
    update((d) => {
      if (j.id) d.journal = d.journal.map((x) => (x.id === j.id ? Object.assign({}, x, j, { edited: Date.now() }) : x));
      else d.journal = [Object.assign({ id: uid(), at: Date.now(), mood: 0, tags: [], text: '', thanks: [] }, j)].concat(d.journal);
    });
    update((d) => { checkBadges(d); });
  },
  deleteJournal(id) { update((d) => { d.journal = d.journal.filter((x) => x.id !== id); }); },
  reminder(id, patch) { update((d) => { d.reminders = d.reminders.map((r) => (r.id === id ? Object.assign({}, r, patch) : r)); }); P.reminders.set(getState().reminders); },
  courseDay(cid, day) {
    update((d) => {
      const p = Object.assign({ start: Date.now(), done: [] }, d.courses[cid]);
      if (p.done.indexOf(day) < 0) p.done = p.done.concat(day);
      p.last = Date.now();
      d.courses = Object.assign({}, d.courses, { [cid]: p });
    });
    update((d) => { checkBadges(d); });
  },
  courseReset(cid) { update((d) => { const c = Object.assign({}, d.courses); delete c[cid]; d.courses = c; }); },
  challengeStart() { update((d) => { d.challenge = { start: dateKey() }; }); },
  challengeStop() { update((d) => { d.challenge = null; }); },
  saveMix(name, mix) { update((d) => { d.mixes = [{ id: uid(), name, mix }].concat(d.mixes).slice(0, 20); }); },
  deleteMix(id) { update((d) => { d.mixes = d.mixes.filter((m) => m.id !== id); }); },
  calibrate(cps) { update((d) => { const n = Math.min(40, (d.ttsCal.n || 0) + 1); d.ttsCal = { cps: +(d.ttsCal.cps + (cps - d.ttsCal.cps) / Math.min(n, 12)).toFixed(3), n }; }); },
  exportJson() { return JSON.stringify({ app: 'dalsum', v: 1, exportedAt: new Date().toISOString(), state }, null, 1); },
  importJson(text) {
    const o = JSON.parse(text);
    if (!o || o.app !== 'dalsum' || !o.state) throw new Error('달숨 백업 파일이 아니에요');
    const prev = state.settings;
    state = merge(DEFAULT(), o.state);
    state.pending = null;
    statsCache = null; persist(); subs.forEach((f) => f()); notifySettings(prev, state.settings);
    P.reminders.set(state.reminders);
  },
  reset() { const prev = state.settings; state = DEFAULT(); state.onboarded = true; statsCache = null; persist(); subs.forEach((f) => f()); notifySettings(prev, state.settings); P.reminders.set(state.reminders); },
};
