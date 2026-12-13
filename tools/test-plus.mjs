// 달숨 플러스 이용 코드 시험(화면 없이 돈다): 표준 시험 벡터, 발급 도구(Node 내장 crypto) ↔ 앱의 확인 코드(@noble/ed25519) 맞물림, 변조·만료·다른 키 거부.
import { execFileSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { verifyLicense, rawVerify } from '../web/src/lib/license.js';

const res = [];
const step = (name, fn) => { try { fn(); res.push(1); console.log('  ok  ' + name); } catch (e) { res.push(0); console.log('  FAIL ' + name + ' — ' + e.message); } };
const must = (c, m) => { if (!c) throw new Error(m); };
const hex = (h) => Uint8Array.from((h.match(/../g) || []).map((b) => parseInt(b, 16)));
const run = (...a) => execFileSync(process.execPath, ['tools/license.mjs', ...a, '--json'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
const fails = (...a) => { try { run(...a); return false; } catch (e) { return true; } };

step('RFC 8032 시험 벡터 1: 맞는 서명은 통과, 내용이 바뀌면 거부', () => {
  const pub = hex('d75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a');
  const sig = hex('e5564300c360ac729086e2cc806e828a84877f1eb8e5d974d873e065224901555fb8821590a33bacc61e39701cf9b46bd25bf5f0595bbe24655141438e7a100b');
  must(rawVerify(sig, new Uint8Array(0), pub) === true, '표준 벡터가 통과하지 않는다');
  must(rawVerify(sig, new Uint8Array([1]), pub) === false, '다른 내용이 통과했다');
});

const dir = mkdtempSync(join(tmpdir(), 'dalsum-plus-'));
const k1 = JSON.parse(run('keygen', '--out', join(dir, 'a')));
const k2 = JSON.parse(run('keygen', '--out', join(dir, 'b')));
const life = JSON.parse(run('issue', '--key', k1.privateKeyFile, '--note', '시험 주문'));
const day = JSON.parse(run('issue', '--key', k1.privateKeyFile, '--days', '1'));
const now = Date.now();

step('발급한 코드(기간 없음)를 앱의 확인 코드가 받아들인다', () => {
  const r = verifyLicense(life.code, k1.publicKey, now);
  must(r.ok && r.data.p === 'plus' && r.data.x === 0 && r.data.n === '시험 주문', JSON.stringify(r));
  must(verifyLicense('  ' + life.code + '\n', k1.publicKey, now).ok, '앞뒤 빈칸이 있으면 실패한다');
});
step('한 글자라도 바뀐 코드는 거부한다', () => {
  const [h, p, s] = life.code.split('.');
  const flip = (t, i) => t.slice(0, i) + (t[i] === 'A' ? 'B' : 'A') + t.slice(i + 1);
  for (const bad of [[h, flip(p, 5), s].join('.'), [h, p, flip(s, 5)].join('.'), [h, p, s.slice(0, -2)].join('.')]) {
    const r = verifyLicense(bad, k1.publicKey, now); must(!r.ok, '변조한 코드가 통과했다: ' + bad.slice(0, 24));
  }
});
step('다른 키로 만든 코드는 거부한다', () => {
  const r = verifyLicense(life.code, k2.publicKey, now); must(!r.ok && r.why === 'signature', JSON.stringify(r));
});
step('기간이 있는 코드: 기간 안에는 통과, 지나면 만료', () => {
  must(verifyLicense(day.code, k1.publicKey, now).ok, '기간 안인데 실패');
  const r = verifyLicense(day.code, k1.publicKey, now + 2 * 86400000); must(!r.ok && r.why === 'expired', JSON.stringify(r));
});
step('엉뚱한 글·빈 글·빈 공개 키', () => {
  must(verifyLicense('', k1.publicKey, now).why === 'none', '빈 글');
  for (const t of ['hello', 'DS1..', 'DS1.abc', 'DS2.' + life.code.slice(4), life.code.replace('.', '')]) must(verifyLicense(t, k1.publicKey, now).why === 'format', t.slice(0, 16));
  must(!verifyLicense(life.code, '', now).ok && !verifyLicense(life.code, 'abc', now).ok, '빈 공개 키로 통과했다');
});
step('도구의 check 명령도 같은 답을 낸다 · 비밀 키는 프로젝트 폴더에 만들지 않는다', () => {
  must(JSON.parse(run('check', life.code, '--pub', k1.publicKey)).ok === true, 'check 실패');
  must(fails('check', life.code, '--pub', k2.publicKey), '다른 키인데 check 가 통과');
  must(fails('keygen', '--out', 'build/scratch/keys'), '프로젝트 폴더 안에 키를 만들었다');
  must(fails('keygen', '--out', join(dir, 'a')), '있던 키를 덮어썼다');
});
console.log(`\n${res.filter(Boolean).length}/${res.length} 단계 통과`);
process.exit(res.every(Boolean) ? 0 : 1);
