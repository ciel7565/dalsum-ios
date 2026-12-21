// 기기 기능 연결부. 같은 화면 코드가 Android·iOS·웹에서 돌도록 차이를 여기서 흡수한다.
import { speakMs } from './data/catalog.js';

const w = window;
const AND = w.DalsumNative || null;
const IOS = (w.webkit && w.webkit.messageHandlers && w.webkit.messageHandlers.dalsum) || null;
export const kind = AND ? 'android' : IOS ? 'ios' : 'web';
const qs = new URLSearchParams(location.search);
const MOCK = qs.has('mocktts') ? Math.max(1, +qs.get('mocktts') || 1) : 0; // 테스트용 가속
// 화면을 찍을 때 쓴다: 가짜 말하기가 '한국어 음성이 있는 기기'처럼 굴어서, 음성이 없을 때 나오는 자막 안내 줄이 뜨지 않는다
const MOCK_VOICED = MOCK > 0 && qs.has('mockvoice');

const listeners = {};
const pending = {};
let cbSeq = 1;
let backHandler = null;
// iOS의 기기 쪽 답·알림에는 엔진 시계(clock)가 실려 온다. 듣는 쪽보다 먼저 시계 사본을 맞춘다.
let clockHook = null;
function clocked(d) { if (clockHook && d && typeof d === 'object' && typeof d.clock === 'number') { try { clockHook(d); } catch (e) { console.error(e); } } return d; }
function emit(ev, data) { clocked(data); (listeners[ev] || []).slice().forEach((f) => { try { f(data); } catch (e) { console.error(e); } }); }
w.__dalsum = {
  emit,
  resolve(id, data) { const f = pending[id]; if (f) { delete pending[id]; f(clocked(data)); } },
  back() { try { return backHandler ? !!backHandler() : false; } catch (e) { return false; } },
};
function on(ev, fn) { (listeners[ev] = listeners[ev] || []).push(fn); return () => { listeners[ev] = listeners[ev].filter((x) => x !== fn); }; }

function native(method, args, wait) {
  const ms = wait || 10000;
  if (AND) {
    try {
      const id = cbSeq++;
      const r = AND.call(method, JSON.stringify(Object.assign({ __cb: id }, args || {})));
      const v = r ? JSON.parse(r) : null;
      // 권한 창처럼 답이 나중에 오는 호출: 기기 쪽이 __dalsum.resolve(id, 결과)로 알려 준다
      if (v && v.__pending) return new Promise((res) => { pending[id] = res; setTimeout(() => { if (pending[id]) { delete pending[id]; res(null); } }, ms); });
      return Promise.resolve(v);
    } catch (e) { return Promise.resolve(null); }
  }
  if (IOS) {
    return new Promise((res) => {
      const id = cbSeq++;
      pending[id] = res;
      try { IOS.postMessage({ method, args: args || {}, cb: id }); } catch (e) { delete pending[id]; res(null); return; }
      setTimeout(() => { if (pending[id]) { delete pending[id]; res(null); } }, ms);
    });
  }
  return Promise.resolve(null);
}
const isNative = kind !== 'web';

// 웹(또는 음성 엔진이 없을 때)의 읽어 주기: 브라우저 음성 합성, 없으면 자막만 시간에 맞춰 넘긴다
class WebTts {
  constructor() { this.gen = 0; this.timer = 0; }
  get synth() { return !MOCK && w.speechSynthesis && typeof w.SpeechSynthesisUtterance === 'function' ? w.speechSynthesis : null; }
  voices(langTag) {
    const sy = this.synth;
    if (!sy) return [];
    const want = String(langTag || 'ko-KR').split('-')[0].toLowerCase();
    return sy.getVoices().filter((v) => String(v.lang || '').toLowerCase().startsWith(want)).map((v) => ({ id: v.voiceURI, name: v.name, lang: v.lang }));
  }
  play(items, opt, silent) {
    this.stop();
    const gen = ++this.gen;
    let i = opt.start || 0;
    const speed = MOCK || 1;
    const sy = silent ? null : this.synth;
    const useSynth = sy && this.voices(opt.lang).length > 0;
    const next = () => {
      if (gen !== this.gen) return;
      if (i >= items.length) { emit('tts', { type: 'end' }); return; }
      const it = items[i], idx = i;
      emit('tts', { type: 'start', i: idx });
      let fired = false;
      const done = () => {
        if (fired || gen !== this.gen) return;
        fired = true;
        emit('tts', { type: 'done', i: idx, est: !useSynth });
        i++;
        this.timer = setTimeout(next, it.p / speed);
      };
      if (useSynth) {
        const u = new SpeechSynthesisUtterance(it.t);
        u.lang = opt.lang || 'ko-KR'; u.rate = opt.rate || 1; u.pitch = opt.pitch || 1; u.volume = opt.volume == null ? 1 : opt.volume;
        const want = String(opt.lang || 'ko-KR').split('-')[0].toLowerCase();
        const v = sy.getVoices().find((x) => x.voiceURI === opt.voice && String(x.lang || '').toLowerCase().startsWith(want)) || sy.getVoices().find((x) => String(x.lang || '').toLowerCase().startsWith(want));
        if (v) u.voice = v;
        u.onend = done; u.onerror = done;
        this.timer = setTimeout(done, speakMs(it.t, 5, opt.rate || 1) * 3 + 4000); // 음성 이벤트가 오지 않을 때의 안전장치
        sy.speak(u);
      } else this.timer = setTimeout(done, speakMs(it.t, 5, opt.rate || 1) / speed);
    };
    next();
    return { ok: true, voiced: !!useSynth || MOCK_VOICED };
  }
  stop() { this.gen++; clearTimeout(this.timer); try { if (w.speechSynthesis) w.speechSynthesis.cancel(); } catch (e) {} }
}
const webTts = new WebTts();
let nativeSilent = false;

let wakeLock = null;
export const P = {
  kind,
  isNative,
  mock: MOCK,
  on,
  onClock(fn) { clockHook = fn; },
  setBackHandler(fn) { backHandler = fn; },
  async loadState() {
    if (kind === 'ios' && typeof w.__NATIVE_STATE__ === 'string') return w.__NATIVE_STATE__;
    if (isNative) { const r = await native('state.load'); return r && r.json ? r.json : null; }
    try { return localStorage.getItem('dalsum.state'); } catch (e) { return null; }
  },
  saveState(json) {
    if (isNative) { native('state.save', { json }); return; }
    try { localStorage.setItem('dalsum.state', json); } catch (e) {}
  },
  tts: {
    async voices(langTag) {
      if (isNative) { const r = await native('tts.voices', { lang: langTag || 'ko-KR' }); return (r && r.voices) || []; }
      return webTts.voices(langTag);
    },
    // 반환: {ok, voiced} — voiced가 false면 소리 없이 자막만 진행 중
    async play(items, opt) {
      if (isNative && !MOCK) {
        // lead(첫 문장 전 기다림)와 end(말이 끝난 뒤 할 일)는 iOS만 쓴다. 화면이 꺼져도 기기 쪽이 혼자 끝까지 진행하기 위해서다.
        const r = await native('tts.play', { items, start: opt.start || 0, rate: opt.rate, pitch: opt.pitch, volume: opt.volume, voice: opt.voice || '', lang: opt.lang || 'ko-KR', lead: opt.lead || 0, end: opt.end || null });
        if (r && r.ok) { nativeSilent = false; return { ok: true, voiced: true }; }
        nativeSilent = true;
        webTts.play(items, opt, true);
        return { ok: true, voiced: false, reason: (r && r.reason) || 'unavailable' };
      }
      return webTts.play(items, opt, false);
    },
    stop() { if (isNative && !MOCK && !nativeSilent) native('tts.stop'); webTts.stop(); },
    setEnd(end) { if (kind === 'ios' && !MOCK && !nativeSilent) native('tts.end', { end }); },
    speak(text, opt) { return P.tts.play([{ t: text, p: 300 }], Object.assign({ start: 0 }, opt)); },
  },
  playback: {
    start(info) { if (isNative) native('playback.start', info); else mediaSession(info); },
    update(info) { if (isNative) native('playback.update', info); else mediaSession(info); },
    stop() { if (isNative) native('playback.stop'); else mediaSession(null); },
    // iOS 전용: 말·소리·엔진 시계를 기기 쪽에서 한꺼번에 멈추고 잇는다(잠금 화면의 버튼과 같은 동작)
    pause() { return native('playback.pause'); },
    resume() { return native('playback.resume'); },
    // iOS 전용: 화면이 멈춘 사이 기기 쪽이 스스로 끝낸 마지막 재생({id, endRef, endedWall, completed})
    last() { return kind === 'ios' ? native('playback.last') : Promise.resolve(null); },
  },
  reminders: {
    supported: isNative,
    set(list) { return native('reminders.set', { list }); },
    status() { return isNative ? native('reminders.status') : Promise.resolve({ granted: false }); },
    request() { return isNative ? native('reminders.request', {}, 120000) : Promise.resolve({ granted: false }); },
  },
  haptic(k) { if (isNative) native('haptic', { kind: k || 'light' }); else { try { navigator.vibrate && navigator.vibrate(k === 'success' ? [12, 60, 18] : 10); } catch (e) {} } },
  async keepAwake(onFlag) {
    if (isNative) { native('keepAwake', { on: !!onFlag }); return; }
    try {
      if (onFlag && navigator.wakeLock && !wakeLock) wakeLock = await navigator.wakeLock.request('screen');
      if (!onFlag && wakeLock) { await wakeLock.release(); wakeLock = null; }
    } catch (e) { wakeLock = null; }
  },
  chrome(c) { if (isNative) native('chrome', c); else { const m = document.querySelector('meta[name=theme-color]'); if (m) m.setAttribute('content', c.bg); } },
  async share(d) {
    if (isNative) { native('share', d); return true; }
    try { if (navigator.share) { await navigator.share({ title: d.title, text: d.text }); return true; } } catch (e) { return false; }
    try { await navigator.clipboard.writeText(d.text); return 'copied'; } catch (e) { return false; }
  },
  // iOS 전용: 소리를 기기 쪽 재생기로 튼다. 그 밖에서는 화면 안의 Web Audio가 직접 낸다.
  audio: {
    native: kind === 'ios',
    send(method, args, wait) { return native('audio.' + method, args || {}, wait); },
  },
  exportFile(name, text) {
    if (isNative) { native('export', { name, text, mime: 'application/json' }); return; }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
    a.download = name; document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  },
  openSettings(what) { if (isNative) native('openSettings', { what }); },
  info() { return isNative ? native('info') : Promise.resolve({ platform: 'web', version: typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : '1.0.0' }); },
  exit() { if (isNative) native('exit'); },
};

function mediaSession(info) {
  try {
    const ms = navigator.mediaSession;
    if (!ms) return;
    if (!info) { ms.playbackState = 'none'; return; }
    ms.metadata = new w.MediaMetadata({ title: info.title || '달숨', artist: info.sub || '', album: '달숨' });
    ms.playbackState = info.playing ? 'playing' : 'paused';
    ms.setActionHandler('play', () => emit('remote', { action: 'play' }));
    ms.setActionHandler('pause', () => emit('remote', { action: 'pause' }));
    ms.setActionHandler('stop', () => emit('remote', { action: 'stop' }));
  } catch (e) {}
}
