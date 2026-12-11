// 눈으로 살펴보기용: 화면을 열어 build/shots/look-<테마>-*.png 로 찍는다(시험이 아니라 디자인 점검 도구)
// 쓰는 법: node tools/look.mjs [dark|light] [배율] [구간,구간…] [재생 빠르기]   구간: onb home play breath timer sounds tabs scenes settings
// 재생 빠르기(기본 4)는 안내 명상을 몇 배로 돌릴지다. 소프트웨어 렌더러에서는 빨리 돌릴수록 진행 고리의 호와 머리 점이
// 서로 다른 순간에 그려져 벌어져 보이므로, 재생 화면을 문서용으로 찍을 때는 1 을 준다.
import { open } from './testlib.mjs';
import { SCENES } from '../web/src/data/scenes.js';
const theme = process.argv[2] || 'dark', dsf = +(process.argv[3] || 2);
const only = (process.argv[4] || 'onb,home,play,breath,timer,sounds,tabs,scenes,settings').split(',');
const want = (k) => only.includes(k);
const T = await open({ query: '?mockvoice=1&mocktts=' + (+process.argv[5] || 4) });
const page = T.page;
await page.setViewport({ width: 390, height: 844, deviceScaleFactor: dsf });
const shot = (n) => page.screenshot({ path: 'build/shots/look-' + theme + '-' + n + '.png' });
// 입체 달이 다 준비되고 SVG 와의 겹침 전환이 끝날 때까지 기다린다
const settle = async (n = 1) => { try { await page.waitForFunction((k) => document.querySelectorAll('.m3d.on, .scn.on').length >= k, { timeout: 20000 }, n); } catch (e) { console.log('3d not ready'); } await T.sleep(1700); };
const gl = () => page.evaluate(() => ({ err: window.__fxerr || '', on: document.querySelectorAll('.m3d.on, .scn.on').length, all: document.querySelectorAll('.m3d, .scn').length, motion: document.documentElement.getAttribute('data-motion') }));
const back = async () => { await T.tap('뒤로', { within: '.page-head' }); await T.sleep(450); };

await T.goto(); await T.waitSel('.onb'); await settle();
console.log('onb', JSON.stringify(await gl()));
if (want('onb')) await shot('01-onb');
await T.tap('시작하기'); await page.type('.onb input', '보리'); await T.sleep(700);
if (want('onb')) await shot('02-onb2');
await T.tap('다음'); await T.sleep(900);
if (want('onb')) await shot('03-onb3');
await T.tap('달숨 시작하기'); await T.waitSel('.tabbar'); await T.sleep(700);
// 앱은 화면을 떠날 때 상태를 다시 저장하므로, 다음 화면이 열리기 직전에 밝기 설정을 바꿔 둔다
await page.evaluateOnNewDocument((t) => { try { const s = JSON.parse(localStorage.getItem('dalsum.state')); if (s && !sessionStorage.getItem('themed')) { s.settings.theme = t; localStorage.setItem('dalsum.state', JSON.stringify(s)); sessionStorage.setItem('themed', '1'); } } catch (e) {} }, theme);
await T.goto(); await T.waitSel('.tabbar'); await settle();
console.log('home', JSON.stringify(await gl()), await page.evaluate(() => document.documentElement.getAttribute('data-theme')));
if (want('home')) {
  await shot('10-home');
  await page.evaluate(() => document.querySelector('.screen').scrollTo(0, 560)); await T.sleep(600); await shot('11-home-b');
  await page.evaluate(() => document.querySelector('.screen').scrollTo(0, 1400)); await T.sleep(600); await shot('12-home-c');
  await page.evaluate(() => document.querySelector('.screen').scrollTo(0, 0)); await T.sleep(300);
}
if (want('play')) {
  await T.tap('낮', { within: '.slot-tabs', exact: true }); await T.sleep(500);   // 언제 찍어도 같은 명상이 나오게
  await T.tap('시작하기', { within: '.hero' }); await T.waitSel('.sheet'); await T.sleep(800); await shot('20-sheet');
  await T.tap('시작하기', { within: '.sheet' }); await T.waitSel('.player.guided'); await settle(2); await T.sleep(600);
  console.log('player', JSON.stringify(await gl())); await shot('21-guided');
  await T.waitSel('.player.done', { ms: 90000 }); await settle(2); await T.sleep(1800); await shot('22-done');
  await T.tap('닫기', { within: '.player', exact: true }); await T.waitSel('.player', { gone: true }); await T.sleep(400);
}
if (want('breath')) {
  await T.tap('호흡', { within: '.tools' }); await T.waitSel('.page-layer'); await T.sleep(1000); await shot('30-breath-setup');
  await T.tap('시작하기', { within: '.page' }); await T.waitSel('.player.breath'); await settle(2); await T.sleep(2600); await shot('31-breath');
  await T.sleep(2400); await shot('32-breath-b');
  await T.tap('마치기', { within: '.ctl2' }); await T.waitSel('.player', { gone: true }); await T.sleep(300); await back();
}
if (want('timer')) {
  await T.tap('자유 명상', { within: '.tools' }); await T.waitSel('.page-layer'); await T.sleep(1000); await shot('40-timer-setup');
  await T.tap('시작하기', { within: '.page' }); await T.waitSel('.player.timer'); await settle(2); await shot('41-timer');
  await T.tap('마치기', { within: '.ctl2' }); await T.waitSel('.player', { gone: true }); await T.sleep(300); await back();
}
if (want('sounds')) {
  await T.tap('소리', { within: '.tools' }); await T.waitSel('.page-layer'); await T.sleep(700);
  await T.tap('비', { sel: '.sound b' }); await T.sleep(2200); await shot('50-sounds');
  await page.evaluate(() => document.querySelector('.page-body').scrollTo(0, 700)); await T.sleep(500); await shot('51-sounds-b');
  await T.tap('모두 끄기').catch(() => {}); await T.sleep(300); await back();
}
if (want('tabs')) {
  for (const [l, n] of [['둘러보기', '60-explore'], ['과정', '61-programs'], ['일기', '62-journal'], ['나', '63-me']]) {
    await T.tap(l, { within: '.tabbar', exact: true }); await T.sleep(1400); await shot(n);
    if (l === '나') { await page.evaluate(() => document.querySelector('.screen').scrollTo(0, 620)); await T.sleep(600); await shot('64-me-b'); await page.evaluate(() => document.querySelector('.screen').scrollTo(0, 0)); }
  }
}
if (want('scenes')) {   // 1.2.0 에서 생긴 화면: 풍경 감상, 달, 풍경 고르기, 나만의 호흡
  const ready = async (sel) => { try { await page.waitForFunction((s) => !!document.querySelector(s), { timeout: 40000 }, sel); } catch (e) { console.log('not ready', sel); } await T.sleep(1700); };
  // 풍경 감상 화면은 6초 동안 손대지 않으면 글자를 거둔다: 찍기 전에 글자를 다시 불러 둔다
  const wake = async () => { if (await page.$('.scenery.quiet')) { await page.mouse.click(195, 420); await T.sleep(900); } };
  await T.tap('오늘', { within: '.tabbar', exact: true }); await T.sleep(600);
  await T.tap('풍경', { within: '.tools' }); await T.waitSel('.scenery');
  for (const id of ['dawn-sea', 'moon-sea', 'day-ridge', 'rain-window', 'snow-night', 'moon-jar', 'island-dusk', 'stars']) {
    await wake(); await T.tap(SCENES.find((g) => g.id === id).name, { within: '.scenery-strip', exact: true });
    await ready('.scenery .scn.on[data-scene="' + id + '"]'); await wake(); await shot('80-scenery-' + id);
  }
  await page.waitForSelector('.scenery.quiet', { timeout: 9000 }).catch(() => {}); await T.sleep(900); await shot('81-scenery-quiet');
  await wake(); await T.tap('뒤로', { within: '.scenery-top' }); await T.waitSel('.scenery', { gone: true }); await T.sleep(500);
  await page.evaluate(() => document.querySelector('.screen').scrollTo(0, 0)); await T.sleep(300);
  await T.tap('오늘의 달', { within: '.hero' }); await T.waitSel('.moonp-hero'); await ready('.moonp-hero .m3d.on'); await shot('85-moon');
  await T.tap('바다 이름 보기', { within: '.moonp-acts' }); await T.sleep(1500); await shot('86-moon-names');
  await T.tap('바다 이름 보기', { within: '.moonp-acts' }); await T.sleep(300);
  await page.evaluate(() => document.querySelector('.cal-grid').scrollIntoView({ block: 'end' })); await T.sleep(900); await shot('87-moon-cal');
  await back();
  await T.tap('자유 명상', { within: '.tools' }); await T.wait('자유 명상', { within: '.page-head' });
  await T.tap('시작하기', { within: '.page' }); await T.waitSel('.player.timer'); await T.sleep(1500);
  await T.tap('풍경', { within: '.ctl2' }); await T.waitSel('.sheet .scene-grid'); await T.sleep(1200); await shot('88-scene-pick');
  await page.mouse.click(195, 40); await T.waitSel('.sheet-wrap', { gone: true });
  await T.tap('마치기', { within: '.ctl2' }); await T.waitSel('.player', { gone: true }); await T.sleep(300); await back();
  await T.tap('호흡', { within: '.tools' }); await T.waitSel('.page-layer'); await T.sleep(500);
  await T.tap('나만의 호흡', { within: '.page' }); await T.waitSel('.bsteps'); await T.sleep(800); await shot('89-breath-custom');
  await back();
}
if (want('settings')) {
  await T.tap('나', { within: '.tabbar', exact: true }); await T.sleep(500);
  await page.evaluate(() => document.querySelector('.screen').scrollTo(0, 99999)); await T.sleep(400);
  await T.tap('설정', { within: '.menu' }); await T.waitSel('.page-layer'); await T.sleep(1000); await shot('70-settings');
  await back();
  await T.tap('배지', { within: '.menu' }); await T.waitSel('.page-layer'); await T.sleep(1200); await shot('71-badges');
}
console.log('errors', T.errors.length, T.errors.slice(0, 5).join(' | ').slice(0, 600));
await T.close();
