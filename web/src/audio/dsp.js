// 소리 합성 기초 도구: 잡음 생성, 이음매 없는 반복(루프) 만들기, 음량 맞추기
// 모든 배경음은 녹음 파일 없이 이 코드로 기기 안에서 직접 만들어집니다.

export function fillNoise(arr, type, rng) {
  const n = arr.length;
  if (type === 'pink') {
    // Paul Kellet 방식 근사 핑크 노이즈 (저음이 더 많은 부드러운 잡음)
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (let i = 0; i < n; i++) {
      const w = rng() * 2 - 1;
      b0 = 0.99886 * b0 + w * 0.0555179;
      b1 = 0.99332 * b1 + w * 0.0750759;
      b2 = 0.969 * b2 + w * 0.153852;
      b3 = 0.8665 * b3 + w * 0.3104856;
      b4 = 0.55 * b4 + w * 0.5329522;
      b5 = -0.7616 * b5 - w * 0.016898;
      arr[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11;
      b6 = w * 0.115926;
    }
  } else if (type === 'brown') {
    // 브라운 노이즈 (낮게 웅웅거리는 잡음)
    let last = 0;
    for (let i = 0; i < n; i++) {
      const w = rng() * 2 - 1;
      last = (last + 0.02 * w) / 1.02;
      arr[i] = last * 3.5;
    }
  } else {
    for (let i = 0; i < n; i++) arr[i] = rng() * 2 - 1;
  }
}

// 렌더링 결과(길이 loop+xf)를 끝과 처음이 자연스럽게 이어지는 loop 길이 버퍼로 변환.
// 앞쪽 xf 구간에 '끝난 뒤 이어질 소리'를 겹쳐 페이드해서 반복 지점이 들리지 않게 합니다.
export function loopify(buffer, loopSec, xfSec) {
  const sr = buffer.sampleRate;
  const L = Math.min(Math.floor(loopSec * sr), buffer.length);
  const X = Math.max(0, Math.min(Math.floor(xfSec * sr), buffer.length - L));
  const out = [];
  for (let c = 0; c < buffer.numberOfChannels; c++) {
    const r = buffer.getChannelData(c);
    const o = new Float32Array(L);
    o.set(r.subarray(0, L));
    for (let i = 0; i < X; i++) {
      const w = i / X;
      const a = Math.sin((w * Math.PI) / 2); // 들어오는 쪽
      const b = Math.cos((w * Math.PI) / 2); // 나가는 쪽 (등전력 크로스페이드)
      o[i] = r[i + L] * b + r[i] * a;
    }
    out.push(o);
  }
  return out;
}

export function rmsOf(channels) {
  let sum = 0, n = 0;
  for (const ch of channels) {
    for (let i = 0; i < ch.length; i++) sum += ch[i] * ch[i];
    n += ch.length;
  }
  return Math.sqrt(sum / Math.max(1, n));
}
export function peakOf(channels) {
  let p = 0;
  for (const ch of channels) for (let i = 0; i < ch.length; i++) { const a = Math.abs(ch[i]); if (a > p) p = a; }
  return p;
}

// 직류 성분 제거 + 목표 RMS로 음량 맞춤 + 최대치 제한
export function normalize(channels, targetRms, peakMax = 0.89) {
  for (const ch of channels) {
    let mean = 0;
    for (let i = 0; i < ch.length; i++) mean += ch[i];
    mean /= ch.length || 1;
    if (Math.abs(mean) > 1e-5) for (let i = 0; i < ch.length; i++) ch[i] -= mean;
  }
  const r = rmsOf(channels);
  if (r < 1e-7) return 1;
  let k = targetRms / r;
  const p = peakOf(channels) * k;
  if (p > peakMax) k *= peakMax / p;
  for (const ch of channels) for (let i = 0; i < ch.length; i++) ch[i] *= k;
  return k;
}

export const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);

// Float32 채널 → 16비트 WAV (테스트/진단용)
export function toWav(channels, sr) {
  const n = channels[0].length, ch = channels.length;
  const buf = new ArrayBuffer(44 + n * ch * 2);
  const v = new DataView(buf);
  const w = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  w(0, 'RIFF'); v.setUint32(4, 36 + n * ch * 2, true); w(8, 'WAVE'); w(12, 'fmt ');
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, ch, true);
  v.setUint32(24, sr, true); v.setUint32(28, sr * ch * 2, true); v.setUint16(32, ch * 2, true); v.setUint16(34, 16, true);
  w(36, 'data'); v.setUint32(40, n * ch * 2, true);
  let o = 44;
  for (let i = 0; i < n; i++) for (let c = 0; c < ch; c++) {
    const s = Math.max(-1, Math.min(1, channels[c][i]));
    v.setInt16(o, s < 0 ? s * 0x8000 : s * 0x7fff, true); o += 2;
  }
  return new Uint8Array(buf);
}
