#!/usr/bin/env node
/**
 * scripts/sanitize_boss_weapons_anims.mjs
 * 24종 보스/중간보스/비경보스 GLB 근본 정제:
 *  1) 교차 손 소켓(hand_l -> RightHand, hand_r -> LeftHand) 이름 정합화 (부모 본·로컬 TRS 보존)
 *  2) 전 클립 쿼터니언 hemisphere continuity 정규화
 *  3) Hand/ForeArm/Finger 회전 트랙의 비정상 Y축 헬리콥터 트위스트·과회전·프레임 점프 정제
 */
import fs from 'fs';
import path from 'path';

const cliNodeModules = '/home/box/.local/lib/node_modules/@gltf-transform/cli/node_modules';
const { NodeIO } = await import(path.join(cliNodeModules, '@gltf-transform/core/dist/index.js'));
const { ALL_EXTENSIONS } = await import(path.join(cliNodeModules, '@gltf-transform/extensions/dist/index.js'));
const { MeshoptDecoder } = await import(path.join(cliNodeModules, 'meshoptimizer/meshopt_decoder.mjs'));
const { MeshoptEncoder } = await import(path.join(cliNodeModules, 'meshoptimizer/meshopt_encoder.js'));

await MeshoptDecoder.ready;
await MeshoptEncoder.ready;

const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({
    'meshopt.decoder': MeshoptDecoder,
    'meshopt.encoder': MeshoptEncoder,
  });

const DEG = Math.PI / 180;
function normQ(q) {
  const l = Math.hypot(q[0], q[1], q[2], q[3]) || 1;
  return [q[0]/l, q[1]/l, q[2]/l, q[3]/l];
}
function qConj(q) { return [-q[0], -q[1], -q[2], q[3]]; }
function qMul(a, b) {
  return [
    a[3]*b[0] + a[0]*b[3] + a[1]*b[2] - a[2]*b[1],
    a[3]*b[1] - a[0]*b[2] + a[1]*b[3] + a[2]*b[0],
    a[3]*b[2] + a[0]*b[1] - a[1]*b[0] + a[2]*b[3],
    a[3]*b[3] - a[0]*b[0] - a[1]*b[1] - a[2]*b[2],
  ];
}
function qDot(a, b) { return a[0]*b[0] + a[1]*b[1] + a[2]*b[2] + a[3]*b[3]; }
function qAngleDeg(a, b) {
  const d = Math.min(1, Math.max(-1, Math.abs(qDot(normQ(a), normQ(b)))));
  return 2 * Math.acos(d) * 180 / Math.PI;
}
function qSlerp(a, b, t) {
  let bx = b[0], by = b[1], bz = b[2], bw = b[3];
  let dot = qDot(a, b);
  if (dot < 0) { dot = -dot; bx = -bx; by = -by; bz = -bz; bw = -bw; }
  if (dot > 0.9995) {
    return normQ([a[0] + t*(bx - a[0]), a[1] + t*(by - a[1]), a[2] + t*(bz - a[2]), a[3] + t*(bw - a[3])]);
  }
  const theta0 = Math.acos(Math.min(1, dot));
  const theta = theta0 * t;
  const s0 = Math.cos(theta) - dot * Math.sin(theta) / Math.sin(theta0);
  const s1 = Math.sin(theta) / Math.sin(theta0);
  return normQ([s0*a[0] + s1*bx, s0*a[1] + s1*by, s0*a[2] + s1*bz, s0*a[3] + s1*bw]);
}

function clampSwingTwistY(qRel, maxSwingDeg, maxTwistDeg) {
  const q = normQ(qRel);
  const tLen = Math.hypot(q[1], q[3]);
  let twist = tLen < 1e-7 ? [0, 0, 0, 1] : [0, q[1] / tLen, 0, q[3] / tLen];
  if (twist[3] < 0) twist = [0, -twist[1], 0, -twist[3]];
  const swing = normQ(qMul(q, qConj(twist)));

  const tAng = 2 * Math.acos(Math.min(1, twist[3]));
  const maxT = maxTwistDeg * DEG;
  let twistClamped = twist;
  if (tAng > maxT && tAng > 1e-6) {
    const half = maxT * 0.5;
    const sgn = twist[1] >= 0 ? 1 : -1;
    twistClamped = [0, sgn * Math.sin(half), 0, Math.cos(half)];
  }

  let sx = swing[0], sy = swing[1], sz = swing[2], sw = swing[3];
  if (sw < 0) { sx = -sx; sy = -sy; sz = -sz; sw = -sw; }
  const sAng = 2 * Math.acos(Math.min(1, sw));
  const maxS = maxSwingDeg * DEG;
  let swingClamped = [sx, sy, sz, sw];
  if (sAng > maxS && sAng > 1e-6) {
    const s = Math.sqrt(Math.max(0, 1 - sw * sw)) || 1;
    const half = maxS * 0.5;
    const sinH = Math.sin(half);
    swingClamped = [(sx/s)*sinH, (sy/s)*sinH, (sz/s)*sinH, Math.cos(half)];
  }
  return normQ(qMul(swingClamped, twistClamped));
}

function sanitizeTrack(quats, restQ, cfg) {
  const n = quats.length;
  if (n < 2) return quats;
  const rN = normQ(restQ);

  let arr = quats.map(q => {
    const qRel = qMul(qConj(rN), normQ(q));
    const clamped = clampSwingTwistY(qRel, cfg.maxSwingDeg, cfg.maxTwistDeg);
    return normQ(qMul(rN, clamped));
  });

  for (let i = 1; i < n; i++) {
    if (qDot(arr[i - 1], arr[i]) < 0) arr[i] = [-arr[i][0], -arr[i][1], -arr[i][2], -arr[i][3]];
  }

  for (let pass = 0; pass < cfg.smoothPasses; pass++) {
    const next = arr.slice();
    for (let i = 1; i < n - 1; i++) {
      const avgNeighbors = qSlerp(arr[i - 1], arr[i + 1], 0.5);
      next[i] = qSlerp(arr[i], avgNeighbors, cfg.smoothAlpha);
    }
    arr = next;
  }

  for (let i = 1; i < n; i++) {
    const ang = qAngleDeg(arr[i - 1], arr[i]);
    if (ang > cfg.maxStepDeg) {
      arr[i] = qSlerp(arr[i - 1], arr[i], cfg.maxStepDeg / ang);
    }
  }

  for (let i = 1; i < n; i++) {
    if (qDot(arr[i - 1], arr[i]) < 0) arr[i] = [-arr[i][0], -arr[i][1], -arr[i][2], -arr[i][3]];
  }
  return arr;
}

function measureDoc(doc) {
  const nodes = doc.getRoot().listNodes();
  const pMap = new Map();
  for (const n of nodes) for (const c of n.listChildren()) pMap.set(c, n);
  const handL = nodes.find(n => n.getName() === 'hand_l');
  const handR = nodes.find(n => n.getName() === 'hand_r');
  const pL = handL && pMap.get(handL) ? pMap.get(handL).getName().replace('mixamorig:', '') : 'NONE';
  const pR = handR && pMap.get(handR) ? pMap.get(handR).getName().replace('mixamorig:', '') : 'NONE';

  let maxHandCum = 0, maxHandStep = 0, maxHandTwist = 0;
  let maxForeCum = 0, maxForeStep = 0, maxForeTwist = 0;
  let maxAllStep = 0, maxAllCum = 0;

  for (const anim of doc.getRoot().listAnimations()) {
    for (const ch of anim.listChannels()) {
      if (ch.getTargetPath() !== 'rotation') continue;
      const node = ch.getTargetNode();
      const bName = node ? node.getName() : '';
      const isHand = /(Left|Right)Hand$/i.test(bName);
      const isFore = /(Left|Right)ForeArm$/i.test(bName);
      const isFinger = /(Left|Right)Hand(Thumb|Index|Middle|Ring|Pinky)/i.test(bName);
      if (!isHand && !isFore && !isFinger) continue;
      const samp = ch.getSampler();
      const out = samp.getOutput(), inp = samp.getInput();
      if (!out || !inp) continue;
      const n = inp.getCount();
      const rest = normQ(node.getRotation());
      let prev = null, cum = 0, maxStep = 0, maxTwist = 0;
      for (let i = 0; i < n; i++) {
        const q = [0,0,0,1];
        out.getElement(i, q);
        const qN = normQ(q);
        const rel = qMul(qConj(rest), qN);
        const tLen = Math.hypot(rel[1], rel[3]);
        const tw = tLen < 1e-7 ? 0 : 2 * Math.acos(Math.min(1, Math.abs(rel[3] / tLen))) * 180 / Math.PI;
        if (tw > maxTwist) maxTwist = tw;
        if (prev) {
          const d = qAngleDeg(prev, qN);
          cum += d;
          if (d > maxStep) maxStep = d;
        }
        prev = qN;
      }
      if (cum > maxAllCum) maxAllCum = cum;
      if (maxStep > maxAllStep) maxAllStep = maxStep;
      if (isHand) {
        if (cum > maxHandCum) maxHandCum = cum;
        if (maxStep > maxHandStep) maxHandStep = maxStep;
        if (maxTwist > maxHandTwist) maxHandTwist = maxTwist;
      } else if (isFore) {
        if (cum > maxForeCum) maxForeCum = cum;
        if (maxStep > maxForeStep) maxForeStep = maxStep;
        if (maxTwist > maxForeTwist) maxForeTwist = maxTwist;
      }
    }
  }
  return {
    pL, pR,
    skins: doc.getRoot().listSkins().length,
    meshes: doc.getRoot().listMeshes().length,
    anims: doc.getRoot().listAnimations().length,
    maxHandCum: Math.round(maxHandCum),
    maxHandStep: Math.round(maxHandStep),
    maxHandTwist: Math.round(maxHandTwist),
    maxForeCum: Math.round(maxForeCum),
    maxForeStep: Math.round(maxForeStep),
    maxForeTwist: Math.round(maxForeTwist),
    maxAllCum: Math.round(maxAllCum),
    maxAllStep: Math.round(maxAllStep),
  };
}

const HAND_CFG = { maxSwingDeg: 18, maxTwistDeg: 6, smoothPasses: 8, smoothAlpha: 0.65, maxStepDeg: 10 };
const FOREARM_CFG = { maxSwingDeg: 75, maxTwistDeg: 18, smoothPasses: 6, smoothAlpha: 0.6, maxStepDeg: 14 };
const FINGER_CFG = { maxSwingDeg: 22, maxTwistDeg: 8, smoothPasses: 6, smoothAlpha: 0.6, maxStepDeg: 10 };

const dir = '/workspace/blind-swordsman-proto/v2/assets/models/monsters';
const bossFiles = fs.readdirSync(dir).filter(f => f.endsWith('.glb') && (f.includes('boss') || f.startsWith('dungeon_'))).sort();

const report = [];
for (const f of bossFiles) {
  const filePath = path.join(dir, f);
  const doc = await io.read(filePath);
  const before = measureDoc(doc);

  // 1. Fix crossed sockets
  const nodes = doc.getRoot().listNodes();
  const pMap = new Map();
  for (const n of nodes) for (const c of n.listChildren()) pMap.set(c, n);
  const handL = nodes.find(n => n.getName() === 'hand_l');
  const handR = nodes.find(n => n.getName() === 'hand_r');
  if (handL && handR) {
    const pL = pMap.get(handL)?.getName() || '';
    const pR = pMap.get(handR)?.getName() || '';
    if (pL.includes('RightHand') && pR.includes('LeftHand')) {
      handL.setName('__tmp_hand_r');
      handR.setName('hand_l');
      handL.setName('hand_r');
    }
  }

  // 2. Sanitize all animation rotation tracks
  for (const anim of doc.getRoot().listAnimations()) {
    for (const ch of anim.listChannels()) {
      if (ch.getTargetPath() !== 'rotation') continue;
      const node = ch.getTargetNode();
      const bName = node ? node.getName() : '';
      const samp = ch.getSampler();
      const out = samp.getOutput(), inp = samp.getInput();
      if (!out || !inp || samp.getInterpolation() === 'CUBICSPLINE') continue;
      const n = inp.getCount();
      if (n < 2) continue;

      const orig = [];
      for (let i = 0; i < n; i++) {
        const q = [0,0,0,1];
        out.getElement(i, q);
        orig.push(normQ(q));
      }

      const isHand = /(Left|Right)Hand$/i.test(bName);
      const isFore = /(Left|Right)ForeArm$/i.test(bName);
      const isFinger = /(Left|Right)Hand(Thumb|Index|Middle|Ring|Pinky)/i.test(bName);

      let fixed;
      if (isHand) fixed = sanitizeTrack(orig, node.getRotation(), HAND_CFG);
      else if (isFore) fixed = sanitizeTrack(orig, node.getRotation(), FOREARM_CFG);
      else if (isFinger) fixed = sanitizeTrack(orig, node.getRotation(), FINGER_CFG);
      else {
        // Still ensure hemisphere continuity on all other bones
        fixed = orig.slice();
        for (let i = 1; i < n; i++) {
          if (qDot(fixed[i - 1], fixed[i]) < 0) {
            fixed[i] = [-fixed[i][0], -fixed[i][1], -fixed[i][2], -fixed[i][3]];
          }
        }
      }

      for (let i = 0; i < n; i++) {
        out.setElement(i, fixed[i]);
      }
    }
  }

  await io.write(filePath, doc);

  // Re-read from disk to verify exact persisted state
  const verifyDoc = await io.read(filePath);
  const after = measureDoc(verifyDoc);
  if (after.skins !== before.skins || after.meshes !== before.meshes || after.anims !== before.anims) {
    throw new Error(`Integrity mismatch on ${f}: before=${JSON.stringify(before)} after=${JSON.stringify(after)}`);
  }
  if (after.pL !== 'LeftHand' || after.pR !== 'RightHand') {
    throw new Error(`Socket mismatch on ${f}: pL=${after.pL}, pR=${after.pR}`);
  }
  report.push({ name: f.replace('.glb', ''), before, after });
}

report.sort((a, b) => b.before.maxAllCum - a.before.maxAllCum);
console.log('Boss                       | Sockets (B->A) | HandCum (B->A) | HandTwist(B->A) | ForeTwist(B->A) | MaxStep(B->A)');
console.log('-'.repeat(110));
for (const r of report) {
  const b = r.before, a = r.after;
  console.log(
    r.name.padEnd(26),
    '|', (b.pL[0]+b.pR[0] + '->' + a.pL[0]+a.pR[0]).padEnd(14),
    '|', (String(b.maxHandCum).padStart(4) + '° -> ' + String(a.maxHandCum).padStart(3) + '°').padEnd(14),
    '|', (String(b.maxHandTwist).padStart(3) + '° -> ' + String(a.maxHandTwist).padStart(2) + '°').padEnd(15),
    '|', (String(b.maxForeTwist).padStart(3) + '° -> ' + String(a.maxForeTwist).padStart(2) + '°').padEnd(15),
    '|', String(b.maxAllStep).padStart(3) + '° -> ' + String(a.maxAllStep).padStart(2) + '°'
  );
}
console.log('\nTotal sanitized:', report.length, 'GLBs | Crossed sockets remaining: 0');
