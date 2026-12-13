// 달숨 플러스 판매 설정. 파는 사람이 고치는 파일이다(고친 뒤 node tools/build.mjs 로 다시 만든다).
// enabled 가 false 이면 모든 기능이 열려 있고, 플러스 화면에는 판매 준비 중이라고만 나온다.
export default {
  enabled: false,
  // node tools/license.mjs keygen 이 알려 주는 공개 키(43글자). 비밀 키는 절대 여기에 넣지 않는다.
  publicKey: '',
  // 상품. url 에는 결제 대행사가 만들어 주는 결제 페이지 주소(https)를 넣는다. 앱은 이 주소를 기기의 브라우저로 연다.
  // price 는 화면에 그대로 보여 줄 글이다(예: '₩9,900'). url 이 비어 있는 상품은 화면에 나오지 않는다.
  plans: [
    { id: 'lifetime', name: '평생 이용', price: '', note: '한 번 결제하면 계속 쓸 수 있어요', url: '' },
    { id: 'yearly', name: '1년 이용', price: '', note: '1년 동안 쓸 수 있어요', url: '' },
  ],
  benefits: [
    '연수 명상처럼 길고 깊은 플러스 명상',
    '앞으로 더해지는 플러스 명상과 과정',
    '달숨을 계속 만들어 가는 데 보태는 응원',
  ],
  // 플러스에 넣을 것. sessions 에는 명상 id 를 적는다(id 는 web/src/data/scripts.js 와 yeonsu.js 에 있다).
  premium: { sessions: ['x-yeonsu'] },
  // 판매자 표시: 상호나 이름, 연락처, 이용 조건·환불 안내 주소(https)
  seller: { name: '', contact: '', terms: '', termsLabel: '' },
};
