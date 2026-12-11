// iOS 경로 점검: 화면 쪽 코드가 기기 쪽과 주고받는 약속을 가짜 기기(tools/fake-ios.js)로 확인한다.
// 여기서 확인하는 것은 화면 쪽 절반이다. Objective-C 쪽(ios/main.m)은 같은 약속대로 썼지만 실제 기기에서만 검증할 수 있다.
import { readFileSync } from 'node:fs';
import { open, suite } from './testlib.mjs';

const T = await open({ query: '' }); const S = suite();
const page = T.page;
await page.evaluateOnNewDocument(readFileSync('tools/fake-ios.js', 'utf8'));
// iOS 는 기울기 값을 쓰기 전에 허락을 구해야 한다. 진짜 앱(ios/main.m)처럼 묻는 창 없이 허락하고, 몇 번 구했는지만 센다
await page.evaluateOnNewDocument(() => { window.__ask = 0; if (window.DeviceOrientationEvent) window.DeviceOrientationEvent.requestPermission = () => { window.__ask++; return Promise.resolve('granted'); }; });
const fake = (fn, ...args) => page.evaluate(fn, ...args);
const sent = (m) => page.evaluate((m) => window.__fake.sent(m), m);
const count = async (m) => (await sent(m)).length;
const saved = async () => { await page.evaluate(() => new Promise((r) => setTimeout(r, 450))); return page.evaluate(() => JSON.parse(window.__fake.saved || 'null')); };
const until = (fn, ms = 8000, ...args) => page.waitForFunction(fn, { timeout: ms }, ...args);
const pstat = () => page.evaluate(() => { const p = document.querySelector('.player'); return p ? p.className : ''; });
const backBtn = () => T.tap('뒤로', { exact: true });
const openSession = async (title) => {
  await T.tap('둘러보기', { within: '.tabbar', exact: true });
  if (await page.$eval('.search input', (i) => i.value.length > 0)) await T.tap('지우기', { within: '.search', exact: true });
  await page.type('.search input', title); await T.sleep(300);
  await T.tap(title, { sel: '.srow' }); await T.waitSel('.sheet');
};
S.recover = async () => { await T.shot('ios-fail-' + S.res.length); await T.goto(''); await T.sleep(600); };

await S.step('가짜 기기로 켜진다 · 저장과 종소리 파일이 기기 쪽으로 간다', async () => {
  await T.goto(''); await T.waitSel('.onb');
  S.check(await page.evaluate(() => document.documentElement.classList.contains('k-ios')), 'iOS로 인식하지 않는다');
  await T.tap('시작하기'); await page.type('.onb input', '보리'); await T.tap('다음'); await T.tap('달숨 시작하기');
  await T.waitSel('.tabbar');
  const st = await saved();
  S.check(st && st.onboarded === true, '기기 쪽에 저장되지 않았다');
  S.check(await page.evaluate(() => localStorage.getItem('dalsum.state') === null), '브라우저 저장소에도 썼다');
  S.check((await count('reminders.set')) >= 1, '알림 목록을 넘기지 않았다');
  await until(() => window.__fake.files.bell_bowl && window.__fake.files.bell_chime, 20000);
  const b = await fake(() => window.__fake.files.bell_bowl);
  S.check(b.riff && b.ch === 1 && b.sr === 32000 && b.data > 200000, '종소리 파일이 이상하다: ' + JSON.stringify(b));
});

await S.step('배경음: 계산해서 파일로 넘기고 기기 쪽에서 튼다 · 잠들면 끄기', async () => {
  await T.tap('소리', { within: '.tools', exact: true }); await T.wait('소리', { within: '.page-head' });
  const names = await page.evaluate(() => Array.from(document.querySelectorAll('.sound b')).map((b) => b.textContent));
  await T.tap(names[0] + ' 켜기', { exact: true });
  await until(() => Object.keys(window.__fake.loops).length === 1, 90000);
  const it = (await sent('audio.mix')).pop().a.items[0];
  const f = await fake((k) => window.__fake.files[k], it.files[0]);
  S.check(f && f.riff && f.ch === 2 && f.sr >= 22050 && f.data > 500000, '올린 파일이 WAV가 아니다: ' + JSON.stringify(f));
  S.check((await sent('audio.put')).filter((x) => x.a.key === it.files[0]).every((x) => x.a.len <= 720 * 1024), '조각이 너무 크다');
  S.check((await count('playback.start')) === 1, '재생 표시를 시작하지 않았다');
  await T.waitSel('.mini');
  await T.tap('30분', { within: '.mixer', exact: true }); await T.wait('분 뒤', { within: '.mini' });
  const fd = (await sent('audio.fade')).pop();
  S.check(fd && fd.a.fade === 30 && Math.abs(fd.a.at - fd.c - 1800) < 2, '끄기 계획이 다르다: ' + JSON.stringify(fd));
  // 소리를 하나 더 켜도 끄기 계획은 그대로여야 한다
  await T.tap(names[5] + ' 켜기', { exact: true });
  await until(() => Object.keys(window.__fake.loops).length === 2, 90000);
  S.check(await fake(() => !!window.__fake.fade), '소리를 더 켰더니 끄기 계획이 사라졌다');
  await fake(() => window.__fake.sleep(1800 + 60));
  await T.waitSel('.mini', { gone: true });
  S.check(await fake(() => Object.keys(window.__fake.loops).length === 0 && !window.__fake.running), '기기 쪽이 끝나지 않았다');
  S.check(!(await page.$('.sound.on')), '소리 목록에 켜진 표시가 남았다');
  S.check((await count('playback.stop')) >= 1, '재생 표시를 내리지 않았다');
  await backBtn();
});

await S.step('안내 명상: 말·종·마무리를 기기에 맡긴다 · 멈춤 · 잠금 화면 버튼 · 문장 건너뛰기', async () => {
  await fake(() => { window.__fake.opts.speak = 5; });
  await openSession('숨 세기');
  await T.tap('짧게', { within: '.sheet' });
  await T.tap('시작하기', { within: '.sheet' }); await T.waitSel('.player.guided');
  await until(() => window.__fake.sent('tts.play').length === 1);
  const tp = (await sent('tts.play'))[0];
  S.check(tp.a.lead === 3 && tp.a.start === 0 && tp.a.items.length > 5, '읽기 요청이 다르다: ' + JSON.stringify({ lead: tp.a.lead, n: tp.a.items.length }));
  S.check(tp.a.end && tp.a.end.bell === 'bell_bowl' && Math.abs(tp.a.end.fadeAt - 3.8) < 0.01 && tp.a.end.fade === 6, '끝난 뒤 계획이 다르다: ' + JSON.stringify(tp.a.end));
  await until(() => window.__fake.played.some((x) => x.key === 'bell_bowl'));
  await until(() => { const p = document.querySelector('.player .caption p'); return p && p.textContent.length > 3; }, 9000);
  await until(() => Object.keys(window.__fake.loops).length === 1, 90000);
  // 화면의 멈춤 버튼: 말을 끊지 않고 기기 쪽에서 통째로 멈춘다
  await T.tap('잠시 멈춤', { exact: true }); await T.sleep(300);
  S.check((await pstat()).includes('paused'), '멈춤 상태가 아니다');
  S.check((await count('playback.pause')) === 1 && (await count('tts.stop')) === 0, '멈춤을 기기 쪽에 맡기지 않았다');
  const c1 = await fake(() => window.__fake.clock()); await T.sleep(500);
  S.check(c1 === await fake(() => window.__fake.clock()), '멈췄는데 엔진 시계가 간다');
  await T.tap('이어서', { exact: true }); await T.sleep(300);
  S.check(!(await pstat()).includes('paused') && (await count('playback.resume')) === 1 && (await count('tts.play')) === 1, '이어 읽기가 다르다');
  // 잠금 화면 버튼: 기기 쪽이 이미 멈췄으므로 화면은 따라가기만 한다
  await fake(() => window.__fake.remote('pause')); await T.sleep(300);
  S.check((await pstat()).includes('paused') && (await count('playback.pause')) === 1, '잠금 화면 멈춤을 따라가지 않았다');
  // 멈춘 채 다음 문장으로: 이을 때 그 문장부터 새로 읽는다
  const i0 = await page.evaluate(() => document.querySelectorAll('.scrub-t span')[1].textContent);
  await T.tap('다음 문장', { exact: true }); await T.sleep(250);
  S.check(i0 !== await page.evaluate(() => document.querySelectorAll('.scrub-t span')[1].textContent), '다음 문장으로 넘어가지 않는다');
  await fake(() => window.__fake.remote('play')); await T.sleep(400);
  S.check(!(await pstat()).includes('paused'), '잠금 화면 재생을 따라가지 않았다');
  const tps = await sent('tts.play');
  S.check(tps.length === 2 && tps[1].a.start >= 1 && tps[1].a.lead === 0 && (await count('tts.stop')) === 1, '건너뛴 문장부터 읽지 않는다: ' + JSON.stringify(tps.map((x) => x.a.start)));
  // 화면이 15분 꺼져 있는 사이 기기 쪽에서 안내가 끝난다
  const fxBefore = (await sent('audio.fx')).length;
  await fake(() => window.__fake.sleep(900));
  await T.waitSel('.player.done', { ms: 8000 });
  const info = await fake(() => ({ end: window.__fake.spoken, played: window.__fake.played.filter((x) => x.key === 'bell_bowl').length, loops: Object.keys(window.__fake.loops).length, last: window.__fake.last }));
  S.check(info.played === 2 && (await sent('audio.fx')).length === fxBefore, '끝 종이 한 번만 울려야 한다: ' + JSON.stringify(info));
  S.check(info.loops === 0, '배경음이 꺼지지 않았다');
  await T.tap('닫기', { within: '.player', exact: true }); await T.waitSel('.player', { gone: true });
  const st = await saved();
  const h = st.history[0];
  S.check(st.history.length === 1 && h.completed && h.sid === 'b-count' && h.sec >= 30, '기록이 다르다: ' + JSON.stringify(st.history));
  S.check(Math.abs(h.at - info.end.wall) < 1500 && h.at < Date.now() - 60000, '끝난 때가 기록 시각이 아니다');
  S.check(st.pending === null && info.last.completed === true, '진행 메모가 남았다');
});

await S.step('잠들기 명상: 안내가 끝난 뒤 배경음이 이어지다 꺼진다', async () => {
  await fake(() => { window.__fake.opts.speak = 0.04; });
  const t0 = await count('tts.play');
  await openSession('하루 내려놓기');
  await T.tap('시작하기', { within: '.sheet' }); await T.waitSel('.player.guided');
  await until((n) => window.__fake.sent('tts.play').length === n + 1, 8000, t0);
  const e = (await sent('tts.play')).pop().a.end;
  S.check(Math.abs(e.fadeAt - (3.8 + 20 * 60)) < 0.01 && e.fade === 45, '잠들기 뒤 계획이 다르다: ' + JSON.stringify(e));
  await until(() => Object.keys(window.__fake.loops).length === 1, 90000);
  // 이번에는 화면이 켜진 채 안내가 끝난다(알림으로 전해지는 길)
  await T.waitSel('.player.done', { ms: 30000 });
  S.check(await T.has('20분 더 흐르다가', '.player'), '배경음이 이어진다는 안내가 없다');
  const a = await fake(() => ({ fade: window.__fake.fade, end: window.__fake.spoken, loops: Object.keys(window.__fake.loops).length, active: window.__fake.session.active }));
  S.check(a.fade && Math.abs(a.fade.at - (a.end.at + 3.8 + 1200)) < 0.02 && a.fade.fade === 45 && a.loops === 1 && a.active, '기기 쪽 계획이 달라졌다: ' + JSON.stringify(a));
  await T.tap('닫기', { within: '.player', exact: true }); await T.waitSel('.player', { gone: true });
  await T.waitSel('.mini'); await T.wait('분 뒤', { within: '.mini' });
  await fake(() => window.__fake.sleep(1300));
  await T.waitSel('.mini', { gone: true });
  S.check(await fake(() => Object.keys(window.__fake.loops).length === 0), '배경음이 꺼지지 않았다');
  await fake(() => { window.__fake.opts.speak = 2; });
});

await S.step('자유 명상: 끝 종과 마무리를 기기에 맡긴다', async () => {
  await T.tap('오늘', { within: '.tabbar', exact: true });
  await T.tap('자유 명상', { within: '.tools' }); await T.wait('자유 명상', { within: '.page-head' });
  const n0 = (await sent('audio.fade')).length;
  await T.tap('시작하기', { within: '.page' }); await T.waitSel('.player.timer');
  await until((n) => window.__fake.sent('audio.fade').length > n, 8000, n0);
  const fd = (await sent('audio.fade')).pop().a;
  S.check(Math.abs(fd.at - fd.ref - 6.5) < 0.01 && fd.fade === 5, '마무리 계획이 다르다: ' + JSON.stringify(fd));
  await until(() => window.__fake.sent('audio.fx').reduce((n, x) => n + x.a.items.filter((i) => i.key === 'bell_bowl' && i.at > 0).length, 0) >= 4);
  const bells = (await sent('audio.fx')).flatMap((x) => x.a.items).filter((i) => i.key === 'bell_bowl' && i.at > fd.ref - 601).map((i) => +(i.at - fd.ref).toFixed(1));
  S.check(JSON.stringify(bells.slice(-4)) === JSON.stringify([-600, 0, 2.6, 5.2]), '종 예약 시각이 다르다: ' + JSON.stringify(bells));
  await T.sleep(600);
  await fake(() => window.__fake.sleep(600 + 30));
  await T.waitSel('.player.done', { ms: 8000 });
  await T.tap('닫기', { within: '.player', exact: true }); await T.waitSel('.player', { gone: true });
  const st = await saved();
  const h = st.history[0];
  S.check(h.kind === 'timer' && h.completed && Math.abs(h.sec - 600) <= 1, '기록이 다르다: ' + JSON.stringify(h));
  await backBtn();
});

await S.step('앱이 꺼졌다 켜져도 끝까지 한 명상은 기록에 남는다', async () => {
  await T.tap('자유 명상', { within: '.tools' }); await T.wait('자유 명상', { within: '.page-head' });
  const h0 = (await saved()).history.length;
  await T.tap('시작하기', { within: '.page' }); await T.waitSel('.player.timer');
  await until(() => { try { return !!JSON.parse(window.__fake.saved).pending; } catch (e) { return false; } }, 5000);
  await until(() => !!window.__fake.fade, 5000);
  await fake(() => window.__fake.kill(600 + 30));
  await page.reload({ waitUntil: 'load' }); await T.waitSel('.tabbar');
  await until((n) => { try { return JSON.parse(window.__fake.saved).history.length === n + 1; } catch (e) { return false; } }, 6000, h0);
  const st = await saved();
  const h = st.history[0];
  S.check(h.kind === 'timer' && h.completed && Math.abs(h.sec - 600) <= 1 && st.pending === null, '되살린 기록이 다르다: ' + JSON.stringify(h));
  S.check(!(await page.$('.player')) && !(await page.$('.mini')), '다시 켰는데 재생 화면이 떠 있다');
});

await S.step('호흡: 신호음을 미리 예약하고, 그만두면 모두 거둔다', async () => {
  await T.tap('호흡', { within: '.tools', exact: true }); await T.wait('호흡', { within: '.page-head' });
  await T.tap('시작하기', { within: '.page' }); await T.waitSel('.player.breath');
  await until(() => window.__fake.sent('audio.fx').some((x) => x.a.items.some((i) => /^tone_/.test(i.key))), 15000);
  const tones = (await sent('audio.fx')).flatMap((x) => x.a.items).filter((i) => /^tone_/.test(i.key));
  const keys = Array.from(new Set(tones.map((i) => i.key))).sort(); // 도착 순서와 상관없이 들숨 음(196→294)을 앞에 둔다
  S.check(tones.length >= 10 && keys.length === 2 && /^tone_196_294_\d+$/.test(keys[0]) && /^tone_294_196_\d+$/.test(keys[1]), '신호음 예약이 다르다: ' + tones.length + ' ' + keys.join(','));
  const tf = await fake((k) => window.__fake.files[k], keys[0]);
  S.check(tf && tf.riff && tf.ch === 1, '신호음 파일이 없다');
  // 파일이 준비되는 대로 묶어 보내므로 도착 순서는 시각 순서가 아니다. 시각으로 줄 세우면 들숨·날숨 음이 번갈아 나와야 한다.
  const order = tones.slice().sort((x, y) => x.at - y.at).map((t) => keys.indexOf(t.key));
  S.check(order.every((k, i) => k === i % 2), '들숨·날숨 음이 번갈아 예약되지 않았다: ' + order.join(''));
  const h0 = (await saved()).history.length;
  const n = { fx: await count('audio.cancelFx'), fade: await count('audio.cancelFade'), stop: await count('audio.stopAll'), pb: await count('playback.stop') };
  await T.tap('마치기', { within: '.ctl2' }); await T.waitSel('.player', { gone: true });
  S.check((await count('audio.cancelFx')) > n.fx && (await count('audio.cancelFade')) > n.fade && (await count('audio.stopAll')) > n.stop && (await count('playback.stop')) > n.pb, '그만둘 때 기기 쪽 예약을 거두지 않았다');
  S.check(await fake(() => window.__fake.fx.length === 0 && !window.__fake.fade), '예약이 남아 있다');
  S.check((await saved()).history.length === h0, '30초도 안 한 호흡이 기록됐다');
});

await S.step('쉬는 중의 미리듣기: 기기 쪽이 스스로 깨어나 소리를 내고 다시 쉰다', async () => {
  await until(() => !window.__fake.running, 8000); // 그만둔 뒤 1초쯤 지나면 기기 쪽이 쉰다
  await backBtn(); // 호흡 화면에서 나온다
  await T.tap('나', { within: '.tabbar', exact: true });
  await T.tap('설정', { within: '.top-actions', exact: true }); await T.wait('설정', { within: '.page-head' });
  const n = { tts: await count('tts.play'), pb: await count('playback.start'), h: (await saved()).history.length };
  await T.tap('들어 보기');
  await until((k) => window.__fake.sent('tts.play').length === k + 1 && window.__fake.running, 5000, n.tts);
  const tp = (await sent('tts.play')).pop().a;
  S.check(tp.items.length === 1 && tp.items[0].t.length > 5 && tp.end === null && tp.lead === 0, '미리듣기 요청이 다르다: ' + JSON.stringify(tp).slice(0, 200));
  await until(() => window.__fake.tts && window.__fake.tts.ended && !window.__fake.running, 9000);
  // 종소리를 고르면 한 번 울린다(쉬고 있던 기기 쪽이 깨어나서)
  const p0 = await fake(() => window.__fake.played.length);
  const bell = await page.evaluate(() => {
    const row = Array.from(document.querySelectorAll('.row')).find((r) => { const b = r.querySelector('.row-main b'); return b && b.textContent === '종소리'; });
    if (!row) return '';
    row.querySelector('.chips').id = 'bellchips';
    const c = Array.from(row.querySelectorAll('.chip')).filter((x) => x.getAttribute('aria-pressed') !== 'true' && x.textContent.trim() !== '끔');
    return c.length ? c[c.length - 1].textContent.trim() : '';
  });
  S.check(!!bell, '종소리 목록이 없다');
  await T.tap(bell, { within: '#bellchips', exact: true });
  await until((k) => window.__fake.played.length === k + 1, 20000, p0);
  const rung = await fake(() => window.__fake.played[window.__fake.played.length - 1]);
  S.check(/^bell_/.test(rung.key), '울린 것이 종이 아니다: ' + JSON.stringify(rung));
  await until(() => !window.__fake.running, 6000);
  S.check((await count('playback.start')) === n.pb && (await saved()).history.length === n.h, '미리듣기가 재생·기록으로 남았다');
});

await S.step('기울기: 처음 누르는 순간 한 번만 허락을 구하고, 값이 들어온 뒤에야 기울이기 안내가 나온다', async () => {
  const awake = async () => { if (await page.$('.scenery.quiet')) { await page.mouse.click(195, 420); await T.sleep(900); } };
  await T.goto(); await T.waitSel('.tabbar'); await T.waitSel('.hero .scn.on', { ms: 40000 });
  S.check((await fake(() => window.__ask)) === 0, '누르기도 전에 기울기 허락을 구했다');
  await T.tap('풍경', { within: '.tools' }); await T.waitSel('.scenery'); await T.waitSel('.scenery-scn.on', { ms: 40000 });
  S.check((await fake(() => window.__ask)) === 1, '처음 누를 때 기울기 허락을 한 번 구하지 않았다: ' + (await fake(() => window.__ask)));
  await awake();
  S.check(!(await T.has('기울이면', '.scenery')), '기울기 값이 오기도 전에 기울이기 안내가 나왔다');
  await fake(() => { for (const g of [2, 8, 14]) window.dispatchEvent(new DeviceOrientationEvent('deviceorientation', { alpha: 0, beta: 35, gamma: g })); });
  await T.sleep(400); await awake();
  S.check(await T.has('기울이면', '.scenery'), '기울기 값이 들어왔는데 기울이기 안내가 없다');
  S.check((await fake(() => window.__ask)) === 1, '기울기 허락을 여러 번 구했다: ' + (await fake(() => window.__ask)));
  await awake(); await T.tap('뒤로', { within: '.scenery-top' }); await T.waitSel('.scenery', { gone: true });
});

const ok = S.done(T.errors);
await T.close();
process.exit(ok ? 0 : 1);
