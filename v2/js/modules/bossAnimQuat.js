/* v2/js/modules/bossAnimQuat.js
 * 몬스터/보스 GLB 애니메이션 쿼터니언 트랙 hemisphere continuity 정규화.
 * q 와 -q 는 같은 회전이므로, 이웃 키와 dot < 0 이면 부호를 뒤집어 키 사이 부호 불연속을 없앤다.
 * (THREE 의 slerp 는 최단 경로를 쓰므로 자세 자체는 바뀌지 않고, 키 데이터가 연속이 된다.)
 */

const CUBIC = 2302;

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
      for (let i = stride; i + off + 3 < v.length + (cubic ? 0 : 0) && i < v.length; i += stride) {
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
