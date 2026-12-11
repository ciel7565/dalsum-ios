// 오늘 화면의 도구 네 가지에 쓰는 움직이는 선 그림. 움직임 자체는 CSS(app.css 의 g-* 규칙)가 맡는다.
const S = { fill: 'none', stroke: 'currentColor', 'stroke-width': 1.5, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' };
const WAVE = 'M-22 0c2.5 0 2.5-3 5-3s2.5 3 5 3 2.5-3 5-3 2.5 3 5 3 2.5-3 5-3 2.5 3 5 3 2.5-3 5-3 2.5 3 5 3 2.5-3 5-3 2.5 3 5 3';

export function ToolGlyph({ kind, size = 28 }) {
  let body;
  if (kind === 'timer') {
    body = [<circle cx="12" cy="13" r="8" />, <path d="M9.5 2.5h5" />, <path class="g-hand" d="M12 13V8.4" />, <circle cx="12" cy="13" r="0.6" fill="currentColor" />];
  } else if (kind === 'breath') {
    body = [<path class="g-wind" d="M3 8h10a2.5 2.5 0 1 0-2.5-2.5" />, <path class="g-wind d2" d="M3 12h15a2.5 2.5 0 1 1-2.5 2.5" />, <path class="g-wind d3" d="M3 16h7a2.5 2.5 0 1 1-2.5 2.5" />];
  } else if (kind === 'wave') {
    body = [<g transform="translate(0 9)"><path class="g-wave" d={WAVE} /></g>, <g transform="translate(0 16)"><path class="g-wave rev" d={WAVE} /></g>];
  } else if (kind === 'scene') {
    body = [<path d="M2.5 19l6-8 4 5 2.6-3.2 6.4 6.2z" />, <circle class="g-star" cx="16.8" cy="6.6" r="2" />];
  } else {
    body = [<path class="g-rock" d="M19 14.5A8 8 0 0 1 8.5 4a8 8 0 1 0 10.5 10.5z" />, <path class="g-star" d="M17.5 4.2v3.2M15.9 5.8h3.2" />];
  }
  return <svg class={'glyph g-' + kind} viewBox="0 0 24 24" width={size} height={size} aria-hidden="true" {...S}>{body}</svg>;
}
