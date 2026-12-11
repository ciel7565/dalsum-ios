// 움직임 수준과 기울기(시차) 값.
//  · rich(): 설정이 '풍부하게'이고, 기기가 '동작 줄이기'를 요청하지 않았을 때만 3D·입자를 켠다
//  · tilt: 기기를 기울이거나 마우스를 움직이면 -1..1 로 부드럽게 따라오는 값
import { getState } from '../store.js';
import { kind } from '../platform.js';

const mq = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;
export const motion = {
  reduced: () => !!(mq && mq.matches),
  rich: () => getState().settings.motion !== 'calm' && !(mq && mq.matches),
};

export const tilt = { x: 0, y: 0, tx: 0, ty: 0 };
const clamp = (v) => Math.max(-1, Math.min(1, v));
let users = 0, b0 = null, g0 = null;
let granted = false, asking = false, tries = 0, seen = false;
const waiters = new Set();

function onOrient(e) {
  if (e.beta == null || e.gamma == null) return;   // 센서가 없는 기기는 빈 값을 한 번 보낸다
  if (!seen) { seen = true; waiters.forEach((f) => f()); waiters.clear(); }
  if (b0 == null) { b0 = e.beta; g0 = e.gamma; }
  // 기준점이 천천히 따라오게 해서, 가만히 들고 있으면 가운데로 돌아온다
  b0 += (e.beta - b0) * 0.02; g0 += (e.gamma - g0) * 0.02;
  tilt.tx = clamp((e.gamma - g0) / 16); tilt.ty = clamp((e.beta - b0) / 16);
}
function onMouse(e) {
  if (e.pointerType !== 'mouse') return;
  tilt.tx = clamp((e.clientX / window.innerWidth) * 2 - 1); tilt.ty = clamp((e.clientY / window.innerHeight) * 2 - 1);
}

// 기울기 값 듣기
//  · 듣는 것은 어디서나 한다. 안드로이드(Chrome 계열)는 그것만으로 값이 온다.
//  · iOS 는 허락을 받기 전에는 들어도 값이 오지 않고, 허락 요청은 손가락으로 화면을 누른 바로 그 순간에만 할 수 있다.
//    달숨 iOS 앱은 묻는 창 없이 허락하게 해 두었으므로(ios/main.m 의 requestDeviceOrientationAndMotionPermission…),
//    기울기를 쓰는 화면이 떠 있을 때 누르는 순간에 구한다. 받아들여지지 않으면 다음에 누를 때 다시 구한다.
//  · iOS 브라우저(홈 화면에 추가한 판)에서는 느닷없이 허락 창이 뜨지 않도록 구하지 않는다.
//  값이 오지 않는 곳에서는 풍경이 저절로 천천히 흔들리는 것만 보이고(shaders.js 의 시차 계산) 나머지는 같다.
//
//  주의: requestPermission 함수가 있는지로 "허락이 필요한 기기"를 가려내면 안 된다. Chrome 에도 그 함수가 있고
//  (부르면 곧바로 granted), 값은 부르지 않아도 온다. 1.1.0 까지는 그렇게 가려내다가 안드로이드에서도 듣지 않았다.
const OE = () => window.DeviceOrientationEvent;
const GESTURES = ['touchend', 'click'];
const unask = () => GESTURES.forEach((n) => window.removeEventListener(n, ask, true));
// 허락을 받은 뒤에 다시 걸어야 값이 오기 시작하는 경우에 대비해, 떼었다가 다시 건다
function listen() {
  window.removeEventListener('deviceorientation', onOrient);
  window.addEventListener('deviceorientation', onOrient, { passive: true });
}
function ask() {
  if (asking || granted || tries >= 12 || users <= 0) return;
  asking = true; tries++;
  let p;
  try { p = OE().requestPermission(); } catch (e) { asking = false; return; }
  Promise.resolve(p).then((r) => {
    asking = false;
    if (r === 'granted') { granted = true; unask(); if (users > 0) listen(); } else { tries = 12; unask(); }
  }, () => { asking = false; });
}
export function tiltOn() {
  if (users++ > 0) return;
  window.addEventListener('pointermove', onMouse, { passive: true });
  if (typeof OE() !== 'function') return;
  listen();
  if (kind === 'ios' && !granted && typeof OE().requestPermission === 'function') GESTURES.forEach((n) => window.addEventListener(n, ask, true));
}
export function tiltOff() {
  if (--users > 0) return;
  users = 0; b0 = g0 = null; tilt.tx = tilt.ty = 0;
  window.removeEventListener('deviceorientation', onOrient);
  window.removeEventListener('pointermove', onMouse);
  unask();
}
export function tiltStep() {
  tilt.x += (tilt.tx - tilt.x) * 0.07; tilt.y += (tilt.ty - tilt.y) * 0.07;
  return tilt;
}
// 기울기 값이 실제로 들어온 적이 있으면(또는 처음 들어오는 순간) 불러 준다. 돌려주는 함수를 부르면 기다리기를 그만둔다.
// 풍경 화면이 "기울이면 깊이가 생겨요" 안내를, 정말 그렇게 되는 기기에서만 보여 주는 데 쓴다.
export function onTiltSeen(cb) {
  if (seen) { cb(); return () => {}; }
  waiters.add(cb); return () => { waiters.delete(cb); };
}
