/* v2/js/modules/bossProjectiles.js — v1.55 보스·원거리 몬스터 투사체(3D 종족별 투사체) 및 다중 장판 오브젝트 풀 모듈 */
import { GLOW_SHELL_VERT, GLOW_SHELL_FRAG, SHOT_ORB_VERT, SHOT_ORB_FRAG, SHOT_TAIL_VERT, SHOT_TAIL_FRAG } from './simanVfxShaders.js?v=v618';

const SHOT_POOL_MAX = 28;
const HAZARD_POOL_MAX = 12;

/* Species-specific elemental projectile palettes (strictly zero CJK hanja) */
const SHOT_STYLES = {
  fire:       { core: 0xfff0b8, body: 0x420d04, outer: 0xff5a18, ring: 0xffa638, spark: 0xff8234, scale: 1.08, msg: '귀불의 도깨비불에 맞았습니다.' },
  soul:       { core: 0xeaffff, body: 0x0b3c58, outer: 0x26d0ff, ring: 0x9cf8ff, spark: 0x76e4ff, scale: 1.12, msg: '처녀귀신의 원혼불에 맞았습니다.' },
  talisman:   { core: 0xffe4f0, body: 0x8a1c38, outer: 0xd93262, ring: 0xd078ff, spark: 0xe86ca4, scale: 1.05, msg: '무당령의 주술 부적에 맞았습니다.' },
  sunfeather: { core: 0xfff8d4, body: 0x6e2806, outer: 0xff9a18, ring: 0xff4c24, spark: 0xffc848, scale: 1.15, msg: '삼족오의 태양 깃털에 맞았습니다.' },
  foxorb:     { core: 0xe8fff8, body: 0x2a1052, outer: 0xa45eff, ring: 0x58f4cc, spark: 0xb88cff, scale: 1.14, msg: '구미호의 여우구슬에 맞았습니다.' },
  jadebreath: { core: 0xe0fff4, body: 0x083e2c, outer: 0x1ee092, ring: 0x78ffd4, spark: 0x4ef5bc, scale: 1.18, msg: '이무기의 독룡탄에 맞았습니다.' },
  gold:       { core: 0xfffbe0, body: 0x7a5408, outer: 0xffcf38, ring: 0xffe88c, spark: 0xffda68, scale: 1.16, msg: '금빛 부적에 맞았습니다.' },
  wave:       { core: 0xfff0cc, body: 0x5a0e0a, outer: 0xf23828, ring: 0xffaa44, spark: 0xff6b3c, quarks: 'flame', scale: 1.25, msg: '언월 검기 파동에 맞았습니다.' },
  arrow:      { core: 0xffe8d6, body: 0x5c0c14, outer: 0xff3b2f, ring: 0xff926b, spark: 0xff4e3b, quarks: 'arrow', scale: 1.18, msg: '혈월 화살에 맞았습니다.' },
  frostshard: { core: 0xf0ffff, body: 0x164a78, outer: 0x5ce0ff, ring: 0xbef4ff, spark: 0x80e8ff, quarks: 'frost', scale: 1.16, msg: '빙결 창 파편에 맞았습니다.' },
  fanblade:   { core: 0xfff4cc, body: 0x6b1408, outer: 0xff6a1a, ring: 0xffcc52, spark: 0xff8838, quarks: 'flame', scale: 1.22, msg: '화염 부채 검기에 맞았습니다.' }
};

function makeTalismanCanvasTex(THREE, isGold) {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 128; c.height = 192;
  const ctx = c.getContext('2d');
  /* v597: 저명도 고지(古紙) 한지 + 그을린 가장자리로 어두운 PBR 바닥과 명도 통일 */
  const bg = ctx.createRadialGradient(64, 96, 16, 64, 96, 112);
  bg.addColorStop(0, isGold ? '#b89448' : '#8a7658');
  bg.addColorStop(1, isGold ? '#5a3f16' : '#3a2d20');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 128, 192);
  ctx.strokeStyle = isGold ? '#e8ba4c' : '#8a1e20';
  ctx.lineWidth = 9;
  ctx.strokeRect(8, 8, 112, 176);
  ctx.strokeStyle = isGold ? '#9e5808' : '#8a141c';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(64, 24); ctx.lineTo(64, 168);
  ctx.moveTo(30, 58); ctx.lineTo(98, 58);
  ctx.moveTo(36, 98); ctx.lineTo(92, 86);
  ctx.moveTo(32, 136); ctx.lineTo(96, 136);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(64, 58, 18, 0, Math.PI * 2);
  ctx.stroke();
  const tx = new THREE.CanvasTexture(c);
  if ('colorSpace' in tx && THREE.SRGBColorSpace) tx.colorSpace = THREE.SRGBColorSpace;
  return tx;
}

export function createBossProjectiles(deps) {
  const { rt, heroHurt, heroHurtForce, stepReflectedShot } = deps;
  const hurtForce = heroHurtForce || heroHurt;

  let _coreGeo = null, _orbGeo = null, _flameConeGeo = null, _wispGeo = null, _ringGeo = null, _ring2Geo = null;
  let _talismanGeo = null, _featherGeo = null, _waveGeo = null, _arrowGeo = null, _frostGeo = null, _hazGeo = null, _trailMat = null;
  let _talTexRed = null, _talTexGold = null;
  const _styleMats = {};
  const shotPool = [];
  const hazardPool = [];

  function ensureShotGeos() {
    const T = rt.THREE;
    if (!_coreGeo) _coreGeo = new T.SphereGeometry(0.15, 12, 10);
    if (!_orbGeo) _orbGeo = new T.SphereGeometry(0.27, 16, 12);
    if (!_flameConeGeo) {
      /* v597: 유기적 셰이더 페이드 연기·화염 꼬리 (오픈 테이퍼 원뿔, 날카로운 삼각 경계 제거) */
      _flameConeGeo = new T.ConeGeometry(0.24, 1.38, 14, 6, true);
      _flameConeGeo.translate(0, -0.45, 0);
      _flameConeGeo.rotateX(-Math.PI * 0.5);
    }
    if (!_wispGeo) {
      /* 처녀귀신 도깨비불과 동일한 수직 3D 원혼 불꽃 */
      _wispGeo = new T.ConeGeometry(0.28, 0.82, 8);
    }
    if (!_ringGeo) _ringGeo = new T.TorusGeometry(0.38, 0.048, 6, 20);
    if (!_ring2Geo) _ring2Geo = new T.TorusGeometry(0.46, 0.032, 6, 20);
    if (!_talismanGeo) _talismanGeo = new T.BoxGeometry(0.38, 0.62, 0.045);
    if (!_featherGeo) {
      _featherGeo = new T.OctahedronGeometry(0.32, 0);
      _featherGeo.scale(0.55, 0.22, 2.35);
    }
    if (!_waveGeo) {
      _waveGeo = new T.RingGeometry(0.62, 1.22, 24, 1, -Math.PI * 0.44, Math.PI * 0.88);
      _waveGeo.rotateX(-Math.PI * 0.5);
      _waveGeo.rotateY(-Math.PI * 0.5);
    }
    if (!_arrowGeo) {
      /* v514: 3D 혈월 화살 (유선형 화살대 + 예리한 촉, +Z 비행 방향) */
      _arrowGeo = new T.ConeGeometry(0.11, 1.38, 6);
      _arrowGeo.rotateX(Math.PI * 0.5);
    }
    if (!_frostGeo) {
      /* v514: 3D 빙결 창/얼음 파편 */
      _frostGeo = new T.OctahedronGeometry(0.26, 0);
      _frostGeo.scale(0.58, 0.58, 2.45);
    }
  }
  function shotGeo() { ensureShotGeos(); return _orbGeo; }
  function shotMaterial() { return getStyleMats('talisman').outer; }
  function goldShotMaterial() { return getStyleMats('gold').outer; }
  function getStyleMats(styleKey) {
    const k = SHOT_STYLES[styleKey] ? styleKey : 'talisman';
    if (!_styleMats[k]) {
      const T = rt.THREE;
      const cfg = SHOT_STYLES[k];
      let talMat = null;
      if (k === 'talisman' || k === 'gold') {
        if (k === 'gold' && !_talTexGold) _talTexGold = makeTalismanCanvasTex(T, true);
        if (k === 'talisman' && !_talTexRed) _talTexRed = makeTalismanCanvasTex(T, false);
        talMat = new T.MeshStandardMaterial({
          map: k === 'gold' ? _talTexGold : _talTexRed,
          color: k === 'gold' ? 0xf2d58a : 0xc8b89e,
          emissive: new T.Color(k === 'gold' ? 0xd89a28 : 0x3a100c),
          emissiveIntensity: k === 'gold' ? 0.55 : 0.14,
          roughness: 0.76, metalness: 0.10,
          side: T.DoubleSide
        });
      }
      const mkGlow = (hex, op, rimP, gain, side) => new T.ShaderMaterial({
        uniforms: { uColor: { value: new T.Color(hex) }, uOpacity: { value: op }, uRimPow: { value: rimP }, uGain: { value: gain } },
        vertexShader: GLOW_SHELL_VERT, fragmentShader: GLOW_SHELL_FRAG,
        transparent: true, blending: T.AdditiveBlending, depthWrite: false, fog: false,
        side: side || T.FrontSide
      });
      const orbShader = new T.ShaderMaterial({
        uniforms: {
          uCoreCol: { value: new T.Color(cfg.core) },
          uOuterCol: { value: new T.Color(cfg.outer) },
          uBodyCol: { value: new T.Color(cfg.body) },
          uTime: { value: 0 }
        },
        vertexShader: SHOT_ORB_VERT, fragmentShader: SHOT_ORB_FRAG,
        transparent: true, depthWrite: true, fog: false
      });
      const tailShader = new T.ShaderMaterial({
        uniforms: {
          uColor: { value: new T.Color(cfg.outer) },
          uCoreCol: { value: new T.Color(cfg.core) },
          uTime: { value: 0 },
          uOpacity: { value: 0.72 }
        },
        vertexShader: SHOT_TAIL_VERT, fragmentShader: SHOT_TAIL_FRAG,
        transparent: true, blending: T.AdditiveBlending, depthWrite: false, fog: false,
        side: T.DoubleSide
      });
      _styleMats[k] = {
        core: mkGlow(cfg.core, 0.72, 1.7, 1.15),
        body: orbShader,
        solidBody: new T.MeshStandardMaterial({
          color: cfg.body, emissive: cfg.outer, emissiveIntensity: 0.58,
          roughness: 0.36, metalness: 0.32, flatShading: false
        }),
        outer: tailShader,
        ring: mkGlow(cfg.ring, 0.62, 2.0, 1.05, T.DoubleSide),
        tal: talMat
      };
    }
    return _styleMats[k];
  }
  function hazardGeo() {
    if (!_hazGeo) _hazGeo = new rt.THREE.CircleGeometry(1, 28);
    return _hazGeo;
  }
  function trailMaterial() {
    if (!_trailMat) _trailMat = new rt.THREE.MeshBasicMaterial({
      map: rt.art && rt.art.trailTex, transparent: true, opacity: 0.85, side: rt.THREE.DoubleSide,
      depthWrite: false, blending: rt.THREE.AdditiveBlending
    });
    return _trailMat;
  }

  function applyShotStyle(grp, styleKey) {
    const k = SHOT_STYLES[styleKey] ? styleKey : 'talisman';
    const cfg = SHOT_STYLES[k];
    const mats = getStyleMats(k);
    const u = grp.userData;
    u.style = k;
    u.core.material = mats.core;
    u.orb.material = mats.body;
    u.flame.material = mats.outer;
    u.wisp.material = mats.body;
    u.ring.material = mats.ring;
    u.ring2.material = mats.ring;
    u.talisman.material = mats.tal || mats.outer;
    u.feather.material = mats.solidBody || mats.body;
    u.wave.material = mats.ring;
    if (u.arrow) u.arrow.material = mats.solidBody || mats.body;
    if (u.frost) u.frost.material = mats.solidBody || mats.body;

    u.core.visible = (k !== 'wave' && k !== 'fanblade' && k !== 'talisman' && k !== 'gold');
    u.orb.visible = false;
    u.flame.visible = false;
    u.wisp.visible = false;
    u.ring.visible = false;
    u.ring2.visible = false;
    u.talisman.visible = false;
    u.feather.visible = false;
    u.wave.visible = false;
    if (u.arrow) u.arrow.visible = false;
    if (u.frost) u.frost.visible = false;

    if (k === 'fire' || k === 'soul') {
      /* 귀불 화염구 & 처녀귀신 원혼불: 동일한 3D 유선형 화염구 모형 (색상만 종족별 유지) */
      u.orb.visible = true;
      u.orb.position.set(0, 0, 0);
      u.orb.scale.set(1.05, 1.05, 1.05);
      u.flame.visible = true;
      u.flame.scale.set(1.15, 1.15, 1.35);
      u.ring.visible = false;
    } else if (k === 'talisman' || k === 'gold') {
      /* 무당령 살부적 / 금빛 패링 부적: 고지 한지 3D 회전 부적판 (패링 가능 금빛 부적은 3D 금박 후광 링으로 직관 표시) */
      u.talisman.visible = true;
      u.ring.visible = (k === 'gold');
      u.ring2.visible = false;
    } else if (k === 'sunfeather') {
      /* 삼족오 태양 깃털: 예리한 3D 태양 칼날 깃털 */
      u.feather.visible = true;
      u.ring.visible = false;
    } else if (k === 'foxorb') {
      /* 구미호 여우구슬: 보랏빛 수정 구슬 + 교차 회전하는 이중 여우불 고리 */
      u.orb.visible = true;
      u.orb.position.set(0, 0, 0);
      u.orb.scale.set(1.12, 1.12, 1.12);
      u.ring.visible = false;
      u.ring2.visible = false;
    } else if (k === 'jadebreath') {
      /* 이무기 독룡탄: 비취 독결정 + 화염 꼬리 + 고리 */
      u.orb.visible = true;
      u.orb.position.set(0, 0, 0);
      u.orb.scale.set(1.18, 1.18, 1.18);
      u.flame.visible = true;
      u.flame.scale.set(1.0, 1.0, 1.35);
      u.ring.visible = false;
    } else if (k === 'wave' || k === 'fanblade') {
      /* 보스 언월 횡참 / 쌍부채 초승달 3D 검기 파동 */
      u.wave.visible = true;
    } else if (k === 'arrow') {
      /* 혈월 궁수 3D 화살 + 후미 불꽃 꼬리 */
      if (u.arrow) u.arrow.visible = true;
      u.flame.visible = true;
      u.flame.scale.set(0.55, 0.55, 1.45);
    } else if (k === 'frostshard') {
      /* 빙승·빙결시련 3D 얼음 창 파편 */
      if (u.frost) u.frost.visible = true;
      u.ring.visible = true;
    }
    if (k !== 'soul') u.orb.position.set(0, 0, 0);
    grp.scale.setScalar(cfg.scale);
  }

  function takeShotMesh(styleKey) {
    ensureShotGeos();
    let grp = shotPool.pop();
    if (!grp) {
      grp = new rt.THREE.Group();
      const mats = getStyleMats('talisman');
      const core = new rt.THREE.Mesh(_coreGeo, mats.core);
      const orb = new rt.THREE.Mesh(_orbGeo, mats.body);
      const flame = new rt.THREE.Mesh(_flameConeGeo, mats.outer);
      flame.position.set(0, 0, -0.28);
      const wisp = new rt.THREE.Mesh(_wispGeo, mats.body);
      wisp.position.set(0, 0.14, 0);
      const ring = new rt.THREE.Mesh(_ringGeo, mats.ring);
      ring.rotation.x = Math.PI * 0.5;
      const ring2 = new rt.THREE.Mesh(_ring2Geo, mats.ring);
      ring2.rotation.set(Math.PI * 0.35, Math.PI * 0.25, 0);
      const talisman = new rt.THREE.Mesh(_talismanGeo, mats.tal || mats.outer);
      talisman.rotation.x = Math.PI * 0.32;
      const feather = new rt.THREE.Mesh(_featherGeo, mats.body);
      const wave = new rt.THREE.Mesh(_waveGeo, mats.outer);
      const arrow = new rt.THREE.Mesh(_arrowGeo, mats.body);
      const frost = new rt.THREE.Mesh(_frostGeo, mats.body);
      grp.add(core, orb, flame, wisp, ring, ring2, talisman, feather, wave, arrow, frost);
      grp.userData = {
        pooled: true, style: 'talisman',
        core, orb, flame, wisp, ring, ring2, talisman, feather, wave, arrow, frost
      };
    }
    applyShotStyle(grp, styleKey);
    grp.visible = true;
    if (grp.parent !== rt.three.scene) rt.three.scene.add(grp);
    return grp;
  }
  function releaseShotMesh(m) {
    if (!m) return;
    m.visible = false;
    if (shotPool.length < SHOT_POOL_MAX) shotPool.push(m);
    else if (m.parent) m.parent.remove(m);
  }
  function spawnShot(from, opts) {
    if (!rt.S || !rt.three) return null;
    while (rt.S.shots.length >= SHOT_POOL_MAX) {
      const old = rt.S.shots.shift();
      if (old && old.mesh) releaseShotMesh(old.mesh);
    }
    const o = opts || {};
    const styleKey = o.gold ? 'gold' : (o.style || 'talisman');
    const styleCfg = SHOT_STYLES[styleKey] || SHOT_STYLES.talisman;
    const kd = rt.CFG.zombieTypes.thrower || {};
    const spd = o.speed || kd.shotSpeed || rt.CFG.shotSpeed || 7.2;
    const y0 = o.y != null ? o.y : 0.92;
    const mesh = takeShotMesh(styleKey);
    mesh.position.set(from.x, y0, from.z);
    const d = Math.hypot(rt.S.hero.x - from.x, rt.S.hero.z - from.z) || 1;
    const vx = o.vx != null ? o.vx : (o.ang != null ? Math.cos(o.ang) * spd : (rt.S.hero.x - from.x) / d * spd);
    const vz = o.vz != null ? o.vz : (o.ang != null ? Math.sin(o.ang) * spd : (rt.S.hero.z - from.z) / d * spd);
    mesh.rotation.y = Math.atan2(vx, vz);
    const shot = {
      x: from.x, z: from.z, y: y0,
      vx: vx, vz: vz,
      t: 0, sparkT: 0,
      life: o.life || rt.CFG.shotLife || 3.2,
      r: o.r || rt.CFG.shotR || 0.42,
      dmg: o.dmg || rt.CFG.shotDmg || 1,
      gold: !!o.gold,
      style: styleKey,
      sparkHex: styleCfg.spark,
      hitMsg: o.hitMsg || styleCfg.msg,
      mesh: mesh
    };
    rt.S.shots.push(shot);
    if (rt.three.lights) rt.three.lights.burst(from.x, y0, from.z, { color: styleCfg.outer, intensity: 3.4, duration: 0.16, distance: 7 });
    if (rt.three.vfx3d) {
      rt.three.vfx3d.spawnSparks(from.x, from.z, 5, { color: styleCfg.spark, speed: 3.8 });
      rt.three.vfx3d.spawnSmokePlume(from.x, from.z, 1, { tint: styleKey === 'frostshard' ? 'snow' : 'soot', y: y0, scale: 0.45, life: 0.35, opacity: 0.38 });
    }
    return shot;
  }
  function stepShots(dt) {
    if (!rt.S || !rt.S.shots || !rt.S.shots.length) return;
    const list = rt.S.shots;
    let w = 0;
    for (let i = 0; i < list.length; i++) {
      const sh = list[i];
      sh.t += dt;
      if (sh.reflect) {
        const fly = stepReflectedShot(sh, dt);
        if (!fly && sh.mesh) { releaseShotMesh(sh.mesh); sh.mesh = null; }
        if (fly) list[w++] = sh;
        continue;
      }
      sh.x += sh.vx * dt;
      sh.z += sh.vz * dt;
      const py = (sh.y != null ? sh.y : 0.92) + Math.sin(sh.t * 11) * 0.08;
      if (sh.mesh) {
        sh.mesh.position.set(sh.x, py, sh.z);
        sh.mesh.rotation.y = Math.atan2(sh.vx, sh.vz);
        const u = sh.mesh.userData;
        if (u && u.ring) {
          u.ring.rotation.z += dt * 9.5;
          if (u.ring2 && u.ring2.visible) u.ring2.rotation.y -= dt * 8.2;
          if (u.orb && u.orb.visible) {
            u.orb.rotation.x += dt * 5.2; u.orb.rotation.y += dt * 4.4;
            if (u.orb.material && u.orb.material.uniforms && u.orb.material.uniforms.uTime) u.orb.material.uniforms.uTime.value = sh.t;
          }
          if (u.talisman && u.talisman.visible) u.talisman.rotation.z += dt * 11.0;
          if (u.feather && u.feather.visible) u.feather.rotation.z += dt * 12.0;
          if (u.flame && u.flame.visible) {
            const fl = 1.02 + Math.sin(sh.t * 20) * 0.10;
            u.flame.scale.set(fl, fl, 1.28);
            if (u.flame.material && u.flame.material.uniforms && u.flame.material.uniforms.uTime) u.flame.material.uniforms.uTime.value = sh.t;
          }
          if (u.wisp && u.wisp.visible) {
            const ws = 1.08 + Math.sin(sh.t * 20) * 0.16;
            u.wisp.scale.set(1.18, 1.25 * ws, 1.18);
            u.wisp.rotation.y += dt * 7.5;
          }
          const pulse = 1.0 + Math.sin(sh.t * 18) * 0.12;
          if (u.core && u.core.visible) u.core.scale.setScalar(pulse);
        }
      }
      sh.sparkT = (sh.sparkT || 0) + dt;
      if (sh.sparkT >= 0.07 && sh.mesh && sh.mesh.visible && rt.three && rt.three.vfx3d) {
        sh.sparkT = 0;
        rt.three.vfx3d.spawnSparks(sh.x, sh.z, 2, { color: sh.sparkHex || 0xc9a6ff, speed: 1.8 });
        rt.three.vfx3d.spawnSmokePlume(sh.x, sh.z, 1, { tint: sh.style === 'frostshard' ? 'snow' : 'soot', y: py, scale: 0.34, speed: 0.5, life: 0.28, opacity: 0.30, spread: 0.10 });
      }
      const reached = Math.hypot(rt.S.hero.x - sh.x, rt.S.hero.z - sh.z) <= (sh.r || rt.CFG.shotR || 0.42) + 0.55;
      if (reached) {
        const bossSpamming = !!(rt.S.boss && rt.S.boss.alive && (rt.S._bossDashSpamN || 0) >= 2 && !sh.gold);
        const canDashSlice = !!(rt.S.dash && !sh.isWave && !bossSpamming);
        if (canDashSlice && !sh.gold && !(rt.S.boss && rt.S.boss.alive && !sh.backTo)) {
          if (rt.three && rt.three.vfx3d) rt.three.vfx3d.spawnParryClash(sh.x, sh.z, { isJust: false, scale: 0.65 });
        } else if (sh.isWave || bossSpamming) {
          hurtForce(sh.dmg || rt.CFG.shotDmg || 18, sh.isWave ? rt.getActSkillNames((rt.S && rt.S.stage) ? rt.actOf(rt.S.stage.id) : 1).waveHit : (sh.hitMsg || '원거리 공격에 맞았습니다.'), { vuln: !!sh.isWave });
        } else if ((rt.S.iframe || 0) <= 0) {
          heroHurt(sh.dmg || rt.CFG.shotDmg || 1, sh.hitMsg || '원거리 공격에 맞았습니다.');
        }
      }
      const dead = sh.t >= sh.life || reached;
      if (dead && sh.mesh) { releaseShotMesh(sh.mesh); sh.mesh = null; }
      if (!dead) list[w++] = sh;
    }
    list.length = w;
  }

  let _hazardRuneTex = null;
  function getHazardRuneTex(T) {
    if (_hazardRuneTex) return _hazardRuneTex;
    if (typeof Image === 'undefined') {
      _hazardRuneTex = new T.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
      _hazardRuneTex.needsUpdate = true;
      return _hazardRuneTex;
    }
    _hazardRuneTex = new T.TextureLoader().load('assets/textures/vfx/hazard_rune_ring.png?v=v618');
    _hazardRuneTex.colorSpace = T.NoColorSpace;
    _hazardRuneTex.wrapS = T.ClampToEdgeWrapping;
    _hazardRuneTex.wrapT = T.ClampToEdgeWrapping;
    _hazardRuneTex.generateMipmaps = false;
    _hazardRuneTex.minFilter = T.LinearFilter;
    return _hazardRuneTex;
  }
  function takeHazardMesh() {
    let h = hazardPool.pop();
    const T = rt.THREE;
    if (!h) {
      const mat = new T.ShaderMaterial({
        uniforms: {
          uProgress: { value: 0 },
          uFade: { value: 1 },
          uTime: { value: 0 },
          uNoFlicker: { value: 0 },
          uRune: { value: getHazardRuneTex(T) },
          uRingCol: { value: new T.Color(rt.bossFx && rt.bossFx.cb ? 0xff8c24 : 0xff3b2f) },
        },
        vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
        fragmentShader: [
          'uniform float uProgress; uniform float uFade; uniform float uTime; uniform float uNoFlicker;',
          'uniform sampler2D uRune; uniform vec3 uRingCol; varying vec2 vUv;',
          'void main(){',
          '  vec2 p = (vUv - 0.5) * 2.0; float r = length(p);',
          '  if (r > 0.99) discard;',
          '  float cs = cos(uTime * 0.25), sn = sin(uTime * 0.25);',
          '  vec2 q = vec2(p.x * cs - p.y * sn, p.x * sn + p.y * cs) * 0.5 + 0.5;',
          '  vec4 t = texture2D(uRune, q);',
          '  float crit = smoothstep(0.78, 0.98, uProgress);',
          '  float pulse = mix(0.75 + 0.25 * sin(uTime * 37.7), 1.0, uNoFlicker);',
          '  float fillR = 0.24 + 0.66 * uProgress;',
          '  float fill = 1.0 - smoothstep(fillR - 0.03, fillR + 0.01, r);',
          '  vec3 ring = mix(uRingCol * 1.3, vec3(1.8, 1.55, 1.05) * pulse, crit);',
          '  vec3 col = ring * t.r + vec3(1.0, 0.42, 0.16) * t.g * (0.55 + 0.45 * fill) + vec3(1.0, 0.69, 0.29) * t.b;',
          '  float base = (1.0 - smoothstep(0.20, 0.90, r)) * 0.22;',
          '  float a = clamp(t.r * 0.9 + t.g * (0.35 + 0.45 * fill) + t.b * 0.8 + base, 0.0, 0.92) * uFade;',
          '  if (a < 0.01) discard;',
          '  gl_FragColor = vec4(col + vec3(0.48, 0.06, 0.07) * base, a);',
          '}'
        ].join('\n'),
        transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
      });
      const mesh = new T.Mesh(hazardGeo(), mat);
      mesh.rotation.x = -Math.PI / 2;
      mesh.renderOrder = 3;
      h = { mesh: mesh, mat: mat };
    }
    if (h.mat.uniforms) {
      if (h.mat.uniforms.uProgress) h.mat.uniforms.uProgress.value = 0;
      if (h.mat.uniforms.uFade) h.mat.uniforms.uFade.value = 1;
      if (h.mat.uniforms.uTime) h.mat.uniforms.uTime.value = 0;
      if (h.mat.uniforms.uRingCol) h.mat.uniforms.uRingCol.value.setHex(rt.bossFx && rt.bossFx.cb ? 0xff8c24 : 0xff3b2f);
    }
    h.mesh.visible = true;
    if (h.mesh.parent !== rt.three.scene) rt.three.scene.add(h.mesh);
    return h;
  }
  function releaseHazardMesh(mesh, mat) {
    if (mesh) {
      mesh.visible = false;
      if (hazardPool.length < HAZARD_POOL_MAX) hazardPool.push({ mesh: mesh, mat: mat });
      else if (mesh.parent) mesh.parent.remove(mesh);
    }
  }
  function spawnHazard(x, z, r, delay) {
    if (!rt.S || !rt.three) return null;
    const maxActive = Math.min(6, HAZARD_POOL_MAX);
    while (rt.S.hazards.length >= maxActive) {
      const old = rt.S.hazards.shift();
      if (old && old.mesh) releaseHazardMesh(old.mesh, old.mat);
    }
    const R = r || rt.CFG.hazardR || 2.5;
    const taken = takeHazardMesh();
    const mat = taken.mat, mesh = taken.mesh;
    const visR = R / 0.90;
    mesh.position.set(x, 0.06, z);
    mesh.scale.set(visR, visR, 1);
    const h = { x: x, z: z, r: R, t: 0, delay: delay != null ? delay : (rt.CFG.hazardDelay || 1.05), done: false, fadeT: 0, mesh: mesh, mat: mat, life: rt.CFG.hazardLife || 2.6 };
    rt.S.hazards.push(h);
    return h;
  }
  function stepHazards(dt) {
    if (!rt.S || !rt.S.hazards || !rt.S.hazards.length) return;
    const hList = rt.S.hazards;
    const noFlicker = ((rt.a11yShake && rt.a11yShake()) || (rt.reducedMotion && rt.reducedMotion())) ? 1 : 0;
    for (let hi = 0; hi < hList.length; hi++) {
      const h = hList[hi];
      if (h.done) {
        h.fadeT = Math.max(0, (h.fadeT || 0) - dt);
        if (h.mat && h.mat.uniforms && h.mat.uniforms.uFade) {
          h.mat.uniforms.uFade.value = Math.pow(h.fadeT / 0.25, 1.5);
        }
        if (h.fadeT <= 0) {
          if (h.mesh) { releaseHazardMesh(h.mesh, h.mat); h.mesh = null; }
          h.dead = true;
        }
        continue;
      }
      h.t += dt;
      const u = Math.min(1, h.t / Math.max(0.01, h.delay));
      if (h.mesh && h.mat && h.mat.uniforms) {
        const uni = h.mat.uniforms;
        if (uni.uProgress) uni.uProgress.value = u;
        if (uni.uTime) uni.uTime.value = h.t;
        if (uni.uFade) uni.uFade.value = Math.min(1, h.t / 0.12);
        if (uni.uNoFlicker) uni.uNoFlicker.value = noFlicker;
        const visR = h.r / 0.90;
        h.mesh.scale.set(visR, visR, 1);
      }
      if (h.t >= h.delay) {
        h.done = true;
        h.fadeT = 0.25;
        rt.bossFx.triggerHazardBlast(h.x, h.z, h.r);
        if (rt.three) {
          if (rt.three.lights) rt.three.lights.burst(h.x, 1.4, h.z, { color: 0xff5a36, intensity: 6.0, duration: 0.30, distance: 14 });
          if (rt.three.vfx3d) rt.three.vfx3d.spawnSparks(h.x, h.z, 16, { color: 0xff8a3c, speed: 7.2 });
          rt.triggerGroundCrackHeat(h.x, h.z, (h.r || 2.5) * 1.2, 0xff5a36);
        }
        if (rt.audio) rt.audio.explode();
        rt.S.shake = Math.max(rt.S.shake || 0, 0.4);
        if (rt.S.hero && Math.hypot(rt.S.hero.x - h.x, rt.S.hero.z - h.z) <= h.r + 0.4) hurtForce(rt.CFG.hazardDmg || 20, '혈월의 장판에 닿았습니다.', { vuln: true });
      }
    }
    let hw = 0;
    for (let hi = 0; hi < hList.length; hi++) { if (!hList[hi].dead) hList[hw++] = hList[hi]; }
    hList.length = hw;
  }
  function bossHazards(z) {
    const B = (rt.S.stage && rt.S.stage.boss) || {};
    const n = B.hazard || 0;
    if (!n || !rt.S) return;
    const bt = rt.bossTiming(), d0 = rt.CFG.hazardDelay || 1.05;
    const step = n > 1 ? Math.min(0.18, Math.max(0, bt.teleT + bt.chargeT - d0) / (n - 1)) : 0;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + Math.random() * 0.5;
      const rad = i === 0 ? 0 : 2.6 + Math.random() * 2.2;
      spawnHazard(rt.S.hero.x + Math.cos(a) * rad, rt.S.hero.z + Math.sin(a) * rad, (rt.CFG.hazardR || 2.5) * (0.8 + Math.random() * 0.3), d0 + i * step);
    }
  }

  return {
    shotGeo, shotMaterial, goldShotMaterial, hazardGeo, trailMaterial,
    takeShotMesh, releaseShotMesh, spawnShot, stepShots,
    takeHazardMesh, releaseHazardMesh, spawnHazard, stepHazards, bossHazards,
    shotPool, hazardPool
  };
}
