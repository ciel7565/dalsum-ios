// 풍경: 명상 화면에 깔 풍경 고르기, 그리고 풍경만 가만히 바라보는 화면
import { useEffect, useRef, useState } from 'preact/hooks';
import { Icon } from '../icons.jsx';
import { Moon, Photo } from '../art.jsx';
import { Sheet, useTick } from '../common.jsx';
import { nav } from '../ui.js';
import { useStore, actions } from '../../store.js';
import { player, usePlayer } from '../../player.js';
import { SCENES, sceneById } from '../../data/scenes.js';
import { moonPhase } from '../../lib/util.js';
import { P } from '../../platform.js';
import { LiveScene } from '../../fx/Scene.jsx';
import { motion, onTiltSeen } from '../../fx/motion.js';

const SLEEP = [15, 30, 45, 60];
// 세로로 긴 그림을 틀에 채울 때 보여 줄 세로 자리(%). k 는 틀에 보이는 높이의 몫
const fy = (g, k) => Math.round(Math.min(1, Math.max(0, (g.y - k / 2) / (1 - k))) * 100);

export function SceneSheet() {
  const st = useStore();
  const cur = st.settings.playerScene || 'auto';
  const tile = (v, name, thumb) => (
    <button type="button" role="radio" aria-checked={cur === v ? 'true' : 'false'} class={'scene-tile' + (cur === v ? ' on' : '')} onClick={() => actions.set('playerScene', v)}>
      {thumb}<b>{name}</b>
    </button>
  );
  return (
    <Sheet title="명상 화면 풍경" onClose={() => nav.closeSheet()}>
      <p class="hint">명상하는 동안 뒤에 펼쳐 둘 풍경입니다. ‘어울리게’는 명상마다 맞는 풍경을 골라 줍니다.</p>
      <div class="scene-grid" role="radiogroup" aria-label="명상 화면 풍경">
        {tile('auto', '어울리게', <span class="scene-thumb plain"><Icon name="scene" size={24} /></span>)}
        {tile('moon', '달만', <span class="scene-thumb plain"><Moon size={46} phase={moonPhase().phase} /></span>)}
        {SCENES.map((g) => tile(g.id, g.name, <Photo scene={g.id} size="s" pos={'50% ' + fy(g, 0.63) + '%'} cls="scene-thumb" />))}
      </div>
    </Sheet>
  );
}

export function SceneryPage({ scene }) {
  const ps = usePlayer();
  const st = useStore();
  const [id, setId] = useState(() => sceneById(scene).id);
  const [quiet, setQuiet] = useState(false);
  const [tilts, setTilts] = useState(false);   // 기울기 값이 실제로 들어오는 기기인가
  useEffect(() => onTiltSeen(() => setTilts(true)), []);
  const timer = useRef(0);
  const g = sceneById(id);
  const busy = ps.mode && ps.mode !== 'sound' && ps.status !== 'idle' && ps.status !== 'done';   // 명상 중에는 여기서 소리를 바꾸지 않는다
  const mineSound = ps.mode === 'sound' && ps.title === g.name;
  const on = mineSound && ps.status === 'playing';
  useTick(on && ps.sleepEnds ? 20000 : 0);
  const wake = () => { setQuiet(false); clearTimeout(timer.current); timer.current = setTimeout(() => setQuiet(true), 6000); };
  useEffect(() => {
    wake(); P.keepAwake(true);
    return () => { clearTimeout(timer.current); const s = player.state; if (!s.mode || s.mode === 'sound' || s.status === 'done') P.keepAwake(false); };
  }, []);
  const act = (fn) => (e) => { e.stopPropagation(); wake(); fn(); };
  const pick = (nid) => { const n = sceneById(nid); setId(n.id); if (on) player.playSound(n.mix, n.name); };
  const sound = () => { if (on) player.playSound({}, ''); else if (mineSound && ps.status === 'paused') player.resume(); else player.playSound(g.mix, g.name); };
  const left = on && ps.sleepEnds ? Math.max(1, Math.round((ps.sleepEnds - Date.now() - 30000) / 60000)) : 0;   // 끝의 30초는 소리가 잦아드는 시간
  const mine = st.settings.playerScene === g.id;
  return (
    <div class={'scenery' + (quiet ? ' quiet' : '')} onClick={() => (quiet ? wake() : setQuiet(true))}>
      <LiveScene scene={g.id} layer="page" cls="scenery-scn" maxPx={1000000} phase={moonPhase().phase} />
      <div class="scenery-shade" />
      <div class="scenery-ui" inert={quiet ? true : undefined}>
        <header class="scenery-top">
          <button class="icon-btn glass" onClick={act(() => nav.pop())} aria-label="뒤로"><Icon name="chevL" /></button>
          <div class="scenery-title" key={g.id}><span class="eyebrow">풍경 감상</span><h1>{g.name}</h1></div>
          <span class="icon-btn" aria-hidden="true" />
        </header>
        <footer class="scenery-foot">
          <div class="scenery-acts">
            {!busy && <button class={'chip-glass' + (on ? ' on' : '')} aria-pressed={on ? 'true' : 'false'} onClick={act(sound)}><Icon name="volume" size={15} />{on ? '소리 끄기' : '소리 켜기'}</button>}
            {on && <button class={'chip-glass' + (left ? ' on' : '')} onClick={act(() => player.setSleepTimer(SLEEP.find((m) => m > left + 2) || 0))}><Icon name="moon" size={15} />{left ? left + '분 뒤 꺼짐' : '잠들면 끄기'}</button>}
            <button class={'chip-glass' + (mine ? ' on' : '')} aria-pressed={mine ? 'true' : 'false'} onClick={act(() => actions.set('playerScene', mine ? 'auto' : g.id))}><Icon name={mine ? 'check' : 'scene'} size={15} />명상 배경으로</button>
          </div>
          <div class="scenery-strip" role="radiogroup" aria-label="풍경 고르기">
            {SCENES.map((s) => (
              <button type="button" role="radio" aria-checked={s.id === g.id ? 'true' : 'false'} aria-label={s.name} class={'sc-thumb' + (s.id === g.id ? ' on' : '')} onClick={act(() => pick(s.id))}>
                <Photo scene={s.id} size="s" pos={'50% ' + fy(s, 0.76) + '%'} />
              </button>
            ))}
          </div>
          <p class="scenery-hint">화면을 누르면 글자가 사라집니다.{motion.rich() && tilts ? ' 기기를 기울이면 풍경에 깊이가 생겨요.' : ''}</p>
        </footer>
      </div>
    </div>
  );
}
