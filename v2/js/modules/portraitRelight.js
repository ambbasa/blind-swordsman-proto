/**
 * v2/js/modules/portraitRelight.js
 * 심안: 묵검 v417 — 초상화 2.5D 실시간 동적 라이팅 & 깊이 패럴랙스 렌더러
 * (relight-painted-surfaces 기법 기반: Depth + Tangent Normal + Roughness WebGL2 프래그먼트 셰이더)
 * - 모바일 60fps 안전: DPR 1.25 상한, 초상화별 텍스처 1회 캐시, WebGL 미지원·모션 축소 시 원본 <img> 무손실 폴백
 */

const MOOD_LIGHTS = {
  ash:   { key: [1.00, 0.72, 0.42], rim: [0.92, 0.36, 0.18] },
  frost: { key: [0.68, 0.90, 1.00], rim: [0.35, 0.68, 1.00] },
  blood: { key: [1.00, 0.34, 0.32], rim: [0.85, 0.14, 0.28] },
  abyss: { key: [0.42, 0.96, 0.84], rim: [0.58, 0.42, 1.00] },
  dawn:  { key: [1.00, 0.90, 0.62], rim: [1.00, 0.76, 0.38] }
};

const VERT_SRC = `#version 300 es
in vec2 aPos;
out vec2 vUv;
void main() {
  vUv = aPos * 0.5 + 0.5;
  vUv.y = 1.0 - vUv.y;
  gl_Position = vec4(aPos, 0.0, 1.0);
}`;

const FRAG_SRC = `#version 300 es
precision mediump float;
in vec2 vUv;
out vec4 outColor;

uniform sampler2D uPaint;
uniform sampler2D uNormal;
uniform sampler2D uDepth;
uniform sampler2D uRough;
uniform vec2 uLightXY;
uniform vec3 uKeyCol;
uniform vec3 uRimCol;
uniform vec2 uPxSize;

vec3 srgbToLin(vec3 c) { return pow(max(c, vec3(0.0)), vec3(2.2)); }
vec3 linToSrgb(vec3 c) { return pow(max(c, vec3(0.0)), vec3(1.0 / 2.2)); }

void main() {
  vec4 baseRaw = texture(uPaint, vUv);
  if (baseRaw.a < 0.02) discard;

  float depth0 = texture(uDepth, vUv).r;
  /* 내부만 최대 3.8 CSS px 깊이 패럴랙스 (외곽 실루엣 고정) */
  float edgeGuard = smoothstep(0.04, 0.22, min(min(vUv.x, 1.0 - vUv.x), min(vUv.y, 1.0 - vUv.y))) * smoothstep(0.10, 0.45, baseRaw.a);
  vec2 parOff = -uLightXY * (depth0 - 0.5) * 3.8 * uPxSize * edgeGuard;
  vec2 uv = clamp(vUv + parOff, vec2(0.002), vec2(0.998));

  vec4 paintS = texture(uPaint, uv);
  vec3 paintLin = srgbToLin(paintS.rgb);
  vec3 N = normalize(texture(uNormal, uv).rgb * 2.0 - 1.0);
  float rough = clamp(texture(uRough, uv).r, 0.16, 0.94);

  vec3 L = normalize(vec3(1.15 * uLightXY.x, 0.48 + 0.85 * uLightXY.y, 0.90));
  vec3 V = vec3(0.0, 0.0, 1.0);
  vec3 H = normalize(L + V);

  /* 5샘플 얕은 셀프 섀도우 (광원 방향으로 깊이 비교) */
  float dHere = texture(uDepth, uv).r;
  float occ = 0.0;
  vec2 stepUv = vec2(L.x, -L.y) * 5.5 * uPxSize;
  for (int i = 1; i <= 5; i++) {
    vec2 su = clamp(uv + stepUv * float(i), vec2(0.002), vec2(0.998));
    float dSample = texture(uDepth, su).r;
    occ += smoothstep(0.02, 0.14, dSample - dHere - 0.015 * float(i));
  }
  float shadow = 1.0 - clamp(occ * 0.13, 0.0, 0.42);

  /* Signed lighting difference: 한쪽은 은은히 어둡게, 반대쪽 베벨·칼날은 선명하게 발광 */
  float ndl = dot(N, L);
  float diffDelta = (ndl * shadow - 0.48) * 0.36;
  float specPow = mix(46.0, 6.0, rough * rough);
  float spec = pow(max(dot(N, H), 0.0), specPow) * (1.0 - rough * 0.72) * shadow * 0.58;

  /* 반대측 무드 림 라이트 */
  vec3 Lrim = normalize(vec3(-L.x, 0.35, 0.45));
  float rim = pow(clamp(1.0 - max(N.z, 0.0), 0.0, 1.0), 2.1) * max(dot(N, Lrim) * 0.5 + 0.5, 0.0) * 0.42;

  /* 어두운 먹물 영역은 반사 감쇠로 디테일 보존 */
  float lum = dot(paintLin, vec3(0.2126, 0.7152, 0.0722));
  float specMask = smoothstep(0.02, 0.20, lum);

  vec3 litLin = paintLin * (vec3(1.0) + uKeyCol * diffDelta)
              + uKeyCol * (spec * specMask)
              + uRimCol * (rim * (0.35 + 0.65 * specMask));

  outColor = vec4(linToSrgb(clamp(litLin, vec3(0.0), vec3(1.25))), paintS.a);
}`;

function compileShader(gl, type, src) {
  const sh = gl.createShader(type);
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    gl.deleteShader(sh);
    return null;
  }
  return sh;
}

function loadGlTex(gl, url) {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
      resolve({ tex, w: img.naturalWidth || 320, h: img.naturalHeight || 320 });
    };
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

export function createPortraitRelight(canvas, stageEl) {
  if (!canvas || typeof WebGL2RenderingContext === 'undefined') return null;
  let gl = null;
  try {
    gl = canvas.getContext('webgl2', { alpha: true, antialias: false, premultipliedAlpha: false, preserveDrawingBuffer: false });
  } catch (_) { gl = null; }
  if (!gl) return null;

  const vs = compileShader(gl, gl.VERTEX_SHADER, VERT_SRC);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAG_SRC);
  if (!vs || !fs) return null;
  const prog = gl.createProgram();
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return null;

  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const locPos = gl.getAttribLocation(prog, 'aPos');
  const uLoc = {
    paint:  gl.getUniformLocation(prog, 'uPaint'),
    normal: gl.getUniformLocation(prog, 'uNormal'),
    depth:  gl.getUniformLocation(prog, 'uDepth'),
    rough:  gl.getUniformLocation(prog, 'uRough'),
    light:  gl.getUniformLocation(prog, 'uLightXY'),
    keyCol: gl.getUniformLocation(prog, 'uKeyCol'),
    rimCol: gl.getUniformLocation(prog, 'uRimCol'),
    pxSize: gl.getUniformLocation(prog, 'uPxSize'),
  };

  const cache = new Map();
  let curSet = null;
  let curMood = 'ash';
  let curSrc = '';
  let targetX = -0.35, targetY = 0.28;
  let curX = -0.35, curY = 0.28;
  let sweepPhase = 0;
  let pointerActive = false;
  let rafId = 0;
  let active = false;
  let dirty = true;
  let lastDrawTs = 0;
  let cachedW = 280, cachedH = 280;

  function syncSize() {
    const dpr = Math.min(1.25, window.devicePixelRatio || 1);
    cachedW = Math.max(120, Math.round((canvas.clientWidth || 280) * dpr));
    cachedH = Math.max(120, Math.round((canvas.clientHeight || 280) * dpr));
    dirty = true;
  }
  function onResize() { if (active) syncSize(); }
  if (typeof window !== 'undefined') window.addEventListener('resize', onResize, { passive: true });

  function onPointerMove(e) {
    if (!active || !stageEl) return;
    const r = stageEl.getBoundingClientRect();
    if (!r.width || !r.height) return;
    pointerActive = true;
    dirty = true;
    targetX = Math.max(-1, Math.min(1, ((e.clientX - r.left) / r.width) * 2 - 1));
    targetY = Math.max(-1, Math.min(1, 1 - ((e.clientY - r.top) / r.height) * 2));
  }
  if (stageEl) stageEl.addEventListener('pointermove', onPointerMove, { passive: true });

  function drawFrame(ts) {
    if (!active) { rafId = 0; return; }
    /* v547 game-perf: 아이들 30fps 제한 + 포인터 정지 시 중복 GPU 드로우 생략 + 레이아웃 리플로우 제거 */
    if (!dirty && ts && lastDrawTs && (ts - lastDrawTs) < 32) {
      rafId = requestAnimationFrame(drawFrame);
      return;
    }
    if (curSet && curSet.paint && curSet.normal && curSet.depth && curSet.rough) {
      if (!pointerActive) sweepPhase += 0.032;
      const autoX = Math.sin(sweepPhase * 0.72) * 0.68;
      const autoY = 0.22 + Math.cos(sweepPhase * 0.52) * 0.34;
      const gx = pointerActive ? targetX : autoX;
      const gy = pointerActive ? targetY : autoY;
      const dx = gx - curX, dy = gy - curY;
      if (pointerActive && !dirty && Math.abs(dx) < 0.002 && Math.abs(dy) < 0.002) {
        rafId = requestAnimationFrame(drawFrame);
        return;
      }
      curX += dx * 0.14;
      curY += dy * 0.14;
      dirty = false;
      lastDrawTs = ts || 0;

      const cw = cachedW;
      const ch = cachedH;
      if (canvas.width !== cw || canvas.height !== ch) {
        canvas.width = cw;
        canvas.height = ch;
      }
      gl.viewport(0, 0, cw, ch);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.useProgram(prog);
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.enableVertexAttribArray(locPos);
      gl.vertexAttribPointer(locPos, 2, gl.FLOAT, false, 0, 0);

      const m = MOOD_LIGHTS[curMood] || MOOD_LIGHTS.ash;
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, curSet.paint.tex);  gl.uniform1i(uLoc.paint, 0);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, curSet.normal.tex); gl.uniform1i(uLoc.normal, 1);
      gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, curSet.depth.tex);  gl.uniform1i(uLoc.depth, 2);
      gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, curSet.rough.tex);  gl.uniform1i(uLoc.rough, 3);
      gl.uniform2f(uLoc.light, curX, curY);
      gl.uniform3f(uLoc.keyCol, m.key[0], m.key[1], m.key[2]);
      gl.uniform3f(uLoc.rimCol, m.rim[0], m.rim[1], m.rim[2]);
      gl.uniform2f(uLoc.pxSize, 1.0 / cw, 1.0 / ch);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      canvas.classList.add('ready');
    }
    rafId = requestAnimationFrame(drawFrame);
  }

  function setPortrait(src, mood) {
    curMood = mood || 'ash';
    if (!src) { stop(); return; }
    active = true;
    pointerActive = false;
    syncSize();
    /* 새 대사 비트마다 광원이 좌→우로 부드럽게 스윕되도록 위상 리셋 */
    sweepPhase = (sweepPhase + 1.1) % 6.28;
    if (!rafId) rafId = requestAnimationFrame(drawFrame);
    if (src === curSrc && curSet) return;
    curSrc = src;
    canvas.classList.remove('ready');
    if (cache.has(src)) {
      curSet = cache.get(src);
      return;
    }
    const qIdx = src.indexOf('?');
    const clean = qIdx >= 0 ? src.slice(0, qIdx) : src;
    const qs = qIdx >= 0 ? src.slice(qIdx) : '';
    const base = clean.replace(/\.webp$/i, '');
    Promise.all([
      loadGlTex(gl, src),
      loadGlTex(gl, base + '_normal.webp' + qs),
      loadGlTex(gl, base + '_depth.webp' + qs),
      loadGlTex(gl, base + '_rough.webp' + qs),
    ]).then(([paint, normal, depth, rough]) => {
      if (!paint || !normal || !depth || !rough) return;
      const set = { paint, normal, depth, rough };
      cache.set(src, set);
      if (curSrc === src) curSet = set;
    });
  }

  function impulse(dir) {
    pointerActive = false;
    dirty = true;
    curX = dir > 0 ? -0.95 : 0.95;
    curY = 0.55;
  }

  function stop() {
    active = false;
    if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
    canvas.classList.remove('ready');
  }

  function dispose() {
    stop();
    if (stageEl) stageEl.removeEventListener('pointermove', onPointerMove);
    if (typeof window !== 'undefined') window.removeEventListener('resize', onResize);
    cache.forEach(function (set) {
      if (!set) return;
      ['paint', 'normal', 'depth', 'rough'].forEach(function (k) {
        if (set[k] && set[k].tex) { try { gl.deleteTexture(set[k].tex); } catch (_) { /* non-fatal dispose */ } }
      });
    });
    cache.clear();
    curSet = null;
    try { gl.deleteBuffer(buf); gl.deleteProgram(prog); } catch (_) { /* non-fatal dispose */ }
  }

  return { setPortrait, impulse, stop, dispose };
}
