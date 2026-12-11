// 1차 점검: 첫 만남 → 오늘 화면 → 다섯 탭을 열어 보고 화면을 찍는다
import { open, suite } from './testlib.mjs';
const T = await open(); const S = suite();
await S.step('첫 화면이 뜬다', async () => { await T.goto(); await T.waitSel('.onb'); await T.sleep(700); await T.shot('01-onboarding'); });
await S.step('첫 만남 세 단계를 지난다', async () => {
  await T.tap('시작하기');
  await T.page.type('.onb input', '보리');
  await T.tap('15분');
  await T.tap('다음');
  await T.tap('들어 보기');
  await T.sleep(400);
  await T.shot('01b-onboarding-voice');
  await T.tap('달숨 시작하기');
  await T.waitSel('.tabbar');
});
await S.step('오늘 화면', async () => { await T.sleep(600); await T.shot('02-home'); S.check(await T.has('보리'), '이름이 인사말에 없다'); const st = await T.state(); S.check(st && st.onboarded && st.profile.goalMin === 15, '상태 저장 안 됨'); });
for (const [label, name] of [['둘러보기', '03-explore'], ['과정', '04-programs'], ['일기', '05-journal'], ['나', '06-me']]) {
  await S.step('탭: ' + label, async () => { await T.tap(label, { within: '.tabbar', exact: true }); await T.sleep(500); await T.shot(name); });
}
const ok = S.done(T.errors);
await T.close();
process.exit(ok ? 0 : 1);
