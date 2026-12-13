// 이용 코드 확인(Ed25519 서명). 서명 계산은 직접 짜지 않고 @noble/ed25519 를 쓴다.
//   코드 모양: DS1.<내용>.<서명>   (둘 다 base64url)
//   내용은 JSON: { p: 'plus', t: 발급 시각(초), x: 만료 시각(초, 0 이면 기간 없음), n: 메모 }
// 앱에는 공개 키만 들어 있다. 공개 키로는 코드를 확인만 할 수 있고 새로 만들 수는 없다.
import * as ed from '@noble/ed25519';
import { sha512 } from '@noble/hashes/sha512';

if (ed.etc && !ed.etc.sha512Sync) ed.etc.sha512Sync = (...m) => sha512(ed.etc.concatBytes(...m));

const b64u = (s) => {
  if (!/^[A-Za-z0-9_-]*$/.test(s)) return null;
  const t = s.replace(/-/g, '+').replace(/_/g, '/');
  try { return Uint8Array.from(atob(t + '='.repeat((4 - (t.length % 4)) % 4)), (c) => c.charCodeAt(0)); } catch (e) { return null; }
};

export const rawVerify = (sig, msg, pub) => { try { return ed.verify(sig, msg, pub) === true; } catch (e) { return false; } };

// 돌려주는 값: { ok: true, data } 또는 { ok: false, why: 'none' | 'format' | 'signature' | 'product' | 'expired' }
export function verifyLicense(code, publicKey, nowMs) {
  const text = String(code || '').trim();
  if (!text) return { ok: false, why: 'none' };
  const m = /^DS1\.([A-Za-z0-9_-]+)\.([A-Za-z0-9_-]+)$/.exec(text);
  const pub = b64u(String(publicKey || ''));
  if (!m || !pub || pub.length !== 32) return { ok: false, why: 'format' };
  const msg = b64u(m[1]), sig = b64u(m[2]);
  if (!msg || !sig || sig.length !== 64) return { ok: false, why: 'format' };
  if (!rawVerify(sig, msg, pub)) return { ok: false, why: 'signature' };
  let data;
  try { data = JSON.parse(new TextDecoder().decode(msg)); } catch (e) { return { ok: false, why: 'format' }; }
  if (!data || data.p !== 'plus') return { ok: false, why: 'product' };
  if (data.x && nowMs / 1000 > data.x) return { ok: false, why: 'expired', data };
  return { ok: true, data };
}
