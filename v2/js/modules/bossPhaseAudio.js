/* v2/js/modules/bossPhaseAudio.js — v631 B5/B9: 보스 국면별 합성 저음 드론·북 레이어와 광폭화 저음 북.
   출력은 bgmGain(드론·북) / SFX 보이스(광폭화)를 지나므로 음소거·볼륨·덕킹 규칙을 그대로 따른다. */
export const PHASE_LAYER = Object.freeze({ droneP2: 0.042, droneP3: 0.075, beatP2: 0.72, beatP3: 0.46 });

export function createBossPhaseLayer(env) {
  let layer = null, next = 0, beat = 0;

  function ensure() {
    const c = env.ctx(), out = env.bgmGain();
    if (!c || !out) return null;
    if (layer) return layer;
    const g = c.createGain(); g.gain.value = 0.0001;
    const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 220; f.Q.value = 0.9;
    const o1 = c.createOscillator(); o1.type = 'sawtooth'; o1.frequency.value = 55;
    const o2 = c.createOscillator(); o2.type = 'sine'; o2.frequency.value = 55.6;
    const o3 = c.createOscillator(); o3.type = 'triangle'; o3.frequency.value = 82.4;
    const g3 = c.createGain(); g3.gain.value = 0.45;
    o1.connect(f); o2.connect(f); o3.connect(g3); g3.connect(f); f.connect(g); g.connect(out);
    o1.start(); o2.start(); o3.start();
    layer = { g: g };
    return layer;
  }

  function drumHit(t0, heavy, vol) {
    const out = env.bgmGain(); if (!out) return;
    env.tone(t0, heavy ? 58 : 84, heavy ? 0.42 : 0.22, vol, 'sine', out, heavy ? 30 : 46);
    env.noise(t0, heavy ? 0.12 : 0.06, 'lowpass', heavy ? 300 : 520, 0.8, vol * 0.45, out);
  }

  function update() {
    const c = env.ctx(); if (!c) return;
    const active = env.bgmOn() && !env.quiet() && env.bossMode();
    const ph = active ? env.bossPhase() : 1;
    const target = ph >= 3 ? PHASE_LAYER.droneP3 : (ph === 2 ? PHASE_LAYER.droneP2 : 0.0001);
    if (!layer && target <= 0.0001) return;
    const L = ensure(); if (!L) return;
    try { L.g.gain.setTargetAtTime(active ? target : 0.0001, c.currentTime, 0.8); } catch (e) { /* noop */ }
    if (!active || ph < 2) { next = 0; return; }
    const now = c.currentTime;
    if (!next || next < now - 0.5) next = now + 0.05;
    const interval = ph >= 3 ? PHASE_LAYER.beatP3 : PHASE_LAYER.beatP2;
    while (next < now + 0.12) {
      const b = beat++;
      if (ph >= 3 || (b % 2) === 0) drumHit(next, (b % 4) === 0 || ph >= 3, ph >= 3 ? 0.20 : 0.13);
      if (ph >= 3 && (b % 2) === 1) drumHit(next + interval * 0.5, false, 0.09);
      next += interval;
    }
  }

  function state() {
    return { phase: env.bossPhase(), active: !!(layer && env.bossMode() && env.bgmOn() && !env.quiet() && env.bossPhase() >= 2), gain: layer ? layer.g.gain.value : 0 };
  }

  return { update, state };
}

export function playEnrageDrum(env, stacks) {
  if (env.quiet()) return;
  const c = env.resume(); if (!c) return;
  const t0 = c.currentTime;
  const V = env.voice(1.2, 1.3); if (!V) return;
  const n = Math.max(1, Math.min(3, stacks | 0));
  env.tone(t0, 52, 0.7, 0.62, 'sine', V, 28);
  env.noise(t0, 0.16, 'lowpass', 260, 0.8, 0.30, V);
  env.tone(t0 + 0.34, 50, 0.6, 0.46, 'sine', V, 27);
  if (n >= 2) env.tone(t0 + 0.62, 48, 0.7, 0.50, 'sine', V, 26);
}
