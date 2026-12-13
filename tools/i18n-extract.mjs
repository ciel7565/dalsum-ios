// 화면에 쓰이는 한국어 문자열을 소스에서 모아 tools/i18n/keys.txt 에 적는다(번호는 줄 순서, 새 열쇠는 뒤에 붙인다).
//   쓰는 법: node tools/i18n-extract.mjs        (--list 를 붙이면 번호와 함께 화면에 찍는다)
// 열쇠 모양: 변하는 값이 들어가는 자리는 {} 로 적는다. 예) `${n}분` → "{}분"
import { parse } from '@babel/parser';
import { readFileSync, writeFileSync, readdirSync, existsSync, statSync } from 'node:fs';
import { join } from 'node:path';

const HAN = /[가-힣ㄱ-ㆎ]/;
const SKIP = ['data/scenes.gen.js', 'fx/shaders.js', 'i18n.js'];
const META_ONLY = ['data/scripts.js', 'data/yeonsu.js'];   // 대본 파일에서는 제목과 설명만 모은다(읽어 주는 문장은 따로 다룬다)
const files = [];
const walkDir = (d) => { for (const n of readdirSync(d).sort()) { const p = join(d, n); statSync(p).isDirectory() ? walkDir(p) : /\.jsx?$/.test(n) && !SKIP.some((s) => p.endsWith(s)) && files.push(p); } };
walkDir('web/src');

export const norm = (s) => s.replace(/\s+/g, ' ').trim();
const found = [];
const EXTRA = 'tools/i18n/extra.txt';   // 추출이 놓치는 글(자료 속 이름 등)을 손으로 적어 두는 곳. 한 줄에 하나.
let curFile = ''; const where = new Map();
// 화면에서는 ' · ' 로 이어 붙인 글이 많다. 조각마다 따로 열쇠로 삼아야 조합이 달라져도 찾을 수 있다.
const add = (s) => { for (let a of norm(s).split(' · ')) { a = a.replace(/^[·\s]+/, '').replace(/\d+(?:[.,:]\d+)*/g, '{}'); if (HAN.test(a) && !found.includes(a)) { found.push(a); where.set(a, curFile); } } };
const jsxText = (v) => v.split('\n').map((l, i, a) => { let x = l; if (i) x = x.replace(/^\s+/, ''); if (i < a.length - 1) x = x.replace(/\s+$/, ''); return x; }).filter(Boolean).join(' ');
const flat = (n, out) => { if (n.type === 'BinaryExpression' && n.operator === '+') { flat(n.left, out); flat(n.right, out); } else out.push(n); return out; };
const piece = (n) => n.type === 'StringLiteral' ? n.value : n.type === 'TemplateLiteral' ? tpl(n) : '{}';
const tpl = (n) => n.quasis.map((q, i) => q.value.cooked + (i < n.expressions.length ? '{}' : '')).join('');

function visit(n, parent) {
  if (!n || typeof n.type !== 'string') return;
  if (n.type === 'ImportDeclaration') return;
  if (n.type === 'CallExpression' && n.callee.type === 'MemberExpression' && n.callee.object.name === 'console') return;
  if (n.type === 'BinaryExpression' && n.operator === '+' && !(parent && parent.type === 'BinaryExpression' && parent.operator === '+')) {
    const parts = flat(n, []);
    if (parts.some((p) => (p.type === 'StringLiteral' || p.type === 'TemplateLiteral') && HAN.test(piece(p)))) { add(parts.map(piece).join('')); parts.filter((p) => p.type !== 'StringLiteral').forEach((p) => visit(p, n)); return; }
  }
  if (n.type === 'JSXElement' || n.type === 'JSXFragment') {
    const kids = n.children.filter((c) => !(c.type === 'JSXText' && !c.value.trim()) && !(c.type === 'JSXExpressionContainer' && c.expression.type === 'JSXEmptyExpression'));
    const simple = kids.length > 1 && kids.every((c) => c.type === 'JSXText' || c.type === 'JSXExpressionContainer');
    if (simple && kids.some((c) => c.type === 'JSXText' && HAN.test(c.value))) add(kids.map((c) => c.type === 'JSXText' ? jsxText(c.value) : (c.expression.type === 'StringLiteral' ? c.expression.value : '{}')).join(''));
  }
  if (n.type === 'JSXText') add(jsxText(n.value));
  else if (n.type === 'StringLiteral') add(n.value);
  else if (n.type === 'TemplateLiteral') add(tpl(n));
  for (const k in n) { if (k === 'loc' || k === 'leadingComments' || k === 'trailingComments' || k === 'innerComments') continue; const v = n[k]; if (Array.isArray(v)) v.forEach((c) => c && typeof c === 'object' && visit(c, n)); else if (v && typeof v === 'object' && v.type) visit(v, n); }
}
const meta = (n) => { if (!n || typeof n.type !== 'string') return; if (n.type === 'ObjectProperty' && n.key && ['title', 'desc', 'sub'].includes(n.key.name) && n.value.type === 'StringLiteral') add(n.value.value); for (const k in n) { if (k === 'loc') continue; const v = n[k]; if (Array.isArray(v)) v.forEach((c) => c && typeof c === 'object' && meta(c)); else if (v && typeof v === 'object' && v.type) meta(v); } };
for (const f of files) { curFile = f.split('/').pop(); const ast = parse(readFileSync(f, 'utf8'), { sourceType: 'module', plugins: ['jsx'] }).program; META_ONLY.some((m) => f.endsWith(m)) ? meta(ast) : visit(ast, null); }

curFile = 'extra'; if (existsSync(EXTRA)) readFileSync(EXTRA, 'utf8').split('\n').filter(Boolean).forEach(add);
const KEYS = 'tools/i18n/keys.txt';
const old = existsSync(KEYS) ? readFileSync(KEYS, 'utf8').split('\n').filter(Boolean) : [];
const keys = old.concat(found.filter((s) => !old.includes(s)));
writeFileSync(KEYS, keys.join('\n') + '\n');
writeFileSync('tools/i18n/keys.meta.txt', keys.map((k) => where.get(k) || '-').join('\n') + '\n');   // 열쇠가 처음 나온 파일(번역 순서를 정할 때 쓴다)
const gone = old.filter((s) => !found.includes(s));
console.log(`열쇠 ${keys.length}개 (새로 ${keys.length - old.length} · 이제 안 쓰는 것 ${gone.length}) · 글자 ${keys.join('').length}`);
if (process.argv.includes('--list')) keys.forEach((k, i) => console.log(i + '\t' + k));
