// 3D 달(또는 진주 구슬). 바탕에는 늘 SVG 달을 두고, WebGL 이 준비되면 그 위에 캔버스를 겹쳐 서서히 바꾼다.
// WebGL 이 없거나 '가볍게' 설정이면 SVG 달만 보인다.
import { useEffect, useRef } from 'preact/hooks';
import { createScene } from './gl.js';
import { moonFrag } from './shaders.js';
import { motion, tiltOn, tiltOff, tiltStep } from './motion.js';
import { Moon } from '../ui/art.jsx';

// radius·cx·cy 는 캔버스 짧은 변의 절반을 1로 본 값. breathFn 이 있으면 숨 값(0..1)을 거기서 받는다.
export function Moon3D({ phase = 0.5, kind = 'moon', layer = 'tab', size = 96, radius = 0.476, cx = 0, cy = 0, halo = 1, stars = 0, detail = 1, fade = 1, floor = 0, still = false, breathFn = null, parallax = false, fps = 30, cls = '' }) {
  const wrap = useRef(null), cv = useRef(null), live = useRef(null);
  live.current = { phase, kind, radius, cx, cy, halo, stars, detail, fade, floor, still, breathFn, parallax };
  const rich = motion.rich();
  useEffect(() => {
    if (!rich || !cv.current) return undefined;
    let bt = 0, lt = 0, scene = null, tilted = false;
    const el = wrap.current;
    const timer = setTimeout(() => {
      if (!cv.current) return;
      scene = createScene(cv.current, {
        frag: moonFrag(kind === 'pearl'), images: kind === 'pearl' ? [] : ['img/moon.webp'], layer, fps,
        onReady: () => el && el.classList.add('on'),
        onLost: () => el && el.classList.remove('on'),
        frame: (set, t) => {
          const v = live.current;
          const dt = lt ? Math.min(0.1, t - lt) : 0; lt = t;
          if (!v.still) bt = (bt + dt) % 3600;
          const b = v.breathFn ? v.breathFn() : 0.5 - 0.5 * Math.cos((bt / 9) * 2 * Math.PI);
          const tl = v.parallax ? tiltStep() : null;
          set('u_time', bt); set('u_phase', v.phase); set('u_breath', b); set('u_radius', v.radius);
          set('u_detail', v.detail); set('u_halo', v.halo);
          set('u_stars', v.stars); set('u_fade', v.fade); set('u_floor', v.floor); set('u_center', v.cx, v.cy);
          set('u_tilt', tl ? tl.x : 0, tl ? -tl.y : 0);
        },
      });
      if (!scene) return;
      if (parallax) { tiltOn(); tilted = true; }
    }, 240);
    return () => { clearTimeout(timer); if (scene) scene.destroy(); if (tilted) tiltOff(); if (el) el.classList.remove('on'); };
  }, [rich, layer, kind, parallax]);
  return (
    <div class={'m3d m3d-' + kind + (cls ? ' ' + cls : '')} ref={wrap}>
      <Moon size={size} phase={kind === 'pearl' ? 0.5 : phase} plain={kind === 'pearl'} />
      {rich && <canvas key={kind + layer + parallax} class="m3d-c" ref={cv} aria-hidden="true" />}
    </div>
  );
}
