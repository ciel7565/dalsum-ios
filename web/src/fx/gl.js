// WebGL 장면 하나를 맡는 도우미.
//  · 그림: 미리 계산해 둔 그림(달 지도, 풍경, 깊이 그림)을 텍스처로 올려 셰이더가 읽는다(u_img0, u_img1 …)
//  · 그리기: 프레임마다 화면 가득 삼각형 하나를 그린다. 모든 계산은 조각 셰이더 안에서 한다
//  · 쉬기: 화면이 꺼졌거나, 스크롤로 화면 밖에 있거나, 다른 화면에 가려지면 멈춘다
const live = new Set();
const covered = {};
export function setCovered(layer, v) {
  v = !!v;
  if (!!covered[layer] === v) return;
  covered[layer] = v;
  live.forEach((s) => s.sync());
}

const VERT = 'attribute vec2 p;void main(){gl_Position=vec4(p,0.0,1.0);}';
const IMG = ['u_img0', 'u_img1', 'u_img2', 'u_img3'];

function compile(gl, type, src) {
  const s = gl.createShader(type);
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
    try { window.__fxerr = String(gl.getShaderInfoLog(s)).slice(0, 600); } catch (e) {}
    gl.deleteShader(s);
    return null;
  }
  return s;
}
function link(gl, frag) {
  const v = compile(gl, gl.VERTEX_SHADER, VERT), f = compile(gl, gl.FRAGMENT_SHADER, frag);
  if (!v || !f) return null;
  const p = gl.createProgram();
  gl.attachShader(p, v); gl.attachShader(p, f);
  gl.bindAttribLocation(p, 0, 'p');
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) { try { window.__fxerr = String(gl.getProgramInfoLog(p)).slice(0, 600); } catch (e) {} return null; }
  return p;
}

// 실패하면 null 을 돌려준다(그러면 부르는 쪽은 밑에 깔아 둔 그림을 그대로 둔다).
// images: 그림 주소 목록. 모두 올라온 뒤 첫 프레임을 그리고 onReady 를 부른다. 하나라도 못 읽으면 그리지 않는다.
export function createScene(canvas, { frag, images = [], layer = 'tab', fps = 30, maxPx = 560000, frame, onReady, onLost }) {
  const opts = { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, powerPreference: 'low-power' };
  const pics = images.map(() => null);
  let gl = null, prog = null, texs = [], up = [], loc = {};
  let raf = 0, last = 0, lastRaf = 0, slow = 0, frames = 0, scale = 1, w = 0, h = 0;
  let dead = false, lost = false, bad = false, inView = true, ready = false, told = false;

  function upload(i) {
    const im = pics[i];
    if (!gl || !im || !texs[i]) return;
    const max = gl.getParameter(gl.MAX_TEXTURE_SIZE);
    if (im.width > max || im.height > max) { bad = true; return; }
    gl.activeTexture(gl.TEXTURE0 + i);
    gl.bindTexture(gl.TEXTURE_2D, texs[i]);
    // 그림의 첫 줄이 텍스처의 위쪽(v=1)에 오도록 뒤집어 올리고, 색은 손대지 않는다
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    try { gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, im); up[i] = true; } catch (e) { bad = true; }
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    ready = !bad && up.every(Boolean);
  }

  function init() {
    try { gl = canvas.getContext('webgl', opts) || canvas.getContext('experimental-webgl', opts); } catch (e) { gl = null; }
    if (!gl) return false;
    prog = link(gl, frag);
    if (!prog) return false;
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND);
    loc = {}; told = false; w = h = 0;
    up = images.map(() => false);
    texs = images.map((_, i) => {
      const t = gl.createTexture();
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(gl.TEXTURE_2D, t);
      // 크기가 2의 거듭제곱이 아닌 그림이라 가장자리 고정 + 선형 보간만 쓴다
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      return t;
    });
    ready = !images.length;
    pics.forEach((im, i) => { if (im) upload(i); }); // 컨텍스트를 되찾았을 때: 이미 받아 둔 그림을 다시 올린다
    return true;
  }

  function resize() {
    const cw = canvas.clientWidth, ch = canvas.clientHeight;
    if (!cw || !ch) return false;
    let k = Math.min(window.devicePixelRatio || 1, 2) * scale;
    const px = cw * ch * k * k;
    if (px > maxPx) k *= Math.sqrt(maxPx / px);
    const nw = Math.max(2, Math.round(cw * k)), nh = Math.max(2, Math.round(ch * k));
    if (nw !== w || nh !== h) { canvas.width = w = nw; canvas.height = h = nh; }
    return true;
  }

  const U = (name) => (name in loc ? loc[name] : (loc[name] = gl.getUniformLocation(prog, name)));
  // 값의 개수에 맞춰 float · vec2 · vec3 · vec4 로 넘긴다
  const set = (name, a, b, c, d) => {
    const l = U(name);
    if (l == null) return;
    if (b === undefined) gl.uniform1f(l, a);
    else if (c === undefined) gl.uniform2f(l, a, b);
    else if (d === undefined) gl.uniform3f(l, a, b, c);
    else gl.uniform4f(l, a, b, c, d);
  };

  function tick(t) {
    raf = requestAnimationFrame(tick);
    if (lastRaf) slow = slow * 0.92 + (t - lastRaf > 34 ? 0.08 : 0);
    lastRaf = t;
    if (t - last < 1000 / fps - 3) return;
    last = t;
    // 화면이 버거워하면(프레임이 계속 늦으면) 그리는 크기를 한 단계씩 줄인다
    if (++frames % 90 === 0 && slow > 0.6 && scale > 0.55) { scale *= 0.8; slow = 0; }
    if (!resize()) return;
    gl.viewport(0, 0, w, h);
    gl.useProgram(prog);
    for (let i = 0; i < texs.length; i++) {
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(gl.TEXTURE_2D, texs[i]);
      const l = U(IMG[i]);
      if (l != null) gl.uniform1i(l, i);
    }
    set('u_res', w, h);
    frame(set, t / 1000);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    if (!told) { told = true; if (onReady) onReady(); }
  }

  const scene = {
    sync() {
      const run = !dead && !lost && !bad && ready && gl && !document.hidden && inView && !covered[layer];
      if (run && !raf) { lastRaf = 0; raf = requestAnimationFrame(tick); }
      else if (!run && raf) { cancelAnimationFrame(raf); raf = 0; }
    },
    destroy() {
      dead = true; scene.sync(); live.delete(scene);
      document.removeEventListener('visibilitychange', scene.sync);
      canvas.removeEventListener('webglcontextlost', onCtxLost);
      canvas.removeEventListener('webglcontextrestored', onCtxBack);
      if (io) io.disconnect();
      pics.forEach((im, i) => { if (im) { im.onload = im.onerror = null; pics[i] = null; } });
      try { const ext = gl && gl.getExtension('WEBGL_lose_context'); if (ext) ext.loseContext(); } catch (e) {}
      gl = null;
    },
  };
  function onCtxLost(e) { e.preventDefault(); lost = true; ready = false; scene.sync(); if (!dead && onLost) onLost(); }
  function onCtxBack() { if (dead) return; lost = false; if (init()) scene.sync(); }

  if (!init()) { try { const ext = gl && gl.getExtension('WEBGL_lose_context'); if (ext) ext.loseContext(); } catch (e) {} return null; }
  canvas.addEventListener('webglcontextlost', onCtxLost);
  canvas.addEventListener('webglcontextrestored', onCtxBack);
  document.addEventListener('visibilitychange', scene.sync);
  let io = null;
  if (typeof IntersectionObserver === 'function') {
    io = new IntersectionObserver((es) => { inView = es[es.length - 1].isIntersecting; scene.sync(); });
    io.observe(canvas);
  }
  images.forEach((url, i) => {
    const im = new Image();
    im.decoding = 'async';
    im.onload = () => { if (dead) return; pics[i] = im; upload(i); scene.sync(); };
    im.onerror = () => { bad = true; scene.sync(); };
    im.src = url;
  });
  live.add(scene);
  scene.sync();
  return scene;
}
