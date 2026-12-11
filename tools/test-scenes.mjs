// 풍경 점검: 풍경 감상 화면의 열두 풍경이 모두 (셰이더 오류 없이) 그려지는지, 달 화면과 달 달력,
// 명상 화면 뒤의 풍경과 풍경 고르기, 나만의 호흡, 새 명상을 본다.
// NOGL=1 로 돌리면 WebGL 이 없는 기기 흉내를 낸다: 이때 풍경은 멈춘 그림으로 남아야 한다.
import { open, suite, drawn } from './testlib.mjs';
import { SCENES } from '../web/src/data/scenes.js';
const GL = !process.env.NOGL;
const T = await open(); const S = suite(); const page = T.page;
// 브라우저에서는 기울기 허락을 구하지 않아야 한다(iOS 사파리라면 허락 창이 뜬다): 몇 번 구했는지 센다
await page.evaluateOnNewDocument(() => { window.__ask = 0; const O = window.DeviceOrientationEvent; if (O && typeof O.requestPermission === 'function') { const f = O.requestPermission.bind(O); O.requestPermission = () => { window.__ask++; return f(); }; } });
S.recover = async () => { await T.shot('fail-scenes-' + S.res.length); await T.goto(); await T.sleep(700); };
const fxerr = () => page.evaluate(() => window.__fxerr || '');
const text = (sel) => page.evaluate((s) => { const e = document.querySelector(s); return e ? e.textContent.trim() : null; }, sel);
const count = (sel) => page.evaluate((s) => document.querySelectorAll(s).length, sel);
const photoW = (sel) => page.evaluate((s) => { const im = document.querySelector(s + ' .photo.ok img'); return im ? im.naturalWidth : 0; }, sel);
const back = async () => { await T.tap('뒤로', { within: '.page-head' }); await T.waitSel('.page-layer', { gone: true }); };
const home = async () => { await T.tap('오늘', { within: '.tabbar', exact: true }); await T.sleep(400); };
const openSettings = async () => { await home(); await T.tap('설정', { within: '.top-actions', exact: true }); await T.waitSel('.page-layer'); await T.sleep(400); };
const closeSheet = async () => { await page.mouse.click(195, 40); await T.waitSel('.sheet-wrap', { gone: true }); };
// 풍경 감상 화면은 6초 동안 손대지 않으면 글자를 거둔다: 누르기 전에 글자를 다시 불러 둔다
const awake = async () => { if (await page.$('.scenery.quiet')) { await page.mouse.click(195, 420); await T.sleep(900); } };
const sceneDrawn = async (sel, id) => {
  if (GL) {
    await T.waitSel(sel + '.on', { ms: 40000 });
    const e = await fxerr(); S.check(!e, id + ' 셰이더 오류: ' + e);
    const d = await drawn(page, sel + ' .scn-c'); S.check(d.lit >= 900 && d.lum >= 2, id + ' 풍경 캔버스가 비어 있다 ' + JSON.stringify(d));
  } else {
    await T.waitSel(sel + ' .photo.ok', { ms: 15000 });
    S.check(!(await page.$('.scn.on')), id + ' WebGL 없이 캔버스가 켜졌다');
    // 캔버스 자리는 남아 있어도 된다. 다만 비어 있는 캔버스가 멈춘 그림을 가리면 안 된다
    const op = await page.evaluate(() => Array.from(document.querySelectorAll('.scn-c')).map((c) => +getComputedStyle(c).opacity));
    S.check(op.every((v) => v === 0), id + ' WebGL 없이 빈 캔버스가 그림을 가린다 ' + JSON.stringify(op));
    const w = await photoW(sel); S.check(w >= 700, id + ' 멈춘 그림이 보이지 않는다 ' + w);
  }
};

await S.step('첫 만남', async () => {
  await T.goto(); await T.waitSel('.onb');
  await T.tap('시작하기'); await page.type('.onb input', '보리'); await T.tap('다음'); await T.tap('달숨 시작하기'); await T.waitSel('.tabbar'); await T.sleep(400);
});

await S.step('오늘 화면: 아침·낮·밤마다 다른 풍경', async () => {
  const seen = [];
  for (const slot of ['아침', '낮', '밤']) {
    await T.tap(slot, { within: '.slot-tabs', exact: true }); await T.sleep(500);
    seen.push(await page.evaluate(() => { const e = document.querySelector('.hero .scn'); return e ? e.getAttribute('data-scene') : ''; }));
  }
  S.check(new Set(seen).size === 3 && seen.every((id) => SCENES.some((g) => g.id === id)), '시간대마다 풍경이 다르지 않다 ' + seen.join(','));
  await T.tap('낮', { within: '.slot-tabs', exact: true });
});

await S.step('풍경 감상: 열두 풍경이 모두 그려진다', async () => {
  await T.tap('풍경', { within: '.tools' }); await T.waitSel('.scenery');
  S.check((await count('.sc-thumb')) === SCENES.length && SCENES.length === 12, '풍경 열두 개가 아니다 ' + (await count('.sc-thumb')));
  for (const g of SCENES) {
    await awake();
    await T.tap(g.name, { within: '.scenery-strip', exact: true });
    const sel = '.scenery-scn[data-scene="' + g.id + '"]';
    await T.waitSel(sel);
    S.check((await text('.scenery-title h1')) === g.name, g.id + ' 제목이 다르다');
    await sceneDrawn(sel, g.id);
  }
});

await S.step('풍경 감상: 글자 숨기기 · 소리 · 잠들면 끄기 · 명상 배경으로', async () => {
  await awake();
  await page.mouse.click(195, 420); await T.sleep(300);
  S.check(!!(await page.$('.scenery.quiet')), '화면을 눌러도 글자가 사라지지 않는다');
  await page.mouse.click(195, 420); await T.sleep(900);
  S.check(!(await page.$('.scenery.quiet')), '다시 눌러도 글자가 돌아오지 않는다');
  await T.tap('소리 켜기', { within: '.scenery-acts' }); await T.wait('소리 끄기', { within: '.scenery-acts' });
  await T.tap('잠들면 끄기', { within: '.scenery-acts' }); await T.wait('15분 뒤 꺼짐', { within: '.scenery-acts' });
  await T.tap('15분 뒤 꺼짐', { within: '.scenery-acts' }); await T.wait('30분 뒤 꺼짐', { within: '.scenery-acts' });
  S.check(!(await page.evaluate(() => { const m = document.querySelector('.mini'); return !!m && getComputedStyle(m).display !== 'none'; })), '풍경 감상 중에 작은 재생 막대가 겹쳐 보인다');
  await T.shot('s1-scenery');
  await T.tap('비 오는 창', { within: '.scenery-strip', exact: true }); await T.sleep(500);
  S.check(await T.has('소리 끄기', '.scenery-acts'), '풍경을 바꾸면 소리가 꺼진다');
  await T.tap('소리 끄기', { within: '.scenery-acts' }); await T.wait('소리 켜기', { within: '.scenery-acts' });
  await T.tap('명상 배경으로', { within: '.scenery-acts' });
  S.check((await T.state()).settings.playerScene === 'rain-window', '명상 배경으로 저장되지 않았다');
  await awake(); await T.tap('명상 배경으로', { within: '.scenery-acts' });
  S.check((await T.state()).settings.playerScene === 'auto', '명상 배경을 되돌리지 못한다');
  await awake(); await T.tap('뒤로', { within: '.scenery-top' }); await T.waitSel('.scenery', { gone: true });
});

await S.step('달: 지금의 달 · 다가오는 달 · 달 달력 · 바다 이름', async () => {
  await T.tap('오늘의 달', { within: '.hero' }); await T.waitSel('.moonp-hero');
  const name = await text('.moonp-hero h2'); S.check(!!name && name.length >= 2, '달 이름이 없다');
  const sub = await text('.moonp-sub'); S.check(/^밝기 \d+% · 월령 \d+\.\d일$/.test(sub || ''), '밝기·월령 표시가 이상하다: ' + sub);
  S.check((await text('.moonp-when')) === '지금', "처음에는 '지금'의 달이어야 한다");
  const rows = await page.$$eval('.card.list.moon-cal .row b', (els) => els.map((e) => e.textContent));
  S.check(rows.length === 4 && new Set(rows).size === 4, '다가오는 달이 네 가지가 아니다: ' + rows.join(','));
  const now = new Date(), dim = (y, m) => new Date(y, m + 1, 0).getDate();
  S.check((await count('.moon-d')) === dim(now.getFullYear(), now.getMonth()), '달력의 날 수가 다르다');
  const dots = await count('.moon-dot'); S.check(dots >= 3 && dots <= 5, '삭·상현·보름·하현 표시 수가 이상하다: ' + dots);
  const day = now.getDate() === 15 ? 16 : 15;
  await T.tap(day + '일', { within: '.cal-grid' });
  S.check((await count('.moon-d.sel')) === 1 && ((await text('.moonp-when')) || '').includes(day + '일') && ((await text('.moonp-when')) || '').includes('밤 9시'), '고른 날의 달로 바뀌지 않는다: ' + (await text('.moonp-when')));
  await T.tap('지금으로', { within: '.moonp-acts' });
  S.check((await text('.moonp-when')) === '지금' && (await count('.moon-d.sel')) === 0, '지금으로 돌아오지 않는다');
  const nx = new Date(now.getFullYear(), now.getMonth() + 1, 1);
  await T.tap('다음 달', { within: '.cal-head', exact: true }); await T.sleep(200);
  S.check((await text('.cal-head b')) === nx.getFullYear() + '년 ' + (nx.getMonth() + 1) + '월' && (await count('.moon-d')) === dim(nx.getFullYear(), nx.getMonth()), '다음 달로 넘어가지 않는다: ' + (await text('.cal-head b')));
  await T.tap('이전 달', { within: '.cal-head', exact: true });
  await T.tap('바다 이름 보기', { within: '.moonp-acts' });
  S.check((await count('.moonp-mark')) === 9 && (await count('.moonp-legend li')) === 9 && (await text('.moonp-hero h2')) === '달의 바다', '달의 바다 아홉 곳이 나오지 않는다');
  if (GL) await T.waitSel('.moonp-disc .m3d.on', { ms: 40000 });
  await T.sleep(1500); await T.shot('s2-moon-names');
  await T.tap('바다 이름 보기', { within: '.moonp-acts' });
  S.check((await count('.moonp-mark')) === 0, '바다 이름이 닫히지 않는다');
  if (GL) {
    await T.waitSel('.moonp-disc .m3d.on', { ms: 40000 });
    const d = await drawn(page, '.moonp-disc .m3d-c'); S.check(d.lit >= 30, '달이 그려지지 않는다 ' + JSON.stringify(d));
    const e = await fxerr(); S.check(!e, '달 셰이더 오류: ' + e);
  }
  await T.sleep(1500); await T.shot('s2-moon');
  await back();
});

await S.step('명상 화면 뒤의 풍경 · 풍경 고르기', async () => {
  await T.tap('자유 명상', { within: '.tools' }); await T.wait('자유 명상', { within: '.page-head' });
  await T.tap('시작하기', { within: '.page' }); await T.waitSel('.player.timer');
  S.check(!!(await page.$('.player.timer.has-scn .player-scn[data-scene]')), '자유 명상 뒤에 풍경이 없다');
  await sceneDrawn('.player .player-scn', '자유 명상');
  const rgb = await page.evaluate(() => (getComputedStyle(document.querySelector('.player .stage-num')).color.match(/\d+/g) || []).slice(0, 3).map(Number));
  S.check(rgb.length === 3 && rgb.every((v) => v > 200), '풍경 위의 남은 시간 글자가 밝지 않다 ' + rgb);
  await T.shot('s3-player-scene');
  await T.tap('풍경', { within: '.ctl2' }); await T.waitSel('.sheet .scene-grid');
  S.check((await count('.sheet .scene-tile')) === SCENES.length + 2, '고를 수 있는 풍경 수가 다르다');
  await T.sleep(500); await T.shot('s3-scene-sheet');
  await T.tap('달만', { within: '.scene-grid', exact: true }); await T.sleep(300);
  S.check(!(await page.$('.player.has-scn')) && !!(await page.$('.player .orb .m3d')), "'달만'을 골랐는데 달 하나만 남지 않는다");
  S.check((await T.state()).settings.playerScene === 'moon', "'달만'이 저장되지 않았다");
  await T.tap('모래 결', { within: '.scene-grid', exact: true }); await T.waitSel('.player .player-scn[data-scene="sand"]');
  await T.tap('어울리게', { within: '.scene-grid', exact: true });
  S.check((await T.state()).settings.playerScene === 'auto', "'어울리게'로 돌아가지 않는다");
  await closeSheet();
  await T.tap('마치기', { within: '.ctl2' }); await T.waitSel('.player', { gone: true });
  await back();
});

await S.step('새 명상 세 편 · 명상에 맞는 풍경', async () => {
  await T.tap('둘러보기', { within: '.tabbar', exact: true });
  await T.tap('새로 나온', { within: '.filters', exact: true }); await T.sleep(300);
  const titles = await page.$$eval('.srow', (els) => els.filter((e) => e.getBoundingClientRect().width > 0).map((e) => e.innerText));
  S.check(titles.length === 3 && ['새벽 바다 앞에서', '안개 능선을 바라보며', '달항아리처럼'].every((t) => titles.some((x) => x.includes(t))), '새로 나온 명상이 세 편이 아니다: ' + titles.length);
  await T.tap('달항아리처럼', { within: '.screen' }); await T.waitSel('.sheet');
  await T.tap('시작하기', { within: '.sheet' }); await T.waitSel('.player.guided');
  S.check(!!(await page.$('.player-scn[data-scene="moon-jar"]')), '달항아리 명상에 달항아리 풍경이 깔리지 않는다');
  await T.sleep(900); await T.shot('s4-guided-scene');
  await T.waitSel('.player.done', { ms: 40000 });
  await T.tap('닫기', { within: '.player', exact: true }); await T.waitSel('.player', { gone: true });
  await T.tap('전체', { within: '.filters', exact: true });
});

await S.step('설정에서 명상 화면 풍경 고르기', async () => {
  await openSettings();
  await T.tap('명상 화면 풍경', { within: '.page' }); await T.waitSel('.sheet .scene-grid');
  await T.tap('달빛 바다', { within: '.scene-grid', exact: true });
  S.check((await T.state()).settings.playerScene === 'moon-sea', '고른 풍경이 저장되지 않았다');
  await closeSheet();
  S.check(await T.has('달빛 바다', '.page'), '설정 줄에 고른 풍경 이름이 나오지 않는다');
  await T.tap('명상 화면 풍경', { within: '.page' }); await T.waitSel('.sheet .scene-grid');
  await T.tap('어울리게', { within: '.scene-grid', exact: true }); await T.sleep(200);
  await closeSheet(); await back();
});

await S.step('나만의 호흡: 박자를 정하고 시작한다', async () => {
  await T.tap('호흡', { within: '.tools' }); await T.waitSel('.page-layer');
  await T.tap('나만의 호흡', { within: '.page' }); await T.waitSel('.bsteps');
  S.check((await count('.bstep')) === 4, '박자 네 줄이 아니다');
  S.check(await page.evaluate(() => document.querySelector('.bstep button[aria-label="내쉰 뒤 멈추기 줄이기"]').disabled), '0초인 멈춤을 더 줄일 수 있다');
  await T.tap('들이쉬기 늘리기', { within: '.bsteps', exact: true });
  await T.tap('들이쉰 뒤 멈추기 늘리기', { within: '.bsteps', exact: true });
  await T.tap('들이쉰 뒤 멈추기 늘리기', { within: '.bsteps', exact: true });
  S.check(await T.has('5 · 2 · 6 · 0', '.page'), '정한 박자가 보이지 않는다');
  await T.shot('s5-breath-custom');
  await T.tap('시작하기', { within: '.page' }); await T.waitSel('.player.breath');
  S.check(await T.has('나만의 호흡', '.player'), '재생 화면에 나만의 호흡이 아니다');
  const st = await T.state();
  S.check(st.settings.breathId === 'custom' && JSON.stringify(st.settings.breathCustom) === '[5,2,6,0]', '박자가 저장되지 않았다 ' + st.settings.breathId + ' ' + JSON.stringify(st.settings.breathCustom));
  S.check(!!(await page.$('.player.breath.has-scn .player-scn[data-scene="ripple"]')), '호흡 뒤에 물결 풍경이 없다');
  await T.wait('들이쉬기', { within: '.player', ms: 15000 });
  await T.sleep(1200); await T.shot('s5-breath-player');
  await T.tap('마치기', { within: '.ctl2' }); await T.waitSel('.player', { gone: true }); await back();
});

await S.step('기울이기 안내: 기울기 값이 실제로 들어온 뒤에만 나온다', async () => {
  await home(); await T.tap('풍경', { within: '.tools' }); await T.waitSel('.scenery');
  if (GL) await T.waitSel('.scenery-scn.on', { ms: 40000 }); else await T.sleep(700);
  await awake();
  S.check(!(await T.has('기울이면', '.scenery')), '기울기 값이 오기도 전에 기울이기 안내가 나왔다');
  await page.evaluate(() => { for (const g of [2, 8, 14]) window.dispatchEvent(new DeviceOrientationEvent('deviceorientation', { alpha: 0, beta: 35, gamma: g })); });
  await T.sleep(400); await awake();
  S.check((await T.has('기울이면', '.scenery')) === GL, GL ? '기울기 값이 들어왔는데 기울이기 안내가 없다' : 'WebGL 이 없어 풍경이 멈춰 있는데 기울이기 안내가 나왔다');
  S.check((await page.evaluate(() => window.__ask)) === 0, '브라우저에서 기울기 허락을 구했다');
  await awake(); await T.tap('뒤로', { within: '.scenery-top' }); await T.waitSel('.scenery', { gone: true });
});

await S.step('가볍게: 풍경이 멈춘 그림으로 남는다', async () => {
  await openSettings(); await T.tap('가볍게', { within: '.page' }); await back();
  await T.tap('풍경', { within: '.tools' }); await T.waitSel('.scenery'); await T.sleep(600);
  S.check(!(await page.$('.scn-c')), '가볍게인데 풍경 캔버스가 있다');
  await T.waitSel('.scenery-scn .photo.ok', { ms: 15000 });
  S.check((await photoW('.scenery-scn')) >= 700, '멈춘 풍경 그림이 보이지 않는다');
  S.check(!(await T.has('기울이면', '.scenery')), '가볍게인데 기울이기 안내가 나온다');
  await T.shot('s6-scenery-calm');
  await awake(); await T.tap('뒤로', { within: '.scenery-top' }); await T.waitSel('.scenery', { gone: true });
  await openSettings(); await T.tap('풍부하게', { within: '.page' }); await back();
});

const ok = S.done(T.errors);
await T.close();
process.exit(ok ? 0 : 1);
