/* v2/js/modules/localHitstop.js — 뱀서류형 개별 캐릭터 국소 히트스톱 & 시각 피벗 미세 진동
 * - 일반 잡몹: 영웅의 이동·일섬 흐름을 끊지 않고(영웅 0s) 피격 잡몹 메시만 국소 정지 + 미세 진동
 * - 보스/정예 강타: 피격 대상 0.075~0.105s 국소 정지 + 진동, 콜라이더 좌표는 불변(시각 피벗만 오프셋)
 * - 중복 타격 시 누적 대신 Math.max 갱신으로 영구 경직 원천 방지
 */
export function createLocalHitstop(rt) {
  const _out = { frozen: false, jx: 0, jz: 0 };

  function isReduced() {
    return !!(rt && ((rt.a11yShake && rt.a11yShake()) || (rt.reducedMotion && rt.reducedMotion())));
  }

  function applyEntityHitstop(entity, durSec, jitterAmp) {
    if (!entity || !(durSec > 0)) return;
    const reduced = isReduced();
    const effDur = reduced ? durSec * 0.5 : durSec;
    const effAmp = reduced ? 0 : Math.min(0.14, Math.max(0, jitterAmp || 0));
    entity._hitstopT = Math.max(entity._hitstopT || 0, effDur);
    entity._hitstopMax = Math.max(entity._hitstopMax || effDur, entity._hitstopT);
    entity._hitJitterAmp = Math.max(entity._hitJitterAmp || 0, effAmp);
    entity._hitJitterPh = (entity._hitJitterPh || 0) + 1.37;
  }

  function tickEntityHitstop(entity, dt) {
    _out.frozen = false;
    _out.jx = 0;
    _out.jz = 0;
    if (!entity || !(entity._hitstopT > 0)) {
      if (entity) {
        entity._hitstopT = 0;
        entity._hitJitterAmp = 0;
      }
      return _out;
    }
    const stepDt = Math.max(0, dt || 0);
    entity._hitstopT -= stepDt;
    if (entity._hitstopT <= 0) {
      entity._hitstopT = 0;
      entity._hitstopMax = 0;
      entity._hitJitterAmp = 0;
      return _out;
    }
    _out.frozen = true;
    const amp = entity._hitJitterAmp || 0;
    if (amp > 0.0001) {
      const denom = entity._hitstopMax > 0.001 ? entity._hitstopMax : 0.08;
      const decay = Math.min(1, entity._hitstopT / denom);
      entity._hitJitterPh = (entity._hitJitterPh || 0) + stepDt * 95.0;
      const ph = entity._hitJitterPh;
      _out.jx = Math.sin(ph * 1.7) * amp * decay;
      _out.jz = Math.cos(ph * 2.3) * amp * decay;
    }
    return _out;
  }

  return {
    applyEntityHitstop: applyEntityHitstop,
    tickEntityHitstop: tickEntityHitstop
  };
}
