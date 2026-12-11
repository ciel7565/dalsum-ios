import { SOUNDS } from '../web/src/audio/sounds.js';
import { renderLayerData } from '../web/src/audio/engine.js';
import { rmsOf, peakOf, toWav } from '../web/src/audio/dsp.js';
function b64(u8) { let s = ''; for (let i = 0; i < u8.length; i += 8192) s += String.fromCharCode.apply(null, u8.subarray(i, i + 8192)); return btoa(s); }
window.runAudioTest = async (ids, wantWav) => {
  const out = [];
  for (const s of SOUNDS) {
    if (ids && ids.indexOf(s.id) < 0) continue;
    for (let i = 0; i < s.layers.length; i++) {
      const t0 = performance.now();
      const d = await renderLayerData(s, i);
      const ms = performance.now() - t0;
      const ch = d.channels; const n = ch[0].length;
      let nan = 0; for (const c of ch) for (let k = 0; k < n; k++) if (!(c[k] === c[k]) || Math.abs(c[k]) > 4) nan++;
      // 이음매 점검: 끝→처음으로 넘어가는 한 표본의 차이를 평소 인접 표본 차이와 비교
      let dsum = 0; for (let k = 1; k < n; k++) dsum += Math.abs(ch[0][k] - ch[0][k - 1]);
      const seam = Math.abs(ch[0][0] - ch[0][n - 1]) / (dsum / (n - 1) + 1e-9);
      // 구간별 음량(1초 단위) 최소/최대 → 소리가 비는 구간 확인
      const sr = d.sr; let mn = 9, mx = 0;
      for (let a = 0; a + sr <= n; a += sr) { let q = 0; for (let k = a; k < a + sr; k++) q += ch[0][k] * ch[0][k]; q = Math.sqrt(q / sr); if (q < mn) mn = q; if (q > mx) mx = q; }
      const rec = { id: s.id, layer: i, sec: +(n / sr).toFixed(2), sr, ms: Math.round(ms), rms: +rmsOf(ch).toFixed(4), peak: +peakOf(ch).toFixed(3), seam: +seam.toFixed(2), secMin: +mn.toFixed(4), secMax: +mx.toFixed(4), nan };
      if (wantWav) rec.wav = b64(toWav(ch, sr));
      out.push(rec);
    }
  }
  return out;
};
