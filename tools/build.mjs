// 달숨 웹 꾸러미 만들기: 소스 → dist/www (앱·PWA가 함께 쓰는 폴더)
// 쓰는 법: node tools/build.mjs [출력폴더] [--dev]
import { build } from 'esbuild';
import { mkdirSync, copyFileSync, readFileSync, writeFileSync, readdirSync, cpSync, statSync, rmSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const dev = args.includes('--dev');
const out = join(root, args.find((a) => !a.startsWith('--')) || 'dist/www');
const web = join(root, 'web');
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
if (out === root || out === web) throw new Error('출력 폴더로 쓸 수 없는 곳입니다: ' + out);
for (const d of ['', 'fonts', 'icons', 'licenses']) mkdirSync(join(out, d), { recursive: true });

await build({
  entryPoints: [join(web, 'src/main.jsx')],
  // 시험용: 환경 변수 PLUS_CONFIG(절대 경로)가 있으면 판매 설정 파일을 그것으로 바꿔 끼운다(tools/test-plus-ui.mjs)
  plugins: process.env.PLUS_CONFIG ? [{ name: 'plus-config', setup(b) { b.onResolve({ filter: /plus\.config\.js$/ }, () => ({ path: process.env.PLUS_CONFIG })); } }] : [],
  bundle: true, format: 'iife', target: ['es2019'], platform: 'browser',
  jsx: 'automatic', jsxImportSource: 'preact',
  minify: !dev, sourcemap: dev ? 'inline' : false, legalComments: 'none',
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  outfile: join(out, 'app.js'), logLevel: 'warning',
});
await build({ entryPoints: [join(web, 'css/app.css')], bundle: false, minify: !dev, outfile: join(out, 'app.css'), logLevel: 'warning', target: ['safari15', 'chrome80'] });

copyFileSync(join(web, 'index.html'), join(out, 'index.html'));
copyFileSync(join(web, 'manifest.webmanifest'), join(out, 'manifest.webmanifest'));
copyFileSync(join(root, 'web/fonts/DalsumGothic.woff2'), join(out, 'fonts/DalsumGothic.woff2')); // 본문 글꼴: Pretendard 에서 자주 쓰는 글자만 남긴 것(tools/fonts.py 가 만든다)
copyFileSync(join(root, 'web/fonts/GowunBatang-Regular.woff2'), join(out, 'fonts/GowunBatang-Regular.woff2')); // 제목 글꼴: Gowun Batang 에서 자주 쓰는 글자만 남긴 것
copyFileSync(join(root, 'node_modules/@fontsource/cormorant-garamond/files/cormorant-garamond-latin-500-normal.woff2'), join(out, 'fonts/CormorantGaramond-Medium.woff2')); // 숫자용 서체
for (const d of ['icons', 'licenses']) for (const f of readdirSync(join(web, d))) copyFileSync(join(web, d, f), join(out, d, f));
copyFileSync(join(root, 'node_modules/@fontsource/cormorant-garamond/LICENSE'), join(out, 'licenses/OFL-CormorantGaramond.txt'));
copyFileSync(join(root, 'node_modules/preact/LICENSE'), join(out, 'licenses/MIT-Preact.txt')); // 화면을 그리는 데 쓴 Preact 의 허락 글
// 그림(달 지도, 풍경과 그 깊이 그림)은 폴더째 옮긴다. tools/render 로 미리 계산해 둔 파일들이다
cpSync(join(web, 'img'), join(out, 'img'), { recursive: true });
rmSync(join(out, 'i18n'), { recursive: true, force: true });
if (existsSync(join(web, 'i18n'))) cpSync(join(web, 'i18n'), join(out, 'i18n'), { recursive: true }); // 번역 꾸러미: tools/i18n-build.mjs 가 번역 원고(tools/i18n/t-*.txt)에서 만든다
const walk = (d, pre) => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(d, e.name), pre + e.name + '/') : [pre + e.name])).sort();
// 예전 빌드가 남긴 파일(이름이 바뀐 글꼴, 지운 그림)은 치운다. 남아 있으면 앱 꾸러미에 그대로 실려 간다
const prune = (sub, keep) => { for (const f of walk(join(out, sub), '')) if (!keep.includes(f)) { rmSync(join(out, sub, f)); console.log('치움: ' + sub + '/' + f); } };
prune('fonts', ['DalsumGothic.woff2', 'GowunBatang-Regular.woff2', 'CormorantGaramond-Medium.woff2']);
prune('icons', readdirSync(join(web, 'icons')));
prune('licenses', [...readdirSync(join(web, 'licenses')), 'OFL-CormorantGaramond.txt', 'MIT-Preact.txt']);
prune('img', walk(join(web, 'img'), ''));
const imgs = walk(join(out, 'img'), 'img/');
const packs = existsSync(join(out, 'i18n')) ? walk(join(out, 'i18n'), 'i18n/') : [];

// 오프라인 보관 이름에 내용 지문을 넣어, 파일이 바뀌면 새로 받게 한다
const h = createHash('sha256');
for (const f of ['app.js', 'app.css', 'index.html', ...imgs, ...packs]) h.update(readFileSync(join(out, f)));
writeFileSync(join(out, 'sw.js'), readFileSync(join(web, 'sw.js'), 'utf8').replace('__BUILD__', pkg.version + '-' + h.digest('hex').slice(0, 10)).replace('__IMGS__', JSON.stringify(imgs.concat(packs))));

const kb = (f) => (readFileSync(join(out, f)).length / 1024).toFixed(1) + ' KB';
const imgKb = (imgs.reduce((a, f) => a + statSync(join(out, f)).size, 0) / 1024).toFixed(0) + ' KB';
console.log('built', out.replace(root + '/', ''), '· app.js', kb('app.js'), '· app.css', kb('app.css'), '· 그림', imgs.length + '개', imgKb);
