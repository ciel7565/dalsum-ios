// 가벼움 재기: 꾸러미 크기, 앱을 다시 열 때 받는 파일과 걸리는 시간, 메모리를 잰다.
//   쓰는 법: node tools/perf.mjs [폴더 …]        (기본: dist/www)
//   예)      node tools/perf.mjs ../old/pwa dist/www     ← 두 판을 나란히 비교
//
// 느린 폰을 흉내 내려고 CPU를 4배 느리게 걸고, 파일은 매번 새로 읽게 한다(앱을 처음 켤 때와 비슷하다).
// 시간은 다섯 번 재서 가운데 값을 적는다.
// 여기서 재는 것은 "얼마나 받고, 풀고, 실행하느냐"이다. 그림을 그리는 속도(프레임)는 재지 않는다.
// 시험용 Chrome 은 그래픽을 소프트웨어로 그리기 때문에 폰의 그래픽 칩과 사정이 전혀 다르다.
import { statSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { open } from './testlib.mjs';

const dirs = process.argv.slice(2); if (!dirs.length) dirs.push('dist/www');
const RUNS = 5, SLOW = 4;
const size = (d) => readdirSync(d, { withFileTypes: true }).reduce((s, e) => s + (e.isDirectory() ? size(join(d, e.name)) : statSync(join(d, e.name)).size), 0);
const med = (a) => a.slice().sort((x, y) => x - y)[a.length >> 1];
const kb = (n) => Math.round(n / 1024) + ' KB', mb = (n) => (n / 1048576).toFixed(1) + ' MB';
const rows = [];

for (const dir of dirs) {
  const T = await open({ dir, query: '' }); const { page } = T;
  const cdp = await page.createCDPSession();
  await cdp.send('Network.enable'); await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
  let reqs = 0, bytes = 0; const kinds = {};
  cdp.on('Network.responseReceived', (e) => { kinds[e.requestId] = e.type; });
  cdp.on('Network.loadingFinished', (e) => { reqs++; bytes += e.encodedDataLength; });

  // 오늘 화면(아래 탭 줄)이 처음 나타난 때를 화면 안에서 직접 적어 둔다
  await page.evaluateOnNewDocument(() => { const ob = new MutationObserver(() => { if (document.querySelector('.tabbar')) { window.__tHome = performance.now(); ob.disconnect(); } }); ob.observe(document, { childList: true, subtree: true }); });
  // 처음 한 번은 첫 만남을 지나 오늘 화면까지 간다(재지 않는다)
  await T.goto(); await T.waitSel('.onb'); await T.tap('시작하기'); await page.type('.onb input', '보리'); await T.tap('다음'); await T.tap('달숨 시작하기'); await T.waitSel('.tabbar'); await T.sleep(2000);

  // ① 다시 열기: 쓰던 사람이 앱을 켜서 오늘 화면이 뜰 때까지
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: SLOW });
  const ms = [], rq = [], by = [], fp = [];
  for (let i = 0; i < RUNS; i++) {
    reqs = 0; bytes = 0;
    await page.reload({ waitUntil: 'domcontentloaded' }); await page.waitForSelector('.tabbar');
    ms.push(await page.evaluate(() => window.__tHome)); await T.sleep(3000);   // 뒤따라 오는 그림까지 기다렸다가 센다
    fp.push(await page.evaluate(() => (performance.getEntriesByType('paint').find((e) => e.name === 'first-contentful-paint') || { startTime: 0 }).startTime));
    rq.push(reqs); by.push(bytes);
  }
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });

  // ② 메모리: 오늘 화면에서 스크립트가 쥐고 있는 양(쓰레기를 치운 뒤)
  await cdp.send('HeapProfiler.collectGarbage'); const heap = (await page.metrics()).JSHeapUsedSize;

  // ③ 둘러보기 목록에 뜬 그림을 화면에 올리려고 풀었을 때의 크기(가로×세로×4바이트, 같은 파일은 한 번만)
  await T.tap('둘러보기', { within: '.tabbar', exact: true }); await T.sleep(2500);
  const pics = await page.evaluate(() => { const m = new Map(); for (const im of document.images) if (im.complete && im.naturalWidth) m.set(im.currentSrc, im.naturalWidth * im.naturalHeight * 4); return { n: m.size, bytes: Array.from(m.values()).reduce((a, b) => a + b, 0) }; });
  const gl = await page.evaluate(() => document.querySelectorAll('canvas').length);

  rows.push({ dir, pkg: size(dir), ms: med(ms), all: ms.map(Math.round).join(' '), fcp: med(fp), reqs: med(rq), bytes: med(by), heap, pics, gl, errors: T.errors.length });
  await T.close();
}

const line = (name, f) => console.log(name.padEnd(34) + rows.map((r) => String(f(r)).padStart(26)).join(''));
line('', (r) => r.dir.split('/').slice(-2).join('/'));
line('꾸러미(웹 파일 전체)', (r) => kb(r.pkg));
line('다시 열 때 받는 파일', (r) => r.reqs + '개 · ' + kb(r.bytes));
line('첫 그림이 보일 때까지', (r) => Math.round(r.fcp) + ' ms');
line('오늘 화면이 뜰 때까지', (r) => Math.round(r.ms) + ' ms');
if (process.env.PERF_ALL) line('  (' + RUNS + '번 잰 값)', (r) => r.all);
line('스크립트 메모리', (r) => mb(r.heap));
line('둘러보기 그림을 풀었을 때', (r) => r.pics.n + '장 · ' + mb(r.pics.bytes));
line('콘솔 오류', (r) => r.errors);
