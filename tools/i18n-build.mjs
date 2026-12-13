// 번역 원고(tools/i18n/t-*.txt)를 앱이 읽는 꾸러미(web/i18n/*.js)로 만든다.
//   쓰는 법: node tools/i18n-build.mjs
// 원고 모양: 첫 줄 "@ en ja es …"(이 파일의 열 순서), 그 아래 "열쇠번호|번역|번역|…". 빈 칸은 번역 없음(영어 → 한국어 순으로 물러난다).
// 열쇠 번호는 tools/i18n/keys.txt 의 줄 번호(0부터)다. 변하는 값 자리 {} 의 개수는 원문과 같아야 한다({1} {2} 로 순서를 바꿀 수 있다).
import { readFileSync, writeFileSync, readdirSync, mkdirSync } from 'node:fs';

const keys = readFileSync('tools/i18n/keys.txt', 'utf8').split('\n').filter(Boolean);
const slots = (s) => (s.match(/\{\d*\}/g) || []).length;
const packs = {}; let bad = 0;
const err = (f, n, msg) => { console.error(`${f}:${n} ${msg}`); bad++; };
for (const f of readdirSync('tools/i18n').filter((n) => /^t-.*\.txt$/.test(n)).sort()) {
  let cols = null;
  readFileSync('tools/i18n/' + f, 'utf8').split('\n').forEach((line, ln) => {
    if (!line.trim() || line.startsWith('#')) return;
    if (line.startsWith('@')) { cols = line.slice(1).trim().split(/\s+/); return; }
    const cells = line.split('|').map((c) => c.trim()), i = +cells[0];
    if (!cols || !/^\d+$/.test(cells[0]) || i >= keys.length) return err(f, ln + 1, '줄 모양이 틀렸다: ' + line.slice(0, 50));
    if (cells.length - 1 > cols.length) return err(f, ln + 1, `칸이 많다(${cells.length - 1} > ${cols.length}): ` + keys[i]);
    cols.forEach((c, k) => {
      const v = cells[k + 1]; if (!v) return;
      if (slots(v) !== slots(keys[i])) return err(f, ln + 1, `{} 개수가 다르다 [${c}] ${keys[i]} → ${v}`);
      if (/[가-힣]/.test(v) && c !== 'ko') return err(f, ln + 1, `한글이 남았다 [${c}] ${v}`);
      (packs[c] = packs[c] || new Array(keys.length).fill(0))[i] = v;
    });
  });
}
mkdirSync('web/i18n', { recursive: true });
const js = (name, arr) => `window.__dsI18n(${JSON.stringify(name)},${JSON.stringify(arr)});\n`;
writeFileSync('web/i18n/keys.js', js('keys', keys));
const cover = {};
for (const c of Object.keys(packs).sort()) {
  writeFileSync(`web/i18n/${c}.js`, js(c, packs[c]));
  cover[c] = Math.max(1, Math.round(packs[c].filter(Boolean).length / keys.length * 100));
}
writeFileSync('web/src/i18n.gen.js', `// tools/i18n-build.mjs가 만든다. 언어별 번역률(%).\nexport const COVER = ${JSON.stringify(cover)};\n`);
console.log(`열쇠 ${keys.length}개 · ` + Object.entries(cover).map(([c, p]) => `${c} ${p}%`).join(' · ') + (bad ? ` · 잘못된 줄 ${bad}개` : ''));
if (bad) process.exit(1);
