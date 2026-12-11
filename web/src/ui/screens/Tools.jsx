import { useState, useEffect } from 'preact/hooks';
import { Icon } from '../icons.jsx';
import { Page, Chips, AmbPicker, Range, Section, useTick } from '../common.jsx';
import { nav } from '../ui.js';
import { useStore, actions } from '../../store.js';
import { BREATHS } from '../../data/catalog.js';
import { SOUNDS, SOUND_GROUPS } from '../../audio/sounds.js';
import { engine, BELL_LIST } from '../../audio/engine.js';
import { player, usePlayer } from '../../player.js';
import { josa } from '../../lib/util.js';

const T_PRESETS = [3, 5, 10, 15, 20, 30, 45, 60];
const B_STEPS = ['들이쉬기', '들이쉰 뒤 멈추기', '내쉬기', '내쉰 뒤 멈추기'];
const IV = [{ id: 0, name: '없음' }, { id: 1, name: '1분' }, { id: 2, name: '2분' }, { id: 5, name: '5분' }, { id: 10, name: '10분' }];

export function TimerPage() {
  const st = useStore();
  const [min, setMin] = useState(st.settings.timerMin == null ? 10 : st.settings.timerMin);
  const [iv, setIv] = useState(st.settings.timerIv || 0);
  const [amb, setAmb] = useState(st.settings.defaultAmbient || '');
  const bell = BELL_LIST.find((b) => b.id === st.settings.bell);
  const step = (d) => setMin(Math.max(1, Math.min(180, (min || 0) + d)));
  const start = () => { actions.set('timerMin', min); actions.set('timerIv', iv); player.startTimer({ min, intervalMin: iv, amb }); };
  return (
    <Page title="자유 명상">
      <p class="lead">안내 없이 조용히 앉는 시간입니다. 시작과 끝을 종소리로 알려 드려요.</p>
      <div class="stepper">
        <button class="icon-btn ring" onClick={() => step(-1)} disabled={!min || min <= 1} aria-label="1분 줄이기">−</button>
        <div class="stepper-val" aria-live="polite">{min ? <><b>{min}</b><span>분</span></> : <b class="sm">제한 없음</b>}</div>
        <button class="icon-btn ring" onClick={() => step(1)} aria-label="1분 늘리기">+</button>
      </div>
      <Chips options={T_PRESETS.map((m) => ({ id: m, name: m + '분' })).concat([{ id: 0, name: '제한 없음' }])} value={min} onChange={setMin} />
      <h4>중간 종 <small>정한 간격마다 맑은 차임이 한 번 울려요</small></h4>
      <Chips options={IV} value={iv} onChange={setIv} />
      <h4>배경음</h4>
      <AmbPicker value={amb} onChange={setAmb} />
      <p class="hint">종소리: {bell ? bell.name : '끔'} · 설정에서 바꿀 수 있어요</p>
      <button class="btn block" onClick={start}><Icon name="play" size={16} />시작하기</button>
    </Page>
  );
}

const B_MIN = [1, 2, 3, 5, 10];
export function BreathPage() {
  const st = useStore();
  const [id, setId] = useState(st.settings.breathId || BREATHS[0].id);
  const [min, setMin] = useState(st.settings.breathMin || 3);
  const [amb, setAmb] = useState('');
  const [ph, setPh] = useState(st.settings.breathCustom || [4, 0, 6, 0]);     // 나만의 호흡: 들이쉬기·멈추기·내쉬기·멈추기(초)
  const own = id === 'custom';
  const start = () => { actions.set('breathId', id); actions.set('breathMin', min); if (own) actions.set('breathCustom', ph); player.startBreath({ id, min, amb, ph: own ? ph : undefined }); };
  return (
    <Page title="호흡">
      <p class="lead">커지고 작아지는 빛을 따라 숨을 쉽니다. 숫자는 초입니다.</p>
      <div class="radio-list" role="radiogroup" aria-label="호흡 방법">
        {BREATHS.map((b) => (
          <button role="radio" aria-checked={b.id === id ? 'true' : 'false'} class={'radio-card' + (b.id === id ? ' on' : '')} onClick={() => setId(b.id)}>
            <span class="radio-dot" />
            <span class="row-main"><b>{b.name}</b><span>{b.desc}</span></span>
            <span class="pattern">{b.ph.filter((x, i) => x || i % 2 === 0).join(' · ')}</span>
          </button>
        ))}
        <button role="radio" aria-checked={own ? 'true' : 'false'} class={'radio-card' + (own ? ' on' : '')} onClick={() => setId('custom')}>
          <span class="radio-dot" />
          <span class="row-main"><b>나만의 호흡</b><span>박자를 직접 정합니다.</span></span>
          <span class="pattern">{(ph[1] || ph[3] ? ph : [ph[0], ph[2]]).join(' · ')}</span>
        </button>
      </div>
      {own && (
        <div class="bsteps">
          {B_STEPS.map((n, i) => (
            <div class="bstep">
              <span>{n}</span>
              <button type="button" aria-label={n + ' 줄이기'} disabled={ph[i] <= (i % 2 ? 0 : 2)} onClick={() => setPh(ph.map((x, k) => (k === i ? x - 1 : x)))}>−</button>
              <b>{ph[i]}<i>초</i></b>
              <button type="button" aria-label={n + ' 늘리기'} disabled={ph[i] >= 12} onClick={() => setPh(ph.map((x, k) => (k === i ? x + 1 : x)))}>+</button>
            </div>
          ))}
        </div>
      )}
      <h4>시간</h4>
      <Chips options={B_MIN.map((m) => ({ id: m, name: m + '분' }))} value={min} onChange={setMin} />
      <h4>배경음</h4>
      <AmbPicker value={amb} onChange={setAmb} />
      <button class="btn block" onClick={start}><Icon name="play" size={16} />시작하기</button>
    </Page>
  );
}

function useEngine() {
  const [, set] = useState(0);
  useEffect(() => engine.on(() => set((n) => n + 1)), []);
}
const SLEEP = [{ id: 0, name: '끄지 않음' }, { id: 15, name: '15분' }, { id: 30, name: '30분' }, { id: 45, name: '45분' }, { id: 60, name: '60분' }];

export function SoundsPage() {
  const st = useStore();
  const ps = usePlayer();
  useEngine();
  useTick(ps.sleepEnds ? 20000 : 0);
  const [sleepSel, setSleepSel] = useState(0);
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState('');
  const mix = ps.mode === 'sound' ? ps.mix : {};
  const ids = Object.keys(mix);
  const busy = ps.mode && ps.mode !== 'sound' && ps.status !== 'idle' && ps.status !== 'done';
  const apply = (m, title) => {
    const go = () => { player.playSound(m, title); if (!Object.keys(m).length) setSleepSel(0); };
    if (busy) nav.confirm({ title: '진행 중인 명상을 끝낼까요?', body: '소리 섞기를 켜면 지금 하던 “' + ps.title + '”' + josa(ps.title, '은', '는') + ' 여기서 마칩니다.', ok: '끝내고 소리 켜기', onOk: go });
    else go();
  };
  const toggle = (id) => { const m = Object.assign({}, mix); if (m[id] != null) delete m[id]; else m[id] = 0.8; apply(m); };
  const setVol = (id, v) => { const m = Object.assign({}, mix); m[id] = v; player.playSound(m); };
  const left = ps.sleepEnds ? Math.max(1, Math.round((ps.sleepEnds - Date.now()) / 60000)) : 0;
  return (
    <Page title="소리">
      <p class="lead">여러 소리를 겹쳐 나만의 배경을 만듭니다. 모든 소리는 기기 안에서 만들어져 인터넷 없이 흘러요.</p>
      {st.mixes.length > 0 && (
        <Section title="저장한 섞음">
          <div class="card list">
            {st.mixes.map((m) => (
              <div class="row">
                <button class="row-main as-btn" onClick={() => apply(m.mix, m.name)}><b>{m.name}</b><span>{Object.keys(m.mix).map((id) => (SOUNDS.find((s) => s.id === id) || {}).name).filter(Boolean).join(' + ')}</span></button>
                <button class="icon-btn sm" aria-label={m.name + ' 지우기'} onClick={() => nav.confirm({ title: '“' + m.name + '”' + josa(m.name, '을', '를') + ' 지울까요?', ok: '지우기', danger: true, onOk: () => actions.deleteMix(m.id) })}><Icon name="trash" size={18} /></button>
              </div>
            ))}
          </div>
        </Section>
      )}
      {SOUND_GROUPS.map((g) => (
        <Section title={g.name}>
          <div class="sound-grid">
            {SOUNDS.filter((s) => s.group === g.id).map((s) => {
              const on = mix[s.id] != null, loading = engine.loading.has(s.id);
              return (
                <div class={'sound' + (on ? ' on' : '') + (loading ? ' loading' : '')}>
                  <button onClick={() => toggle(s.id)} aria-pressed={on ? 'true' : 'false'} aria-label={s.name + (on ? ' 끄기' : ' 켜기')}>
                    <Icon name={s.icon} size={24} sw={1.5} /><b>{s.name}</b><span>{loading ? '만드는 중…' : s.desc}</span>
                  </button>
                  {on && !loading && <i class="eq" aria-hidden="true"><i /><i /><i /></i>}
                  {on && <Range value={mix[s.id]} min={0.05} max={1} step={0.05} label={s.name + ' 크기'} onInput={(v) => setVol(s.id, v)} />}
                </div>
              );
            })}
          </div>
        </Section>
      ))}
      {ids.length > 0 && (
        <div class="card pad mixer">
          <div class="mixer-row"><Icon name="volume" size={20} /><Range value={st.settings.ambientVol} min={0.05} max={1} step={0.05} label="전체 크기" onInput={(v) => player.setAmbVol(v)} /></div>
          <h4>잠들면 끄기 {left > 0 && <small>약 {left}분 뒤 서서히 꺼져요</small>}</h4>
          <Chips options={SLEEP} value={ps.sleepEnds ? sleepSel : 0} onChange={(v) => { setSleepSel(v); player.setSleepTimer(v); }} />
          {naming ? (
            <form class="name-form" onSubmit={(e) => { e.preventDefault(); const n = name.trim().slice(0, 16); if (!n) return; actions.saveMix(n, mix); setNaming(false); setName(''); nav.toast('“' + n + '”' + josa(n, '으로', '로') + ' 저장했어요'); }}>
              <input class="input" type="text" value={name} maxLength={16} placeholder="예: 비 오는 기차" aria-label="섞음 이름" onInput={(e) => setName(e.target.value)} ref={(el) => el && el.focus()} />
              <button class="btn sm" type="submit">저장</button>
            </form>
          ) : (
            <div class="btn-row">
              <button class="btn ghost" onClick={() => setNaming(true)}><Icon name="plus" size={16} />이 섞음 저장</button>
              <button class="btn ghost" onClick={() => { player.stop(); setSleepSel(0); }}><Icon name="stop" size={16} />모두 끄기</button>
            </div>
          )}
        </div>
      )}
    </Page>
  );
}
