// 달숨 플러스: 판매 설정과 이용 코드 상태. 인터넷 없이 기기 안에서만 확인한다.
import CONFIG from './plus.config.js';
import { verifyLicense } from './lib/license.js';
import { getState, actions } from './store.js';

let memo = null;   // { code, at, res }
export const plusConfig = () => CONFIG;
export const plusOn = () => !!(CONFIG.enabled && CONFIG.publicKey);
export function plusStatus() {
  const code = (getState().settings && getState().settings.plusCode) || '';
  const now = Date.now();
  if (!memo || memo.code !== code || now - memo.at > 600000) memo = { code, at: now, res: verifyLicense(code, CONFIG.publicKey, now) };
  return memo.res;
}
export const plusLocked = (kind, id) => plusOn() && !plusStatus().ok && ((CONFIG.premium && CONFIG.premium[kind]) || []).includes(id);
export function redeem(code) {
  const text = String(code || '').replace(/\s+/g, '');
  const res = verifyLicense(text, CONFIG.publicKey, Date.now());
  if (res.ok) { actions.set('plusCode', text); memo = null; }
  return res;
}
export function removeCode() { actions.set('plusCode', ''); memo = null; }
export const plusLabel = () => (!plusOn() ? '판매 준비 중' : plusStatus().ok ? '사용 중' : '이용 코드 넣기');
export const openPlus = (why) => window.dispatchEvent(new CustomEvent('ds-plus', { detail: why || '' }));
