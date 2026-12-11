// 움직임 효과 점검: 살아 있는 풍경·3D 달·호흡 구슬이 실제로 그려지는지, 가려지면 쉬는지,
// '가볍게' 설정과 기기의 '동작 줄이기'에서 3D 와 꾸밈 애니메이션이 모두 빠지는지 본다.
// NOGL=1 로 돌리면 WebGL 이 없는 기기 흉내를 낸다: 이때는 멈춘 풍경 그림이 그대로 남아야 한다.
import { open, suite, drawn as drawnOn } from './testlib.mjs';
const GL = !process.env.NOGL;
const T = await open(); const S = suite(); const page = T.page;
// 한 단계가 실패해도 다음 단계는 오늘 화면에서 다시 시작한다
S.recover = async () => { await T.sleep(500); await T.goto(); await T.sleep(700); };
const motion = () => page.evaluate(() => document.documentElement.getAttribute('data-motion'));
const back = async () => { await T.tap('뒤로', { within: '.page-head' }); await T.waitSel('.page-layer', { gone: true }); };
const home = async () => { await T.tap('오늘', { within: '.tabbar', exact: true }); await T.sleep(400); };
const openSettings = async () => { await home(); await T.tap('설정', { within: '.top-actions', exact: true }); await T.waitSel('.page-layer'); await T.sleep(400); };
// 움직임이 없을 때 남는 그림: 풍경 그림이 다 실려 보이는지
const still = (sel) => page.evaluate((sel) => { const im = document.querySelector(sel + ' .photo.ok img'); if (!im) return null; const r = im.getBoundingClientRect(); return { op: +getComputedStyle(im).opacity, w: Math.round(r.width), nat: im.naturalWidth }; }, sel);

const drawn = (sel) => drawnOn(page, sel);

// 꾸밈 애니메이션 = 스타일시트에서 html[data-motion=rich] 아래에서만 쓰는 이름들. 지금 돌고 있는 것 가운데 여기에 드는 것을 고른다.
const decor = () => page.evaluate(() => {
  const gated = new Set(), open = new Set();
  const walk = (rules) => { for (const r of rules) {
    if (r.cssRules && r.type !== 1) { walk(r.cssRules); continue; }
    if (r.type !== 1 || !r.style || !r.style.animationName) continue;
    const all = r.selectorText.split(',').every((s) => s.includes('data-motion=rich') || s.includes('data-motion="rich"'));
    for (const nm of r.style.animationName.split(',').map((s) => s.trim())) if (nm && nm !== 'none') (all ? gated : open).add(nm);
  } };
  for (const sh of document.styleSheets) walk(sh.cssRules);
  const only = [...gated].filter((n) => !open.has(n));
  const running = new Set(document.getAnimations().filter((a) => a.animationName && a.playState !== 'finished' && a.playState !== 'idle').map((a) => a.animationName));
  return { only: only.length, running: only.filter((n) => running.has(n)) };
});

await S.step('첫 만남 → 오늘 화면 · 기본은 풍부하게', async () => {
  await T.goto(); await T.waitSel('.onb');
  S.check((await motion()) === 'rich', '처음 값이 풍부하게가 아니다');
  await T.tap('시작하기'); await page.type('.onb input', '보리'); await T.tap('다음'); await T.tap('달숨 시작하기'); await T.waitSel('.tabbar'); await T.sleep(500);
});

if (GL) await S.step('오늘 화면의 살아 있는 풍경: 준비되고 실제로 그려진다', async () => {
  await T.waitSel('.hero .scn.on', { ms: 40000 });
  S.check(!(await page.evaluate(() => window.__fxerr || '')), '셰이더 오류: ' + (await page.evaluate(() => window.__fxerr || '')));
  const d = await drawn('.hero .scn-c'); S.check(d.lit >= 900 && d.lum >= 3, '풍경 캔버스가 비어 있다 ' + JSON.stringify(d));
  await T.shot('m1-home-3d');
});
else await S.step('WebGL 이 없는 기기: 멈춘 풍경 그림이 그대로 남는다', async () => {
  await T.sleep(2500);
  S.check(!(await page.$('.m3d.on, .scn.on')), 'WebGL 없이 3D 표시가 켜졌다');
  const m = await still('.hero'); S.check(m && m.op > 0.95 && m.w > 300 && m.nat >= 700, '풍경 그림이 보이지 않는다 ' + JSON.stringify(m));
  await T.shot('m1-home-nogl');
});

await S.step('풍부하게: 꾸밈 애니메이션이 돈다', async () => {
  const a = await decor();
  S.check(a.only >= 8, '꾸밈 애니메이션 이름을 스타일시트에서 찾지 못했다 ' + JSON.stringify(a));
  S.check(a.running.length >= 1, '오늘 화면에서 도는 꾸밈 애니메이션이 없다');
});

if (GL) await S.step('다른 화면이 덮으면 3D 그리기를 쉬고, 돌아오면 다시 그린다', async () => {
  await openSettings();
  const off = await drawn('.hero .scn-c'); S.check(off.lit === 0, '가려졌는데도 그리고 있다 ' + JSON.stringify(off));
  await back(); await T.sleep(300);
  const on = await drawn('.hero .scn-c'); S.check(on.lit >= 30, '돌아왔는데 다시 그리지 않는다 ' + JSON.stringify(on));
});

await S.step('마친 화면의 달 · 호흡 구슬', async () => {
  await T.tap('낮', { within: '.slot-tabs', exact: true });   // 오늘의 추천은 시각에 따라 달라진다: 언제 돌려도 같은 명상(낮)으로 시험한다
  await T.tap('시작하기', { within: '.hero' }); await T.waitSel('.sheet'); await T.tap('시작하기', { within: '.sheet' }); await T.waitSel('.player.guided');
  await T.waitSel('.player.done', { ms: 30000 });
  S.check(!!(await page.$('.player.done canvas.dust')), '마친 화면에 달가루 캔버스가 없다');
  if (GL) { await T.waitSel('.player.done .m3d.on', { ms: 40000 }); const d = await drawn('.player.done .m3d-c'); S.check(d.lit >= 30, '마친 화면의 달이 비어 있다 ' + JSON.stringify(d)); }
  await T.sleep(600); await T.shot('m2-done');
  await T.tap('닫기', { within: '.player', exact: true }); await T.waitSel('.player', { gone: true });
  await T.tap('호흡', { within: '.tools' }); await T.waitSel('.page-layer'); await T.tap('시작하기', { within: '.page' }); await T.waitSel('.player.breath');
  if (GL) { await T.waitSel('.player .m3d-pearl.on', { ms: 40000 }); const d = await drawn('.player .m3d-pearl .m3d-c'); S.check(d.lit >= 30, '호흡 구슬이 비어 있다 ' + JSON.stringify(d)); }
  const scale = () => page.evaluate(() => { const m = /scale\(([\d.]+)\)/.exec(document.querySelector('.player .orb').style.transform || ''); return m ? +m[1] : 0; });
  await T.wait('들이쉬기', { within: '.player', ms: 15000 });   // 준비 구간이 끝나고 첫 들숨이 시작될 때까지
  const s1 = await scale(); await T.sleep(1500); const s2 = await scale();
  S.check(s1 > 0 && s2 > 0 && Math.abs(s1 - s2) > 0.01, '구슬이 숨에 맞춰 움직이지 않는다 ' + s1 + ' → ' + s2);
  await T.shot('m3-breath');
  await T.tap('마치기', { within: '.ctl2' }); await T.waitSel('.player', { gone: true }); await back();
});

// 닫는 단추를 누르고, 두 프레임 뒤(나가는 중)와 0.7초 뒤(치워진 뒤)에 무엇이 남아 있는지 본다
const leave = (btn, base, mark) => page.evaluate(async (btn, base, mark) => {
  const els = document.querySelectorAll(btn), b = els[els.length - 1];
  if (!b) return { err: '단추 없음 ' + btn };
  const snap = () => ({ base: !!document.querySelector(base), mark: !!document.querySelector(mark) });
  b.click();
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  const during = snap();
  await new Promise((r) => setTimeout(r, 700));
  return { during, after: snap() };
}, btn, base, mark);
const BACK = '.page-head button[aria-label="뒤로"]';

await S.step('나가는 움직임: 시트는 내려가고, 페이지는 물러나고, 재생 화면은 스며든 뒤 치워진다', async () => {
  await home();
  await T.tap('시작하기', { within: '.hero' }); await T.waitSel('.sheet'); await T.sleep(500);
  let r = await leave('.sheet-wrap .backdrop', '.sheet-wrap', '.sheet-wrap.out');
  S.check(r.during && r.during.base && r.during.mark && !r.after.base, '시트가 내려가는 동안 남아 있다가 치워지지 않는다 ' + JSON.stringify(r));
  await openSettings();
  r = await leave(BACK, '.page-layer', '.page-layer.out');
  S.check(r.during && r.during.base && r.during.mark && !r.after.base, '페이지가 물러나는 동안 남아 있다가 치워지지 않는다 ' + JSON.stringify(r));
  await T.tap('호흡', { within: '.tools' }); await T.waitSel('.page-layer'); await T.tap('시작하기', { within: '.page' }); await T.waitSel('.player.breath'); await T.sleep(700);
  r = await leave('.player button[aria-label="작게 접기"]', '.player', '.player-veil');
  S.check(r.during && !r.during.base && r.during.mark && !r.after.mark, '재생 화면을 접을 때 밤하늘 막이 잠깐 남았다가 걷히지 않는다 ' + JSON.stringify(r));
  await T.waitSel('.mini'); await T.tap('끄기', { within: '.mini' }); await T.waitSel('.mini', { gone: true });
  await back();
});

await S.step('설정 → 가볍게: 3D 와 꾸밈 애니메이션이 빠지고 값이 저장된다 → 다시 풍부하게', async () => {
  await openSettings();
  await T.tap('가볍게', { within: '.page' });
  S.check((await motion()) === 'calm', '가볍게로 바뀌지 않았다');
  S.check((await T.state()).settings.motion === 'calm', '설정이 저장되지 않았다');
  let r = await leave(BACK, '.page-layer', '.page-layer.out');
  S.check(r.during && !r.during.base && !r.during.mark, '가볍게인데 페이지가 바로 치워지지 않는다 ' + JSON.stringify(r));
  await T.tap('시작하기', { within: '.hero' }); await T.waitSel('.sheet'); await T.sleep(300);
  r = await leave('.sheet-wrap .backdrop', '.sheet-wrap', '.sheet-wrap.out');
  S.check(r.during && !r.during.base && !r.during.mark, '가볍게인데 시트가 바로 치워지지 않는다 ' + JSON.stringify(r));
  await T.sleep(300);
  S.check(!(await page.$('.m3d-c, .scn-c')), '가볍게인데 3D 캔버스가 남아 있다');
  const m = await still('.hero'); S.check(m && m.op > 0.95 && m.w > 300, '풍경 그림이 보이지 않는다 ' + JSON.stringify(m));
  const a = await decor(); S.check(a.running.length === 0, '가볍게인데 꾸밈 애니메이션이 돈다: ' + a.running.join(', '));
  await T.shot('m4-home-calm');
  await openSettings(); await T.tap('풍부하게', { within: '.page' });
  S.check((await motion()) === 'rich', '풍부하게로 돌아오지 않았다');
  await back();
  if (GL) await T.waitSel('.hero .scn.on', { ms: 40000 });
});

await S.step("기기의 '동작 줄이기'를 바로 따른다 · 설정값은 그대로", async () => {
  await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]); await T.sleep(600);
  S.check((await motion()) === 'calm', '동작 줄이기를 따르지 않는다');
  S.check(!(await page.$('.m3d-c, .scn-c')), '동작 줄이기인데 3D 캔버스가 남아 있다');
  const a = await decor(); S.check(a.running.length === 0, '동작 줄이기인데 꾸밈 애니메이션이 돈다: ' + a.running.join(', '));
  S.check((await T.state()).settings.motion === 'rich', '설정값까지 바뀌었다');
  await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'no-preference' }]); await T.sleep(600);
  S.check((await motion()) === 'rich', '동작 줄이기를 끈 뒤 돌아오지 않는다');
  if (GL) await T.waitSel('.hero .scn.on', { ms: 40000 });
});

const ok = S.done(T.errors);
await T.close();
process.exit(ok ? 0 : 1);
