// 번역 점검: 언어마다 첫 화면부터 탭을 돌며, 화면(글과 aria-label·title·placeholder·alt)에 한글이 남아 있는지 센다.
//   node tools/test-i18n.mjs            # 번역 꾸러미가 있는 모든 언어
//   node tools/test-i18n.mjs en ja      # 고른 언어만
//   LIST=1 node tools/test-i18n.mjs en  # 남은 한글 문구를 모두 찍는다
// translate="no" 로 표시한 곳(사용자가 쓴 글, 한국어 안내 자막, 언어 이름)은 세지 않는다.
import { readdirSync } from 'node:fs';
import { open } from './testlib.mjs';

const all = readdirSync('web/i18n').map((f) => f.replace('.js', '')).filter((f) => f !== 'keys' && !f.startsWith('script-'));
const langs = process.argv.slice(2).length ? process.argv.slice(2) : all;
const LIST = !!process.env.LIST;
const leftover = () => {
  const out = new Set(); const skip = (el) => el.closest('[translate="no"],script,style,textarea,noscript');
  const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); let n;
  while ((n = w.nextNode())) { const p = n.parentElement; if (!p || skip(p)) continue; const t = n.data.trim(); if (/[가-힣]/.test(t)) out.add(t); }
  for (const el of document.querySelectorAll('[aria-label],[title],[placeholder],[alt]')) {
    if (skip(el)) continue;
    for (const a of ['aria-label', 'title', 'placeholder', 'alt']) { const v = el.getAttribute(a); if (v && /[가-힣]/.test(v)) out.add('@' + v); }
  }
  return [...out];
};
let bad = 0;
for (const code of langs) {
  const T = await open({ lang: code });
  const { page } = T;
  const seen = new Map(); const errs = [];
  const look = async (where) => { await T.sleep(500); for (const s of await page.evaluate(leftover)) if (!seen.has(s)) seen.set(s, where); };
  try {
    await T.goto(); await T.sleep(900);
    const got = await page.evaluate(() => document.documentElement.lang);
    if (got !== code) errs.push('화면 언어가 ' + got + ' 이다');
    if (!(await page.$('.onb .lang-btn'))) errs.push('첫 화면에 언어 버튼이 없다');
    await look('첫 화면 1');
    for (const n of [2, 3]) { await page.click('.onb .btn.moon'); await look('첫 화면 ' + n); }
    await page.click('.onb .btn.moon'); await T.sleep(1200);
    const tabs = await page.$$('.tabbar button');
    if (tabs.length < 4) errs.push('탭이 보이지 않는다');
    for (let i = 0; i < tabs.length; i++) { await tabs[i].click(); await look('탭 ' + (i + 1)); }
    const wide = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
    if (wide) errs.push('가로로 넘친다');
  } catch (e) { errs.push(String(e.message || e).slice(0, 160)); }
  errs.push(...T.errors.slice(0, 3).map((e) => '콘솔: ' + String(e).slice(0, 120)));
  console.log((errs.length || seen.size ? '  FAIL ' : '  ok   ') + code + ' · 남은 한글 ' + seen.size + '곳' + (errs.length ? ' · ' + errs.join(' / ') : ''));
  if (LIST) for (const [s, where] of seen) console.log('     [' + where + '] ' + s.slice(0, 90));
  if (errs.length || seen.size) bad++;
  await T.browser.close();
}
console.log(bad ? bad + '개 언어에서 문제' : langs.length + '개 언어 통과');
process.exit(bad ? 1 : 0);
