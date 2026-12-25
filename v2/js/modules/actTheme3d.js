/**
 * v2/js/modules/actTheme3d.js
 * 심안(SIMAN) v0.50 — UI(v049-theme-overhaul.css)와 3D 무대(inkarena·inkhero3d·inkfx3d·inkslash3d)를
 * 하나로 통합하는 1~4막 상용화 비주얼 팔레트 단일 소스.
 */

export const ACT_THEMES_3D = Object.freeze({
  1: Object.freeze({
    act: 1,
    name: '1막 청묵 비취',
    uiAccent: '#5be8d2',
    fogHex: 0x0a1216,
    fogDensity: 0.0076,
    keyHex: 0xdff2f4,
    fillHex: 0x4e7982,
    ambHex: 0x1e3036,
    rimHex: 0x7ef2dc,
    hemiSkyHex: 0x9ab0b8,
    sheenHex: 0xdcccb0,
    rimStrength: 0.42,
    mistHex: 0x1c2e33,
    mistAmt: 0.30,
    specAmt: 0.20,
    lanternHex: 0xff8a4c,
    lanternPulse: 0.14,
    slashCore: '#38e8ff',
    slashHot: '#ffffff',
    fxTint: Object.freeze([0.76, 0.96, 1.0]),
    skyZenithHex: 0x071015,
    skyHorizonHex: 0x1a3036,
    skyGlowHex: 0x9be8e0,
    hemiGroundHex: 0x141918,
    moonDir: Object.freeze([-22, 19, 12]),
  }),
  2: Object.freeze({
    act: 2,
    name: '2막 대숲 비취',
    uiAccent: '#7ee0c6',
    fogHex: 0x091314,
    fogDensity: 0.0090,
    keyHex: 0xdff8ef,
    fillHex: 0x6ea89f,
    ambHex: 0x2c4240,
    rimHex: 0x8ef0d8,
    hemiSkyHex: 0x92b5ad,
    sheenHex: 0xc4d8cc,
    rimStrength: 0.36,
    mistHex: 0x2e4a45,
    mistAmt: 0.32,
    specAmt: 0.24,
    lanternHex: 0x8af5d2,
    lanternPulse: 0.18,
    slashCore: '#4be8bc',
    slashHot: '#e8fff7',
    fxTint: Object.freeze([0.62, 0.97, 0.86]),
    skyZenithHex: 0x061210,
    skyHorizonHex: 0x193630,
    skyGlowHex: 0x8ef5d8,
    hemiGroundHex: 0x111b17,
    moonDir: Object.freeze([20, 18, 12]),
  }),
  3: Object.freeze({
    act: 3,
    name: '3막 혈월 주홍',
    uiAccent: '#f0957d',
    fogHex: 0x140a0d,
    fogDensity: 0.0096,
    keyHex: 0xffcab8,
    fillHex: 0x995866,
    ambHex: 0x3e2627,
    rimHex: 0xff987d,
    hemiSkyHex: 0xd09888,
    sheenHex: 0xe6a88c,
    rimStrength: 0.38,
    mistHex: 0x4a292d,
    mistAmt: 0.34,
    specAmt: 0.25,
    lanternHex: 0xff8254,
    lanternPulse: 0.22,
    slashCore: '#ff523b',
    slashHot: '#ffe8e0',
    fxTint: Object.freeze([1.0, 0.62, 0.50]),
    skyZenithHex: 0x12060a,
    skyHorizonHex: 0x3b181d,
    skyGlowHex: 0xff7b5c,
    hemiGroundHex: 0x261314,
    moonDir: Object.freeze([-22, 17, -10]),
  }),
  4: Object.freeze({
    act: 4,
    name: '4막 무간 심연',
    uiAccent: '#a88bff',
    fogHex: 0x131b2b,
    fogDensity: 0.0068,
    keyHex: 0xe6e0ff,
    fillHex: 0x4b5c7a,
    ambHex: 0x2c3648,
    rimHex: 0xc4ddf6,
    hemiSkyHex: 0xa4b2d2,
    sheenHex: 0xbac8e4,
    rimStrength: 0.82,
    mistHex: 0x182030,
    mistAmt: 0.14,
    specAmt: 0.36,
    lanternHex: 0x6ef0d2,
    lanternPulse: 0.24,
    slashCore: '#5cf2d8',
    slashHot: '#f6edff',
    fxTint: Object.freeze([0.82, 0.78, 1.0]),
    skyZenithHex: 0x0c0b1c,
    skyHorizonHex: 0x282048,
    skyGlowHex: 0xd4e4f6,
    hemiGroundHex: 0x1c2533,
    moonDir: Object.freeze([16, 20, -14]),
  }),
});

export function actFromStageId(stageId) {
  const s = Math.max(1, Number(stageId || 1));
  return Math.max(1, Math.min(4, Math.ceil(s / 4)));
}

export function getActTheme3D(actNo) {
  const n = Math.max(1, Math.min(4, Number(actNo || 1)));
  return ACT_THEMES_3D[n] || ACT_THEMES_3D[1];
}

/**
 * INK3D 셰이더 유니폼 객체(uKeyCol, uFillCol, uAmbCol, uRimCol, uRim, uMistCol, uMistAmt, uSpecAmt)에
 * 현재 막 테마를 일괄 주입합니다.
 */
export function applyThemeToInkUniforms(u, actNo, lightScale = {}) {
  if (!u) return getActTheme3D(actNo);
  const t = getActTheme3D(actNo);
  const keyS = Number(lightScale.key ?? 1.05);
  const fillS = Number(lightScale.fill ?? 0.34);
  const ambS = Number(lightScale.amb ?? 0.24);
  if (u.uKeyCol && u.uKeyCol.value && u.uKeyCol.value.setHex) u.uKeyCol.value.setHex(t.keyHex).multiplyScalar(keyS);
  if (u.uFillCol && u.uFillCol.value && u.uFillCol.value.setHex) u.uFillCol.value.setHex(t.fillHex).multiplyScalar(fillS);
  if (u.uAmbCol && u.uAmbCol.value && u.uAmbCol.value.setHex) u.uAmbCol.value.setHex(t.ambHex).multiplyScalar(ambS);
  if (u.uRimCol && u.uRimCol.value && u.uRimCol.value.setHex) u.uRimCol.value.setHex(t.rimHex);
  if (u.uRim) u.uRim.value = t.rimStrength;
  if (u.uMistCol && u.uMistCol.value && u.uMistCol.value.setHex) u.uMistCol.value.setHex(t.mistHex);
  if (u.uMistAmt) u.uMistAmt.value = t.mistAmt;
  if (u.uSpecAmt) u.uSpecAmt.value = t.specAmt;
  return t;
}

/**
 * 장면(fog/lights), 아레나(석등/건물), 이펙트(PaperFx), 영웅 3D 재질에 1~4막 테마를 한 번에 동기화합니다.
 */
export function syncSceneActTheme3D({ actNo, scene, lights, arena, paperFx, heroGroup } = {}) {
  const t = getActTheme3D(actNo);

  if (scene) {
    if (scene.fog && scene.fog.color && scene.fog.color.setHex) {
      scene.fog.color.setHex(t.fogHex);
      if ('density' in scene.fog) scene.fog.density = t.fogDensity;
    }
    if (scene.background && scene.background.setHex) {
      scene.background.setHex(t.fogHex);
    }
  }

  if (lights) {
    if (lights.moon && lights.moon.color && lights.moon.color.setHex) lights.moon.color.setHex(t.keyHex);
    if (lights.moon && lights.moon.position && lights.moon.position.set && t.moonDir) {
      lights.moon.position.set(t.moonDir[0], t.moonDir[1], t.moonDir[2]);
    }
    if (lights.fill && lights.fill.color && lights.fill.color.setHex) lights.fill.color.setHex(t.fillHex);
    if (lights.amb && lights.amb.color && lights.amb.color.setHex) lights.amb.color.setHex(t.ambHex);
    if (lights.hemi && lights.hemi.color && lights.hemi.color.setHex) lights.hemi.color.setHex(t.hemiSkyHex || t.keyHex);
    if (lights.hemi && lights.hemi.groundColor && lights.hemi.groundColor.setHex) lights.hemi.groundColor.setHex(t.hemiGroundHex);
    if (lights.rim && lights.rim.color && lights.rim.color.setHex) lights.rim.color.setHex(t.rimHex);
    if (lights.sky && lights.sky.material && lights.sky.material.uniforms) {
      const su = lights.sky.material.uniforms;
      if (su.uZenithCol && su.uZenithCol.value && su.uZenithCol.value.setHex) su.uZenithCol.value.setHex(t.skyZenithHex);
      if (su.uHorizonCol && su.uHorizonCol.value && su.uHorizonCol.value.setHex) su.uHorizonCol.value.setHex(t.skyHorizonHex);
      if (su.uGroundCol && su.uGroundCol.value && su.uGroundCol.value.setHex) su.uGroundCol.value.setHex(t.hemiGroundHex);
      if (su.uMoonCol && su.uMoonCol.value && su.uMoonCol.value.setHex) su.uMoonCol.value.setHex(t.skyGlowHex);
      if (su.uMoonDir && su.uMoonDir.value && su.uMoonDir.value.set && t.moonDir) {
        su.uMoonDir.value.set(t.moonDir[0], t.moonDir[1], t.moonDir[2]);
        if (typeof su.uMoonDir.value.normalize === 'function') su.uMoonDir.value.normalize();
      }
    }
    if (typeof lights.setShadowDir === 'function' && t.moonDir) {
      lights.setShadowDir(t.moonDir[0], t.moonDir[1], t.moonDir[2]);
    }
    if (lights.inkUniforms && lights.inkUniforms.uGroundSheenCol && lights.inkUniforms.uGroundSheenCol.value && lights.inkUniforms.uGroundSheenCol.value.setHex) {
      lights.inkUniforms.uGroundSheenCol.value.setHex(t.sheenHex || t.keyHex);
    }
  }

  if (arena && typeof arena.applyActTheme === 'function') {
    arena.applyActTheme(t.act);
  }

  if (paperFx && typeof paperFx.setActTheme === 'function') {
    paperFx.setActTheme(t.act);
  }

  if (heroGroup && typeof heroGroup.traverse === 'function') {
    heroGroup.traverse((o) => {
      if (o && o.material && o.material.userData && o.material.userData.inkUniforms) {
        applyThemeToInkUniforms(o.material.userData.inkUniforms, t.act);
      }
    });
  }

  return t;
}
