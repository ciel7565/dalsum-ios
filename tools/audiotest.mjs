// 배경음 합성 검증: 헤드리스 크롬에서 모든 소리를 렌더링해 수치로 점검
import puppeteer from 'puppeteer-core';
import { build } from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const outdir = path.join(root, 'build', 'audiotest');
fs.mkdirSync(outdir, { recursive: true });
await build({ entryPoints: [path.join(root, 'tools/audiotest.entry.js')], bundle: true, format: 'iife', target: 'es2019', outfile: path.join(outdir, 't.js'), logLevel: 'error' });
fs.writeFileSync(path.join(outdir, 'index.html'), '<!doctype html><meta charset="utf-8"><script src="t.js"></script>');
const ids = process.argv[2] ? process.argv[2].split(',') : null;
const wav = process.argv.includes('--wav');
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage();
page.on('pageerror', (e) => console.log('PAGEERROR', e.message));
await page.goto('file://' + path.join(outdir, 'index.html'));
const res = await page.evaluate((a, b) => window.runAudioTest(a, b), ids, wav);
for (const r of res) {
  if (r.wav) { fs.writeFileSync(path.join(outdir, r.id + '_' + r.layer + '.wav'), Buffer.from(r.wav, 'base64')); delete r.wav; }
  console.log(JSON.stringify(r));
}
await browser.close();
