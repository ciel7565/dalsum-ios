// 화면 이동 상태: 탭, 탭 위에 쌓이는 페이지, 아래에서 올라오는 시트, 알림 문구, 확인 창
import { useState, useEffect } from 'preact/hooks';
import { motion } from '../fx/motion.js';

export const ui = { tab: 'home', tabHistory: [], pages: [], sheet: null, toast: null, confirm: null, guard: null, plusClose: null, onbBack: null };
const subs = new Set();
const emit = () => subs.forEach((f) => f());
export function useUi() {
  const [, set] = useState(0);
  useEffect(() => { const f = () => set((n) => n + 1); subs.add(f); return () => subs.delete(f); }, []);
  return ui;
}
let toastTimer = 0, seq = 1;
// 나가는 움직임: 닫을 때 바로 치우지 않고 out 표시를 단 채 OUT_MS 동안 남겨 둔다(그동안 CSS 가 물러나는 모습을 그린다).
// 움직임을 줄인 상태('가볍게')에서는 기다리지 않고 바로 치운다. OUT_MS 는 app.css 의 sheetout·slideout 길이와 같아야 한다.
const OUT_MS = 240;
const drop = (key) => { ui.pages = ui.pages.filter((p) => p.key !== key); };
export const nav = {
  tab(t) { if (t !== ui.tab) { ui.tabHistory.push(ui.tab); if (ui.tabHistory.length > 20) ui.tabHistory.shift(); } ui.tab = t; ui.pages = []; ui.sheet = null; emit(); },
  // 기기 뒤로 가기에서 탭 이동을 거꾸로 밟는다. 밟을 탭이 없으면 false(첫 화면)
  backTab() { const prev = ui.tabHistory.pop(); if (prev) { ui.tab = prev; ui.pages = []; ui.sheet = null; emit(); return true; } if (ui.tab !== 'home') { ui.tab = 'home'; ui.pages = []; ui.sheet = null; emit(); return true; } return false; },
  push(name, props) { ui.pages = ui.pages.concat({ name, props: props || {}, key: seq++ }); ui.sheet = null; emit(); },
  // guard: 저장하지 않은 글이 있을 때 뒤로 가기를 한 번 막는 함수(막았으면 true)
  // 지금 보이는 맨 위 페이지(나가는 중인 것은 세지 않는다)
  top() { for (let i = ui.pages.length - 1; i >= 0; i--) if (!ui.pages[i].out) return ui.pages[i]; return null; },
  pop(force) {
    if (!force && ui.guard && ui.guard()) return;
    ui.guard = null;
    const top = nav.top();
    if (!top) return;
    if (!motion.rich()) { drop(top.key); emit(); return; }
    ui.pages = ui.pages.map((p) => (p === top ? Object.assign({}, p, { out: true }) : p)); emit();
    setTimeout(() => { if (ui.pages.some((p) => p.key === top.key)) { drop(top.key); emit(); } }, OUT_MS);
  },
  sheet(name, props) { ui.sheet = { name, props: props || {}, key: seq++ }; emit(); },
  closeSheet() {
    const s = ui.sheet;
    if (!s || s.out) return;
    if (!motion.rich()) { ui.sheet = null; emit(); return; }
    ui.sheet = Object.assign({}, s, { out: true }); emit();
    setTimeout(() => { if (ui.sheet && ui.sheet.key === s.key) { ui.sheet = null; emit(); } }, OUT_MS);
  },
  toast(msg) { ui.toast = { msg, key: seq++ }; emit(); clearTimeout(toastTimer); toastTimer = setTimeout(() => { ui.toast = null; emit(); }, 2800); },
  confirm(c) { ui.confirm = c; emit(); },
  closeConfirm() { ui.confirm = null; emit(); },
};
