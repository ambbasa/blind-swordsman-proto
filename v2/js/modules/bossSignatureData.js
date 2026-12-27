/* v2/js/modules/bossSignatureData.js
 * 심안: 묵검 — 1~4막 중간보스 12종(각 스킬 3 + 기믹 1) & 일일 비경 보스 8종(각 스킬 3 + 기존 기믹 1)
 * 데이터 드리븐 시그니처 스킬/기믹 정의 테이블
 * v648: 중간보스별 최다 중복 틀 1개를 고유 틀(aim_lock·bell_toll·echo_pulse·drift_current)로 교체 — baseKind 가 실제 동작 틀 (Zero Hanja/Emoji)
 */

const C_FIRE   = Object.freeze({ hex: 0xff6228, rgb: [255, 118, 56] });
const C_CRIM   = Object.freeze({ hex: 0xe62e3d, rgb: [238, 72, 86] });
const C_JADE   = Object.freeze({ hex: 0x52e8c8, rgb: [108, 240, 212] });
const C_FROST  = Object.freeze({ hex: 0x7ce0ff, rgb: [148, 228, 255] });
const C_GOLD   = Object.freeze({ hex: 0xffd24a, rgb: [255, 214, 96] });
const C_PURPLE = Object.freeze({ hex: 0xb266ff, rgb: [192, 128, 255] });
const C_VENOM  = Object.freeze({ hex: 0x62f042, rgb: [130, 245, 92] });

function spec(kind, name, cue, dur, col, hint, alert, opts = {}) {
  /* v645: 대응 유형 answer — 금 패링 / 적 회피 / 옥 기믹. 금색 예외는 opts.answer 로 명시 */
  const answer = opts.answer || (cue === 'gold' ? 'parry' : (cue === 'jade' ? 'gimmick' : 'evade'));
  return Object.freeze(Object.assign({
    kind, name, cue, answer, dur, colorHex: col.hex, rgb: col.rgb, hint, alert
  }, opts));
}

export const BOSS_SIGNATURE_SPECS = Object.freeze({
  /* ===== 1막 중간보스 3종 (1, 2, 3장) ===== */
  ash_rake:           spec('cone_sweep',    '잔불 긁기',           'red',  2.3, C_FIRE,   '전방 3갈래 잔불 긁기 — 등 뒤로 회피!',        '잔불 긁기 — 배후로 돌아가세요!',        { sweetAt: 1.05, range: 6.8, shape: 'ember_fan' }),
  ash_cinder_dash:    spec('dash_combo',    '재불 돌진',           'red',  2.6, C_FIRE,   '불탄 장터 2연 돌진 — 사선으로 회피!',         '재불 2연 돌진!',                        { dashes: 2, stepDist: 4.2, sweetAt: 1.75 }),
  ash_ember_burst:    spec('bell_toll', '화덕 불티 산개',       'red',  2.2, C_FIRE,   '사방 불티 탄막 — 금빛 불티 반사 가능!',       '화덕 불티 산개!',                       { shots: 7, speed: 5.5, waves: 1 , baseKind: 'radial_volley' }),
  ash_brazier_gimmick:spec('spirit_break',  '불씨 화로 진화',       'jade', 3.6, C_GOLD,   '점화된 화로 혼령 2개를 일섬으로 베어 끄세요!', '불씨 화로 — 2개 진화 시 자세 파쇄!',    { spawn: 2, need: 2, poiseHit: 2.2, comboAdd: 6 }),

  gate_bar_cleave:    spec('cone_sweep',    '성문 빗장 베기',       'red',  2.4, C_PURPLE, '묵직한 대검 횡베기 — 측면·배후 회피!',        '성문 빗장 베기!',                       { sweetAt: 1.15, range: 7.2, shape: 'cleave_sweep' }),
  gate_stone_slam:    spec('zone_slam',     '성문 붕괴 강타',       'red',  2.5, C_PURPLE, '성문 파편 낙하 강타 — 원 밖으로 일섬!',       '성문 붕괴 강타!',                       { pulses: 2, hitR: 4.3, shape: 'stone_pillar_slam' }),
  gate_wail_wave:     spec('echo_pulse', '문지기 원혼파',        'red',  2.3, C_PURPLE, '원혼 탄막 전개 — 틈새 일섬·금빛 반사!',       '문지기 원혼파!',                        { shots: 8, speed: 5.2, waves: 1 , baseKind: 'radial_volley' }),
  gate_parry_arch:    spec('parry_duel',    '빗장 봉인 2연 합',     'gold', 2.6, C_GOLD,   '대검 2타 금빛 섬광 — 탭 패링으로 대검 고정!', '금빛 2타 — 지금 패링!',                 { sweetAt: 1.30, poiseHit: 2.8 }),

  bamboo_cross_reap:  spec('dash_combo',    '죽림 X자 교차 베기',   'red',  2.7, C_JADE,   '대각 칼자국 X자 교차 참격 2회 — 칼자국 밖으로 회피!',          '죽림 X자 교차 베기!',                   { dashes: 2, stepDist: 4.5, sweetAt: 1.80, shape: 'cross_slash' }),
  bamboo_thorn_ring:  spec('echo_pulse',     '죽창 솟구침',          'red',  2.4, C_JADE,   '대나무 가시 솟구침 — 외곽으로 탈출!',         '죽창 솟구침!',                          { pulses: 2, hitR: 4.0, shape: 'thorn_ring' , baseKind: 'zone_slam' }),
  bamboo_mist_ambush: spec('ambush_strike', '대숲 잔영 급습',       'red',  2.4, C_JADE,   '대숲 은신 뒤 배후 출현 — 번뜩일 때 역공!',    '배후 급습 — 지금 반격!',                { moveAt: 0.95, sweetAt: 1.20 }),
  bamboo_wailing_culm:spec('spirit_break',  '울음 대통 절단',       'jade', 3.7, C_JADE,   '울음 대통 혼령 2개를 일섬으로 절단하세요!',   '울음 대통 — 절단 시 참 +35!',           { spawn: 3, need: 2, chargeAdd: 35, poiseHit: 2.0 }),

  /* ===== 2막 중간보스 3종 (5, 6, 7장) ===== */
  pagoda_bell_wave:   spec('bell_toll',     '범종 공명파',          'jade', 2.8, C_JADE,   '보스 중심에서 안→중→바깥 3단 공명파 — 지나간 안쪽이 안전!',  '범종 3박자 공명파!',                    { pulses: 3, hitR: 4.4, shape: 'bell_rings' , baseKind: 'zone_slam' }),
  pagoda_mist_sweep:  spec('cone_sweep',    '안개 망치 횡타',       'red',  2.3, C_JADE,   '종치기 망치 전방 강타 — 배후로 이동!',        '안개 망치 횡타!',                       { sweetAt: 1.10, range: 6.9, shape: 'hammer_sweep' }),
  pagoda_chime_volley:spec('radial_volley', '풍경 음파 탄막',       'red',  2.4, C_JADE,   '석탑 풍경 8방향 탄막 — 금빛 탄 반사!',        '풍경 음파 탄막!',                       { shots: 8, speed: 5.6, waves: 1 }),
  pagoda_echo_chime:  spec('parry_duel',    '청동 종각 역공명',     'gold', 2.6, C_GOLD,   '종소리 정점 금빛 순간 — 패링·일섬 역공명!',   '청동 종각 — 지금 역공명!',              { sweetAt: 1.35, poiseHit: 2.4, chargeAdd: 20 }),

  frost_staff_toll:   spec('zone_slam',     '만년설 석장 3타',      'red',  2.8, C_FROST,  '석장 3연속 결빙 진동 — 계속 이동하세요!',     '만년설 석장 3연타!',                    { pulses: 3, hitR: 4.1 }),
  frost_blizzard_fan: spec('aim_lock', '설풍 부채꼴 한파',     'red',  2.4, C_FROST,  '설산 부채꼴 한파 2연사 — 사이로 회피!',       '설풍 부채꼴 한파!',                     { shots: 7, speed: 5.8, waves: 2, shape: 'blizzard_fan' , baseKind: 'radial_volley' }),
  frost_glacier_dash: spec('dash_combo',    '빙하 석장 돌진',       'red',  2.6, C_FROST,  '서리 석장 2연 돌파 — 직각 일섬 회피!',        '빙하 석장 돌진!',                       { dashes: 2, stepDist: 4.4, sweetAt: 1.70 }),
  frost_censer_gimmick:spec('spirit_break', '꺼지지 않는 향로',     'jade', 3.8, C_GOLD,   '온기 향로 혼령 2개를 지켜 서리 갑주 파쇄!',   '온기 향로 수호 — 서리 갑주 파쇄!',      { spawn: 2, need: 2, poiseHit: 3.0 , answer: 'gimmick' }),

  treant_root_lash:   spec('cone_sweep',    '고목 뿌리 휩쓸기',     'red',  2.4, C_PURPLE, '고목 낫 140도 뿌리 휩쓸기 — 배후로 파고드세요!','고목 뿌리 휩쓸기!',                   { sweetAt: 1.15, range: 7.4, shape: 'root_track' }),
  treant_bark_slam:   spec('zone_slam',     '고목 내려찍기',        'red',  2.5, C_PURPLE, '거대 낫 지면 강타 — 충격파 밖으로 회피!',     '고목 내려찍기!',                        { pulses: 2, hitR: 4.5 }),
  treant_spore_ring:  spec('echo_pulse', '원혼 포자 산개',       'red',  2.5, C_PURPLE, '원혼 포자 9방향 방출 — 금빛 포자 반사!',      '원혼 포자 산개!',                       { shots: 9, speed: 5.3, waves: 1, shape: 'spore_zone' , baseKind: 'radial_volley' }),
  treant_soul_knots:  spec('spirit_break',  '원혼 옹이 절단',       'jade', 3.8, C_JADE,   '외곽 원혼 옹이 2개를 연쇄 절단하세요!',       '원혼 옹이 — 절단 시 참 +40!',           { spawn: 3, need: 2, chargeAdd: 40, vulnPct: 0.08 }),

  /* ===== 3막 중간보스 3종 (9, 10, 11장) ===== */
  blood_impaler:      spec('dash_combo',    '혈석 3연 관통 찌르기', 'red',  2.9, C_CRIM,   '혈석 창 초고속 3연 관통 — 사선 연속 회피!',   '혈석 3연 관통!',                        { dashes: 3, stepDist: 4.5, sweetAt: 2.05, shape: 'thrust_line' }),
  blood_spear_sweep:  spec('cone_sweep',    '혈창 횡베기',          'red',  2.3, C_CRIM,   '혈석 창 전방 횡베기 — 등 뒤 빈틈 공략!',      '혈창 횡베기!',                          { sweetAt: 1.08, range: 7.2, shape: 'spear_arc' }),
  blood_orb_volley:   spec('drift_current', '혈석 파편 탄막',       'red',  2.5, C_CRIM,   '혈석 파편 2연속 방출 — 틈새 돌파!',           '혈석 파편 탄막!',                       { shots: 8, speed: 6.0, waves: 2 , baseKind: 'radial_volley' }),
  blood_altar_ward:   spec('spirit_break',  '혈석 제단 수정 파쇄',  'jade', 3.7, C_CRIM,   '제단 외곽 혈석 수정 2개를 베어 결계 반전!',   '혈석 수정 파쇄 — 결계 역전!',           { spawn: 2, need: 2, poiseHit: 2.5, chargeAdd: 25 }),

  ferry_oar_sweep:    spec('cone_sweep',    '백골 노 후려치기',     'red',  2.4, C_FIRE,   '백골 노 광역 후려치기 — 배후 일섬!',          '백골 노 후려치기!',                     { sweetAt: 1.15, range: 7.3 }),
  ferry_bone_wave:    spec('zone_slam',     '마른 강 뼈 파도',      'red',  2.7, C_FIRE,   '뼈의 강 2연 파동 — 외곽 안전지대 유지!',      '마른 강 뼈 파도!',                      { pulses: 2, hitR: 4.6, shape: 'side_wave' }),
  ferry_skull_volley: spec('drift_current', '강바닥 원혼탄',        'red',  2.5, C_FIRE,   '원혼탄 8방향 난사 — 금빛 탄 패링 반사!',      '강바닥 원혼탄!',                        { shots: 8, speed: 5.8, waves: 1 , baseKind: 'radial_volley' }),
  ferry_maelstrom_toll:spec('vortex_pull',  '소용돌이 노잣돈 징수', 'jade', 3.5, C_GOLD,   '소용돌이 인력 — 금빛 말뚝 2개 관통해 차단!',  '소용돌이 차단 — 노 파손!',              { spawn: 2, need: 2, pullSpd: 2.8, poiseHit: 3.0 , answer: 'gimmick' }),

  archer_cross_volley:spec('aim_lock', '혈월 십자·X자 사격',   'red',  2.7, C_CRIM,   '십자(+)→X자 교차 화살 비 2연사!',             '혈월 교차 사격!',                       { shots: 8, speed: 6.4, waves: 2, shape: 'cross_volley' , baseKind: 'radial_volley' }),
  archer_backstep_shot:spec('dash_combo',   '성벽 도약 연사',       'red',  2.6, C_CRIM,   '후방 도약 뒤 부채꼴 견제 연사 — 옆으로 회피!',               '성벽 도약 연사!',                       { dashes: 2, stepDist: 4.3, sweetAt: 1.75, shape: 'backstep_fan' }),
  archer_rain_zone:   spec('zone_slam',     '혈월 화살비',          'red',  2.6, C_CRIM,   '성벽 화살 폭격 3연타 — 계속 이동하세요!',     '혈월 화살비!',                          { pulses: 3, hitR: 4.2 }),
  archer_sightline_parry:spec('parry_duel', '성벽 조준선 반사',     'gold', 2.5, C_GOLD,   '저격 화살 금빛 섬광 — 패링으로 2.5배 반사!',  '저격 섬광 — 지금 반사!',                { sweetAt: 1.30, vulnPct: 0.08, comboAdd: 8 }),

  /* ===== 4막 중간보스 3종 (13, 14, 15장) ===== */
  warden_mist_iaido:  spec('dash_combo',    '핏빛 안개 3연 발도',   'gold', 3.0, C_CRIM,   '3방향 고속 발도 — 3타 직후 금빛 반격!',       '핏빛 안개 3연 발도!',                   { dashes: 3, stepDist: 4.6, sweetAt: 2.10, shape: 'iaido_line' }),
  warden_abyss_cleave:spec('drift_current',    '무간 대도 횡참',       'red',  2.4, C_PURPLE, '대도 광역 횡참 — 보스 등 뒤로 일섬!',         '무간 대도 횡참!',                       { sweetAt: 1.10, range: 7.5 , baseKind: 'cone_sweep' }),
  warden_blood_ambush:spec('ambush_strike', '핏빛 안개 배후 습격',  'red',  2.5, C_PURPLE, '안개 은신 뒤 배후 출현 — 금빛 타이밍 반격!',  '배후 습격 — 지금 패링!',                { moveAt: 1.00, sweetAt: 1.25 }),
  warden_whetstone_clash:spec('parry_duel', '칼날 연마 3합 패링',   'gold', 2.6, C_GOLD,   '대도 과열 금빛 섬광 — 패링 시 받는 피해 +40%!', '칼날 연마 — 지금 완막 패링!',          { sweetAt: 1.30, poiseHit: 3.2, vulnPct: 0.075 }),

  oblivion_lantern_wave:spec('zone_slam',   '망각의 등불 삼박자',   'jade', 2.8, C_PURPLE, '등불 3박자 혼령 파동 — 박자 맞춰 회피!',      '망각의 등불 삼박자!',                   { pulses: 3, hitR: 4.4 , answer: 'gimmick' }),
  oblivion_soul_drift:spec('drift_current', '망각 혼령 탄막',       'red',  2.6, C_PURPLE, '사방 망각 탄막 2연사 — 금빛 탄 반사!',        '망각 혼령 탄막!',                       { shots: 9, speed: 6.0, waves: 2, shape: 'soul_chase' , baseKind: 'radial_volley' }),
  oblivion_fade_ambush:spec('ambush_strike','안개 나루 급습',       'red',  2.5, C_PURPLE, '나루터 안개 점멸 급습 — 출현 직후 역공!',     '안개 나루 급습!',                       { moveAt: 1.00, sweetAt: 1.25 }),
  oblivion_memory_lantern:spec('spirit_break','기억의 등불 탈환',   'jade', 3.7, C_JADE,   '진짜 등불 혼령 2개를 일섬으로 탈환하세요!',   '기억의 등불 — 탈환 시 자세 -2.8!',      { spawn: 3, need: 2, poiseHit: 2.8, chargeAdd: 30 }),

  obsidian_glaive_storm:spec('dash_combo',  '칠흑 언월도 난무',     'red',  2.9, C_JADE,   '언월도 3연 회전 돌진 — 3타 직후 빈틈!',       '칠흑 언월도 난무!',                     { dashes: 3, stepDist: 4.5, sweetAt: 2.05 }),
  obsidian_arrow_salvo:spec('aim_lock','누각 일제 사격',       'red',  2.6, C_JADE,   '성벽 유령 궁수 2연속 일제 사격!',             '누각 일제 사격!',                       { shots: 10, speed: 6.2, waves: 2 , baseKind: 'radial_volley' }),
  obsidian_crescent_sweep:spec('cone_sweep','칠흑 반월 횡참',       'red',  2.3, C_JADE,   '칠흑 언월도 반월 횡참 — 배후로 일섬!',        '칠흑 반월 횡참!',                       { sweetAt: 1.08, range: 7.6, shape: 'crescent_double' }),
  obsidian_chain_bulwark:spec('spirit_break','봉인 말뚝 사슬 방패', 'jade', 3.8, C_GOLD,   '누각 사슬 말뚝 2개를 절단해 화살 자해 유도!', '사슬 말뚝 절단 — 화살 자해 + 참 +35!',  { spawn: 3, need: 2, chargeAdd: 35, vulnPct: 0.08 , answer: 'gimmick' }),

  /* ===== 일일 비경 던전 보스 8종 신규 테마 스킬 24개 (각 스킬 3 + 기존 기믹 1) ===== */
  vault_coin_slam:    spec('zone_slam',     '황금 궤짝 강타',       'red',  2.4, C_GOLD,   '황금 궤짝 2연 내려찍기 — 원 밖으로 회피!',    '황금 궤짝 강타!',                       { pulses: 2, hitR: 4.4 }),
  vault_greed_dash:   spec('dash_combo',    '금고 수호 돌진',       'red',  2.6, C_GOLD,   '금고지기 2연 돌진 — 직각 일섬 회피!',         '금고 수호 돌진!',                       { dashes: 2, stepDist: 4.4, sweetAt: 1.75 }),
  vault_ingot_volley: spec('radial_volley', '금괴 산탄',            'red',  2.4, C_GOLD,   '황금 괴 사방 사출 — 금빛 금괴 패링 반사!',    '금괴 산탄!',                            { shots: 8, speed: 5.8, waves: 1 }),

  furnace_slag_slam:  spec('zone_slam',     '쇳물 탕진 강타',       'red',  2.6, C_FIRE,   '용광로 쇳물 3연 폭발 — 외곽 이동!',           '쇳물 탕진 강타!',                       { pulses: 3, hitR: 4.3 }),
  furnace_bellows_sweep:spec('cone_sweep',  '풀무 화염 횡파',       'red',  2.4, C_FIRE,   '화염 풀무 전방 120도 분사 — 배후 공략!',      '풀무 화염 횡파!',                       { sweetAt: 1.12, range: 7.2 }),
  furnace_ember_volley:spec('radial_volley','불똥 탄막',            'red',  2.5, C_FIRE,   '화덕 불똥 2연속 산개 — 틈새 돌파!',           '불똥 탄막!',                            { shots: 8, speed: 6.0, waves: 2 }),

  archive_talisman_fan:spec('radial_volley','고서 부적 산개',       'red',  2.5, C_JADE,   '서고 부적 2연속 방출 — 금빛 부적 반사!',      '고서 부적 산개!',                       { shots: 9, speed: 5.9, waves: 2 }),
  archive_seal_ring:  spec('zone_slam',     '봉인 서고 충격파',     'jade', 2.7, C_JADE,   '봉인 문양 3박자 충격파 — 거리 조절!',         '봉인 서고 충격파!',                     { pulses: 3, hitR: 4.3, shape: 'seal_pulses' }),
  archive_ink_sweep:  spec('cone_sweep',    '백옥 서판 횡참',       'red',  2.3, C_JADE,   '백옥 서판 광역 횡참 — 배후 일섬!',            '백옥 서판 횡참!',                       { sweetAt: 1.10, range: 7.0 }),

  flash_arc_volley:   spec('radial_volley', '전격 사슬 방출',       'red',  2.4, C_FROST,  '번개 구슬 2연속 방사 — 빠른 회피!',           '전격 사슬 방출!',                       { shots: 8, speed: 6.5, waves: 2 }),
  flash_blink_ambush: spec('ambush_strike', '섬광 배후 점멸',       'red',  2.4, C_FROST,  '섬광 점멸 뒤 배후 일섬 — 번뜩일 때 반격!',    '섬광 점멸 급습!',                       { moveAt: 0.90, sweetAt: 1.15 }),
  flash_bolt_slam:    spec('zone_slam',     '낙뢰 연쇄 타격',       'red',  2.5, C_FROST,  '3연속 낙뢰 지점 폭발 — 연속 이동!',           '낙뢰 연쇄 타격!',                       { pulses: 3, hitR: 4.0 }),

  flame_cinder_dash:  spec('dash_combo',    '업화 맹진',            'red',  2.7, C_FIRE,   '화염 3연속 돌진 — 3타 후 빈틈 공략!',         '업화 3연 맹진!',                        { dashes: 3, stepDist: 4.5, sweetAt: 1.95 }),
  flame_wing_sweep:   spec('cone_sweep',    '주작 화염 횡참',       'red',  2.3, C_FIRE,   '주작 날개 전방 화염 휩쓸기 — 배후 이동!',     '주작 화염 횡참!',                       { sweetAt: 1.10, range: 7.4 }),
  flame_pyre_slam:    spec('zone_slam',     '불기둥 연쇄 폭발',     'red',  2.6, C_FIRE,   '업화 불기둥 3연 폭발 — 외곽 회피!',           '불기둥 연쇄 폭발!',                     { pulses: 3, hitR: 4.4 }),

  frost_icicle_volley:spec('radial_volley', '빙주 일제 사출',       'red',  2.5, C_FROST,  '고드름 9방향 2연속 사출 — 금빛 탄 반사!',     '빙주 일제 사출!',                       { shots: 9, speed: 6.0, waves: 2 }),
  frost_avalanche_slam:spec('zone_slam',    '설산 빙벽 강타',       'red',  2.7, C_FROST,  '만년설 빙벽 2연 강타 — 원 밖 회피!',          '설산 빙벽 강타!',                       { pulses: 2, hitR: 4.7 }),
  frost_chill_sweep:  spec('cone_sweep',    '혹한 횡베기',          'red',  2.3, C_FROST,  '혹한 전방 횡베기 — 배후로 돌아가세요!',       '혹한 횡베기!',                          { sweetAt: 1.12, range: 7.1 }),

  poison_fang_dash:   spec('dash_combo',    '독아 연쇄 돌진',       'red',  2.7, C_VENOM,  '지네 독아 3연 돌진 — 사선 연속 회피!',        '독아 3연 돌진!',                        { dashes: 3, stepDist: 4.4, sweetAt: 1.95 }),
  poison_spit_volley: spec('radial_volley', '맹독 침 산개',         'red',  2.5, C_VENOM,  '맹독 침 2연속 난사 — 틈새 돌파!',             '맹독 침 산개!',                         { shots: 9, speed: 5.9, waves: 2 }),
  poison_mire_slam:   spec('zone_slam',     '독늪 파열',            'red',  2.6, C_VENOM,  '맹독 늪 3연 파열 — 독 장판 이탈!',            '독늪 파열!',                            { pulses: 3, hitR: 4.2 }),

  shadow_clone_dash:  spec('dash_combo',    '흑영 교차 일섬',       'red',  2.7, C_PURPLE, '묵영 3연속 교차 일섬 — 3타 뒤 반격!',         '흑영 교차 일섬!',                       { dashes: 3, stepDist: 4.6, sweetAt: 1.95 }),
  shadow_ink_volley:  spec('radial_volley', '먹물 침 탄막',         'red',  2.4, C_PURPLE, '암영 먹물 침 2연속 사출 — 금빛 탄 반사!',     '먹물 침 탄막!',                         { shots: 8, speed: 6.2, waves: 2 }),
  shadow_crescent_sweep:spec('cone_sweep',  '암영 반월참',          'red',  2.3, C_PURPLE, '암영 반월 횡참 — 배후에서 반격!',             '암영 반월참!',                          { sweetAt: 1.08, range: 7.3 })
});
