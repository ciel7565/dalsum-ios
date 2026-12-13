// 달숨 플러스 점검(화면): 판매를 켠 시험용 빌드에서 잠금 → 틀린 코드 → 맞는 코드 → 다시 열기 → 지우기,
// 그리고 기본 빌드(판매 꺼짐)에서는 잠금이 없고 연수 흐름 그림이 단계를 따라가는지 본다.
// 시험용 열쇠와 설정 파일은 기기의 임시 폴더에만 만든다. 결제 페이지 링크는 누르지 않는다(주소와 속성만 본다).
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { createPublicKey } from 'node:crypto';
import { open, suite } from './testlib.mjs';

const node = process.execPath;
const tmp = mkdtempSync(join(tmpdir(), 'dalsum-plus-ui-'));
const lic = (...a) => execFileSync(node, ['tools/license.mjs', ...a], { encoding: 'utf8' });
const pair = (name) => { const d = join(tmp, name); mkdirSync(d); lic('keygen', '--out', d); const key = join(d, 'private.pem'); return { key, pub: createPublicKey(readFileSync(key)).export({ format: 'jwk' }).x }; };
const issue = (k, ...a) => { const m = /DS1\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/.exec(lic('issue', '--key', k.key, ...a)); if (!m) throw new Error('코드를 만들지 못했다'); return m[0]; };
const mine = pair('mine'), other = pair('other');
const good = issue(mine, '--days', '30', '--note', 'ui-test'), wrong = issue(other, '--days', '30');

const cfg = join(tmp, 'plus.config.js');
writeFileSync(cfg, 'export default ' + JSON.stringify({
  enabled: true, publicKey: mine.pub,
  plans: [{ id: 'lifetime', name: '평생 이용', price: '₩9,900', note: '한 번 결제하면 계속 쓸 수 있어요', url: 'https://example.com/buy' }, { id: 'yearly', name: '1년 이용', price: '', note: '', url: '' }],
  benefits: ['연수 명상처럼 길고 깊은 플러스 명상'], premium: { sessions: ['x-yeonsu'] },
  seller: { name: '시험 판매자', contact: 'help@example.com', terms: 'https://example.com/terms', termsLabel: '이용 조건' },
}, null, 2) + ';\n');
const out = 'build/plus-test/t' + Date.now();
execFileSync(node, ['tools/build.mjs', out], { env: { ...process.env, PLUS_CONFIG: cfg }, stdio: 'pipe' });

const must = (ok, msg) => { if (!ok) throw new Error(msg); };
const S = suite();
let T, page;
const use = async (dir) => { T = await open({ dir }); page = T.page; };
S.recover = async () => { await T.shot('fail-plus-ui-' + S.res.length); await T.goto(); await T.sleep(600); };
const home = async () => { await T.goto(); await T.waitSel('.tabbar'); };
const onboard = async () => { await T.goto(); await T.waitSel('.onb'); await T.tap('시작하기'); await page.type('.onb input', '보리'); await T.tap('다음'); await T.tap('달숨 시작하기'); await T.waitSel('.tabbar'); };
const findYeonsu = async () => {
  await T.tap('둘러보기', { within: '.tabbar', exact: true });
  if (await page.$eval('.search input', (i) => i.value.length > 0)) await T.tap('지우기', { within: '.search', exact: true });
  await page.type('.search input', '연수 명상'); await T.sleep(400);
};
const openYeonsu = async () => { await T.tap('연수 명상', { sel: '.srow' }); await T.waitSel('.sheet'); };
const startShort = async () => { await T.tap('짧게', { within: '.sheet' }); await T.tap('시작하기', { within: '.sheet' }); };
const showPlus = async () => { await page.evaluate(() => window.dispatchEvent(new CustomEvent('ds-plus', { detail: '' }))); await T.waitSel('.plus'); await T.sleep(500); };
const text = (sel) => page.$eval(sel, (e) => e.textContent);
const tags = () => page.$$eval('.srow .tag-plus', (e) => e.length);
const tryCode = async (code) => {
  await page.focus('#plus-code'); await page.keyboard.down('Control'); await page.keyboard.press('KeyA'); await page.keyboard.up('Control'); await page.keyboard.press('Backspace');
  await page.type('#plus-code', code); await page.click('.plus-buy button.btn'); await T.sleep(300);
};
const saved = async () => { await T.sleep(700); return ((await T.state()).settings || {}).plusCode || ''; };

await use(out);
await S.step('판매를 켠 빌드: 첫 만남 · 설정의 플러스 줄', async () => {
  await onboard();
  await T.tap('나', { within: '.tabbar', exact: true });
  await T.tap('설정', { within: '.menu' }); await T.wait('설정', { within: '.page-head' });
  const body = await text('body');
  must(body.includes('달숨 플러스') && body.includes('이용 코드 넣기'), '설정에 플러스 줄이 없다');
  await home();
});
await S.step('잠긴 명상: 표시가 붙고, 시작하면 플러스 화면이 뜬다', async () => {
  await findYeonsu();
  must((await tags()) > 0, '플러스 표시가 없다');
  await openYeonsu(); await startShort();
  await T.waitSel('.plus'); await T.sleep(500);
  must(!(await page.$('.player.guided')), '잠긴 명상이 시작됐다');
  must((await text('.plus')).includes('이 명상은 달숨 플러스에 들어 있어요'), '잠금 안내가 없다');
  const a = await page.$$eval('.plus-plan a.btn', (l) => l.map((x) => [x.getAttribute('href'), x.target, x.rel]));
  must(a.length === 1 && a[0][0] === 'https://example.com/buy' && a[0][1] === '_blank' && /noopener/.test(a[0][2]), '구매 링크가 다르다: ' + JSON.stringify(a));
  must(await page.$eval('.plus-buy button.btn', (b) => b.disabled), '빈 코드인데 확인 버튼이 눌린다');
  await T.shot('62-plus-locked');
});
await S.step('틀린 코드는 받지 않는다', async () => {
  await tryCode('hello'); must((await text('.plus-err')).includes('코드 모양이 맞지 않아요'), '모양이 틀린 코드 안내가 없다');
  await tryCode(wrong); must((await text('.plus-err')).includes('이 앱에서 쓸 수 있는 코드가 아니에요'), '다른 열쇠로 만든 코드를 받았다');
  must((await saved()) === '', '틀린 코드가 저장됐다');
});
await S.step('맞는 코드: 열리고, 다시 열어도 남고, 명상이 시작된다', async () => {
  await tryCode(good); await T.waitSel('.plus-on');
  must((await text('.plus-on')).includes('달숨 플러스를 쓰고 있어요'), '열림 표시가 없다');
  must((await saved()) === good, '코드가 저장되지 않았다');
  await T.shot('63-plus-on');
  await home();
  must((await saved()) === good, '다시 열자 코드가 사라졌다');
  await findYeonsu(); must((await tags()) === 0, '열었는데 플러스 표시가 남았다');
  await openYeonsu(); await startShort();
  await T.waitSel('.player.guided'); await page.waitForSelector('.yflow', { timeout: 20000 });
  await home();
});
await S.step('코드 지우기: 다시 잠긴다', async () => {
  await showPlus(); await page.click('.plus-on .plus-link'); await T.waitSel('.plus-buy');
  must((await saved()) === '', '코드가 지워지지 않았다');
  await home(); await findYeonsu();
  must((await tags()) > 0, '지운 뒤에 플러스 표시가 없다');
});
const errsA = T.errors.slice(); await T.close();

await use('dist/www');
await S.step('기본 빌드(판매 꺼짐): 준비 중이라고만 나오고 잠금이 없다', async () => {
  await onboard(); await showPlus();
  must((await text('.plus')).includes('아직 판매를 시작하지 않았어요') && !(await page.$('.plus-buy')) && !(await page.$('#plus-code')), '판매가 꺼져 있는데 구매 화면이 나온다');
  await home(); await findYeonsu();
  must((await tags()) === 0, '판매가 꺼져 있는데 플러스 표시가 붙었다');
});
await S.step('연수 명상: 바로 시작되고 흐름 그림이 단계를 따라간다', async () => {
  await openYeonsu(); await startShort();
  await T.waitSel('.player.guided');
  await page.waitForSelector('.yflow', { timeout: 20000 });
  const first = await page.$eval('.yflow', (e) => e.className);
  await T.shot('60-yeonsu-flow-start');
  await page.waitForFunction(() => /st-(head|torso|inside|legs)/.test((document.querySelector('.yflow.flow') || {}).className || ''), { timeout: 120000 });
  await T.shot('61-yeonsu-flow-body');
  must(/yflow st-/.test(first) && (await text('.yflow-name')).length > 1, '흐름 그림에 단계 이름이 없다: ' + first);
});
const ok = S.done(errsA.concat(T.errors)); await T.close(); process.exit(ok ? 0 : 1);
