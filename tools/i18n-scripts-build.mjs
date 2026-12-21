// 명상 대본 번역 꾸러미 만들기: tools/i18n-scripts/<언어>.json (ko-lines.json과 같은 순서)
//   → web/i18n/script-<언어>.js (한국어 문장 → 번역 문장 지도, 고른 언어일 때만 불러온다)
// 쓰는 법: node tools/i18n-scripts-build.mjs
import { readFileSync, writeFileSync, existsSync } from 'node:fs';

const LANGS = ['en', 'ja', 'zh-Hans', 'es', 'fr', 'de', 'pt', 'ru'];
const ko = JSON.parse(readFileSync('tools/i18n-scripts/ko-lines.json', 'utf8'));
for (const lang of LANGS) {
  const path = 'tools/i18n-scripts/' + lang + '.json';
  if (!existsSync(path)) { console.log(lang, '번역 파일 없음 — 건너뜀'); continue; }
  const tr = JSON.parse(readFileSync(path, 'utf8'));
  if (!Array.isArray(tr) || tr.length !== ko.length) throw new Error(lang + ' 문장 수 불일치: ' + (tr && tr.length) + ' != ' + ko.length);
  const map = {};
  ko.forEach((line, i) => {
    const v = String(tr[i] || '').trim();
    if (!v) throw new Error(lang + ' ' + i + '번째 문장이 비어 있음');
    map[line] = v;
  });
  // 연수 명상 세는 말(하나. 둘. … 스물.)은 대본에서 마침표가 붙어 나온다
  const NUM_KO = ['하나','둘','셋','넷','다섯','여섯','일곱','여덟','아홉','열','열하나','열둘','열셋','열넷','열다섯','열여섯','열일곱','열여덟','열아홉','스물'];
  NUM_KO.forEach((w, i) => { map[w + '.'] = (map[w] || String(i + 1)) + '.'; });
  const out = '// 명상 대본 번역 (' + lang + ') — tools/i18n-scripts-build.mjs가 만든다. 직접 고치지 말 것.\n'
    + 'window.__dsScript(' + JSON.stringify(lang) + ',' + JSON.stringify(map) + ');\n';
  writeFileSync('web/i18n/script-' + lang + '.js', out);
  console.log(lang, Object.keys(map).length, '문장 ·', (out.length / 1024).toFixed(1) + 'KB');
}
