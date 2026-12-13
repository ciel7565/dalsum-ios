// 화면 시험 도우미: 실제 마우스 클릭(가려진 버튼은 실패로 본다), 글자 기다리기, 화면 찍기
// Chrome 이 다른 곳에 있으면 환경 변수 CHROME 에 실행 파일 경로를 넣는다.
import { mkdirSync } from 'node:fs';
import puppeteer from 'puppeteer-core';
import { serve } from './serve.mjs';

export async function open({ dir = 'dist/www', query = '?mocktts=60', width = 390, height = 844, dark = false, lang = 'ko-KR' } = {}) {
  mkdirSync('build/shots', { recursive: true }); // 화면 사진을 둘 곳
  const { srv, port } = await serve(dir);
  const browser = await puppeteer.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox', '--lang=ko-KR', '--autoplay-policy=no-user-gesture-required', '--mute-audio', '--force-color-profile=srgb'].concat(process.env.NOGL ? ['--disable-3d-apis'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']) });
  const page = await browser.newPage();
  // 기기 언어 흉내: 앱은 처음 켤 때 기기 언어의 번역 꾸러미를 고른다. 기본은 한국어, 번역 시험에서는 lang 을 바꿔 준다.
  await page.evaluateOnNewDocument((l) => { Object.defineProperty(navigator, 'languages', { get: () => [l, l.split('-')[0]] }); Object.defineProperty(navigator, 'language', { get: () => l }); }, lang);
  await page.setViewport({ width, height, deviceScaleFactor: 1 });
  if (dark) await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'dark' }]);
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  page.on('requestfailed', (r) => errors.push('requestfailed: ' + r.url()));
  const base = 'http://127.0.0.1:' + port + '/index.html';
  const seen = new Set();
  const T = {
    page, browser, errors, base,
    goto: (q = query) => page.goto(base + q, { waitUntil: 'load' }),
    sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
    async find(text, { sel = 'button, a, [role=tab], [role=switch], summary', exact = false, nth = -1, within = '' } = {}) {
      return page.evaluate((text, sel, exact, nth, within) => {
        // 닫히며 물러나는 중인 층(.out) 안은 찾지 않는다: 곧 없어질 것을 누르지 않도록
        const roots = within ? Array.from(document.querySelectorAll(within)).filter((e) => !e.closest('.out')) : [document];
        const root = roots[roots.length - 1];
        if (!root) return { err: 'no-root ' + within };
        const els = Array.from(root.querySelectorAll(sel)).filter((e) => {
          const t = (e.innerText || e.textContent || '').replace(/\s+/g, ' ').trim();
          const a = e.getAttribute('aria-label') || '';
          const r = e.getBoundingClientRect();
          return r.width > 0 && r.height > 0 && (exact ? (t === text || a === text) : (t.includes(text) || a.includes(text)));
        });
        const el = els[nth < 0 ? els.length + nth : nth];
        if (!el) return { err: 'not-found' };
        el.scrollIntoView({ block: 'center', inline: 'center' });
        const r = el.getBoundingClientRect();
        const x = r.left + r.width / 2, y = r.top + r.height / 2;
        const top = document.elementFromPoint(x, y);
        const hit = top && (top === el || el.contains(top) || top.contains(el));
        return { x, y, w: r.width, h: r.height, hit, cover: hit ? '' : (top ? top.tagName + '.' + top.className : 'none'), disabled: !!el.disabled };
      }, text, sel, exact, nth, within);
    },
    async tap(text, opt) {
      let r = null;
      for (let i = 0; i < 25; i++) { r = await T.find(text, opt); if (!r.err && r.hit && !r.disabled) break; await T.sleep(120); }
      if (r.err) throw new Error('tap "' + text + '": ' + r.err);
      if (!r.hit) throw new Error('tap "' + text + '": covered by ' + r.cover);
      if (r.disabled) throw new Error('tap "' + text + '": disabled');
      await T.sleep(60);
      r = await T.find(text, opt);
      await T.lint('"' + text + '" 누르기 전');
      await page.mouse.click(r.x, r.y);
      await T.sleep(140);
      return r;
    },
    async has(text, within = 'body') {
      return page.evaluate((text, within) => { const els = Array.from(document.querySelectorAll(within)).filter((x) => !x.closest('.out')); const e = els[els.length - 1]; return !!e && (e.innerText || '').includes(text); }, text, within);
    },
    async wait(text, { within = 'body', ms = 8000, gone = false } = {}) {
      const t0 = Date.now();
      while (Date.now() - t0 < ms) { if ((await T.has(text, within)) !== gone) return true; await T.sleep(100); }
      throw new Error((gone ? 'still shows' : 'never showed') + ' "' + text + '" in ' + within);
    },
    async waitSel(sel, { ms = 8000, gone = false } = {}) {
      const t0 = Date.now();
      while (Date.now() - t0 < ms) { if (!!(await page.$(sel)) !== gone) return true; await T.sleep(100); }
      throw new Error((gone ? 'still present ' : 'never present ') + sel);
    },
    async shot(name) {
      await page.screenshot({ path: 'build/shots/' + name + '.png' });
      await T.lint(name);
    },
    // LINT=1 일 때만: 지금 화면의 배치를 살펴 처음 보는 문제를 한 줄씩 적는다(시험 통과 여부와는 별개)
    async lint(tag) {
      if (!process.env.LINT) return;
      for (const f of await lintLayout(page)) if (!seen.has(f)) { seen.add(f); console.log('   ~ ' + tag + ' — ' + f); }
    },
    // 저장은 0.3초 뒤에 몰아서 하므로 잠깐 기다렸다 읽는다
    state: async () => { await new Promise((r) => setTimeout(r, 420)); return page.evaluate(() => JSON.parse(localStorage.getItem('dalsum.state') || 'null')); },
    async close() { await browser.close(); srv.close(); },
  };
  return T;
}

// 배치 살피기(LINT=1 일 때 화면을 찍거나 버튼을 누르기 직전에 돈다)
//  · 글자만 든 버튼에서 글자가 왼쪽 끝에 붙고 오른쪽이 비어 있으면 가운데 맞춤을 빠뜨린 것으로 본다
//  · 세로로만 굴러가야 하는 화면이 가로로 넘치면 알린다
function lintLayout(page) {
  return page.evaluate(() => {
    const out = [];
    for (const b of document.querySelectorAll('button')) {
      const r = b.getBoundingClientRect();
      if (r.width < 24 || r.height < 16 || r.bottom < 0 || r.top > innerHeight || b.children.length || !b.textContent.trim()) continue;
      const range = document.createRange(); range.selectNodeContents(b);
      const t = range.getBoundingClientRect();
      const left = t.left - r.left, right = r.right - t.right;
      if (left < 3 && right > 12) out.push('왼쪽에 붙은 글자: "' + b.textContent.trim().slice(0, 14) + '" (' + (b.className || '-') + ' in .' + (b.parentElement.className || '-') + ') 왼 ' + Math.round(left) + ' / 오른 ' + Math.round(right));
    }
    const doc = document.scrollingElement;
    if (doc.scrollWidth > innerWidth + 1) out.push('가로로 넘침: 문서 ' + doc.scrollWidth + ' > ' + innerWidth);
    for (const el of document.querySelectorAll('.screen, .page-body, .sheet, .player, .onb')) {
      if (el.scrollWidth > el.clientWidth + 1) out.push('가로로 넘침: .' + el.className + ' ' + el.scrollWidth + ' > ' + el.clientWidth);
    }
    return out;
  });
}

// 작은 시험 틀: 단계 이름과 함께 통과/실패를 모은다
export function suite() {
  const res = [];
  return {
    res,
    async step(name, fn) {
      try { await fn(); res.push([name, true, '']); console.log('  ok  ' + name); }
      catch (e) { res.push([name, false, e.message]); console.log('  FAIL ' + name + ' — ' + e.message); if (this.recover) { try { await this.recover(name); } catch (x) {} } }
    },
    check(cond, msg) { if (!cond) throw new Error(msg); },
    done(errors) {
      const bad = res.filter((r) => !r[1]);
      console.log('\n' + (res.length - bad.length) + '/' + res.length + ' 단계 통과' + (errors && errors.length ? ' · 콘솔 오류 ' + errors.length + '건' : ' · 콘솔 오류 없음'));
      if (errors) errors.slice(0, 12).forEach((e) => console.log('   ! ' + e.slice(0, 300)));
      return bad.length === 0 && (!errors || errors.length === 0);
    },
  };
}

// 장면이 실제로 그림을 내는지: 장면이 그린 직후의 캔버스를 작은 2D 캔버스로 옮겨 빈 화면이 아닌지 센다.
// WebGL 캔버스는 화면에 내보내고 나면 비워지므로, 그린 바로 그 프레임 안에서 읽어야 한다(그래서 여러 프레임을 본다).
// 그리기를 쉬는 동안에는 어느 프레임에서도 빈 화면이 읽힌다.
export const drawn = (page, sel) => page.evaluate((sel) => new Promise((done) => {
  const cv = document.querySelector(sel); if (!cv) return done({ err: 'no canvas ' + sel, lit: 0, lum: 0 });
  const c2 = document.createElement('canvas'); c2.width = c2.height = 32; const g = c2.getContext('2d', { willReadFrequently: true });
  let n = 0, best = { lit: 0, lum: 0 };
  const look = () => {
    g.clearRect(0, 0, 32, 32); g.drawImage(cv, 0, 0, 32, 32);
    const d = g.getImageData(0, 0, 32, 32).data; let lit = 0, sum = 0;
    for (let i = 0; i < d.length; i += 4) { if (d[i + 3] > 8) lit++; sum += d[i] + d[i + 1] + d[i + 2]; }
    if (lit > best.lit) best = { lit, lum: Math.round(sum / (32 * 32 * 3)) };
    if (++n < 20) requestAnimationFrame(look); else done(best);
  };
  requestAnimationFrame(look);
}), sel);
