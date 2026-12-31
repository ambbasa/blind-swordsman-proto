import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  DOKKAEBI_KANABO_LOCAL,
  DOKKAEBI_TAE_MOVES,
  isDokkaebiBoss,
  resolveDokkaebiMoveKey,
  sampleDokkaebiTaeState,
  resolveDokkaebiKanaboSegment,
  sweepKanaboHitbox
} from '../../v2/js/modules/dokkaebiAttackTae.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

test('v703: DOKKAEBI_TAE_MOVES가 추적→회전잠금→엇박홀드→폭발스윙→히트박스→콤보→회복 순서를 지킨다', () => {
  for (const [key, mv] of Object.entries(DOKKAEBI_TAE_MOVES)) {
    assert.ok(mv.trackEnd <= mv.hitStart, `${key}: rotation must lock before hitbox starts`);
    assert.ok(mv.holdStart < mv.holdEnd, `${key}: holdStart < holdEnd`);
    assert.ok(mv.hitStart < mv.hitEnd, `${key}: hitStart < hitEnd`);
    assert.ok(mv.rateHold < mv.rateTrack && mv.rateBurst > mv.rateTrack * 1.5, `${key}: delayed hold must slow down and burst must accelerate`);
    assert.ok(mv.lungeMaxM > 0 && mv.hitstopSec >= 0.05, `${key}: lunge & hitstop configured`);
  }

  const sTrack = sampleDokkaebiTaeState('kanabo_heavy_cleave', 0.16);
  assert.equal(sTrack.phase, 'tracking');
  assert.equal(sTrack.rotLocked, false);
  assert.equal(sTrack.hitboxActive, false);

  const sHold = sampleDokkaebiTaeState('kanabo_heavy_cleave', 0.30);
  assert.equal(sHold.phase, 'hold');
  assert.equal(sHold.rotLocked, true);
  assert.ok(sHold.playRate < 0.45);

  const sActive = sampleDokkaebiTaeState('kanabo_heavy_cleave', 0.52);
  assert.equal(sActive.phase, 'active');
  assert.equal(sActive.rotLocked, true);
  assert.equal(sActive.hitboxActive, true);
  assert.equal(sActive.parryWindow, true);

  const sCombo = sampleDokkaebiTaeState('kanabo_heavy_cleave', 0.78);
  assert.equal(sCombo.phase, 'combo');
  assert.equal(sCombo.comboWindow, true);
  assert.equal(sCombo.hitboxActive, false);
});

test('v703: 금쇄봉 hilt→tip 4단 스윕 히트박스가 스쳐 지나간 플레이어를 정확히 감지한다', () => {
  // Kanabo swings from +Z side to -Z side across hero at (2.0, 0.0)
  const prevHilt = { x: 0.9, y: 1.2, z: 1.5 };
  const prevTip  = { x: 3.0, y: 1.2, z: 2.2 };
  const curHilt  = { x: 0.9, y: 1.2, z: -1.5 };
  const curTip   = { x: 3.0, y: 1.2, z: -2.2 };

  const hit = sweepKanaboHitbox(prevHilt, prevTip, curHilt, curTip, 2.0, 0.0, 0.65);
  assert.equal(hit.hit, true);
  assert.ok(Math.abs(hit.contactX - 2.0) < 0.6);

  const miss = sweepKanaboHitbox(prevHilt, prevTip, curHilt, curTip, 7.5, 0.0, 0.65);
  assert.equal(miss.hit, false);

  // Fallback segment resolves cleanly in headless mode
  const seg = resolveDokkaebiKanaboSegment({ x: 0, z: 0, faceAng: 0 }, 0);
  assert.equal(seg.fromSocket, false);
  assert.ok(seg.tip.x > seg.hilt.x);
  assert.equal(isDokkaebiBoss({ bossGlbKey: 'dokkaebi_boss' }), true);
  assert.equal(isDokkaebiBoss({ bossGlbKey: 'gumiho_boss' }), false);
  assert.equal(resolveDokkaebiMoveKey({ branchKind: 'delayed_cleave' }), 'kanabo_delayed_crush');
});

test('v703: bossEngine 및 motion-editor.html이 도깨비 TAE와 실제 금쇄봉 소켓을 참조한다', () => {
  const engineSrc = fs.readFileSync(path.join(ROOT, 'v2/js/modules/bossEngine.js'), 'utf8');
  assert.match(engineSrc, /dokkaebiAttackTae\.js/);
  assert.match(engineSrc, /stepDokkaebiMeleeTae/);

  const editorSrc = fs.readFileSync(path.join(ROOT, 'v2/motion-editor.html'), 'utf8');
  assert.match(editorSrc, /dokkaebi_kanabo\.glb/);
  assert.match(editorSrc, /data-tab="tae"/);
  assert.match(editorSrc, /sampleDokkaebiTaeState/);
  assert.ok(DOKKAEBI_KANABO_LOCAL.tipY > DOKKAEBI_KANABO_LOCAL.hiltY);
});
