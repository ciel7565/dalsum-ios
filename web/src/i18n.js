// 번역기. 한국어 원문을 열쇠로 삼아, 화면에 그려진 글자를 고른 언어로 바꿔 쓴다.
// 화면 코드는 한국어 그대로 두고, 여기서 DOM을 지켜보다가 글자 마디와 몇 가지 속성을 옮긴다.
// 번역 꾸러미는 i18n/keys.js(열쇠 목록)와 i18n/<언어>.js(같은 순서의 번역)로, 고를 때만 불러온다.
import { COVER } from './i18n.gen.js';

export const LANGS = [
  ['ko', '한국어', 'ko-KR'], ['en', 'English', 'en-US'], ['ja', '日本語', 'ja-JP'],
  ['zh-Hans', '简体中文', 'zh-CN'], ['zh-Hant', '繁體中文', 'zh-TW'], ['es', 'Español', 'es-ES'],
  ['fr', 'Français', 'fr-FR'], ['de', 'Deutsch', 'de-DE'], ['pt', 'Português', 'pt-BR'],
  ['it', 'Italiano', 'it-IT'], ['ru', 'Русский', 'ru-RU'], ['id', 'Bahasa Indonesia', 'id-ID'],
  ['vi', 'Tiếng Việt', 'vi-VN'], ['th', 'ไทย', 'th-TH'], ['hi', 'हिन्दी', 'hi-IN'],
  ['ar', 'العربية', 'ar-SA'], ['tr', 'Türkçe', 'tr-TR'],
].map(([code, name, tts]) => ({ code, name, tts, cover: code === 'ko' ? 100 : COVER[code] || 0 }))
  .filter((l) => l.cover > 0);

let cur = 'ko', keyIdx = null, pats = null, mo = null;
const packs = {}, scriptPacks = {}, cache = new Map(), subs = new Set();
const HAN = /[가-힣ㄱ-ㅎ]/, NUM = /\d+(?:[.,:]\d+)*/g;

export const lang = () => cur;
export const ttsLang = () => (LANGS.find((l) => l.code === cur) || LANGS[0]).tts;
export const onLang = (fn) => { subs.add(fn); return () => subs.delete(fn); };

// 기기 언어에서 가장 가까운 지원 언어를 고른다(처음 켰을 때의 기본값)
export function guessLang() {
  const has = (c) => LANGS.some((l) => l.code === c);
  for (const raw of (typeof navigator !== 'undefined' && navigator.languages) || []) {
    const s = String(raw).toLowerCase();
    if (s.startsWith('zh')) { const c = /tw|hk|mo|hant/.test(s) ? 'zh-Hant' : 'zh-Hans'; if (has(c)) return c; continue; }
    const c = s.split('-')[0]; if (has(c)) return c;
  }
  return 'ko';
}

if (typeof window !== 'undefined') {
  window.__dsI18n = (name, arr) => { packs[name] = arr; };
  window.__dsScript = (name, map) => { scriptPacks[name] = map; };
}
const loadScript = (code) => (scriptPacks[code] ? Promise.resolve() : load('script-' + code));
const load = (name) => (packs[name] ? Promise.resolve() : new Promise((res) => {
  const s = document.createElement('script'); s.src = 'i18n/' + name + '.js';
  s.onload = s.onerror = () => res(); document.head.appendChild(s);
}));

function index() {
  keyIdx = new Map(); pats = [];
  packs.keys.forEach((k, i) => {
    keyIdx.set(k, i);
    // 숫자가 아닌 값(이름·제목)이 끼어드는 문장은 틀로도 찾는다. 짧은 열쇠는 잘못 걸리기 쉬워 뺀다.
    if (k.includes('{}') && (k.replace(/\{\}|[^가-힣]/g, '').length >= 3)) {
      pats.push([new RegExp('^' + k.replace(/[.*+?^$()|[\]\\]/g, '\\$&').replace(/\{\}/g, '(.+?)') + '$'), i]);
    }
  });
}
const pick = (i) => (packs[cur] && packs[cur][i]) || (packs.en && packs.en[i]) || null;
const fill = (r, args) => { let n = 0; return r.replace(/\{(\d*)\}/g, (_, d) => { const v = args[d ? d - 1 : n++]; return v == null ? '' : v; }); };

function atom(s) {
  if (!HAN.test(s)) return s;
  const nums = [];
  const i = keyIdx.get(s.replace(NUM, (m) => { nums.push(m); return '{}'; }));
  const r = i === undefined ? null : pick(i);
  if (r) return fill(r, nums);
  for (const [re, j] of pats) {
    const m = re.exec(s); if (!m) continue;
    const pr = pick(j); if (!pr) continue;
    return fill(pr, m.slice(1).map((c) => atom(c)));
  }
  return s;
}

/** 한국어 문자열을 지금 언어로. 모르는 말은 그대로 돌려준다. */
export function t(str) {
  if (cur === 'ko' || !keyIdx || typeof str !== 'string' || !HAN.test(str)) return str;
  let out = cache.get(str); if (out !== undefined) return out;
  const m = /^(\s*)([\s\S]*?)(\s*)$/.exec(str);
  out = m[1] + m[2].replace(/\s+/g, ' ').split(' · ').map((a) => {
    const p = /^([·\s]*)(.*)$/.exec(a); return p[1] + atom(p[2]);
  }).join(' · ') + m[3];
  if (cache.size > 4000) cache.clear();
  cache.set(str, out); return out;
}

// ── DOM 옮기기 ──────────────────────────────────────────────
const src = new WeakMap(), asrc = new WeakMap();
const ATTRS = ['aria-label', 'title', 'placeholder', 'alt'];
const NOTAG = { SCRIPT: 1, STYLE: 1, TEXTAREA: 1 };
const rej = (el) => NOTAG[el.tagName] || el.getAttribute('translate') === 'no';
const skip = (el) => { for (; el && el.nodeType === 1; el = el.parentNode) if (rej(el)) return true; return false; };
const put = (n, v) => { if (n.data !== v) n.data = v; };

function texts(p) {   // p 바로 아래 글자 마디들을 원문에서 다시 옮긴다
  const tn = []; let only = true;
  for (const k of p.childNodes) { if (k.nodeType === 3) tn.push(k); else if (k.nodeType === 1) only = false; }
  if (!tn.length) return;
  for (const n of tn) if (!src.has(n)) src.set(n, n.data);
  // Preact는 <span>{n}분</span>을 글자 마디 둘로 그린다. 한 문장으로 붙여서 먼저 찾아본다.
  if (only && tn.length > 1) {
    const all = tn.map((n) => src.get(n)).join(''), r = t(all);
    if (r !== all) { put(tn[0], r); for (let i = 1; i < tn.length; i++) put(tn[i], ''); return; }
  }
  for (const n of tn) put(n, t(src.get(n)));
}
function attrs(el) {
  let m = asrc.get(el);
  for (const a of ATTRS) {
    if (!el.hasAttribute(a)) continue;
    if (!m) asrc.set(el, (m = {}));
    if (!(a in m)) m[a] = el.getAttribute(a);
    const v = t(m[a]); if (el.getAttribute(a) !== v) el.setAttribute(a, v);
  }
}
function walk(root) {
  if (!root || root.nodeType !== 1 || skip(root)) return;
  const w = document.createTreeWalker(root, 1, { acceptNode: (el) => (rej(el) ? 2 : 1) });
  for (let el = root; el; el = w.nextNode()) { texts(el); attrs(el); }
}
const OBS = { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS };

// 지켜보는 동안 들어온 변화는 모두 앱이 쓴 것이다(우리가 쓸 때는 잠깐 끊는다). 그 값이 새 원문이 된다.
function digest(recs) {
  const els = new Set(), roots = new Set(), at = new Set();
  for (const r of recs) {
    if (r.type === 'characterData') { src.set(r.target, r.target.data); if (r.target.parentNode) els.add(r.target.parentNode); }
    else if (r.type === 'attributes') {
      const m = asrc.get(r.target) || {}; asrc.set(r.target, m);
      if (r.target.hasAttribute(r.attributeName)) m[r.attributeName] = r.target.getAttribute(r.attributeName); else delete m[r.attributeName];
      at.add(r.target);
    } else {
      els.add(r.target);
      for (const n of r.addedNodes) if (n.nodeType === 1) roots.add(n);
    }
  }
  mo.disconnect();
  for (const el of els) if (el.nodeType === 1 && el.isConnected && !skip(el)) texts(el);
  for (const el of at) if (el.isConnected && !skip(el)) attrs(el);
  for (const el of roots) if (el.isConnected) walk(el);
  mo.observe(document.body, OBS);
}
function retranslate() {
  if (!mo) mo = new MutationObserver(digest);
  const pend = mo.takeRecords(); if (pend.length) digest(pend);
  mo.disconnect(); walk(document.body); mo.observe(document.body, OBS);
}

/** 명상 대본 문장을 지금 언어로. 번역 꾸러미에 없으면 null (한국어 문장을 다른 언어 음성으로 읽지 않기 위해서다). */
export function scriptLine(str) {
  if (cur === 'ko') return str;
  const m = scriptPacks[cur];
  return (m && m[str]) || null;
}
const SAMPLES = {
  ko: '안녕하세요. 달숨입니다. 천천히 숨을 들이쉬고, 길게 내쉽니다.',
  en: 'Hello. This is Dalsum. Breathe in slowly, and let it out long.',
  ja: 'こんにちは。ダルスムです。ゆっくり息を吸って、長く吐き出します。',
  'zh-Hans': '你好，这里是达尔松。慢慢吸气，再长长地呼出。',
  es: 'Hola. Soy Dalsum. Inhala despacio y exhala largo.',
  fr: 'Bonjour. Ici Dalsum. Inspirez lentement, puis expirez longuement.',
  de: 'Hallo. Hier ist Dalsum. Atme langsam ein und lange aus.',
  pt: 'Olá. Aqui é o Dalsum. Inspire devagar e expire longamente.',
  ru: 'Здравствуйте. Это Дальсум. Медленно вдохните и долго выдохните.',
};
export const sampleLine = () => SAMPLES[cur] || SAMPLES.ko;
export const hasScriptPack = () => cur === 'ko' || !!scriptPacks[cur];

/** 언어를 바꾼다. 꾸러미를 못 불러오면 한국어로 남는다. 실제로 쓰게 된 언어 코드를 돌려준다. */
export async function setLang(code) {
  if (!LANGS.some((l) => l.code === code)) code = 'ko';
  if (code !== 'ko') {
    await Promise.all([load('keys'), load(code), code === 'en' ? null : load('en'), loadScript(code)]);
    if (!packs.keys || !packs[code]) code = 'ko'; else if (!keyIdx) index();
  }
  if (code === cur) return cur;
  cur = code; cache.clear();
  const h = document.documentElement; h.lang = code; h.dataset.lang = code; h.dir = 'ltr';
  if (mo || code !== 'ko') retranslate();
  subs.forEach((fn) => { try { fn(code); } catch (e) { /* 구독자 오류는 넘긴다 */ } });
  return cur;
}

// 날짜 한 줄: 한국어는 넘겨받은 글 그대로, 다른 언어는 그 언어의 날짜 형식으로 적는다(요일·달 이름·순서가 언어마다 달라서 낱말 번역으로는 어색하다).
// 이 글이 들어가는 자리는 translate="no" 로 표시해 화면 번역기가 다시 손대지 않게 한다.
export function dateLine(d, ko, opts = { month: 'long', day: 'numeric', weekday: 'long' }) {
  if (cur === 'ko') return ko;
  try { return new Intl.DateTimeFormat(ttsLang(), opts).format(d); } catch (e) { return ko; }
}
