// 원문 글로 적은 번역 표(tools/i18n/bytext-*.txt)를 번호 표(tools/i18n/t-x-*.txt)로 바꾼다.
//   쓰는 법: node tools/i18n-extract.mjs && node tools/i18n-bytext.mjs && node tools/i18n-build.mjs
//   표 모양: '@ en ja …' 한 줄 뒤에 '한국어 원문|en 번역|ja 번역|…' (# 으로 시작하는 줄은 설명).
//   숫자가 들어가는 자리는 원문과 번역 모두 {} 로 적는다. 번역 칸 안에는 | 를 쓸 수 없다.
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
const DIR = 'tools/i18n';
const keys = readFileSync(DIR + '/keys.txt', 'utf8').replace(/\n$/, '').split('\n');
const norm = (s) => s.replace(/\s+/g, ' ').trim().replace(/^[·\s]+/, '').replace(/\d+(?:[.,:]\d+)*/g, '{}');
const loose = (s) => s.replace(/\s+/g, '').replace(/[.。!?]+$/, '');
let bad = 0;
for (const f of readdirSync(DIR).filter((n) => /^bytext-.*\.txt$/.test(n)).sort()) {
  const out = [], miss = []; let head = '';
  for (const line of readFileSync(DIR + '/' + f, 'utf8').split('\n')) {
    if (!line.trim() || line.startsWith('#')) continue;
    if (line.startsWith('@')) { head = line; out.push(line); continue; }
    const cells = line.split('|'), ko = norm(cells[0]);
    let i = keys.indexOf(ko);
    if (i < 0) { const c = keys.map((k, n) => [k, n]).filter(([k]) => loose(k) === loose(ko)); if (c.length === 1) i = c[0][1]; }
    if (i < 0) { miss.push(ko); continue; }
    out.push(i + '|' + cells.slice(1).map((c) => c.trim()).join('|'));
  }
  if (!head) { console.log(f + ': @ 줄이 없다'); bad++; continue; }
  const name = f.replace(/^bytext-/, 't-x-');
  writeFileSync(DIR + '/' + name, '# ' + f + ' 에서 만든 파일이다. 직접 고치지 말고 원본을 고친 뒤 node tools/i18n-bytext.mjs 를 다시 돌린다.\n' + out.join('\n') + '\n');
  console.log(`${f} → ${name}: ${out.length - 1}줄` + (miss.length ? ` · 열쇠를 못 찾은 원문 ${miss.length}개: ` + miss.map((m) => m.slice(0, 22)).join(' / ') : ''));
  bad += miss.length;
}
process.exit(bad ? 1 : 0);
