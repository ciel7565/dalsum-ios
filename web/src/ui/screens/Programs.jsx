import { Icon } from '../icons.jsx';
import { Cover } from '../art.jsx';
import { Page, Section } from '../common.jsx';
import { nav } from '../ui.js';
import { useStore, actions, challengeInfo } from '../../store.js';
import { COURSES, courseById, sessionById, CHALLENGE_DAYS } from '../../data/catalog.js';

function Challenge() {
  useStore();
  const c = challengeInfo();
  if (!c) {
    return (
      <section class="card challenge">
        <span class="eyebrow">{CHALLENGE_DAYS}일 습관 만들기</span>
        <h3>하루 한 번, {CHALLENGE_DAYS}일 동안</h3>
        <p>명상이든 호흡이든 하루에 한 번만 하면 도장이 찍힙니다. 빠진 날이 있어도 이어 갈 수 있어요.</p>
        <button class="btn sm" onClick={() => { actions.challengeStart(); nav.toast('오늘부터 ' + CHALLENGE_DAYS + '일을 시작해요'); }}>오늘부터 시작</button>
      </section>
    );
  }
  return (
    <section class="card challenge">
      <span class="eyebrow">{CHALLENGE_DAYS}일 습관 만들기</span>
      <h3>{c.finished ? (c.done >= CHALLENGE_DAYS ? '모든 날을 채웠어요' : c.done + '일을 채우고 마쳤어요') : c.done + '일째 도장'}</h3>
      <div class="stamps" aria-label={c.done + '일 완료'}>
        {c.stamps.map((s, i) => <span class={'stamp' + (s.ok ? ' ok' : '') + (s.today ? ' today' : '') + (s.past && !s.ok ? ' miss' : '')}>{s.ok ? <Icon name="check" size={13} sw={2.6} /> : i + 1}</span>)}
      </div>
      <button class="link" onClick={() => nav.confirm({ title: c.finished ? '새로 시작할까요?' : '도전을 그만둘까요?', body: '지금까지의 도장은 사라지지만 명상 기록은 그대로 남습니다.', ok: c.finished ? '새로 시작' : '그만두기', danger: !c.finished, onOk: () => { if (c.finished) actions.challengeStart(); else actions.challengeStop(); } })}>{c.finished ? '새로 시작하기' : '그만두기'}</button>
    </section>
  );
}

export function Programs() {
  const st = useStore();
  return (
    <div class="screen">
      <header class="top"><h1 class="top-title">과정</h1></header>
      <p class="lead">며칠에 걸쳐 차례로 따라가는 묶음입니다. 하루에 한 편이면 충분해요.</p>
      <Challenge />
      <Section title="여러 날 과정">
        {COURSES.map((c) => {
          const p = st.courses[c.id], n = p ? p.done.length : 0, total = c.days.length;
          return (
            <button class="card course" onClick={() => nav.push('course', { id: c.id })}>
              <Cover id={c.id} hue={c.hue} motif="hill" size={64} radius={16} />
              <span class="srow-main">
                <b>{c.title}</b><span>{c.sub}</span>
                <span class="bar thin"><i style={{ width: (n / total) * 100 + '%' }} /></span>
              </span>
              <span class="srow-meta">{n >= total ? '마침' : n > 0 ? n + '/' + total : total + '일'}</span>
            </button>
          );
        })}
      </Section>
    </div>
  );
}

export function CoursePage({ id }) {
  const st = useStore();
  const c = courseById(id) || COURSES[0];
  const p = st.courses[c.id], done = p ? p.done : [];
  const next = c.days.findIndex((_, i) => done.indexOf(i) < 0);
  const open = (i) => {
    const sess = sessionById(c.days[i][0]);
    if (!sess) return;
    nav.sheet('session', { id: sess.id, lesson: c.days[i][1], course: { id: c.id, day: i, label: c.title + ' · ' + (i + 1) + '일차' } });
  };
  return (
    <Page title={c.title} right={done.length > 0 && <button class="icon-btn" aria-label="처음부터 다시" onClick={() => nav.confirm({ title: '처음부터 다시 할까요?', body: '이 과정의 진행 표시만 지워집니다.', ok: '다시 시작', onOk: () => actions.courseReset(c.id) })}><Icon name="trash" size={20} /></button>}>
      <div class="band"><Cover id={c.id} hue={c.hue} motif="hill" wide={120} radius={18} /></div>
      <p class="lead">{c.sub} · {done.length}/{c.days.length}일</p>
      <ol class="days">
        {c.days.map((d, i) => {
          const sess = sessionById(d[0]), ok = done.indexOf(i) >= 0, cur = i === next, locked = !ok && !cur;
          return (
            <li class={(ok ? 'ok ' : '') + (cur ? 'cur ' : '') + (locked ? 'locked' : '')}>
              <button disabled={locked} onClick={() => open(i)} aria-label={(i + 1) + '일차 ' + (sess ? sess.title : '') + (locked ? ', 앞 날을 마치면 열립니다' : '')}>
                <span class="day-num">{ok ? <Icon name="check" size={15} sw={2.4} /> : i + 1}</span>
                <span class="day-main"><b>{sess ? sess.title : ''}</b><span>{d[1]}</span></span>
              </button>
            </li>
          );
        })}
      </ol>
      {next < 0 && <p class="hint center">모든 날을 마쳤어요. 마음에 남은 날은 언제든 다시 할 수 있습니다.</p>}
    </Page>
  );
}
