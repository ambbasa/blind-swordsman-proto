import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { BOSS_COMBAT_P1 } from '../../v2/js/modules/bossCombatP1.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('v672 P1: swipe ink trail uses tapered calligraphy brush (no blunt 9px capsule) and brisk fadeout', () => {
  const strokeSrc = read('v2/js/modules/strokeInput.js');
  const loopSrc = read('v2/js/modules/mainLoop.js');
  assert.equal(/ctx\.lineWidth\s*=\s*9\.0/.test(strokeSrc), false, 'blunt 9.0px capsule stroke must not remain');
  assert.ok(strokeSrc.includes('Math.pow(Math.sin(Math.PI *'), 'tapered needle-end brush profile required');
  assert.ok(strokeSrc.includes('createLinearGradient'), 'calligraphy tip fade gradient required');
  assert.ok(strokeSrc.includes('rt.inkFade = 0.20'), 'finishStroke fade duration should be <= 0.20s');
  assert.ok(loopSrc.includes('rt.inkFade / 0.20'), 'mainLoop fade normalization should match 0.20s');
});

test('v672 P2: lobby hides 2D fallback image completely once 3D loads and uses GLSL ground seal ring', () => {
  const gameSrc = read('v2/js/game.js');
  const lobbySrc = read('v2/js/lobbyPreview3d.js');
  assert.ok(gameSrc.includes("img.style.visibility = 'hidden'") && gameSrc.includes('img.hidden = true'), '2D lobbyHeroImg must be fully hidden when 3D loads');
  assert.equal(lobbySrc.includes('TorusGeometry(0.92'), false, 'flat mint TorusGeometry ring must be replaced');
  assert.ok(lobbySrc.includes('ringMat = new THREE.ShaderMaterial') && lobbySrc.includes('if (ringMat) ringMat.uniforms.uT.value = lobbyT'), 'animated GLSL ground seal ring required');
});

test('v672 P3+P4: boss top HUD removes duplicate name/frame and clarifies Style Rank badge & Stamina label', () => {
  const css = read('v2/css/ui-v4.css');
  assert.ok(css.includes('#app.boss-active #hud #stageLabel') && css.includes('display: none !important'), 'duplicate boss stageLabel must hide in boss-active mode');
  assert.ok(css.includes('#app.boss-active #hud #bossBar.v3-boss-bar'), 'bossBar should lift up in boss-active mode');
  assert.ok(css.includes("#styleRankHud.style-rank-hud::before") && css.includes("content: '전투 격'"), 'styleRankHud must clearly label itself as a passive rank badge');
  assert.ok(css.includes('#hud #staminaBar::before') && css.includes("content: '기력'"), 'staminaBar must display a clear 기력 label');
});

test('v672 P5: dark boss silhouette contrast stays within v631 cool moonlight bounds', () => {
  assert.ok(BOSS_COMBAT_P1.bossRimIntensity > 0 && BOSS_COMBAT_P1.bossRimIntensity <= 0.06);
  assert.ok(BOSS_COMBAT_P1.bossBodyFillIntensity >= 2.8 && BOSS_COMBAT_P1.bossBodyFillIntensity <= 3.0);
});
