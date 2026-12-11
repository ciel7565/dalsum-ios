// 소리 계산부: 배경음 겹·종·호흡 신호음을 짓고 표본 배열로 만든다. 어떻게 재생하는지와는 무관하다.
import { H } from './sounds.js';
import { loopify, normalize, peakOf } from './dsp.js';
import { mulberry32, hashStr } from '../lib/util.js';

export const TARGET_RMS = 0.1;
export const OAC = () => window.OfflineAudioContext || window.webkitOfflineAudioContext;
export const AC = () => window.AudioContext || window.webkitAudioContext;

export function startRender(oc) {
  return new Promise((res, rej) => {
    oc.oncomplete = (e) => res(e.renderedBuffer);
    try {
      const p = oc.startRendering();
      if (p && p.then) p.then(res, rej);
    } catch (e) { rej(e); }
  });
}

// 겹 하나를 미리 계산해 반복 가능한 표본 배열로 만든다
export async function renderLayerData(sound, i) {
  const layer = sound.layers[i];
  const total = layer.sec + layer.xf;
  const mk = (sr) => new (OAC())(2, Math.ceil(total * sr), sr);
  let oc;
  try { oc = mk(layer.sr); } catch (e) { oc = mk(44100); }
  layer.make(H(oc, mulberry32(hashStr(sound.id + '#' + i))));
  const buf = await startRender(oc);
  const channels = loopify(buf, layer.sec, layer.xf);
  const g = layer.gain == null ? 1 : layer.gain;
  if (layer.peak) {
    normalize(channels, 1, 1); // 직류 제거만 의미 있음(아래에서 다시 맞춤)
    const p = peakOf(channels);
    const k = p > 1e-6 ? (layer.peak * g) / p : 1;
    for (const ch of channels) for (let n = 0; n < ch.length; n++) ch[n] *= k;
  } else normalize(channels, TARGET_RMS * g);
  return { channels, sr: buf.sampleRate };
}

// 종의 설계값. parts의 각 항목은 [기본음의 몇 배 진동인지, 세기, 울림이 남는 시간(초)]
export const BELLS = {
  bowl: { name: '싱잉볼', base: 220, det: 1.003, parts: [[1, 1, 7], [2.71, 0.45, 5], [5.15, 0.18, 3], [8.4, 0.07, 1.8]] },
  deep: { name: '낮은 종', base: 130.8, det: 1.002, parts: [[1, 1, 9], [2, 0.3, 7], [2.72, 0.4, 6], [4.1, 0.12, 3]] },
  chime: { name: '맑은 차임', base: 880, det: 1.002, parts: [[1, 1, 3.2], [2.76, 0.5, 2.2], [5.4, 0.25, 1.2]] },
  wood: { name: '목탁', base: 620, det: 1, parts: [[1, 1, 0.16], [2.4, 0.35, 0.08], [0.5, 0.5, 0.2]], click: true },
  soft: { name: '부드러운 음', base: 528, det: 1.001, parts: [[1, 1, 3.5], [2, 0.12, 2]], attack: 0.35 },
};
export const BELL_LIST = Object.keys(BELLS).map((id) => ({ id, name: BELLS[id].name }));
export const bellSpec = (type) => BELLS[type] || BELLS.bowl;
export const bellTail = (type) => Math.max.apply(null, bellSpec(type).parts.map((p) => p[2]));

// 종 하나를 ctx 위에 짓는다. t(ctx 시계)부터 울리고 dest로 나간다.
// 여러 배음(기본음의 배수 진동)을 겹치고, 살짝 어긋난 음을 하나 더 얹어 금속 울림의 맥놀이를 만든다.
export function buildBell(ctx, dest, type, t, vol) {
  const B = bellSpec(type);
  const out = ctx.createGain(); out.gain.value = vol; out.connect(dest);
  let maxD = 0;
  const nodes = [];
  for (const [r, amp, d] of B.parts) {
    for (const det of B.det === 1 ? [1] : [1, B.det]) {
      const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = B.base * r * det;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(amp * 0.32, t + (B.attack || 0.006));
      g.gain.exponentialRampToValueAtTime(0.0001, t + (B.attack || 0) + d);
      o.connect(g); g.connect(out); o.start(t); o.stop(t + (B.attack || 0) + d + 0.1);
      nodes.push(o);
      if (d > maxD) maxD = d;
    }
  }
  if (B.click) {
    const n = Math.floor(ctx.sampleRate * 0.03);
    const b = ctx.createBuffer(1, n, ctx.sampleRate);
    const a = b.getChannelData(0);
    for (let i = 0; i < n; i++) a[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 3);
    const s = ctx.createBufferSource(); s.buffer = b;
    const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 1400; f.Q.value = 1.2;
    const g = ctx.createGain(); g.gain.value = 0.5;
    s.connect(f); f.connect(g); g.connect(out); s.start(t);
    nodes.push(s);
  }
  return { nodes, out, maxD };
}

// 호흡 신호음 하나: f0에서 f1로 미끄러지는 순음. 앞뒤를 부드럽게 올리고 내린다.
export function buildTone(ctx, dest, f0, f1, t, dur, vol) {
  const o = ctx.createOscillator(); o.type = 'sine';
  o.frequency.setValueAtTime(f0, t); o.frequency.linearRampToValueAtTime(f1, t + dur);
  const g = ctx.createGain();
  const a = Math.min(0.5, dur * 0.3);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(vol, t + a);
  g.gain.setValueAtTime(vol, t + Math.max(a, dur - a));
  g.gain.linearRampToValueAtTime(0.0001, t + dur);
  o.connect(g); g.connect(dest); o.start(t); o.stop(t + dur + 0.05);
  return { nodes: [o], out: g };
}

// ── 기기 쪽 재생기(iOS)에 넘길 때 쓰는 것들 ──
// 종·신호음은 "음량 1"을 FX_GAIN 크기로 계산해 둔다(16비트로 옮길 때 넘치지 않게). 재생할 때 음량 ÷ FX_GAIN 으로 되돌린다.
export const FX_GAIN = 0.9;
export async function renderBellData(type) {
  const B = bellSpec(type), sr = 32000;
  const oc = new (OAC())(1, Math.ceil((bellTail(type) + (B.attack || 0) + 0.25) * sr), sr);
  buildBell(oc, oc.destination, type, 0.005, FX_GAIN);
  const buf = await startRender(oc);
  return { channels: [buf.getChannelData(0)], sr: buf.sampleRate };
}
export async function renderToneData(f0, f1, dur) {
  const sr = 24000;
  const oc = new (OAC())(1, Math.ceil((dur + 0.08) * sr), sr);
  buildTone(oc, oc.destination, f0, f1, 0.005, dur, FX_GAIN);
  const buf = await startRender(oc);
  return { channels: [buf.getChannelData(0)], sr: buf.sampleRate };
}

// 표본 배열 → WAV(16비트 PCM) 파일 → base64 글. 기기 쪽에 파일로 넘길 때 쓴다.
export function wavBase64(channels, sr) {
  const n = channels[0].length, nc = channels.length, bytes = n * nc * 2;
  const buf = new ArrayBuffer(44 + bytes), dv = new DataView(buf);
  const tag = (o, s) => { for (let i = 0; i < 4; i++) dv.setUint8(o + i, s.charCodeAt(i)); };
  tag(0, 'RIFF'); dv.setUint32(4, 36 + bytes, true); tag(8, 'WAVE');
  tag(12, 'fmt '); dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, nc, true);
  dv.setUint32(24, sr, true); dv.setUint32(28, sr * nc * 2, true); dv.setUint16(32, nc * 2, true); dv.setUint16(34, 16, true);
  tag(36, 'data'); dv.setUint32(40, bytes, true);
  for (let c = 0; c < nc; c++) {
    const ch = channels[c];
    for (let i = 0, o = 44 + c * 2; i < n; i++, o += nc * 2) {
      const v = ch[i] < -1 ? -1 : ch[i] > 1 ? 1 : ch[i];
      dv.setInt16(o, v < 0 ? v * 32768 : v * 32767, true);
    }
  }
  const u8 = new Uint8Array(buf), STEP = 0x8000;
  let s = '';
  for (let i = 0; i < u8.length; i += STEP) s += String.fromCharCode.apply(null, u8.subarray(i, i + STEP));
  return btoa(s);
}
