import { SESSIONS, BLOCKS } from './scripts.js';
import { syllables, pauseMarks, dayIndex } from '../lib/util.js';

export const CATS = [
  { id: 'morning', name: '아침 열기', hue: 38, motif: 'dawn' },
  { id: 'breath', name: '숨 고르기', hue: 200, motif: 'wave' },
  { id: 'calm', name: '불안 가라앉히기', hue: 172, motif: 'wave' },
  { id: 'heavy', name: '마음이 무거울 때', hue: 258, motif: 'hill' },
  { id: 'kind', name: '감사와 다정함', hue: 340, motif: 'sun' },
  { id: 'work', name: '일하다 잠깐', hue: 214, motif: 'hill' },
  { id: 'body', name: '몸 살피기', hue: 148, motif: 'hill' },
  { id: 'sleep', name: '잠들기 전', hue: 232, motif: 'moon' },
];
export const catById = (id) => CATS.find((c) => c.id === id);
export const sessionById = (id) => SESSIONS.find((s) => s.id === id);
export { SESSIONS };

export const LENGTHS = [
  { id: 'short', name: '짧게', scale: 0.6 },
  { id: 'normal', name: '보통', scale: 1 },
  { id: 'long', name: '길게', scale: 1.8 },
  { id: 'xlong', name: '아주 길게', scale: 3 },
];

// 대본을 [{t: 문장, p: 쉼(ms)}] 목록으로 펼친다. scale은 쉼 길이 배율.
export function flatten(script, scale = 1) {
  const out = []; let st = '', n = 0;   // st: 단계 이름표, n: 세는 숫자(연수 명상의 흐름 그림이 쓴다)
  const walk = (arr) => {
    for (const x of arr) {
      if (typeof x === 'string') { out.push(st ? { t: x, p: 2500, st, n } : { t: x, p: 2500 }); n = 0; }
      else if (typeof x === 'number') { if (out.length) out[out.length - 1].p = Math.round(x * 1000); }
      else if (x && x.use && BLOCKS[x.use]) walk(BLOCKS[x.use]);
      else if (x && x.st) st = x.st;
      else if (x && x.n) n = x.n;
    }
  };
  walk(script);
  return out.map((it) => ({ ...it, p: Math.max(800, Math.round(it.p <= 4000 ? it.p * (0.8 + 0.2 * scale) : it.p * scale)) }));
}
// 한 문장을 읽는 데 걸리는 시간 추정(ms). cps = 초당 음절 수(기기 음성에 맞춰 보정됨)
export function speakMs(text, cps = 5, rate = 1) {
  return Math.round((syllables(text) / (cps * rate)) * 1000 + pauseMarks(text) * 170 + 250);
}
export function estimateMs(items, cps = 5, rate = 1) {
  let ms = 0;
  for (const it of items) ms += speakMs(it.t, cps, rate) + it.p;
  return ms;
}
export function sessionMinutes(s, scale = 1, cps = 5, rate = 0.9) {
  return Math.max(1, Math.round(estimateMs(flatten(s.script, scale), cps, rate) / 60000));
}

// 오늘의 세 가지(아침·낮·밤): 날짜로 정해져 하루 동안 바뀌지 않는다
const POOL = {
  morning: ['m-wake', 'm-intent', 'm-light', 'b-anchor', 'k-three', 'b-long'],
  day: ['w-reset', 'c-ground', 'w-eyes', 'b-count', 'y-shoulder', 'c-name', 'w-before', 'c-wave', 'k-wish', 'h-weight'],
  night: ['x-yeonsu', 's-down', 't-train', 's-body', 'h-enough', 't-island', 's-count', 'y-scan', 't-forest'],
};
export function todayPicks(date = new Date()) {
  const d = dayIndex(date);
  const pick = (k, step) => sessionById(POOL[k][((d * step) % POOL[k].length + POOL[k].length) % POOL[k].length]);
  return { morning: pick('morning', 1), day: pick('day', 3), night: pick('night', 5) };
}
export const MOODS = [
  { v: 1, label: '많이 힘들어요', rec: ['h-weight', 'c-wave'] },
  { v: 2, label: '조금 가라앉았어요', rec: ['h-enough', 'c-ground'] },
  { v: 3, label: '그저 그래요', rec: ['b-anchor', 'y-shoulder'] },
  { v: 4, label: '괜찮아요', rec: ['k-three', 'b-count'] },
  { v: 5, label: '아주 좋아요', rec: ['k-wish', 'm-intent'] },
];
export const EMOTIONS = ['고요함', '고마움', '설렘', '뿌듯함', '피곤함', '걱정', '조급함', '서운함', '외로움', '답답함', '화남', '무덤덤'];

export const COURSES = [
  { id: 'start7', title: '처음 만나는 명상', sub: '7일 동안 기본기를 하나씩', hue: 200, days: [
    ['b-anchor', '명상은 생각을 없애는 일이 아니라, 흩어진 주의를 다시 데려오는 연습입니다. 오늘은 돌아올 자리 하나를 정합니다.'],
    ['b-count', '숫자를 놓치는 것은 실패가 아닙니다. 놓친 걸 알아차리고 돌아오는 것, 그것이 연습의 전부입니다.'],
    ['y-scan', '몸은 언제나 지금에 있습니다. 몸을 살피는 일은 현재로 돌아오는 가장 쉬운 길입니다.'],
    ['c-name', '감정에 이름을 붙이면 감정과 나 사이에 작은 틈이 생깁니다. 그 틈에서 선택할 여유가 나옵니다.'],
    ['b-long', '숨의 길이를 바꾸면 몸의 상태가 따라옵니다. 긴 날숨은 언제든 꺼내 쓸 수 있는 도구입니다.'],
    ['k-three', '주의를 어디에 두느냐에 따라 하루의 결이 달라집니다. 오늘은 고마운 쪽을 바라봅니다.'],
    ['m-intent', '일주일을 해냈습니다. 이제 명상을 하루의 어느 자리에 둘지 스스로 정해 봅니다.'],
  ] },
  { id: 'sleep5', title: '잠이 편해지는 밤', sub: '5일 동안 잠자리 습관 만들기', hue: 232, days: [
    ['s-down', '잠은 애써서 드는 것이 아니라 내려놓을 때 찾아옵니다. 오늘은 낮의 생각을 침대 밖에 두는 연습입니다.'],
    ['b-long', '잠들기 전 몇 분의 긴 날숨은 몸에게 하루가 끝났다고 알려 줍니다.'],
    ['s-body', '긴장은 풀어 봐야 그동안 쥐고 있었다는 걸 알게 됩니다. 힘을 주었다 푸는 차이를 느껴 봅니다.'],
    ['y-scan', '몸을 천천히 훑는 동안 생각은 설 자리가 줄어듭니다. 끝까지 듣지 못하고 잠들어도 좋습니다.'],
    ['s-count', '마지막 밤은 숫자와 함께합니다. 어디까지 세었는지 잊는 것이 오늘의 목표입니다.'],
  ] },
  { id: 'calm7', title: '불안과 거리 두기', sub: '7일 동안 흔들릴 때 쓰는 방법들', hue: 172, days: [
    ['c-ground', '불안은 대개 아직 오지 않은 시간에 삽니다. 감각은 우리를 지금으로 데려옵니다.'],
    ['b-long', '몸이 먼저 진정되면 마음이 뒤따라옵니다. 숨부터 길게 만듭니다.'],
    ['c-wave', '불안은 없애야 할 적이 아니라 지나가는 파도입니다. 오늘은 싸우지 않고 지켜봅니다.'],
    ['c-name', '뭉뚱그려진 불안에 구체적인 이름을 붙이면 다룰 수 있는 크기가 됩니다.'],
    ['y-shoulder', '불안은 어깨와 목에 먼저 쌓입니다. 몸에서부터 풀어 줍니다.'],
    ['h-weight', '모든 걱정을 지금 다 들고 있을 필요는 없습니다. 잠시 내려놓는 연습을 합니다.'],
    ['k-wish', '불안할수록 시야는 나에게로 좁아집니다. 다정한 바람은 시야를 다시 넓혀 줍니다.'],
  ] },
  { id: 'kind5', title: '나에게 다정해지기', sub: '5일 동안 스스로를 대하는 말투 바꾸기', hue: 340, days: [
    ['h-enough', '우리는 친구에게 하지 않을 말을 자신에게는 쉽게 합니다. 오늘은 그 말투를 바꿔 봅니다.'],
    ['k-three', '고마움을 찾는 눈은 연습으로 밝아집니다. 세 번째는 꼭 나에게서 찾습니다.'],
    ['k-wish', '다정함은 나에게서 시작해야 멀리 갑니다. 첫 번째 바람을 나에게 보냅니다.'],
    ['h-weight', '힘든 마음을 고치려 들지 않고 곁에 앉아 주는 것, 그것도 다정함입니다.'],
    ['m-intent', '내일의 나에게 부탁할 한 가지를 정합니다. 명령이 아니라 부탁으로.'],
  ] },
  { id: 'focus5', title: '일터에서 숨 고르기', sub: '5일 동안 일하는 틈에 쓰는 짧은 쉼', hue: 214, days: [
    ['w-reset', '쉬는 것도 일의 한 부분입니다. 오늘은 1분으로 흐름을 끊는 법을 익힙니다.'],
    ['b-count', '집중은 타고나는 것이 아니라 되돌아오는 힘입니다. 숫자 세기는 그 힘을 기릅니다.'],
    ['w-eyes', '눈이 쉬면 머리도 쉽니다. 화면에서 눈을 떼는 3분을 하루에 한 번 넣어 봅니다.'],
    ['w-before', '긴장은 준비가 되었다는 신호이기도 합니다. 중요한 순간 앞에서 쓰는 순서를 연습합니다.'],
    ['b-anchor', '바쁜 날에도 돌아올 자리가 있으면 덜 흔들립니다. 숨의 닻을 다시 내립니다.'],
  ] },
];
COURSES.push({ id: 'yeonsu7', title: '연수로 씻는 일주일', sub: '7일 동안 잠들기 전 몸과 마음 씻어 내기', hue: 38, days: [
  ['y-scan', '연수 명상의 첫걸음은 몸의 힘을 빼는 일입니다. 오늘은 몸을 천천히 살피는 연습만 합니다.'],
  ['x-yeonsu', '오늘은 연수 명상을 처음부터 끝까지 따라가 봅니다. 잘 그려지지 않아도 괜찮습니다.'],
  ['s-down', '하루를 내려놓는 연습입니다. 내려놓을수록 연수가 흘러갈 자리가 넓어집니다.'],
  ['x-yeonsu', '오늘은 녹아 흐르는 따뜻함에 마음을 둡니다. 이마에서 머리로, 서두르지 않습니다.'],
  ['s-body', '몸 구석구석에 주의를 보내는 힘을 기릅니다. 내일의 연수가 더 또렷해집니다.'],
  ['x-yeonsu', '오늘은 발끝에서 떨어지는 물방울에 하루의 무거움을 실어 보냅니다.'],
  ['x-yeonsu', '일주일의 마지막 날입니다. 감사를 전하는 끝부분에 오래 머물러 보세요.'],
] });
export const courseById = (id) => COURSES.find((c) => c.id === id);
export const CHALLENGE_DAYS = 21;

export const BREATHS = [
  { id: 'calm46', name: '차분하게 4·6', desc: '4초 들이쉬고 6초 내쉽니다. 긴장을 풀 때.', ph: [4, 0, 6, 0] },
  { id: 'box', name: '상자 호흡 4·4·4·4', desc: '들이쉬고, 멈추고, 내쉬고, 멈춥니다. 집중이 필요할 때.', ph: [4, 4, 4, 4] },
  { id: 'sleep478', name: '잠을 부르는 4·7·8', desc: '4초 들이쉬고 7초 멈춘 뒤 8초 내쉽니다. 잠자리에서.', ph: [4, 7, 8, 0] },
  { id: 'even5', name: '고르게 5·5', desc: '들숨과 날숨을 같은 길이로. 마음의 균형을 잡을 때.', ph: [5, 0, 5, 0] },
  { id: 'wake', name: '기운 깨우기 3·3', desc: '조금 빠른 박자로 몸을 깨웁니다. 오후의 졸음에.', ph: [3, 0, 3, 0] },
];
export const PHASE_NAMES = ['들이쉬기', '멈추기', '내쉬기', '멈추기'];

export const QUOTES = [
  '숨 한 번이면, 다시 시작할 수 있다.',
  '서두르지 않아도 달은 차오른다.',
  '지금 여기에 있는 것으로 충분한 순간이 있다.',
  '생각은 구름이고, 나는 그 뒤의 하늘이다.',
  '쉬는 것은 멈추는 것이 아니라 고르는 것이다.',
  '오늘 할 수 있는 만큼이 오늘의 전부다.',
  '고요는 소리가 없는 곳이 아니라, 소리와 다투지 않는 곳에 있다.',
  '마음이 멀리 갔다면, 돌아오는 길도 그만큼의 연습이다.',
  '작은 고마움은 하루의 무게를 바꾼다.',
  '파도를 멈출 수는 없지만, 타는 법은 배울 수 있다.',
  '나에게 건네는 말이 가장 오래 남는다.',
  '느린 숨은 몸에게 보내는 안부다.',
  '비워야 할 때를 아는 것도 실력이다.',
  '어제의 나와 비교하지 않는 저녁이 편안하다.',
  '달은 매일 다른 얼굴이어도 같은 달이다.',
  '한 걸음 물러서면 보이는 것이 있다.',
  '지나갈 것은 지나가도록 두는 용기.',
  '몸이 먼저 알고, 마음이 나중에 따라온다.',
  '완벽한 고요보다 꾸준한 몇 분이 낫다.',
  '오늘의 걱정은 오늘 몫만큼만.',
  '숨이 드나드는 동안에는 언제나 지금이다.',
  '다정함은 가까운 곳에서부터 시작된다.',
  '해야 할 일 사이에 숨 쉴 틈을 하나 둔다.',
  '잠은 붙잡을수록 달아나고, 놓을수록 다가온다.',
  '알아차리는 순간, 이미 돌아와 있다.',
  '오늘도 여기까지 온 것으로 됐다.',
  '고요한 물이 달을 온전히 비춘다.',
  '급할수록 날숨을 길게.',
  '내일의 나를 믿고 오늘을 닫는다.',
  '같은 자리에 앉는 일이 쌓여 길이 된다.',
];
export const PROMPTS = [
  '오늘 숨이 가장 편했던 순간은 언제였나요?',
  '지금 몸에서 가장 힘이 들어간 곳은 어디인가요?',
  '오늘 고마웠던 것 한 가지를 적어 보세요.',
  '요즘 마음을 가장 자주 차지하는 생각은 무엇인가요?',
  '오늘의 나에게 해 주고 싶은 말이 있다면요?',
  '명상하는 동안 마음은 주로 어디로 떠났나요?',
  '오늘 내려놓고 싶은 것 한 가지는 무엇인가요?',
  '최근에 웃었던 일을 떠올려 적어 보세요.',
  '지금 필요한 것은 쉼인가요, 움직임인가요, 대화인가요?',
  '오늘 내가 잘한 작은 일 하나를 적어 보세요.',
  '내일 아침의 나에게 부탁하고 싶은 것은요?',
  '요즘 미뤄 두고 있는 감정이 있나요?',
  '오늘 들었던 소리 중 기억에 남는 것은 무엇인가요?',
  '지금 이 순간을 한 단어로 표현한다면요?',
  '나를 편안하게 해 주는 장소는 어디인가요?',
  '오늘 누군가에게 받은 친절이 있었나요?',
  '최근에 스스로에게 너무 엄격했던 순간이 있었나요?',
  '요즘 몸이 보내는 신호 중 놓치고 있는 것이 있나요?',
  '이번 주에 꼭 지키고 싶은 한 가지는 무엇인가요?',
  '지금 마음의 날씨는 어떤가요?',
];
export const TIPS = [
  ['같은 시간, 같은 자리', '아침 양치 뒤나 잠들기 직전처럼 이미 하는 일 바로 뒤에 붙이면 잊지 않게 됩니다.'],
  ['짧아도 매일', '주 1회 30분보다 매일 3분이 습관이 되기 쉽습니다. 길이는 나중에 늘려도 됩니다.'],
  ['졸리면 자세를 바꿔요', '누우면 졸리고 서면 깨어납니다. 낮에는 앉아서, 밤에는 누워서 해 보세요.'],
  ['딴생각은 실패가 아니에요', '알아차리고 돌아오는 한 번이 곧 연습 한 번입니다.'],
  ['기록은 한 줄이면 충분해요', '끝난 뒤 느낌을 한 줄 남기면 변화가 눈에 보입니다.'],
];

// 배지: 조건은 통계(stats)로 판정
export const BADGES = [
  { id: 'first', name: '첫 숨', desc: '첫 명상을 마쳤어요', test: (s) => s.sessions >= 1 },
  { id: 'd3', name: '사흘 연속', desc: '3일 연속으로 이어 갔어요', test: (s) => s.longest >= 3 },
  { id: 'd7', name: '이레 연속', desc: '7일 연속으로 이어 갔어요', test: (s) => s.longest >= 7 },
  { id: 'd21', name: '스물하루', desc: '21일 연속으로 이어 갔어요', test: (s) => s.longest >= 21 },
  { id: 'n10', name: '열 번째 자리', desc: '명상 10회를 채웠어요', test: (s) => s.sessions >= 10 },
  { id: 'n50', name: '쉰 번째 자리', desc: '명상 50회를 채웠어요', test: (s) => s.sessions >= 50 },
  { id: 'h1', name: '한 시간', desc: '누적 1시간을 넘겼어요', test: (s) => s.minutes >= 60 },
  { id: 'h10', name: '열 시간', desc: '누적 10시간을 넘겼어요', test: (s) => s.minutes >= 600 },
  { id: 'fullday', name: '온전한 하루', desc: '하루에 아침·낮·밤을 모두 했어요', test: (s) => s.fullDays >= 1 },
  { id: 'early', name: '아침 사람', desc: '아침 명상 5회', test: (s) => s.bySlot.morning >= 5 },
  { id: 'night', name: '밤 사람', desc: '밤 명상 5회', test: (s) => s.bySlot.night >= 5 },
  { id: 'diary', name: '기록하는 마음', desc: '일기 10편을 썼어요', test: (s) => s.journal >= 10 },
  { id: 'course', name: '끝까지', desc: '과정 하나를 마쳤어요', test: (s) => s.coursesDone >= 1 },
  { id: 'breath', name: '숨 장인', desc: '호흡 연습 10회', test: (s) => s.byKind.breath >= 10 },
];
