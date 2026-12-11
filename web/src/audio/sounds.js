// 배경음 레시피. 각 소리는 하나 이상의 '겹(layer)'으로 이뤄지고,
// 겹마다 길이가 달라서 여러 겹이 함께 돌면 같은 구간이 반복되는 느낌이 줄어듭니다.
// make(h)는 OfflineAudioContext(화면 뒤에서 소리를 미리 계산하는 장치) 위에 소리 회로를 짭니다.
import { fillNoise, mtof } from './dsp.js';

export function H(oc, rng) {
  const sr = oc.sampleRate;
  const T = oc.length / sr;
  const out = oc.destination;
  const nb = (type, sec, ch = 1) => {
    const b = oc.createBuffer(ch, Math.max(1, Math.floor(sec * sr)), sr);
    for (let c = 0; c < ch; c++) fillNoise(b.getChannelData(c), type, rng);
    return b;
  };
  const play = (buf, when = 0, offset = 0, dur) => {
    const s = oc.createBufferSource();
    s.buffer = buf;
    if (dur !== undefined) s.start(when, offset, dur);
    else s.start(when, offset);
    return s;
  };
  const bq = (type, f, q = 0.707) => {
    const n = oc.createBiquadFilter();
    n.type = type;
    n.frequency.value = f;
    n.Q.value = q;
    return n;
  };
  const g = (v = 1) => {
    const n = oc.createGain();
    n.gain.value = v;
    return n;
  };
  const pan = (p = 0) => {
    if (!oc.createStereoPanner) return g(1);
    const n = oc.createStereoPanner();
    n.pan.value = Math.max(-1, Math.min(1, p));
    return n;
  };
  const to = (...n) => {
    for (let i = 0; i < n.length - 1; i++) n[i].connect(n[i + 1]);
    return n[n.length - 1];
  };
  // 부드럽게 오르내리는 무작위 곡선 (stepSec마다 새 목표값으로 코사인 보간)
  const curve = (stepSec, lo, hi, rate = 10) => {
    const n = Math.max(2, Math.ceil(T * rate));
    const a = new Float32Array(n);
    const per = stepSec * rate;
    let seg = 0;
    let p0 = lo + rng() * (hi - lo);
    let p1 = lo + rng() * (hi - lo);
    for (let i = 0; i < n; i++) {
      const k = i / per;
      const s = Math.floor(k);
      if (s !== seg) { seg = s; p0 = p1; p1 = lo + rng() * (hi - lo); }
      const m = (1 - Math.cos((k - s) * Math.PI)) / 2;
      a[i] = p0 + (p1 - p0) * m;
    }
    return a;
  };
  const auto = (param, arr) => param.setValueCurveAtTime(arr, 0, T);
  // 짧은 소리의 음량 모양: 빠르게 올라가서(attack) 서서히 사라짐(decay)
  const env = (param, t, a, attack, decay) => {
    param.setValueAtTime(0.0001, t);
    param.linearRampToValueAtTime(a, t + attack);
    param.exponentialRampToValueAtTime(0.0001, t + attack + decay);
  };
  const osc = (type, f, when = 0, stop) => {
    const o = oc.createOscillator();
    o.type = type;
    o.frequency.value = f;
    o.start(Math.max(0, when));
    if (stop !== undefined) o.stop(Math.min(T, Math.max(0.01, stop)));
    return o;
  };
  // 공간 울림(리버브): 사그라드는 잡음을 '방의 반응'으로 써서 소리에 잔향을 입힘
  const reverb = (sec, decay, lp = 5000) => {
    const n = Math.floor(sec * sr);
    const b = oc.createBuffer(2, n, sr);
    const k = Math.exp((-2 * Math.PI * lp) / sr);
    for (let c = 0; c < 2; c++) {
      const d = b.getChannelData(c);
      let y = 0;
      for (let i = 0; i < n; i++) {
        const t = i / sr;
        const x = (rng() * 2 - 1) * Math.exp(-t / decay) * Math.min(1, t / 0.008);
        y = x * (1 - k) + y * k;
        d[i] = y;
      }
    }
    const cv = oc.createConvolver();
    cv.buffer = b;
    return cv;
  };
  // 메아리: 되먹임이 있는 지연선
  const echo = (time, feedback, lp = 3500, wetGain = 0.4) => {
    const input = g(1);
    const dl = oc.createDelay(2);
    dl.delayTime.value = time;
    const f = bq('lowpass', lp, 0.5);
    const fb = g(feedback);
    const wet = g(wetGain);
    input.connect(dl); dl.connect(f); f.connect(fb); fb.connect(dl); f.connect(wet); wet.connect(out);
    return input;
  };
  return { oc, sr, T, out, rng, nb, play, bq, g, pan, to, curve, auto, env, osc, reverb, echo };
}

// ───────── 자연 ─────────
function rain(h, heavy) {
  const { T, out, rng } = h;
  const und = h.g(1);
  h.auto(und.gain, h.curve(heavy ? 2.5 : 4, 0.8, 1.0));
  h.to(h.play(h.nb('white', T, 2)), h.bq('highpass', heavy ? 380 : 600, 0.5), h.bq('lowpass', heavy ? 10500 : 8200, 0.5), und, h.g(0.5), out);
  h.to(h.play(h.nb('pink', T, 2)), h.bq('bandpass', heavy ? 1100 : 1500, 0.6), h.g(heavy ? 0.8 : 0.55), out);
  h.to(h.play(h.nb('brown', T, 1)), h.bq('lowpass', 230, 0.7), h.g(heavy ? 0.55 : 0.32), out);
  // 가까이 떨어지는 빗방울
  const drip = h.nb('white', 1, 1);
  const count = Math.floor(T * (heavy ? 15 : 9));
  for (let i = 0; i < count; i++) {
    const t = rng() * (T - 0.15);
    const f = 1700 + rng() * rng() * 5600;
    const d = 0.012 + rng() * 0.05;
    const a = (0.05 + rng() * rng() * 0.4) * (heavy ? 1.2 : 1);
    const e = h.g(0);
    h.env(e.gain, t, a, 0.002, d);
    h.to(h.play(drip, t, rng() * 0.9, d + 0.03), h.bq('bandpass', f, 6 + rng() * 8), e, h.pan(rng() * 2 - 1), out);
  }
}

function thunder(h) {
  const { T, out, rng } = h;
  const R = 20;
  const n = Math.ceil(T * R);
  const env = new Float32Array(n);
  let t = 5 + rng() * 5;
  while (t < T - 10) {
    const amp = 0.45 + rng() * 0.55;
    const rise = 0.25 + rng() * 0.5;
    const len = 5 + rng() * 4;
    const ph = rng() * 6;
    for (let i = 0; i < n; i++) {
      const x = i / R - t;
      if (x >= 0 && x < len) {
        const a = x < rise ? x / rise : Math.exp(-(x - rise) / (len / 3.2));
        const wob = 0.72 + 0.28 * Math.sin(x * 5 + ph + Math.sin(x * 2.3) * 2.2);
        const v = amp * a * wob * Math.min(1, (len - x) / 0.5);
        if (v > env[i]) env[i] = v;
      }
    }
    t += 17 + rng() * 14;
  }
  const eg = h.g(0);
  eg.gain.setValueCurveAtTime(env, 0, T);
  h.to(h.play(h.nb('brown', T, 2)), h.bq('lowpass', 150, 0.8), h.bq('highpass', 28, 0.7), eg, out);
  const env2 = new Float32Array(n);
  for (let i = 0; i < n; i++) env2[i] = env[i] * env[i] * 0.3;
  const eg2 = h.g(0);
  eg2.gain.setValueCurveAtTime(env2, 0, T);
  h.to(h.play(h.nb('pink', T, 2)), h.bq('bandpass', 380, 0.7), eg2, out);
}

function waves(h) {
  const { T, out, rng } = h;
  const R = 20;
  const n = Math.ceil(T * R);
  const env = new Float32Array(n), cut = new Float32Array(n), foam = new Float32Array(n);
  const ws = [];
  let t = -3 + rng() * 2;
  while (t < T + 4) {
    ws.push({ t, rise: 2.4 + rng() * 1.6, fall: 4.5 + rng() * 2.5, amp: 0.6 + rng() * 0.4 });
    t += 7.5 + rng() * 4.5;
  }
  for (let i = 0; i < n; i++) {
    const x = i / R;
    let e = 0, f = 0;
    for (const w of ws) {
      const dt = x - w.t;
      if (dt > -w.rise && dt < w.fall) {
        const v = dt < 0 ? Math.pow(1 + dt / w.rise, 2.4) : Math.pow(1 - dt / w.fall, 1.7);
        if (w.amp * v > e) e = w.amp * v;
      }
      if (dt > 0 && dt < 5) {
        const fv = w.amp * Math.exp(-dt / 1.5) * (1 - Math.exp(-dt / 0.2));
        if (fv > f) f = fv;
      }
    }
    env[i] = 0.1 + 0.9 * e;
    cut[i] = 320 + 2900 * e * e;
    foam[i] = f;
  }
  const lp = h.bq('lowpass', 800, 0.6);
  lp.frequency.setValueCurveAtTime(cut, 0, T);
  const eg = h.g(0);
  eg.gain.setValueCurveAtTime(env, 0, T);
  h.to(h.play(h.nb('pink', T, 2)), lp, eg, out);
  const fg = h.g(0);
  fg.gain.setValueCurveAtTime(foam, 0, T);
  h.to(h.play(h.nb('white', T, 2)), h.bq('highpass', 2600, 0.5), h.bq('lowpass', 9000, 0.5), fg, h.g(0.22), out);
  const sg = h.g(0);
  sg.gain.setValueCurveAtTime(env, 0, T);
  h.to(h.play(h.nb('brown', T, 1)), h.bq('lowpass', 130, 0.7), sg, h.g(0.9), out);
}

function stream(h) {
  const { T, out, rng } = h;
  const src = h.play(h.nb('white', T, 2));
  const bands = [480, 820, 1350, 2200, 3400, 5000];
  bands.forEach((f, i) => {
    const m = h.g(0);
    h.auto(m.gain, h.curve(0.09 + rng() * 0.1, 0.12, 1.0, 40));
    h.to(src, h.bq('bandpass', f * (0.94 + rng() * 0.12), 3.2), m, h.pan((i % 2 ? 1 : -1) * (0.15 + rng() * 0.5)), h.g(0.5 - i * 0.04), out);
  });
  h.to(h.play(h.nb('pink', T, 2)), h.bq('lowpass', 950, 0.6), h.g(0.3), out);
  // 보글거리는 물방울
  const count = Math.floor(T * 6);
  for (let i = 0; i < count; i++) {
    const t = rng() * (T - 0.2);
    const f0 = 320 + rng() * 520;
    const d = 0.035 + rng() * 0.06;
    const o = h.osc('sine', f0, t, t + d + 0.05);
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(f0 * (1.5 + rng() * 0.6), t + d);
    const e = h.g(0);
    h.env(e.gain, t, 0.05 + rng() * 0.12, 0.006, d);
    h.to(o, e, h.pan(rng() * 2 - 1), out);
  }
}

function wind(h) {
  const { T, out, rng } = h;
  const bp = h.bq('bandpass', 400, 1.1);
  h.auto(bp.frequency, h.curve(3.2, 210, 820));
  const gust = h.curve(2.6, 0.22, 1.0);
  const eg = h.g(0);
  h.auto(eg.gain, gust);
  h.to(h.play(h.nb('pink', T, 2)), bp, eg, out);
  const wh = h.bq('bandpass', 1800, 7);
  h.auto(wh.frequency, h.curve(2.1, 1200, 2600));
  const wg = h.g(0);
  h.auto(wg.gain, h.curve(1.9, 0.0, 0.13));
  h.to(h.play(h.nb('white', T, 1)), wh, wg, h.pan(rng() * 0.8 - 0.4), out);
  const lg = h.g(0);
  h.auto(lg.gain, gust);
  h.to(h.play(h.nb('brown', T, 1)), h.bq('lowpass', 160, 0.7), lg, h.g(0.5), out);
}

function fire(h) {
  const { T, out, rng } = h;
  const rg = h.g(0);
  h.auto(rg.gain, h.curve(0.32, 0.55, 1.0, 20));
  h.to(h.play(h.nb('brown', T, 2)), h.bq('lowpass', 430, 0.7), rg, h.g(0.9), out);
  const mg = h.g(0);
  h.auto(mg.gain, h.curve(0.2, 0.15, 0.6, 20));
  h.to(h.play(h.nb('pink', T, 2)), h.bq('bandpass', 950, 0.8), mg, h.g(0.28), out);
  h.to(h.play(h.nb('white', T, 1)), h.bq('highpass', 5200, 0.5), h.g(0.035), out);
  // 타닥거리는 불티
  const nz = h.nb('white', 1, 1);
  const count = Math.floor(T * 7);
  for (let i = 0; i < count; i++) {
    const t = rng() * (T - 0.1);
    const r = rng();
    const a = 0.06 + r * r * r * 0.75;
    const d = 0.004 + rng() * 0.028;
    const e = h.g(0);
    h.env(e.gain, t, a, 0.001, d);
    h.to(h.play(nz, t, rng() * 0.9, d + 0.02), h.bq('bandpass', 900 + rng() * 4300, 2 + rng() * 4), e, h.pan(rng() * 1.2 - 0.6), out);
  }
  const pops = Math.floor(T * 0.45);
  for (let i = 0; i < pops; i++) {
    const t = rng() * (T - 0.3);
    const o = h.osc('sine', 95, t, t + 0.2);
    o.frequency.setValueAtTime(95, t);
    o.frequency.exponentialRampToValueAtTime(48, t + 0.09);
    const e = h.g(0);
    h.env(e.gain, t, 0.3, 0.002, 0.1);
    h.to(o, e, out);
  }
}

function birds(h) {
  const { T, out, rng } = h;
  const lg = h.g(0);
  h.auto(lg.gain, h.curve(3, 0.12, 0.34));
  h.to(h.play(h.nb('pink', T, 2)), h.bq('bandpass', 720, 0.5), lg, h.g(0.8), out);
  h.to(h.play(h.nb('white', T, 2)), h.bq('highpass', 3200, 0.5), h.g(0.012), out);
  const echoIn = h.echo(0.13, 0.32, 3800, 0.4);
  const note = (t, f1, f2, d, a, p, arc) => {
    if (t + d + 0.05 >= T) return;
    const o = h.osc('sine', f1, t, t + d + 0.03);
    o.frequency.setValueAtTime(f1, t);
    if (arc) {
      o.frequency.linearRampToValueAtTime(f2, t + d * 0.45);
      o.frequency.linearRampToValueAtTime(f1 * 1.08, t + d);
    } else o.frequency.exponentialRampToValueAtTime(f2, t + d);
    const e = h.g(0);
    const at = Math.min(0.012, d * 0.3);
    e.gain.setValueAtTime(0.0001, t);
    e.gain.linearRampToValueAtTime(a, t + at);
    e.gain.setValueAtTime(a, t + Math.max(at, d * 0.6));
    e.gain.exponentialRampToValueAtTime(0.0001, t + d);
    const pn = h.pan(p);
    h.to(o, e, pn, out);
    pn.connect(echoIn);
  };
  let t = 0.4 + rng();
  while (t < T - 1.4) {
    const sp = rng();
    const p = rng() * 1.6 - 0.8;
    const a = (0.022 + rng() * 0.04) * (rng() < 0.4 ? 0.5 : 1);
    if (sp < 0.34) {
      const n = 3 + Math.floor(rng() * 3);
      const f = 2900 + rng() * 900;
      for (let k = 0; k < n; k++) note(t + k * 0.16, f, f * 0.8, 0.09, a, p);
    } else if (sp < 0.62) {
      const f = 2300 + rng() * 500;
      const rep = 1 + Math.floor(rng() * 2);
      for (let k = 0; k < rep; k++) note(t + k * 0.42, f, f * 1.55, 0.26, a, p, true);
    } else if (sp < 0.86) {
      const n = 6 + Math.floor(rng() * 7);
      const f = 5000 + rng() * 1100;
      for (let k = 0; k < n; k++) note(t + k * 0.062, f, f * 1.06, 0.03, a * 0.7, p);
    } else {
      const f = 820 + rng() * 160;
      note(t, f, f * 0.84, 0.26, a * 1.1, p);
      note(t + 0.34, f * 0.98, f * 0.8, 0.3, a * 1.1, p);
    }
    t += 1.1 + rng() * 2.8;
  }
}

function crickets(h) {
  const { T, out, rng } = h;
  h.to(h.play(h.nb('pink', T, 2)), h.bq('lowpass', 1500, 0.5), h.g(0.1), out);
  h.to(h.play(h.nb('brown', T, 1)), h.bq('lowpass', 200, 0.7), h.g(0.12), out);
  for (let v = 0; v < 6; v++) {
    const f = 4100 + rng() * 1300;
    const per = 0.36 + rng() * 0.28;
    const pulses = 3 + Math.floor(rng() * 2);
    const a = 0.03 + rng() * 0.07;
    const e = h.g(0);
    let t = rng() * per;
    while (t < T - 0.2) {
      if (rng() < 0.04) { t += 1.2 + rng() * 2.5; continue; } // 가끔 쉬어 가기
      for (let k = 0; k < pulses; k++) {
        const t0 = t + k * 0.03;
        e.gain.setValueAtTime(0, t0);
        e.gain.linearRampToValueAtTime(a, t0 + 0.005);
        e.gain.linearRampToValueAtTime(0, t0 + 0.017);
      }
      t += per * (0.97 + rng() * 0.06);
    }
    const mix = h.g(1);
    h.osc('sine', f, 0).connect(mix);
    h.to(h.osc('sine', f * 2.01, 0), h.g(0.15), mix);
    h.to(mix, e, h.pan(rng() * 1.8 - 0.9), out);
  }
}

function cave(h) {
  const { T, out, rng } = h;
  h.to(h.play(h.nb('brown', T, 2)), h.bq('lowpass', 120, 0.7), h.g(0.5), out);
  h.to(h.play(h.nb('pink', T, 2)), h.bq('bandpass', 520, 0.4), h.g(0.05), out);
  const rv = h.reverb(3.2, 0.95, 4200);
  h.to(rv, h.g(0.55), out);
  let t = 0.6 + rng();
  while (t < T - 3.5) {
    const f = 1300 + rng() * 1500;
    const p = rng() * 1.4 - 0.7;
    const a = 0.14 + rng() * 0.2;
    const blip = (tt, ff, aa) => {
      const o = h.osc('sine', ff, tt, tt + 0.12);
      o.frequency.setValueAtTime(ff, tt);
      o.frequency.exponentialRampToValueAtTime(ff * 0.55, tt + 0.04);
      const e = h.g(0);
      h.env(e.gain, tt, aa, 0.002, 0.055);
      const pn = h.pan(p);
      h.to(o, e, pn);
      h.to(pn, h.g(0.5), out);
      pn.connect(rv);
    };
    blip(t, f, a);
    if (rng() < 0.45) blip(t + 0.07 + rng() * 0.08, f * (1.2 + rng() * 0.3), a * 0.5);
    t += 0.7 + rng() * 2.4;
  }
}

// ───────── 일상 ─────────
function train(h) {
  const { T, out, rng } = h;
  const P = 1.2; // 레일 이음매를 지나는 한 박자
  const rg = h.g(0);
  h.auto(rg.gain, h.curve(3, 0.75, 1.0));
  h.to(h.play(h.nb('brown', T, 2)), h.bq('lowpass', 170, 0.7), rg, out);
  h.to(h.play(h.nb('pink', T, 2)), h.bq('bandpass', 430, 0.7), h.g(0.22), out);
  h.to(h.play(h.nb('white', T, 2)), h.bq('bandpass', 3600, 0.5), h.g(0.012), out);
  const nz = h.nb('white', 1, 1);
  const hits = [[0, 1], [0.13, 0.78], [0.42, 0.9], [0.55, 0.7]];
  for (let k = 0; k * P < T - 0.8; k++) {
    for (const [dt, amp] of hits) {
      const t = k * P + dt;
      const a = amp * (0.85 + rng() * 0.3);
      const e = h.g(0);
      h.env(e.gain, t, 0.55 * a, 0.002, 0.07);
      h.to(h.play(nz, t, rng() * 0.8, 0.12), h.bq('lowpass', 520, 1.2), e, out);
      const e2 = h.g(0);
      h.env(e2.gain, t, 0.5 * a, 0.003, 0.12);
      h.to(h.osc('sine', 64, t, t + 0.2), e2, out);
      const e3 = h.g(0);
      h.env(e3.gain, t, 0.05 * a, 0.001, 0.025);
      h.to(h.play(nz, t, rng() * 0.8, 0.05), h.bq('bandpass', 2300 + rng() * 500, 8), e3, h.pan(rng() * 0.6 - 0.3), out);
    }
  }
}

function fan(h) {
  const { T, out } = h;
  const am = h.g(0.86);
  h.to(h.osc('sine', 0.375, 0), h.g(0.12), am.gain);
  h.to(h.play(h.nb('pink', T, 2)), h.bq('lowpass', 1900, 0.6), am, out);
  const bl = h.g(0.5);
  h.to(h.osc('sine', 8.5, 0), h.g(0.35), bl.gain);
  h.to(h.play(h.nb('white', T, 1)), h.bq('bandpass', 250, 3.5), bl, h.g(0.5), out);
  [[100, 0.03], [200, 0.014], [300, 0.006]].forEach(([f, a]) => h.to(h.osc('sine', f, 0), h.g(a), out));
}

function purr(h) {
  const { T, out, oc } = h;
  const C = 2.9; // 숨 한 번
  const R = 50;
  const n = Math.ceil(T * R);
  const env = new Float32Array(n), frq = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = (i / R) % C;
    let e = 0, f = 27.5;
    if (x < 1.25) e = Math.pow(Math.sin((x / 1.25) * Math.PI), 0.6) * 0.8;
    else if (x >= 1.37 && x < 2.77) { e = Math.pow(Math.sin(((x - 1.37) / 1.4) * Math.PI), 0.6); f = 24; }
    else if (x >= 1.25) f = 24;
    env[i] = e;
    frq[i] = f;
  }
  const saw = oc.createOscillator();
  saw.type = 'sawtooth';
  saw.frequency.setValueCurveAtTime(frq, 0, T);
  saw.start(0);
  const eg = h.g(0);
  eg.gain.setValueCurveAtTime(env, 0, T);
  h.to(saw, h.bq('lowpass', 210, 1.4), eg, h.g(0.9), out);
  const am = h.g(0.5);
  const lfo = oc.createOscillator();
  lfo.frequency.setValueCurveAtTime(frq, 0, T);
  lfo.start(0);
  h.to(lfo, h.g(0.5), am.gain);
  const eg2 = h.g(0);
  eg2.gain.setValueCurveAtTime(env, 0, T);
  h.to(h.play(h.nb('pink', T, 2)), h.bq('bandpass', 260, 1.3), am, eg2, h.g(0.8), out);
}

// ───────── 소음 ─────────
const white = (h) => h.to(h.play(h.nb('white', h.T, 2)), h.bq('lowpass', 13000, 0.5), h.out);
const pink = (h) => h.to(h.play(h.nb('pink', h.T, 2)), h.out);
const brown = (h) => h.to(h.play(h.nb('brown', h.T, 2)), h.bq('highpass', 24, 0.7), h.out);

// ───────── 음악 ─────────
function bowls(h) {
  const { T, out } = h;
  const rv = h.reverb(3.5, 1.1, 5000);
  h.to(rv, h.g(0.35), out);
  const strike = (t, base, a) => {
    const P = [[1, 1, 10], [2.76, 0.5, 7], [5.4, 0.2, 4], [8.9, 0.08, 2.4]];
    for (const [r, amp, d] of P) {
      for (const det of [1, 1.0028]) { // 살짝 어긋난 두 음이 만드는 일렁임(맥놀이)
        const dd = Math.min(d, T - t - 0.2);
        const e = h.g(0);
        e.gain.setValueAtTime(0.0001, t);
        e.gain.linearRampToValueAtTime(a * amp * 0.5, t + 0.012);
        e.gain.exponentialRampToValueAtTime(0.0001, t + dd);
        h.to(h.osc('sine', base * r * det, t, t + dd + 0.1), e, out);
        e.connect(rv);
      }
    }
  };
  strike(5, 196, 0.5);
  strike(17, 261.63, 0.42);
  strike(29, 220, 0.46);
}

// 길게 깔리는 화음 한 덩어리
function padChord(h, dest, notes, t0, dur, amp, rel = 6) {
  const { T } = h;
  const s = Math.max(0, t0);
  const att = Math.min(4, dur * 0.35);
  const end = Math.min(T, t0 + dur + rel);
  if (end - s < 0.5) return;
  notes.forEach((m, i) => {
    const f = mtof(m);
    const a = (amp / Math.sqrt(notes.length)) * (i === 0 ? 1.15 : 1);
    [['sine', 1, 1], ['triangle', 1.003, 0.5], ['sine', 0.997, 0.7]].forEach(([type, det, lv]) => {
      const e = h.g(0);
      const hold = Math.min(end - 0.05, Math.max(s + att, t0 + dur));
      e.gain.setValueAtTime(0.0001, s);
      e.gain.linearRampToValueAtTime(a * lv, Math.min(s + att, hold));
      e.gain.setValueAtTime(a * lv, hold);
      e.gain.linearRampToValueAtTime(0.0001, end);
      h.to(h.osc(type, f * det, s, end + 0.05), e, dest);
    });
  });
}
function pads(h, chords, D, amp, cutoff) {
  const { T, out } = h;
  const lp = h.bq('lowpass', cutoff, 0.6);
  const trem = h.g(0.9);
  h.to(h.osc('sine', 0.11, 0), h.g(0.1), trem.gain);
  h.to(lp, trem, out);
  for (let k = 0; k * D < T; k++) padChord(h, lp, chords[k % chords.length], k * D, D, amp);
}
function tone(h, dest, t, f, a, dec, bright) {
  const { T } = h;
  if (t + 0.3 >= T) return;
  const d = Math.min(dec, T - t - 0.05);
  const e = h.g(0);
  h.env(e.gain, t, a, 0.012, d);
  h.to(h.osc('sine', f, t, t + d + 0.1), e, dest);
  const e2 = h.g(0);
  h.env(e2.gain, t, a * bright, 0.008, d * 0.45);
  h.to(h.osc('sine', f * 2, t, t + d * 0.5 + 0.1), e2, dest);
}

const CH_DAWN = [[48, 55, 59, 62, 64], [45, 52, 55, 59, 60], [41, 48, 52, 57, 60], [43, 50, 55, 57, 62]];
const CH_WATER = [[41, 48, 55, 57, 60, 64], [38, 45, 53, 57, 60, 64], [34, 46, 50, 53, 57, 62], [36, 48, 52, 55, 57, 62]];

function sparkle(h, scale, gapLo, gapHi, a, dec, echoT) {
  const { T, out, rng } = h;
  const rv = h.reverb(3.6, 1.2, 4800);
  h.to(rv, h.g(0.5), out);
  const ec = h.echo(echoT, 0.42, 3000, 0.3);
  const bus = h.g(1);
  bus.connect(out); bus.connect(rv); bus.connect(ec);
  let t = 0.5 + rng() * 2;
  let last = -1;
  while (t < T - 0.5) {
    let i = Math.floor(rng() * scale.length);
    if (i === last) i = (i + 1) % scale.length;
    last = i;
    const pn = h.pan(rng() * 1.2 - 0.6);
    pn.connect(bus);
    tone(h, pn, t, mtof(scale[i]), a * (0.6 + rng() * 0.4), dec, 0.2);
    t += gapLo + rng() * (gapHi - gapLo);
  }
}
function drone(h, notes, amp) {
  const { T, out, rng } = h;
  const sw = h.g(0);
  h.auto(sw.gain, h.curve(6, 0.6, 1.0));
  sw.connect(out);
  notes.forEach((m, i) => {
    const f = mtof(m);
    [1, 1.0017].forEach((det) => h.to(h.osc('sine', f * det, 0), h.g((amp / notes.length) * (i === 0 ? 1.3 : 1)), sw));
  });
  const ag = h.g(0);
  h.auto(ag.gain, h.curve(4, 0.02, 0.06));
  h.to(h.play(h.nb('pink', T, 2)), h.bq('bandpass', 600, 0.3), ag, out);
}
function arps(h) {
  const { T, out, rng } = h;
  const scale = [64, 66, 68, 71, 73, 76, 78, 80];
  const rv = h.reverb(3.8, 1.3, 5200);
  h.to(rv, h.g(0.5), out);
  const ec = h.echo(0.52, 0.5, 3200, 0.32);
  const bus = h.g(1);
  bus.connect(out); bus.connect(rv); bus.connect(ec);
  let t = 1 + rng() * 2;
  while (t < T - 3) {
    const n = 3 + Math.floor(rng() * 3);
    let idx = Math.floor(rng() * scale.length);
    const step = 0.36 + rng() * 0.24;
    const pn = h.pan(rng() * 1.0 - 0.5);
    pn.connect(bus);
    for (let k = 0; k < n; k++) {
      idx = Math.max(0, Math.min(scale.length - 1, idx + (rng() < 0.6 ? 1 : -2) + (rng() < 0.2 ? 2 : 0)));
      const tt = t + k * step;
      const f = mtof(scale[idx]);
      tone(h, pn, tt, f, 0.11 * (0.7 + rng() * 0.3), 1.9, 0.12);
      const e = h.g(0);
      h.env(e.gain, tt, 0.012, 0.003, 0.35);
      if (tt + 0.5 < T) h.to(h.osc('sine', f * 3.01, tt, tt + 0.45), e, pn);
    }
    t += n * step + 3.2 + rng() * 4.5;
  }
}

// 겹 정의: sec=반복 길이, xf=이음매를 숨기는 겹침 길이, sr=표본화 주파수(낮을수록 메모리 절약),
// rms/peak=음량 기준, gain=겹 사이 균형
const L = (make, sec, xf, sr, opts = {}) => Object.assign({ make, sec, xf, sr }, opts);

export const SOUND_GROUPS = [
  { id: 'nature', name: '자연' },
  { id: 'cozy', name: '일상' },
  { id: 'noise', name: '소음' },
  { id: 'music', name: '음악' },
];

export const SOUNDS = [
  { id: 'rain', group: 'nature', name: '잔잔한 비', desc: '창밖으로 고르게 내리는 빗소리', icon: 'rain', hue: 216, layers: [L((h) => rain(h, false), 22, 3, 24000)] },
  { id: 'storm', group: 'nature', name: '소나기와 먼 천둥', desc: '굵은 빗줄기 사이로 멀리서 울리는 천둥', icon: 'storm', hue: 232, layers: [L((h) => rain(h, true), 21, 3, 24000), L(thunder, 58, 4, 24000, { peak: 0.5, gain: 1 })] },
  { id: 'waves', group: 'nature', name: '밤바다 파도', desc: '천천히 밀려왔다 물러가는 파도', icon: 'wave', hue: 200, layers: [L(waves, 38, 5, 24000)] },
  { id: 'stream', group: 'nature', name: '숲속 시냇물', desc: '돌 틈을 돌아 흐르는 얕은 물', icon: 'drop', hue: 176, layers: [L(stream, 22, 3, 24000)] },
  { id: 'wind', group: 'nature', name: '언덕의 바람', desc: '풀밭을 쓸고 지나가는 바람', icon: 'wind', hue: 150, layers: [L(wind, 34, 4, 24000)] },
  { id: 'fire', group: 'nature', name: '모닥불', desc: '타닥타닥 타오르는 장작', icon: 'flame', hue: 22, layers: [L(fire, 25, 3, 24000)] },
  { id: 'birds', group: 'nature', name: '새벽 숲', desc: '동틀 무렵 깨어나는 새들', icon: 'leaf', hue: 110, layers: [L(birds, 37, 4, 24000)] },
  { id: 'crickets', group: 'nature', name: '여름밤 풀벌레', desc: '풀숲에서 번갈아 우는 벌레 소리', icon: 'moon', hue: 250, layers: [L(crickets, 29, 3, 24000)] },
  { id: 'cave', group: 'nature', name: '동굴 물방울', desc: '깊은 울림 속에 떨어지는 물방울', icon: 'drop', hue: 262, layers: [L(cave, 33, 4, 24000)] },
  { id: 'train', group: 'cozy', name: '밤기차', desc: '레일 위를 일정하게 달리는 기차 안', icon: 'train', hue: 28, layers: [L(train, 24, 2.4, 24000)] },
  { id: 'fan', group: 'cozy', name: '선풍기 바람', desc: '낮게 돌아가는 선풍기', icon: 'fan', hue: 190, layers: [L(fan, 16, 8 / 3, 24000)] },
  { id: 'purr', group: 'cozy', name: '고양이 골골송', desc: '무릎 위 고양이의 느린 골골거림', icon: 'cat', hue: 36, layers: [L(purr, 23.2, 2.9, 24000)] },
  { id: 'white', group: 'noise', name: '화이트 노이즈', desc: '모든 음역이 고르게 섞인 잡음', icon: 'noise', hue: 220, layers: [L(white, 14, 1.5, 32000)] },
  { id: 'pink', group: 'noise', name: '핑크 노이즈', desc: '낮은 음이 조금 더 많은 부드러운 잡음', icon: 'noise', hue: 330, layers: [L(pink, 15, 1.5, 32000)] },
  { id: 'brown', group: 'noise', name: '브라운 노이즈', desc: '먼 폭포처럼 낮고 깊은 잡음', icon: 'noise', hue: 30, layers: [L(brown, 16, 1.5, 24000)] },
  { id: 'bowl', group: 'music', name: '싱잉볼', desc: '길게 번지는 금속 그릇의 울림', icon: 'bowl', hue: 44, layers: [L(bowls, 36, 4, 24000, { peak: 0.5 })] },
  { id: 'dawnmist', group: 'music', name: '새벽 안개', desc: '느리게 바뀌는 화음과 맑은 음', icon: 'music', hue: 205, layers: [L((h) => pads(h, CH_DAWN, 12, 0.5, 1100), 48, 6, 24000), L((h) => sparkle(h, [72, 74, 76, 79, 81, 84], 2.5, 6, 0.12, 2.6, 0.45), 41, 5, 24000, { peak: 0.3, gain: 1 })] },
  { id: 'deepnight', group: 'music', name: '깊은 밤', desc: '낮은 지속음 위로 드문드문 놓이는 음', icon: 'music', hue: 248, layers: [L((h) => drone(h, [38, 45, 50], 0.5), 32, 4, 24000), L((h) => sparkle(h, [50, 53, 55, 57, 60, 62, 65], 5, 11, 0.14, 4, 0.6), 53, 6, 24000, { peak: 0.32, gain: 1 })] },
  { id: 'starlight', group: 'music', name: '별빛', desc: '메아리를 남기며 떨어지는 짧은 음들', icon: 'music', hue: 280, layers: [L(arps, 44, 5, 24000, { peak: 0.4 }), L((h) => drone(h, [40, 47], 0.4), 20, 3, 24000, { gain: 0.5 })] },
  { id: 'stillwater', group: 'music', name: '고요한 물', desc: '잔잔한 화음과 물소리', icon: 'music', hue: 172, layers: [L((h) => pads(h, CH_WATER, 14, 0.5, 1000), 56, 6, 24000), L(stream, 22, 3, 24000, { gain: 0.3 })] },
];

export const soundById = (id) => SOUNDS.find((s) => s.id === id);
