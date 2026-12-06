#!/usr/bin/env python3
"""
scripts/generate_joseon_sfx.py (v452 Dark Visceral Joseon Foley Edition)
심안: 묵검 — 다크 수묵 무협 실전 폴리 효과음 20종 생성·마스터링 파이프라인
- 원칙(game-audio-director): 밝은 '띠리링' 고음 사인파·상승 아르페지오·톱니파 전자음 0%
- 질감: 단조 강철 마찰·격돌, 습한 살/갑주 베임, 건조한 고목/목탁·죽간, 묵직한 대북·장구채, 돌/기와 파쇄, 밤바람
- Mastering Contract: 44,100Hz 16-bit PCM mono, true-peak <= -1.2 dBFS, RMS in [-15.5, -12.0] dB
"""
import os
import wave
import math
import numpy as np
from scipy.signal import butter, sosfilt

SR = 44100
OUT_DIR = os.path.join(os.path.dirname(__file__), "..", "v2", "assets", "audio")
RNG = np.random.default_rng(45200)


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


def dark_room(x, wet=0.16, decay=0.22):
    """Short, dark, damped stone-and-timber courtyard reflection (no bright ringing)."""
    n = len(x)
    y = np.zeros(n, dtype=np.float64)
    for d_ms in (13.7, 21.3, 29.9):
        d = max(1, int(SR * d_ms / 1000.0))
        buf = x.copy()
        g = math.exp(-3.2 * (d_ms / 1000.0) / max(0.06, decay))
        pos = d
        while pos < n:
            end = min(n, pos + d)
            buf[pos:end] += g * buf[pos - d:end - d]
            pos = end
        y += buf * 0.33
    y = lp(y, 2600.0, order=2)
    return x * (1.0 - wet) + y * wet


def damped_modes(t, freqs, amps, decays):
    """Short, dry physical body resonance (wood/steel/bronze) without bell-like sustain."""
    out = np.zeros_like(t)
    for f, a, d in zip(freqs, amps, decays):
        out += a * np.sin(2.0 * np.pi * f * t) * np.exp(-t / max(0.004, d))
    return out


def sweep_sine(t, f0, f1, curve=0.65):
    u = np.clip(t / max(1e-6, t[-1]), 0.0, 1.0)
    inst_f = f0 + (f1 - f0) * (u ** curve)
    return np.sin(2.0 * np.pi * np.cumsum(inst_f) / SR)


def metallic_scrape(n, t, lo, hi, env):
    """Dry forged-steel friction texture (band-limited noise + subtle resonant grit, zero sine chime)."""
    raw = bp(n, lo, hi, 3)
    grit = bp(n * np.sign(bp(n, 40, 260, 1)), lo * 1.15, hi * 0.9, 2)
    return (raw * 0.72 + grit * 0.35) * env


def master_and_save(name, x, target_rms_db=-13.6, peak_ceil_db=-1.3):
    x = np.asarray(x, dtype=np.float64)
    x = x - np.mean(x)
    fi = min(len(x) // 8, int(SR * 0.0012))
    fo = min(len(x) // 4, int(SR * 0.012))
    if fi > 1:
        x[:fi] *= np.linspace(0.0, 1.0, fi)
    if fo > 1:
        x[-fo:] *= np.linspace(1.0, 0.0, fo)

    peak_lin = 10.0 ** (peak_ceil_db / 20.0)
    target_rms = 10.0 ** (target_rms_db / 20.0)

    pk = np.max(np.abs(x)) or 1e-9
    x = x / pk * peak_lin

    for _ in range(8):
        rms = math.sqrt(float(np.mean(x * x))) or 1e-9
        if rms >= target_rms * 0.90:
            break
        gain = min(2.4, target_rms / rms)
        x = np.tanh(x * gain * 1.15) / math.tanh(1.15)
        pk = np.max(np.abs(x)) or 1e-9
        x = x / pk * peak_lin

    rms = math.sqrt(float(np.mean(x * x))) or 1e-9
    max_rms = 10.0 ** (-11.6 / 20.0)
    if rms > max_rms:
        x = x * (max_rms / rms)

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
    print(f"Generating 20 Dark Visceral Joseon Foley 44.1kHz SFX in {OUT_DIR}...")

    # 1. sfx_slash_heavy.wav — 무겁고 날카로운 칼바람 + 강철 스침 (건조, 띠리링 0%)
    t = np.arange(int(SR * 0.32)) / SR
    n = RNG.standard_normal(len(t))
    whoosh_e = np.sin(np.pi * np.clip(t / 0.22, 0, 1)) ** 1.4 * np.exp(-t / 0.12)
    low_air = bp(n, 160, 720, 2) * whoosh_e * 1.1
    mid_cut = bp(n, 900, 3200, 2) * np.exp(-np.abs(t - 0.045) / 0.032) * 1.0
    edge = metallic_scrape(n, t, 2800, 6200, np.exp(-t / 0.045)) * 0.48
    sub = sweep_sine(t, 118, 40, 0.6) * np.exp(-t / 0.075) * 0.65
    master_and_save("sfx_slash_heavy.wav", dark_room(low_air + mid_cut + edge + sub, 0.12, 0.16), -13.6)

    # 2. sfx_hit_flesh.wav — 진검 살·갑주 절단 타격 (묵직한 펀치 + 습한 절단 + 짧은 쇠 마찰)
    t = np.arange(int(SR * 0.20)) / SR
    n = RNG.standard_normal(len(t))
    body = sweep_sine(t, 145, 42, 0.5) * np.exp(-t / 0.048) * 1.35
    flesh = bp(n, 380, 1850, 2) * np.exp(-t / 0.032) * 1.15
    slash_bite = bp(n, 2100, 4800, 2) * np.exp(-t / 0.018) * 0.65
    master_and_save("sfx_hit_flesh.wav", dark_room(body + flesh + slash_bite, 0.10, 0.14), -13.2)

    # 3. sfx_parry_steel.wav — 건조하고 날카로운 진검 격돌 (종 여운 0%, 순수 강철 충돌)
    t = np.arange(int(SR * 0.36)) / SR
    n = RNG.standard_normal(len(t))
    impact = sweep_sine(t, 175, 55, 0.5) * np.exp(-t / 0.042) * 0.90
    spark = hp(n, 2200, 2) * np.exp(-t / 0.016) * 1.25
    # Damped forged iron modes (non-harmonic, fast decay — reads as raw iron blade, NOT a bell)
    iron = damped_modes(t, [1420, 2315, 3680, 5190], [0.36, 0.30, 0.20, 0.12], [0.13, 0.095, 0.065, 0.04])
    scrape = metallic_scrape(n, t, 1800, 5400, np.exp(-t / 0.085)) * 0.55
    master_and_save("sfx_parry_steel.wav", dark_room(impact + spark + iron + scrape, 0.16, 0.20), -13.5)

    # 4. sfx_backstab.wav — 급소 관통 (옥종 제거: 깊은 살 관통 + 날카로운 강철 찢김)
    t = np.arange(int(SR * 0.28)) / SR
    n = RNG.standard_normal(len(t))
    pierce = sweep_sine(t, 210, 46, 0.5) * np.exp(-t / 0.058) * 1.25
    rip = bp(n, 900, 4200, 2) * np.exp(-t / 0.045) * 1.10
    bite = metallic_scrape(n, t, 3200, 7200, np.exp(-t / 0.030)) * 0.72
    master_and_save("sfx_backstab.wav", dark_room(pierce + rip + bite, 0.14, 0.18), -13.4)

    # 5. sfx_boss_roar.wav — 어두운 대북 + 깊은 바람/저역 진동 (톱니파 부저 완전 제거)
    t = np.arange(int(SR * 0.92)) / SR
    n = RNG.standard_normal(len(t))
    daebuk = sweep_sine(t, 72, 30, 0.55) * np.exp(-t / 0.34) * 1.35
    rumble_env = np.sin(np.pi * np.clip(t / 0.88, 0, 1)) ** 0.75 * np.exp(-t / 0.62)
    dark_wind = bp(n, 75, 290, 3) * rumble_env * 1.45
    breath_grit = bp(n, 320, 920, 2) * rumble_env * (0.65 + 0.35 * np.sin(2 * np.pi * 6.5 * t)) * 0.75
    master_and_save("sfx_boss_roar.wav", dark_room(daebuk + dark_wind + breath_grit, 0.24, 0.42), -12.4)

    # 6. sfx_boss_slam.wav — 대지 충격 + 석재/기와 파쇄
    t = np.arange(int(SR * 0.64)) / SR
    n = RNG.standard_normal(len(t))
    sub = sweep_sine(t, 88, 26, 0.5) * np.exp(-t / 0.24) * 1.40
    crack = bp(n, 360, 2200, 2) * np.exp(-t / 0.042) * 1.15
    debris = bp(n, 220, 1400, 2) * np.exp(-t / 0.20) * (0.65 + 0.35 * np.sin(2 * np.pi * 22 * t)) * 0.65
    master_and_save("sfx_boss_slam.wav", dark_room(sub + crack + debris, 0.20, 0.34), -12.6)

    # 7. sfx_gong_finish.wav — 묵직하고 어두운 조선 대북 + 낮은 청동 대징 (88Hz 저음 중심)
    t = np.arange(int(SR * 1.35)) / SR
    n = RNG.standard_normal(len(t))
    mallet = lp(n, 320, 2) * np.exp(-t / 0.04) * 1.1
    sub_hit = sweep_sine(t, 86, 36, 0.5) * np.exp(-t / 0.28) * 0.95
    f0 = 88.0
    swell = (1.0 - 0.38 * np.exp(-t / 0.12)) * (1.0 + 0.22 * np.sin(2 * np.pi * 1.6 * t))
    jing = damped_modes(
        t,
        [f0, f0 * 1.49, f0 * 2.02, f0 * 2.67, f0 * 3.18],
        [0.65, 0.38, 0.24, 0.14, 0.08],
        [1.05, 0.80, 0.58, 0.40, 0.26],
    ) * swell
    master_and_save("sfx_gong_finish.wav", dark_room(mallet + sub_hit + jing, 0.26, 0.55), -12.8)

    # 8. sfx_break_cue.wav — 갑주/결계 파쇄 (종소리 제거: 돌·뼈 부서짐 + 깊은 북 충격)
    t = np.arange(int(SR * 0.38)) / SR
    n = RNG.standard_normal(len(t))
    thump = sweep_sine(t, 125, 42, 0.55) * np.exp(-t / 0.11) * 1.25
    shatter = bp(n, 650, 3400, 2) * np.exp(-t / 0.048) * 1.20
    snap = bp(n, 1400, 4800, 2) * np.exp(-np.maximum(0, t - 0.022) / 0.032) * (t >= 0.022) * 0.85
    master_and_save("sfx_break_cue.wav", dark_room(thump + shatter + snap, 0.18, 0.26), -13.2)

    # 9. sfx_deflect.wav — 부적·투사체 튕겨내기 (건조한 쇠 튕김 + 바람, 고음 벨 제거)
    t = np.arange(int(SR * 0.22)) / SR
    n = RNG.standard_normal(len(t))
    snap = bp(n, 1800, 5600, 2) * np.exp(-t / 0.015) * 1.15
    iron = damped_modes(t, [1380, 2410, 3890], [0.32, 0.22, 0.12], [0.075, 0.05, 0.032])
    master_and_save("sfx_deflect.wav", dark_room(snap + iron, 0.14, 0.16), -13.8)

    # 10. sfx_explode.wav — 화약 파열
    t = np.arange(int(SR * 0.48)) / SR
    n = RNG.standard_normal(len(t))
    sub = sweep_sine(t, 78, 25, 0.5) * np.exp(-t / 0.21) * 1.35
    blast = lp(n, 1100, 2) * np.exp(-t / 0.16) * 1.15
    debris = bp(n, 1200, 3800, 2) * np.exp(-t / 0.12) * 0.45
    master_and_save("sfx_explode.wav", dark_room(sub + blast + debris, 0.20, 0.30), -12.6)

    # 11. sfx_hero_hurt.wav — 영웅 피격 (묵직한 둔탁함 + 갑주/천 찢김)
    t = np.arange(int(SR * 0.28)) / SR
    n = RNG.standard_normal(len(t))
    thud = sweep_sine(t, 110, 38, 0.5) * np.exp(-t / 0.095) * 1.40
    tear = bp(n, 420, 2100, 2) * np.exp(-t / 0.055) * 0.95
    master_and_save("sfx_hero_hurt.wav", dark_room(thud + tear, 0.12, 0.16), -13.0)

    # 12. sfx_wall_slam.wav — 석벽 강타
    t = np.arange(int(SR * 0.34)) / SR
    n = RNG.standard_normal(len(t))
    stone = sweep_sine(t, 102, 34, 0.55) * np.exp(-t / 0.13) * 1.30
    crunch = bp(n, 340, 2100, 2) * np.exp(-t / 0.060) * 1.05
    gravel = bp(n, 1200, 4200, 2) * np.exp(-np.maximum(0, t - 0.03) / 0.075) * (t >= 0.03) * 0.52
    master_and_save("sfx_wall_slam.wav", dark_room(stone + crunch + gravel, 0.18, 0.24), -13.0)

    # 13. sfx_reward_open.wav — 띠리링 아르페지오 완전 제거! 고목 궤짝 걸쇠(철컥) + 깊은 대북 단타
    t = np.arange(int(SR * 0.58)) / SR
    n = RNG.standard_normal(len(t))
    # Latch click at t=0
    latch = damped_modes(t, [420, 980], [0.45, 0.28], [0.028, 0.016]) + bp(n, 900, 2800, 2) * np.exp(-t / 0.012) * 0.75
    # Heavy wooden lid + solemn Daebuk thud at t=0.075s
    t2 = np.maximum(0.0, t - 0.075)
    m2 = (t >= 0.075).astype(np.float64)
    daebuk = sweep_sine(t2, 82, 38, 0.55) * np.exp(-t2 / 0.24) * m2 * 1.25
    wood_res = damped_modes(t2, [195, 340], [0.32, 0.16], [0.16, 0.09]) * m2
    master_and_save("sfx_reward_open.wav", dark_room(latch + daebuk + wood_res, 0.22, 0.34), -13.2)

    # 14. sfx_combo_chime.wav — 띠링 종소리 완전 제거! 장구/대북 채 테두리 '딱!' + 깊은 북울림
    t = np.arange(int(SR * 0.28)) / SR
    n = RNG.standard_normal(len(t))
    rim_crack = damped_modes(t, [520, 1180], [0.52, 0.28], [0.024, 0.014]) + bp(n, 900, 3200, 2) * np.exp(-t / 0.010) * 0.85
    drum_body = sweep_sine(t, 115, 48, 0.55) * np.exp(-t / 0.11) * 1.10
    master_and_save("sfx_combo_chime.wav", dark_room(rim_crack + drum_body, 0.16, 0.20), -13.4)

    # 15. sfx_fire_burst.wav — 화염 확산 (저역 우웅 + 숯불 크래클)
    t = np.arange(int(SR * 0.46)) / SR
    n = RNG.standard_normal(len(t))
    whoosh = bp(n, 120, 980, 2) * np.sin(np.pi * np.clip(t / 0.42, 0, 1)) ** 0.85 * np.exp(-t / 0.22) * 1.25
    crackle_m = (RNG.random(len(t)) > 0.992).astype(np.float64) * np.exp(-t / 0.18)
    crackle = bp(crackle_m * RNG.standard_normal(len(t)), 1800, 5800, 2) * 2.5
    master_and_save("sfx_fire_burst.wav", dark_room(whoosh + crackle, 0.14, 0.20), -13.4)

    # 16. sfx_ice_shatter.wav — 얼음/서리 파쇄 (건조한 파편 균열)
    t = np.arange(int(SR * 0.38)) / SR
    n = RNG.standard_normal(len(t))
    crack = bp(n, 1400, 6200, 2) * np.exp(-t / 0.045) * 1.15
    thump = sweep_sine(t, 160, 62, 0.6) * np.exp(-t / 0.06) * 0.65
    shards = bp(n, 2400, 7200, 2) * np.exp(-np.maximum(0, t - 0.03) / 0.08) * (t >= 0.03) * 0.55
    master_and_save("sfx_ice_shatter.wav", dark_room(crack + thump + shards, 0.16, 0.22), -13.8)

    # 17. sfx_poison_pop.wav — 습한 늪지 파열
    t = np.arange(int(SR * 0.24)) / SR
    n = RNG.standard_normal(len(t))
    pop = sweep_sine(t, 160, 420, 0.6) * np.exp(-t / 0.060) * 0.85
    hiss = bp(n, 650, 2600, 2) * np.exp(-t / 0.080) * 0.78
    master_and_save("sfx_poison_pop.wav", dark_room(pop + hiss, 0.12, 0.16), -13.6)

    # 18. sfx_pickup_coin.wav — 띠리링 완전 제거! 단발 건조한 가죽/목재·둔탁한 엽전 '툭' (0.09s)
    t = np.arange(int(SR * 0.095)) / SR
    n = RNG.standard_normal(len(t))
    clack = damped_modes(t, [780, 1480], [0.48, 0.24], [0.022, 0.012])
    grit = bp(n, 1100, 3200, 2) * np.exp(-t / 0.008) * 0.72
    master_and_save("sfx_pickup_coin.wav", dark_room(clack + grit, 0.08, 0.10), -14.4)

    # 19. sfx_ui_moktak.wav — 건조하고 정갈한 목탁/죽간 박 단타 (0.11s)
    t = np.arange(int(SR * 0.11)) / SR
    n = RNG.standard_normal(len(t))
    wood = damped_modes(t, [540, 1120], [0.60, 0.26], [0.032, 0.016])
    tap = bp(n, 900, 2600, 2) * np.exp(-t / 0.005) * 0.65
    master_and_save("sfx_ui_moktak.wav", dark_room(wood + tap, 0.10, 0.12), -14.2)

    # 20. sfx_tele_warn.wav — 보스 위험 예고 (톱니파·벨 제거: 칼집 발도 쇠 긁힘 + 낮은 대북 긴장)
    t = np.arange(int(SR * 0.30)) / SR
    n = RNG.standard_normal(len(t))
    env_w = np.sin(np.pi * np.clip(t / 0.28, 0, 1)) ** 0.8
    unsheathe = metallic_scrape(n, t, 1400, 4200, env_w) * 0.95
    low_tense = sweep_sine(t, 92, 62, 0.7) * env_w * 0.85
    master_and_save("sfx_tele_warn.wav", dark_room(unsheathe + low_tense, 0.18, 0.24), -13.6)

    print("DONE: All 20 Dark Visceral Joseon Foley WAVs mastered (0% tti-ri-ring chimes).")


if __name__ == "__main__":
    build_all()
