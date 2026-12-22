// 재생 엔진: 배경음 반복 재생·섞기, 종소리, 호흡 신호음, 서서히 줄이기(페이드)
// 웹·Android는 여기 있는 Web Audio 엔진을, iOS는 기기 쪽 재생기를 부리는 NativeEngine을 쓴다(맨 아래).
import { SOUNDS, soundById } from './sounds.js';
import { clamp } from '../lib/util.js';
import { TARGET_RMS, OAC, AC, renderLayerData, BELLS, BELL_LIST, buildBell, buildTone } from './render.js';
import { NativeEngine } from './native-engine.js';
import { P } from '../platform.js';

export { TARGET_RMS, renderLayerData, BELL_LIST };

// 한 번 만든 소리는 기기 저장소(IndexedDB)에 16비트로 보관해 다음부터 바로 재생한다
const DB_VER = 'v1';
function idb() {
  return new Promise((res) => {
    try {
      const r = indexedDB.open('dalsum-audio', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('loops');
      r.onsuccess = () => res(r.result);
      r.onerror = () => res(null);
    } catch (e) { res(null); }
  });
}
async function idbGet(key) {
  const db = await idb();
  if (!db) return null;
  return new Promise((res) => {
    try { const q = db.transaction('loops').objectStore('loops').get(key); q.onsuccess = () => res(q.result || null); q.onerror = () => res(null); } catch (e) { res(null); }
  });
}
async function idbPut(key, val) {
  const db = await idb();
  if (!db) return;
  try {
    const st = db.transaction('loops', 'readwrite').objectStore('loops');
    st.put(val, key);
    // 보관 개수 제한(오래된 것부터 삭제)
    const all = st.getAllKeys();
    all.onsuccess = () => { const ks = all.result || []; if (ks.length > 14) ks.slice(0, ks.length - 14).forEach((k) => { if (k !== key) st.delete(k); }); };
  } catch (e) {}
}
const toI16 = (f) => { const o = new Int16Array(f.length); for (let i = 0; i < f.length; i++) { const v = f[i] < -1 ? -1 : f[i] > 1 ? 1 : f[i]; o[i] = v < 0 ? v * 32768 : v * 32767; } return o; };
const toF32 = (a) => { const o = new Float32Array(a.length); for (let i = 0; i < a.length; i++) o[i] = a[i] / 32768; return o; };
async function layerData(sound, i) {
  const key = DB_VER + ':' + sound.id + '#' + i;
  const hit = await idbGet(key);
  if (hit && hit.ch && hit.sr) return { channels: hit.ch.map(toF32), sr: hit.sr };
  const d = await renderLayerData(sound, i);
  idbPut(key, { sr: d.sr, ch: d.channels.map(toI16) });
  return d;
}
function mkBuffer(ctxGetter, n, len, sr) {
  try { return new AudioBuffer({ numberOfChannels: n, length: len, sampleRate: sr }); } catch (e) { return ctxGetter().createBuffer(n, len, sr); }
}

class Engine {
  constructor() {
    this.native = false;
    this.ctx = null;
    this.playing = new Map(); // id → {gain, sources, vol}
    this.wanted = {};
    this.cache = new Map(); // id → Promise<AudioBuffer[]>
    this.loading = new Set();
    this.listeners = new Set();
    this.ambVol = 0.6;
    this.fadeTimer = 0;
    this.fx = [];
  }
  on(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  emit() { this.listeners.forEach((f) => { try { f(); } catch (e) {} }); }
  get supported() { return !!(AC() && OAC()); }

  ensure() {
    if (this.ctx) return this.ctx;
    const C = AC();
    const ctx = new C();
    this.ctx = ctx;
    this.master = ctx.createGain();
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -8; comp.knee.value = 6; comp.ratio.value = 8; comp.attack.value = 0.004; comp.release.value = 0.25;
    this.master.connect(comp); comp.connect(ctx.destination);
    // 음색 밝기/어두움: 로우패스(어둡게)+하이셸프(밝게) 체인. 배경음·종·효과음에 적용된다.
    this.toneLP = ctx.createBiquadFilter(); this.toneLP.type = 'lowpass'; this.toneLP.Q.value = 0.4;
    this.toneShelf = ctx.createBiquadFilter(); this.toneShelf.type = 'highshelf'; this.toneShelf.frequency.value = 3800;
    this.toneLP.connect(this.toneShelf); this.toneShelf.connect(this.master);
    this._applyTone(this.toneBright || 0);
    this.ambBus = ctx.createGain(); this.ambBus.gain.value = this.ambVol; this.ambBus.connect(this.toneLP);
    this.fxBus = ctx.createGain(); this.fxBus.gain.value = 1; this.fxBus.connect(this.toneLP);
    try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch (e) {}
    return ctx;
  }
  // 사용자 조작 직후 호출: 브라우저의 자동재생 제한을 풂
  async unlock() {
    const c = this.ensure();
    if (c.state !== 'running') { try { await c.resume(); } catch (e) {} }
    return c;
  }
  now() { return this.ctx ? this.ctx.currentTime : 0; }
  async suspend() { if (this.ctx && this.ctx.state === 'running') { try { await this.ctx.suspend(); } catch (e) {} } }
  async resume() { if (this.ctx && this.ctx.state !== 'running') { try { await this.ctx.resume(); } catch (e) {} } }

  load(id) {
    if (this.cache.has(id)) return this.cache.get(id);
    const sound = soundById(id);
    this.loading.add(id); this.emit();
    const p = (async () => {
      const out = [];
      for (let i = 0; i < sound.layers.length; i++) {
        const d = await layerData(sound, i);
        const b = mkBuffer(() => this.ensure(), d.channels.length, d.channels[0].length, d.sr);
        d.channels.forEach((ch, c) => b.getChannelData(c).set(ch));
        out.push(b);
      }
      return out;
    })();
    p.then(() => { this.loading.delete(id); this.emit(); }, () => { this.loading.delete(id); this.cache.delete(id); this.emit(); });
    this.cache.set(id, p);
    // 메모리 보호: 재생 중이 아닌 오래된 소리는 캐시에서 내보냄
    if (this.cache.size > 6) for (const k of this.cache.keys()) { if (this.cache.size <= 6) break; if (!this.playing.has(k) && !(k in this.wanted) && k !== id) this.cache.delete(k); }
    return p;
  }

  _ramp(param, v, sec) {
    const t = this.ctx.currentTime;
    try { param.cancelScheduledValues(t); } catch (e) {}
    param.setValueAtTime(param.value, t);
    param.linearRampToValueAtTime(v, t + Math.max(0.02, sec));
  }
  _stop(id, fade) {
    const p = this.playing.get(id);
    if (!p) return;
    this.playing.delete(id);
    this._ramp(p.gain.gain, 0, fade);
    const srcs = p.sources, g = p.gain;
    setTimeout(() => { srcs.forEach((s) => { try { s.stop(); } catch (e) {} }); try { g.disconnect(); } catch (e) {} }, fade * 1000 + 150);
  }
  // mix = { 소리id: 음량(0~1) }. 빠진 소리는 끄고, 새 소리는 켜고, 음량은 맞춘다.
  async setMix(mix, fade = 1.2) {
    this.ensure();
    this.wanted = Object.assign({}, mix);
    for (const id of Array.from(this.playing.keys())) if (!(id in mix)) this._stop(id, fade);
    this.emit();
    await Promise.all(Object.keys(mix).map(async (id) => {
      if (!soundById(id)) return;
      const cur = this.playing.get(id);
      if (cur) { cur.vol = mix[id]; this._ramp(cur.gain.gain, mix[id], 0.25); return; }
      let bufs;
      try { bufs = await this.load(id); } catch (e) { return; }
      if (!(id in this.wanted) || this.playing.has(id)) return;
      const ctx = this.ctx;
      const gain = ctx.createGain();
      gain.gain.value = 0;
      gain.connect(this.ambBus);
      const sources = bufs.map((b) => {
        const s = ctx.createBufferSource();
        s.buffer = b; s.loop = true; s.connect(gain); s.start();
        return s;
      });
      this.playing.set(id, { gain, sources, vol: this.wanted[id] });
      this._ramp(gain.gain, this.wanted[id], fade);
      this.emit();
    }));
  }
  stopAll(fade = 1.2) { this.wanted = {}; for (const id of Array.from(this.playing.keys())) this._stop(id, fade); this.emit(); }
  isPlaying(id) { return this.playing.has(id) || id in this.wanted; }
  get active() { return Object.keys(this.wanted); }
  setAmbientVolume(v, sec = 0.2) {
    this.ambVol = clamp(v, 0, 1);
    // 서서히 줄이는 중이면 궤적을 끊지 않고 값만 바꿔 둔다(끝나면 새 크기로 돌아오고, 다시 예약하면 새 크기에서 줄인다)
    if (this.ctx && !this.fadeTimer) this._ramp(this.ambBus.gain, this.ambVol, sec);
  }
  // 음색 밝기 -1(어둡게)~1(밝게)
  _applyTone(v) {
    if (!this.toneLP) return;
    const t = this.ctx.currentTime;
    const cutoff = v < 0 ? 18000 * Math.pow(0.12, -v) : 18000; // 어두울수록 고음 차단
    const shelf = v > 0 ? v * 7 : v * 5; // 밝으면 고음 강조, 어두우면 고음 감소
    try { this.toneLP.frequency.setTargetAtTime(Math.max(900, cutoff), t, 0.15); this.toneShelf.gain.setTargetAtTime(shelf, t, 0.15); } catch (e) {}
  }
  setTone(v) { this.toneBright = clamp(v, -1, 1); if (this.ctx) this._applyTone(this.toneBright); }
  // 지금부터 sec초 동안 배경음을 서서히 줄인 뒤 끈다 (취침 타이머)
  fadeOutAll(sec, done) {
    if (!this.ctx) { if (done) done(); return; }
    this.cancelFade();
    this._ramp(this.ambBus.gain, 0.0001, sec);
    this.fadeTimer = setTimeout(() => { this.fadeTimer = 0; this.stopAll(0.1); this.ambBus.gain.value = this.ambVol; if (done) done(); }, sec * 1000 + 100);
  }
  // delay초 뒤(또는 오디오 시계 at초)부터 fade초에 걸쳐 줄인 뒤 끈다. 줄이는 동작은 오디오 시계에 예약되어 화면이 꺼져도 진행된다.
  scheduleFade(delay, fade, done, at) {
    this.cancelFade();
    const c = this.ensure(), t = c.currentTime, g = this.ambBus.gain;
    if (typeof at === 'number') delay = Math.max(0, at - t);
    try { g.cancelScheduledValues(t); } catch (e) {}
    g.setValueAtTime(this.ambVol, t);
    g.setValueAtTime(this.ambVol, t + delay);
    g.linearRampToValueAtTime(0.0001, t + delay + fade);
    this.fadeTimer = setTimeout(() => {
      this.fadeTimer = 0; this.stopAll(0.1);
      try { g.cancelScheduledValues(0); } catch (e) {}
      g.setValueAtTime(this.ambVol, c.currentTime + 0.3);
      if (done) done();
    }, (delay + fade) * 1000 + 300);
  }
  cancelFade() {
    if (this.fadeTimer) { clearTimeout(this.fadeTimer); this.fadeTimer = 0; }
    if (this.ctx) this._ramp(this.ambBus.gain, this.ambVol, 0.3);
  }
  // iOS 엔진과 모양을 맞추기 위한 자리. 여기서는 화면 쪽(player.js)이 직접 끝낸다.
  planEnd() {}
  warm() {}

  // 종소리. when은 오디오 시계 기준 시각(0이면 지금). 울림이 남는 시간(초)을 돌려준다.
  bell(type = 'bowl', when = 0, vol = 0.7) {
    const ctx = this.ensure();
    const t = Math.max(ctx.currentTime + 0.03, when || 0);
    const b = buildBell(ctx, this.fxBus, type, t, vol);
    this.fx.push({ nodes: b.nodes, out: b.out, end: t + b.maxD + 0.5 });
    this.fx = this.fx.filter((x) => x.end > ctx.currentTime - 1);
    return b.maxD;
  }
  // 호흡 신호음: 들숨은 올라가는 음, 날숨은 내려가는 음
  tone(f0, f1, when, dur, vol = 0.12) {
    const ctx = this.ensure();
    const t = Math.max(ctx.currentTime + 0.03, when || 0);
    const b = buildTone(ctx, this.fxBus, f0, f1, t, dur, vol);
    this.fx.push({ nodes: b.nodes, out: b.out, end: t + dur + 0.2 });
  }
  // 예약해 둔 종·신호음을 모두 취소
  cancelFx() {
    for (const x of this.fx) { x.nodes.forEach((n) => { try { n.stop(); } catch (e) {} }); try { x.out.disconnect(); } catch (e) {} }
    this.fx = [];
  }
}

export const engine = P.audio.native ? new NativeEngine() : new Engine();
export { SOUNDS, soundById };
