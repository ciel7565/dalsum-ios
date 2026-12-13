// 아직 번역하지 않은 열쇠를 묶음으로 보여 준다(번역 원고를 쓸 때 보는 도구).
//   쓰는 법: node tools/i18n-chunk.mjs <A|B|C> [개수]      A: 짧은 말·첫 화면(모든 언어) · B: 중간 길이 · C: 긴 글
import { readFileSync, readdirSync } from 'node:fs';
const keys = readFileSync('tools/i18n/keys.txt', 'utf8').split('\n').filter(Boolean);
const meta = readFileSync('tools/i18n/keys.meta.txt', 'utf8').split('\n');
const done = new Set();
for (const f of readdirSync('tools/i18n').filter((n) => /^t-.*\.txt$/.test(n))) for (const l of readFileSync('tools/i18n/' + f, 'utf8').split('\n')) { const m = /^(\d+)\|/.exec(l); if (m) done.add(+m[1]); }
export const tier = (k, i) => (k.length <= 10 || /Onboarding|extra|yeonsu/.test(meta[i]) ? 'A' : k.length <= 30 ? 'B' : 'C');
const [want, n = '60'] = process.argv.slice(2);
const count = { A: 0, B: 0, C: 0 }; const out = [];
keys.forEach((k, i) => { const t = tier(k, i); if (done.has(i)) return; count[t]++; if (t === want && out.length < +n) out.push(i + '|' + k); });
console.log(out.join('\n')); console.error(`남은 것 A ${count.A} · B ${count.B} · C ${count.C}`);
