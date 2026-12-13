import { plusLocked } from '../plus.js';
// 여러 화면에서 함께 쓰는 부품
import { Icon } from './icons.jsx';
import { Cover } from './art.jsx';
import { nav } from './ui.js';
import { getState, useStore } from '../store.js';
import { catById, LENGTHS, sessionMinutes } from '../data/catalog.js';
import { SOUNDS } from '../audio/sounds.js';
import { useState, useEffect } from 'preact/hooks';
import { WEEK, dateKey } from '../lib/util.js';
import { ui } from './ui.js';

export function minsOf(s, lengthId) {
  const st = getState();
  const len = LENGTHS.find((l) => l.id === (lengthId || st.settings.lengthId)) || LENGTHS[1];
  return sessionMinutes(s, len.scale, st.ttsCal.cps, st.settings.rate);
}

export function Page({ title, right, children, flush }) {
  return (
    <div class="page">
      <header class="page-head">
        <button class="icon-btn" onClick={() => nav.pop()} aria-label="뒤로"><Icon name="chevL" /></button>
        <h1>{title}</h1>
        <div class="page-head-right">{right}</div>
      </header>
      <div class={'page-body' + (flush ? ' flush' : '')}>{children}</div>
    </div>
  );
}

export function Sheet({ title, children, onClose }) {
  const out = !!(ui.sheet && ui.sheet.out);   // 닫히는 중: 아래로 내려가는 동안에는 누를 수 없다
  return (
    <div class={'sheet-wrap' + (out ? ' out' : '')} inert={out ? true : undefined} role="dialog" aria-modal="true" aria-label={title || '선택'}>
      <div class="backdrop" onClick={onClose} />
      <div class="sheet">
        <div class="sheet-grip" />
        {title && <h2 class="sheet-title">{title}</h2>}
        {children}
      </div>
    </div>
  );
}

export function Toggle({ on, onChange, label }) {
  return <button type="button" role="switch" aria-checked={on ? 'true' : 'false'} aria-label={label} class={'toggle' + (on ? ' on' : '')} onClick={() => onChange(!on)}><i /></button>;
}

export function Seg({ options, value, onChange, small }) {
  return (
    <div class={'seg' + (small ? ' small' : '')} role="tablist">
      {options.map((o) => (
        <button type="button" role="tab" aria-selected={o.id === value ? 'true' : 'false'} class={o.id === value ? 'on' : ''} onClick={() => onChange(o.id)}>
          {o.name}{o.sub != null && <small>{o.sub}</small>}
        </button>
      ))}
    </div>
  );
}

export function Range({ value, min = 0, max = 1, step = 0.01, onInput, label }) {
  const p = ((value - min) / (max - min)) * 100;
  return <input type="range" class="range" min={min} max={max} step={step} value={value} aria-label={label} style={{ '--p': p + '%' }} onInput={(e) => onInput(+e.target.value)} />;
}

export function Row({ title, desc, children, onClick, icon }) {
  const inner = [
    icon && <span class="row-icon"><Icon name={icon} size={20} /></span>,
    <span class="row-main"><b>{title}</b>{desc && <span>{desc}</span>}</span>,
    children != null ? <span class="row-ctl">{children}</span> : onClick ? <span class="row-ctl faint"><Icon name="chevR" size={18} /></span> : null,
  ];
  return onClick ? <button type="button" class="row" onClick={onClick}>{inner}</button> : <div class="row">{inner}</div>;
}

export function SessionRow({ s, sub, right, onClick }) {
  useStore();
  const cat = catById(s.cat);
  return (
    <button type="button" class="srow" onClick={onClick || (() => nav.sheet('session', { id: s.id }))}>
      <Cover id={s.id} hue={cat.hue} motif={cat.motif} size={52} />
      <span class="srow-main">
        <b>{s.title}{s.isNew && <em class="tag">새로</em>}{plusLocked('sessions', s.id) && <em class="tag tag-plus">플러스</em>}</b>
        <span>{sub || s.desc}</span>
      </span>
      <span class="srow-meta">{right || (s.kind === 'story' ? '이야기 · ' : '') + minsOf(s) + '분'}</span>
    </button>
  );
}

export function Chips({ options, value, onChange, multi }) {
  const isOn = (id) => (multi ? value.indexOf(id) >= 0 : value === id);
  return (
    <div class="chips">
      {options.map((o) => {
        const id = o.id == null ? o : o.id, name = o.name == null ? o : o.name;
        return (
          <button type="button" class={'chip' + (isOn(id) ? ' on' : '')} aria-pressed={isOn(id) ? 'true' : 'false'}
            onClick={() => onChange(multi ? (isOn(id) ? value.filter((x) => x !== id) : value.concat(id)) : id)}>
            {o.icon && <Icon name={o.icon} size={16} />}{name}
          </button>
        );
      })}
    </div>
  );
}

// 배경음 고르기 (한 줄로 밀어서 보는 목록)
export function AmbPicker({ value, onChange }) {
  const opts = [{ id: '', name: '없음' }].concat(SOUNDS.map((s) => ({ id: s.id, name: s.name, icon: s.icon })));
  return <div class="hscroll"><Chips options={opts} value={value || ''} onChange={onChange} /></div>;
}

export function Empty({ icon = 'moon', title, body, action, onAction }) {
  return (
    <div class="empty">
      <Icon name={icon} size={30} sw={1.3} />
      <b>{title}</b>
      {body && <p>{body}</p>}
      {action && <button type="button" class="btn sm" onClick={onAction}>{action}</button>}
    </div>
  );
}

export function Section({ title, more, onMore, children }) {
  return (
    <section class="sec">
      <div class="sec-head"><h2>{title}</h2>{more && <button type="button" class="link" onClick={onMore}>{more}</button>}</div>
      {children}
    </section>
  );
}

// 일정 간격으로 화면을 다시 그린다(남은 시간 표시 등). ms가 0이면 쉬어 간다.
export function useTick(ms) {
  const [, set] = useState(0);
  useEffect(() => { if (!ms) return undefined; const id = setInterval(() => set((n) => n + 1), ms); return () => clearInterval(id); }, [ms]);
}

// future: 다가올 달도 넘겨 볼 수 있게 한다(달 달력). 기본은 이번 달까지만(일기)
export function MonthGrid({ ym, onMove, cell, future }) {
  const y = ym.getFullYear(), m = ym.getMonth(), now = new Date();
  const first = new Date(y, m, 1).getDay(), n = new Date(y, m + 1, 0).getDate();
  const cells = [];
  for (let i = 0; i < first; i++) cells.push(0);
  for (let d = 1; d <= n; d++) cells.push(d);
  const last = y === now.getFullYear() && m === now.getMonth();
  return (
    <div class="cal">
      <div class="cal-head">
        <button type="button" class="icon-btn sm" onClick={() => onMove(new Date(y, m - 1, 1))} aria-label="이전 달"><Icon name="chevL" size={18} /></button>
        <b>{y}년 {m + 1}월</b>
        <button type="button" class="icon-btn sm" disabled={last && !future} onClick={() => onMove(new Date(y, m + 1, 1))} aria-label="다음 달"><Icon name="chevR" size={18} /></button>
      </div>
      <div class="cal-grid">
        {WEEK.map((d) => <span class="cal-w">{d}</span>)}
        {cells.map((d) => (d ? cell(d, dateKey(new Date(y, m, d))) : <span />))}
      </div>
    </div>
  );
}

export function Confirm() {
  const c = ui.confirm;
  if (!c) return null;
  return (
    <div class="sheet-wrap center" role="alertdialog" aria-modal="true" aria-label={c.title}>
      <div class="backdrop" onClick={() => nav.closeConfirm()} />
      <div class="dialog">
        <h2>{c.title}</h2>
        {c.body && <p>{c.body}</p>}
        <div class="dialog-btns">
          <button type="button" class="btn ghost" onClick={() => nav.closeConfirm()}>{c.cancel || '취소'}</button>
          <button type="button" class={'btn' + (c.danger ? ' danger' : '')} onClick={() => { nav.closeConfirm(); c.onOk && c.onOk(); }}>{c.ok || '확인'}</button>
        </div>
      </div>
    </div>
  );
}
