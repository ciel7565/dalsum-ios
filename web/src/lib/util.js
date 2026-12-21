import { moonInfo } from './moon.js';
// 공용 유틸리티 — 날짜, 난수, 포맷, 달 위상 계산
export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const pad2 = (n) => String(n).padStart(2, '0');
export const WEEK = ['일', '월', '화', '수', '목', '금', '토'];

export function dateKey(d = new Date()) {
  return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
}
export function parseKey(k) {
  const p = k.split('-').map(Number);
  return new Date(p[0], p[1] - 1, p[2]);
}
export function addDays(d, n) {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  x.setDate(x.getDate() + n);
  return x;
}
export function dayIndex(d = new Date()) {
  // 로컬 자정 기준 일련번호 (시간대·서머타임 영향 없이 하루 단위로 증가)
  return Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000);
}
export function fmtClock(sec) {
  sec = Math.max(0, Math.round(sec));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  return h > 0 ? h + ':' + pad2(m) + ':' + pad2(s) : m + ':' + pad2(s);
}
export function fmtDur(sec) {
  const m = Math.round(sec / 60);
  if (m < 1) return '1분 미만';
  if (m < 60) return m + '분';
  const h = Math.floor(m / 60);
  const r = m % 60;
  return r ? h + '시간 ' + r + '분' : h + '시간';
}
export function fmtDateK(d) {
  return d.getMonth() + 1 + '월 ' + d.getDate() + '일 ' + WEEK[d.getDay()] + '요일';
}
export function fmtTimeK(d) {
  const h = d.getHours();
  const ap = h < 12 ? '오전' : '오후';
  const hh = h % 12 === 0 ? 12 : h % 12;
  return ap + ' ' + hh + ':' + pad2(d.getMinutes());
}
export function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}

// 시드 고정 난수 (같은 시드 → 같은 결과). 소리 합성과 커버 그림에 사용.
export function mulberry32(a) {
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function hashStr(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

// 하루를 세 구간으로: 아침(04–11시) · 낮(11–18시) · 밤(18–04시)
export function slotOf(d = new Date()) {
  const h = d.getHours();
  if (h >= 4 && h < 11) return 'morning';
  if (h >= 11 && h < 18) return 'day';
  return 'night';
}
export const SLOT_LABEL = { morning: '아침', day: '낮', night: '밤' };

// 달 위상: 달과 해의 위치를 계산해서 구한다(lib/moon.js). 삭·망 시각이 몇 분 안쪽으로 맞는다
export function moonPhase(d = new Date()) {
  return moonInfo(d);
}

// TTS 길이 추정용: 실제로 소리 나는 음절 수 근사
export function syllables(text) {
  let n = 0;
  for (const ch of String(text || '')) {
    const c = ch.codePointAt(0);
    if (c >= 0xac00 && c <= 0xd7a3) n += 1;                 // 한글 음절
    else if (c >= 0x3040 && c <= 0x30ff) n += 1;            // 가나(일본어)
    else if (c >= 0x4e00 && c <= 0x9fff) n += 1;            // 한자
    else if (/\p{L}/u.test(ch)) n += 0.6;                    // 라틴·키릴 등 다른 글자
  }
  return n;
}
export function pauseMarks(text) {
  let n = 0;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === ',' || ch === '.' || ch === '?' || ch === '!' || ch === '…') n++;
  }
  return n;
}

// 앞말의 받침에 따라 조사를 고른다. josa('밤 기차', '을', '를') → '를', josa('서울', '으로', '로') → '로'
export function josa(word, withFinal, noFinal) {
  const s = String(word).replace(/[\s"'”’)\]]+$/, '');
  const ch = s.charAt(s.length - 1), code = ch.charCodeAt(0);
  let fin = -1; // 0: 받침 없음 · 8: ㄹ 받침 · 그 밖의 양수: 받침 있음 · -1: 알 수 없음
  if (code >= 0xAC00 && code <= 0xD7A3) fin = (code - 0xAC00) % 28;
  else if (/[0-9]/.test(ch)) fin = [21, 8, 0, 16, 0, 0, 1, 8, 8, 0][+ch];
  if (fin < 0) return withFinal + '(' + noFinal + ')';
  if (withFinal === '으로') return fin === 0 || fin === 8 ? noFinal : withFinal;
  return fin ? withFinal : noFinal;
}
