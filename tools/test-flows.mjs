// 주요 흐름 점검: 안내 명상 완주, 자유 명상, 호흡, 소리 섞기, 일기, 과정, 설정, 백업·복원, 다시 열기
import { readdirSync, readFileSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { open, suite } from './testlib.mjs';

const T = await open({ query: '?mocktts=20' }); const S = suite();
const page = T.page;
const dl = resolve('build/dl-' + Date.now()); mkdirSync(dl, { recursive: true });
const cdp = await page.createCDPSession();
await cdp.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: dl });
const pstat = () => page.evaluate(() => { const p = document.querySelector('.player'); return p ? p.className : ''; });
const backBtn = () => T.tap('뒤로', { exact: true });
S.recover = async (name) => { await T.shot('fail-' + S.res.length); await T.goto(); await T.sleep(500); };

await S.step('첫 만남', async () => {
  await T.goto(); await T.waitSel('.onb');
  await T.tap('시작하기'); await page.type('.onb input', '보리'); await T.tap('다음'); await T.tap('달숨 시작하기');
  await T.waitSel('.tabbar');
});

await S.step('안내 명상: 시트 → 재생 → 멈춤·이어서·다음 문장·접기 → 완주 → 기록', async () => {
  await T.tap('낮', { within: '.slot-tabs', exact: true });   // 오늘의 추천은 시각에 따라 달라진다: 언제 돌려도 같은 명상(낮)으로 시험한다
  await T.tap('시작하기', { within: '.hero' });
  await T.waitSel('.sheet');
  await T.tap('짧게', { within: '.sheet' });
  await T.tap('즐겨찾기에 담기', { within: '.sheet' });
  await T.shot('10-session-sheet');
  await T.tap('시작하기', { within: '.sheet' });
  await T.waitSel('.player.guided');
  await page.waitForFunction(() => { const p = document.querySelector('.player .caption p'); return p && p.textContent.length > 3; }, { timeout: 8000 });
  await T.shot('11-player-guided');
  await T.tap('잠시 멈춤', { exact: true }); await T.sleep(300);
  S.check((await pstat()).includes('paused'), '멈춤 상태가 아니다');
  const pos1 = await page.evaluate(() => document.querySelector('.scrub-t span').textContent);
  await T.sleep(700);
  S.check(pos1 === await page.evaluate(() => document.querySelector('.scrub-t span').textContent), '멈췄는데 시간이 흐른다');
  await T.tap('이어서', { exact: true }); await T.sleep(300);
  S.check(!(await pstat()).includes('paused'), '이어지지 않는다');
  const i1 = await page.evaluate(() => document.querySelectorAll('.scrub-t span')[1].textContent);
  await T.tap('다음 문장', { exact: true }); await T.sleep(250);
  S.check(i1 !== await page.evaluate(() => document.querySelectorAll('.scrub-t span')[1].textContent), '다음 문장으로 넘어가지 않는다');
  await T.tap('소리', { within: '.ctl2' }); await T.waitSel('.player .sheet');
  await T.shot('12-player-sound-sheet');
  await page.mouse.click(195, 60); await T.waitSel('.player .sheet', { gone: true });
  await T.tap('작게 접기', { exact: true }); await T.waitSel('.mini'); await T.waitSel('.player', { gone: true });
  await T.shot('13-mini');
  await T.tap('열기', { within: '.mini' }); await T.waitSel('.player.guided');
  await T.waitSel('.player.done', { ms: 60000 });
  await T.sleep(500); await T.shot('14-done');
  S.check(await T.has('잘 머물렀어요', '.player'), '마침 문구 없음');
  await T.tap('편안해요', { within: '.done-mood' }).catch(async () => { const lbl = await page.evaluate(() => Array.from(document.querySelectorAll('.done-mood .mood-btn')).map((b) => b.getAttribute('aria-label'))); await T.tap(lbl[3], { within: '.done-mood', exact: true }); });
  await T.tap('닫기', { within: '.player', exact: true }); await T.waitSel('.player', { gone: true });
  const st = await T.state();
  S.check(st.history.length === 1 && st.history[0].completed && st.history[0].sec >= 30, '기록이 남지 않았다: ' + JSON.stringify(st.history));
  S.check(st.favorites.length === 1, '즐겨찾기 저장 안 됨');
  S.check(st.moods.length === 1, '기분 저장 안 됨');
  S.check(Object.keys(st.badges).length >= 1, '첫 배지 없음');
});

await S.step('오늘 화면에 반영된다', async () => { await T.sleep(300); await T.shot('15-home-after'); S.check(!(await T.has('오늘 0분')), '오늘 시간이 0분 그대로'); });

await S.step('자유 명상: 시작 → 멈춤 → 마치기', async () => {
  await T.tap('자유 명상', { within: '.tools' }); await T.wait('자유 명상', { within: '.page-head' });
  await T.tap('1분 늘리기', { exact: true }); await T.shot('20-timer-setup');
  await T.tap('시작하기', { within: '.page' }); await T.waitSel('.player.timer'); await T.sleep(1500);
  await T.shot('21-player-timer');
  const t1 = await page.evaluate(() => document.querySelector('.stage-num b').textContent);
  await T.sleep(1300);
  S.check(t1 !== await page.evaluate(() => document.querySelector('.stage-num b').textContent), '남은 시간이 줄지 않는다');
  await T.tap('잠시 멈춤', { exact: true }); await T.sleep(200); await T.tap('이어서', { exact: true });
  await T.tap('마치기', { within: '.ctl2' }); await T.waitSel('.player', { gone: true });
  await backBtn();
});

await S.step('호흡: 준비 → 단계가 바뀐다 → 마치기', async () => {
  await T.tap('호흡', { within: '.tools', exact: true }); await T.wait('호흡', { within: '.page-head' });
  await T.shot('22-breath-setup');
  await T.tap('시작하기', { within: '.page' }); await T.waitSel('.player.breath');
  await T.wait('준비', { within: '.stage-num', ms: 2500 });
  await page.waitForFunction(() => { const b = document.querySelector('.stage-num b'); return b && /들이쉬기|멈추기|내쉬기/.test(b.textContent); }, { timeout: 8000 });
  await T.sleep(600); await T.shot('23-player-breath');
  const sc = await page.evaluate(() => document.querySelector('.player .orb').style.transform);
  S.check(/scale\(/.test(sc), '달이 숨에 맞춰 움직이지 않는다: ' + sc);
  await T.tap('마치기', { within: '.ctl2' }); await T.waitSel('.player', { gone: true });
  await backBtn();
});

await S.step('소리 섞기: 켜기 → 크기 → 잠들면 끄기 → 저장 → 모두 끄기', async () => {
  await T.tap('소리', { within: '.tools', exact: true }); await T.wait('소리', { within: '.page-head' });
  const names = await page.evaluate(() => Array.from(document.querySelectorAll('.sound b')).map((b) => b.textContent));
  S.check(names.length === 20, '소리 20가지가 아니다: ' + names.length);
  await T.tap(names[0] + ' 켜기', { exact: true });
  await page.waitForFunction(() => { const s = document.querySelector('.sound.on'); return s && !s.classList.contains('loading'); }, { timeout: 60000 });
  await T.tap(names[5] + ' 켜기', { exact: true });
  await page.waitForFunction(() => document.querySelectorAll('.sound.on:not(.loading)').length === 2, { timeout: 60000 });
  await T.waitSel('.mini');
  await T.tap('30분', { within: '.mixer', exact: true }); await T.wait('분 뒤', { within: '.mini' });
  await T.shot('24-sounds');
  await T.tap('이 섞음 저장'); await page.type('.mixer input[type=text]', '밤 기차'); await T.tap('저장', { within: '.mixer', exact: true });
  await T.wait('밤 기차', { within: '.page' });
  await T.tap('모두 끄기'); await T.waitSel('.mini', { gone: true });
  S.check((await T.state()).mixes.length === 1, '섞음 저장 안 됨');
  await T.tap('밤 기차', { sel: 'button.row-main' }); await T.waitSel('.mini'); await T.tap('끄기', { within: '.mini', exact: true }); await T.waitSel('.mini', { gone: true });
  await backBtn();
});

await S.step('일기: 쓰기 → 저장 → 목록·달력·흐름', async () => {
  await T.tap('일기', { within: '.tabbar', exact: true });
  await T.tap('새 일기 쓰기', { exact: true }); await T.wait('새 일기', { within: '.page-head' });
  const moods = await page.evaluate(() => Array.from(document.querySelectorAll('.page .mood-btn')).map((b) => b.getAttribute('aria-label')));
  await T.tap(moods[3], { within: '.page', exact: true });
  await T.tap(await page.evaluate(() => document.querySelector('.page .chips .chip').textContent), { within: '.page .chips' });
  await page.type('.page textarea', '저녁에 숨을 세었더니 어깨가 내려갔다.');
  await page.type('.page input[aria-label^="고마운 것"]', '따뜻한 보리차');
  await T.shot('30-journal-edit');
  await T.tap('저장하기'); await T.waitSel('.page-layer', { gone: true });
  await T.wait('어깨가 내려갔다'); await T.shot('31-journal-list');
  await T.tap('달력', { sel: '[role=tab]', exact: true }); await T.sleep(300); await T.shot('32-journal-cal');
  await T.tap('흐름', { sel: '[role=tab]', exact: true }); await T.sleep(300); await T.shot('33-journal-flow');
  S.check(!!(await page.$('svg.flow')), '흐름 그림 없음');
  await T.tap('목록', { sel: '[role=tab]', exact: true });
});

await S.step('일기: 쓰다 나가면 한 번 막는다', async () => {
  await T.tap('새 일기 쓰기', { exact: true }); await page.type('.page textarea', '지울 글');
  await backBtn(); await T.waitSel('.dialog'); await T.shot('34-guard');
  await T.tap('취소', { within: '.dialog', exact: true }); await T.waitSel('.dialog', { gone: true });
  S.check(!!(await page.$('.page-layer')), '취소했는데 페이지가 닫혔다');
  await page.goBack(); await T.waitSel('.dialog');
  await T.tap('나가기', { within: '.dialog', exact: true }); await T.waitSel('.page-layer', { gone: true });
  S.check((await T.state()).journal.length === 1, '일기 수가 다르다');
});

await S.step('둘러보기: 찾기 · 거르기 · 주제 페이지', async () => {
  await T.tap('둘러보기', { within: '.tabbar', exact: true });
  await page.type('.search input', '잠'); await T.sleep(300); await T.shot('40-search');
  S.check((await page.$$('.srow')).length > 0, '찾은 결과가 없다');
  await T.tap('지우기', { within: '.search', exact: true });
  await T.tap('즐겨찾기', { within: '.filters', exact: true }); await T.sleep(250);
  S.check((await page.$$('.srow')).length === 1, '즐겨찾기 1편이 아니다');
  await T.tap('이야기', { within: '.filters', exact: true }); await T.sleep(250);
  S.check((await page.$$('.srow')).length >= 1, '이야기가 없다');
  await T.tap('전체', { within: '.filters', exact: true });
  await T.tap('모두', { nth: 0 }); await T.waitSel('.page-layer'); await T.sleep(300); await T.shot('41-category');
  await backBtn();
});

await S.step('과정: 21일 시작 · 1일차 완주 → 진행 표시', async () => {
  await T.tap('과정', { within: '.tabbar', exact: true });
  await T.tap('오늘부터 시작'); await T.waitSel('.stamps'); await T.sleep(200); await T.shot('50-challenge');
  await T.tap('처음 만나는 명상'); await T.waitSel('.page-layer'); await T.sleep(300); await T.shot('51-course');
  await T.tap('1일차'); await T.waitSel('.sheet'); S.check(!!(await page.$('.sheet .lesson')), '오늘의 배움 글이 없다');
  await T.tap('짧게', { within: '.sheet' }); await T.tap('시작하기', { within: '.sheet' });
  await T.waitSel('.player.done', { ms: 90000 });
  S.check(await T.has('1일차', '.player'), '과정 표시 없음');
  await T.tap('닫기', { within: '.player', exact: true });
  const st = await T.state();
  S.check(st.courses.start7 && st.courses.start7.done.length === 1, '과정 진행 저장 안 됨: ' + JSON.stringify(st.courses));
  await T.sleep(300); await T.shot('52-course-after');
  await backBtn();
});

await S.step('나: 통계 · 기록 · 배지 · 즐겨찾기', async () => {
  await T.tap('나', { within: '.tabbar', exact: true }); await T.sleep(300); await T.shot('60-me');
  await T.tap('기록', { within: '.menu' }); await T.wait('기록', { within: '.page-head' }); await T.sleep(200); await T.shot('61-history');
  S.check((await page.$$('.page .row')).length >= 2, '기록 줄이 없다'); await backBtn();
  await T.tap('배지', { within: '.menu' }); await T.sleep(250); await T.shot('62-badges'); S.check((await page.$$('.badge.on')).length >= 1, '받은 배지 없음'); await backBtn();
  await T.tap('즐겨찾기', { within: '.menu' }); await T.sleep(250); S.check((await page.$$('.page .srow')).length === 1, '즐겨찾기 1편 아님'); await backBtn();
});

let backupFile = '';
await S.step('설정: 어두운 화면 · 값 바꾸기 · 백업 파일', async () => {
  await T.tap('설정', { within: '.menu' }); await T.wait('설정', { within: '.page-head' });
  await T.shot('70-settings-light');
  await T.tap('어둡게', { sel: '[role=tab]', exact: true }); await T.sleep(300);
  S.check(await page.evaluate(() => document.documentElement.getAttribute('data-theme')) === 'dark', '어두운 화면으로 안 바뀜');
  await T.shot('71-settings-dark');
  await T.tap('자막', { sel: '[role=switch]', exact: true });
  S.check((await T.state()).settings.subtitles === false, '자막 끄기 저장 안 됨');
  await T.tap('자막', { sel: '[role=switch]', exact: true });
  await T.tap('백업 파일 만들기'); await T.sleep(1200);
  const f = readdirSync(dl).filter((n) => n.endsWith('.json'));
  S.check(f.length === 1, '백업 파일이 내려오지 않았다');
  backupFile = resolve(dl, f[0]);
  const b = JSON.parse(readFileSync(backupFile, 'utf8'));
  S.check(b.app === 'dalsum' && b.state && b.state.history.length === 2 && b.state.journal.length === 1, '백업 내용이 다르다');
});

await S.step('알림 · 정보 페이지', async () => {
  await T.tap('알림', { within: '.page', exact: true }); await T.wait('알림', { within: '.page-head' });
  await T.tap('아침 알림', { sel: '[role=switch]' }).catch(async () => { const l = await page.evaluate(() => document.querySelector('.remind [role=switch]').getAttribute('aria-label')); await T.tap(l, { sel: '[role=switch]', exact: true }); });
  await T.sleep(200); await T.shot('72-reminders');
  S.check((await T.state()).reminders.some((r) => r.enabled), '알림 켜기 저장 안 됨');
  await backBtn();
  await T.tap('달숨 정보', { within: '.page' }); await T.wait('달숨 정보', { within: '.page-head' }); await T.sleep(200); await T.shot('73-about'); await backBtn();
});

await S.step('모두 지우기 → 백업에서 복원', async () => {
  await T.tap('모든 자료 지우기'); await T.waitSel('.dialog'); await T.tap('모두 지우기', { within: '.dialog', exact: true });
  await T.waitSel('.dialog', { gone: true });
  const wiped = await T.state();
  S.check(wiped.history.length === 0 && wiped.journal.length === 0 && !wiped.profile.name && wiped.onboarded, '지워지지 않았다');
  S.check(await page.evaluate(() => document.documentElement.getAttribute('data-theme')) !== null, '화면 설정이 풀렸다');
  const [fc] = await Promise.all([page.waitForFileChooser({ timeout: 8000 }), T.tap('백업에서 복원')]);
  await fc.accept([backupFile]);
  await T.waitSel('.dialog'); await T.tap('복원하기', { within: '.dialog', exact: true }); await T.sleep(500);
  const st = await T.state();
  S.check(st.history.length === 2 && st.journal.length === 1 && st.profile.name === '보리' && st.settings.theme === 'dark', '복원 내용이 다르다');
});

await S.step('다시 열어도 그대로 · 뒤로 가기', async () => {
  await T.goto(); await T.waitSel('.tabbar'); S.check(!(await page.$('.onb')), '다시 첫 만남이 뜬다');
  S.check(await T.has('보리'), '이름이 사라졌다');
  await T.tap('설정', { exact: true }); await T.waitSel('.page-layer');
  await page.goBack(); await T.waitSel('.page-layer', { gone: true });
  await T.tap('나', { within: '.tabbar', exact: true }); await page.goBack(); await T.sleep(300);
  S.check(await page.evaluate(() => document.querySelector('.tabbar button.on span').textContent) === '오늘', '뒤로 가기가 첫 탭으로 안 간다');
  await T.shot('80-home-dark');
});

const ok = S.done(T.errors);
await T.close();
process.exit(ok ? 0 : 1);
