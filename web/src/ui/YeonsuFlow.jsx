// 연수 명상의 흐름 그림. 지금 읽는 문장의 단계에 맞춰, 이마에 놓인 연수가 녹아 발끝까지 흘러내리는 모습을 보여 준다.
// 움직임은 transform 과 opacity 만 쓰고, '가볍게'나 동작 줄이기에서는 멈춘 그림이 된다.
import { STAGES, STAGE_NAMES } from '../data/yeonsu.js';

const TOP = 46, END = 206;                                   // 흐름이 시작하는 곳(이마 아래)과 끝나는 곳(발끝)
const AT = { pill: TOP, melt: 60, head: 78, torso: 124, inside: 142 };   // 그 밖의 단계는 발끝까지
const NODES = [['head', 78], ['torso', 124], ['inside', 142], ['legs', END]];
const FLOW = STAGES.indexOf('pill');

// 지금 문장이나 그 앞 문장 가운데 단계가 적힌 가장 가까운 것(쉬는 구간에도 그림이 사라지지 않게)
export function stageItem(ps) {
  const a = ps && ps.items;
  if (!a) return null;
  for (let i = Math.min(ps.idx || 0, a.length - 1); i >= 0; i--) if (a[i] && a[i].st) return a[i];
  return null;
}

export function YeonsuFlow({ it, veil }) {
  const id = STAGES.includes(it.st) ? it.st : (STAGES[it.st] || 'settle');
  const k = STAGES.indexOf(id), flow = k >= FLOW;
  const num = id === 'count' && Number.isFinite(it.n) ? it.n : null;
  const fill = flow ? ((AT[id] || END) - TOP) / (END - TOP) : 0;
  const cls = 'yflow st-' + id + (flow ? ' flow' : '') + (veil ? ' veil' : '') + (id === 'count' && num === null ? ' nonum' : '');
  return (
    <div class={cls} role="img" aria-label={STAGE_NAMES[id]}>
      <svg viewBox="0 0 200 236" aria-hidden="true">
        <defs><radialGradient id="yf-g"><stop offset="0" style="stop-color:var(--gold);stop-opacity:.55" /><stop offset="1" style="stop-color:var(--gold);stop-opacity:0" /></radialGradient></defs>
        <circle class="yf-thanks" cx="100" cy="124" r="92" fill="url(#yf-g)" />
        <g class="yf-pre yf-settle"><circle class="yf-ring" cx="100" cy="122" r="46" /><circle class="yf-ring yf-ring2" cx="100" cy="122" r="30" /></g>
        <g class="yf-pre yf-featherg"><g class="yf-feather">
          <path class="yf-fill" d="M100 62C124 86 126 136 100 170 74 136 76 86 100 62Z" />
          <path class="yf-line" d="M100 54V196M100 96l14-12M100 118l17-13M100 140l14-11M100 96 86 84M100 118 83 105M100 140 86 129" />
        </g></g>
        <g class="yf-pre yf-countg">{num !== null && <text class="yf-count" key={num} x="100" y="158" text-anchor="middle">{num}</text>}</g>
        <g class="yf-pre yf-rockg">
          <circle class="yf-sunglow" cx="146" cy="84" r="46" fill="url(#yf-g)" /><circle class="yf-sun" cx="146" cy="84" r="14" />
          <path class="yf-fill" d="M34 200C40 170 76 154 110 158 146 162 166 180 168 200Z" />
          <path class="yf-line" d="M34 200C40 170 76 154 110 158 146 162 166 180 168 200M22 200H178" />
        </g>
        <g class="yf-body">
          <circle class="yf-line" cx="100" cy="78" r="15" />
          <path class="yf-line" d="M70 112Q100 96 130 112M74 112V156M126 112V156M74 156Q100 164 126 156M88 160 84 206M112 160l4 46" />
          <circle class="yf-inner" cx="100" cy="134" r="24" fill="url(#yf-g)" />
          <rect class="yf-stream" x="98.5" y={TOP} width="3" height={END - TOP} rx="1.5" style={{ transform: 'scaleY(' + fill.toFixed(3) + ')' }} />
          <circle class={'yf-halo' + (id === 'pill' || id === 'melt' ? ' now' : '')} cx="100" cy="36" r="18" />
          <ellipse class="yf-pill" cx="100" cy="36" rx="12" ry="9.5" />
          {NODES.map(([name, y]) => (
            <g key={name}>
              <circle class={'yf-halo' + (id === name ? ' now' : '')} cx="100" cy={y} r="13" />
              <circle class={'yf-node' + (k >= STAGES.indexOf(name) ? ' on' : '')} cx="100" cy={y} r="4.5" />
            </g>
          ))}
          <g><circle class="yf-drop" cx="84" cy="212" r="2.4" /><circle class="yf-drop" cx="100" cy="214" r="2.8" /><circle class="yf-drop" cx="116" cy="212" r="2.4" /></g>
          <g><ellipse class="yf-pool" cx="100" cy="222" rx="34" ry="5" /><ellipse class="yf-pool" cx="100" cy="222" rx="58" ry="8" /><ellipse class="yf-pool" cx="100" cy="222" rx="82" ry="11" /></g>
        </g>
      </svg>
      <p class="yflow-name" key={id}>{STAGE_NAMES[id]}</p>
    </div>
  );
}
