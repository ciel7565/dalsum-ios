// 세션별 길이(분) 추정표: 제목에 적힌 숫자와 실제 추정이 어긋나는지 본다
import { SESSIONS, LENGTHS, sessionMinutes, estimateMs, flatten } from '../web/src/data/catalog.js';
console.log('id'.padEnd(10), 'cat'.padEnd(8), LENGTHS.map((l) => l.name.padStart(7)).join(''), ' 문장수  제목');
for (const s of SESSIONS) {
  const mins = LENGTHS.map((l) => sessionMinutes(s, l.scale));
  const raw = (estimateMs(flatten(s.script, 1), 5, 0.9) / 60000).toFixed(2);
  console.log(s.id.padEnd(10), s.cat.padEnd(8), mins.map((m) => String(m).padStart(5)).join(''), ' ', String(flatten(s.script, 1).length).padStart(3), raw.padStart(6), ' ', s.title);
}
