/* Original Web Audio synthesis for 심안 v2.
 * No third-party samples. See docs/SOUND.md.
 * v0.39: 소리가 나가는 길을 공용 오디오 버스(audiobus.js)로 옮겼다 — 보이스 슬롯·토큰버킷·
 *        밀도 덕킹·방 초기반사·소프트니 리미터. 합성 자체(방울·베기·타격·대금)는 그대로다. */
import { createAudioBus } from './audiobus.js';
import { clamp01 } from './modules/mathUtil.js?v=v631';
import { devWarn } from './modules/combatJuice.js?v=v631';
import { createBossPhaseLayer, playEnrageDrum } from './modules/bossPhaseAudio.js?v=v631';
export function createAudio() {
  let ctx = null, master = null, bgmGain = null, bgmDuckGain = null, bgmFilter = null, sfxGain = null, bus = null;
  let bgmOn = false, bossMode = false, lobbyMode = false, bgmAct = 1, bossPhase = 1, timer = 0, nextBeat = 0, beatI = 0, melodyI = 0;
  const bgmBuffers = new Map();
  const bgmLoading = new Set();
  let curBgmKey = null, curBgmSrc = null, curBgmNode = null, bgmDuckFactor = 1.0;
  let tensionStyleTier = 0, tensionHpRatio = 1.0, tensionHeartbeatT = 0, tensionPercT = 0, groggyDuckUntil = 0;
  let muted = true, quiet = true;
  let busInfo = null;
  /* 한국 전통 계면조/평조 5음계 (D4 E4 F4 G4 A4 C5 D5 E5 F5 G5 A5) */
  const PENTA = [293.66, 329.63, 349.23, 392.00, 440.00, 523.25, 587.33, 659.25];
  const JING_PARTIALS = [1, 1.49, 2.02, 2.67, 3.18, 4.11, 5.24];
  const JING_GAINS = [0.22, 0.12, 0.09, 0.06, 0.045, 0.03, 0.02];
  /* Shaman's rattle (무당방울): a few shakes, each a cluster of tiny brass bells clinking a few ms apart.
     The cluster's centre pitch differs per shape so the ear can tell them apart. */
  const BELL = { shakes: [0, 0.15, 0.31], shakeGain: [1, 0.72, 0.48], bellsPerShake: 6, spreadSec: 0.045,
    ratios: [1, 2.42, 3.93], gains: [1, 0.45, 0.2], decay: [0.22, 0.12, 0.07], peak: 0.06, pitchSpread: 0.35,
    clink: 0.035, reverbSec: 1.4, reverbMix: 0.28 };
  const BELL_PITCH = { hline: 2600, vline: 2950, vee: 3350, bolt: 3800 };

  const samples = new Map();
  async function loadSample(context, name, subDir) {
    try {
      const folder = subDir || 'ink-edition';
      const response = await fetch(new URL('../assets/' + folder + '/' + name + '.wav?v=v631', import.meta.url));
      if (response.ok) samples.set(name, await context.decodeAudioData(await response.arrayBuffer()));
    } catch { /* The synth voice remains available offline. */ }
  }
  async function loadBgmTrack(context, key) {
    if (!context || bgmBuffers.has(key) || bgmLoading.has(key)) return;
    bgmLoading.add(key);
    try {
      const response = await fetch(new URL('../assets/audio/' + key + '.mp3?v=v631', import.meta.url));
      if (response.ok) {
        const buf = await context.decodeAudioData(await response.arrayBuffer());
        bgmBuffers.set(key, buf);
        if (bgmOn && !quiet && desiredBgmKey() === key) switchBgmTrack(key);
      }
    } catch { /* Fallback to procedural synth BGM when offline. */ }
    finally { bgmLoading.delete(key); }
  }
  function desiredBgmKey() {
    return bossMode ? 'bgm_boss' : (lobbyMode ? 'bgm_lobby' : 'bgm_battle');
  }
  function bgmRateFor(key) {
    const styleLift = (key === 'bgm_lobby') ? 0 : Math.min(0.06, tensionStyleTier * 0.015);
    if (key === 'bgm_boss') return (bossPhase >= 3 ? 1.08 : (bossPhase === 2 ? 1.04 : 1.0)) + styleLift;
    if (key === 'bgm_battle') return (actBgm ? (0.96 + (bgmAct - 1) * 0.025) : 1.0) + styleLift;
    return 1.0;
  }
  function stopBgmNode(fadeSec) {
    if (!curBgmSrc || !curBgmNode || !ctx) { curBgmSrc = null; curBgmNode = null; curBgmKey = null; return; }
    const oldSrc = curBgmSrc, oldGain = curBgmNode;
    curBgmSrc = null; curBgmNode = null; curBgmKey = null;
    const t0 = ctx.currentTime;
    const f = Math.max(0.05, fadeSec || 0.8);
    try {
      oldGain.gain.cancelScheduledValues(t0);
      oldGain.gain.setValueAtTime(Math.max(0.0001, oldGain.gain.value), t0);
      oldGain.gain.linearRampToValueAtTime(0.0001, t0 + f);
      oldSrc.stop(t0 + f + 0.05);
      oldSrc.onended = () => { try { oldSrc.disconnect(); oldGain.disconnect(); } catch (e) { devWarn('[audio] bgm disconnect', e); } };
    } catch (e) { devWarn('[audio] stopBgmNode', e); }
  }
  function switchBgmTrack(key) {
    if (!ctx || !bgmDuckGain || !bgmOn || quiet) return false;
    const buf = bgmBuffers.get(key);
    if (!buf) { loadBgmTrack(ctx, key); return false; }
    if (curBgmKey === key && curBgmSrc) {
      try { curBgmSrc.playbackRate.setTargetAtTime(bgmRateFor(key), ctx.currentTime, 0.2); } catch (e) { devWarn('[audio] bgm playbackRate', e); }
      return true;
    }
    stopBgmNode(0.8);
    const src = ctx.createBufferSource();
    const g = ctx.createGain();
    src.buffer = buf;
    src.loop = true;
    src.playbackRate.value = bgmRateFor(key);
    const t0 = ctx.currentTime;
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(key === 'bgm_lobby' ? 0.55 : 0.72, t0 + 0.8);
    src.connect(g);
    g.connect(bgmDuckGain);
    src.start(t0);
    curBgmSrc = src; curBgmNode = g; curBgmKey = key;
    return true;
  }
  let userBgmVol = 1.0, userSfxVol = 1.0;
  function setBgmVol(v) {
    userBgmVol = Math.max(0, Math.min(1, Number(v)));
    if (bgmGain && ctx) bgmGain.gain.setTargetAtTime(0.26 * userBgmVol, ctx.currentTime, 0.04);
  }
  function setSfxVol(v) {
    userSfxVol = Math.max(0, Math.min(1, Number(v)));
    if (sfxGain && ctx) sfxGain.gain.setTargetAtTime(0.9 * userSfxVol, ctx.currentTime, 0.04);
  }
  function setBgmDuck(factor) {
    bgmDuckFactor = Math.max(0.1, Math.min(1.0, Number(factor == null ? 1.0 : factor)));
    if (!ctx || !bgmDuckGain) return;
    const t0 = ctx.currentTime;
    try {
      bgmDuckGain.gain.cancelScheduledValues(t0);
      bgmDuckGain.gain.setValueAtTime(bgmDuckGain.gain.value, t0);
      bgmDuckGain.gain.linearRampToValueAtTime(bgmDuckFactor, t0 + 0.25);
    } catch (e) { devWarn('[audio] setBgmDuck', e); }
  }
  const _lastSampleAt = Object.create(null);
  let _activeSfxVoices = 0;
  const MAX_SFX_VOICES = 12;
  function sample(name, dest, time, rate, volume) {
    const buffer = samples.get(name);
    if (!buffer) return false;
    /* v405: 동일 SFX 32ms 스로틀 + 동시 보이스 12개 상한 — 다중 처치 시 스피커 클리핑 방지 */
    const nowT = typeof time === 'number' ? time : (ctx ? ctx.currentTime : 0);
    const prevT = _lastSampleAt[name];
    if (prevT != null && (nowT - prevT) >= 0 && (nowT - prevT) < 0.024) return false;
    if (_activeSfxVoices >= MAX_SFX_VOICES && name !== 'sfx_combo_chime') return false;
    _lastSampleAt[name] = nowT;
    _activeSfxVoices++;
    const source = ctx.createBufferSource(), gain = ctx.createGain();
    source.buffer = buffer;
    const vary = (name === 'silk' || name === 'wood' || name === 'blade' || (name.indexOf('sfx_') === 0 && name !== 'sfx_combo_chime'));
    const pJitter = vary ? (0.97 + Math.random() * 0.06) : 1.0;
    const vJitter = vary ? (0.96 + Math.random() * 0.08) : 1.0;
    source.playbackRate.value = Math.max(0.25, rate * pJitter);
    gain.gain.value = volume * vJitter;
    source.connect(gain); gain.connect(dest);
    source.onended = () => { _activeSfxVoices = Math.max(0, _activeSfxVoices - 1); source.disconnect(); gain.disconnect(); };
    source.start(time);
    return true;
  }
  function ac() {
    if (ctx) return ctx;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    for (const name of ['silk', 'wood', 'blade']) loadSample(ctx, name, 'ink-edition');
    for (const sfx of ['sfx_slash_heavy', 'sfx_parry_steel', 'sfx_backstab', 'sfx_boss_roar', 'sfx_gong_finish', 'sfx_ice_shatter', 'sfx_fire_burst', 'sfx_boss_slam', 'sfx_hero_hurt', 'sfx_reward_open', 'sfx_poison_pop', 'sfx_break_cue', 'sfx_deflect', 'sfx_explode', 'sfx_wall_slam', 'sfx_combo_chime', 'sfx_hit_flesh', 'sfx_pickup_coin', 'sfx_ui_moktak', 'sfx_tele_warn', 'sfx_slash_1', 'sfx_slash_2', 'sfx_slash_3_finisher', 'sfx_hit_flesh_2', 'sfx_hit_crit', 'sfx_kill_normal', 'sfx_kill_boss']) loadSample(ctx, sfx, 'audio');
    /* 버스가 마스터·리미터·방을 모두 들고 있다. master 는 버스의 마스터 게인 별칭. */
    bus = createAudioBus(ctx, { maxVoices: 8, rate: 30, burst: 9, duck: 0.25, room: 0.6, wet: 0.07 });
    busInfo = bus;
    master = bus.master;
    master.gain.value = muted ? 0 : 0.85;
    sfxGain = ctx.createGain();
    sfxGain.gain.value = 0.9;
    sfxGain.connect(bus.input);
    bgmGain = ctx.createGain();
    bgmGain.gain.value = 0.26;
    bgmGain.connect(bus.input);
    bgmFilter = ctx.createBiquadFilter();
    bgmFilter.type = 'lowpass';
    bgmFilter.frequency.value = 18000;
    bgmFilter.Q.value = 0.85;
    bgmFilter.connect(bgmGain);
    bgmDuckGain = ctx.createGain();
    bgmDuckGain.gain.value = bgmDuckFactor;
    bgmDuckGain.connect(bgmFilter);
    return ctx;
  }

  /* 한 소리 = 보이스 슬롯 하나. 상한·레이트리밋·밀도 덕킹을 모두 여기서 통과한다. */
  const _sfxLast = {};
  function sfxCool(key, minSec) {
    const now = ctx ? ctx.currentTime : (Date.now() / 1000);
    if (_sfxLast[key] != null && (now - _sfxLast[key]) < minSec) return false;
    _sfxLast[key] = now;
    return true;
  }
  function voice(level, dur, priority) {
    if (!bus) return sfxGain;
    return bus.voice(level == null ? 0.8 : level, ctx.currentTime, dur || 0.25, priority);
  }

  function resume() {
    const c = ac();
    if (c && c.state === 'suspended') c.resume().catch(function (e) { devWarn('[audio] resume', e); });
    return c;
  }

  function suspend() {
    if (ctx && ctx.state === 'running') {
      try { ctx.suspend().catch(function (e) { devWarn('[audio] suspend', e); }); } catch (e) { devWarn('[audio] suspend sync', e); }
    }
  }

  function setQuiet(mute, noDelay) {
    muted = !!mute;
    quiet = !!mute || !!noDelay;
    if (bus) bus.setMuted(muted, 0.85); else if (master) master.gain.value = muted ? 0 : 0.85;
    if (quiet && bgmOn) stopBgm();
  }

  function env(g, t0, a, d, peak) {
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t0 + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + a + d);
  }

  let _cachedNoiseCtx = null;
  let _cachedNoiseBuf = null;
  function noiseBuf(dur) {
    const c = ac();
    const needDur = Math.max(2.0, dur || 0.05);
    if (_cachedNoiseCtx === c && _cachedNoiseBuf && _cachedNoiseBuf.duration >= needDur) {
      return _cachedNoiseBuf;
    }
    const n = Math.max(1, Math.floor((c.sampleRate * needDur) | 0));
    const b = c.createBuffer(1, n, c.sampleRate);
    const d = b.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    _cachedNoiseCtx = c;
    _cachedNoiseBuf = b;
    return b;
  }

  function noise(t0, dur, type, freq, q, gain, dest) {
    const c = ac();
    const src = c.createBufferSource();
    const buf = noiseBuf(Math.max(dur, 0.05));
    src.buffer = buf;
    const maxOff = Math.max(0, buf.duration - (dur + 0.04));
    const off = maxOff > 0 ? Math.random() * maxOff : 0;
    const f = c.createBiquadFilter();
    f.type = type || 'highpass';
    f.frequency.setValueAtTime(freq, t0);
    f.Q.value = q || 0.7;
    const g = c.createGain();
    env(g, t0, 0.008, dur, gain);
    src.connect(f); f.connect(g); g.connect(dest || sfxGain);
    src.start(t0, off, dur + 0.02);
  }

  function tone(t0, freq, dur, peak, type, dest, slide) {
    const c = ac();
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = type || 'sine';
    o.frequency.setValueAtTime(freq, t0);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(40, slide), t0 + dur);
    env(g, t0, 0.01, dur, peak);
    o.connect(g); g.connect(dest || sfxGain);
    o.start(t0); o.stop(t0 + dur + 0.03);
  }

  let lastPans = [];
  /* 혼령 징후: 고음 띠리링 제거 -> 건조한 목탁 단타 + 방향 패닝 (shape별 미세 음높이 구분) */
  const SHAPE_RATE = { hline: 0.86, vline: 0.96, vee: 1.06, bolt: 1.16 };
  function bell(pan, shape, vol) {
    if (quiet || !sfxCool('bell', 0.08)) return;
    const c = resume(); if (!c) return;
    const t0 = c.currentTime + 0.004;
    const V = voice(0.62, 0.18); if (!V) return;
    const out = c.createGain();
    out.gain.value = Math.min(1.3, vol == null ? 0.85 : Math.max(0, vol));
    if (c.createStereoPanner) {
      const panN = c.createStereoPanner();
      panN.pan.setValueAtTime(pan == null ? 0 : Math.max(-1, Math.min(1, pan)), t0);
      out.connect(panN); panN.connect(V);
    } else {
      out.connect(V);
    }
    const r = SHAPE_RATE[shape] || 0.98;
    if (sample('sfx_ui_moktak', out, t0, r, 0.52)) return;
    noise(t0, 0.03, 'bandpass', 1200 * r, 1.8, 0.09, out);
  }
  function setLastPans(list) { lastPans = (list || []).slice(); }
  /* 회수된 혼령: 짧은 목탁 반향 1회 */
  function bellCut(pan, shape) {
    if (quiet || !sfxCool('bellCut', 0.07)) return;
    const c = resume(); if (!c) return;
    const t0 = c.currentTime + 0.003;
    const V = voice(0.55, 0.14); if (!V) return;
    const out = c.createGain();
    out.gain.value = 0.72;
    if (c.createStereoPanner) {
      const p = c.createStereoPanner();
      p.pan.setValueAtTime(pan == null ? 0 : Math.max(-1, Math.min(1, pan)), t0);
      out.connect(p); p.connect(V);
    } else out.connect(V);
    const r = (SHAPE_RATE[shape] || 1.0) * 1.12;
    if (sample('sfx_ui_moktak', out, t0, r, 0.42)) return;
    noise(t0, 0.025, 'bandpass', 1400, 1.6, 0.07, out);
  }
  /* 허공 베기 / 칼 스침: 건조한 바람·쇠 마찰 (고음 사인파 제거) */
  function whiff(high) {
    if (quiet || !sfxCool('whiff', 0.07)) return;
    const c = resume(); if (!c) return;
    const t0 = c.currentTime;
    const V = voice(high ? 0.55 : 0.62, 0.18); if (!V) return;
    if (high && sample('sfx_deflect', V, t0, 0.92, 0.34)) return;
    if (!high && sample('sfx_slash_heavy', V, t0, 1.18, 0.30)) return;
    noise(t0, 0.08, 'bandpass', high ? 2200 : 880, 1.0, 0.12, V);
  }
  /* 엽전·구슬 수집: 상승 띠리리링 완전 제거 -> 단발 건조한 툭(1회, 조용하고 찰지게) */
  function pickup(n) {
    if (quiet || !sfxCool('pickup', 0.065)) return;
    const c = resume(); if (!c) return;
    const t0 = c.currentTime;
    const V = voice(0.46, 0.12); if (!V) return;
    const r = 0.92 + Math.random() * 0.14 + Math.min(0.10, ((n || 1) - 1) * 0.02);
    if (sample('sfx_pickup_coin', V, t0, r, 0.46)) return;
    noise(t0, 0.02, 'bandpass', 1400, 1.8, 0.06, V);
  }
  function drum() {
    if (quiet || !sfxCool('drum', 0.095)) return;
    const c = resume(); if (!c) return;
    const t0 = c.currentTime, V = voice(0.95, 0.36); if (!V) return;
    sample('sfx_boss_slam', V, t0, 0.62 + Math.random() * 0.06, 0.36);
    tone(t0, 96, 0.28, 0.44, 'sine', V, 38); tone(t0, 185, 0.065, 0.20, 'triangle', V, 76);
    noise(t0, 0.075, 'lowpass', 360, 0.8, 0.24, V);
  }
  let _slashAlt = 0;
  function slash(lenRatio, combo, step) {
    if (quiet) return;
    const c = resume(); if (!c) return;
    const t0 = c.currentTime;
    const s = step === 3 ? 3 : (step === 2 ? 2 : 1);
    const isFin = (s === 3);
    let name, dur;
    if (isFin) { name = 'sfx_slash_3_finisher'; dur = 0.76; }
    else if (s === 2) { name = 'sfx_slash_2'; dur = 0.72; }
    else { name = (_slashAlt++ & 1) ? 'sfx_slash_heavy' : 'sfx_slash_1'; dur = 0.56; }
    const V = voice(isFin ? 1.14 : 0.98, dur, true); if (!V) return;
    const stepShift = isFin ? 1.8 : (s === 2 ? 0.85 : 0);
    const cShift = Math.min(8, Math.max(0, combo || 0)) * 0.22 + stepShift;
    const lenNorm = lenRatio == null ? 0.55 : clamp01(lenRatio);
    const rate = Math.max(0.84, Math.min(1.26, Math.pow(2, (lenNorm * 1.4 + cShift - 0.6) / 12)));
    if (sample(name, V, t0, isFin ? rate * 0.92 : rate, isFin ? 0.95 : 0.85)) return;
    const windFreq = (1350 + lenNorm * 950) * (isFin ? 0.88 : (s === 2 ? 1.12 : 1.0));
    noise(t0, isFin ? 0.14 : 0.10, 'bandpass', windFreq, 1.35, isFin ? 0.18 : 0.13, V);
    noise(t0 + 0.008, 0.11, 'highpass', 1900 * rate, 0.85, 0.22, V);
    tone(t0, (isFin ? 156 : 195) * rate, 0.11, isFin ? 0.12 : 0.08, 'sine', V, isFin ? 62 : 85);
  }

  const _HIT_RR = [0.95, 1.04, 0.98, 1.07];
  let _hitRrIdx = 0;
  let _hitAlt = 0;
  function hit(perfect, combo, material) {
    const step = arguments[3];
    if (quiet || !sfxCool('hit', 0.030)) return;
    const c = resume(); if (!c) return;
    const t0 = c.currentTime;
    const s = (step === 1 || step === 2 || step === 3) ? step : (((combo | 0) % 3) + 1);
    const isFin = (s === 3);
    const crit = !!(perfect || isFin);
    const V = voice(crit ? 1.12 : 0.96, crit ? 0.85 : 1.1, true); if (!V) return;
    const comboCap = Math.min(12, Math.max(0, (combo | 0) || 0));
    const rr = _HIT_RR[_hitRrIdx];
    _hitRrIdx = (_hitRrIdx + 1) & 3;
    const stepPitch = s === 2 ? 1.10 : (isFin ? 0.90 : 1.0);
    const pitchMul = (0.94 + comboCap * 0.016) * rr * stepPitch;
    const name = crit ? 'sfx_hit_crit' : ((_hitAlt++ & 1) ? 'sfx_hit_flesh_2' : 'sfx_hit_flesh');
    if (sample(name, V, t0, (perfect ? 1.04 : 0.96) * pitchMul, crit ? 0.95 : 0.85)) {
      if (material === 'stone') sample('sfx_ice_shatter', V, t0 + 0.004, 0.72 * rr, 0.18);
      else if (material === 'metal') sample('sfx_deflect', V, t0 + 0.004, 1.12 * rr, 0.18);
      tone(t0, (isFin ? 78 : (s === 2 ? 96 : 108)) * rr, isFin ? 0.17 : 0.12, isFin ? 0.22 : 0.15, 'sine', V, isFin ? 34 : (s === 2 ? 46 : 54));
      return;
    }
    const subStart = isFin ? 78 : (s === 2 ? 96 : 108);
    const subEnd = isFin ? 34 : (s === 2 ? 46 : 54);
    tone(t0, subStart * rr, isFin ? 0.17 : 0.12, isFin ? 0.24 : 0.16, 'sine', V, subEnd);
    tone(t0 + 0.004, (isFin ? 1420 : (s === 2 ? 1860 : 1620)) * pitchMul, isFin ? 0.11 : 0.075, isFin ? 0.075 : 0.05, 'triangle', V, 820 * pitchMul);
    noise(t0, isFin ? 0.11 : 0.08, 'lowpass', (isFin ? 1150 : 950) * pitchMul, 0.70, isFin ? 0.22 : 0.17, V);
  }

  function killInk(isBoss, combo) {
    if (quiet || !sfxCool('killInk', 0.065)) return;
    const c = resume(); if (!c) return;
    const t0 = c.currentTime;
    const dur = isBoss ? 0.44 : 0.30;
    const V = voice(isBoss ? 1.2 : 1.0, isBoss ? 1.3 : 0.9, true); if (!V) return;
    if (sample(isBoss ? 'sfx_kill_boss' : 'sfx_kill_normal', V, t0, 1.0, isBoss ? 1.0 : 0.9)) return;
    const cMul = 1.0 + Math.min(8, Math.max(0, combo || 0)) * 0.015;
    tone(t0, (isBoss ? 86 : 114) * cMul, dur * 0.82, isBoss ? 0.28 : 0.18, 'sine', V, isBoss ? 32 : 46);
    noise(t0 + 0.014, dur, 'lowpass', isBoss ? 480 : 380, 0.9, isBoss ? 0.24 : 0.17, V);
    noise(t0 + 0.032, dur * 0.55, 'bandpass', 1240 * cMul, 1.6, 0.065, V);
  }

  let _combatIntensity = 0;
  function setCombatIntensity(level) {
    const v = Math.max(0, Math.min(1, Number(level) || 0));
    if (Math.abs(v - _combatIntensity) < 0.04) return;
    _combatIntensity = v;
    if (curBgmSrc && curBgmSrc.playbackRate && ctx && curBgmKey) {
      const baseRate = bgmRateFor(curBgmKey);
      try { curBgmSrc.playbackRate.setTargetAtTime(baseRate * (1 + v * 0.04), ctx.currentTime, 0.35); } catch (e) { devWarn('[audio] intensity rate', e); }
    }
  }

  /* [F1] 배후 일격: 날카로운 금속 고음 치명타 + 맑은 공명 */
  function backstab() {
    if (quiet || !sfxCool('backstab', 0.09)) return;
    const c = resume(); if (!c) return;
    const t0 = c.currentTime;
    const V = voice(0.95, 0.55, true); if (!V) return;
    if (sample('sfx_backstab', V, t0, 1.0, 0.58)) return;
    tone(t0, 1680, 0.11, 0.13, 'triangle', V, 2520);
    tone(t0 + 0.01, 2940, 0.16, 0.085, 'sine', V, 2240);
    tone(t0 + 0.02, 4120, 0.12, 0.045, 'sine', V, 3600);
    noise(t0, 0.045, 'highpass', 3600, 1.4, 0.12, V);
  }

  /* [F2] 벽면 격돌: 묵직한 저음 바위 충격음 + 파편 균열 노이즈 */
  function wallSlam() {
    if (quiet) return;
    const c = resume(); if (!c) return;
    const t0 = c.currentTime;
    const V = voice(1.0, 0.34); if (!V) return;
    if (sample('sfx_wall_slam', V, t0, 0.96 + Math.random() * 0.08, 0.72)) return;
    tone(t0, 82, 0.26, 0.38, 'sine', V, 30);
    tone(t0, 148, 0.18, 0.20, 'triangle', V, 46);
    noise(t0, 0.16, 'lowpass', 620, 0.7, 0.28, V);
    noise(t0 + 0.025, 0.10, 'bandpass', 1450, 1.1, 0.12, V);
  }

  /* [F4] 보스 격파 Hades 시그니처 피니시: 서브베이스 드롭 -> 짧은 정적 -> 대종 공명 */
  function bossFinish() {
    if (quiet) return;
    const c = resume(); if (!c) return;
    const t0 = c.currentTime;
    const V = voice(1.0, 1.35); if (!V) return;
    if (sample('sfx_gong_finish', V, t0, 1.0, 0.78)) return;
    tone(t0, 96, 0.16, 0.44, 'sine', V, 26);
    noise(t0, 0.09, 'lowpass', 480, 0.8, 0.22, V);
    /* 0.12s 짧은 정적 뒤 대종 공명 */
    const tg = t0 + 0.13;
    tone(tg, 110, 1.15, 0.32, 'sine', V, 106);
    tone(tg, 220, 0.95, 0.18, 'triangle', V, 214);
    tone(tg + 0.01, 332, 0.78, 0.11, 'sine', V, 326);
    tone(tg + 0.02, 587, 0.62, 0.065, 'sine', V, 578);
    noise(tg, 0.14, 'bandpass', 920, 1.6, 0.10, V);
  }


  /* v334 Phase 2-3: 빙결 결정화 · 4색 예고 차징 · UI 클릭 · 보상 오픈 SFX */

  /* v342 Phase 8: 콤보 마일스톤 편경 화음 · 연쇄 킬 북+징 공명 · 보스 페이즈 전환 빌드업 */
  function comboMilestone(combo) {
    if (quiet) return;
    const c = resume(); if (!c) return;
    const t0 = c.currentTime;
    const V = voice(0.92, 0.48); if (!V) return;
    const tier = combo >= 100 ? 3 : (combo >= 50 ? 2 : (combo >= 25 ? 1 : 0));
    const rate = Math.pow(2, tier * 1.5 / 12);
    if (sample('sfx_combo_chime', V, t0, rate, 0.72)) return;
    tone(t0, 880 * rate, 0.24, 0.068, 'sine', V);
  }
  function multiKill(count) {
    if (quiet) return;
    const c = resume(); if (!c) return;
    const t0 = c.currentTime;
    const heavy = (count || 3) >= 5;
    const V = voice(heavy ? 1.12 : 0.96, 0.56); if (!V) return;
    const ok = sample('sfx_hit_flesh', V, t0, heavy ? 0.78 : 0.88, 0.74);
    if (heavy) sample('sfx_gong_finish', V, t0 + 0.02, 1.18, 0.36);
    if (ok) return;
    tone(t0, heavy ? 68 : 82, 0.30, 0.28, 'sine', V, 32);
  }
  function phaseShift(phase) {
    if (quiet) return;
    const c = resume(); if (!c) return;
    const t0 = c.currentTime;
    const V = voice(1.15, 1.1); if (!V) return;
    const ok1 = sample('sfx_boss_slam', V, t0, phase >= 3 ? 0.88 : 0.96, 0.62);
    const ok2 = sample('sfx_gong_finish', V, t0 + 0.16, phase >= 3 ? 0.86 : 0.98, 0.72);
    if (ok1 || ok2) return;
    tone(t0, 76, 0.25, 0.28, 'sine', V, 36);
  }

  function iceFreeze() {
    if (quiet || !sfxCool('iceFreeze', 0.11)) return;
    const c = resume(); if (!c) return;
    const t0 = c.currentTime;
    const V = voice(0.95, 0.34); if (!V) return;
    if (sample('sfx_ice_shatter', V, t0, 0.96 + Math.random() * 0.10, 0.72)) return;
    tone(t0, 2180, 0.14, 0.08, 'triangle', V, 1480);
    tone(t0 + 0.015, 3260, 0.12, 0.055, 'sine', V, 2640);
    tone(t0 + 0.032, 4180, 0.09, 0.038, 'sine', V, 3520);
    noise(t0, 0.075, 'highpass', 3400, 1.4, 0.16, V);
  }
  function teleCue(kind) {
    if (quiet) return;
    const c = resume(); if (!c) return;
    const t0 = c.currentTime;
    const V = voice(0.85, 0.36); if (!V) return;
    if (kind === 'parry' && sample('sfx_deflect', V, t0, 1.08, 0.58)) return;
    if ((kind === 'soak' || kind === 'safe') && sample('sfx_combo_chime', V, t0, kind === 'safe' ? 1.12 : 0.90, 0.52)) return;
    if (sample('sfx_tele_warn', V, t0, 0.98, 0.66)) return;
    noise(t0, 0.11, 'bandpass', 680, 1.6, 0.12, V);
  }
  function uiClick(heavy) {
    if (quiet) return;
    const c = resume(); if (!c) return;
    const t0 = c.currentTime;
    const V = voice(heavy ? 0.85 : 0.68, 0.16); if (!V) return;
    if (sample('sfx_ui_moktak', V, t0, heavy ? 0.84 : 1.06, heavy ? 0.70 : 0.52)) return;
    tone(t0, heavy ? 620 : 940, 0.05, 0.05, 'triangle', V, heavy ? 380 : 680);
  }
  function rewardOpen() {
    if (quiet) return;
    const c = resume(); if (!c) return;
    const t0 = c.currentTime;
    const V = voice(0.95, 0.52); if (!V) return;
    if (sample('sfx_reward_open', V, t0, 1.0, 0.74)) return;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    for (let i = 0; i < notes.length; i++) {
      tone(t0 + i * 0.055, notes[i], 0.22, 0.065, 'sine', V, notes[i] * 1.005);
    }
  }

  function deflect() {
    if (quiet) return;
    const c = resume(); if (!c) return;
    const v = voice(0.85, 0.18); if (!v) return;
    const t = c.currentTime;
    if (sample('sfx_deflect', v, t, 0.96 + Math.random() * 0.10, 0.95)) return;
    tone(t, 1420, 0.12, 0.12, 'triangle', v, 860);
    tone(t, 2680, 0.10, 0.06, 'sine', v, 2120);
    noise(t, 0.04, 'highpass', 3000, 1.1, 0.11, v);
  }
  function breakCue() {
    if (quiet || !sfxCool('breakCue', 0.085)) return;
    const c = resume(); if (!c) return;
    const v = voice(1.0, 0.45); if (!v) return;
    const t = c.currentTime;
    if (sample('sfx_break_cue', v, t, 0.96 + Math.random() * 0.08, 0.72)) return;
    tone(t, 118, 0.20, 0.24, 'sine', v, 52);
    noise(t, 0.09, 'bandpass', 1250, 0.75, 0.24, v);
    tone(t + 0.03, 587, 0.28, 0.12, 'triangle', v, 392);
    tone(t + 0.06, 880, 0.26, 0.08, 'sine', v, 659);
  }
  function explode() {
    if (quiet) return;
    const c = resume(); if (!c) return;
    const t0 = c.currentTime;
    const V = voice(1.0, 0.44); if (!V) return;
    if (sample('sfx_explode', V, t0, 0.95 + Math.random() * 0.10, 0.76)) return;
    tone(t0, 68, 0.36, 0.40, 'sine', V, 28);
    tone(t0, 136, 0.24, 0.16, 'triangle', V, 46);
    noise(t0, 0.30, 'lowpass', 720, 0.55, 0.28, V);
    noise(t0 + 0.02, 0.20, 'bandpass', 1500, 1.2, 0.13, V);
  }

  /* 칼집 패링: 44.1kHz 진검 격돌(sfx_parry_steel) */
  function parry() {
    if (quiet) return;
    const c = resume(); if (!c) return;
    const t0 = c.currentTime;
    const V = voice(1.0, 0.78, true); if (!V) return;
    if (sample('sfx_parry_steel', V, t0, 0.98 + Math.random() * 0.06, 0.95)) return;
    tone(t0, 115, 0.10, 0.20, 'sine', V, 58);
    noise(t0, 0.055, 'highpass', 2800, 1.1, 0.18, V);
  }

  /* 저스트 패링(완벽 막기): 예리한 진검 격돌 + 맑은 옥편경 공명 */
  function justParry() {
    if (quiet) return;
    const c = resume(); if (!c) return;
    const t0 = c.currentTime;
    const V = voice(1.1, 0.85, true); if (!V) return;
    const ok1 = sample('sfx_parry_steel', V, t0, 1.06, 0.95);
    const ok2 = sample('sfx_combo_chime', V, t0 + 0.014, 0.92, 0.35);
    if (ok1 || ok2) return;
    tone(t0, 96, 0.16, 0.28, 'sine', V, 40);
    tone(t0 + 0.015, 587.33, 0.65, 0.14, 'sine', V, 584.5);
  }

  /* 한국 대징(大鉦): 물리 모달 합성 WAV(sfx_gong_finish) */
  function gong() {
    if (quiet) return;
    const c = resume(); if (!c) return;
    const t0 = c.currentTime;
    const V = voice(1.0, 1.55); if (!V) return;
    if (sample('sfx_gong_finish', V, t0, 0.98 + Math.random() * 0.04, 0.74)) return;
    const f0 = 146.83;
    for (let i = 0; i < JING_PARTIALS.length; i++) {
      tone(t0, f0 * JING_PARTIALS[i], 1.6 - i * 0.16, JING_GAINS[i], 'sine', V, f0 * JING_PARTIALS[i] * 0.985);
    }
  }

  function charge(dur) {
    if (quiet) return;
    const c = resume(); if (!c) return;
    const d = Math.max(0.25, Math.min(3.5, dur || 1.2));
    const t0 = c.currentTime;
    const V = voice(0.8, d + 0.25); if (!V) return;
    const lp = c.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(360, t0);
    lp.frequency.exponentialRampToValueAtTime(2400, t0 + d * 0.85);
    lp.Q.value = 1.2;
    lp.connect(V);
    const rate = Math.max(0.55, Math.min(1.08, 0.86 / Math.sqrt(d)));
    sample('sfx_tele_warn', lp, t0, rate, 0.64);
    sample('sfx_boss_roar', lp, t0 + Math.min(0.16, d * 0.14), 0.66, 0.30);
  }

  /* v0.50 보스 전용 국악 사운드 5종 */
  function kkwaeng(t0, vol, dest) {
    const out = dest || bgmGain;
    if (!out) return;
    const k = vol == null ? 1 : vol;
    [880, 1340, 2120, 3190].forEach(function (f, i) {
      tone(t0, f, 0.18 - i * 0.025, (0.045 * k) / (i * 0.5 + 1), i === 0 ? 'triangle' : 'sine', out, f * 0.97);
    });
    noise(t0, 0.04, 'bandpass', 3600, 1.6, 0.05 * k, out);
  }

  function bossSpawn() {
    if (quiet) return;
    const c = resume(); if (!c) return;
    const t0 = c.currentTime;
    const V = voice(1.05, 1.55); if (!V) return;
    const ok1 = sample('sfx_boss_roar', V, t0, 0.98, 0.78);
    const ok2 = sample('sfx_gong_finish', V, t0 + 0.06, 0.92, 0.64);
    if (ok1 || ok2) return;
    gong();
  }

  function fireBurst() {
    if (quiet || !sfxCool('fireBurst', 0.11)) return;
    const c = resume(); if (!c) return;
    const t0 = c.currentTime;
    const V = voice(0.95, 0.38); if (!V) return;
    if (sample('sfx_fire_burst', V, t0, 0.95 + Math.random() * 0.12, 0.70)) return;
    tone(t0, 110, 0.22, 0.24, 'sine', V, 42);
    noise(t0, 0.22, 'lowpass', 720, 0.7, 0.24, V);
  }
  function poisonPop() {
    if (quiet || !sfxCool('poisonPop', 0.11)) return;
    const c = resume(); if (!c) return;
    const t0 = c.currentTime;
    const V = voice(0.82, 0.26); if (!V) return;
    if (sample('sfx_poison_pop', V, t0, 0.94 + Math.random() * 0.14, 0.68)) return;
    tone(t0, 240, 0.14, 0.14, 'sine', V, 520);
    tone(t0 + 0.025, 420, 0.12, 0.08, 'triangle', V, 280);
    noise(t0, 0.14, 'bandpass', 1800, 1.8, 0.12, V);
  }
  function buffChant() {
    if (quiet || !sfxCool('buffChant', 0.28)) return;
    const c = resume(); if (!c) return;
    const t0 = c.currentTime;
    const V = voice(0.76, 0.38); if (!V) return;
    if (sample('sfx_combo_chime', V, t0, 0.86, 0.56)) return;
    tone(t0, 660, 0.22, 0.07, 'sine', V, 880);
  }
  function bossSlam() {
    if (quiet) return;
    const c = resume(); if (!c) return;
    const t0 = c.currentTime;
    const V = voice(1.05, 0.76); if (!V) return;
    if (sample('sfx_boss_slam', V, t0, 0.96 + Math.random() * 0.08, 0.84)) return;
    tone(t0, 64, 0.44, 0.42, 'sine', V, 24);
    noise(t0, 0.30, 'lowpass', 620, 0.55, 0.28, V);
  }
  function bossCharge() {
    if (quiet) return;
    const c = resume(); if (!c) return;
    const t0 = c.currentTime;
    const V = voice(0.95, 0.44); if (!V) return;
    const ok1 = sample('sfx_tele_warn', V, t0, 0.90, 0.52);
    const ok2 = sample('sfx_slash_heavy', V, t0 + 0.04, 0.78, 0.68);
    if (ok1 || ok2) return;
    noise(t0 + 0.02, 0.30, 'bandpass', 1450, 0.9, 0.22, V);
  }
  function bossVolley() {
    if (quiet) return;
    const c = resume(); if (!c) return;
    const t0 = c.currentTime;
    const V = voice(0.9, 0.38); if (!V) return;
    let played = false;
    for (let i = 0; i < 3; i++) {
      if (sample('sfx_deflect', V, t0 + i * 0.055, 1.18 + i * 0.08, 0.48)) played = true;
    }
    if (played) return;
    noise(t0, 0.07, 'highpass', 2400, 1.2, 0.12, V);
  }
  function bossBreak() {
    if (quiet) return;
    const c = resume(); if (!c) return;
    const t0 = c.currentTime;
    const V = voice(1.05, 1.35); if (!V) return;
    const ok1 = sample('sfx_break_cue', V, t0, 0.94, 0.82);
    const ok2 = sample('sfx_gong_finish', V, t0 + 0.06, 1.06, 0.62);
    if (ok1 || ok2) return;
    gong();
  }

  /* ---------- 풍성한 한국 전통 BGM 편성 (대북·장구·꽹과리·가야금·대금·아쟁 드론) ---------- */
  function buk(t0, heavy) {
    if (!bgmGain) return;
    tone(t0, heavy ? 68 : 92, heavy ? 0.24 : 0.12, heavy ? 0.30 : 0.14, 'sine', bgmGain, heavy ? 34 : 56);
    noise(t0, heavy ? 0.09 : 0.05, 'lowpass', heavy ? 380 : 680, 0.7, heavy ? 0.16 : 0.07, bgmGain);
  }

  function janggu(t0, accent) {
    if (!bgmGain) return;
    const k = accent ? 1.38 : 1.0;
    tone(t0, accent ? 104 : 92, 0.11, 0.11 * k, 'sine', bgmGain, 48);
    noise(t0, 0.048, 'bandpass', accent ? 2100 : 1680, 2.0, 0.085 * k, bgmGain);
    tone(t0, accent ? 255 : 210, 0.06, 0.06 * k, 'triangle', bgmGain, 128);
  }

  /* 가야금 산조 뜯기: 명주실 현 배음 + 미세 농현(vibrato) */
  function gayageum(t0, freq, dur, vol) {
    if (!bgmGain) return;
    const c = ac(); if (!c) return;
    const v = vol == null ? 0.095 : vol;
    const o1 = c.createOscillator(), o2 = c.createOscillator();
    const g = c.createGain(), f = c.createBiquadFilter();
    o1.type = 'triangle'; o2.type = 'sine';
    o1.frequency.setValueAtTime(freq, t0);
    o2.frequency.setValueAtTime(freq * 2.005, t0);
    /* 농현: 음이 울린 직후 자연스럽게 떨림 */
    const lfo = c.createOscillator(), lg = c.createGain();
    lfo.frequency.value = 4.6;
    lg.gain.setValueAtTime(0.0001, t0);
    lg.gain.linearRampToValueAtTime(freq * 0.011, t0 + Math.min(0.28, dur * 0.45));
    lfo.connect(lg); lg.connect(o1.frequency);
    f.type = 'lowpass';
    f.frequency.setValueAtTime(Math.min(4800, freq * 6.5), t0);
    f.frequency.exponentialRampToValueAtTime(Math.max(320, freq * 1.4), t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(v, t0 + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o1.connect(f); o2.connect(f); f.connect(g); g.connect(bgmGain);
    o1.start(t0); o1.stop(t0 + dur + 0.03);
    o2.start(t0); o2.stop(t0 + dur + 0.03);
    lfo.start(t0); lfo.stop(t0 + dur + 0.03);
  }

  /* 아쟁/거문고 저음 드론: 밤의 폐허와 보스전의 묵직한 바닥 울림 */
  function ajaengDrone(t0, freq, dur, vol) {
    if (!bgmGain) return;
    const c = ac(); if (!c) return;
    const o = c.createOscillator(), f = c.createBiquadFilter(), g = c.createGain();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(freq, t0);
    f.type = 'lowpass';
    f.frequency.setValueAtTime(freq * 2.4, t0);
    f.frequency.linearRampToValueAtTime(freq * 3.8, t0 + dur * 0.5);
    f.frequency.linearRampToValueAtTime(freq * 2.0, t0 + dur);
    f.Q.value = 1.6;
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(vol || 0.065, t0 + 0.25);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(f); f.connect(g); g.connect(bgmGain);
    o.start(t0); o.stop(t0 + dur + 0.04);
  }

  function daegeum(t0, freq, dur) {
    if (!bgmGain) return;
    const c = ac(); if (!c) return;
    const o = c.createOscillator(), o2 = c.createOscillator();
    const g = c.createGain(), g2 = c.createGain(), f = c.createBiquadFilter();
    o.type = 'sine'; o2.type = 'triangle';
    o.frequency.setValueAtTime(freq, t0);
    o2.frequency.setValueAtTime(freq * 2, t0);
    const lfo = c.createOscillator(), lg = c.createGain();
    lfo.frequency.value = 5.4;
    lg.gain.value = freq * 0.010;
    lfo.connect(lg); lg.connect(o.frequency);
    f.type = 'bandpass';
    f.frequency.value = freq * 1.45;
    f.Q.value = 2.1;
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(0.115, t0 + 0.07);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    g2.gain.value = 0.22;
    o.connect(f); o2.connect(g2); g2.connect(f); f.connect(g); g.connect(bgmGain);
    /* 대금 숨결(청 울림) */
    noise(t0, Math.min(0.12, dur * 0.25), 'bandpass', freq * 3.1, 1.8, 0.032, bgmGain);
    noise(t0, dur * 0.9, 'bandpass', freq * 2.2, 1.1, 0.024, bgmGain);
    o.start(t0); o.stop(t0 + dur + 0.03);
    o2.start(t0); o2.stop(t0 + dur + 0.03);
    lfo.start(t0); lfo.stop(t0 + dur + 0.03);
  }

  /* A/B 2악절 32스텝 계면조(D-F-G-A-C) 선율 + 가야금 반주 */
  const GY_SCALE = [0, 3, 5, 7, 10, 12, 15, 17, 19, 22]; /* D 계면조 반음 */
  const PHRASE_A = [3, 4, 5, 4, 3, 2, 0, 2, 3, 5, 6, 5, 4, 3, 2, 0];
  const PHRASE_B = [5, 6, 7, 6, 5, 4, 3, 4, 5, 3, 2, 3, 4, 2, 0, 0];
  const BOSS_ARP = [0, 3, 4, 5, 4, 3, 1, 0];
  /* v0.99 막(Act 1~4)별 국악 BGM 음계·템포·악기 변주 */
  const ACT_BGM = {
    1: { baseHz: 293.66, droneHz: 73.42, bpmMul: 1.00, chime: false, extraDrum: false }, /* 1막 D 계면조: 잔잔한 가야금·대금 */
    2: { baseHz: 329.63, droneHz: 82.41, bpmMul: 0.96, chime: true,  extraDrum: false }, /* 2막 E 청아조: 설산 대금·옥종 여운 */
    3: { baseHz: 277.18, droneHz: 69.30, bpmMul: 1.07, chime: false, extraDrum: true  }, /* 3막 C# 혈월조: 아쟁·장구 긴박 */
    4: { baseHz: 261.63, droneHz: 65.41, bpmMul: 1.11, chime: true,  extraDrum: true  }  /* 4막 C 나락조: 대북·징·웅장 드론 */
  };
  function actBgm() { return ACT_BGM[bgmAct] || ACT_BGM[1]; }

  function gyFreq(deg, oct) {
    const semi = GY_SCALE[((deg | 0) + GY_SCALE.length * 4) % GY_SCALE.length] + (oct || 0) * 12;
    return actBgm().baseHz * Math.pow(2, semi / 12);
  }

  function setBossMode(on) {
    const next = !!on;
    bossMode = next;
    if (!bossMode) bossPhase = 1;
    if (bgmOn && !quiet && ctx) switchBgmTrack(desiredBgmKey());
  }
  function setLobbyMode(on) {
    lobbyMode = !!on;
    if (bgmOn && !quiet && ctx) switchBgmTrack(desiredBgmKey());
  }
  function setAct(n) {
    bgmAct = Math.max(1, Math.min(4, (n | 0) || 1));
    const ACT_CUTOFF = [9500, 14500, 12000, 5200];
    if (bgmFilter && ctx) {
      try { bgmFilter.frequency.setTargetAtTime(ACT_CUTOFF[bgmAct - 1] || 9500, ctx.currentTime, 0.35); } catch (e) { devWarn('[audio] act filter', e); }
    }
    if (bgmOn && curBgmKey === 'bgm_battle' && curBgmSrc && ctx) {
      try { curBgmSrc.playbackRate.setTargetAtTime(bgmRateFor('bgm_battle'), ctx.currentTime, 0.25); } catch (e) { devWarn('[audio] battle rate', e); }
    }
  }
  function setBossPhase(p) {
    bossPhase = Math.max(1, Math.min(3, (p | 0) || 1));
    if (bgmOn && curBgmKey === 'bgm_boss' && curBgmSrc && ctx) {
      try { curBgmSrc.playbackRate.setTargetAtTime(bgmRateFor('bgm_boss'), ctx.currentTime, 0.25); } catch (e) { devWarn('[audio] boss rate', e); }
    }
  }

  function scheduleBeat(t0, i, bpm) {
    const per = 60 / (bpm || 100);
    const barBeat = i % 8;
    const isHeavy = (i % 4) === 0 || (i % 4) === 2;
    const ab = actBgm();

    /* 1) 저음 아쟁/거문고 드론 (8박마다 깊은 호흡, 3~4막·보스전 강화) */
    if (barBeat === 0) {
      const root = bossMode && ((i >> 3) % 2 === 1) ? ab.droneHz * 1.0595 : ab.droneHz;
      const dVol = bossMode ? (0.085 + (bossPhase - 1) * 0.015) : (bgmAct >= 3 ? 0.068 : 0.055);
      ajaengDrone(t0, root, per * 7.8, dVol);
      ajaengDrone(t0 + 0.03, root * 1.5, per * 7.2, dVol * 0.54);
    }

    /* 2) 타악: 막별 리듬 + 보스 페이즈(1/2/3)별 점층 강화 */
    buk(t0, (i % 4) === 0);
    if (bossMode) {
      if ((i % 2) === 1) buk(t0 + per * 0.5, bossPhase >= 3);
      janggu(t0 + per * 0.25, (i % 4) === 1);
      janggu(t0 + per * 0.75, (i % 4) === 3);
      if (bossPhase >= 2 && (i % 2) === 0) janggu(t0 + per * 0.5, true);
      if ((i % 4) === 0 || (i % 8) === 6 || (bossPhase >= 3 && (i % 4) === 2)) {
        kkwaeng(t0, (i % 8) === 0 ? 0.90 : 0.58, bgmGain);
      }
    } else {
      if ((i % 4) === 2 || (ab.extraDrum && (i % 4) === 3)) buk(t0 + 0.02, bgmAct === 4 && (i % 8) === 0);
      if (!isHeavy) janggu(t0, false);
      if ((i % 4) === 1 || (i % 4) === 3) janggu(t0 + per * 0.5, (i % 4) === 3);
      if (ab.chime && (i % 8) === 4 && bgmGain) {
        const cf = gyFreq(5, 1);
        tone(t0 + 0.02, cf, 0.75, 0.032, 'sine', bgmGain, cf * 0.996);
        tone(t0 + 0.024, cf * 2, 0.45, 0.014, 'sine', bgmGain);
      }
    }

    /* 3) 가야금 산조 반주 (매 박 부드러운 뜯기, 보스전엔 긴박한 8분음표 아르페지오) */
    if (bossMode) {
      const a0 = BOSS_ARP[i % BOSS_ARP.length];
      const a1 = BOSS_ARP[(i + 2) % BOSS_ARP.length];
      gayageum(t0, gyFreq(a0, 0), per * 0.85, 0.095);
      gayageum(t0 + per * 0.5, gyFreq(a1, 1), per * 0.65, 0.07);
    } else if (i % 2 === 0 || i % 4 === 3) {
      const phrase = ((i >> 4) % 2 === 0) ? PHRASE_A : PHRASE_B;
      const deg = phrase[(i >> 1) % phrase.length];
      gayageum(t0 + 0.01, gyFreq(deg, -1), per * 1.7, 0.085);
      if (i % 4 === 0) gayageum(t0 + per * 0.35, gyFreq(deg + 2, 0), per * 1.1, 0.055);
    }

    /* 4) 대금 선율 (2박마다 A/B 32스텝 서정/비장 선율) */
    if (i % 2 === 0) {
      const phrase = ((melodyI >> 4) % 2 === 0) ? PHRASE_A : PHRASE_B;
      const deg = phrase[melodyI % phrase.length];
      melodyI++;
      const f = gyFreq(deg, bossMode ? 1 : 0);
      if (i % 8 === 0 || !sample('silk', bgmGain, t0 + 0.02, f / 220, 0.36)) {
        daegeum(t0 + 0.02, f, per * (isHeavy ? 1.75 : 1.2));
      }
    }
  }

  function startBgm() {
    if (quiet) return;
    const c = resume(); if (!c) return;
    bgmOn = true;
    beatI = 0; melodyI = 0;
    nextBeat = c.currentTime + 0.05;
    switchBgmTrack(desiredBgmKey());
  }

  function stopBgm() {
    bgmOn = false;
    stopBgmNode(0.35);
  }

  const _aEnv = { ctx: () => ctx, bgmGain: () => bgmGain, bgmOn: () => bgmOn, quiet: () => quiet, bossMode: () => bossMode, bossPhase: () => bossPhase, resume: () => resume(), voice, tone, noise };
  const phaseLayer = createBossPhaseLayer(_aEnv);
  function enrageDrum(stacks) { playEnrageDrum(_aEnv, stacks); }
  function tick(bpm) {
    phaseLayer.update();
    if (!bgmOn || quiet) return;
    const c = ac(); if (!c) return;
    /* 실제 국악 MP3 트랙이 재생 중이면 단순 파형 합성 비트는 자동 대기(폴백 전용) */
    if (curBgmSrc && curBgmKey === desiredBgmKey()) return;
    const phaseMul = bossMode ? (bossPhase >= 3 ? 1.30 : (bossPhase === 2 ? 1.24 : 1.18)) : actBgm().bpmMul;
    bpm = (bpm || 100) * phaseMul;
    const per = 60 / bpm;
    const t = c.currentTime;
    /* schedule a little ahead */
    while (nextBeat < t + 0.12) {
      scheduleBeat(nextBeat, beatI, bpm);
      beatI++;
      nextBeat += per;
    }
  }

  /* ---------- 종이 소리 (v0.40 5단계, Papertrails audio/paper.js 응용) ----------
     샘플 없이 합성한다: 크래클 그레인(0.1~1.5ms 노이즈 버스트를 1~6kHz 카드 몸통 공명 3개에 통과)
     + 온셋 스냅 + 바람 같은 브러시 베드. 접힘은 짧고 밝게, 찢김은 길고 거칠게, 으깸은 낮게.
     버스의 보이스 슬롯·리미터·방을 그대로 지나므로 과밀해도 잡음 밭이 되지 않는다. */
  const CARD_RES = [1180, 2650, 4700];
  function crackle(t0, count, spread, peak, out) {
    const c = ac(); if (!c) return;
    for (let i = 0; i < count; i++) {
      const tb = t0 + Math.random() * spread;
      const dur = 0.004 + Math.random() * 0.016;
      const res = CARD_RES[i % CARD_RES.length] * (0.82 + Math.random() * 0.42);
      noise(tb, dur, 'bandpass', res, 1.8 + Math.random() * 2.2, peak * (0.5 + Math.random() * 0.8), out);
    }
  }
  function paperFold(strength) {
    if (quiet) return;
    const c = resume(); if (!c) return;
    const s = strength == null ? 0.7 : Math.max(0.05, Math.min(1.4, strength));
    const t0 = c.currentTime + 0.004;
    const envDur = 0.20 + 0.06 * s;
    const V = voice(0.45 + 0.4 * s, envDur + 0.06); if (!V) return;
    const hp = c.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(1250, t0);
    hp.Q.value = 0.7;
    const env = c.createGain();
    env.gain.setValueAtTime(0.001, t0);
    env.gain.linearRampToValueAtTime(1.0, t0 + 0.015);
    env.gain.exponentialRampToValueAtTime(0.001, t0 + envDur);
    hp.connect(env);
    env.connect(V);
    const playedSilk = sample('silk', hp, t0, 1.32 + 0.22 * s, 0.46 * s);
    sample('sfx_reward_open', hp, t0, 1.38 + 0.18 * s, (playedSilk ? 0.24 : 0.48) * s);
  }
  /** 종이를 찢을 때(항아리 파손): 길고 거친 노이즈 + 중간에 끊기는 리프. */
  function paperTear(strength) {
    if (quiet) return;
    const c = resume(); if (!c) return;
    const s = strength == null ? 0.8 : Math.max(0.05, Math.min(1.4, strength));
    const t0 = c.currentTime + 0.003;
    const V = voice(0.6 + 0.4 * s, 0.34); if (!V) return;
    for (let i = 0; i < 3; i++) {
      const tb = t0 + i * (0.05 + Math.random() * 0.04);
      noise(tb, 0.10 + Math.random() * 0.06, 'highpass', 1800 + Math.random() * 1400, 0.7, 0.10 * s, V);
    }
    crackle(t0, 8 + Math.round(8 * s), 0.22, 0.06 * s, V);
  }
  /** 종이를 으깰 때(묵항아리): 뭉툭한 저음 + 듬성한 크래클. */
  function paperCrush(strength) {
    if (quiet) return;
    const c = resume(); if (!c) return;
    const s = strength == null ? 0.9 : Math.max(0.05, Math.min(1.4, strength));
    const t0 = c.currentTime + 0.003;
    const V = voice(0.55 + 0.35 * s, 0.3); if (!V) return;
    tone(t0, 148, 0.14, 0.16 * s, 'triangle', V, 58); tone(t0 + 0.01, 920, 0.07, 0.06 * s, 'sine', V, 410);
    noise(t0, 0.15, 'bandpass', 1650, 1.1, 0.14 * s, V);
    crackle(t0 + 0.008, 8 + Math.round(7 * s), 0.22, 0.065 * s, V);
  }

  /* v430 어댑티브 오디오 RTPC: 기예 랭크 수직 타악 레이어링 + 저체력 로우패스/심박 펄스 + 그로기 0.3초 덕킹·서브베이스 드롭 */
  function playHeartbeat(t0, urgent) {
    if (!ctx || !sfxGain || quiet) return;
    const g = urgent ? 0.19 : 0.13;
    tone(t0, 64, 0.13, g * 1.1, 'sine', sfxGain, 36); noise(t0, 0.05, 'lowpass', 140, 0.9, g * 0.35, sfxGain);
    tone(t0 + 0.16, 54, 0.15, g * 0.82, 'sine', sfxGain, 30);
  }
  function setCombatTension(opts) {
    const o = opts || {};
    const nextTier = Math.max(0, Math.min(4, (o.styleTier | 0) || 0));
    const nextHp = Math.max(0, Math.min(1, o.hpRatio == null ? 1 : Number(o.hpRatio)));
    const dt = Math.max(0, Math.min(0.25, Number(o.dt || 0)));
    const tierChanged = nextTier !== tensionStyleTier;
    tensionStyleTier = nextTier;
    tensionHpRatio = nextHp;
    if (!ctx || quiet) return;
    const nowT = ctx.currentTime;
    /* 1) 저체력(<=25%) 로우패스 필터 스위프 — SFX 버스는 우회하므로 패링·예고음 100% 선명 유지 */
    if (bgmFilter && !(groggyDuckUntil > 0 && nowT < groggyDuckUntil)) {
      const targetHz = nextHp <= 0.25 ? (680 + (nextHp / 0.25) * 420) : 18000;
      try { bgmFilter.frequency.setTargetAtTime(targetHz, nowT, 0.24); } catch (e) { devWarn('[audio] tension filter', e); }
    }
    /* 2) 기예 랭크 템포 미세 상승 */
    if (tierChanged && curBgmSrc && curBgmKey && curBgmKey !== 'bgm_lobby') {
      try { curBgmSrc.playbackRate.setTargetAtTime(bgmRateFor(curBgmKey), nowT, 0.22); } catch (e) { devWarn('[audio] tension rate', e); }
    }
    /* 3) 그로기 덕킹 자동 복귀 */
    if (groggyDuckUntil > 0 && nowT >= groggyDuckUntil) {
      groggyDuckUntil = 0;
      setBgmDuck(1.0);
    }
    /* 4) 저체력 심장 박동 펄스 */
    if (bgmOn && !lobbyMode && nextHp > 0 && nextHp <= 0.25 && dt > 0) {
      tensionHeartbeatT += dt;
      const period = nextHp <= 0.12 ? 0.72 : 0.96;
      if (tensionHeartbeatT >= period) {
        tensionHeartbeatT = 0;
        playHeartbeat(nowT + 0.01, nextHp <= 0.12);
      }
    } else {
      tensionHeartbeatT = 0;
    }
    /* 5) 기예 수(3)·극(4) 유지 시 장구/꽹과리 수직 타악 액센트 레이어 */
    if (bgmOn && !lobbyMode && nextTier >= 3 && dt > 0) {
      tensionPercT += dt;
      const step = nextTier >= 4 ? 0.44 : 0.56;
      if (tensionPercT >= step) {
        tensionPercT = 0;
        janggu(nowT + 0.01, nextTier >= 4);
        if (nextTier >= 4 && bgmGain) kkwaeng(nowT + 0.015, 0.26, bgmGain);
      }
    } else {
      tensionPercT = 0;
    }
  }
  function audioLive() {
    return !quiet && !!ctx && ctx.state === 'running';
  }

  function bossFootstep(dist) {
    if (!audioLive() || !sfxGain) return false;
    if (!sfxCool('bossFootstep', 0.34)) return false;
    const d = Math.max(0, Number(dist) || 0);
    const att = Math.max(0.12, Math.min(1, 1 - (d - 3) / 16));
    const t0 = ctx.currentTime;
    const V = 0.55 * att;
    if (!sample('sfx_boss_slam', sfxGain, t0, 0.46, V)) {
      tone(t0, 62, 0.22, V * 0.6, 'sine', sfxGain, 34);
    }
    noise(t0, 0.16, 'lowpass', 240, 0.8, V * 0.5, sfxGain);
    return true;
  }

  function bossGlintTick() {
    if (!audioLive() || !sfxGain) return false;
    const t0 = ctx.currentTime;
    if (!sample('sfx_parry_steel', sfxGain, t0, 1.6, 0.16)) tone(t0, 2400, 0.07, 0.08, 'triangle', sfxGain, 1500);
    tone(t0, 180, 0.16, 0.10, 'sine', sfxGain, 120);
    return true;
  }

  function counterShatter() {
    if (!audioLive() || !sfxGain) return false;
    const t0 = ctx.currentTime;
    if (!sample('sfx_parry_steel', sfxGain, t0, 0.62, 0.9)) tone(t0, 1800, 0.12, 0.16, 'square', sfxGain, 600);
    if (!sample('sfx_boss_slam', sfxGain, t0, 0.7, 0.55)) tone(t0, 70, 0.26, 0.3, 'sine', sfxGain, 32);
    noise(t0, 0.2, 'bandpass', 1400, 1.2, 0.22, sfxGain);
    return true;
  }

  function bossSwingWind(rate) {
    if (!audioLive() || !sfxGain) return false;
    const t0 = ctx.currentTime;
    const r = Math.max(0.62, Math.min(0.72, Number(rate) || 0.67));
    if (!sample('sfx_slash_heavy', sfxGain, t0, r, 0.5)) noise(t0, 0.22, 'lowpass', 520, 0.7, 0.24, sfxGain);
    return true;
  }

  function triggerGroggyDrop() {
    if (!audioLive()) return;
    const c = ctx;
    const t0 = c.currentTime;
    if (bgmFilter) {
      try {
        bgmFilter.frequency.cancelScheduledValues(t0);
        bgmFilter.frequency.setTargetAtTime(520, t0, 0.03);
        bgmFilter.frequency.setTargetAtTime(9500, t0 + 0.35, 0.12);
      } catch (e) { devWarn('[audio] groggy lowpass', e); }
    }
    /* 0.36초 BGM 정적(Breath Mark) 덕킹 후 복귀 + 54Hz->28Hz 서브베이스 임팩트 드롭 */
    setBgmDuck(0.05);
    groggyDuckUntil = t0 + 0.36;
    if (sfxGain) {
      tone(t0, 56, 0.42, 0.36, 'sine', sfxGain, 26);
      tone(t0 + 0.02, 118, 0.26, 0.18, 'triangle', sfxGain, 48);
      tone(t0 + 0.04, 880, 0.32, 0.07, 'sine', sfxGain, 660);
    }
  }

  return {
    setQuiet: setQuiet,
    resume: resume,
    bell: bell,
    bellCut: bellCut,
    whiff: whiff,
    pickup: pickup,
    slash: slash,
    hit: hit,
    heavySweep: function () {
      if (quiet) return;
      const c = resume(); if (!c) return;
      const t0 = c.currentTime;
      const V = voice(0.96, 0.42); if (!V) return;
      if (sample('sfx_slash_heavy', V, t0, 0.74, 0.78)) return;
      noise(t0, 0.22, 'bandpass', 680, 1.4, 0.22, V);
    },
    heavySlam: function () {
      if (quiet) return;
      const c = resume(); if (!c) return;
      const t0 = c.currentTime;
      const V = voice(1.0, 0.68); if (!V) return;
      if (sample('sfx_boss_slam', V, t0, 0.94, 0.78)) return;
      tone(t0, 88, 0.28, 0.34, 'sine', V, 32);
    },
    iceFreeze: iceFreeze,
    fireBurst: fireBurst,
    poisonPop: poisonPop,
    buffChant: buffChant,
    teleCue: teleCue,
    uiClick: uiClick,
    rewardOpen: rewardOpen,
    comboMilestone: comboMilestone,
    comboChime: function (tier) { comboMilestone(tier >= 3 ? 100 : (tier === 2 ? 50 : (tier === 1 ? 25 : 10))); },
    multiKill: multiKill,
    phaseShift: phaseShift,
    deflect: deflect,
    breakCue: breakCue,
    explode: explode,
    parry: parry,
    justParry: justParry,
    drum: drum,
    enrageDrum: enrageDrum, bossPhaseLayerState: function () { return { phase: bossPhase, active: phaseLayer.state().active, gain: phaseLayer.state().gain }; },
    gong: gong,
    bossSpawn: bossSpawn,
    bossSlam: bossSlam,
    bossCharge: bossCharge,
    bossVolley: bossVolley,
    bossBreak: bossBreak,
    backstab: backstab,
    wallSlam: wallSlam,
    bossFinish: bossFinish,
    killInk: killInk,
    setBossMode: setBossMode,
    setLobbyMode: setLobbyMode,
    setBgmDuck: setBgmDuck, setCombatIntensity: setCombatIntensity,
    setBgmVol: setBgmVol,
    setSfxVol: setSfxVol,
    setAct: setAct,
    setBossPhase: setBossPhase,
    setCombatTension: setCombatTension,
    triggerGroggyDrop: triggerGroggyDrop,
    bossFootstep: bossFootstep,
    bossGlintTick: bossGlintTick,
    counterShatter: counterShatter,
    bossSwingWind: bossSwingWind,
    paperFold: paperFold,
    paperTear: paperTear,
    paperCrush: paperCrush,
    charge: charge,
    setLastPans: setLastPans,
    lastPans: function () { return lastPans.slice(); },
    startBgm: startBgm,
    stopBgm: stopBgm,
    resume: resume,
    suspend: suspend,
    tick: tick,
    info: function () {
      const b = busInfo ? busInfo.snapshot() : null;
      return {
        synth: true,
        bpm: bossMode ? 118 : 100,
        bossMode: bossMode,
        kinds: ['slash', 'hit', 'explode', 'bell', 'bellCut', 'whiff', 'pickup', 'drum', 'gong', 'justParry', 'bossSpawn', 'bossSlam', 'bossCharge', 'bossVolley', 'bossBreak', 'backstab', 'wallSlam', 'bossFinish', 'killInk', 'paperFold', 'paperTear', 'paperCrush', 'bgm-gayageum-daegeum-ajaeng-janggu'],
        muted: muted,
        bgmOn: bgmOn,
        source: 'original-webaudio',
        bus: b,
        lastPans: lastPans.slice()
      };
    }
  };
}
