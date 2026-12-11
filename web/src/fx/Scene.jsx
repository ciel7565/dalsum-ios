// 살아 있는 풍경. 미리 계산해 둔 그림 한 장에 깊이 정보를 곁들여, 기울이면 앞뒤가 따로 움직이고
// 물결·안개·별·눈·비가 흐르게 그린다. WebGL 이 없거나 움직임을 줄였으면 같은 그림이 가만히 보인다.
import { useEffect, useRef, useState } from 'preact/hooks';
import { createScene } from './gl.js';
import { sceneFrag } from './shaders.js';
import { motion, tiltOn, tiltOff, tiltStep } from './motion.js';
import { Moon, Photo } from '../ui/art.jsx';
import { sceneById, imgUrl } from '../data/scenes.js';

export const SCN_ZOOM = 1.035;   // 기울일 때 가장자리가 드러나지 않도록 조금 당겨 둔다
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);

// 달이 뜨는 그림의 대체 달: 그림 속 달 자리를 틀 크기에 맞춰 계산해 그 위에 얹는다(캔버스가 켜지면 숨는다)
function MoonAt({ g, pos, phase, box }) {
  const m = g.fx.moon, s = Math.max(box[0] / g.w, box[1] / g.h), iw = g.w * s, ih = g.h * s, d = Math.max(8, 2 * m[2] * iw);
  const st = { left: ((box[0] - iw) * pos[0] + m[0] * iw).toFixed(1) + 'px', top: ((box[1] - ih) * pos[1] + m[1] * ih).toFixed(1) + 'px', width: d.toFixed(1) + 'px', height: d.toFixed(1) + 'px' };
  return <span class="scn-moon" style={st}><Moon size={d.toFixed(1)} phase={phase} /></span>;
}

// pos: 틀이 그림보다 좁거나 낮을 때 보여 줄 자리(가로·세로 0..1). dim: 밝기(글자를 얹을 때 낮춘다)
export function LiveScene({ scene, layer = 'tab', pos = [0.5, 0.5], zoom = 1, par = 1, dim = 1, phase = 0.5, fps = 30, maxPx = 800000, breathFn = null, still = false, cls = '' }) {
  const g = sceneById(scene), fx = g.fx || {};
  const wrap = useRef(null), cv = useRef(null), live = useRef(null);
  const [box, setBox] = useState(null);
  live.current = { pos, zoom, par, dim, phase, breathFn, still };
  const rich = motion.rich();

  useEffect(() => {
    if (!fx.moon || !wrap.current) return undefined;
    const el = wrap.current, measure = () => setBox([el.clientWidth, el.clientHeight]);
    measure();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(measure); ro.observe(el);
    return () => ro.disconnect();
  }, [g.id]);

  useEffect(() => {
    if (!rich || !cv.current) return undefined;
    let bt = 0, lt = 0, sc = null, tilted = false;
    const el = wrap.current, mc = hex(g.avg).map((v) => v * 0.5 + 0.5);
    const timer = setTimeout(() => {
      if (!cv.current) return;
      sc = createScene(cv.current, {
        frag: sceneFrag(fx), images: [imgUrl(g.id, 'l'), imgUrl(g.id, 'a')].concat(fx.moon ? ['img/moon.webp'] : []), layer, fps, maxPx,
        onReady: () => el && el.classList.add('on'),
        onLost: () => el && el.classList.remove('on'),
        frame: (set, t) => {
          const v = live.current, dt = lt ? Math.min(0.1, t - lt) : 0; lt = t;
          if (!v.still) bt = (bt + dt) % 3600;
          const tl = tiltStep();
          set('u_time', bt); set('u_tilt', tl.x, -tl.y); set('u_par', v.par * 0.012);
          set('u_zoom', v.zoom * (SCN_ZOOM + 0.012 * Math.sin(bt * 0.05))); set('u_asp', g.w / g.h);
          set('u_pos', v.pos[0], 1 - v.pos[1]); set('u_hv', g.hv); set('u_mb', g.hv + 0.02, 0.1);
          if (fx.sun) set('u_sun', fx.sun[0], 1 - fx.sun[1]);
          if (fx.glow) set('u_glow', fx.glow[0], 1 - fx.glow[1]);
          if (fx.ring) set('u_ring', fx.ring[0], 1 - fx.ring[1]);
          if (fx.moon) set('u_moon', fx.moon[0], 1 - fx.moon[1], fx.moon[2]);
          set('u_mist', fx.mist || 0); set('u_mistc', mc[0], mc[1], mc[2]); set('u_warm', fx.warm ? 1 : 0);
          set('u_dim', v.dim); set('u_phase', v.phase);
          set('u_breath', v.breathFn ? v.breathFn() : 0.5 - 0.5 * Math.cos((bt / 9) * 2 * Math.PI));
        },
      });
      if (!sc) return;
      tiltOn(); tilted = true;
    }, 240);
    return () => { clearTimeout(timer); if (sc) sc.destroy(); if (tilted) tiltOff(); if (el) el.classList.remove('on'); };
  }, [rich, g.id, layer]);

  const z = (zoom * SCN_ZOOM).toFixed(3);
  return (
    <div class={'scn' + (cls ? ' ' + cls : '')} ref={wrap} data-scene={g.id} style={{ backgroundColor: g.avg }}>
      <div class="scn-in" style={{ transform: 'scale(' + z + ')', filter: dim < 1 ? 'brightness(' + dim + ')' : undefined }}>
        <Photo scene={g.id} size="l" pos={pos[0] * 100 + '% ' + pos[1] * 100 + '%'} eager />
        {fx.moon && box && <MoonAt g={g} pos={pos} phase={phase} box={box} />}
      </div>
      {rich && <canvas key={g.id} class="scn-c" ref={cv} aria-hidden="true" />}
    </div>
  );
}
