// 움직임 미리보기 찍기: 화면의 시계를 멈춰 두고 1/30초씩 넘기며 한 장씩 찍는다(시험이 아니라 보여 주기·눈으로 살피기용).
//
// 왜 이렇게 하나: 이 도구가 도는 곳에는 그래픽 카드가 없어 3D 장면 한 장을 그리는 데 한참 걸린다. 실제 속도로 녹화하면
// 뚝뚝 끊겨서 실제 기기의 움직임과 전혀 다르게 보인다. 그래서 페이지 안의 시계(타이머·requestAnimationFrame·
// performance.now·Date·CSS 애니메이션)를 가짜로 바꿔 두고, 한 장 찍을 때마다 정확히 한 프레임만큼만 흘려보낸다.
// 찍힌 장면은 "제 속도로 돌았을 때의 모습"이다. 실제 기기에서 그만큼 매끄럽게 도는지는 이 도구로 알 수 없다.
//
// 쓰는 법: node tools/film.mjs [장면,장면…] [배율] [dark|light]     장면: onb home play done breath sounds scenery moon tabs
//          → build/film/<장면>/f00001.jpg …   이어 붙이기: ffmpeg -framerate 30 -i build/film/home/f%05d.jpg -pix_fmt yuv420p home.mp4
import { mkdirSync, existsSync } from 'node:fs';
import { open } from './testlib.mjs';

const want = (process.argv[2] || 'onb,home,play,done,breath,sounds,scenery,moon,tabs').split(',');
const dsf = +(process.argv[3] || 2), theme = process.argv[4] || 'dark';
const FPS = 30, DT = 1000 / FPS;
const has = (k) => want.includes(k);

// 페이지에 가장 먼저 심는 가짜 시계
function clock() {
  const RD = Date, t0p = performance.now(), realRaf = window.requestAnimationFrame.bind(window);
  // 날짜는 오늘 그대로(달 모양이 오늘 것이 되도록), 시각만 오후 2시로 맞춘다: 언제 찍어도 같은 '낮' 화면과 같은 추천 명상이 나온다
  const t0d = (() => { const d = new RD(); d.setHours(14, 0, 0, 0); return d.getTime(); })();
  let vt = 0, seq = 1, rafs = new Map();
  const timers = new Map();
  performance.now = () => t0p + vt;
  function VDate(...a) {
    if (!new.target) return new RD(t0d + vt).toString();
    return Reflect.construct(RD, a.length ? a : [t0d + vt], new.target);
  }
  VDate.prototype = RD.prototype; Object.setPrototypeOf(VDate, RD); VDate.now = () => t0d + vt;
  window.Date = VDate;
  window.setTimeout = (fn, ms, ...args) => { const id = seq++; timers.set(id, { at: vt + Math.max(0, +ms || 0), fn, args, every: 0 }); return id; };
  window.setInterval = (fn, ms, ...args) => { const id = seq++; const ev = Math.max(1, +ms || 0); timers.set(id, { at: vt + ev, fn, args, every: ev }); return id; };
  window.clearTimeout = window.clearInterval = (id) => { timers.delete(id); };
  window.requestAnimationFrame = (fn) => { const id = seq++; rafs.set(id, fn); return id; };
  window.cancelAnimationFrame = (id) => { rafs.delete(id); };
  // 소리 시계(AudioContext.currentTime)도 같이 멈춘다: 호흡·자유 명상은 이 시계로 흐른다. 소리는 어차피 꺼 두고 찍는다
  if (window.BaseAudioContext) {
    const born = new WeakMap();
    Object.defineProperty(window.BaseAudioContext.prototype, 'currentTime', { configurable: true, get() { if (!born.has(this)) born.set(this, vt); return (vt - born.get(this)) / 1000; } });
  }
  // 그래픽 카드 이름을 감춘다: 앱이 소프트웨어 렌더러를 알아보고 달 무늬를 작게 굽지 않도록(실제 기기와 같은 크기로 찍는다)
  for (const C of [window.WebGLRenderingContext, window.WebGL2RenderingContext]) {
    if (!C) continue; const ge = C.prototype.getExtension;
    C.prototype.getExtension = function (n) { return n === 'WEBGL_debug_renderer_info' ? null : ge.call(this, n); };
  }
  // CSS 애니메이션·전환: 처음 보면 0 에서 멈춰 두고, 프레임마다 손으로 넘긴다. 끝까지 간 것은 끝낸다(끝남 이벤트가 나가도록).
  const seen = new WeakSet();
  const anims = (dt) => {
    for (const a of document.getAnimations()) {
      try {
        if (!seen.has(a)) { seen.add(a); a.pause(); a.currentTime = 0; continue; }
        if (!dt || a.playState === 'finished') continue;
        const t = (+a.currentTime || 0) + dt, end = a.effect ? a.effect.getComputedTiming().endTime : Infinity;
        if (isFinite(end) && t >= end) a.finish(); else a.currentTime = t;
      } catch (e) {}
    }
  };
  window.__vt = {
    now: () => vt,
    // 그린 것이 화면에 다 올라올 때까지(진짜 프레임 두 번) 기다린다: 덜 그려진 채로 찍히는 일을 막는다
    settle: () => new Promise((r) => realRaf(() => realRaf(() => r()))),
    step(dt) {
      const end = vt + dt;
      for (let guard = 0; guard < 20000; guard++) {   // 타이머는 예정 시각 순서대로
        let next = null, nid = 0;
        for (const [id, t] of timers) if (t.at <= end && (!next || t.at < next.at)) { next = t; nid = id; }
        if (!next) break;
        vt = Math.max(vt, next.at);
        if (next.every) next.at += next.every; else timers.delete(nid);
        try { if (typeof next.fn === 'function') next.fn(...next.args); } catch (e) { console.error('timer', e && e.message); }
      }
      vt = end;
      anims(dt);
      const run = rafs; rafs = new Map();
      for (const fn of run.values()) { try { fn(t0p + vt); } catch (e) { console.error('raf', e && e.message); } }
      anims(0);
    },
  };
}

const T = await open({ query: '?mocktts=1&mockvoice=1' });   // 한국어 음성이 있는 기기처럼(자막 안내 줄 없이) 찍는다
const page = T.page;
await page.setViewport({ width: 390, height: 844, deviceScaleFactor: dsf });
await page.evaluateOnNewDocument(clock);

let dir = '', n = 0;
const scene = (name) => { dir = 'build/film/' + name; if (existsSync(dir)) throw new Error('이미 있는 폴더: ' + dir + ' (옮기거나 다른 이름으로)'); mkdirSync(dir, { recursive: true }); n = 0; console.log('장면', name); };
const step = (ms) => page.evaluate((d) => window.__vt.step(d), ms);
// ms 만큼 찍는다. each(i, k) 가 있으면 프레임마다 먼저 부른다(굴리기 같은 것)
const rec = async (ms, each) => { const k = Math.round(ms / DT); for (let i = 0; i < k; i++) { if (each) await each(i, k); await step(DT); await page.evaluate(() => window.__vt.settle()); await page.screenshot({ path: dir + '/f' + String(++n).padStart(5, '0') + '.jpg', type: 'jpeg', quality: 92 }); } };
// 찍지 않고 흘려보낸다(프레임 크기를 키워 빨리 넘긴다)
const skip = async (ms, chunk = 100) => { for (let t = 0; t < ms; t += chunk) await step(Math.min(chunk, ms - t)); };
const until = async (fn, arg, max = 120000, chunk = 200) => { for (let t = 0; t < max; t += chunk) { if (await page.evaluate(fn, arg)) return; await step(chunk); } throw new Error('기다리던 화면이 오지 않았다'); };
const present = (sel) => !!document.querySelector(sel);
const shows = (text) => (document.body.innerText || '').includes(text);
const ease = (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
const scrollBy = (sel, from, to) => (i, k) => page.evaluate((sel, y) => { document.querySelector(sel).scrollTop = y; }, sel, from + (to - from) * ease((i + 1) / k));
// 화면 안에 보이는 것은 굴리지 않고 그 자리에서 누른다(시험 도우미의 tap 은 늘 가운데로 굴려서, 찍는 중에는 화면이 튄다)
const click = async (text, { within = '', sel = 'button, a, [role=tab], [role=switch]', exact = false } = {}) => {
  const r = await page.evaluate((text, sel, exact, within) => {
    const roots = within ? Array.from(document.querySelectorAll(within)).filter((e) => !e.closest('.out')) : [document]; const root = roots[roots.length - 1]; if (!root) return null;
    const el = Array.from(root.querySelectorAll(sel)).filter((e) => {
      const t = (e.innerText || e.textContent || '').replace(/\s+/g, ' ').trim(), a = e.getAttribute('aria-label') || ''; const b = e.getBoundingClientRect();
      return b.width > 0 && b.height > 0 && (exact ? t === text || a === text : t.includes(text) || a.includes(text));
    }).pop();
    if (!el) return null; const b = el.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 };
  }, text, sel, exact, within);
  if (!r || r.y < 8 || r.y > 836) return T.tap(text, { within, sel, exact });
  await page.mouse.click(r.x, r.y);
};
const t0 = Date.now();

await T.goto();
await page.evaluate(() => document.fonts.ready);
await until(present, '.onb', 5000, 16);
if (has('onb')) { scene('onb'); await rec(4200); } else await skip(600);

// 첫 만남을 지난다(찍지 않는다)
await T.tap('시작하기'); await skip(700);
await page.type('.onb input', '보리'); await skip(200);
await T.tap('다음'); await skip(700);
await T.tap('달숨 시작하기'); await until(present, '.tabbar', 5000, 50);
{   // 밝기는 늘 정해 준다(기본값 '시간 따라'는 찍는 시각에 따라 달라진다)
  await skip(600);
  await page.evaluateOnNewDocument((t) => { try { const s = JSON.parse(localStorage.getItem('dalsum.state')); if (s && !sessionStorage.getItem('themed')) { s.settings.theme = t; localStorage.setItem('dalsum.state', JSON.stringify(s)); sessionStorage.setItem('themed', '1'); } } catch (e) {} }, theme);
  await T.goto(); await page.evaluate(() => document.fonts.ready); await until(present, '.tabbar', 5000, 16);
}

if (has('home')) {
  scene('home'); await rec(4300);
  await rec(2600, scrollBy('.screen', 0, 520)); await rec(900);
  await rec(1500, scrollBy('.screen', 520, 0));
} else await skip(2500);

if (has('play') || has('done')) {
  await click('시작하기', { within: '.hero' });
  if (has('play')) { scene('play'); await rec(1300); } else await skip(900);
  await click('시작하기', { within: '.sheet' });
  if (has('play')) await rec(7200); else await skip(1500);
  await until(present, '.player.done', 600000, 250);   // 명상 한 편은 4~5분 걸린다: 끝날 때까지 시계만 돌린다
  if (has('done')) { scene('done'); await rec(5200); } else await skip(1500);
  await click('닫기', { within: '.player', exact: true });
  if (has('done')) await rec(800); else await skip(800);   // 밤하늘이 오늘 화면으로 스며든다
  await skip(2600);   // 알림 글이 사라질 때까지
}

if (has('breath')) {
  await T.tap('호흡', { within: '.tools' }); await skip(900);
  await click('시작하기', { within: '.page' }); await skip(400);
  await until(shows, '들이쉬기', 20000, 33);
  scene('breath'); await rec(10400);   // 들숨 4초 + 날숨 6초 한 바퀴
  await click('마치기', { within: '.ctl2' }); await skip(900);
  await click('뒤로', { within: '.page-head' }); await skip(3200);
}

if (has('sounds')) {
  // 도구 줄이 화면 가운데 오도록 미리 굴려 두고, 페이지가 들어오고 물러나는 모습까지 찍는다
  await page.evaluate(() => { const b = Array.from(document.querySelectorAll('.tools button')).find((x) => x.textContent.includes('소리')); if (b) b.scrollIntoView({ block: 'center' }); });
  await skip(500);
  scene('sounds'); await rec(400);
  await click('소리', { within: '.tools' }); await rec(1200);
  await click('비', { sel: '.sound b' }); await rec(1100);
  await click('모닥불', { sel: '.sound b' }); await rec(2000);
  await click('뒤로', { within: '.page-head' }); await rec(1000);
  await click('끄기', { within: '.mini' }).catch(() => {}); await skip(600);
  await page.evaluate(() => { const s = document.querySelector('.screen'); if (s) s.scrollTop = 0; }); await skip(300);
}

if (has('scenery')) {
  // 살아 움직이는 풍경: 들어가서 풍경을 바꿔 보고, 6초 뒤 글자가 물러난 화면까지 찍는다
  await page.evaluate(() => { const b = Array.from(document.querySelectorAll('.tools button')).find((x) => x.textContent.includes('풍경')); if (b) b.scrollIntoView({ block: 'center' }); });
  await skip(500);
  scene('scenery'); await rec(300);
  await click('풍경', { within: '.tools' }); await rec(3600);
  for (const name of ['달빛 바다', '비 오는 창']) { await T.tap(name, { within: '.scenery-strip', exact: true }); await rec(2800); }
  await T.tap('눈 내리는 밤', { within: '.scenery-strip', exact: true }); await rec(9600);   // 6초 뒤 글자가 물러난 화면을 3초쯤 더 보여 준다
  await page.mouse.click(195, 420); await rec(900);
  await click('뒤로', { within: '.scenery-top' }); await rec(900);
  await page.evaluate(() => { const s = document.querySelector('.screen'); if (s) s.scrollTop = 0; }); await skip(300);
}
if (has('moon')) {
  // 달 화면: 오늘의 달 → 바다 이름 → 달 달력에서 다른 날을 골라 그날 밤의 달을 본다
  const body = '.page-layer .page-body';
  scene('moon'); await rec(300);
  await click('오늘의 달', { within: '.hero' }); await rec(3000);
  await click('바다 이름 보기', { within: '.moonp-acts' }); await rec(2400);
  await click('바다 이름 보기', { within: '.moonp-acts' }); await rec(600);
  const down = await page.evaluate((sel) => { const b = document.querySelector(sel), c = document.querySelector('.cal-grid'); return Math.max(0, Math.min(b.scrollHeight - b.clientHeight, Math.round(c.getBoundingClientRect().bottom - b.getBoundingClientRect().bottom + b.scrollTop + 24))); }, body);
  await rec(2400, scrollBy(body, 0, down)); await rec(700);
  await click((new Date().getDate() === 15 ? 16 : 15) + '일', { within: '.cal-grid' }); await rec(700);
  await rec(1800, scrollBy(body, down, 0)); await rec(1500);
  await click('지금으로', { within: '.moonp-acts' }); await rec(1200);
  await click('뒤로', { within: '.page-head' }); await rec(900);
}
if (has('tabs')) {
  scene('tabs'); await rec(300);
  for (const l of ['둘러보기', '과정', '일기', '나', '오늘']) { await click(l, { within: '.tabbar', exact: true }); await rec(1400); }
}

console.log('끝', ((Date.now() - t0) / 1000).toFixed(0) + '초', '오류', T.errors.length, T.errors.slice(0, 4).join(' | ').slice(0, 500));
await T.close();
