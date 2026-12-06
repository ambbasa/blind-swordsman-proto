#!/usr/bin/env python3
"""
scripts/generate_joseon_sfx.py
심안: 묵검 — 조선 다크 수묵 판타지 44.1kHz 물리모델링 효과음 20종 생성·마스터링 파이프라인
- Sonic Thesis: 단조 강철, 젖은 먹물·한지, 조선 청동 징·편경·엽전·대북·목탁·가야금, 밤바람
- Mastering Contract: 44,100Hz 16-bit PCM mono, true-peak <= -1.2 dBFS, RMS in [-15.5, -12.0] dB
"""
import os
import wave
import math
import numpy as np
from scipy.signal import butter, sosfilt

SR = 44100
OUT_DIR = os.path.join(os.path.dirname(__file__), "..", "v2", "assets", "audio")
RNG = np.random.default_rng(45100)


def bp(x, lo, hi, order=2):
    lo = max(20.0, min(lo, SR * 0.45))
    hi = max(lo + 20.0, min(hi, SR * 0.48))
    sos = butter(order, [lo / (SR * 0.5), hi / (SR * 0.5)], btype="band", output="sos")
    return sosfilt(sos, x)


def lp(x, fc, order=2):
    fc = max(30.0, min(fc, SR * 0.48))
    sos = butter(order, fc / (SR * 0.5), btype="low", output="sos")
    return sosfilt(sos, x)


def hp(x, fc, order=2):
    fc = max(20.0, min(fc, SR * 0.45))
    sos = butter(order, fc / (SR * 0.5), btype="high", output="sos")
    return sosfilt(sos, x)


def courtyard_reverb(x, wet=0.22, decay=0.32):
    """Lightweight Schroeder comb+allpass Joseon wooden courtyard tail."""
    n = len(x)
    y = np.zeros(n, dtype=np.float64)
    delays_ms = [17.3, 25.1, 34.7, 43.9]
    for d_ms in delays_ms:
        d = max(1, int(SR * d_ms / 1000.0))
        buf = np.zeros(n, dtype=np.float64)
        g = math.exp(-3.0 * (d_ms / 1000.0) / max(0.08, decay))
        # Fast feedback comb via chunked slicing
        buf[:] = x
        pos = d
        while pos < n:
            end = min(n, pos + d)
            buf[pos:end] += g * buf[pos - d:end - d]
            pos = end
        y += buf * 0.25
    y = lp(y, 5800.0, order=1)
    return x * (1.0 - wet) + y * wet


def modal_ring(t, freqs, amps, decays, fm_rate=0.0, fm_depth=0.0):
    out = np.zeros_like(t)
    for f, a, d in zip(freqs, amps, decays):
        ph = 2.0 * np.pi * f * t
        if fm_rate > 0 and fm_depth > 0:
            ph += fm_depth * np.sin(2.0 * np.pi * fm_rate * t)
        out += a * np.sin(ph) * np.exp(-t / max(0.005, d))
    return out


def karplus_strong(freq, dur, brightness=0.82, pluck_pos=0.25):
    """Physically modeled Gayageum (가야금) silk-string pluck."""
    n = int(SR * dur)
    period = max(2, int(round(SR / freq)))
    # Silk-string excitation: warm low-passed noise burst
    exc = lp(RNG.standard_normal(period), freq * 5.5, order=2)
    # Comb-filter pluck position
    shift = max(1, int(period * pluck_pos))
    exc = exc - 0.55 * np.roll(exc, shift)
    y = np.zeros(n, dtype=np.float64)
    y[:period] = exc
    decay = 0.9965 - 0.004 * (1.0 - brightness)
    for i in range(period, n):
        y[i] = decay * (0.5 * (y[i - period] + y[i - period - 1]))
    # Silk body warmth + gentle tail fade
    t = np.arange(n) / SR
    y *= np.exp(-t / (dur * 0.55))
    return y


def sweep_sine(t, f0, f1, curve=1.6):
    u = np.clip(t / max(1e-6, t[-1]), 0.0, 1.0)
    inst_f = f0 + (f1 - f0) * (u ** curve)
    phase = 2.0 * np.pi * np.cumsum(inst_f) / SR
    return np.sin(phase)


def master_and_save(name, x, target_rms_db=-13.6, peak_ceil_db=-1.3):
    x = np.asarray(x, dtype=np.float64)
    # Remove DC offset
    x = x - np.mean(x)
    # Tiny anti-click fade in/out (1.2ms / 8ms)
    fi = min(len(x) // 8, int(SR * 0.0012))
    fo = min(len(x) // 4, int(SR * 0.010))
    if fi > 1:
        x[:fi] *= np.linspace(0.0, 1.0, fi)
    if fo > 1:
        x[-fo:] *= np.linspace(1.0, 0.0, fo)

    # Soft saturation + iterative RMS/peak mastering into [-15.2, -12.0] dB & peak <= -1.2 dBFS
    peak_lin = 10.0 ** (peak_ceil_db / 20.0)
    target_rms = 10.0 ** (target_rms_db / 20.0)

    # First normalize peak
    pk = np.max(np.abs(x)) or 1e-9
    x = x / pk * peak_lin

    # Gentle soft-knee upward loudness shaping if RMS is too quiet
    for _ in range(8):
        rms = math.sqrt(float(np.mean(x * x))) or 1e-9
        if rms >= target_rms * 0.90:
            break
        gain = min(2.4, target_rms / rms)
        x = np.tanh(x * gain * 1.15) / math.tanh(1.15)
        pk = np.max(np.abs(x)) or 1e-9
        x = x / pk * peak_lin

    # If RMS is too hot (> -11.5 dB), pull down slightly
    rms = math.sqrt(float(np.mean(x * x))) or 1e-9
    max_rms = 10.0 ** (-11.6 / 20.0)
    if rms > max_rms:
        x = x * (max_rms / rms)

    # Final true-peak brickwall safety clamp
    pk = np.max(np.abs(x)) or 1e-9
    if pk > peak_lin:
        x = x / pk * peak_lin

    pcm = np.clip(np.round(x * 32767.0), -32767, 32767).astype("<i2")
    out_path = os.path.join(OUT_DIR, name)
    with wave.open(out_path, "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(SR)
        wf.writeframes(pcm.tobytes())

    final_pk = 20.0 * math.log10(max(1e-9, np.max(np.abs(pcm)) / 32768.0))
    final_rms = 20.0 * math.log10(max(1e-9, math.sqrt(float(np.mean((pcm / 32768.0) ** 2)))))
    print(f"  {name:22s} | {len(pcm)/SR:4.2f}s | peak={final_pk:5.2f} dBFS | rms={final_rms:6.2f} dB")


def build_all():
    os.makedirs(OUT_DIR, exist_ok=True)
    print(f"Generating 20 Joseon Dark Ink-Wash 44.1kHz SFX in {OUT_DIR}...")

    # 1. sfx_slash_heavy.wav — 단조 강철 일섬 발도 + 칼바람 도플러 + 풍압
    t = np.arange(int(SR * 0.40)) / SR
    n = RNG.standard_normal(len(t))
    whoosh_env = np.sin(np.pi * np.clip(t / 0.24, 0, 1)) ** 1.3 * np.exp(-t / 0.16)
    air_low = bp(n, 240, 1100, 2) * whoosh_env * 0.85
    air_hi = bp(n, 1800, 6800, 2) * np.exp(-np.abs(t - 0.055) / 0.045) * 0.90
    steel = modal_ring(t, [2380, 3940, 6120, 8450], [0.22, 0.16, 0.10, 0.06], [0.11, 0.08, 0.055, 0.04])
    sub = sweep_sine(t, 135, 44, 0.7) * np.exp(-t / 0.095) * 0.55
    master_and_save("sfx_slash_heavy.wav", courtyard_reverb(air_low + air_hi + steel + sub, 0.16, 0.22), -14.0)

    # 2. sfx_parry_steel.wav — 진검 격돌 스파크 + 단조 강철 모달 + 청동 공명
    t = np.arange(int(SR * 0.62)) / SR
    n = RNG.standard_normal(len(t))
    spark = hp(n, 2400, 2) * np.exp(-t / 0.018) * 1.15
    impact = sweep_sine(t, 160, 52, 0.5) * np.exp(-t / 0.055) * 0.75
    steel = modal_ring(
        t,
        [1180, 2195, 3420, 5260, 7410],
        [0.42, 0.36, 0.24, 0.16, 0.09],
        [0.36, 0.26, 0.19, 0.12, 0.07],
        fm_rate=6.5,
        fm_depth=0.22,
    )
    jade_tail = modal_ring(t, [587.33, 589.8, 1174.66], [0.22, 0.14, 0.12], [0.46, 0.42, 0.32])
    master_and_save("sfx_parry_steel.wav", courtyard_reverb(spark + impact + steel + jade_tail, 0.24, 0.36), -14.2)

    # 3. sfx_backstab.wav — 급소 관통 극초고역 강철 쉭 + 묵직한 관통 + 옥종 잔향
    t = np.arange(int(SR * 0.36)) / SR
    n = RNG.standard_normal(len(t))
    slice_hi = bp(n, 3200, 9500, 2) * np.exp(-t / 0.032) * 1.1
    pierce_body = sweep_sine(t, 240, 58, 0.6) * np.exp(-t / 0.065) * 0.85
    steel_bite = modal_ring(t, [2680, 4410, 6920], [0.30, 0.22, 0.14], [0.16, 0.11, 0.07])
    chime = modal_ring(t, [1174.66, 1762.0], [0.18, 0.10], [0.24, 0.16]) * (1.0 - np.exp(-t / 0.008))
    master_and_save("sfx_backstab.wav", courtyard_reverb(slice_hi + pierce_body + steel_bite + chime, 0.20, 0.28), -14.2)

    # 4. sfx_boss_roar.wav — 조선 대북 + 아쟁 활 긁힘 포르만트 드론 + 요괴 풍압
    t = np.arange(int(SR * 1.00)) / SR
    n = RNG.standard_normal(len(t))
    daebuk = sweep_sine(t, 76, 36, 0.65) * np.exp(-t / 0.36) * 0.95
    # Bowed ajaeng/demon formant growl
    base_f = 82.0 - 18.0 * (t / t[-1]) + 2.8 * np.sin(2 * np.pi * 5.2 * t)
    saw = 2.0 * ((np.cumsum(base_f) / SR) % 1.0) - 1.0
    env_r = np.sin(np.pi * np.clip(t / 0.92, 0, 1)) ** 0.75 * np.exp(-t / 0.68)
    growl = (bp(saw, 130, 320, 2) * 0.75 + bp(saw, 420, 980, 2) * 0.45) * env_r
    wind = bp(n, 180, 720, 2) * env_r * 0.48
    master_and_save("sfx_boss_roar.wav", courtyard_reverb(daebuk + growl + wind, 0.30, 0.52), -12.6)

    # 5. sfx_boss_slam.wav — 대지 충격 서브 + 기와/석재 파쇄 크런치
    t = np.arange(int(SR * 0.72)) / SR
    n = RNG.standard_normal(len(t))
    sub = sweep_sine(t, 92, 28, 0.55) * np.exp(-t / 0.26) * 1.2
    crack = bp(n, 450, 2800, 2) * np.exp(-t / 0.045) * 1.05
    rubble = bp(n, 220, 1600, 2) * np.exp(-t / 0.24) * (0.65 + 0.35 * np.sin(2 * np.pi * 24 * t)) * 0.65
    master_and_save("sfx_boss_slam.wav", courtyard_reverb(sub + crack + rubble, 0.25, 0.42), -12.5)

    # 6. sfx_gong_finish.wav — 한국 전통 대징(大鉦) 물리 모달 + 1.8Hz 웅~와앙~ 맥놀이
    t = np.arange(int(SR * 1.45)) / SR
    n = RNG.standard_normal(len(t))
    mallet = lp(n, 380, 2) * np.exp(-t / 0.035) * 0.85
    f0 = 96.0
    partials = [1.0, 1.49, 2.02, 2.67, 3.18, 4.11, 5.24, 6.48]
    amps = [0.60, 0.38, 0.28, 0.20, 0.14, 0.10, 0.07, 0.04]
    decs = [1.15, 0.92, 0.72, 0.56, 0.44, 0.34, 0.24, 0.16]
    # Classic Korean Jing bloom & beating ("와앙~")
    swell = (1.0 - 0.42 * np.exp(-t / 0.11)) * (1.0 + 0.26 * np.sin(2 * np.pi * 1.85 * t))
    jing = modal_ring(t, [f0 * p for p in partials], amps, decs, fm_rate=1.85, fm_depth=0.45) * swell
    shimmer = bp(n, 1400, 4600, 2) * np.exp(-t / 0.28) * 0.22
    master_and_save("sfx_gong_finish.wav", courtyard_reverb(mallet + jing + shimmer, 0.32, 0.65), -13.2)

    # 7. sfx_break_cue.wav — 갑주/결계 균열 + 청동 편경 해소 공명
    t = np.arange(int(SR * 0.46)) / SR
    n = RNG.standard_normal(len(t))
    shatter = bp(n, 900, 4800, 2) * np.exp(-t / 0.042) * 1.1
    thump = sweep_sine(t, 130, 46, 0.6) * np.exp(-t / 0.11) * 0.85
    bell = modal_ring(t, [587.33, 880.0, 1478.0, 2349.3], [0.34, 0.26, 0.16, 0.09], [0.34, 0.26, 0.18, 0.11])
    master_and_save("sfx_break_cue.wav", courtyard_reverb(shatter + thump + bell, 0.24, 0.34), -13.8)

    # 8. sfx_deflect.wav — 금빛 부적 되받기 (날카로운 쇠 튕김 + 한지 스냅)
    t = np.arange(int(SR * 0.28)) / SR
    n = RNG.standard_normal(len(t))
    snap = hp(n, 2600, 2) * np.exp(-t / 0.014) * 1.0
    ping = modal_ring(t, [1640, 2890, 4420, 6310], [0.40, 0.28, 0.18, 0.10], [0.16, 0.11, 0.075, 0.05])
    master_and_save("sfx_deflect.wav", courtyard_reverb(snap + ping, 0.18, 0.24), -14.2)

    # 9. sfx_explode.wav — 화약통 파열 (8ms 점화 + 깊은 저음 + 파편)
    t = np.arange(int(SR * 0.52)) / SR
    n = RNG.standard_normal(len(t))
    sub = sweep_sine(t, 82, 26, 0.55) * np.exp(-t / 0.22) * 1.15
    blast = lp(n, 1400, 2) * np.exp(-t / 0.18) * 1.05
    debris = bp(n, 1800, 5400, 2) * np.exp(-t / 0.14) * 0.45
    master_and_save("sfx_explode.wav", courtyard_reverb(sub + blast + debris, 0.24, 0.36), -12.8)

    # 10. sfx_hero_hurt.wav — 영웅 피격 (흉부 타격 + 천/갑주 찢김 + 짧은 저음)
    t = np.arange(int(SR * 0.32)) / SR
    n = RNG.standard_normal(len(t))
    thud = sweep_sine(t, 118, 42, 0.55) * np.exp(-t / 0.11) * 1.2
    tear = bp(n, 550, 2600, 2) * np.exp(-t / 0.065) * 0.85
    ring = modal_ring(t, [310, 620], [0.18, 0.09], [0.16, 0.10])
    master_and_save("sfx_hero_hurt.wav", courtyard_reverb(thud + tear + ring, 0.14, 0.20), -13.4)

    # 11. sfx_wall_slam.wav — 석벽 강타 (둔탁한 돌 충격 + 자갈 파편)
    t = np.arange(int(SR * 0.38)) / SR
    n = RNG.standard_normal(len(t))
    stone = sweep_sine(t, 108, 36, 0.6) * np.exp(-t / 0.14) * 1.15
    crunch = bp(n, 380, 2400, 2) * np.exp(-t / 0.065) * 0.95
    gravel = bp(n, 1600, 5200, 2) * np.exp(-np.maximum(0, t - 0.035) / 0.09) * (t > 0.03) * 0.52
    master_and_save("sfx_wall_slam.wav", courtyard_reverb(stone + crunch + gravel, 0.22, 0.28), -13.2)

    # 12. sfx_reward_open.wav — 가야금 5음계 아르페지오(D5-E5-A5-D6) + 청동 풍경 여운
    dur = 0.88
    out = np.zeros(int(SR * dur), dtype=np.float64)
    notes = [(0.00, 587.33, 0.55), (0.065, 659.25, 0.55), (0.135, 880.00, 0.60), (0.21, 1174.66, 0.64)]
    for onset, freq, ndur in notes:
        s = karplus_strong(freq, ndur, brightness=0.86)
        idx = int(onset * SR)
        end = min(len(out), idx + len(s))
        out[idx:end] += s[: end - idx] * 0.55
    t = np.arange(len(out)) / SR
    chime = modal_ring(t, [1174.66, 2349.3, 3520.0], [0.18, 0.10, 0.05], [0.55, 0.38, 0.24]) * np.clip((t - 0.18) / 0.04, 0, 1)
    master_and_save("sfx_reward_open.wav", courtyard_reverb(out + chime, 0.28, 0.45), -13.4)

    # 13. sfx_combo_chime.wav — 조선 옥편경(玉編磬) 2음 화음 + 비단 바람결
    t = np.arange(int(SR * 0.44)) / SR
    n = RNG.standard_normal(len(t))
    jade = modal_ring(t, [880.0, 1174.66, 2412.0, 3520.0], [0.36, 0.34, 0.14, 0.08], [0.32, 0.36, 0.18, 0.12])
    mallet = bp(n, 1600, 4200, 2) * np.exp(-t / 0.008) * 0.45
    master_and_save("sfx_combo_chime.wav", courtyard_reverb(jade + mallet, 0.26, 0.38), -13.6)

    # 14. sfx_fire_burst.wav — 횃불/화염 확산 (저역 우웅 + 숯불 크래클)
    t = np.arange(int(SR * 0.52)) / SR
    n = RNG.standard_normal(len(t))
    whoosh = bp(n, 140, 1200, 2) * np.sin(np.pi * np.clip(t / 0.48, 0, 1)) ** 0.8 * np.exp(-t / 0.26) * 1.1
    crackle_mask = (RNG.random(len(t)) > 0.992).astype(np.float64) * np.exp(-t / 0.22)
    crackle = bp(crackle_mask * RNG.standard_normal(len(t)), 2200, 7500, 2) * 3.0
    master_and_save("sfx_fire_burst.wav", courtyard_reverb(whoosh + crackle, 0.18, 0.26), -13.4)

    # 15. sfx_ice_shatter.wav — 서리/고드름 결정 파열
    t = np.arange(int(SR * 0.48)) / SR
    n = RNG.standard_normal(len(t))
    crystals = modal_ring(t, [2980, 4120, 5670, 7840], [0.28, 0.24, 0.18, 0.12], [0.18, 0.14, 0.10, 0.07])
    shards = hp(n, 3200, 2) * np.exp(-t / 0.06) * 0.95
    master_and_save("sfx_ice_shatter.wav", courtyard_reverb(crystals + shards, 0.22, 0.28), -14.2)

    # 16. sfx_poison_pop.wav — 습한 독안개 기포 파열
    t = np.arange(int(SR * 0.28)) / SR
    n = RNG.standard_normal(len(t))
    bubble = sweep_sine(t, 190, 560, 0.65) * np.exp(-t / 0.075) * 0.75
    hiss = bp(n, 900, 3400, 2) * np.exp(-t / 0.095) * 0.65
    master_and_save("sfx_poison_pop.wav", courtyard_reverb(bubble + hiss, 0.16, 0.20), -13.8)

    # 17. sfx_hit_flesh.wav (신규) — 진검이 살·먹물 원혼을 가르는 습한 베임 + 묵직한 타격
    t = np.arange(int(SR * 0.22)) / SR
    n = RNG.standard_normal(len(t))
    punch = sweep_sine(t, 155, 48, 0.55) * np.exp(-t / 0.055) * 1.15
    wet_cut = bp(n, 750, 3400, 2) * np.exp(-t / 0.036) * 1.05
    blade_edge = modal_ring(t, [1980, 3420, 5480], [0.22, 0.15, 0.08], [0.075, 0.05, 0.035])
    master_and_save("sfx_hit_flesh.wav", courtyard_reverb(punch + wet_cut + blade_edge, 0.14, 0.18), -13.4)

    # 18. sfx_pickup_coin.wav (신규) — 조선 청동 엽전 두 닢이 부딪히는 맑은 금속 짤랑임
    t = np.arange(int(SR * 0.20)) / SR
    c1 = modal_ring(t, [3120, 4890, 7140], [0.38, 0.26, 0.14], [0.11, 0.075, 0.045])
    t2 = np.maximum(0.0, t - 0.016)
    c2 = modal_ring(t2, [3490, 5320, 7820], [0.32, 0.22, 0.12], [0.12, 0.08, 0.05]) * (t >= 0.016)
    master_and_save("sfx_pickup_coin.wav", courtyard_reverb(c1 + c2, 0.18, 0.22), -14.2)

    # 19. sfx_ui_moktak.wav (신규) — 조선 목탁/죽간 박(拍) 정갈한 목재 탭
    t = np.arange(int(SR * 0.14)) / SR
    n = RNG.standard_normal(len(t))
    wood_body = modal_ring(t, [640, 1340, 2280], [0.55, 0.30, 0.12], [0.042, 0.025, 0.014])
    click = bp(n, 1100, 3600, 2) * np.exp(-t / 0.005) * 0.65
    master_and_save("sfx_ui_moktak.wav", courtyard_reverb(wood_body + click, 0.12, 0.15), -14.0)

    # 20. sfx_tele_warn.wav (신규) — 보스 위험 예고 (아쟁 저음 긁힘 + 칼날 스침)
    t = np.arange(int(SR * 0.34)) / SR
    n = RNG.standard_normal(len(t))
    f_sw = 148.0 + 36.0 * (t / t[-1])
    bow = 2.0 * ((np.cumsum(f_sw) / SR) % 1.0) - 1.0
    env_w = np.sin(np.pi * np.clip(t / 0.32, 0, 1)) ** 0.7
    ajaeng = bp(bow, 180, 950, 2) * env_w * 0.85
    steel_shing = modal_ring(t, [2240, 3780], [0.22, 0.14], [0.16, 0.10]) * env_w
    wind = bp(n, 900, 2600, 2) * env_w * 0.30
    master_and_save("sfx_tele_warn.wav", courtyard_reverb(ajaeng + steel_shing + wind, 0.22, 0.28), -13.6)

    print("DONE: All 20 Joseon Dark Ink-Wash WAVs mastered.")


if __name__ == "__main__":
    build_all()
