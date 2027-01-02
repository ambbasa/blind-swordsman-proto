/* v688: 기력 고갈 / 가드 브레이크 위험 피드백 회귀 테스트 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');

function mockBone(name) {
  return {
    isBone: true,
    name,
    rotation: { x: 0, y: 0, z: 0 },
    rotateX(v) { this.rotation.x += v; },
    rotateY(v) { this.rotation.y += v; },
    rotateZ(v) { this.rotation.z += v; }
  };
}

function mockHero() {
  const spine = mockBone('Spine2');
  const head = mockBone('Head');
  const armR = mockBone('RightArm');
  const fit = { rotation: { x: 0, y: 0, z: 0 }, position: { x: 0, y: 0, z: 0 } };
  const root = {
    rotation: { x: 0, y: 0, z: 0 },
    position: { x: 0, y: 0, z: 0 },
    traverse(fn) { fn(spine); fn(head); fn(armR); }
  };
  return { fit, root, spine, head, armR };
}


test('v688 dashController, saveHud, ui-v4.css 연결 및 reduced-motion 준수', () => {
  const dash = read('v2/js/modules/dashController.js');
  assert.match(dash, /function emitStaminaExhaustFeedback\(\)/);
  assert.doesNotMatch(dash, /_heroCineReq = 'staminaExhaust'/);
  assert.match(dash, /기력 고갈!/);
  assert.match(dash, /prefers-reduced-motion: reduce/);
  assert.match(dash, /navigator\.vibrate\(\[24, 18, 24\]\)/);
  assert.equal((dash.match(/emitStaminaExhaustFeedback\(\)/g) || []).length, 3); // 1 def + 2 calls

  const hud = read('v2/js/modules/saveHud.js');
  assert.match(hud, /setAttribute\('data-stamina', 'low'\)/);
  assert.match(hud, /removeAttribute\('data-stamina'\)/);

  const css = read('v2/css/ui-v4.css');
  assert.match(css, /#hud\[data-stamina="low"\]::after/);
  assert.match(css, /@keyframes staminaDangerVignette/);
  assert.match(css, /prefers-reduced-motion: reduce/);
  assert.match(read('v2/sw.js'), /siman-v\d+/);
});
