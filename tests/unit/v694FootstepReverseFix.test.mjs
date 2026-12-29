/* tests/unit/v694FootstepReverseFix.test.mjs — v694 보스 후퇴 역재생 시 L/R 발걸음 교차 오판 방지 회귀 테스트 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { detectFootstepPhase } from '../../v2/js/modules/soulslikeMotionAuto.js';

test('v694: 정방향 보행(0→1 루프 포함)에서 0.25(L)·0.75(R)만 정확히 1회씩 교차한다', () => {
  const evt = { stepped: false, foot: '', trauma: 0 };
  const hits = [];
  let prev = 0.0;
  for (let i = 1; i <= 40; i++) {
    const cur = (i * 0.05) % 1;
    detectFootstepPhase(prev, cur, 'heavy', evt);
    if (evt.stepped) hits.push(evt.foot);
    prev = cur;
  }
  assert.deepEqual(hits, ['L', 'R', 'L', 'R'], '2바퀴 정방향 보행 시 L-R-L-R 교대');
});

test('v694: 후퇴 역재생(1→0 감소) 시 매 프레임 L 오발동 없이 R→L→R→L 교대한다', () => {
  const evt = { stepped: false, foot: '', trauma: 0 };
  const hits = [];
  let prev = 0.99;
  for (let i = 1; i <= 40; i++) {
    const cur = (((0.99 - i * 0.05) % 1) + 1) % 1;
    detectFootstepPhase(prev, cur, 'heavy', evt);
    if (evt.stepped) hits.push(evt.foot);
    prev = cur;
  }
  assert.deepEqual(hits, ['R', 'L', 'R', 'L'], '2바퀴 후퇴 역재생 시 R-L-R-L 교대');

  /* 비교차 구간(0.72 -> 0.65)은 절대 오발동하지 않아야 한다 */
  detectFootstepPhase(0.72, 0.65, 'heavy', evt);
  assert.equal(evt.stepped, false);
  assert.equal(evt.foot, '');
  assert.equal(evt.trauma, 0);

  /* 0.03 -> 0.96 역방향 루프 래핑 구간도 0.25/0.75를 지나지 않으므로 미발동 */
  detectFootstepPhase(0.03, 0.96, 'heavy', evt);
  assert.equal(evt.stepped, false);
});
