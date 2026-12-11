// 그림 요소: 달 원반(오늘의 실제 위상), 사진 틀, 주제별 표지, 마음 얼굴
import { useEffect, useRef, useState } from 'preact/hooks';
import { clamp, hashStr } from '../lib/util.js';
import { sceneById, sceneOf, imgUrl } from '../data/scenes.js';

let moonSeq = 0;

// 빛나는 면의 모양. phase: 0 삭 → 0.5 보름 → 1 삭. 북반구에서 보이는 모양(차오를 때 오른쪽이 밝다)
function litPath(phase, r, c) {
  const p = ((phase % 1) + 1) % 1, q = p <= 0.5 ? p : 1 - p, k = Math.cos(2 * Math.PI * q);
  const d = q < 0.012 ? null : `M${c} ${c - r}A${r} ${r} 0 0 1 ${c} ${c + r}A${(Math.abs(k) * r).toFixed(2)} ${r} 0 0 ${k > 0 ? 0 : 1} ${c} ${c - r}Z`;
  return { d, flip: p > 0.5 ? `translate(${2 * c},0) scale(-1,1)` : undefined };   // 기우는 달은 빛나는 면이 왼쪽
}

// 달 원반. 빛나는 면에는 실제 달의 바다·크레이터 배치를 본뜬 그림(img/moon-256.webp)을 입힌다. plain 이면 무늬 없는 구슬.
export function Moon({ size = 96, phase = 0.5, plain }) {
  const r = 48, c = 50, { d: lit, flip } = litPath(phase, r, c);
  // 그라디언트·오려내기 이름은 문서 안에서 겹치면 안 되므로 달마다 번호를 붙인다
  const idr = useRef(0);
  if (!idr.current) idr.current = ++moonSeq;
  const gid = 'mg' + idr.current, cid = 'mc' + idr.current;
  return (
    <svg viewBox="0 0 100 100" width={size} height={size} class="moon" aria-hidden="true">
      <defs>
        <radialGradient id={gid} cx="0.38" cy="0.34" r="0.78"><stop offset="0" stop-color="#FCF8EC" /><stop offset="0.55" stop-color="#EEE5CB" /><stop offset="1" stop-color="#C6B68F" /></radialGradient>
        {lit && !plain && <clipPath id={cid}><path d={lit} transform={flip} /></clipPath>}
      </defs>
      <circle cx={c} cy={c} r={r} class="moon-dark" />
      {lit && <path d={lit} transform={flip} fill={'url(#' + gid + ')'} />}
      {lit && !plain && <image href="img/moon-256.webp" x={c - r} y={c - r} width={2 * r} height={2 * r} clip-path={'url(#' + cid + ')'} />}
    </svg>
  );
}

// 달력 칸에 넣는 아주 작은 달(선 그림). 한 달에 서른 개씩 그리므로 그림 파일을 쓰지 않는다.
export function MoonGlyph({ phase = 0.5, size = 18 }) {
  const { d: lit, flip } = litPath(phase, 9, 10);
  return (
    <svg viewBox="0 0 20 20" width={size} height={size} class="moon-g" aria-hidden="true">
      <circle cx="10" cy="10" r="9" class="moon-g-d" />
      {lit && <path d={lit} transform={flip} class="moon-g-l" />}
    </svg>
  );
}

// 사진 틀. 파일을 읽는 동안에는 장면 정보에 함께 든 아주 작은 그림을 흐리게 깔아 둔다.
export function Photo({ scene, size = 'm', pos = '50% 50%', flip, cls = '', eager, style }) {
  const g = sceneById(scene), src = imgUrl(scene, size);
  const [ok, setOk] = useState('');
  const im = useRef(null);
  useEffect(() => { const el = im.current; if (el && el.complete && el.naturalWidth) setOk(src); }, [src]);
  return (
    <span class={'photo' + (ok === src ? ' ok' : '') + (flip ? ' flip' : '') + (cls ? ' ' + cls : '')} style={{ backgroundImage: 'url("' + g.lq + '")', backgroundColor: g.avg, ...style }}>
      <img ref={im} src={src} alt="" decoding="async" loading={eager ? 'eager' : 'lazy'} onLoad={() => setOk(src)} style={{ objectPosition: pos }} />
    </span>
  );
}

// 명상·주제·과정의 표지: 어울리는 풍경을 오려 보여 준다. 같은 풍경이라도 id 에 따라 자리와 좌우가 조금씩 다르다.
export function Cover({ id, size = 52, radius = 14, wide, scene }) {
  const sc = scene || sceneOf(id), g = sceneById(sc), h = hashStr(String(id || sc));
  const k = wide ? 0.22 : 0.5625;   // 세로로 긴 그림을 틀에 채웠을 때 실제로 보이는 높이의 몫
  // 자리 흔들기는 ±0.05 안에서만. hashStr 은 부호 없는 32비트 수라 >> 로 밀면 큰 값이 음수가 되어 한쪽으로만 쏠린다: >>> 를 쓴다.
  // 달이 있는 그림은 달이 틀 안에 들어오도록 자리를 맞춰 둔 것이라 흔들지 않는다(낮은 띠에는 달과 수평선이 함께 들어가지 않아 달 쪽을 고른다).
  const c = (wide ? g.yw : g.y) + (g.fx.moon ? 0 : (((h >>> 1) % 5) - 2) * 0.025);
  const py = Math.round(clamp((c - k / 2) / (1 - k), 0, 1) * 100);
  const st = wide ? { width: '100%', height: wide + 'px', borderRadius: radius + 'px' } : { width: size + 'px', height: size + 'px', borderRadius: radius + 'px', flex: 'none' };
  // 틀 크기에 맞는 파일을 고른다: 네모 표지는 아주 작은 그림(s), 낮은 띠는 작은 그림(m), 높은 띠는 큰 그림(l)
  return <Photo scene={sc} size={!wide ? 's' : wide >= 100 ? 'l' : 'm'} pos={'50% ' + py + '%'} flip={!!(h & 1) && !g.fx.moon} cls="cover" style={st} />;
}

export const MOOD_COLORS = ['#5F7098', '#7C93AD', '#A9B8C6', '#DCCB96', '#F2D98D'];
export function MoodFace({ v = 3, size = 34 }) {
  const c = (v - 3) * 2.6;
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" aria-hidden="true">
      <circle cx="12" cy="12" r="9.5" />
      <path d="M8.8 9.8h.01M15.2 9.8h.01" stroke-width="2.2" />
      <path d={`M8.2 ${(15 - c * 0.35).toFixed(1)}Q12 ${(15 + c).toFixed(1)} 15.8 ${(15 - c * 0.35).toFixed(1)}`} />
    </svg>
  );
}
