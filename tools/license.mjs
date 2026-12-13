#!/usr/bin/env node
// 달숨 플러스 이용 코드 도구. 파는 사람이 자기 컴퓨터에서만 쓴다(앱에는 들어가지 않는다).
//   node tools/license.mjs keygen [--out <폴더>]                              비밀 키와 공개 키를 만든다(기본 폴더: ~/.dalsum-plus)
//   node tools/license.mjs issue --key <private.pem> [--days 365] [--note "주문 1234"]   이용 코드 한 개를 만든다(--days 가 없으면 기간 없음)
//   node tools/license.mjs check <코드> --pub <공개 키>                        코드가 맞는지 확인한다
// --json 을 붙이면 결과를 JSON 으로 찍는다.
// 비밀 키는 앱·저장소·꾸러미 어디에도 넣지 않는다. 새어 나가면 누구나 코드를 만들 수 있으니, 그때는 새 키를 만들어 앱을 다시 배포해야 한다.
import { generateKeyPairSync, createPrivateKey, createPublicKey, sign, verify } from 'node:crypto';
import { mkdirSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import { join, resolve, sep } from 'node:path';
import { homedir } from 'node:os';
import { fileURLToPath } from 'node:url';

const args = process.argv.slice(2), cmd = args[0];
const opt = (name, def) => { const i = args.indexOf('--' + name); return i < 0 ? def : args[i + 1]; };
const json = args.includes('--json');
const b64u = (buf) => Buffer.from(buf).toString('base64url');
const die = (m) => { console.error(m); process.exit(1); };
const out = (obj, text) => console.log(json ? JSON.stringify(obj) : text);
const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));

if (cmd === 'keygen') {
  const dir = resolve(opt('out', join(homedir(), '.dalsum-plus')));
  if ((dir + sep).startsWith(ROOT + sep)) die('비밀 키는 프로젝트 폴더 밖에 두어야 합니다: ' + dir);
  const file = join(dir, 'private.pem');
  if (existsSync(file)) die('이미 비밀 키가 있습니다(덮어쓰지 않습니다): ' + file);
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  writeFileSync(file, privateKey.export({ type: 'pkcs8', format: 'pem' }), { mode: 0o600 });
  const pub = publicKey.export({ format: 'jwk' }).x;
  out({ privateKeyFile: file, publicKey: pub }, `비밀 키 파일: ${file}\n공개 키: ${pub}\n\n공개 키를 web/src/plus.config.js 의 publicKey 에 넣고 enabled 를 true 로 바꾼 뒤 다시 빌드하세요.\n비밀 키 파일은 따로 안전하게 보관하세요(잃어버리면 새 코드를 만들 수 없습니다).`);
} else if (cmd === 'issue') {
  const keyFile = opt('key'); if (!keyFile) die('--key <private.pem> 이 필요합니다');
  const key = createPrivateKey(readFileSync(keyFile));
  if (key.asymmetricKeyType !== 'ed25519') die('Ed25519 비밀 키가 아닙니다');
  const days = opt('days'); if (days !== undefined && !(Number(days) > 0)) die('--days 는 0보다 큰 수여야 합니다');
  const now = Math.floor(Date.now() / 1000);
  const payload = { p: 'plus', t: now, x: days ? now + Math.round(Number(days) * 86400) : 0, n: String(opt('note', '')).slice(0, 80) };
  const msg = Buffer.from(JSON.stringify(payload));
  const code = 'DS1.' + b64u(msg) + '.' + b64u(sign(null, msg, key));
  out({ code, payload, publicKey: createPublicKey(key).export({ format: 'jwk' }).x }, code);
} else if (cmd === 'check') {
  const code = args[1], pub = opt('pub'); if (!code || !pub) die('쓰는 법: check <코드> --pub <공개 키>');
  const m = /^DS1\.([A-Za-z0-9_-]+)\.([A-Za-z0-9_-]+)$/.exec(code.trim());
  let ok = false, payload = null;
  if (m) {
    const msg = Buffer.from(m[1], 'base64url');
    try { ok = verify(null, msg, createPublicKey({ key: { kty: 'OKP', crv: 'Ed25519', x: pub }, format: 'jwk' }), Buffer.from(m[2], 'base64url')); } catch (e) { ok = false; }
    if (ok) { try { payload = JSON.parse(msg.toString('utf8')); } catch (e) { ok = false; } }
  }
  const expired = !!(ok && payload.x && Date.now() / 1000 > payload.x);
  out({ ok, expired, payload }, !ok ? '맞지 않는 코드입니다' : expired ? '서명은 맞지만 기간이 끝났습니다' : '맞는 코드입니다 ' + JSON.stringify(payload));
  process.exit(ok && !expired ? 0 : 1);
} else {
  die('쓰는 법: node tools/license.mjs keygen | issue --key <private.pem> [--days N] [--note 글] | check <코드> --pub <공개 키>');
}
