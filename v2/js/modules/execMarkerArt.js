/* v2/js/modules/execMarkerArt.js — 심안: 묵검 v666 동양 수묵·금박 인살(처형) 표식 프로시저럴 텍스처 */

let _cache = null;

function makeCanvas(size) {
  if (typeof document === 'undefined' || !document.createElement) return null;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  return c;
}

function toTex(THREE, canvas) {
  if (!canvas || !THREE || typeof THREE.CanvasTexture !== 'function') return null;
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  if (THREE.SRGBColorSpace) tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** 1) 수묵 번짐 후광 텍스처 (금빛 준비 시 먹빛 대비용 — executionMarkerOutline) */
function drawInkHalo(size) {
  const c = makeCanvas(size);
  if (!c) return null;
  const ctx = c.getContext('2d');
  const cx = size * 0.5, cy = size * 0.5, R = size * 0.46;

  // 부드러운 수묵 중심 번짐
  const g = ctx.createRadialGradient(cx, cy, R * 0.08, cx, cy, R);
  g.addColorStop(0.0, 'rgba(255,255,255,0.92)');
  g.addColorStop(0.42, 'rgba(255,255,255,0.78)');
  g.addColorStop(0.72, 'rgba(255,255,255,0.34)');
  g.addColorStop(1.0, 'rgba(255,255,255,0.0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(cx, cy, R, 0, Math.PI * 2);
  ctx.fill();

  // 유기적인 붓번짐 외곽과 먹물 방울
  ctx.save();
  ctx.translate(cx, cy);
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2 + (i % 3) * 0.08;
    const dist = R * (0.58 + (i % 5) * 0.065);
    const rad = R * (0.09 + (i % 4) * 0.035);
    const bg = ctx.createRadialGradient(Math.cos(a) * dist, Math.sin(a) * dist, 0, Math.cos(a) * dist, Math.sin(a) * dist, rad);
    bg.addColorStop(0, 'rgba(255,255,255,0.36)');
    bg.addColorStop(1, 'rgba(255,255,255,0.0)');
    ctx.fillStyle = bg;
    ctx.beginPath();
    ctx.arc(Math.cos(a) * dist, Math.sin(a) * dist, rad, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
  return c;
}

/** 2) 외곽 수묵 붓원환 + 금박 세공 문양 텍스처 (outerMat) */
function drawOuterSeal(size) {
  const c = makeCanvas(size);
  if (!c) return null;
  const ctx = c.getContext('2d');
  const cx = size * 0.5, cy = size * 0.5, R = size * 0.37;
  ctx.save();
  ctx.translate(cx, cy);

  // A. 끊어진 수묵 붓원환(圓相) 2개 호 — 끝이 붓끝처럼 가늘어지는 가변 두께
  const drawBrushArc = (startA, sweepA, radius, maxW) => {
    const steps = 64;
    for (let i = 0; i < steps; i++) {
      const u0 = i / steps;
      const u1 = (i + 1) / steps;
      const a0 = startA + sweepA * u0;
      const a1 = startA + sweepA * u1;
      const taper = Math.sin(Math.PI * ((u0 + u1) * 0.5));
      const wobble = 1 + Math.sin(u0 * 19) * 0.14;
      const w = Math.max(1.2, maxW * Math.pow(taper, 0.72) * wobble);
      ctx.strokeStyle = `rgba(255,255,255,${(0.28 + 0.68 * taper).toFixed(3)})`;
      ctx.lineWidth = w;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(0, 0, radius, a0, a1);
      ctx.stroke();
    }
  };
  drawBrushArc(0.22, Math.PI * 0.78, R, size * 0.032);
  drawBrushArc(Math.PI + 0.22, Math.PI * 0.78, R, size * 0.032);
  // 보조 세필 내환
  drawBrushArc(-0.35, Math.PI * 0.62, R * 0.87, size * 0.011);
  drawBrushArc(Math.PI - 0.35, Math.PI * 0.62, R * 0.87, size * 0.011);

  // B. 동양 금박 세공 8방위 침(針) 장식
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    const isMajor = (i % 2 === 0);
    ctx.save();
    ctx.rotate(a);
    const r0 = R * (isMajor ? 0.76 : 0.86);
    const r1 = R * (isMajor ? 1.18 : 1.06);
    const hw = size * (isMajor ? 0.017 : 0.009);
    ctx.fillStyle = isMajor ? 'rgba(255,255,255,0.95)' : 'rgba(255,255,255,0.72)';
    ctx.beginPath();
    ctx.moveTo(0, -r1);
    ctx.lineTo(hw, -r0 - (r1 - r0) * 0.32);
    ctx.lineTo(0, -r0);
    ctx.lineTo(-hw, -r0 - (r1 - r0) * 0.32);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // C. 섬세한 이중 마름모 세공 테두리 (보스 체력바 금박 장식 톤과 통일)
  const drawFiligreeDiamond = (rad, lw, alpha) => {
    ctx.strokeStyle = `rgba(255,255,255,${alpha})`;
    ctx.lineWidth = lw;
    ctx.beginPath();
    ctx.moveTo(0, -rad);
    ctx.lineTo(rad, 0);
    ctx.lineTo(0, rad);
    ctx.lineTo(-rad, 0);
    ctx.closePath();
    ctx.stroke();
  };
  drawFiligreeDiamond(R * 0.79, size * 0.0075, 0.82);
  drawFiligreeDiamond(R * 0.71, size * 0.004, 0.45);

  // D. 흩날리는 금박/먹가루 미세 점묘
  for (let i = 0; i < 18; i++) {
    const a = i * 2.39996;
    const dist = R * (0.94 + (i % 5) * 0.065);
    const pr = size * (0.004 + (i % 3) * 0.0025);
    ctx.fillStyle = `rgba(255,255,255,${(0.45 + (i % 4) * 0.14).toFixed(2)})`;
    ctx.beginPath();
    ctx.arc(Math.cos(a) * dist, Math.sin(a) * dist, pr, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
  return c;
}

/** 3) 중앙 인살 참격 십자 + 심안 핵 텍스처 (innerMat) */
function drawInnerSigil(size) {
  const c = makeCanvas(size);
  if (!c) return null;
  const ctx = c.getContext('2d');
  const cx = size * 0.5, cy = size * 0.5, R = size * 0.39;
  ctx.save();
  ctx.translate(cx, cy);

  // A. 4방향 대각선 검섬(劍閃) 날카로운 테이퍼드 참격 광선
  const drawBladeRay = (angle, len, thick, alpha) => {
    ctx.save();
    ctx.rotate(angle);
    const g = ctx.createLinearGradient(-len, 0, len, 0);
    g.addColorStop(0.0, 'rgba(255,255,255,0.0)');
    g.addColorStop(0.18, `rgba(255,255,255,${(alpha * 0.75).toFixed(2)})`);
    g.addColorStop(0.5, `rgba(255,255,255,${alpha.toFixed(2)})`);
    g.addColorStop(0.82, `rgba(255,255,255,${(alpha * 0.75).toFixed(2)})`);
    g.addColorStop(1.0, 'rgba(255,255,255,0.0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(-len, 0);
    ctx.quadraticCurveTo(0, -thick, len, 0);
    ctx.quadraticCurveTo(0, thick, -len, 0);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  };
  drawBladeRay(Math.PI / 4, R * 1.02, size * 0.026, 0.98);
  drawBladeRay(-Math.PI / 4, R * 1.02, size * 0.026, 0.98);
  // 보조 십자 섬광(수평/수직)
  drawBladeRay(0, R * 0.68, size * 0.012, 0.78);
  drawBladeRay(Math.PI / 2, R * 0.68, size * 0.012, 0.78);

  // B. 중앙 연꽃·마름모 이중 봉인 핵
  const coreR = R * 0.27;
  ctx.strokeStyle = 'rgba(255,255,255,0.92)';
  ctx.lineWidth = size * 0.011;
  ctx.beginPath();
  ctx.moveTo(0, -coreR);
  ctx.lineTo(coreR, 0);
  ctx.lineTo(0, coreR);
  ctx.lineTo(-coreR, 0);
  ctx.closePath();
  ctx.stroke();

  // C. 탭 초점용 발광 심안 핵(Core Ember)
  const cg = ctx.createRadialGradient(0, 0, 0, 0, 0, coreR * 0.72);
  cg.addColorStop(0.0, 'rgba(255,255,255,1.0)');
  cg.addColorStop(0.38, 'rgba(255,255,255,0.88)');
  cg.addColorStop(1.0, 'rgba(255,255,255,0.0)');
  ctx.fillStyle = cg;
  ctx.beginPath();
  ctx.arc(0, 0, coreR * 0.72, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
  return c;
}

/** 4) 가산 발광 오라 & 검광 플레어 텍스처 (auraMat) */
function drawAuraGlow(size) {
  const c = makeCanvas(size);
  if (!c) return null;
  const ctx = c.getContext('2d');
  const cx = size * 0.5, cy = size * 0.5, R = size * 0.48;
  const g = ctx.createRadialGradient(cx, cy, R * 0.04, cx, cy, R);
  g.addColorStop(0.0, 'rgba(255,255,255,0.82)');
  g.addColorStop(0.28, 'rgba(255,255,255,0.34)');
  g.addColorStop(0.62, 'rgba(255,255,255,0.10)');
  g.addColorStop(1.0, 'rgba(255,255,255,0.0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(cx, cy, R, 0, Math.PI * 2);
  ctx.fill();
  return c;
}

/** 캐시된 인살 표식 텍스처 세트 반환 (헤드리스 Node 테스트 환경에서는 null 맵 반환) */
export function getExecMarkerTextures(THREE) {
  if (_cache) return _cache;
  if (typeof document === 'undefined') {
    _cache = { halo: null, outer: null, inner: null, aura: null };
    return _cache;
  }
  const sz = 512;
  _cache = {
    halo: toTex(THREE, drawInkHalo(sz)),
    outer: toTex(THREE, drawOuterSeal(sz)),
    inner: toTex(THREE, drawInnerSigil(sz)),
    aura: toTex(THREE, drawAuraGlow(sz)),
  };
  return _cache;
}
