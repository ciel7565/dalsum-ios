import { useState, useEffect, useRef } from 'preact/hooks';
import { Icon } from '../icons.jsx';
import { Page, Row, Toggle, Seg, Range, Chips, Section } from '../common.jsx';
import { nav } from '../ui.js';
import { LangSheet, langName } from '../LangPicker.jsx';
import { ttsLang, sampleLine, onLang } from '../../i18n.js';
import { openPlus, plusLabel } from '../../plus.js';
import { useStore, actions } from '../../store.js';
import { LENGTHS } from '../../data/catalog.js';
import { SOUNDS } from '../../audio/sounds.js';
import { engine, BELL_LIST } from '../../audio/engine.js';
import { player } from '../../player.js';
import { SCENES } from '../../data/scenes.js';
import { P } from '../../platform.js';
import { VOICE_STYLES, EMOTIONS, applyStyleEmotion, styleById, emotionById, toneLabel, TONE_PRESETS, applyTonePreset, tonePresetById, effectivePitch, semiLabel } from '../../voice-style.js';
import { WEEK, pad2, dateKey } from '../../lib/util.js';

const MOTIONS = [{ id: 'rich', name: '풍부하게' }, { id: 'calm', name: '가볍게' }];
const THEMES = [{ id: 'time', name: '시간 따라' }, { id: 'system', name: '기기 설정' }, { id: 'light', name: '밝게' }, { id: 'dark', name: '어둡게' }];
const GOALS = [5, 10, 15, 20, 30].map((m) => ({ id: m, name: m + '분' }));
const KEEP = [0, 10, 20, 30, 45, 60].map((m) => ({ id: m, name: m ? m + '분' : '바로 끔' }));

function VoiceSection({ st }) {
  const [voices, setVoices] = useState(null);
  const load = () => P.tts.voices(ttsLang()).then((v) => setVoices(v || []));
  useEffect(() => {
    let t = setTimeout(load, 1500);
    load();
    const off = P.on('resume', () => { load(); clearTimeout(t); t = setTimeout(load, 1500); });
    const offLang = onLang(() => { setVoices(null); load(); });
    return () => { clearTimeout(t); off(); offLang(); };
  }, []);
  const s = st.settings;
  const previewOn = useRef(false);
  const test = async () => {
    if (player.state.status !== 'idle') { nav.toast('명상이 끝난 뒤에 들어 볼 수 있어요'); return; }
    previewOn.current = true;
    const cur = st.settings;
    const r = await P.tts.speak(sampleLine(), { rate: cur.rate, pitch: effectivePitch(cur), volume: cur.voiceVol, voice: cur.voiceId, lang: ttsLang() });
    if (r && r.voiced === false) nav.toast('고른 언어의 음성을 찾지 못했어요. 아래 안내를 확인해 주세요');
  };
  // 들어 보기를 켠 뒤에는 음성 설정을 바꿀 때마다 새 설정으로 다시 들려준다(실시간 미리듣기)
  useEffect(() => {
    if (!previewOn.current || player.state.status !== 'idle') return;
    const t = setTimeout(test, 600);
    return () => clearTimeout(t);
  }, [s.rate, s.pitch, s.voiceVol, s.voiceId, s.voiceStyle, s.emotion, s.toneSemi, s.tonePreset]);
  return (
    <Section title="안내 음성">
      <div class="card list">
        <div class="row col">
          <span class="row-main"><b>목소리</b><span>{voices == null ? '목록을 불러오는 중…' : voices.length ? '기기에 들어 있는 ' + langName() + ' 음성 ' + voices.length + '개' : '쓸 수 있는 ' + langName() + ' 음성이 없어요 — 기기 설정에서 음성을 내려받아 주세요'}</span></span>
          {voices && voices.length > 0 && (
            <select class="select" value={s.voiceId} aria-label="목소리 고르기" onChange={(e) => actions.set('voiceId', e.target.value)}>
              <option value="">기기 기본 음성</option>
              {voices.map((v) => <option value={v.id}>{v.name}</option>)}
            </select>
          )}
        </div>
        <div class="row col"><span class="row-main"><b>음성 스타일</b><span>{styleById(s.voiceStyle).desc}</span></span><Chips options={VOICE_STYLES.map((x) => ({ id: x.id, name: x.name }))} value={s.voiceStyle || 'calm'} onChange={(v) => actions.setMany(applyStyleEmotion(v, s.emotion))} /></div>
        <div class="row col"><span class="row-main"><b>감정</b><span>{emotionById(s.emotion).desc}</span></span><Chips options={EMOTIONS.map((x) => ({ id: x.id, name: x.name }))} value={s.emotion || 'none'} onChange={(v) => actions.setMany(applyStyleEmotion(s.voiceStyle, v))} /></div>
        <div class="row col"><span class="row-main"><b>목소리 톤</b><span>{tonePresetById(s.tonePreset).desc} · 재생 중에도 다음 문장부터 바로 바뀌어요</span></span><Chips options={TONE_PRESETS.map((x) => ({ id: x.id, name: x.name }))} value={s.tonePreset || 'mid'} onChange={(v) => actions.setMany(applyTonePreset(v))} /></div>
        <div class="row col"><span class="row-main"><b>톤 높낮이 미세 조절</b><span>{semiLabel(s.toneSemi || 0)} · -12~+12반음</span></span><Range value={s.toneSemi || 0} min={-12} max={12} step={1} label="톤 반음 조절" onInput={(v) => actions.setMany({ toneSemi: v, tonePreset: 'custom' })} /></div>
        <div class="row col"><span class="row-main"><b>내 톤</b><span>지금 톤·밝기·빠르기 조합을 저장해 두고 바로 불러와요</span></span>
          <div class="chips">{(s.myTones || []).map((x) => <button type="button" class="chip" onClick={() => actions.setMany({ toneSemi: x.toneSemi, toneBright: x.toneBright, rate: x.rate, pitch: x.pitch, voiceStyle: x.voiceStyle, emotion: x.emotion, pauseScale: x.pauseScale, tonePreset: 'custom' })}>{x.name}</button>)}
          <button type="button" class="chip" onClick={() => { actions.saveMyTone(); nav.toast('지금 톤을 저장했어요'); }}>+ 지금 톤 저장</button>
          {(s.myTones || []).length > 0 && <button type="button" class="chip" onClick={() => actions.deleteMyTone(s.myTones[0].id)}>최근 저장 지우기</button>}</div></div>
        <div class="row col"><span class="row-main"><b>음색 밝기</b><span>{toneLabel(s.toneBright || 0)} · 배경음·종소리 음색과 목소리 인상</span></span><Range value={s.toneBright || 0} min={-1} max={1} step={0.1} label="음색 밝기" onInput={(v) => actions.set('toneBright', v)} /></div>
        <div class="row col"><span class="row-main"><b>빠르기</b><span>{s.rate < 0.85 ? '느리게' : s.rate > 1.02 ? '빠르게' : '보통'} · {Math.round(s.rate * 100)}%</span></span><Range value={s.rate} min={0.6} max={1.3} step={0.05} label="말 빠르기" onInput={(v) => actions.set('rate', v)} /></div>
        <div class="row col"><span class="row-main"><b>높낮이</b><span>{Math.round(s.pitch * 100)}%</span></span><Range value={s.pitch} min={0.7} max={1.3} step={0.05} label="목소리 높낮이" onInput={(v) => actions.set('pitch', v)} /></div>
        <div class="row col"><span class="row-main"><b>목소리 크기</b><span>{Math.round(s.voiceVol * 100)}%</span></span><Range value={s.voiceVol} min={0.2} max={1} step={0.05} label="목소리 크기" onInput={(v) => actions.set('voiceVol', v)} /></div>
        <div class="row col"><span class="row-main"><b>문장 사이 쉼</b><span>{Math.round((s.pauseScale == null ? 1.4 : s.pauseScale) * 100)}%</span></span><Range value={s.pauseScale == null ? 1.4 : s.pauseScale} min={0.6} max={2.2} step={0.1} label="문장 사이 쉼" onInput={(v) => actions.set('pauseScale', v)} /></div>
        <Row title="배경음 낮추기" desc="안내 음성이 나올 때 배경음을 줄여요"><Toggle on={s.duckAmbient !== false} onChange={(v) => actions.set('duckAmbient', v)} label="배경음 낮추기" /></Row>
        <div class="row col"><span class="row-main"><b>배경음 낮추는 정도</b><span>안내 중 배경음 {Math.round((s.duckLevel == null ? 0.55 : s.duckLevel) * 100)}%</span></span><Range value={s.duckLevel == null ? 0.55 : s.duckLevel} min={0.2} max={1} step={0.05} label="배경음 낮추는 정도" onInput={(v) => actions.set('duckLevel', v)} /></div>
        <div class="row col"><span class="row-main"><b>종소리 크기</b><span>{Math.round((s.bellVol == null ? 0.45 : s.bellVol) * 100)}%</span></span><Range value={s.bellVol == null ? 0.45 : s.bellVol} min={0.1} max={1} step={0.05} label="종소리 크기" onInput={(v) => actions.set('bellVol', v)} /></div>
        <Row title="들어 보기" desc="지금 설정으로 한 문장을 읽어요" onClick={test} icon="volume" />
      </div>
      <p class="hint">달숨은 녹음된 목소리 대신 기기의 글 읽기 기능(TTS, 글자를 소리로 바꿔 주는 기능)을 씁니다. {P.kind === 'ios' ? '목소리가 어색하면 iPhone 설정 앱의 손쉬운 사용 메뉴에서 읽어 주기에 쓰는 음성을 더 좋은 품질로 내려받아 보세요(메뉴 이름은 iOS 버전마다 조금 다릅니다).' : '목소리가 어색하거나 나오지 않으면 기기 설정에서 고른 언어의 음성을 내려받아 주세요.'}
        {P.kind === 'android' && <> <button class="link" onClick={() => P.openSettings('tts')}>음성 설정 열기</button></>}
      </p>
    </Section>
  );
}

function DataSection() {
  const pick = () => {
    const inp = document.createElement('input');
    inp.type = 'file'; inp.accept = 'application/json,.json';
    inp.onchange = () => {
      const f = inp.files && inp.files[0];
      if (!f) return;
      const rd = new FileReader();
      rd.onload = () => {
        nav.confirm({ title: '이 백업으로 바꿀까요?', body: '지금 기기에 있는 기록·일기·설정이 백업 내용으로 모두 바뀝니다.', ok: '복원하기', onOk: () => { try { actions.importJson(String(rd.result)); nav.toast('백업을 불러왔어요'); } catch (e) { nav.toast(e && e.message ? e.message : '파일을 읽지 못했어요'); } } });
      };
      rd.readAsText(f);
    };
    inp.click();
  };
  return (
    <Section title="내 자료">
      <div class="card list">
        <Row icon="download" title="백업 파일 만들기" desc="기록·일기·설정을 파일 하나로 내보내요" onClick={() => { P.exportFile('dalsum-backup-' + dateKey() + '.json', actions.exportJson()); if (!P.isNative) nav.toast('백업 파일을 만들었어요'); }} />
        <Row icon="upload" title="백업에서 복원" desc="내보낸 파일을 골라 되돌려요" onClick={pick} />
        <Row icon="trash" title="모든 자료 지우기" desc="기록·일기·설정을 처음 상태로" onClick={() => nav.confirm({ title: '모든 자료를 지울까요?', body: '명상 기록, 일기, 즐겨찾기, 설정이 모두 사라지고 되돌릴 수 없어요. 먼저 백업해 두는 것을 권합니다.', ok: '모두 지우기', danger: true, onOk: () => { player.stop(); actions.reset(); nav.toast('처음 상태로 돌아왔어요'); } })} />
      </div>
      <p class="hint">모든 자료는 이 기기 안에만 저장되고 어디로도 보내지 않습니다. 앱을 지우면 함께 사라지니 가끔 백업해 두세요.</p>
    </Section>
  );
}

export function SettingsPage() {
  const st = useStore();
  const s = st.settings;
  const [langOpen, setLangOpen] = useState(false);
  const bells = [{ id: 'none', name: '끔' }].concat(BELL_LIST);
  const ring = (id) => { actions.set('bell', id); if (id !== 'none' && player.state.status === 'idle') engine.unlock().then(() => engine.bell(id, 0, 0.6)); };
  return (
    <Page title="설정">
      <Section title="화면">
        <Seg options={THEMES} value={s.theme} onChange={(v) => actions.set('theme', v)} small />
        <p class="hint">‘시간 따라’는 저녁 7시부터 아침 6시까지 어두운 화면으로 바뀝니다.</p>
        <h4>움직임 효과</h4>
        <Seg options={MOTIONS} value={s.motion === 'calm' ? 'calm' : 'rich'} onChange={(v) => actions.set('motion', v)} small />
        <p class="hint">‘풍부하게’는 살아 움직이는 풍경과 입체로 그린 달, 화면 전환 움직임을 켭니다. ‘가볍게’는 그림을 멈춘 채로 보여 주어 배터리를 아낍니다.</p>
        <div class="card list"><Row icon="gem" title="달숨 플러스" desc={plusLabel()} onClick={() => openPlus()} /></div>
        <div class="card list"><Row icon="globe" title="언어" desc={<span translate="no">{langName()}</span>} onClick={() => setLangOpen(true)} /></div>
        {langOpen && <LangSheet onClose={() => setLangOpen(false)} />}
        <div class="card list"><Row icon="scene" title="명상 화면 풍경" desc={s.playerScene === 'moon' ? '달만' : (SCENES.find((x) => x.id === s.playerScene) || { name: '어울리게' }).name} onClick={() => nav.sheet('sceneSet')} /></div>
      </Section>
      <VoiceSection st={st} />
      <Section title="명상">
        <div class="card list">
          <div class="row col"><span class="row-main"><b>기본 길이</b><span>문장 사이 쉬는 시간이 달라져요</span></span><Seg options={LENGTHS.map((l) => ({ id: l.id, name: l.name }))} value={s.lengthId} onChange={(v) => actions.set('lengthId', v)} small /></div>
          <div class="row col"><span class="row-main"><b>종소리</b><span>시작과 끝, 자유 명상에서 울려요</span></span><Chips options={bells} value={s.bell} onChange={ring} /></div>
          <Row title="안내 명상 시작 종" desc="첫 문장 전에 종을 한 번 울려요"><Toggle on={s.startBell} onChange={(v) => actions.set('startBell', v)} label="시작 종" /></Row>
          <Row title="자막" desc="읽어 주는 문장을 화면에도 보여 줘요"><Toggle on={s.subtitles} onChange={(v) => actions.set('subtitles', v)} label="자막" /></Row>
          <div class="row col"><span class="row-main"><b>자막 크기</b><span>재생 화면 자막 글자 크기</span></span><Seg options={[{ id: 'small', name: '작게' }, { id: 'normal', name: '보통' }, { id: 'large', name: '크게' }]} value={s.subtitleSize || 'normal'} onChange={(v) => actions.set('subtitleSize', v)} small /></div>
          <Row title="화면 켜 두기" desc="명상하는 동안 화면이 꺼지지 않아요(잠들기 명상 제외)"><Toggle on={s.keepAwake} onChange={(v) => actions.set('keepAwake', v)} label="화면 켜 두기" /></Row>
          <Row title="진동" desc="호흡이 바뀔 때 짧게 알려요"><Toggle on={s.haptics} onChange={(v) => actions.set('haptics', v)} label="진동" /></Row>
          <Row title="호흡 안내음" desc="들숨엔 올라가고 날숨엔 내려가는 낮은 음"><Toggle on={s.breathTones} onChange={(v) => actions.set('breathTones', v)} label="호흡 안내음" /></Row>
          <Row title="다음 명상 이어서" desc="끝나면 같은 갈래의 다음 명상을 이어서 재생해요"><Toggle on={!!s.autoNext} onChange={(v) => actions.set('autoNext', v)} label="다음 명상 이어서" /></Row>
          <div class="row col"><span class="row-main"><b>배경음 크기</b><span>{Math.round(s.ambientVol * 100)}%</span></span><Range value={s.ambientVol} min={0} max={1} step={0.05} label="배경음 크기" onInput={(v) => player.setAmbVol(v)} /></div>
          <div class="row col"><span class="row-main"><b>기본 배경음</b><span>명상에 정해진 소리가 없을 때 써요</span></span>
            <select class="select" value={s.defaultAmbient} aria-label="기본 배경음" onChange={(e) => actions.set('defaultAmbient', e.target.value)}>
              <option value="">없음</option>{SOUNDS.map((x) => <option value={x.id}>{x.name}</option>)}
            </select>
          </div>
          <div class="row col"><span class="row-main"><b>잠들기 명상 뒤 배경음</b><span>안내가 끝난 뒤 이만큼 더 흐르다 서서히 꺼져요</span></span><Chips options={KEEP} value={s.sleepKeepMin} onChange={(v) => actions.set('sleepKeepMin', v)} /></div>
        </div>
      </Section>
      <Section title="하루 목표">
        <Chips options={GOALS} value={st.profile.goalMin} onChange={(v) => actions.profile({ goalMin: v })} />
      </Section>
      <DataSection />
      <div class="card list"><Row icon="bell" title="알림" onClick={() => nav.push('reminders')} /><Row icon="info" title="달숨 정보" onClick={() => nav.push('about')} /></div>
    </Page>
  );
}

// 고른 요일을 말로 줄여 보여 준다 (0번이 일요일)
function daysText(days) {
  const on = WEEK.filter((w, i) => days[i]);
  if (on.length === 7) return '매일';
  if (!on.length) return '요일을 골라 주세요';
  if (on.length === 5 && !days[0] && !days[6]) return '평일마다';
  if (on.length === 2 && days[0] && days[6]) return '주말마다';
  return on.join('·') + '요일';
}

export function RemindersPage() {
  const st = useStore();
  const [perm, setPerm] = useState(null);
  const refresh = () => P.reminders.status().then((r) => setPerm(r || { granted: false }));
  useEffect(() => { refresh(); const f = () => { if (!document.hidden) refresh(); }; document.addEventListener('visibilitychange', f); return () => document.removeEventListener('visibilitychange', f); }, []);
  const turn = async (r, on) => {
    if (on && P.reminders.supported && !(perm && perm.granted)) {
      const g = await P.reminders.request();
      setPerm(g || { granted: false });
      if (!g || !g.granted) { nav.toast('알림 권한이 꺼져 있어요. 기기 설정에서 켜 주세요'); return; }
    }
    actions.reminder(r.id, { enabled: on });
  };
  return (
    <Page title="알림">
      <p class="lead">정한 시각에 조용히 한 번 알려 드립니다. 아침·낮·밤 가운데 필요한 것만 켜세요.</p>
      {!P.reminders.supported && <p class="notice"><Icon name="info" size={18} />알림은 휴대폰에 설치한 앱(Android·iOS)에서만 울립니다. 여기서는 시각만 저장돼요.</p>}
      {P.reminders.supported && perm && !perm.granted && <p class="notice"><Icon name="info" size={18} />알림 권한이 꺼져 있어요. <button class="link" onClick={() => P.openSettings('notifications')}>기기 설정 열기</button></p>}
      {P.reminders.supported && perm && perm.granted && perm.exact === false && <p class="notice"><Icon name="info" size={18} />정확한 시각 알림이 꺼져 있어 몇 분 늦게 울릴 수 있어요. <button class="link" onClick={() => P.openSettings('alarms')}>설정 열기</button></p>}
      {st.reminders.map((r) => (
        <div class={'card pad remind' + (r.enabled ? ' on' : '')}>
          <div class="remind-top">
            <span class="row-main"><b>{r.label}</b><span>{r.body}</span></span>
            <Toggle on={r.enabled} onChange={(v) => turn(r, v)} label={r.label + ' 알림'} />
          </div>
          <div class="remind-set">
            <input type="time" class="time" value={pad2(r.hour) + ':' + pad2(r.minute)} aria-label={r.label + ' 시각'} onChange={(e) => { const m = /^(\d\d):(\d\d)/.exec(e.target.value); if (m) actions.reminder(r.id, { hour: +m[1], minute: +m[2] }); }} />
            <span class="remind-sum">{daysText(r.days)}</span>
            <div class="wdays" role="group" aria-label="요일">
              {WEEK.map((w, i) => <button class={r.days[i] ? 'on' : ''} aria-pressed={r.days[i] ? 'true' : 'false'} aria-label={w + '요일'} onClick={() => { const d = r.days.slice(); d[i] = d[i] ? 0 : 1; actions.reminder(r.id, { days: d }); }}>{w}</button>)}
            </div>
          </div>
        </div>
      ))}
    </Page>
  );
}

export function AboutPage() {
  const [info, setInfo] = useState(null);
  useEffect(() => { P.info().then((r) => setInfo(r || {})); }, []);
  return (
    <Page title="달숨 정보">
      <div class="about-head"><span class="about-mark" /><h2>달숨</h2><p>하루 세 번, 숨 고르는 시간{info && info.version ? ' · ' + info.version : ''}</p></div>
      <div class="card pad prose">
        <h3>이 앱은</h3>
        <p>혼자 쓰려고 만든 명상 앱입니다. 광고도, 로그인도, 인터넷 연결도 없습니다. 안내 글은 모두 새로 썼고, 배경음과 종소리는 기기 안에서 계산해 만들어 냅니다.</p>
        <h3>알아 두세요</h3>
        <p>달숨은 마음을 쉬게 돕는 도구이며 진단이나 치료를 대신하지 않습니다. 명상 중에 불편함이 커지면 멈추고 눈을 뜬 채 쉬어 주세요. 운전 중이거나 주의가 필요한 일을 할 때는 쓰지 마세요.</p>
        <p>마음이 많이 힘들 때는 혼자 견디지 말고 도움을 청해 주세요. 한국에서는 자살예방 상담전화 <a href="tel:109">109</a>, 정신건강 위기상담전화 <a href="tel:15770199">1577-0199</a>로 24시간 연결됩니다. 위급하면 119로 전화하세요. (번호는 바뀔 수 있으니 보건복지부 안내를 확인하세요.)</p>
        <h3>서체</h3>
        <p>본문은 Pretendard (Kil Hyung-jin), 제목은 Gowun Batang (The Gowun Batang Project Authors), 숫자는 Cormorant Garamond (The Cormorant Project Authors)입니다. 모두 SIL Open Font License 1.1로 배포되는 서체이며, 허락 글 전문을 앱 꾸러미의 licenses 폴더에 함께 넣었습니다.</p>
        <p>본문 서체는 앱을 가볍게 하려고 자주 쓰는 글자만 남겼고, 고친 서체는 원래 이름을 쓸 수 없다는 허락 조건에 따라 꾸러미 안에서는 ‘Dalsum Gothic’이라는 이름으로 들어 있습니다. 일기에 아주 드문 글자를 쓰면 그 글자만 기기의 기본 서체로 보입니다.</p>
        <h3>함께 쓴 것</h3>
        <p>화면을 그리는 데 Preact (Jason Miller와 기여자들, MIT License)를 썼습니다. 허락 글 전문은 서체와 같은 licenses 폴더에 있습니다.</p>
        <h3>그림</h3>
        <p>풍경과 정물 그림은 사진이 아닙니다. 빛이 물체에 닿아 반사되고 꺾이는 길을 따라가며 계산하는 방식(광선 추적)으로 이 앱을 위해 직접 만든 그림이고, ‘비 오는 창’은 수식으로 그렸습니다. 움직임 효과가 ‘풍부하게’이면 그림에 담아 둔 깊이 정보로 물결·안개·별·눈·빗방울이 움직이고, 기기를 기울이면 앞뒤가 따로 움직입니다. 그림을 계산하는 데 Blender의 Cycles 엔진을 썼습니다.</p>
        <h3>달</h3>
        <p>달의 모양은 날짜와 시각으로 계산한 실제 위상이며 북반구에서 보이는 모습입니다. 삭·상현·보름·하현 시각은 천문 계산식으로 구한 값이라 실제와 몇 분쯤 다를 수 있습니다. 달 표면 그림은 실제 달의 바다와 큰 크레이터의 배치를 본떠 그린 것으로, 자리와 모양은 어림입니다.</p>
      </div>
    </Page>
  );
}
