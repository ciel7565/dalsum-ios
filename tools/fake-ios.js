// 시험용 가짜 iOS 기기 쪽. ios/main.m이 지키는 것과 같은 약속(메서드·응답·알림)을 화면 안에서 흉내 낸다.
// 진짜 기기와 다른 점: 소리를 내지 않고 "언제 무엇을 틀었는지"만 적는다. 읽어 주기는 문장마다 정해진 시간만큼 걸린 것으로 친다.
(() => {
  const SS = sessionStorage; // 앱을 껐다 켜는 시험을 위해 "기기 저장소"를 탭 저장소에 둔다
  const keep = (k, v) => { try { if (v == null) SS.removeItem(k); else SS.setItem(k, JSON.stringify(v)); } catch (e) {} };
  const back = (k, d) => { try { const v = SS.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } };
  const F = {
    log: [], played: [], files: back('fake.files', {}), saved: back('fake.saved', null), last: back('fake.last', null), parts: {},
    base: 0, t0: 0, running: false, loops: {}, mixSeq: 0, amb: 0.6, fx: [], fade: null,
    session: { active: false, paused: false, stopped: false, id: '' }, tts: null, ttsEnd: null, endedWall: 0, frozen: false, idle: -1,
    opts: { speak: 2, pauseScale: 0 }, // 한 문장 읽는 시간(엔진 시계 초), 문장 사이 쉼을 얼마나 반영할지
  };
  const nowS = () => performance.now() / 1000;
  const clock = () => F.base + (F.running ? nowS() - F.t0 : 0);
  const run = (on) => { if (on === F.running) return; F.base = clock(); F.t0 = nowS(); F.running = on; };
  const stamp = (o) => Object.assign(o || {}, { clock: clock(), running: F.running, loops: Object.keys(F.loops), mixSeq: F.mixSeq, endedWall: F.endedWall });
  const emit = (ev, data) => { if (!F.frozen) setTimeout(() => window.__dalsum && window.__dalsum.emit(ev, data), 0); };
  const wallOf = (at) => Date.now() - Math.max(0, clock() - at) * 1000;
  const saveLast = () => { const s = F.session; F.last = { id: s.id, endRef: s.endRef, endedWall: F.endedWall, completed: !!s.completed }; keep('fake.last', F.last); };
  // 재생 한 번의 끝을 적어 둔다. 화면이 멈춰 있어도(또는 앱이 꺼져도) 나중에 기록을 남길 수 있게 하는 자료다.
  function markEnd(endRef, completed) {
    const s = F.session;
    if (!s.id || s.endRef != null) return;
    s.endRef = endRef; s.completed = completed; F.endedWall = wallOf(endRef); saveLast();
  }
  function fxAdd(it) {
    const c = clock();
    if (it.at && it.at < c - 1) { F.log.push({ m: '~fx.stale', key: it.key, at: it.at }); return; }
    if (it.at && F.fx.concat(F.played).some((x) => x.key === it.key && x.at === it.at)) return;
    if (!F.files[it.key]) { F.log.push({ m: '~fx.nofile', key: it.key }); return; }
    F.fx.push({ key: it.key, at: it.at || c, vol: it.vol });
  }
  function ttsEnd(at) {
    const e = F.tts.end, wall = wallOf(at);
    F.ttsEnd = { at, wall };
    F.spoken = F.ttsEnd; // 시험에서 들여다보는 기록(재생을 마쳐도 남는다)
    markEnd(at, true);
    // 끝 종은 기기 쪽이 말이 끝난 바로 그때 울린다(늦게 도착한 명령이 아니므로 '지난 종 버리기'를 거치지 않는다)
    if (e) { if (e.bell && F.files[e.bell]) F.fx.push({ key: e.bell, at, vol: e.vol }); F.fade = { at: at + e.fadeAt, fade: e.fade, ref: at }; }
    emit('tts', stamp({ type: 'end', at, wall }));
  }
  const busy = () => !!(F.session.active || Object.keys(F.loops).length || F.fx.length || F.fade || (F.tts && !F.tts.ended));
  // 쉬고 있을 때 소리 낼 일이 들어오면 스스로 깨어난다(사용자가 멈춰 둔 동안은 빼고)
  const wake = () => { if (!F.running && !F.session.paused) run(true); };
  // 소리가 다 끝났으면 기기 쪽은 시계를 세우고 오디오를 내려놓는다
  function settle(at) {
    if (busy()) return;
    if (!F.running) return;
    F.base = Math.max(at, F.played.length ? F.played[F.played.length - 1].at : 0); // 마지막 소리가 난 때에 멈춘 것으로 친다
    F.t0 = nowS(); F.running = false;
    emit('engine', stamp({ type: 'settled' }));
  }
  function pump() {
    if (F.running) advance();
    // 할 일이 1초 넘게 없으면 스스로 쉰다
    if (busy() || !F.running) { F.idle = -1; return; }
    const now = nowS();
    if (F.idle < 0) F.idle = now; else if (now - F.idle >= 1) { F.idle = -1; settle(clock()); }
  }
  function advance() {
    const c = clock(), t = F.tts;
    if (t && !t.ended) {
      while (t.i < t.items.length) {
        if (!t.started && c >= t.next) { t.started = true; emit('tts', stamp({ type: 'start', i: t.i })); }
        const spoken = t.next + F.opts.speak, after = spoken + (t.items[t.i].p / 1000) * F.opts.pauseScale;
        if (t.started && !t.done && c >= spoken) { t.done = true; emit('tts', stamp({ type: 'done', i: t.i, est: true })); }
        if (c >= after) { t.i++; t.next = after; t.started = false; t.done = false; } else break;
      }
      if (t.i >= t.items.length) { t.ended = true; ttsEnd(t.next); }
    }
    F.fx = F.fx.filter((x) => { if (x.at <= c) { F.played.push({ key: x.key, at: x.at, vol: x.vol }); return false; } return true; });
    const f = F.fade;
    if (f && c >= f.at + f.fade) {
      F.fade = null; F.loops = {};
      markEnd(f.ref != null ? f.ref : f.at + f.fade, f.ref != null);
      F.session.active = false; F.session.paused = false;
      settle(f.at + f.fade);
    }
  }
  function handle(m, a) {
    switch (m) {
      case 'state.load': return { json: F.saved };
      case 'state.save': F.saved = a.json; keep('fake.saved', F.saved); return { ok: true };
      case 'audio.has': { const have = {}; (a.keys || []).forEach((k) => { have[k] = !!F.files[k]; }); return stamp({ have }); }
      case 'audio.put': {
        F.parts[a.key] = (a.part === 0 ? '' : F.parts[a.key] || '') + a.b64;
        if (a.last) {
          const b64 = F.parts[a.key]; delete F.parts[a.key];
          const head = atob(b64.slice(0, 64));
          const u = (o) => head.charCodeAt(o) | (head.charCodeAt(o + 1) << 8) | (head.charCodeAt(o + 2) << 16) | (head.charCodeAt(o + 3) << 24);
          F.files[a.key] = { riff: head.slice(0, 4) === 'RIFF' && head.slice(8, 12) === 'WAVE', ch: head.charCodeAt(22), sr: u(24), bytes: Math.floor(b64.length * 3 / 4), data: u(40) };
          keep('fake.files', F.files);
        }
        return { ok: true };
      }
      case 'audio.mix': {
        F.mixSeq = a.seq;
        const missing = (a.items || []).filter((it) => it.files.some((k) => !F.files[k])).map((it) => it.id);
        F.loops = {};
        (a.items || []).forEach((it) => { if (missing.indexOf(it.id) < 0) F.loops[it.id] = { vol: it.vol, files: it.files }; });
        if (Object.keys(F.loops).length) wake();
        return stamp({ ok: true, missing });
      }
      case 'audio.stopAll': F.mixSeq = a.seq; F.loops = {}; return stamp({ ok: true });
      case 'audio.amb': F.amb = a.vol; return stamp({ ok: true });
      case 'audio.fx': if ((a.items || []).length) wake(); (a.items || []).forEach(fxAdd); return stamp({ ok: true });
      case 'audio.cancelFx': F.fx = []; return stamp({ ok: true });
      case 'audio.fade': F.fade = { at: a.at, fade: a.fade, ref: a.ref == null ? null : a.ref }; return stamp({ ok: true });
      case 'audio.cancelFade': F.fade = null; return stamp({ ok: true });
      case 'audio.suspend': settle(clock()); return stamp({ ok: true }); // 할 일이 남아 있으면 그대로 둔다
      case 'audio.resume': run(true); return stamp({ ok: true });
      case 'audio.state': pump(); return stamp({ fade: F.fade ? { at: F.fade.at, fade: F.fade.fade } : null });
      case 'tts.voices': return { voices: [{ id: 'com.apple.voice.compact.ko-KR.Yuna', name: '유나', lang: 'ko-KR' }] };
      case 'tts.play': wake(); F.tts = { items: a.items, i: a.start || 0, next: clock() + (a.lead || 0), end: a.end || null, started: false, done: false, ended: false }; F.ttsEnd = null; return stamp({ ok: true });
      case 'tts.stop': F.tts = null; return stamp({ ok: true });
      case 'tts.end': if (F.tts && !F.tts.ended) F.tts.end = a.end || null; return stamp({ ok: true });
      case 'playback.start': F.session = { active: true, paused: false, stopped: false, id: a.id || '', title: a.title, endRef: null, completed: false }; F.ttsEnd = null; run(true); return stamp({ ok: true });
      case 'playback.update': return stamp({ ok: true });
      case 'playback.stop': F.session.active = false; F.session.paused = false; F.session.stopped = false; F.ttsEnd = null; return stamp({ ok: true });
      case 'playback.pause': F.session.paused = true; run(false); return stamp({ ok: true });
      case 'playback.resume': F.session.paused = false; run(true); return stamp({ ok: true });
      case 'playback.last': return F.last || {};
      case 'reminders.status': case 'reminders.request': return { granted: true };
      case 'info': return { platform: 'ios', version: '1.0.0', sdk: '17.0' };
      default: return { ok: true };
    }
  }
  // ── 시험에서 부르는 손잡이
  // 잠금 화면·이어폰 버튼
  F.remote = (action) => {
    if (action === 'pause') { F.session.paused = true; run(false); }
    else if (action === 'play') { F.session.paused = false; run(true); }
    else if (action === 'stop') { const c = clock(); F.tts = null; F.fx = []; F.fade = null; F.loops = {}; markEnd(c, false); F.session.active = false; F.session.stopped = true; run(false); }
    emit('remote', stamp({ action, done: true }));
  };
  const snapshot = () => stamp({ session: { active: F.session.active, paused: F.session.paused, stopped: F.session.stopped, tts: F.tts || F.ttsEnd ? { i: F.tts ? Math.min(F.tts.i, F.tts.items.length - 1) : -1, endAt: F.ttsEnd ? F.ttsEnd.at : null, wall: F.ttsEnd ? F.ttsEnd.wall : null } : null } });
  // 화면이 sec초 동안 꺼져 있었다: 그사이 기기 쪽만 계획대로 진행하고, 깨어나면서 지금 상태를 알려 준다
  F.sleep = (sec) => { const was = F.frozen; F.frozen = true; if (F.running) F.base += sec; pump(); F.frozen = was; emit('resume', snapshot()); };
  // 화면이 멈춘 채 sec초가 흐른 뒤 앱이 꺼졌다(알림은 하나도 전해지지 않는다)
  F.kill = (sec) => { F.frozen = true; if (F.running) F.base += sec; pump(); };
  F.clock = clock;
  F.sent = (m) => F.log.filter((x) => x.m === m);
  window.__fake = F;
  window.webkit = { messageHandlers: { dalsum: { postMessage(msg) {
    const a = msg.args || {};
    F.log.push({ m: msg.method, a: msg.method === 'audio.put' ? { key: a.key, part: a.part, last: a.last, len: a.b64.length } : msg.method === 'state.save' ? {} : a, c: clock() });
    const r = handle(msg.method, a);
    if (msg.cb) setTimeout(() => window.__dalsum && window.__dalsum.resolve(msg.cb, r), 1);
  } } } };
  setInterval(pump, 40);
})();
