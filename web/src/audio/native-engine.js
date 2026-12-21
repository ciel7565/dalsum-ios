// iOS용 재생 엔진. 화면(WKWebView)은 소리를 계산해 파일로 넘기기만 하고, 재생·예약·서서히 줄이기는 기기 쪽 재생기가 맡는다.
// 까닭: iOS에서는 화면 안의 Web Audio가 무음 스위치에 묻히고, 화면이 꺼지면 끊기며, 화면 쪽 코드 자체가 멈출 수 있다.
// 그래서 여기서 보내는 명령은 모두 "엔진 시계로 몇 초에 무엇을"이라는 선언이고, 늦게 가거나 두 번 가도 결과가 같다.
import { soundById } from './sounds.js';
import { clamp } from '../lib/util.js';
import { OAC, renderLayerData, renderBellData, renderToneData, wavBase64, bellTail, FX_GAIN } from './render.js';
import { P } from '../platform.js';

const CHUNK = 720 * 1024;   // 파일을 나눠 보내는 크기(base64 글자 수, 4의 배수)
const FX_TRIM = 0.8;        // 기기 쪽에는 압축기가 없어 종소리를 조금 낮춰 낸다
const STALE = 1.5;          // 이보다 오래 지난 종·신호음은 울리지 않는다(화면이 멈췄다 깨어난 경우)
const send = (m, a, wait) => P.audio.send(m, a, wait);
const fileKey = (id, i) => 'v1_' + String(id).replace(/[^a-z0-9]/gi, '-') + '_' + i;

export class NativeEngine {
  constructor() {
    this.native = true;
    this.ctx = { native: true };   // player.js가 엔진 시계를 쓰게 하는 표시
    this.wanted = {};
    this.cache = new Map();        // 소리 id → Promise(파일 열쇠 목록)
    this.files = new Map();        // 소리 id → 파일 열쇠 목록(기기 쪽에 준비된 것만)
    this.ready = new Map();        // 파일 열쇠 → Promise
    this.retried = new Set();
    this.loading = new Set();
    this.listeners = new Set();
    this.ambVol = 0.6;
    this.fadeTimer = 0;
    this.fadePlan = null;
    this.fxGen = 0;
    this.fxBuf = [];
    this.fxFlush = null;
    this.mixSeq = 0;
    this.base = 0; this.t0 = 0; this.running = false;   // 기기 쪽 엔진 시계의 사본
    this.endedWall = 0;                                  // 기기 쪽에서 재생이 마지막으로 끝난 때(벽시계, ms)
    P.onClock((c) => this.sync(c));
  }
  on(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  emit() { this.listeners.forEach((f) => { try { f(); } catch (e) {} }); }
  get supported() { return !!OAC(); }
  ensure() { return this.ctx; }

  // 기기 쪽 답과 알림에는 엔진 시계가 실려 온다. 그 값으로 사본을 맞춘다.
  sync(c) {
    const was = this.running, before = this.now();
    this.base = c.clock; this.t0 = performance.now() / 1000; this.running = !!c.running;
    if (typeof c.endedWall === 'number') this.endedWall = c.endedWall;
    const missing = Array.isArray(c.missing) ? c.missing : [];
    if (Array.isArray(c.loops) && c.mixSeq === this.mixSeq) {
      // 기기 쪽에서 이미 꺼진 소리(취침 타이머·잠금 화면의 끄기)는 화면 상태에서도 지운다.
      // mixSeq가 같을 때만 믿는다: 방금 보낸 섞음이 아직 반영되기 전의 답일 수 있어서다.
      let changed = false;
      for (const id of Object.keys(this.wanted)) if (this.files.has(id) && c.loops.indexOf(id) < 0 && missing.indexOf(id) < 0) { delete this.wanted[id]; changed = true; }
      if (changed) this.emit();
    }
    // 시계가 다시 돌기 시작했거나 크게 건너뛰었으면(화면이 멈췄다 깨어남) 줄이기가 끝날 때를 다시 잰다
    if (this.fadePlan && ((this.running && !was) || Math.abs(this.now() - before) > 0.5)) this.armFade();
  }
  now() { return this.base + (this.running ? performance.now() / 1000 - this.t0 : 0); }
  async unlock() { await send('resume'); return this.ctx; }
  async suspend() { await send('suspend'); }
  async resume() { await send('resume'); }

  // 파일 하나를 기기 쪽에 마련한다. 이미 있으면 계산하지 않는다. make()는 {channels, sr}를 돌려준다.
  provide(key, make) {
    if (this.ready.has(key)) return this.ready.get(key);
    const p = (async () => {
      const r = await send('has', { keys: [key] });
      if (r && r.have && r.have[key]) return true;
      const d = await make();
      const b64 = wavBase64(d.channels, d.sr);
      for (let o = 0, n = 0; o < b64.length; o += CHUNK, n++) {
        const w = await send('put', { key, part: n, last: o + CHUNK >= b64.length, b64: b64.slice(o, o + CHUNK) }, 30000);
        if (!w || !w.ok) throw new Error('put ' + key);
      }
      return true;
    })();
    p.catch(() => this.ready.delete(key));
    this.ready.set(key, p);
    return p;
  }
  // 자주 쓰는 종소리를 미리 만들어 둔다(첫 종이 늦지 않게)
  warm(types) { for (const t of types) if (t && t !== 'none') this.provide('bell_' + t, () => renderBellData(t)).catch(() => {}); }

  load(id) {
    if (this.cache.has(id)) return this.cache.get(id);
    const sound = soundById(id);
    this.loading.add(id); this.emit();
    const p = (async () => {
      const keys = [];
      for (let i = 0; i < sound.layers.length; i++) {
        const k = fileKey(id, i);
        await this.provide(k, () => renderLayerData(sound, i));
        keys.push(k);
      }
      this.files.set(id, keys);
      return keys;
    })();
    p.then(() => { this.loading.delete(id); this.emit(); }, () => { this.loading.delete(id); this.cache.delete(id); this.emit(); });
    this.cache.set(id, p);
    return p;
  }
  // 지금 원하는 섞음 가운데 파일이 준비된 것만 기기 쪽에 알린다. 기기 쪽은 이 목록과 똑같아지도록 켜고 끈다.
  push(fade) {
    const items = Object.keys(this.wanted).filter((id) => this.files.has(id)).map((id) => ({ id, vol: this.wanted[id], files: this.files.get(id) }));
    send('mix', { items, fade, seq: ++this.mixSeq }).then((r) => {
      // 기기가 보관 파일을 지웠으면(저장 공간 정리) 한 번만 다시 만들어 보낸다
      for (const id of (r && r.missing) || []) {
        if (this.retried.has(id)) continue;
        this.retried.add(id);
        (this.files.get(id) || []).forEach((k) => this.ready.delete(k));
        this.files.delete(id); this.cache.delete(id);
        if (id in this.wanted) this.load(id).then(() => { if (id in this.wanted) this.push(fade); }, () => {});
      }
    });
  }
  // mix = { 소리id: 음량(0~1) }
  async setMix(mix, fade = 1.2) {
    this.wanted = Object.assign({}, mix);
    this.emit();
    this.push(fade);
    await Promise.all(Object.keys(mix).filter((id) => soundById(id) && !this.files.has(id)).map(async (id) => {
      try { await this.load(id); } catch (e) { return; }
      if (id in this.wanted) this.push(fade);
    }));
  }
  stopAll(fade = 1.2) { this.wanted = {}; send('stopAll', { fade, seq: ++this.mixSeq }); this.emit(); }
  isPlaying(id) { return id in this.wanted; }
  get active() { return Object.keys(this.wanted); }
  setAmbientVolume(v, sec = 0.2) { this.ambVol = clamp(v, 0, 1); send('amb', { vol: this.ambVol, sec }); }
  setTone(v) { this.toneBright = clamp(v, -1, 1); } // iOS 네이티브 재생기는 필터 미지원 — 값만 보관

  // delay초 뒤(또는 엔진 시계 at초)부터 fade초에 걸쳐 배경음을 줄이고 끈 뒤 재생을 마친다. 실행은 기기 쪽이 한다.
  scheduleFade(delay, fade, done, at) {
    const start = typeof at === 'number' ? at : this.now() + delay;
    this.fadePlan = { at: start, fade, done };
    send('fade', { at: start, fade });
    this.armFade();
  }
  fadeOutAll(sec, done) { this.scheduleFade(0, sec, done); }
  // 끝났는지는 기기 쪽 상태로 확인한다. 잠금 화면에서 멈췄다 이어 갔으면 그만큼 뒤로 밀려 있기 때문이다.
  armFade() {
    clearTimeout(this.fadeTimer);
    const plan = this.fadePlan;
    if (!plan) { this.fadeTimer = 0; return; }
    this.fadeTimer = setTimeout(async () => {
      this.fadeTimer = 0;
      const r = await send('state');
      if (this.fadePlan !== plan) return;
      if (r && r.fade) { if (r.running) this.armFade(); return; }   // 아직 남았다. 시계가 멈춰 있으면 다시 돌 때 sync()가 잰다
      this.fadePlan = null;
      this.wanted = {}; this.emit();
      if (plan.done) plan.done();
    }, Math.max(0, plan.at + plan.fade - this.now()) * 1000 + 350);
  }
  // 화면 쪽 뒷정리 없이 "at초에 fade초 동안 줄이고 마친다"만 기기에 맡긴다(자유 명상·호흡이 끝날 때)
  // ref: 명상이 실제로 끝나는 시각(기록에 남길 길이의 끝). 그 뒤의 at까지는 종의 여운이다.
  planEnd(at, fade, ref) { send('fade', { at, fade, ref }); }
  cancelFade() {
    clearTimeout(this.fadeTimer); this.fadeTimer = 0;
    this.fadePlan = null;
    send('cancelFade');
  }

  fxAdd(key, make, when, vol) {
    const gen = this.fxGen;
    this.provide(key, make).then(() => {
      if (gen !== this.fxGen) return;   // 그사이 취소됨
      this.fxBuf.push({ key, at: when || 0, vol });
      if (!this.fxFlush) this.fxFlush = Promise.resolve().then(() => { this.fxFlush = null; const items = this.fxBuf; this.fxBuf = []; if (items.length) send('fx', { items }); });
    }, () => {});
  }
  // 종소리. when은 엔진 시계 기준 시각(0이면 지금)
  bell(type = 'bowl', when = 0, vol = 0.7) {
    if (when && when < this.now() - STALE) return bellTail(type);
    this.fxAdd('bell_' + type, () => renderBellData(type), when, clamp(vol / FX_GAIN * FX_TRIM, 0, 1));
    return bellTail(type);
  }
  // 호흡 신호음
  tone(f0, f1, when, dur, vol = 0.12) {
    if (when && when + dur < this.now() - STALE) return;
    this.fxAdd('tone_' + f0 + '_' + f1 + '_' + Math.round(dur * 1000), () => renderToneData(f0, f1, dur), when, clamp(vol / FX_GAIN, 0, 1));
  }
  cancelFx() { this.fxGen++; this.fxBuf = []; send('cancelFx'); }
  // 말이 끝난 뒤 기기 쪽이 혼자 할 일(종 → 배경음 줄이기 → 마침). plan은 player.js의 endPlan() 모양
  nativeEnd(plan) {
    if (plan.bell) this.warm([plan.bell]);
    return { bell: plan.bell ? 'bell_' + plan.bell : '', vol: clamp(plan.vol / FX_GAIN * FX_TRIM, 0, 1), fadeAt: plan.tail + plan.keep, fade: plan.fade };
  }
}
