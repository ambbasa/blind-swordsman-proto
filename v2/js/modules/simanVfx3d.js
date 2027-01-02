export const BATTLE_SCAR_ACTIVE_CAP = 32;
export const BATTLE_SCAR_MIN_DUR = 24.0;
/**
 * v2/js/modules/simanVfx3d.js
 * Unified zero-GC PBR 3D Combat VFX Engine (Alderford terrain-hugging ARPG + Defilade physical impact)
 */
import * as THREE from 'three';
import { evalForwardCrescentFrame } from './slashHitfeel.js?v=v719';
import { createBossCombatVfxP2 } from './bossCombatVfxP2.js?v=v719';
import {
  SMOKE_TINTS, GROUND_MARK_MODES, SLASH_SEGMENTS,
  generateLightningTree, initVfxPools,
  spawnCrossGlint, spawnBossAfterimagePool, updateCrossAndAfterimages, clearCrossAndAfterimages, precompileVfxPools,
  spawnCoreGlowPool, stepCoreGlowPool,
} from './simanVfxPools.js?v=v719';

export class SimanVfx3D {
  constructor(scene, opts = {}) {
    this.scene = scene;
    this.quality = opts.quality || 'high';
    this.group = new THREE.Group();
    this.group.name = 'simanVfx3D';
    scene.add(this.group);
    this._elapsed = 0;

    this._tmpMat = new THREE.Matrix4();
    this._tmpPos = new THREE.Vector3();
    this._tmpQuat = new THREE.Quaternion();
    this._tmpScale = new THREE.Vector3();
    this._tmpEuler = new THREE.Euler();
    this._tmpCol = new THREE.Color();
    this._tmpCoreCol = new THREE.Color();

    initVfxPools(this);
    this._p2 = createBossCombatVfxP2(this.group);

    this._impact = { t: 0, dur: 0, seed: 1, mode: 'center', safe: false };
    this._flashTimes = [];
    this._lights = null;
    this._biome = { dustHex: SMOKE_TINTS.dust, debrisHex: 0x4b4642, smokeTint: 'dust' };
  }
  attachLights(lightPool) {
    this._lights = lightPool || null;
  }
  setBiomePalette(groundMode) {
    const gm = groundMode | 0;
    if (gm === 1) this._biome = { dustHex: 0x62666c, debrisHex: 0x555860, smokeTint: 'dust' };
    else if (gm === 3) this._biome = { dustHex: 0xc6d2dc, debrisHex: 0x3a3634, smokeTint: 'snow' };
    else if (gm === 4) this._biome = { dustHex: 0x2a282e, debrisHex: 0x24262e, smokeTint: 'soot' };
    else this._biome = { dustHex: SMOKE_TINTS.dust, debrisHex: 0x4b4642, smokeTint: 'dust' };
    return this._biome;
  }
  _spawnStrikeHalo(x, z, color, core, radius = 2.6, dur = 0.24) {
    if (this.quality === 'off') return;
    let slot = this._halos[0];
    for (let i = 0; i < this._halos.length; i++) {
      if (!this._halos[i].active) { slot = this._halos[i]; break; }
      if (this._halos[i].age > slot.age) slot = this._halos[i];
    }
    slot.active = true;
    slot.age = 0;
    slot.dur = dur;
    slot.r0 = radius * 0.38;
    slot.r1 = radius;
    slot.mesh.visible = true;
    slot.mesh.position.set(x, 0.09, z);
    slot.mesh.scale.set(slot.r0 * 2, 1, slot.r0 * 2);
    slot.mat.uniforms.uProgress.value = 0;
    slot.mat.uniforms.uColor.value.copy(color);
    slot.mat.uniforms.uCore.value.copy(core);
  }
  spawnLightning(from, to, opts = {}) {
    if (this.quality === 'off' || !from || !to) return;
    const color = new THREE.Color(opts.color != null ? opts.color : 0x589cff);
    const core = new THREE.Color(opts.core != null ? opts.core : 0xf4faff);
    const tree = generateLightningTree(from, to, opts);
    this._bolts.push({
      from: { x: from.x, y: from.y != null ? from.y : 1.0, z: from.z },
      to: { x: to.x, y: to.y != null ? to.y : 0.16, z: to.z },
      opts,
      tree,
      color,
      core,
      widthMul: opts.widthMul || 1.0,
      age: 0,
      hold: opts.hold != null ? opts.hold : 0.14,
      fade: opts.fade != null ? opts.fade : 0.20,
      rerollEvery: opts.rerollEvery != null ? opts.rerollEvery : 0.066,
      nextReroll: 0.066,
    });
    if (this._bolts.length > 14) this._bolts.shift();
    if ((to.y == null ? 0.16 : to.y) <= 0.95) {
      this._spawnStrikeHalo(to.x, to.z, color, core, opts.haloR || 2.8, (opts.hold || 0.14) + (opts.fade || 0.20));
    }
    this.spawnSparks(to.x, to.z, opts.sparks != null ? opts.sparks : 12, {
      y: to.y != null ? to.y : 0.25,
      color: opts.sparkColor || 0xffa83e,
      speed: 6.4,
    });
  }
  spawnSwirl(x, z, opts = {}) {
    if (this.quality === 'off') return;
    let slot = this._swirls[0];
    for (let i = 0; i < this._swirls.length; i++) {
      if (!this._swirls[i].active) { slot = this._swirls[i]; break; }
      if (this._swirls[i].age > slot.age) slot = this._swirls[i];
    }
    slot.active = true;
    slot.age = 0;
    slot.dur = opts.dur || 0.44;
    slot.r0 = opts.r0 || 1.8;
    slot.r1 = opts.r1 || 4.8;
    slot.mesh.visible = true;
    slot.mesh.position.set(x, opts.y != null ? opts.y : 0.24, z);
    slot.mesh.rotation.y = Math.random() * Math.PI * 2;
    slot.mat.uniforms.uProgress.value = 0;
    slot.mat.uniforms.uSeed.value = Math.random() * 20;
    slot.mat.uniforms.uInkCol.value.setHex(opts.inkHex != null ? opts.inkHex : 0x080c12);
    slot.mat.uniforms.uAccentCol.value.setHex(opts.accentHex != null ? opts.accentHex : 0x4eead0);
  }
  spawnSparks(x, z, count = 14, opts = {}) {
    if (this.quality === 'off') return;
    const col = this._tmpCol.set(opts.color != null ? opts.color : 0xffaa44);
    const y0 = opts.y != null ? opts.y : 0.55;
    const spd = opts.speed || 6.8;
    let spawned = 0;
    for (let i = 0; i < this._maxSparks && spawned < count; i++) {
      const s = this._sparks[i];
      if (s.active) continue;
      const a = Math.random() * Math.PI * 2;
      const sp = spd * (0.45 + Math.random() * 0.90);
      s.active = true;
      s.x = x + (Math.random() - 0.5) * 0.35;
      s.y = y0 + Math.random() * 0.30;
      s.z = z + (Math.random() - 0.5) * 0.35;
      s.vx = Math.cos(a) * sp;
      s.vy = 2.8 + Math.random() * 5.0;
      s.vz = Math.sin(a) * sp;
      s.age = 0;
      s.life = 0.28 + Math.random() * 0.30;
      s.w = 0.045 + Math.random() * 0.032;
      s.r = Math.min(1.0, col.r * 1.15);
      s.g = Math.min(1.0, col.g * 0.92);
      s.b = col.b * 0.65;
      spawned++;
    }
  }
  spawnInkTrail(from, to, count = 5) {
    if (this.quality === 'off' || !from || !to) return;
    let spawned = 0;
    for (let step = 0; step < count; step++) {
      const u = (step + 0.5) / count;
      const bx = from.x + (to.x - from.x) * u;
      const bz = from.z + (to.z - from.z) * u;
      for (let i = 0; i < this._maxBillows; i++) {
        const b = this._billows[i];
        if (b.active) continue;
        b.active = true;
        b.x = bx + (Math.random() - 0.5) * 0.4;
        b.y = 0.38 + Math.random() * 0.55;
        b.z = bz + (Math.random() - 0.5) * 0.4;
        b.vx = (from.x - to.x) * 0.10 + (Math.random() - 0.5) * 0.7;
        b.vy = 0.35 + Math.random() * 0.45;
        b.vz = (from.z - to.z) * 0.10 + (Math.random() - 0.5) * 0.7;
        b.age = 0;
        b.life = 0.34 + Math.random() * 0.22;
        b.s0 = 0.60 + Math.random() * 0.30;
        b.s1 = 1.55 + Math.random() * 0.55;
        b.rot = Math.random() * Math.PI * 2;
        b.vrot = (Math.random() - 0.5) * 2.0;
        spawned++;
        break;
      }
      if (spawned >= count) break;
    }
  }
    spawnSlashRibbon(from, to, opts = {}) {
    if (this.quality === 'off' || !from || !to) return null;
    let slot = this._slashes[0];
    for (let i = 0; i < this._slashes.length; i++) {
      if (!this._slashes[i].active) { slot = this._slashes[i]; break; }
      if (this._slashes[i].age > slot.age) slot = this._slashes[i];
    }
    const dx = to.x - from.x, dz = to.z - from.z;
    const len = Math.max(0.8, Math.hypot(dx, dz));
    const ux = dx / len, uz = dz / len;
    const nx = -uz, nz = ux;
    const width = (opts.width != null ? opts.width : (opts.isBoss ? 1.55 : 0.95)) * (opts.isBoss ? 1.0 : 1.15);
    const arcLift = opts.arcLift != null ? opts.arcLift : (opts.isBoss ? 0.95 : 0.68);
    const baseH = opts.height != null ? opts.height : (opts.isBoss ? 1.15 : 0.98);
    const sideSign = opts.side != null ? (opts.side >= 0 ? 1 : -1) : (Math.random() < 0.5 ? 1 : -1);
    const arr = slot.posArr;
    const tiltY = opts.tiltY != null ? opts.tiltY : (opts.straight ? 0.08 : 0.38);

    if (opts.straight) {
      for (let s = 0; s <= SLASH_SEGMENTS; s++) {
        const u = s / SLASH_SEGMENTS;
        const arc = Math.sin(u * Math.PI);
        const cx = from.x + dx * u;
        const cz = from.z + dz * u;
        const cy = Math.max(0.26, baseH + arcLift * arc * 0.20);
        const halfW = width * 0.5 * (0.28 + 0.72 * Math.pow(arc, 0.55));
        const rx = nx * sideSign * halfW, rz = nz * sideSign * halfW;
        const o = s * 6;
        arr[o] = cx - rx; arr[o + 1] = Math.max(0.16, cy - tiltY * 0.25); arr[o + 2] = cz - rz;
        arr[o + 3] = cx + rx; arr[o + 4] = cy + tiltY * 0.25; arr[o + 5] = cz + rz;
      }
    } else {
      const f = evalForwardCrescentFrame(from, to, opts);
      const rMul = opts.radiusMul != null ? opts.radiusMul : 1.0;
      const outerR = Math.min(4.2, Math.max(1.95, (opts.radius != null ? opts.radius : (width * 1.18 + (opts.isBoss ? 0.55 : 0.20))) * rMul));
      const roll0 = opts.roll0 != null ? opts.roll0 : -0.36 * sideSign;
      const roll1 = opts.roll1 != null ? opts.roll1 : 0.42 * sideSign;
      for (let s = 0; s <= SLASH_SEGMENTS; s++) {
        const u = s / SLASH_SEGMENTS;
        const ang = f.a0 + (f.a1 - f.a0) * u;
        const radX = Math.cos(ang), radZ = Math.sin(ang);
        const arc = Math.sin(u * Math.PI);
        const crescent = Math.pow(arc, 0.54);
        const rOut = outerR * (0.64 + 0.36 * crescent);
        const bandW = width * (0.14 + 0.86 * Math.pow(arc, 0.50));
        const rIn = Math.max(0.32, rOut - bandW);
        const roll = roll0 + (roll1 - roll0) * u;
        const swingDiag = (u - 0.5) * 2.0 * sideSign;
        const cy = Math.max(0.26, baseH + arcLift * Math.pow(arc, 0.82) * 0.34 + tiltY * swingDiag * 0.52);
        const yOff = Math.sin(roll) * bandW * 0.26;
        const o = s * 6;
        arr[o] = f.pivotX + radX * rIn; arr[o + 1] = Math.max(0.16, cy - yOff - 0.10 * crescent); arr[o + 2] = f.pivotZ + radZ * rIn;
        arr[o + 3] = f.pivotX + radX * rOut; arr[o + 4] = Math.max(0.22, cy + yOff + 0.18 * crescent); arr[o + 5] = f.pivotZ + radZ * rOut;
      }
    }
    slot.geo.attributes.position.needsUpdate = true;
    slot.active = true; slot.age = 0;
    slot.dur = opts.dur != null ? opts.dur : 0.36;
    slot.inkDur = opts.straight ? 0 : Math.max(0.42, Math.min(0.50, opts.lingerDur != null ? opts.lingerDur : 0.46));
    slot.mesh.visible = true;
    const seed = Math.random() * 24;
    const inkHex = opts.inkHex != null ? opts.inkHex : (opts.isBoss ? 0x160708 : 0x0b0e12);
    slot.mat.uniforms.uProgress.value = 0;
    slot.mat.uniforms.uSeed.value = seed;
    slot.mat.uniforms.uColor.value.setHex(opts.colorHex != null ? opts.colorHex : (opts.isBoss ? 0xd83b28 : 0x9fd8ff));
    slot.mat.uniforms.uCore.value.setHex(opts.coreHex != null ? opts.coreHex : (opts.isBoss ? 0xffe2be : 0xffffff));
    slot.mat.uniforms.uInk.value.setHex(inkHex);
    if (slot.mat.uniforms.uUseMask) slot.mat.uniforms.uUseMask.value = 0;
    if (slot.inkMesh) { slot.inkMesh.visible = !opts.straight; slot.inkMat.uniforms.uProgress.value = 0; slot.inkMat.uniforms.uSeed.value = seed; slot.inkMat.uniforms.uInk.value.setHex(inkHex); }
    if (!opts.straight) {
      const cgx = to.x + ux * (opts.isBoss ? 1.05 : 0.78);
      const cgz = to.z + uz * (opts.isBoss ? 1.05 : 0.78);
      spawnCoreGlowPool(this, cgx, baseH + 0.28, cgz, opts.colorHex != null ? opts.colorHex : 0xb8e8ff, opts.isBoss ? 3.2 : 2.35, Math.min(0.32, slot.dur * 0.82), opts.isBoss ? 0.32 : 0.26);
    }
    return slot.mesh;
  }
    spawnDebris(x, z, count = 10, opts = {}) {
    if (this.quality === 'off') return;
    const baseHex = opts.colorHex != null ? opts.colorHex : this._biome.debrisHex;
    const spd = opts.speed != null ? opts.speed : 5.6;
    const scaleMul = opts.scale != null ? opts.scale : 1.0;
    const y0 = opts.y != null ? opts.y : 0.28;
    let spawned = 0;
    let colorDirty = false;
    for (let i = 0; i < this._maxDebris && spawned < count; i++) {
      const db = this._debris[i];
      if (db.active) continue;
      const a = Math.random() * Math.PI * 2;
      const sp = spd * (0.42 + Math.random() * 0.88);
      db.active = true;
      db.x = x + (Math.random() - 0.5) * 0.45;
      db.y = y0 + Math.random() * 0.25;
      db.z = z + (Math.random() - 0.5) * 0.45;
      db.vx = Math.cos(a) * sp;
      db.vy = 3.2 + Math.random() * 4.8;
      db.vz = Math.sin(a) * sp;
      db.rx = Math.random() * 6.28;
      db.ry = Math.random() * 6.28;
      db.rz = Math.random() * 6.28;
      db.vrx = (Math.random() - 0.5) * 14;
      db.vry = (Math.random() - 0.5) * 14;
      db.vrz = (Math.random() - 0.5) * 14;
      const baseS = scaleMul * (0.65 + Math.random() * 0.95);
      db.sx = baseS * (0.7 + Math.random() * 0.7);
      db.sy = baseS * (0.5 + Math.random() * 0.6);
      db.sz = baseS * (0.7 + Math.random() * 0.7);
      db.age = 0;
      db.life = 0.85 + Math.random() * 0.65;
      if (this._debrisMesh.setColorAt) {
        const shade = 0.72 + Math.random() * 0.46;
        this._tmpCol.setHex(baseHex).multiplyScalar(shade);
        this._debrisMesh.setColorAt(i, this._tmpCol);
        colorDirty = true;
      }
      spawned++;
    }
    if (colorDirty && this._debrisMesh.instanceColor) {
      this._debrisMesh.instanceColor.needsUpdate = true;
    }
  }
    spawnSmokePlume(x, z, count = 6, opts = {}) {
    if (this.quality === 'off') return;
    const tintKey = opts.tint != null ? opts.tint : (opts.tintHex != null ? null : this._biome.smokeTint);
    const tintHex = typeof tintKey === 'string'
      ? (SMOKE_TINTS[tintKey] != null ? SMOKE_TINTS[tintKey] : this._biome.dustHex)
      : (opts.tintHex != null ? opts.tintHex : this._biome.dustHex);
    this._tmpCol.setHex(tintHex);
    const spd = opts.speed != null ? opts.speed : 2.1;
    const spread = opts.spread != null ? opts.spread : 0.65;
    const sMul = opts.scale != null ? opts.scale : 1.0;
    const lifeBase = opts.life != null ? opts.life : 0.78;
    const opacity = opts.opacity != null ? opts.opacity : 0.56;
    let spawned = 0;
    let tintDirty = false;
    for (let i = 0; i < this._maxPlumes && spawned < count; i++) {
      const p = this._plumes[i];
      if (p.active) continue;
      const a = Math.random() * Math.PI * 2;
      const sp = spd * (0.35 + Math.random() * 0.75);
      p.active = true;
      p.x = x + (Math.random() - 0.5) * spread * 2;
      p.y = (opts.y != null ? opts.y : 0.30) + Math.random() * 0.30;
      p.z = z + (Math.random() - 0.5) * spread * 2;
      p.vx = Math.cos(a) * sp;
      p.vy = 0.75 + Math.random() * 1.15;
      p.vz = Math.sin(a) * sp;
      p.age = 0;
      p.life = lifeBase * (0.8 + Math.random() * 0.45);
      p.s0 = (0.55 + Math.random() * 0.35) * sMul;
      p.s1 = (1.75 + Math.random() * 0.85) * sMul;
      p.rot = Math.random() * Math.PI * 2;
      p.vrot = (Math.random() - 0.5) * 1.15;
      p.opacity = opacity;
      const o3 = i * 3;
      this._pTint[o3] = this._tmpCol.r;
      this._pTint[o3 + 1] = this._tmpCol.g;
      this._pTint[o3 + 2] = this._tmpCol.b;
      tintDirty = true;
      spawned++;
    }
    if (tintDirty) this._plumeGeo.attributes.aTint.needsUpdate = true;
  }
    spawnGroundMark(x, z, opts = {}) {
    if (this.quality === 'off') return null;
    const slot = this._marks[this._markCursor % this._marks.length];
    this._markCursor = (this._markCursor + 1) % this._marks.length;
    const modeNum = typeof opts.mode === 'string'
      ? (GROUND_MARK_MODES[opts.mode] != null ? GROUND_MARK_MODES[opts.mode] : 0)
      : (opts.mode || 0);
    const radius = opts.radius != null ? opts.radius : 1.6;
    slot.active = true;
    slot.age = 0;
    slot.dur = opts.dur != null ? opts.dur : (modeNum === 1 ? 2.6 : (modeNum === 2 ? 2.2 : 3.6));
    slot.mesh.visible = true;
    slot.mesh.position.set(x, 0.036, z);
    slot.mesh.rotation.y = opts.rotY != null ? opts.rotY : Math.random() * Math.PI * 2;
    if (modeNum === 2) {
      slot.mesh.scale.set(radius * 2.2, 1, Math.max(0.65, radius * 0.72));
    } else {
      slot.mesh.scale.set(radius * 2, 1, radius * 2);
    }
    slot.mat.uniforms.uProgress.value = 0;
    slot.mat.uniforms.uMode.value = modeNum;
    slot.mat.uniforms.uSeed.value = Math.random() * 25;
    const defHex = modeNum === 1 ? 0x6cd8ff : (modeNum === 3 ? 0x3b1418 : 0xff6a28);
    slot.mat.uniforms.uColor.value.setHex(opts.colorHex != null ? opts.colorHex : defHex);
    return slot.mesh;
  }
    spawnBattleScar(x, z, opts = {}) {
    if (this.quality === 'off' || !this._scars || !this._scarGeo) return;
    let activeCnt = 0, oldestIdx = -1, oldestAge = -1;
    for (let i = 0; i < this._maxScars; i++) if (this._scars[i].active) { activeCnt++; if (this._scars[i].age > oldestAge) { oldestAge = this._scars[i].age; oldestIdx = i; } }
    /* v631 B4: 동시 유지 상한 8 → 32 (풀 48, 인스턴스 1드로우콜 유지) */
    const idx = (activeCnt >= BATTLE_SCAR_ACTIVE_CAP && oldestIdx >= 0) ? oldestIdx : (this._scarCursor % this._maxScars);
    if (activeCnt < BATTLE_SCAR_ACTIVE_CAP) this._scarCursor = (this._scarCursor + 1) % this._maxScars;
    const sc = this._scars[idx];
    let dur = opts.dur != null ? opts.dur : (4.0 + Math.random() * 0.6);
    /* 짧은 이동 궤적(<1.2s)은 그대로, 전투 흔적은 24초 이상 유지 후 서서히 페이드 */
    if (dur >= 1.2) dur = Math.max(dur, BATTLE_SCAR_MIN_DUR);
    sc.active = true;
    sc.age = 0;
    sc.dur = dur;
    const o3 = idx * 3, o2 = idx * 2;
    this._sPos[o3] = x; this._sPos[o3 + 1] = 0.075 + (idx % 5) * 0.0015; this._sPos[o3 + 2] = z;
    this._sRotScale[o3] = opts.rotY != null ? opts.rotY : Math.random() * Math.PI * 2;
    this._sRotScale[o3 + 1] = opts.length != null ? opts.length : (1.8 + Math.random() * 1.1);
    this._sRotScale[o3 + 2] = opts.width != null ? opts.width : (0.68 + Math.random() * 0.36);
    this._sLife[o2] = 0; this._sLife[o2 + 1] = dur;
    this._tmpCol.setHex(opts.colorHex != null ? opts.colorHex : 0x4a1e22);
    this._sCol[o3] = this._tmpCol.r; this._sCol[o3 + 1] = this._tmpCol.g; this._sCol[o3 + 2] = this._tmpCol.b;
    this._scarGeo.attributes.aScarPos.needsUpdate = true;
    this._scarGeo.attributes.aScarRotScale.needsUpdate = true;
    this._scarGeo.attributes.aScarLife.needsUpdate = true;
    this._scarGeo.attributes.aScarColor.needsUpdate = true;
  }
  getActiveScarCount() {
    if (!this._scars) return 0;
    let c = 0;
    for (let i = 0; i < this._scars.length; i++) if (this._scars[i].active) c++;
    return c;
  }
    spawnShockRing(x, z, opts = {}) {
    if (this.quality === 'off') return;
    let slot = this._rings[0];
    for (let i = 0; i < this._rings.length; i++) {
      if (!this._rings[i].active) { slot = this._rings[i]; break; }
      if (this._rings[i].age > slot.age) slot = this._rings[i];
    }
    slot.active = true;
    slot.age = 0;
    slot.dur = opts.dur != null ? opts.dur : 0.34;
    slot.r0 = opts.r0 != null ? opts.r0 : 0.4;
    slot.r1 = opts.r1 != null ? opts.r1 : 3.4;
    slot.mesh.visible = true;
    slot.mesh.position.set(x, opts.y != null ? opts.y : 0.12, z);
    slot.mesh.scale.set(slot.r0 * 2, 1, slot.r0 * 2);
    slot.mat.uniforms.uProgress.value = 0;
    slot.mat.uniforms.uColor.value.setHex(opts.colorHex != null ? opts.colorHex : 0x4eead0);
    slot.mat.uniforms.uCore.value.setHex(opts.coreHex != null ? opts.coreHex : 0xf4fffc);
  }
    syncWardDome(x, z, active, opts = {}) {
    if (!this._wardMesh) return;
    if (opts.hitPulse) this._wardPulse = 1.0;
    const show = !!(active && this.quality !== 'off');
    this._wardMesh.visible = show;
    if (!show) return;
    this._wardMesh.position.set(x, 1.05, z);
    const s = opts.scale != null ? opts.scale : 1.0;
    this._wardMesh.scale.set(s, s * 1.08, s);
    if (opts.colorHex != null) this._wardMat.uniforms.uColor.value.setHex(opts.colorHex);
    if (opts.rimHex != null) this._wardMat.uniforms.uRim.value.setHex(opts.rimHex);
    this._wardMat.uniforms.uTime.value = this._elapsed;
    this._wardMat.uniforms.uHitPulse.value = this._wardPulse;
  }
    syncGroundZones(clouds, susalPools, dt, inkSteps) {
    if (this.quality === 'off') {
      for (let i = 0; i < this._zones.length; i++) this._zones[i].mesh.visible = false;
    if (this._eliteRings) for (let i = 0; i < this._eliteRings.length; i++) this._eliteRings[i].mesh.visible = false;
    if (this._eliteLanes) for (let i = 0; i < this._eliteLanes.length; i++) this._eliteLanes[i].mesh.visible = false;
      return;
    }
    let idx = 0;
    const maxZ = this._zones.length;
    if (clouds && clouds.length) {
      for (let i = clouds.length - 1; i >= 0 && idx < maxZ; i--) {
        const cl = clouds[i];
        if (!cl || !(cl.t > 0)) continue;
        const z = this._zones[idx++];
        const r = Math.max(1.2, cl.r || 1.8);
        z.mesh.visible = true;
        z.mesh.position.set(cl.x, 0.042, cl.z);
        z.mesh.scale.set(r * 2.1, 1, r * 2.1);
        z.mat.uniforms.uTime.value = this._elapsed;
        z.mat.uniforms.uFade.value = Math.min(1, cl.t / 0.55);
        z.mat.uniforms.uMode.value = cl.kind === 'fire' ? 0 : 1;
      }
    }
    if (susalPools && susalPools.length) {
      for (let i = 0; i < susalPools.length && idx < maxZ; i++) {
        const pl = susalPools[i];
        if (!pl || !(pl.t > 0)) continue;
        const z = this._zones[idx++];
        const r = Math.max(1.4, pl.r || 1.85);
        z.mesh.visible = true;
        z.mesh.position.set(pl.x, 0.04, pl.z);
        z.mesh.scale.set(r * 2.0, 1, r * 2.0);
        z.mat.uniforms.uTime.value = this._elapsed;
        z.mat.uniforms.uFade.value = Math.min(1, pl.t / 0.55);
        z.mat.uniforms.uMode.value = 2;
      }
    }
    if (inkSteps && inkSteps.length) {
      for (let i = inkSteps.length - 1; i >= 0 && idx < maxZ; i--) {
        const st = inkSteps[i];
        if (!st || !(st.t > 0)) continue;
        const z = this._zones[idx++];
        const r = Math.max(1.2, st.r || 2.2);
        z.mesh.visible = true;
        z.mesh.position.set(st.x, 0.038, st.z);
        z.mesh.scale.set(r * 2.0, 1, r * 2.0);
        z.mat.uniforms.uTime.value = this._elapsed;
        z.mat.uniforms.uFade.value = Math.min(1, st.t / 0.55);
        z.mat.uniforms.uMode.value = 3;
      }
    }
    for (let i = idx; i < maxZ; i++) this._zones[i].mesh.visible = false;
    void dt;
  }
    spawnImpactBurst(x, z, opts = {}) {
    if (this.quality === 'off') return;
    if (opts.flash !== false || !opts.bossKill) {
      spawnCoreGlowPool(this, x, 1.05, z, opts.colorHex != null ? opts.colorHex : 0xffd26a, Math.min(3.2, (opts.radius || 2.2) * 1.10), 0.22, 0.28);
    }
    const radius = opts.radius != null ? opts.radius : 1.8;
    const colorHex = opts.colorHex != null ? opts.colorHex : 0xff8a38;
    const coreHex = opts.coreHex != null ? opts.coreHex : 0xfff0d0;
    const sparkCount = opts.sparkCount != null ? opts.sparkCount : 10;
    const debrisCount = opts.debrisCount != null ? opts.debrisCount : 6;
    const smokeCount = opts.smokeCount != null ? opts.smokeCount : 3;

    if (opts.flash !== false) {
      this._tmpCol.setHex(colorHex);
      this._tmpCoreCol.setHex(coreHex);
      this._spawnStrikeHalo(x, z, this._tmpCol, this._tmpCoreCol, Math.min(3.8, radius * 1.28), opts.flashDur || 0.18);
    }
    if (opts.ring) {
      this.spawnShockRing(x, z, { r0: 0.35, r1: radius * 1.15, colorHex, coreHex, dur: opts.ringDur || 0.28 });
    }
    if (sparkCount > 0) {
      this.spawnSparks(x, z, sparkCount, { color: opts.sparkColor != null ? opts.sparkColor : colorHex, speed: opts.sparkSpeed || 6.4 });
    }
    if (debrisCount > 0) {
      this.spawnDebris(x, z, debrisCount, {
        colorHex: opts.debrisColor != null ? opts.debrisColor : this._biome.debrisHex,
        speed: opts.debrisSpeed || 5.2,
        scale: opts.debrisScale || 0.95,
      });
    }
    if (smokeCount > 0) {
      this.spawnSmokePlume(x, z, smokeCount, {
        tint: opts.smokeTint || this._biome.smokeTint,
        tintHex: opts.smokeHex,
        scale: Math.max(0.7, radius * (opts.crater ? 0.62 : 0.48)),
        speed: opts.smokeSpeed || 1.9,
      });
    }
    if (opts.crater) {
      this.spawnGroundMark(x, z, { mode: 'crater', radius: radius * 0.95, colorHex, dur: opts.markDur || 3.0 });
    }
    if (this._lights) {
      this._lights.burst(x, 1.45, z, { color: opts.lightColor != null ? opts.lightColor : coreHex, intensity: Math.min(12.5, 6.2 + radius * 1.45), duration: 0.20, distance: 15 });
    }
    if (opts.markMode) {
      this.spawnGroundMark(x, z, { mode: opts.markMode, radius: radius * 0.9, colorHex, dur: opts.markDur || 2.8 });
    }
  }
  spawnDashWake(from, to, opts = {}) {
    if (this.quality === 'off' || !from || !to) return;
    const count = opts.count != null ? opts.count : 4;
    this.spawnInkTrail(from, to, count);
    const dustHex = opts.dustHex != null ? opts.dustHex : this._biome.dustHex;
    for (let i = 1; i <= count; i++) {
      const u = i / (count + 1);
      const px = from.x + (to.x - from.x) * u;
      const pz = from.z + (to.z - from.z) * u;
      this.spawnSmokePlume(px, pz, 1, { tintHex: dustHex, y: 0.14, scale: 0.68, speed: 0.9, life: 0.48, opacity: 0.34, spread: 0.25 });
    }
    const midX = (from.x + to.x) * 0.5, midZ = (from.z + to.z) * 0.5;
    const ang = Math.atan2(to.z - from.z, to.x - from.x);
    const wakeCol = (opts.colorHex != null && opts.elementTrail) ? opts.colorHex : 0x38f2be;
    this.spawnBattleScar(midX, midZ, {
      rotY: -ang, length: Math.min(4.2, Math.max(1.6, Math.hypot(to.x - from.x, to.z - from.z) * 0.50)),
      width: 0.24, colorHex: wakeCol, dur: 0.48,
    });
    this.spawnSparks(midX, midZ, 4, { y: 0.32, color: wakeCol, speed: 2.6 });
  }
  _spawnCrossGlint(x, y, z, size, dur) { spawnCrossGlint(this, x, y, z, size, dur); }
  spawnBossAfterimage(from, to, obj, opts) { spawnBossAfterimagePool(this, from, to, obj, opts); }
  precompile(renderer, camera, rtTarget) { precompileVfxPools(this, renderer, camera, rtTarget); }

  spawnParryClash(x, z, opts = {}) {
    if (this.quality === 'off') return;
    const isJust = !!opts.isJust;
    const sc = opts.scale != null ? opts.scale : 1.0;
    this.spawnShockRing(x, z, { r0: 0.25 * sc, r1: (isJust ? 2.4 : 1.7) * sc, colorHex: isJust ? 0xffc83a : 0xffe2a0, coreHex: 0xffffff, dur: isJust ? 0.30 : 0.22 });
    this.spawnSparks(x, z, isJust ? 12 : 8, { y: 1.05, color: isJust ? 0xfff1b0 : 0xffd36a, speed: isJust ? 8.0 : 6.5 });
    this._tmpCol.setHex(isJust ? 0xffd36a : 0xfff4dc);
    this._tmpCoreCol.setHex(0xffffff);
    this._spawnStrikeHalo(x, z, this._tmpCol, this._tmpCoreCol, (isJust ? 1.8 : 1.3) * sc, 0.10);
    this._spawnCrossGlint(x, 1.1, z, (isJust ? 2.8 : 2.0) * sc, 0.10);
    if (this._lights) this._lights.burst(x, 1.3, z, { color: isJust ? 0xffd36a : 0xfff1d0, intensity: (isJust ? 3.2 : 2.2) * sc, duration: isJust ? 0.14 : 0.10, distance: 7 });
  }
  spawnCleaveNova(x, z, opts = {}) {
    if (this.quality === 'off') return;
    const R = opts.radius != null ? opts.radius : 12;
    const isIce = !!opts.ice;
    const colHex = isIce ? 0x8fe6ff : 0x3fd8ff;
    this._tmpCol.setHex(colHex);
    this._tmpCoreCol.setHex(0xffffff);
    this._spawnStrikeHalo(x, z, this._tmpCol, this._tmpCoreCol, 4.2, 0.16);
    const base = Math.random() * Math.PI * 2;
    for (let i = 0; i < 3; i++) {
      const a = base + i * (Math.PI * 2 / 3), rr = R * 0.55 * 0.55;
      this.spawnSlashRibbon({ x: x + Math.cos(a - 0.9) * rr, z: z + Math.sin(a - 0.9) * rr }, { x: x + Math.cos(a + 0.9) * rr, z: z + Math.sin(a + 0.9) * rr }, { width: 1.75, arcLift: 1.0, bowMul: 0.42, side: i % 2 ? -1 : 1, colorHex: colHex, coreHex: 0xffffff, inkHex: 0x08121a, dur: 0.36 });
    }
    this.spawnShockRing(x, z, { r0: 0.8, r1: R * 0.9, colorHex: colHex, coreHex: 0xffffff, dur: 0.42 });
    this.spawnShockRing(x, z, { r0: 0.6, r1: R * 0.7, colorHex: 0x7fe4ff, coreHex: 0xffffff, dur: 0.41 });
    this.spawnSparks(x, z, 28, { y: 0.7, color: isIce ? 0xd8f6ff : 0xffdca0, speed: 10.5 });
    this.spawnDebris(x, z, 14, { colorHex: isIce ? 0x8ccbe6 : 0x484440, speed: 8.2, scale: 1.15 });
    this.spawnSmokePlume(x, z, 12, { tint: isIce ? 'snow' : 'soot', scale: 2.0, speed: 4.2, spread: 1.8, life: 1.0 });
    this.spawnGroundMark(x, z, { mode: isIce ? 'frost' : 'stain', radius: R * 0.42, colorHex: isIce ? 0x8fe6ff : 0x1a242c, dur: 2.6 });
    for (let li = 0; li < 2; li++) {
      const la = base + li * Math.PI + (Math.random() - 0.5) * 0.45;
      this.spawnLightning({ x, y: 1.2, z }, { x: x + Math.cos(la) * R * 0.7, y: 0.14, z: z + Math.sin(la) * R * 0.7 }, { color: colHex, core: 0xf4fbff, hold: 0.10, fade: 0.14, sparks: 4, widthMul: 1.0, haloR: 2.2 });
    }
    if (this._lights) this._lights.burst(x, 2.2, z, { color: isIce ? 0xb8f0ff : 0x7fe4ff, intensity: 16.0, duration: 0.40, distance: 22 });
  }
  triggerImpactFrame(opts = {}) { this._impact.dur = Math.min(0.08, opts.dur || 0.06); this._impact.t = this._impact.dur; this._impact.safe = true; }
  drawImpactFrame() {}

  update(dt) {
    const d = Math.min(0.05, Number(dt || 0.016));
    this._elapsed += d;

    /* 1) Lightning ribbon strips */
    let segCount = 0;
    const pushRibbonPairs = (pairs, coreCol, glowCol, halfW, bright, bAge, bGrowT, arrScale) => {
      const pCount = Math.max(1, pairs.length * 0.5);
      for (let j = 0; j < pairs.length && segCount < this._maxBoltSegs; j += 2) {
        const p0 = pairs[j], p1 = pairs[j + 1];
        const vBase = segCount * 4;
        const pos = this._bSegPos, oth = this._bSegOther;
        const hw = this._bSegHalfW, cc = this._bSegCore, gc = this._bSegGlow, br = this._bSegBright;
        const ar = this._bSegArrive, mt = this._bSegMeta;
        const a0 = Math.min(1, ((j * 0.5) / pCount) * arrScale);
        const a1 = Math.min(1, (((j * 0.5) + 1) / pCount) * arrScale);
        for (let k = 0; k < 2; k++) {
          const vi = vBase + k, o3 = vi * 3, o2 = vi * 2;
          pos[o3] = p0[0]; pos[o3 + 1] = p0[1]; pos[o3 + 2] = p0[2];
          oth[o3] = p1[0]; oth[o3 + 1] = p1[1]; oth[o3 + 2] = p1[2];
          hw[vi] = halfW;
          cc[o3] = coreCol.r; cc[o3 + 1] = coreCol.g; cc[o3 + 2] = coreCol.b;
          gc[o3] = glowCol.r; gc[o3 + 1] = glowCol.g; gc[o3 + 2] = glowCol.b;
          br[vi] = bright; ar[vi] = a0; mt[o2] = bAge; mt[o2 + 1] = bGrowT;
        }
        for (let k = 2; k < 4; k++) {
          const vi = vBase + k, o3 = vi * 3, o2 = vi * 2;
          pos[o3] = p1[0]; pos[o3 + 1] = p1[1]; pos[o3 + 2] = p1[2];
          oth[o3] = p0[0]; oth[o3 + 1] = p0[1]; oth[o3 + 2] = p0[2];
          hw[vi] = -halfW;
          cc[o3] = coreCol.r; cc[o3 + 1] = coreCol.g; cc[o3 + 2] = coreCol.b;
          gc[o3] = glowCol.r; gc[o3 + 1] = glowCol.g; gc[o3 + 2] = glowCol.b;
          br[vi] = bright; ar[vi] = a1; mt[o2] = bAge; mt[o2 + 1] = bGrowT;
        }
        segCount++;
      }
    };
    for (let i = this._bolts.length - 1; i >= 0; i--) {
      const b = this._bolts[i];
      b.age += d;
      if (b.growT == null) {
        const bdx = b.to.x - b.from.x, bdy = (b.to.y || 0) - (b.from.y || 0), bdz = b.to.z - b.from.z;
        b.growT = Math.min(0.085, 0.028 + 0.012 * Math.hypot(bdx, bdy, bdz));
      }
      if (b.age >= b.hold + b.fade) { this._bolts.splice(i, 1); continue; }
      if (b.age < b.hold && b.age >= b.nextReroll) {
        b.nextReroll += b.rerollEvery;
        b.tree = generateLightningTree(b.from, b.to, b.opts);
      }
      const bright = b.age < b.hold ? 1.0 : Math.pow(1.0 - (b.age - b.hold) / Math.max(0.01, b.fade), 1.5);
      const wm = b.widthMul || 1.0;
      pushRibbonPairs(b.tree.trunkPairs, b.core, b.color, 0.22 * wm, bright * 1.22, b.age, b.growT, 1.0);
      pushRibbonPairs(b.tree.forkPairs, b.core, b.color, 0.12 * wm, bright * 0.90, b.age, b.growT, 0.85);
      pushRibbonPairs(b.tree.twigPairs, b.core, b.color, 0.07 * wm, bright * 0.70, b.age, b.growT, 0.95);
    }
    this._coreGeo.setDrawRange(0, segCount * 6);
    if (segCount > 0) {
      this._coreGeo.attributes.position.needsUpdate = true;
      this._coreGeo.attributes.aOther.needsUpdate = true;
      this._coreGeo.attributes.aHalfW.needsUpdate = true;
      this._coreGeo.attributes.aCoreCol.needsUpdate = true;
      this._coreGeo.attributes.aGlowCol.needsUpdate = true;
      this._coreGeo.attributes.aBright.needsUpdate = true;
      this._coreGeo.attributes.aArrive.needsUpdate = true;
      this._coreGeo.attributes.aBoltMeta.needsUpdate = true;
    }
    stepCoreGlowPool(this, d);
    /* 2) Flash halos */
    for (let i = 0; i < this._halos.length; i++) {
      const hl = this._halos[i];
      if (!hl.active) continue;
      hl.age += d;
      const p = hl.age / hl.dur;
      if (p >= 1) { hl.active = false; hl.mesh.visible = false; continue; }
      const ease = 1 - Math.pow(1 - p, 2.5);
      const rad = hl.r0 + (hl.r1 - hl.r0) * ease;
      hl.mesh.scale.set(rad * 2, 1, rad * 2);
      hl.mat.uniforms.uProgress.value = p;
    }
    /* 3) Velocity-stretched ember sparks (incandescent white-gold -> molten orange -> dark ember) */
    let spCount = 0;
    for (let i = 0; i < this._maxSparks; i++) {
      const s = this._sparks[i];
      if (!s.active) continue;
      s.age += d;
      if (s.age >= s.life) { s.active = false; continue; }
      s.vy -= 11.8 * d;
      const drag = Math.max(0, 1 - 1.2 * d);
      s.vx *= drag; s.vy *= drag; s.vz *= drag;
      s.x += s.vx * d; s.y += s.vy * d; s.z += s.vz * d;
      if (s.y < 0.04) { s.y = 0.04; s.vy = Math.abs(s.vy) * 0.36; s.vx *= 0.72; s.vz *= 0.72; }
      const u = 1.0 - s.age / s.life;
      const tail = 0.042;
      const tx = s.x - s.vx * tail;
      const ty = Math.max(0.02, s.y - s.vy * tail);
      const tz = s.z - s.vz * tail;
      const cr = Math.min(1.35, s.r * (0.65 + 0.72 * u));
      const cg = Math.min(1.18, s.g * Math.pow(u, 1.55));
      const cb = Math.min(1.0, s.b * Math.pow(u, 2.6));
      const vBase = spCount * 4;
      const hw = s.w * (0.50 + 0.65 * u);
      const br = Math.min(1.32, 0.30 + u * 1.08);
      for (let k = 0; k < 2; k++) {
        const vi = vBase + k, o3 = vi * 3;
        this._sparkPos[o3] = s.x; this._sparkPos[o3 + 1] = s.y; this._sparkPos[o3 + 2] = s.z;
        this._sparkOther[o3] = tx; this._sparkOther[o3 + 1] = ty; this._sparkOther[o3 + 2] = tz;
        this._sparkHalfW[vi] = hw;
        this._sparkCol[o3] = cr; this._sparkCol[o3 + 1] = cg; this._sparkCol[o3 + 2] = cb;
        this._sparkBright[vi] = br;
      }
      for (let k = 2; k < 4; k++) {
        const vi = vBase + k, o3 = vi * 3;
        this._sparkPos[o3] = tx; this._sparkPos[o3 + 1] = ty; this._sparkPos[o3 + 2] = tz;
        this._sparkOther[o3] = s.x; this._sparkOther[o3 + 1] = s.y; this._sparkOther[o3 + 2] = s.z;
        this._sparkHalfW[vi] = -hw;
        this._sparkCol[o3] = cr * 0.72; this._sparkCol[o3 + 1] = cg * 0.42; this._sparkCol[o3 + 2] = cb * 0.22;
        this._sparkBright[vi] = br * 0.72;
      }
      spCount++;
    }
    this._sparkGeo.setDrawRange(0, spCount * 6);
    if (spCount > 0) {
      this._sparkGeo.attributes.position.needsUpdate = true;
      this._sparkGeo.attributes.aOther.needsUpdate = true;
      this._sparkGeo.attributes.aHalfW.needsUpdate = true;
      this._sparkGeo.attributes.aColor.needsUpdate = true;
      this._sparkGeo.attributes.aBright.needsUpdate = true;
    }
    /* 4) Dry-brush billows */
    let bDirty = false;
    for (let i = 0; i < this._maxBillows; i++) {
      const b = this._billows[i];
      if (!b.active) {
        if (this._bAlpha[i] !== 0) { this._bAlpha[i] = 0; bDirty = true; }
        continue;
      }
      b.age += d;
      if (b.age >= b.life) { b.active = false; this._bAlpha[i] = 0; bDirty = true; continue; }
      const u = b.age / b.life;
      b.x += b.vx * d; b.y += b.vy * d; b.z += b.vz * d;
      b.rot += b.vrot * d;
      this._bPos[i * 3] = b.x; this._bPos[i * 3 + 1] = b.y; this._bPos[i * 3 + 2] = b.z;
      this._bScale[i] = b.s0 + (b.s1 - b.s0) * Math.sqrt(u);
      this._bAlpha[i] = Math.sin(Math.min(1, u * 4.0) * Math.PI * 0.5) * (1.0 - u) * 0.48;
      this._bRot[i] = b.rot;
      bDirty = true;
    }
    if (bDirty) {
      this._billowGeo.attributes.aPos.needsUpdate = true;
      this._billowGeo.attributes.aScale.needsUpdate = true;
      this._billowGeo.attributes.aAlpha.needsUpdate = true;
      this._billowGeo.attributes.aRot.needsUpdate = true;
    }
    /* 5) Swirls */
    for (let i = 0; i < this._swirls.length; i++) {
      const sw = this._swirls[i];
      if (!sw.active) continue;
      sw.age += d;
      const p = sw.age / sw.dur;
      if (p >= 1) { sw.active = false; sw.mesh.visible = false; continue; }
      const ease = 1 - Math.pow(1 - p, 2.2);
      const rad = sw.r0 + (sw.r1 - sw.r0) * ease;
      sw.mesh.scale.set(rad * 2, 1, rad * 2);
      sw.mat.uniforms.uProgress.value = p;
    }
    /* 6) 3D Arched PBR Blade Slash Ribbons */
    for (let i = 0; i < this._slashes.length; i++) {
      const sl = this._slashes[i];
      if (!sl.active) continue;
      sl.age += d;
      const p = sl.age / sl.dur;
      const ip = sl.inkDur > 0 ? (sl.age / sl.inkDur) : 1;
      if (p >= 1 && ip >= 1) { sl.active = false; sl.mesh.visible = false; if (sl.inkMesh) sl.inkMesh.visible = false; continue; }
      sl.mesh.visible = p < 1;
      if (p < 1) sl.mat.uniforms.uProgress.value = p;
      if (sl.inkMesh) { sl.inkMesh.visible = ip < 1; if (ip < 1) sl.inkMat.uniforms.uProgress.value = ip; }
    }
    if (this._inkSplatters) this._inkSplatters.step(d);
    if (this._p2) this._p2.step(d);

    /* 7) 3D Instanced PBR Ballistic Debris */
    let dbCount = 0;
    for (let i = 0; i < this._maxDebris; i++) {
      const db = this._debris[i];
      if (!db.active) continue;
      db.age += d;
      if (db.age >= db.life) { db.active = false; continue; }
      db.vy -= 17.5 * d;
      db.x += db.vx * d; db.y += db.vy * d; db.z += db.vz * d;
      if (db.y < 0.05) {
        db.y = 0.05;
        db.vy = Math.abs(db.vy) * 0.34;
        db.vx *= 0.62; db.vz *= 0.62;
        db.vrx *= 0.65; db.vry *= 0.65; db.vrz *= 0.65;
        if (db.vy < 0.35) db.vy = 0;
      }
      db.rx += db.vrx * d; db.ry += db.vry * d; db.rz += db.vrz * d;
      const u = db.age / db.life;
      const shrink = u > 0.72 ? (1.0 - (u - 0.72) / 0.28) : 1.0;
      this._tmpPos.set(db.x, db.y, db.z);
      this._tmpEuler.set(db.rx, db.ry, db.rz);
      this._tmpQuat.setFromEuler(this._tmpEuler);
      this._tmpScale.set(db.sx * shrink, db.sy * shrink, db.sz * shrink);
      this._tmpMat.compose(this._tmpPos, this._tmpQuat, this._tmpScale);
      this._debrisMesh.setMatrixAt(dbCount++, this._tmpMat);
    }
    this._debrisMesh.count = dbCount;
    if (dbCount > 0 && this._debrisMesh.instanceMatrix) {
      this._debrisMesh.instanceMatrix.needsUpdate = true;
    }
    /* 8) Volumetric Grounded Dust / Smoke Plumes */
    let pDirty = false;
    for (let i = 0; i < this._maxPlumes; i++) {
      const p = this._plumes[i];
      if (!p.active) {
        if (this._pAlpha[i] !== 0) { this._pAlpha[i] = 0; pDirty = true; }
        continue;
      }
      p.age += d;
      if (p.age >= p.life) { p.active = false; this._pAlpha[i] = 0; pDirty = true; continue; }
      const u = p.age / p.life;
      const drag = Math.max(0, 1 - 1.8 * d);
      p.vx *= drag; p.vz *= drag;
      p.vy *= Math.max(0, 1 - 0.6 * d);
      p.x += p.vx * d; p.y += p.vy * d; p.z += p.vz * d;
      p.rot += p.vrot * d;
      const o3 = i * 3;
      this._pPos[o3] = p.x; this._pPos[o3 + 1] = p.y; this._pPos[o3 + 2] = p.z;
      this._pScale[i] = p.s0 + (p.s1 - p.s0) * Math.pow(u, 0.65);
      this._pAlpha[i] = Math.sin(Math.min(1, u * 5.0) * Math.PI * 0.5) * Math.pow(1.0 - u, 1.35) * p.opacity;
      this._pRot[i] = p.rot;
      pDirty = true;
    }
    if (pDirty) {
      this._plumeGeo.attributes.aPos.needsUpdate = true;
      this._plumeGeo.attributes.aScale.needsUpdate = true;
      this._plumeGeo.attributes.aAlpha.needsUpdate = true;
      this._plumeGeo.attributes.aRot.needsUpdate = true;
    }
    /* 9) Terrain-Hugging Ground Marks */
    for (let i = 0; i < this._marks.length; i++) {
      const mk = this._marks[i];
      if (!mk.active) continue;
      mk.age += d;
      const p = mk.age / mk.dur;
      if (p >= 1) { mk.active = false; mk.mesh.visible = false; continue; }
      mk.mat.uniforms.uProgress.value = p;
    }
    /* 10) Terrain-Aligned Shockwave Rings */
    for (let i = 0; i < this._rings.length; i++) {
      const rg = this._rings[i];
      if (!rg.active) continue;
      rg.age += d;
      const p = rg.age / rg.dur;
      if (p >= 1) { rg.active = false; rg.mesh.visible = false; continue; }
      const ease = 1 - Math.pow(1 - p, 2.8);
      const rad = rg.r0 + (rg.r1 - rg.r0) * ease;
      rg.mesh.scale.set(rad * 2, 1, rad * 2);
      rg.mat.uniforms.uProgress.value = p;
    }
    /* 11) Ward dome pulse decay */
    if (this._wardPulse > 0) {
      this._wardPulse = Math.max(0, this._wardPulse - d * 3.8);
      this._wardMat.uniforms.uHitPulse.value = this._wardPulse;
    }
    /* 12) v596 Instanced Battle Scars update */
    if (this._scars && this._scarGeo) {
      let sDirty = false;
      for (let i = 0; i < this._maxScars; i++) {
        const sc = this._scars[i];
        if (!sc.active) continue;
        sc.age += d;
        if (sc.age >= sc.dur) { sc.active = false; this._sLife[i * 2] = sc.dur; sDirty = true; continue; }
        this._sLife[i * 2] = sc.age;
        sDirty = true;
      }
      if (sDirty) this._scarGeo.attributes.aScarLife.needsUpdate = true;
    }
    updateCrossAndAfterimages(this, d);
  }
    syncEliteGimmicks(zombies, cfg, dt = 0.016) {
    if (!this._eliteRings || !this._eliteLanes) return;
    let rIdx = 0;
    let lIdx = 0;
    const t = this._elapsed || 0;
    const reach = (cfg && cfg.eliteRush) ? (cfg.eliteRush.speed * cfg.eliteRush.duration) : 6.2;
    if (zombies && zombies.length && this.quality !== 'off') {
      for (let i = 0; i < zombies.length; i++) {
        const z = zombies[i];
        if (!z || !z.alive || z.isBoss) continue;
        if (z.elite && z.eliteAttr === 'rush' && z.rushState === 'tele' && z.rushDir && lIdx < this._eliteLanes.length) {
          const ln = this._eliteLanes[lIdx++];
          const ang = Math.atan2(z.rushDir.z, z.rushDir.x);
          ln.mesh.visible = true;
          ln.mesh.position.set(z.x + z.rushDir.x * reach * 0.5, 0.09, z.z + z.rushDir.z * reach * 0.5);
          ln.mesh.rotation.y = -ang;
          ln.mesh.scale.set(reach, 1, 1.35);
          ln.mat.uniforms.uTime.value = t;
          const teleLeft = z.rushT != null ? z.rushT : 0.18;
          ln.mat.uniforms.uUrgency.value = Math.max(0, Math.min(1, 1.0 - teleLeft / 0.45));
        }
        let mode = -1;
        let rad = (z.r || 0.72) + 0.9;
        let rotY = 0;
        let broken = 0;
        if (z.elite && z.eliteAttr === 'shield') {
          mode = 0;
          rad = (z.r || 0.72) + 1.05;
          rotY = -(z.faceAng || 0);
          broken = z.shieldBroken ? 1.0 : 0.0;
        } else if ((z.elite && z.eliteAttr === 'ward') || (z._wardShield || 0) > 0) {
          mode = 1;
          rad = (z.r || 0.72) + 0.75;
        } else if (z.elite && z.eliteAttr === 'fog') {
          mode = 2;
          rad = 2.6;
        } else if (z.splitTwin || (z.elite && z.eliteAttr === 'split')) {
          mode = 3;
          rad = (z.r || 0.72) + 0.85;
        }
        if (mode >= 0 && rIdx < this._eliteRings.length) {
          const slot = this._eliteRings[rIdx++];
          slot.mesh.visible = true;
          slot.mesh.position.set(z.x, 0.08, z.z);
          slot.mesh.rotation.y = rotY;
          slot.mesh.scale.set(rad * 2, 1, rad * 2);
          slot.mat.uniforms.uTime.value = t;
          slot.mat.uniforms.uMode.value = mode;
          slot.mat.uniforms.uSeed.value = (z.id || i) * 1.7;
          slot.mat.uniforms.uBroken.value = broken;
        }
      }
    }
    for (let i = rIdx; i < this._eliteRings.length; i++) this._eliteRings[i].mesh.visible = false;
    for (let i = lIdx; i < this._eliteLanes.length; i++) this._eliteLanes[i].mesh.visible = false;
  }
  spawnInkSplatter(x, z, opts = {}) { return (this.quality === 'off' || !this._inkSplatters) ? null : this._inkSplatters.spawn(x, z, opts); }
  syncHeroFootRing(x, z, st, dt, vis) { if (this._p2) this._p2.syncHeroFootRing(x, z, st, dt, vis && this.quality !== 'off'); }
  spawnLifestealOrbs(fx, fz, tgt, o) { return (this.quality === 'off' || !this._p2) ? 0 : this._p2.spawnLifestealOrbs(fx, fz, tgt, o); }
  spawnShockwaveDust(x, z, o) { return (this.quality === 'off' || !this._p2) ? null : this._p2.spawnShockwaveDust(x, z, o); }
  clear() {
    this._bolts.length = 0;
    this._coreGeo.setDrawRange(0, 0);
    for (let i = 0; i < this._halos.length; i++) { this._halos[i].active = false; this._halos[i].mesh.visible = false; }
    for (let i = 0; i < this._maxSparks; i++) this._sparks[i].active = false;
    this._sparkGeo.setDrawRange(0, 0);
    for (let i = 0; i < this._maxBillows; i++) { this._billows[i].active = false; this._bAlpha[i] = 0; }
    this._billowGeo.attributes.aAlpha.needsUpdate = true;
    for (let i = 0; i < this._swirls.length; i++) { this._swirls[i].active = false; this._swirls[i].mesh.visible = false; }
    for (let i = 0; i < this._slashes.length; i++) { this._slashes[i].active = false; this._slashes[i].mesh.visible = false; if (this._slashes[i].inkMesh) this._slashes[i].inkMesh.visible = false; }
    if (this._coreGlows) for (let i = 0; i < this._coreGlows.length; i++) { this._coreGlows[i].active = false; this._coreGlows[i].sprite.visible = false; }
    for (let i = 0; i < this._maxDebris; i++) this._debris[i].active = false;
    this._debrisMesh.count = 0;
    for (let i = 0; i < this._maxPlumes; i++) { this._plumes[i].active = false; this._pAlpha[i] = 0; }
    this._plumeGeo.attributes.aAlpha.needsUpdate = true;
    for (let i = 0; i < this._marks.length; i++) { this._marks[i].active = false; this._marks[i].mesh.visible = false; }
    for (let i = 0; i < this._rings.length; i++) { this._rings[i].active = false; this._rings[i].mesh.visible = false; }
    for (let i = 0; i < this._zones.length; i++) this._zones[i].mesh.visible = false;
    if (this._eliteRings) for (let i = 0; i < this._eliteRings.length; i++) this._eliteRings[i].mesh.visible = false;
    if (this._eliteLanes) for (let i = 0; i < this._eliteLanes.length; i++) this._eliteLanes[i].mesh.visible = false;
    if (this._wardMesh) this._wardMesh.visible = false;
    if (this._scars && this._scarGeo) {
      for (let i = 0; i < this._maxScars; i++) { this._scars[i].active = false; this._sLife[i * 2] = 99; }
      this._scarGeo.attributes.aScarLife.needsUpdate = true;
    }
    if (this._inkSplatters) this._inkSplatters.clear();
    if (this._p2) this._p2.clear();
    clearCrossAndAfterimages(this);
    this._wardPulse = 0;
    this._impact.t = 0;
  }
  dispose() {
    if (this.scene) this.scene.remove(this.group);
    this._coreGeo.dispose(); this._coreMat.dispose();
    this._haloGeo.dispose();
    for (let i = 0; i < this._halos.length; i++) this._halos[i].mat.dispose();
    this._sparkGeo.dispose(); this._sparkMat.dispose();
    this._billowGeo.dispose(); this._billowBase.dispose(); this._billowMat.dispose();
    this._swirlGeo.dispose();
    for (let i = 0; i < this._swirls.length; i++) this._swirls[i].mat.dispose();
    for (let i = 0; i < this._slashes.length; i++) { this._slashes[i].geo.dispose(); this._slashes[i].mat.dispose(); if (this._slashes[i].inkMat) this._slashes[i].inkMat.dispose(); }
    if (this._inkSplatters) this._inkSplatters.dispose();
    if (this._p2) this._p2.dispose();
    if (this._coreGlows) for (let i = 0; i < this._coreGlows.length; i++) this._coreGlows[i].sprite.material.dispose();
    this._debrisGeo.dispose(); this._debrisMat.dispose();
    this._plumeGeo.dispose(); this._plumeBase.dispose(); this._plumeMat.dispose();
    this._markGeo.dispose();
    for (let i = 0; i < this._marks.length; i++) this._marks[i].mat.dispose();
    this._ringGeo.dispose();
    for (let i = 0; i < this._rings.length; i++) this._rings[i].mat.dispose();
    this._wardGeo.dispose(); this._wardMat.dispose();
    this._zoneGeo.dispose();
    for (let i = 0; i < this._zones.length; i++) this._zones[i].mat.dispose();
    if (this._eliteRingGeo) this._eliteRingGeo.dispose();
    if (this._eliteRings) for (let i = 0; i < this._eliteRings.length; i++) this._eliteRings[i].mat.dispose();
    if (this._eliteLaneGeo) this._eliteLaneGeo.dispose();
    if (this._eliteLanes) for (let i = 0; i < this._eliteLanes.length; i++) this._eliteLanes[i].mat.dispose();
    if (this._scarGeo) this._scarGeo.dispose();
    if (this._scarBase) this._scarBase.dispose();
    if (this._scarMat) this._scarMat.dispose();
  }
}