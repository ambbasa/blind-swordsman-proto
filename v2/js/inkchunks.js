/* 심안 v0.22 — 3×3 시드 청크 무한 맵 (inkchunks.js)
   24m × 24m 청크 하나를 (cx, cz, stageId) 시드로 절차 생성한다.
   영웅이 청크 경계를 넘을 때마다 3×3 창을 밀고, 창 밖으로 나간 청크는 버린다.
   같은 자리로 돌아오면 같은 소품이 다시 서고(시드 고정), 부순 묵항아리는 그대로 부서진 채다.
   소품은 전부 InstancedMesh 배칭 → 청크 아홉 개를 세워도 드로우콜은 열 몇 개. */

import * as THREE from 'three';
import { groundSet, plainSet, mulberry } from './inkbake.js';
import { texOf, panoOf } from './inkdiorama.js';
import { floorInfo } from './inkfloor.js';
import { buildArena, ARENA } from './inkarena.js';
import { LANDMARKS, STAGE_SCENERY, groundPoint } from './modules/stageScenery.js';
import { createGroundClutter } from './modules/groundClutter3d.js';

export const CHUNK = 24;
export const WINDOW_R = 1; /* 3×3 */
/* v0.37: 카메라 방위는 고정 45°(쿼터뷰) — 큰 소품(집·소나무·석등·바위)은 교차 평면 대신
   카메라를 바라보는 한 장으로 세운다. 교차시키면 집이 두 채 겹친 X자로 보였다. */
const CAM_RY = Math.PI * 0.25;
function faceRy(rnd, spread) {
  const r = (typeof rnd === 'function' ? rnd() : 0.5) - 0.5;
  return CAM_RY + r * (spread == null ? 0.26 : spread);
}
/* 장별 바닥 텍스처(복제본) 캐시 — 장을 오갈 때 같은 512 판을 다시 GPU에 올리지 않는다. */
const FLOOR_CACHE = new Map();
const PBR_GROUND_CACHE = new Map();
const _pbrTexLoader = new THREE.TextureLoader();
function loadPbrGroundSet(biomeKey, rep) {
  const k = biomeKey + ':' + rep;
  if (PBR_GROUND_CACHE.has(k)) return PBR_GROUND_CACHE.get(k);
  const mk = (suf, isSrgb) => {
    const url = new URL('../assets/textures/ground/' + biomeKey + '_' + suf + '.webp?v=v712', import.meta.url).href;
    const tx = _pbrTexLoader.load(url);
    tx.wrapS = tx.wrapT = THREE.RepeatWrapping;
    tx.repeat.set(rep, rep);
    tx.anisotropy = 8;
    tx.colorSpace = isSrgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tx.minFilter = THREE.LinearMipmapLinearFilter;
    tx.magFilter = THREE.LinearFilter;
    tx.generateMipmaps = true;
    return tx;
  };
  const set = { diffTex: mk('diff', true), normalTex: mk('nor', false), roughTex: mk('arm', false) };
  PBR_GROUND_CACHE.set(k, set);
  return set;
}
const TAU = Math.PI * 2;
const HALF = CHUNK / 2;

/* v0.37 QA 조정 노브: URL 로 바닥 밝기·병풍 반경/높이를 바로 바꿔 가며 스크린샷을 비교한다.
   (?floorMul=0.45&screenR=22&screenH=7) 값이 없으면 아래 기본값. */
function qnum(k, d) {
  try {
    const v = parseFloat(new URLSearchParams(location.search).get(k));
    return isFinite(v) && v > 0 ? v : d;
  } catch (e) { return d; }
}
const FLOOR_MUL = qnum('floorMul', 0.22);   /* v0.43: 한지 바탕 알베도(예전 밤 돌바닥보다 밝되 종이처럼) */
const SCREEN_R = qnum('screenR', 21);
const SCREEN_H = qnum('screenH', 11);

const GROUND_STYLE = {
  1: { stone: [0.195, 0.205, 0.21], dirt: [0.095, 0.095, 0.10], moss: 0.22, wet: 0.7, seed: 11 },
  2: { stone: [0.29, 0.32, 0.37], dirt: [0.14, 0.16, 0.21], moss: 0.12, wet: 0.78, seed: 23 },
  3: { stone: [0.28, 0.31, 0.24], dirt: [0.15, 0.18, 0.13], moss: 0.8, wet: 0.5, seed: 37 },
  4: { stone: [0.36, 0.26, 0.23], dirt: [0.18, 0.12, 0.11], moss: 0.14, wet: 0.45, seed: 41 },
  /* 제2막 안개 산사 */
  5: { stone: [0.20, 0.26, 0.28], dirt: [0.09, 0.12, 0.14], moss: 0.42, wet: 0.88, seed: 53 },
  6: { stone: [0.30, 0.33, 0.38], dirt: [0.14, 0.17, 0.22], moss: 0.10, wet: 0.62, seed: 61 },
  7: { stone: [0.20, 0.24, 0.18], dirt: [0.10, 0.13, 0.09], moss: 0.74, wet: 0.40, seed: 71 },
  8: { stone: [0.26, 0.24, 0.30], dirt: [0.12, 0.11, 0.15], moss: 0.30, wet: 0.68, seed: 83 },
  /* 제3막 혈월의 나락 */
  9: { stone: [0.32, 0.15, 0.15], dirt: [0.16, 0.06, 0.07], moss: 0.06, wet: 0.72, seed: 97 },
  10: { stone: [0.30, 0.25, 0.19], dirt: [0.15, 0.12, 0.09], moss: 0.12, wet: 0.34, seed: 103 },
  11: { stone: [0.28, 0.11, 0.13], dirt: [0.13, 0.04, 0.05], moss: 0.04, wet: 0.66, seed: 113 },
  12: { stone: [0.22, 0.07, 0.10], dirt: [0.10, 0.02, 0.04], moss: 0.02, wet: 0.80, seed: 127 }
};

export function chunkOf(v) { return Math.floor(v / CHUNK); }
export function chunkKey(cx, cz) { return cx + ':' + cz; }

/* 타이틀 유휴 예열: 한 장의 바닥 판석을 미리 굽는다(groundSet은 캐시된다). */
export function prebakeGroundStage(stageId) {
  groundSet(GROUND_STYLE[stageId] || GROUND_STYLE[1]);
  return stageId;
}
/* v0.41 QA: 바닥 에셋 로드 상태 */
export function floorStatus() { return floorInfo(); }

/* 좌표를 섞어 32bit 시드로: 같은 자리·같은 장은 언제나 같은 무대. */
export function seedOf(cx, cz, stageId) {
  let h = Math.imul(cx | 0, 374761393) ^ Math.imul(cz | 0, 668265263) ^ Math.imul(stageId | 0, 2246822519);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h = Math.imul(h ^ (h >>> 16), 2246822519);
  return (h ^ (h >>> 15)) >>> 0;
}


/* v1.55: 고정 아레나 전용 — 구형 3×3 무한 청크 절차 생성기(~1,300줄) 제거, QA 호환 스텁만 유지 */
export function buildChunkData(cx, cz, stageId) {
  return { cx: cx | 0, cz: cz | 0, stageId: stageId || 1, seed: seedOf(cx, cz, stageId), buckets: {}, jars: [], lights: [] };
}

function createArenaWorld(opts) {
  opts = opts || {};
  const stageId = opts.stageId || 1;
  const mapId = opts.mapId || 'map1';
  const group = new THREE.Group();
  group.name = 'arenaWorld-' + mapId + '-' + stageId;

  const plan = STAGE_SCENERY[stageId] || STAGE_SCENERY[1];
  const groundBase = new THREE.Color(0xd8dde2); /* v567: true physical PBR floor albedo (was 0x465260 = 8% linear black) */
  const softGround = plan.ground === 'river' || plan.ground === 'trail';
  const emberGroundTex = (function () {
    const S = 1024;
    const c = document.createElement('canvas');
    c.width = c.height = S;
    const g = c.getContext('2d');
    const pal = { base: plan.edge, mid: plan.mid, edge: plan.edge };

    const rg = g.createRadialGradient(S * 0.5, S * 0.5, S * 0.06, S * 0.5, S * 0.5, S * 0.54);
    rg.addColorStop(0, pal.mid);
    rg.addColorStop(0.62, pal.base);
    rg.addColorStop(1, pal.edge);
    g.fillStyle = pal.mid; /* v566 pure stock: no baked radial vignette */
    g.fillRect(0, 0, S, S);

    let rs = (stageId || 1) * 9973 + 31;
    const rr = function () { rs = (rs * 16807) % 2147483647; return (rs - 1) / 2147483646; };

    // Build broad masses first; detail stays on the banks rather than beneath the hero.
    const unit = S / (2 * ARENA.GROUND);
    const route = plan.route.map(([side, depth]) => {
      const { x, z } = groundPoint(side, depth);
      return [S / 2 + x * unit, S / 2 + z * unit];
    });
    // Continue the lane beyond the fighting area; a round stroke cap in the
    // camera looks like a painted button rather than a road into the scenery.
    function beyond(a, b) {
      const dx = a[0] - b[0], dy = a[1] - b[1];
      const scale = unit * 28 / Math.hypot(dx, dy);
      return [a[0] + dx * scale, a[1] + dy * scale];
    }
    route.unshift(beyond(route[0], route[1]));
    route.push(beyond(route[route.length - 1], route[route.length - 2]));
    function traceRoute() {
      g.beginPath(); g.moveTo(...route[0]);
      for (let i = 1; i < route.length - 1; i++) {
        const next = route[i+1], here = route[i];
        g.quadraticCurveTo(...here, (here[0]+next[0])/2, (here[1]+next[1])/2);
      }
      g.lineTo(...route[route.length-1]);
    }
    g.lineJoin = g.lineCap = 'round';
    // Overlapping translucent shoulders soften the boundary without a blur pass.
    traceRoute();
    if (plan.ground === 'river') {
      // Rich East-Asian ink-wash river channel so bridges & jetties visibly span flowing water
      const bankCol = stageId === 14 ? '#3c6272' : '#4a646e';
      const waterCol = stageId === 14 ? '#1a495e' : '#1e4656';
      const deepCol = stageId === 14 ? '#0e2c3d' : '#122f3c';
      const rippleCol = stageId === 14 ? '#a6e4f2' : '#b2e2ea';
      const width = 5.8;
      for (const [col, extra, opacity] of [
        [bankCol, 2.8, 0.32],
        [bankCol, 1.4, 0.42],
        [waterCol, 0.2, 0.82],
        [deepCol, -1.2, 0.72]
      ]) {
        g.strokeStyle = col;
        g.globalAlpha = opacity;
        g.lineWidth = Math.max(0.8, width + extra) * unit;
        g.stroke();
      }
      // v2.47: 실시간 수묵 담채 FBM 강물(inkWater3d.js)이 이 강바닥 위를 흐르도록 정적 점선 제거
      // v569: 강변 어두운 자갈·진흙 음영·마른 균열 디테일 (10장 뼈의 강 등 평면 단색 탈피)
      g.save();
      for (let i = 0; i < 42; i++) {
        const sx = rr() * S, sy = rr() * S;
        const rad = unit * (1.8 + rr() * 4.5);
        const grad = g.createRadialGradient(sx, sy, rad * 0.1, sx, sy, rad);
        if (i % 2 === 0) {
          grad.addColorStop(0, 'rgba(18,12,12,0.34)');
          grad.addColorStop(1, 'rgba(18,12,12,0.0)');
        } else {
          grad.addColorStop(0, 'rgba(94,68,54,0.22)');
          grad.addColorStop(1, 'rgba(94,68,54,0.0)');
        }
        g.fillStyle = grad;
        g.beginPath(); g.arc(sx, sy, rad, 0, Math.PI * 2); g.fill();
      }
      for (let i = 0; i < 1400; i++) {
        const x = rr() * S, y = rr() * S;
        const r = 0.9 + rr() * 2.5;
        g.fillStyle = i % 5 === 0 ? 'rgba(168,152,134,0.26)' : (i % 2 ? 'rgba(20,14,14,0.38)' : 'rgba(84,62,50,0.30)');
        g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
      }
      g.restore();
    } else {
      // Wave H1 (v561): 직선 경계 띠 제거 — 경로를 따라 부드럽게 번지는 다중 방사형 워시로 자연스러운 길 표현
      g.save();
      for (let seg = 1; seg < route.length; seg++) {
        const [ax, ay] = route[seg - 1];
        const [bx, by] = route[seg];
        const segLen = Math.hypot(bx - ax, by - ay);
        const steps = Math.max(8, Math.ceil(segLen / (unit * 1.15)));
        for (let st = 0; st <= steps; st++) {
          const frac = st / steps;
          const jx = (rr() - 0.5) * unit * 1.4;
          const jy = (rr() - 0.5) * unit * 1.4;
          const px = ax + (bx - ax) * frac + jx;
          const py = ay + (by - ay) * frac + jy;
          const rad = unit * (3.2 + rr() * 2.4);
          const rg2 = g.createRadialGradient(px, py, rad * 0.08, px, py, rad);
          rg2.addColorStop(0, plan.path);
          rg2.addColorStop(0.55, plan.mid);
          rg2.addColorStop(1, 'rgba(0,0,0,0)');
          g.globalAlpha = stageId === 6 ? 0.06 : 0.14;
          g.fillStyle = rg2;
          g.beginPath(); g.arc(px, py, rad, 0, Math.PI * 2); g.fill();
        }
      }
      g.restore();
    }
    g.globalAlpha = 1;
    if (plan.ground === 'court') {
      g.beginPath();
      for (let i=0;i<8;i++) {
        const a = i*Math.PI/4 + Math.PI/8, x=S/2+Math.cos(a)*unit*9, y=S/2+Math.sin(a)*unit*9;
        if (!i) g.moveTo(x,y); else g.lineTo(x,y);
      }
      g.closePath(); g.fillStyle=plan.mid; g.fill(); g.lineWidth=unit*0.18; g.strokeStyle='rgba(120,148,168,0.28)'; g.stroke();
    }
    if (plan.ground === 'trail') {
      // Wave G2 (v560): 자연 지형(대나무 숲·고목 골·설산) 유기적 지면 톤 레이어(격자 0%)
      g.save();
      if (stageId === 6) {
        // v568 설산 폐사찰: 바람에 쓸린 설원 능선(푸른 그림자 골 + 밝은 달빛 설능 + 미세 서리 입자)
        for (let i = 0; i < 48; i++) {
          const sx = rr() * S, sy = rr() * S;
          const rw = unit * (3.2 + rr() * 6.8), rh = unit * (0.9 + rr() * 2.1);
          const isCrest = (i & 1) === 0;
          const grad = g.createRadialGradient(sx, sy, rw * 0.06, sx, sy, rw);
          if (isCrest) {
            grad.addColorStop(0, 'rgba(244,250,255,0.44)');
            grad.addColorStop(0.55, 'rgba(218,232,244,0.18)');
            grad.addColorStop(1, 'rgba(218,232,244,0.0)');
          } else {
            grad.addColorStop(0, 'rgba(116,144,176,0.34)');
            grad.addColorStop(0.55, 'rgba(138,166,194,0.14)');
            grad.addColorStop(1, 'rgba(138,166,194,0.0)');
          }
          g.save();
          g.translate(sx, sy);
          g.rotate(-0.38 + (rr() - 0.5) * 0.22);
          g.scale(1, rh / rw);
          g.fillStyle = grad;
          g.beginPath(); g.arc(0, 0, rw, 0, Math.PI * 2); g.fill();
          g.restore();
        }
        // 바람결 미세 눈 자국
        for (let i = 0; i < 900; i++) {
          const x = rr() * S, y = rr() * S;
          const len = 3 + rr() * 11, th = 0.7 + rr() * 1.4;
          g.save(); g.translate(x, y); g.rotate(-0.38 + (rr() - 0.5) * 0.16);
          g.fillStyle = i % 2 ? 'rgba(255,255,255,0.22)' : 'rgba(112,140,172,0.16)';
          g.fillRect(-len * 0.5, -th * 0.5, len, th);
          g.restore();
        }
      } else {
        // v568 대나무 골·고목 골: 깊은 이끼·습윤 부엽토·흙길 음영 + 2200개 고밀도 낙엽·잔가지·작은 숲돌
        for (let i = 0; i < 64; i++) {
          const sx = rr() * S, sy = rr() * S;
          const rad = unit * (1.8 + rr() * 4.8);
          const pick = rr();
          const grad = g.createRadialGradient(sx, sy, rad * 0.08, sx, sy, rad);
          if (pick < 0.45) {
            grad.addColorStop(0, 'rgba(30,54,36,0.42)');
            grad.addColorStop(0.6, 'rgba(24,44,30,0.18)');
            grad.addColorStop(1, 'rgba(20,34,24,0.0)');
          } else if (pick < 0.78) {
            grad.addColorStop(0, 'rgba(98,84,56,0.34)');
            grad.addColorStop(0.6, 'rgba(74,64,42,0.14)');
            grad.addColorStop(1, 'rgba(54,48,34,0.0)');
          } else {
            grad.addColorStop(0, 'rgba(56,88,52,0.32)');
            grad.addColorStop(0.6, 'rgba(42,68,42,0.12)');
            grad.addColorStop(1, 'rgba(30,48,32,0.0)');
          }
          g.fillStyle = grad;
          g.beginPath(); g.arc(sx, sy, rad, 0, Math.PI * 2); g.fill();
        }
        // 고밀도 떨어진 대나무 잎·낙엽·작은 자갈
        for (let i = 0; i < 2200; i++) {
          const x = rr() * S, y = rr() * S;
          const ang = rr() * Math.PI * 2;
          const isLeaf = rr() < 0.76;
          g.save(); g.translate(x, y); g.rotate(ang);
          if (isLeaf) {
            const lw = 2.2 + rr() * 5.2, lh = 0.7 + rr() * 1.4;
            g.fillStyle = i % 3 === 0 ? 'rgba(148,132,82,0.48)' : (i % 3 === 1 ? 'rgba(68,102,56,0.46)' : 'rgba(22,34,20,0.50)');
            g.beginPath(); g.ellipse(0, 0, lw, lh, 0, 0, Math.PI * 2); g.fill();
          } else {
            const pr = 1.0 + rr() * 2.4;
            g.fillStyle = i % 2 ? 'rgba(124,130,116,0.42)' : 'rgba(18,22,20,0.48)';
            g.beginPath(); g.arc(0, 0, pr, 0, Math.PI * 2); g.fill();
          }
          g.restore();
        }
      }
      g.restore();
    }
    if (stageId === 2 || stageId === 15) {
      // Wave D3: Wet basalt flagstone mortar grid (baked once into CanvasTexture, 0 extra draw calls)
      g.save();
      const tilePx = Math.max(16, Math.round(unit * 2.1));
      g.strokeStyle = 'rgba(6,8,14,0.52)';
      g.lineWidth = Math.max(1, unit * 0.08);
      for (let row = 0; row * tilePx < S; row++) {
        const yy = row * tilePx;
        g.beginPath(); g.moveTo(0, yy); g.lineTo(S, yy); g.stroke();
        const stagger = (row & 1) ? tilePx * 0.5 : 0;
        for (let col = -1; col * tilePx < S; col++) {
          const xx = col * tilePx + stagger;
          g.beginPath(); g.moveTo(xx, yy); g.lineTo(xx, yy + tilePx); g.stroke();
          if (rr() < 0.22) {
            g.fillStyle = rr() < 0.5 ? 'rgba(6,8,14,0.22)' : 'rgba(150,174,204,0.14)';
            g.fillRect(xx + 1, yy + 1, tilePx - 2, tilePx - 2);
          }
        }
      }
      g.restore();
    }
    // Dress the shoulders, not the centre of the stroke lane. Work in route
    // coordinates so paving, snow and shingle follow bends at any camera angle.
    // Wave H2b (v562): 자연 숲·설산(trail)에서는 직선 갓길 브러시 띠를 제거해 인공 직선 X-라인 완전 차단
    if (plan.ground !== 'trail') for (let section = 1; section < route.length; section++) {
      const [ax, ay] = route[section - 1];
      const [bx, by] = route[section];
      const dx = bx - ax, dy = by - ay;
      const length = Math.hypot(dx, dy);
      const rows = Math.ceil(length / (unit * 1.35));
      for (let j = 0; j < rows; j++) {
        const t = (j + 0.5) / rows;
        for (const bank of [-1, 1]) {
          const offset = bank * unit * (2.4 + rr() * 1.4);
          g.save();
          g.translate(ax + t * dx - dy / length * offset, ay + t * dy + dx / length * offset);
          g.rotate(Math.atan2(dy, dx));
          g.scale(unit, unit);
          if (plan.ground === 'river' || plan.ground === 'trail') {
            // Short brush marks read as sediment, snow or grass, not an attack telegraph.
            g.fillStyle = stageId === 6 ? 'rgba(234,244,242,.47)' : plan.path;
            g.globalAlpha = stageId === 6 ? 0.85 : 0.36;
            g.beginPath();
            g.moveTo(-1.05, 0); g.quadraticCurveTo(-0.4, -0.55, 1.05, -0.16);
            g.quadraticCurveTo(0.4, 0.03, -1.05, 0.14); g.fill();
          } else {
            g.fillStyle = plan.path; g.globalAlpha = 0.31;
            g.beginPath(); g.moveTo(-0.7, -0.48); g.lineTo(0.48, -0.49);
            g.lineTo(0.83, -0.19); g.lineTo(0.68, 0.39); g.lineTo(-0.55, 0.5);
            g.closePath(); g.fill();
          }
          g.restore();
        }
      }
    }
    for (let i=0;i<880;i++) {
      const x=rr()*S, y=rr()*S, w=(1+rr()*4.8), h=w*(0.15+rr()*0.4);
      g.fillStyle = i%3 ? 'rgba(255,240,213,.09)' : 'rgba(16,18,26,.14)';
      g.beginPath(); g.moveTo(x-w,y); g.lineTo(x+w*.6,y-h); g.lineTo(x+w,y); g.lineTo(x-w*.4,y+h); g.fill();
    }
    // Wave H3 (v563): 실제 3D 프롭 배치 좌표(1.48x + 외곽 17.5m 밀기)와 100% 정렬된 습윤 토양·이끼 침상 + 접지 음영
    for (const [key, side, depth, , scaleMul] of plan.slots) {
      if (key === 'skyLantern') continue;
      const rawPt = groundPoint(side, depth);
      const spec = LANDMARKS[key];
      const _isRiverAnchor = (key === 'ribBridge' || key === 'woodenBridge' || key === 'ferryJetty' || (plan.ground === 'river' && key === 'dockPilings'));
      let pxW = _isRiverAnchor ? rawPt.x : (rawPt.x * 1.48);
      let pzW = _isRiverAnchor ? rawPt.z : (rawPt.z * 1.48);
      const _radW = Math.hypot(pxW, pzW);
      const _isInter = key === 'interactiveBelfry' || key === 'interactiveBloodstone';
      if (!_isRiverAnchor && !_isInter && spec && (spec.height || 0) > 1.5 && _radW > 0.1 && _radW < 17.5) {
        const pushK = 17.5 / _radW;
        pxW *= pushK; pzW *= pushK;
      }
      const cx = S / 2 + pxW * unit, cy = S / 2 + pzW * unit;
      const h = ((LANDMARKS[key] && LANDMARKS[key].height) || 3.2) * (scaleMul || 1);
      const sr = Math.min(2.5, Math.max(0.85, h * 0.42));
      const bedR = unit * sr * 1.65;
      const bedGrad = g.createRadialGradient(cx, cy, bedR * 0.08, cx, cy, bedR);
      if (stageId === 6) {
        bedGrad.addColorStop(0, 'rgba(32,44,58,0.28)');
        bedGrad.addColorStop(0.55, 'rgba(54,70,86,0.12)');
        bedGrad.addColorStop(1, 'rgba(40,54,68,0.0)');
      } else if (plan.ground === 'trail') {
        bedGrad.addColorStop(0, 'rgba(16,28,20,0.42)');
        bedGrad.addColorStop(0.52, 'rgba(26,44,30,0.20)');
        bedGrad.addColorStop(1, 'rgba(18,30,22,0.0)');
      } else {
        bedGrad.addColorStop(0, 'rgba(10,14,20,0.34)');
        bedGrad.addColorStop(0.55, 'rgba(14,18,26,0.14)');
        bedGrad.addColorStop(1, 'rgba(10,14,20,0.0)');
      }
      g.fillStyle = bedGrad;
      g.beginPath(); g.arc(cx, cy, bedR, 0, Math.PI * 2); g.fill();
      g.beginPath(); g.ellipse(cx, cy, unit * sr, unit * sr * 0.65, -0.52, 0, Math.PI * 2);
      g.fillStyle = 'rgba(12,16,22,.16)'; g.fill();
    }
    const tx = new THREE.CanvasTexture(c);
    tx.colorSpace = THREE.SRGBColorSpace;
    tx.wrapS = tx.wrapT = THREE.ClampToEdgeWrapping;
    tx.anisotropy = 4;
    tx.needsUpdate = true;
    return tx;
  })();
  const _groundMode = plan.ground === 'river' ? 4
    : (plan.ground === 'trail' ? (stageId === 6 ? 3 : 2)
    : (plan.ground === 'street' ? 1 : 0));
  /* v571: 7종 실사 CC0 포토스캔 1K PBR 바닥 (dirt / stone / slate / rocky / forest / snow / mud) */
  const _pbrBiome = _groundMode === 3 ? 'snow'
    : (_groundMode === 2 ? 'forest'
    : (_groundMode === 4 ? 'mud'
    : ((stageId === 5 || stageId === 9 || stageId === 11) ? 'rocky'
    : ((stageId === 4 || stageId === 12 || stageId === 16) ? 'slate'
    : ((stageId === 2 || stageId === 15) ? 'stone' : 'dirt')))));
  const _pbrRep = _pbrBiome === 'snow' ? 10 : (_pbrBiome === 'slate' ? 12 : (_pbrBiome === 'dirt' || _pbrBiome === 'rocky' ? 14 : 16));
  const { diffTex: groundDiffTex, normalTex: groundNormalTex, roughTex: groundRoughTex } = loadPbrGroundSet(_pbrBiome, _pbrRep);
  const _nScale = _pbrBiome === 'snow' ? 0.42 : (_pbrBiome === 'stone' ? 1.32 : (_pbrBiome === 'rocky' ? 1.24 : (_pbrBiome === 'slate' ? 1.15 : 1.08)));
  const _groundTint = _groundMode === 3 ? 0xdce8f4
    : (_pbrBiome === 'slate' || _pbrBiome === 'stone' || _pbrBiome === 'rocky' ? 0x768090
    : (_groundMode === 4 ? 0x6c727e : 0x737975));
  const _groundRough = _groundMode === 3 ? 0.60
    : (_pbrBiome === 'slate' || _pbrBiome === 'stone' || _groundMode === 4 ? 0.48 : 0.58);
  const groundMat = new THREE.MeshStandardMaterial({
    map: groundDiffTex, normalMap: groundNormalTex, normalScale: new THREE.Vector2(_nScale * 1.22, _nScale * 1.22),
    roughnessMap: groundRoughTex, bumpMap: null,
    color: new THREE.Color(_groundTint),
    roughness: _groundRough,
    metalness: 0.05,
    emissive: new THREE.Color(0x454e5c),
    envMapIntensity: 1.15,
    vertexColors: true
  });
  groundMat.userData.inkGround = true;
  groundMat.userData.cardProfile = 'ground';
  groundMat.userData.groundMode = _groundMode;
  groundMat.userData.macroMap = emberGroundTex;
  const groundGeo = new THREE.PlaneGeometry(ARENA.GROUND * 2, ARENA.GROUND * 2, 96, 96);
  groundGeo.rotateX(-Math.PI / 2);
  // Keep the combat plane level. The surrounding banks have real silhouettes
  // and catch light instead of stretching the playfield image to the horizon.
  const points = groundGeo.attributes.position;
  const colors = new Float32Array(points.count * 3);
  const seed = stageId * 1.37;
  for (let i = 0; i < points.count; i++) {
    const x = points.getX(i), z = points.getZ(i);
    const rad = Math.hypot(x, z);
    const bank = THREE.MathUtils.smoothstep(rad, ARENA.R + 1, ARENA.CLIFF + 2);
    const ridge = 0.9 + 0.52 * Math.sin(x * 0.39 + stageId) + 0.38 * Math.cos(z * 0.51 - x * 0.23);
    points.setY(i, bank * ridge * (softGround ? 1.0 : 1.65));

    // Organic sumi-ink & hanji wash breakup (eliminates repetitive symmetry without extra draw calls)
    const w1 = Math.sin(x * 0.19 + z * 0.13 + seed) * Math.cos(z * 0.21 - x * 0.11 + seed * 0.7);
    const w2 = Math.sin(x * 0.43 - z * 0.37 + seed * 1.9) * 0.5;
    const brush = 0.95 + 0.095 * w1 + 0.045 * w2;
    const rimShade = 1.0 - THREE.MathUtils.smoothstep(rad, ARENA.R - 1.5, ARENA.CLIFF + 0.5) * 0.96; /* v569 seamless outer horizon fade */
    let r = brush * rimShade;
    let g = (brush - 0.012 * Math.max(0, -w1)) * rimShade;
    let b = (brush - 0.025 * Math.max(0, -w1)) * rimShade;

    if (stageId === 4) {
      // A broken wash of reflected moonlight at the rear, outside the gesture lane.
      const depth = -(x + z) * Math.SQRT1_2, side = (x - z) * Math.SQRT1_2;
      const distance = Math.hypot((side + 7) / 7, (depth - 12) / 8);
      const wash = (1 - THREE.MathUtils.smoothstep(distance, 0.45, 1)) * (0.8 + 0.2 * Math.cos(z * 1.8));
      g *= (1 - 0.57 * wash);
      b *= (1 - 0.62 * wash);
    }
    colors[i * 3] = Math.min(1.08, Math.max(0.65, r));
    colors[i * 3 + 1] = Math.min(1.06, Math.max(0.62, g));
    colors[i * 3 + 2] = Math.min(1.04, Math.max(0.58, b));
  }
  groundGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  let vermilionMoonUniforms = null;
  if (stageId === 4) {
    vermilionMoonUniforms = { uTime: { value: 0.0 } };
    const moonGroup = new THREE.Group();
    moonGroup.name = 'vermilionMoonGroup';
    /* v597: 상단 중앙 보스 HP 바·콤보 HUD와 겹치지 않도록 원경 측면 하늘로 이동 */
    moonGroup.position.set(-22.8, 4.2, -9.8);
    moonGroup.lookAt(18, 36, 18);

    const moonMat = new THREE.ShaderMaterial({
      uniforms: vermilionMoonUniforms,
      transparent: true,
      depthWrite: false,
      fog: false,
      toneMapped: false,
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: `
        uniform float uTime;
        varying vec2 vUv;
        float _mh(vec2 p) {
          p = fract(p * vec2(127.1, 311.7));
          p += dot(p, p + 34.5);
          return fract(p.x * p.y);
        }
        float _mn(vec2 p) {
          vec2 i = floor(p), f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(mix(_mh(i), _mh(i + vec2(1.0, 0.0)), f.x),
                     mix(_mh(i + vec2(0.0, 1.0)), _mh(i + vec2(1.0, 1.0)), f.x), f.y);
        }
        float _fbm(vec2 p) {
          float v = 0.0, a = 0.52;
          mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
          for (int i = 0; i < 5; i++) {
            v += a * _mn(p);
            p = rot * p * 2.04 + vec2(1.7, -2.3);
            a *= 0.5;
          }
          return v;
        }
        float _crater(vec2 p, vec2 c, float r) {
          float d = length(p - c) / r;
          float bowl = smoothstep(0.0, 0.82, d);
          float rim = exp(-pow((d - 0.88) * 6.5, 2.0)) * 0.28;
          return mix(-0.18, 0.0, bowl) + rim;
        }
        void main() {
          vec2 p = (vUv - 0.5) * 2.0;
          float r2 = dot(p, p);
          float r = sqrt(r2);
          float edgeAlpha = 1.0 - smoothstep(0.94, 1.0, r);
          if (edgeAlpha < 0.005) discard;
          float z = sqrt(max(0.0, 1.0 - min(r2, 1.0)));
          vec3 N = normalize(vec3(p.x, p.y, z));
          /* 구면 투영 UV로 입체 월면 바다(Maria)·크레이터·고지대 생성 */
          vec2 sp = p / (0.65 + 0.55 * z);
          float maria = smoothstep(0.38, 0.66, _fbm(sp * 2.4 + vec2(1.2, -0.7)));
          float detail = _fbm(sp * 9.5 + vec2(-3.1, 4.2));
          float micro = _mn(sp * 26.0);
          float cr = 0.0;
          cr += _crater(sp, vec2(-0.28, 0.22), 0.24);
          cr += _crater(sp, vec2(0.34, -0.18), 0.20);
          cr += _crater(sp, vec2(0.12, 0.36), 0.14);
          cr += _crater(sp, vec2(-0.42, -0.26), 0.17);
          cr += _crater(sp, vec2(0.05, -0.42), 0.15);
          cr += _crater(sp, vec2(-0.08, 0.04), 0.11);
          vec3 darkSea = vec3(0.24, 0.035, 0.045);
          vec3 midBlood = vec3(0.76, 0.15, 0.11);
          vec3 brightRim = vec3(1.0, 0.52, 0.26);
          vec3 col = mix(midBlood, darkSea, maria * 0.82);
          col += (detail - 0.48) * vec3(0.34, 0.14, 0.08) + (micro - 0.5) * 0.08;
          col += cr * vec3(0.45, 0.18, 0.10);
          /* 3D 구면 음영 + 개기월식 붉은 코로나 림 */
          vec3 sunDir = normalize(vec3(-0.45, 0.55, 0.70));
          float ndl = 0.42 + 0.68 * max(dot(N, sunDir), 0.0);
          float limb = pow(1.0 - z, 1.85);
          col = col * ndl + brightRim * limb * 0.62;
          /* 달 표면을 천천히 가로지르는 짙은 밤구름·안개 띠 */
          vec2 clUv = vec2(p.x * 1.45 - uTime * 0.042, p.y * 2.6 + 0.4);
          float cloud = smoothstep(0.48, 0.78, _fbm(clUv)) * (1.0 - smoothstep(-0.75, 0.45, p.y));
          col = mix(col, vec3(0.10, 0.03, 0.05), cloud * 0.68);
          /* v597: 대기 안개 감쇠(35%)로 보스전 상단 대비 보호 */
          col = mix(col * 0.72, vec3(0.14, 0.04, 0.05), 0.18);
          col += vec3(0.75, 0.18, 0.10) * smoothstep(0.84, 0.99, r) * 0.22;
          gl_FragColor = vec4(col, edgeAlpha * 0.86);
        }`
    });
    const moon = new THREE.Mesh(new THREE.CircleGeometry(2.05, 64), moonMat);
    moon.name = 'vermilionMoon';
    moon.renderOrder = 1;
    moonGroup.add(moon);

    /* 붉은 달 외곽 대기 코로나(개기월식 혈광) */
    const haloMat = new THREE.ShaderMaterial({
      uniforms: vermilionMoonUniforms,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false,
      toneMapped: false,
      vertexShader: `
        varying vec2 vUv;
        void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `
        uniform float uTime;
        varying vec2 vUv;
        void main() {
          vec2 p = (vUv - 0.5) * 2.0;
          float r = length(p);
          if (r > 1.0) discard;
          float inner = exp(-max(0.0, r - 0.34) * 5.2);
          float outer = exp(-r * 2.2) * (1.0 - smoothstep(0.62, 1.0, r));
          float pulse = 0.94 + 0.06 * sin(uTime * 0.85);
          vec3 col = vec3(0.82, 0.20, 0.10) * inner * 0.36 + vec3(0.52, 0.07, 0.08) * outer * 0.30;
          gl_FragColor = vec4(col * pulse, clamp((inner + outer) * 0.45, 0.0, 0.85));
        }`
    });
    const halo = new THREE.Mesh(new THREE.PlaneGeometry(10.5, 10.5), haloMat);
    halo.name = 'vermilionMoonHalo';
    halo.position.z = -0.18;
    halo.renderOrder = 0;
    moonGroup.add(halo);
    group.add(moonGroup);

    /* 젖은 슬레이트 마당 위 흔들리는 붉은 달 수면 반사광 */
    const reflMat = new THREE.ShaderMaterial({
      uniforms: vermilionMoonUniforms,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false,
      toneMapped: false,
      vertexShader: `
        varying vec2 vUv;
        void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `
        uniform float uTime;
        varying vec2 vUv;
        void main() {
          vec2 p = (vUv - 0.5) * 2.0;
          float d = length(p * vec2(1.05, 0.88));
          if (d > 1.0) discard;
          float rip = 0.55 + 0.45 * sin(p.y * 28.0 + uTime * 1.6 + sin(p.x * 9.0 - uTime * 0.8) * 1.4);
          float shimmer = smoothstep(0.32, 0.92, rip);
          float fall = pow(1.0 - d, 1.85);
          vec3 col = mix(vec3(0.62, 0.09, 0.09), vec3(1.0, 0.34, 0.18), shimmer * fall);
          gl_FragColor = vec4(col * fall * (0.12 + 0.16 * shimmer), fall * 0.36);
        }`
    });
    const refl = new THREE.Mesh(new THREE.PlaneGeometry(11.5, 11.5), reflMat);
    refl.name = 'vermilionMoonReflect';
    refl.rotation.x = -Math.PI / 2;
    refl.position.set(-16.2, 0.036, -7.2);
    refl.renderOrder = 2;
    group.add(refl);

    /* 붉은 달이 상단 누각·비석·슬레이트 마당에 드리우는 실제 혈월 점광원 */
    const bloodMoonLight = new THREE.PointLight(0xff3824, 5.5, 32.0, 1.45);
    bloodMoonLight.position.set(-13.5, 6.5, -9.5);
    group.add(bloodMoonLight);
  }
  groundGeo.computeVertexNormals();
  const ground = new THREE.Mesh(groundGeo, groundMat);
  ground.receiveShadow = true;
  ground.name = 'arenaGround';
  group.add(ground);
  /* 판석·물길·다진 길·풀잎 — 고정 사각형 한 번. (실제 1.48x 배치 좌표를 식생 클러터에 넘기기 위해 먼저 생성) */
  let arena = null;
  try { arena = buildArena({ stageId: stageId, seed: 20261120 + stageId * 31 }); } catch (e) {
    arena = null;
    if (window.console && console.warn) console.warn('[심안] 아레나 기물 생성 실패', e);
  }
  if (arena) group.add(arena.group);

  /* Wave H3 (v563): 실제 배치된 arena.spots 기저에만 밀착하는 3D 수풀·이끼석 + 볼류메트릭 빛줄기 + 저층 안개 */
  const clutter = createGroundClutter(stageId, plan, groundPoint, _groundMode, arena && arena.spots);
  if (clutter && clutter.group) group.add(clutter.group);

  /* ---------- 묵항아리 — 고정 자리(시드 고정). 부수면 다시 서지 않는다. */
  const rnd = mulberry(0x5eed ^ (stageId * 2654435761 >>> 0));
  const jarPts = [[0.0, 0.0], [0.2, 0.01], [0.3, 0.1], [0.34, 0.26], [0.33, 0.4], [0.26, 0.55], [0.19, 0.62], [0.17, 0.68], [0.22, 0.72], [0.19, 0.75]]
    .map(function (p) { return new THREE.Vector2(p[0], p[1]); });
  const jarGeo = new THREE.LatheGeometry(jarPts, 16);
  const jarMat = new THREE.MeshStandardMaterial({
    color: 0x2a2420, roughness: 0.68, metalness: 0.08,
    emissive: new THREE.Color(0, 0, 0), emissiveIntensity: 0.0
  });
  const sealMat = new THREE.MeshStandardMaterial({
    map: plainSet('paper').map, color: 0xc8aa78, side: THREE.DoubleSide,
    emissive: new THREE.Color(0.32, 0.18, 0.06), emissiveIntensity: 0.16, roughness: 0.92
  });
  const sealGeo = new THREE.PlaneGeometry(0.26, 0.42);
  const jars = [];
  const NOBJ = 10;
  for (let i = 0; i < NOBJ; i++) {
    const a = rnd() * Math.PI * 2;
    const r = 4.2 + Math.pow(rnd(), 0.85) * 13.0;
    jars.push({ id: 'jar#' + i, cx: 0, cz: 0, x: Math.cos(a) * r, z: Math.sin(a) * r, ry: rnd() * Math.PI * 2, alive: true, broken: false, slot: i });
  }
  const jarMesh = new THREE.InstancedMesh(jarGeo, jarMat, NOBJ);
  const jarSealMesh = new THREE.InstancedMesh(sealGeo, sealMat, NOBJ);
  jarMesh.castShadow = true; jarMesh.receiveShadow = true;
  jarMesh.frustumCulled = false; jarSealMesh.frustumCulled = false;
  jarMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  jarSealMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  group.add(jarMesh); group.add(jarSealMesh);
  const dummy = new THREE.Object3D();
  function writeJars() {
    jars.forEach(function (j, i) {
      const k = j.alive ? 1 : 0.0001;
      dummy.position.set(j.x, 0, j.z); dummy.rotation.set(0, j.ry, 0); dummy.scale.set(k, k, k);
      dummy.updateMatrix(); jarMesh.setMatrixAt(i, dummy.matrix);
      dummy.position.set(j.x + Math.sin(j.ry) * 0.3, 0.44, j.z + Math.cos(j.ry) * 0.3);
      dummy.rotation.set(-0.18, j.ry, 0.1); dummy.scale.set(k, k, k);
      dummy.updateMatrix(); jarSealMesh.setMatrixAt(i, dummy.matrix);
      j.slot = i;
    });
    jarMesh.instanceMatrix.needsUpdate = true; jarSealMesh.instanceMatrix.needsUpdate = true;
  }
  writeJars();

  /* ---------- 영웅을 따라오는 등불(무대 위 조명) — Wave D3: 바닥 백화 억제 + 따뜻한 호박색 강조 */
  const heroLight = new THREE.PointLight(0xffaa4c, 0.0, 26.0, 1.25); /* v564 clean reset */
  heroLight.position.set(0, 3.4, 1.6);
  /* v652: 강도 0 고정 점광원은 씬에 넣지 않는다(모든 조명 재질의 픽셀당 광원 루프 비용). */
  /* Wave D6 + F1 (v557): 전 16개 스테이지 상단 랜드마크 백라이트 — 1.48x 정렬 + 전 스테이지 폴백 */
  const _actIdxL = Math.min(3, Math.floor((Math.max(1, ((stageId - 1) % 16) + 1) - 1) / 4));
  const _landmarkCol = [0xff9a38, 0x8ad4ff, 0xff5a32, 0x72e6cc][_actIdxL];
  let altarLight = null;
  let altarBaseInt = 0.0; /* v564 clean reset */
  for (let si = 0; si < plan.slots.length; si++) {
    const sk = plan.slots[si][0];
    if (sk === 'sealMonolith' || sk === 'bloodAltar' || sk === 'blackPavilion' || sk === 'shrine') {
      const ap = groundPoint(plan.slots[si][1], plan.slots[si][2]);
      altarLight = new THREE.PointLight(0xff9a38, altarBaseInt, 24.0, 1.55);
      altarLight.position.set(ap.x * 1.48, 2.8, ap.z * 1.48);
      if (altarBaseInt > 0) group.add(altarLight);
      break;
    }
  }
  if (!altarLight) {
    altarBaseInt = 0.0;
    altarLight = new THREE.PointLight(_landmarkCol, altarBaseInt, 24.0, 1.55);
    altarLight.position.set(0, 3.6, -12.5);
    if (altarBaseInt > 0) group.add(altarLight);
  }
  const _isMob = typeof window !== 'undefined' && (window.innerWidth <= 820 || /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent || ''));
  const rimLight = new THREE.PointLight(0x9fc0e0, 0.0, 24, 1.6);
  rimLight.position.set(3.2, 5.4, -3.0);
  if (!_isMob && rimLight.intensity > 0) group.add(rimLight);

  /* Wave E (v555): 전 1~4막 자동 전환 부유 공기 입자(1 InstancedMesh, 제로 GC) */
  const actIdx = Math.min(3, Math.floor((Math.max(1, ((stageId - 1) % 16) + 1) - 1) / 4));
  const motePal = [0xffaa44, 0xb8ecff, 0xff5838, 0x9ee8dc][actIdx];
  const moteDirY = actIdx === 1 ? -0.55 : 0.48;
  const MOTE_N = _isMob ? 28 : 44;
  const moteGeo = new THREE.OctahedronGeometry(0.056, 0);
  const moteMat = new THREE.MeshBasicMaterial({ color: motePal, transparent: true, opacity: 0.66, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
  const moteMesh = new THREE.InstancedMesh(moteGeo, moteMat, MOTE_N);
  moteMesh.frustumCulled = false;
  moteMesh.renderOrder = 3;
  moteMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const moteData = new Float32Array(MOTE_N * 4);
  for (let mi = 0; mi < MOTE_N; mi++) {
    moteData[mi * 4] = (rnd() - 0.5) * 16;
    moteData[mi * 4 + 1] = 0.5 + rnd() * 4.0;
    moteData[mi * 4 + 2] = (rnd() - 0.5) * 16;
    moteData[mi * 4 + 3] = rnd() * TAU;
  }
  moteMesh.visible = true; /* v569 clean sparse embers/snow */
  group.add(moteMesh);

  /* ---------- 뒤편 병풍 — 고정 무대이므로 카메라 초점을 그대로 따라간다(하늘함처럼). */
  let disposed = false;
  let screenMesh = null;
  const SCREEN = { N: 12, R: 31, H: 15, arc: Math.PI * 170 / 180, mid: Math.PI * 1.25, pleat: 0.9, x: null, z: null, tex: null };
  function buildScreenRing(srcTex) {
    if (disposed || !srcTex || !srcTex.image) return;
    if (SCREEN.tex && SCREEN.tex.dispose) { try { SCREEN.tex.dispose(); } catch (e) { /* non-fatal fallback */ } }
    const tex = srcTex.clone();
    tex.image = srcTex.image;
    tex.needsUpdate = true;
    tex.wrapS = THREE.MirroredRepeatWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 2;
    tex.repeat.set(1, 1);
    SCREEN.tex = tex;
    const N = SCREEN.N, R = SCREEN.R, H = SCREEN.H, pl = SCREEN.pleat;
    const arc = SCREEN.arc, a0 = SCREEN.mid - arc / 2;
    const chord = 2 * R * Math.sin(arc / (2 * N));
    const uw = chord / H;
    const pos = [], uv = [], col = [], idx = [];
    for (let i = 0; i < N; i++) {
      const t0a = a0 + (i / N) * arc, t1a = a0 + ((i + 1) / N) * arc;
      const r0 = R + (i % 2 ? -pl : pl), r1 = R + (i % 2 ? pl : -pl);
      const x0 = Math.cos(t0a) * r0, z0 = Math.sin(t0a) * r0;
      const x1 = Math.cos(t1a) * r1, z1 = Math.sin(t1a) * r1;
      const u0 = i * uw, u1 = (i + 1) * uw;
      const b = i % 2 ? 0.80 : 1.0;
      const base = pos.length / 3;
      pos.push(x0, 0, z0, x1, 0, z1, x1, H, z1, x0, H, z0);
      uv.push(u0, 0, u1, 0, u1, 1, u0, 1);
      for (let k = 0; k < 4; k++) col.push(b, b, b);
      idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const mat = new THREE.MeshBasicMaterial({
      map: tex, color: new THREE.Color(0xe6d9bd), transparent: true, opacity: 0.96,
      side: THREE.DoubleSide, depthWrite: false, fog: true, vertexColors: true
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false;
    mesh.renderOrder = -2;
    mesh.name = 'silkScreen';
    group.add(mesh);
    return mesh;
  }
  /* v0.48: 고정 아레나에서는 원경 원통(44m)이 이미 병풍 역할을 한다. 31m 비단 병풍을 겹치면
     절벽 위로 종이 조각처럼 뜯긴 판때기가 보여서 끈다(`?screen=1` 비교용). */
  try {
    const wantScreen = (function () { try { return new URLSearchParams(location.search).get('screen') === '1'; } catch (e) { return false; } })();
    const act = stageId <= 4 ? 1 : (stageId <= 8 ? 2 : 3);
    const st = wantScreen ? (panoOf(act) || texOf('screen')) : null;
    if (st) screenMesh = buildScreenRing(st);
  } catch (e) { screenMesh = null; }

  const embers = (arena ? arena.lightSpots : []).slice(0, 6).map(function (s) {
    return { x: s.x, y: 1.6, z: s.z };
  });

  const center = { cx: 0, cz: 0 };
  const world = {
    group: group, stageId: stageId, mapId: mapId, jars: jars, center: center,
    embers: embers, materials: null, arena: arena,
    bounds: { x: 0, z: 0, r: ARENA.R },
    stats: { chunks: 1, props: arena ? arena.stats.props : 0, jars: jars.length, batches: arena ? 3 : 0, cached: 0, rebuilds: 1, fixed: true }
  };

  world.update = function (dt, t, hx, hz) {
    const pulse = 0.9 + Math.sin((t || 0) * 2.4) * 0.1;
    if (groundMat && groundMat.color) groundMat.color.copy(groundBase).multiplyScalar(0.94 + 0.035 * pulse);
    heroLight.position.set(hx || 0, 3.4, (hz || 0) + 1.6);
    heroLight.intensity = 0.0;

    rimLight.position.set((hx || 0) + 3.4, 5.6, (hz || 0) - 3.2);
    const _tt = t || 0;
    if (altarLight) altarLight.intensity = altarBaseInt * (0.92 + 0.08 * Math.sin(_tt * 1.8));
    if (vermilionMoonUniforms) vermilionMoonUniforms.uTime.value = _tt;
    const _dt = Math.min(0.05, dt || 0.016);
    for (let mi = 0; mi < MOTE_N; mi++) {
      const b4 = mi * 4;
      let my = moteData[b4 + 1] + moteDirY * _dt;
      if (my > 4.6) my = 0.45;
      else if (my < 0.35) my = 4.4;
      moteData[b4 + 1] = my;
      const ph = moteData[b4 + 3];
      const sc = 0.75 + 0.50 * Math.sin(_tt * 2.4 + ph);
      dummy.position.set((hx || 0) + moteData[b4] + Math.sin(_tt * 0.7 + ph) * 0.6, my, (hz || 0) + moteData[b4 + 2] + Math.cos(_tt * 0.6 + ph) * 0.6);
      dummy.rotation.set(_tt + ph, _tt * 0.8, ph);
      dummy.scale.setScalar(sc);
      dummy.updateMatrix();
      moteMesh.setMatrixAt(mi, dummy.matrix);
    }
    moteMesh.instanceMatrix.needsUpdate = true;
    if (clutter && clutter.tick) clutter.tick(_dt);

  };

  world.reset = function (hx, hz) {
    jars.forEach(function (j) { j.alive = true; j.broken = false; });
    writeJars();
    world.stats.jars = jars.length;
  };

  world.screenInfo = function () {
    return screenMesh ? { panels: SCREEN.N, r: SCREEN.R, h: SCREEN.H, x: Math.round((SCREEN.x || 0) * 10) / 10, z: Math.round((SCREEN.z || 0) * 10) / 10, fixed: true } : null;
  };
  world.jarsOnPath = function (ax, az, bx, bz, r) {
    const out = [];
    const dx = bx - ax, dz = bz - az;
    const L2 = dx * dx + dz * dz || 1;
    jars.forEach(function (j) {
      if (!j.alive) return;
      const t = Math.max(0, Math.min(1, ((j.x - ax) * dx + (j.z - az) * dz) / L2));
      const px = ax + dx * t, pz = az + dz * t;
      if (Math.hypot(j.x - px, j.z - pz) <= (r || 1) + 0.55) out.push(j);
    });
    return out;
  };
  world.jarsNear = function (x, z, r) {
    return jars.filter(function (j) { return j.alive && Math.hypot(j.x - x, j.z - z) <= (r || 3); });
  };
  world.breakJar = function (j) {
    if (!j || !j.alive) return false;
    j.alive = false; j.broken = true;
    writeJars();
    world.stats.jars = jars.filter(function (q) { return q.alive; }).length;
    return true;
  };

  world.materials = (function () {
    const list = [groundMat, jarMat, sealMat];
    if (arena && arena.materials) arena.materials.forEach(function (m) { if (m) list.push(m); });
    return list;
  })();

  world.dispose = function () {
    disposed = true;
    if (arena) { try { arena.group.removeFromParent(); } catch (e) { /* non-fatal fallback */ } }
    if (arena && arena.body) { try { arena.body.geometry.dispose(); } catch (e) { /* non-fatal fallback */ } }
    if (arena && arena.hull) { try { arena.hull.geometry.dispose(); } catch (e) { /* non-fatal fallback */ } }
    if (arena && arena.glow) { try { arena.glow.geometry.dispose(); } catch (e) { /* non-fatal fallback */ } }
    jarMesh.dispose(); jarSealMesh.dispose(); jarGeo.dispose(); sealGeo.dispose();
    jarMat.dispose(); sealMat.dispose();
    if (screenMesh) { if (screenMesh.parent) screenMesh.parent.remove(screenMesh); screenMesh.geometry.dispose(); screenMesh.material.dispose(); }
    if (SCREEN.tex) { try { SCREEN.tex.dispose(); } catch (e) { /* non-fatal fallback */ } }
    groundGeo.dispose(); groundMat.dispose(); emberGroundTex.dispose(); moteGeo.dispose(); moteMat.dispose();
    if (clutter && clutter.dispose) clutter.dispose();
    if (arena && arena.body && arena.body.skeleton) arena.body.skeleton.dispose();
    if (arena && arena.materials) arena.materials.forEach(m => m && m.dispose && m.dispose());
    if (arena && arena.glbProps && arena.glbProps.dispose) arena.glbProps.dispose();
    group.removeFromParent();
  };

  return world;
}

/** v1.55 무대 팩토리 — 고정 아레나 생성. */
export function createChunkWorld(opts) {
  return createArenaWorld(opts);
}
