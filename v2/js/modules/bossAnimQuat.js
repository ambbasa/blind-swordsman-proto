/* v2/js/modules/bossAnimQuat.js
 * 몬스터/보스 GLB 애니메이션 쿼터니언 트랙 hemisphere continuity 정규화 및
 * 손목(Hand)·전완(ForeArm) 비정상 헬리콥터 다회전 런타임 안전장치.
 * q 와 -q 는 같은 회전이므로, 이웃 키와 dot < 0 이면 부호를 뒤집어 키 사이 부호 불연속을 없앤다.
 * (THREE 의 slerp 는 최단 경로를 쓰므로 자세 자체는 바뀌지 않고, 키 데이터가 연속이 된다.)
 */

const CUBIC = 2302;
const DEG = Math.PI / 180;

export function normalizeQuaternionHemisphere(clips) {
  const stats = { tracks: 0, flips: 0 };
  for (const clip of clips || []) {
    for (const track of (clip && clip.tracks) || []) {
      if (!track || !/\.quaternion$/.test(track.name || '')) continue;
      const v = track.values;
      if (!v || v.length < 8) continue;
      const cubic = typeof track.getInterpolation === 'function' && track.getInterpolation() === CUBIC;
      const stride = cubic ? 12 : 4;
      const off = cubic ? 4 : 0;
      stats.tracks++;
      for (let i = stride; i + off + 3 < v.length && i < v.length; i += stride) {
        const p = i - stride + off, c = i + off;
        if (c + 3 >= v.length) break;
        const d = v[p] * v[c] + v[p + 1] * v[c + 1] + v[p + 2] * v[c + 2] + v[p + 3] * v[c + 3];
        if (d < 0) {
          for (let k = i; k < Math.min(v.length, i + stride); k++) v[k] = -v[k];
          stats.flips++;
        }
      }
    }
  }
  return stats;
}

export function countQuaternionSignFlips(clips) {
  let flips = 0;
  for (const clip of clips || []) {
    for (const track of (clip && clip.tracks) || []) {
      if (!track || !/\.quaternion$/.test(track.name || '')) continue;
      const v = track.values;
      const cubic = typeof track.getInterpolation === 'function' && track.getInterpolation() === CUBIC;
      const stride = cubic ? 12 : 4;
      const off = cubic ? 4 : 0;
      for (let i = stride; i < v.length; i += stride) {
        const p = i - stride + off, c = i + off;
        if (c + 3 >= v.length) break;
        if (v[p] * v[c] + v[p + 1] * v[c + 1] + v[p + 2] * v[c + 2] + v[p + 3] * v[c + 3] < 0) flips++;
      }
    }
  }
  return flips;
}

function normQ(x, y, z, w) {
  const l = Math.hypot(x, y, z, w) || 1;
  return [x / l, y / l, z / l, w / l];
}

function qMul(a, b) {
  return [
    a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
    a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
    a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
    a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
  ];
}

function clampSwingTwistY(qRel, maxSwingDeg, maxTwistDeg) {
  const q = normQ(qRel[0], qRel[1], qRel[2], qRel[3]);
  const tLen = Math.hypot(q[1], q[3]);
  let twist = tLen < 1e-7 ? [0, 0, 0, 1] : [0, q[1] / tLen, 0, q[3] / tLen];
  if (twist[3] < 0) twist = [0, -twist[1], 0, -twist[3]];
  const swing = normQ(...qMul(q, [-twist[0], -twist[1], -twist[2], twist[3]]));

  const tAng = 2 * Math.acos(Math.min(1, twist[3]));
  const maxT = maxTwistDeg * DEG;
  let twistC = twist;
  if (tAng > maxT && tAng > 1e-6) {
    const h = maxT * 0.5;
    twistC = [0, (twist[1] >= 0 ? 1 : -1) * Math.sin(h), 0, Math.cos(h)];
  }

  let sx = swing[0], sy = swing[1], sz = swing[2], sw = swing[3];
  if (sw < 0) { sx = -sx; sy = -sy; sz = -sz; sw = -sw; }
  const sAng = 2 * Math.acos(Math.min(1, sw));
  const maxS = maxSwingDeg * DEG;
  let swingC = [sx, sy, sz, sw];
  if (sAng > maxS && sAng > 1e-6) {
    const s = Math.sqrt(Math.max(0, 1 - sw * sw)) || 1;
    const h = maxS * 0.5;
    const sh = Math.sin(h);
    swingC = [(sx / s) * sh, (sy / s) * sh, (sz / s) * sh, Math.cos(h)];
  }
  return normQ(...qMul(swingC, twistC));
}

/**
 * 런타임 안전장치: 보스 GLB 손목(Hand)·전완(ForeArm) 쿼터니언 트랙의
 * 비정상 Y축 트위스트·스텝 점프를 클램프한다(이미 정제된 GLB에는 변화 0).
 */
export function sanitizeBossWristTracks(clips, rootScene) {
  const stats = { checked: 0, clamped: 0 };
  if (!clips || !clips.length) return stats;
  const restByName = new Map();
  if (rootScene && typeof rootScene.traverse === 'function') {
    rootScene.traverse(function (o) {
      if (o && o.name && o.quaternion) {
        restByName.set(o.name, [o.quaternion.x, o.quaternion.y, o.quaternion.z, o.quaternion.w]);
      }
    });
  }
  for (const clip of clips) {
    for (const track of (clip && clip.tracks) || []) {
      if (!track || !/\.quaternion$/.test(track.name || '')) continue;
      const boneName = track.name.replace(/\.quaternion$/, '');
      const isHand = /(Left|Right)Hand$/i.test(boneName);
      const isFore = /(Left|Right)ForeArm$/i.test(boneName);
      if (!isHand && !isFore) continue;
      const cubic = typeof track.getInterpolation === 'function' && track.getInterpolation() === CUBIC;
      if (cubic) continue;
      const v = track.values;
      if (!v || v.length < 8) continue;
      stats.checked++;

      const rest = restByName.get(boneName) || [v[0], v[1], v[2], v[3]];
      const rN = normQ(rest[0], rest[1], rest[2], rest[3]);
      const rInv = [-rN[0], -rN[1], -rN[2], rN[3]];
      const maxSwing = isHand ? 22 : 80;
      const maxTwist = isHand ? 10 : 22;
      const maxStepRad = (isHand ? 16 : 22) * DEG;

      let prev = null;
      for (let i = 0; i + 3 < v.length; i += 4) {
        const q = normQ(v[i], v[i + 1], v[i + 2], v[i + 3]);
        const qRel = qMul(rInv, q);
        const clamped = clampSwingTwistY(qRel, maxSwing, maxTwist);
        let out = normQ(...qMul(rN, clamped));
        if (prev) {
          let dot = prev[0] * out[0] + prev[1] * out[1] + prev[2] * out[2] + prev[3] * out[3];
          if (dot < 0) { out = [-out[0], -out[1], -out[2], -out[3]]; dot = -dot; }
          const ang = 2 * Math.acos(Math.min(1, dot));
          if (ang > maxStepRad && ang > 1e-6) {
            const t = maxStepRad / ang;
            const s0 = Math.sin((1 - t) * (ang * 0.5)) / Math.sin(ang * 0.5);
            const s1 = Math.sin(t * (ang * 0.5)) / Math.sin(ang * 0.5);
            out = normQ(
              s0 * prev[0] + s1 * out[0],
              s0 * prev[1] + s1 * out[1],
              s0 * prev[2] + s1 * out[2],
              s0 * prev[3] + s1 * out[3]
            );
          }
        }
        if (Math.abs(out[0] - v[i]) + Math.abs(out[1] - v[i + 1]) + Math.abs(out[2] - v[i + 2]) + Math.abs(out[3] - v[i + 3]) > 1e-3) {
          stats.clamped++;
        }
        v[i] = out[0]; v[i + 1] = out[1]; v[i + 2] = out[2]; v[i + 3] = out[3];
        prev = out;
      }
    }
  }
  return stats;
}
