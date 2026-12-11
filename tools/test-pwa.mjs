// 웹으로 설치했을 때(PWA) 점검: 서비스 워커가 앱 파일을 기기에 보관하고, 인터넷이 끊겨도 다시 열리는지 본다.
// 앱은 https 주소에서만 서비스 워커를 켠다. 시험 주소는 http://127.0.0.1 이라 여기서는 sw.js 를 직접 등록해 확인한다.
import { open, suite } from './testlib.mjs';

const T = await open({ query: '' }); const S = suite();
const page = T.page;
const FILES = ['/', '/index.html', '/app.js', '/app.css', '/manifest.webmanifest', '/fonts/DalsumGothic.woff2', '/fonts/GowunBatang-Regular.woff2', '/fonts/CormorantGaramond-Medium.woff2', '/icons/icon-192.png', '/icons/icon-512.png'];

await S.step('앱이 스스로 켜지는 않는다(http 주소)', async () => {
  await T.goto(); await T.waitSel('.onb'); await T.sleep(400);
  S.check((await page.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).length)) === 0, 'http 주소인데 서비스 워커가 등록됐다');
});

await S.step('서비스 워커가 설치되고 앱 파일을 보관한다', async () => {
  const info = await page.evaluate(async () => {
    const reg = await navigator.serviceWorker.register('sw.js');
    const sw = reg.installing || reg.waiting || reg.active;
    if (sw.state !== 'activated') await new Promise((ok, no) => { sw.addEventListener('statechange', () => { if (sw.state === 'activated') ok(); else if (sw.state === 'redundant') no(new Error('설치 실패')); }); });
    const names = await caches.keys();
    const keys = names.length ? (await (await caches.open(names[0])).keys()).map((r) => new URL(r.url).pathname) : [];
    return { names, keys };
  });
  S.check(info.names.length === 1 && /^dalsum-\d+\.\d+\.\d+-[0-9a-f]{10}$/.test(info.names[0]), '보관함 이름이 다르다: ' + info.names.join(','));
  for (const f of FILES) S.check(info.keys.includes(f), '보관되지 않았다: ' + f);
});

await S.step('인터넷이 끊겨도 다시 열리고 눌린다', async () => {
  await page.setOfflineMode(true);
  await page.reload({ waitUntil: 'load' }); await T.waitSel('.onb');
  S.check(await page.evaluate(() => !!navigator.serviceWorker.controller), '서비스 워커가 화면을 맡지 않았다');
  const fonts = await page.evaluate(async () => {
    for (const f of ['16px "Dalsum Gothic"', '20px "Gowun Batang"', '500 20px "Cormorant Garamond"']) { try { await document.fonts.load(f, '달숨'); } catch (e) {} }
    return Array.from(document.fonts).map((f) => f.family.replace(/["']/g, '') + ':' + f.status);
  });
  S.check(fonts.includes('Dalsum Gothic:loaded') && fonts.includes('Gowun Batang:loaded') && fonts.includes('Cormorant Garamond:loaded'), '서체를 불러오지 못했다: ' + fonts.join(', '));
  await T.tap('시작하기'); await T.waitSel('.onb input');
  await page.setOfflineMode(false);
});

const ok = S.done(T.errors);
await T.close();
process.exit(ok ? 0 : 1);
