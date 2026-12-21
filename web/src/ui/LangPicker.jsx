// 언어 고르기: 첫 화면과 설정에서 같이 쓴다. 번역 꾸러미가 있는 언어만 보여 준다(i18n.js 의 LANGS).
import { useState } from 'preact/hooks';
import { LANGS, lang, setLang } from '../i18n.js';
import { actions } from '../store.js';
import { Sheet } from './common.jsx';

const Globe = () => (
  <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" aria-hidden="true">
    <circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3c2.6 2.7 3.9 5.7 3.9 9s-1.3 6.3-3.9 9c-2.6-2.7-3.9-5.7-3.9-9S9.4 5.7 12 3z" />
  </svg>
);

export const langName = () => (LANGS.find((l) => l.code === lang()) || LANGS[0]).name;

export function LangSheet({ onClose }) {
  const [busy, setBusy] = useState('');
  const cur = lang();
  const pick = async (code) => {
    if (busy) return;
    setBusy(code);
    const got = await setLang(code);      // 꾸러미를 못 읽으면 한국어로 돌아온다
    actions.set('lang', got);
    setBusy('');
    onClose();
  };
  return (
    <Sheet title="언어" onClose={onClose}>
      <div class="lang-grid" translate="no" role="listbox" aria-label="Language">
        {LANGS.map((l) => (
          <button key={l.code} role="option" aria-selected={l.code === cur ? 'true' : 'false'} lang={l.tts}
            class={'lang-item' + (l.code === cur ? ' on' : '') + (busy === l.code ? ' busy' : '')} onClick={() => pick(l.code)}>
            <b>{l.name}</b>
            {l.cover < 100 && <small>{l.cover}%</small>}
          </button>
        ))}
      </div>
      <p class="lang-note">번역은 사람이 검수하지 않은 자동 번역이에요. 숫자는 화면 글이 번역된 정도이고, 번역이 없는 글은 영어나 한국어로 보여요.</p>
      <p class="lang-note">명상 안내 음성도 고른 언어로 나와요. 그 언어 음성이 기기에 없으면 고른 언어의 자막으로 진행돼요.</p>
    </Sheet>
  );
}

export function LangButton() {
  const [open, setOpen] = useState(false);
  const cur = LANGS.find((l) => l.code === lang()) || LANGS[0];
  return (
    <>
      <button class="lang-btn" translate="no" aria-label={'Language: ' + cur.name} aria-haspopup="dialog" onClick={() => setOpen(true)}>
        <Globe /><span lang={cur.tts}>{cur.name}</span><i aria-hidden="true">▾</i>
      </button>
      {open && <LangSheet onClose={() => setOpen(false)} />}
    </>
  );
}
