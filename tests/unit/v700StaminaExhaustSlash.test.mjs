import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { register } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
register('data:text/javascript,' + encodeURIComponent("export async function resolve(s, c, n) { if (s === 'three') return { url: '" + pathToFileURL(path.join(ROOT, 'v2/vendor/three.module.min.js')).href + "', shortCircuit: true }; return n(s, c); }"));
const THREE = await import('three');
const { triggerHeroGlbBurst, tickHeroGlb } = await import('../../v2/js/glbhero.js');
const { resolveSlashSyncProfile } = await import('../../v2/js/modules/slashHitfeel.js');
const { initStamina, consumeDashStamina } = await import('../../v2/js/modules/soulslikeCombat.js');

function sourceFunction(src, name) {
  const start = src.indexOf('function ' + name + '(');
  assert.ok(start >= 0, name);
  const end = src.indexOf('\n}', start);
  assert.ok(end > start, name);
  return src.slice(start, end + 2);
}

function startDash(kind, stamina) {
  const S = { playing: true, elapsed: 1, dashCount: 0, dashSeq: 0, hero: { x: 0, z: 0 } };
  initStamina(S);
  S.stamina = stamina;
  const floaters = [];
  const heroSpr = { userData: {} };
  const rt = {
    S,
    three: { heroSpr },
    terrainDashingBlocked: () => false,
    pickSpirits: () => [{ id: 'target', alive: true }],
    now: () => 1000,
    curElem: () => null,
    spawnFloater: (_x, _z, text) => floaters.push(text)
  };
  const src = fs.readFileSync(path.join(ROOT, 'v2/js/modules/dashController.js'), 'utf8');
  const code = ['emitStaminaExhaustFeedback', 'beginDash', 'beginFreeDash'].map((n) => sourceFunction(src, n)).join('\n');
  const ctx = { rt, consumeDashStamina, startSeg() {}, enqueueInputBuf() {} };
  vm.runInNewContext(code + '\nthis.api = { beginDash, beginFreeDash };', ctx);
  const rec = kind === 'free'
    ? ctx.api.beginFreeDash({ valid: true, segments: [{ to: { x: 0, z: 3 } }] })
    : ctx.api.beginDash('vline');
  return { S, rec, floaters, req: heroSpr.userData._heroCineReq || null };
}

function heroRig() {
  const root = new THREE.Object3D();
  const mixer = new THREE.AnimationMixer(root);
  const actions = {};
  for (const n of ['idle', 'walk', 'slash', 'slash2', 'slash3', 'dodge', 'staminaExhaust']) {
    actions[n] = mixer.clipAction(new THREE.AnimationClip(n, 1.2, [new THREE.NumberKeyframeTrack('.position[x]', [0, 1.2], [0, 0])]));
  }
  actions.idle.play();
  return {
    actions, mixer, cur: 'idle', comboIdx: 0, comboTimer: 0, lastComboStep: 1, lockT: 0,
    fit: root, prevBurst: null, prevDash: false, bodyMeshes: [], allMeshes: [], swordMeshes: []
  };
}

for (const kind of ['target', 'free']) {
  test('v700: 기력 고갈 일섬(' + kind + ')도 일반 일섬 베기 동작을 유지한다', () => {
    const exhausted = startDash(kind, 10);
    assert.equal(exhausted.rec.exhausted, true);
    assert.equal(exhausted.rec.exhaustDistMul, 0.65);
    assert.equal(exhausted.S.staminaExhaustFlash, 0.55);
    assert.deepEqual(exhausted.floaters, ['기력 고갈!']);
    assert.equal(exhausted.req, null);

    const normal = startDash(kind, 100);
    assert.equal(normal.rec.exhausted, false);
    assert.equal(normal.req, null);

    for (const step of [1, 2, 3]) {
      for (const order of ['same', 'after']) {
        const G = heroRig();
        const expected = step === 1 ? 'slash' : 'slash' + step;
        if (order === 'same') {
          G.comboIdx = step - 1;
          G.comboTimer = 1;
          tickHeroGlb(G, { heroCineReq: exhausted.req, burst: 'slash', base: 'idle' }, 1 / 60);
        } else {
          triggerHeroGlbBurst(G, 'slash', 'vline', resolveSlashSyncProfile('vline', step, 4));
          assert.equal(G.cur, expected);
          tickHeroGlb(G, { burst: null, base: 'idle' }, 1 / 60);
          tickHeroGlb(G, { heroCineReq: exhausted.req, burst: null, base: 'idle' }, 1 / 60);
        }
        assert.equal(G.cur, expected, kind + ' ' + order);
        tickHeroGlb(G, { burst: null, base: 'idle' }, 1 / 60);
        assert.equal(G.cur, expected, kind + ' ' + order + ' next frame');
        assert.equal(G._heroCineClip || null, null);
      }
    }
  });
}
