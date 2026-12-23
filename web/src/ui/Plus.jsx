// 달숨 플러스 화면: 판매 상태 보기, 결제 페이지 열기(기기의 브라우저로), 이용 코드 넣기.
import { useState, useEffect } from 'preact/hooks';
import { Sheet } from './common.jsx';
import { useStore } from '../store.js';
import { ui } from './ui.js';
import { plusConfig, plusOn, plusStatus, redeem, removeCode } from '../plus.js';

const WHY = {
  format: '코드 모양이 맞지 않아요. 받은 코드를 처음부터 끝까지 그대로 붙여 넣어 주세요.',
  signature: '이 앱에서 쓸 수 있는 코드가 아니에요.',
  product: '달숨 플러스용 코드가 아니에요.',
  expired: '기간이 끝난 코드예요.',
};
const https = (u) => typeof u === 'string' && /^https:\/\//.test(u);

export function PlusHost() {
  const [open, setOpen] = useState(null);
  useEffect(() => { ui.plusClose = open ? () => setOpen(null) : null; return () => { ui.plusClose = null; }; }, [open]);
  useEffect(() => {
    const on = (e) => setOpen({ why: e.detail || '' });
    window.addEventListener('ds-plus', on);
    return () => window.removeEventListener('ds-plus', on);
  }, []);
  return open ? <PlusSheet why={open.why} onClose={() => setOpen(null)} /> : null;
}

function PlusSheet({ why, onClose }) {
  useStore();
  const cfg = plusConfig(), on = plusOn(), st = plusStatus();
  const [code, setCode] = useState('');
  const [err, setErr] = useState('');
  const submit = () => {
    const r = redeem(code);
    if (r.ok) { setCode(''); setErr(''); } else setErr(WHY[r.why] || WHY.format);
  };
  const until = st.ok && st.data.x ? new Date(st.data.x * 1000).toLocaleDateString() : '';
  const seller = cfg.seller || {};
  const plans = (cfg.plans || []).filter((p) => https(p.url));
  return (
    <Sheet title="달숨 플러스" onClose={onClose}>
      <div class="plus">
        {!on && <p class="plus-lead">아직 판매를 시작하지 않았어요. 지금은 모든 기능을 그대로 쓸 수 있어요.</p>}
        {on && st.ok && (
          <div class="plus-on">
            <div class="plus-state"><i aria-hidden="true" /><b>달숨 플러스를 쓰고 있어요</b></div>
            {until
              ? <p class="plus-lead">이용 기간 <span translate="no">~ {until}</span></p>
              : <p class="plus-lead">기간 제한 없이 쓸 수 있어요.</p>}
            <button class="plus-link" onClick={removeCode}>이 기기에서 코드 지우기</button>
          </div>
        )}
        {on && !st.ok && (
          <div class="plus-buy">
            {why === 'locked' && <p class="plus-lead">이 명상은 달숨 플러스에 들어 있어요.</p>}
            {st.why === 'expired' && <p class="plus-err">넣어 둔 코드의 기간이 끝났어요.</p>}
            <ul class="plus-benefits">{(cfg.benefits || []).map((b) => <li>{b}</li>)}</ul>
            {plans.map((p) => (
              <div class="plus-plan">
                <header><b>{p.name}</b><span translate="no">{p.price}</span></header>
                {p.note && <small>{p.note}</small>}
                <a class="btn moon block" href={p.url} target="_blank" rel="noopener noreferrer">구매하기</a>
              </div>
            ))}
            <label class="plus-label" for="plus-code">이용 코드</label>
            <textarea id="plus-code" class="plus-code" value={code} spellcheck={false} autocapitalize="off" autocomplete="off"
              onInput={(e) => { setCode(e.target.value); setErr(''); }} />
            {err && <p class="plus-err" role="alert">{err}</p>}
            <button class="btn block" disabled={!code.trim()} onClick={submit}>코드 확인</button>
            <p class="plus-note">결제는 판매자의 결제 페이지에서 기기의 브라우저로 진행되고, 앱 안에서는 카드 정보를 받지 않아요. 결제 뒤에 받은 이용 코드를 여기에 넣으면 이 기기에서 열려요.</p>
          </div>
        )}
        {on && (seller.name || seller.contact || https(seller.terms)) && (
          <p class="plus-note" translate="no">
            {seller.name}{seller.name && seller.contact ? ' · ' : ''}{seller.contact}
            {https(seller.terms) && <span> · <a href={seller.terms} target="_blank" rel="noopener noreferrer">{seller.termsLabel || 'Terms'}</a></span>}
          </p>
        )}
      </div>
    </Sheet>
  );
}
