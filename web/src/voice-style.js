// 음성 스타일·감정 프리셋 (1.6.0)
// 기기 TTS 자체는 바꿀 수 없으므로 속도·높낮이·쉼·배경음 덕킹·종소리·음색(밝기) 조합으로 인상을 만든다.
// tone: -1(어둡고 깊은) ~ 1(밝고 맑은). 배경음·효과음은 WebAudio 필터로, TTS는 높낮이·속도로 근사한다.
export const VOICE_STYLES = [
  { id: 'calm', name: '차분', desc: '느리고 낮은 기본 명상 음성', rate: 0.82, pitch: 0.9, pauseScale: 1.4, ambientVol: 0.45, duckLevel: 0.55, bellVol: 0.45, tone: -0.1 },
  { id: 'warm', name: '따뜻', desc: '포근하게 감싸는 느낌', rate: 0.85, pitch: 0.95, pauseScale: 1.3, ambientVol: 0.5, duckLevel: 0.6, bellVol: 0.5, tone: 0.05 },
  { id: 'bright', name: '밝음', desc: '맑고 가볍게 깨우는 느낌', rate: 0.95, pitch: 1.08, pauseScale: 1.0, ambientVol: 0.4, duckLevel: 0.5, bellVol: 0.55, tone: 0.6 },
  { id: 'dark', name: '어두움', desc: '밤처럼 깊고 어두운 음색', rate: 0.78, pitch: 0.82, pauseScale: 1.6, ambientVol: 0.4, duckLevel: 0.5, bellVol: 0.4, tone: -0.7 },
  { id: 'whisper', name: '속삭임', desc: '가까이서 속삭이듯 작고 느리게', rate: 0.75, pitch: 0.92, pauseScale: 1.7, ambientVol: 0.3, duckLevel: 0.4, bellVol: 0.3, tone: -0.3, voiceVol: 0.75 },
  { id: 'deep', name: '깊은', desc: '낮고 묵직한 울림', rate: 0.8, pitch: 0.75, pauseScale: 1.5, ambientVol: 0.45, duckLevel: 0.55, bellVol: 0.5, tone: -0.5 },
  { id: 'soft', name: '부드러움', desc: '솜처럼 부드럽고 느긋하게', rate: 0.8, pitch: 0.98, pauseScale: 1.6, ambientVol: 0.42, duckLevel: 0.5, bellVol: 0.42, tone: -0.15 },
  { id: 'clear', name: '명료', desc: '또렷하게 들리는 안내', rate: 0.92, pitch: 1.0, pauseScale: 1.1, ambientVol: 0.35, duckLevel: 0.45, bellVol: 0.5, tone: 0.35 },
  { id: 'slow', name: '느긋', desc: '아주 느리게, 쉼을 길게', rate: 0.7, pitch: 0.85, pauseScale: 1.9, ambientVol: 0.4, duckLevel: 0.5, bellVol: 0.4, tone: -0.2 },
  { id: 'normal', name: '보통', desc: '일상 속도와 높낮이', rate: 0.98, pitch: 1.0, pauseScale: 1.0, ambientVol: 0.45, duckLevel: 0.6, bellVol: 0.5, tone: 0 },
];
export const EMOTIONS = [
  { id: 'none', name: '그대로', desc: '스타일 그대로', dRate: 0, dPitch: 0, dPause: 0, dTone: 0 },
  { id: 'calm', name: '차분', desc: '조금 더 느리고 낮게', dRate: -0.04, dPitch: -0.04, dPause: 0.2, dTone: -0.1 },
  { id: 'comfort', name: '위로', desc: '따뜻하게 감싸듯', dRate: -0.03, dPitch: 0.02, dPause: 0.25, dTone: 0.05 },
  { id: 'joy', name: '기쁨', desc: '밝고 가볍게', dRate: 0.06, dPitch: 0.07, dPause: -0.15, dTone: 0.25 },
  { id: 'focus', name: '집중', desc: '또렷하고 단단하게', dRate: 0.02, dPitch: -0.02, dPause: -0.1, dTone: 0.15 },
  { id: 'sleep', name: '잠결', desc: '잠들기 전처럼 어둡고 느리게', dRate: -0.08, dPitch: -0.08, dPause: 0.4, dTone: -0.35 },
];
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const styleById = (id) => VOICE_STYLES.find((x) => x.id === id) || VOICE_STYLES[0];
export const emotionById = (id) => EMOTIONS.find((x) => x.id === id) || EMOTIONS[0];
// 스타일+감정을 실제 설정 값으로 펼친다
export function applyStyleEmotion(styleId, emotionId) {
  const st = styleById(styleId), em = emotionById(emotionId);
  return {
    voiceStyle: st.id, emotion: em.id,
    rate: +clamp(st.rate + em.dRate, 0.6, 1.3).toFixed(2),
    pitch: +clamp(st.pitch + em.dPitch, 0.7, 1.3).toFixed(2),
    pauseScale: +clamp(st.pauseScale + em.dPause, 0.6, 2.2).toFixed(2),
    ambientVol: st.ambientVol, duckLevel: st.duckLevel, bellVol: st.bellVol,
    toneBright: +clamp(st.tone + em.dTone, -1, 1).toFixed(2),
    ...(st.voiceVol ? { voiceVol: st.voiceVol } : {}),
  };
}
export const toneLabel = (v) => v <= -0.6 ? '아주 어둡게' : v <= -0.25 ? '어둡게' : v < 0.25 ? '자연스럽게' : v < 0.6 ? '밝게' : '아주 밝게';
