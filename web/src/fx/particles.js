// 달가루: 마침 화면에서 달 둘레로 피어올랐다가 천천히 떠다니는 작은 빛 알갱이(2D 캔버스).
const COL = ['245,233,200', '216,189,138', '154,219,208', '228,183,220', '183,196,242'];

function sprite(rgb) {
  const c = document.createElement('canvas'); c.width = c.height = 32;
  const g = c.getContext('2d'); const gr = g.createRadialGradient(16, 16, 0, 16, 16, 16);
  gr.addColorStop(0, 'rgba(' + rgb + ',1)'); gr.addColorStop(0.16, 'rgba(' + rgb + ',.8)'); gr.addColorStop(0.4, 'rgba(' + rgb + ',.14)'); gr.addColorStop(1, 'rgba(' + rgb + ',0)');
  g.fillStyle = gr; g.fillRect(0, 0, 32, 32);
  return c;
}

export function moondust(canvas, { count = 40, cy = 0.2 } = {}) {
  const ctx = canvas.getContext && canvas.getContext('2d');
  if (!ctx) return () => {};
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  let w = 0, h = 0, raf = 0, t0 = 0, last = 0, dead = false;
  const P = [], SP = COL.map(sprite);
  const size = () => { w = canvas.clientWidth; h = canvas.clientHeight; canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); };
  size();
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2, far = 70 + Math.random() * 190;
    P.push({ a, far, r: 2.2 + Math.random() ** 2 * 5.5, c: SP[i % SP.length], d: Math.random() * 0.5, tw: Math.random() * 6.28, sp: 0.4 + Math.random() * 1.2, up: 6 + Math.random() * 16, keep: i % 3 === 0 });
  }
  const ease = (x) => 1 - Math.pow(1 - x, 3);
  function draw(t) {
    if (dead) return;
    raf = requestAnimationFrame(draw);
    if (t - last < 30) return;           // 초당 30장이면 충분하다
    last = t;
    if (!t0) t0 = t;
    const s = (t - t0) / 1000;
    if (canvas.clientWidth !== w || canvas.clientHeight !== h) size();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const ox = w / 2, oy = h * cy;
    for (const p of P) {
      const k = Math.max(0, Math.min(1, (s - p.d) / 2.2));
      if (k <= 0) continue;
      const dist = 46 + (p.far - 46) * ease(k);
      const drift = Math.max(0, s - p.d - 1.2) * p.up;
      const x = ox + Math.cos(p.a) * dist + Math.sin(s * 0.5 + p.tw) * 5;
      const y = oy + Math.sin(p.a) * dist * 0.82 - drift;
      const life = p.keep ? 1 : Math.max(0, 1 - Math.max(0, s - p.d - 1.6) / 2.6);
      const al = Math.min(1, k * 3) * life * (0.45 + 0.55 * Math.sin(s * p.sp * 2 + p.tw) ** 2);
      if (al < 0.02 || y < -10) continue;
      ctx.globalAlpha = al;
      ctx.drawImage(p.c, x - p.r, y - p.r, p.r * 2, p.r * 2);
    }
    ctx.globalAlpha = 1;
    // 떠다니던 알갱이가 다 올라가면 그리기를 끝낸다
    if (s > 40) { dead = true; cancelAnimationFrame(raf); ctx.clearRect(0, 0, w, h); }
  }
  const vis = () => { if (dead) return; if (document.hidden) { cancelAnimationFrame(raf); raf = 0; } else if (!raf) raf = requestAnimationFrame(draw); };
  document.addEventListener('visibilitychange', vis);
  raf = requestAnimationFrame(draw);
  return () => { dead = true; cancelAnimationFrame(raf); document.removeEventListener('visibilitychange', vis); };
}
