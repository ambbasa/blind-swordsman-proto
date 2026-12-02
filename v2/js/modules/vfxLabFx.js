/* v2/js/modules/vfxLabFx.js — VFX.LAB 100% 원본 멀티레이어 풀링 매니저 (Zero-GC) */
import { VfxLabSharedContext, VfxLabInstance } from './vfxLabEngine.js?v=v295';
import { VFX_LAB_PRESETS } from './vfxLabPresets.js?v=v295';

const POOL_COUNTS = {
  flamePillar: 2,
  crescentSlash: 2,
  inkSlash: 2,
  blackHole: 1,
  frostNova: 2,
  toxicCloud: 2,
  toonBlast: 2,
  thunderStrike: 2,
  spiralWard: 1
};

const CORE_PRESETS = { crescentSlash: 1, inkSlash: 1, spiralWard: 1 };

export class VfxLabFx3D {
  constructor(THREE, scene, opts) {
    this.THREE = THREE;
    this.scene = scene;
    this.eng = new VfxLabSharedContext(THREE, opts);
    this.quality = (opts && opts.quality) || 'high';
    this.pools = {};
    this.allInstances = [];

    /* v280: 영웅 핵심 3종(참·일섬·패링)만 즉시 생성하고 보스/원소 6종은 prewarm·최초 재생 시 지연 생성(초기 부팅 셰이더 비용 65% 절감) */
    const keys = Object.keys(POOL_COUNTS);
    for (let k = 0; k < keys.length; k++) {
      const name = keys[k];
      if (CORE_PRESETS[name]) this.ensurePreset(name);
    }
  }

  ensurePreset(name) {
    if (this.pools[name]) return this.pools[name];
    const count = POOL_COUNTS[name];
    const builder = VFX_LAB_PRESETS[name];
    if (!count || !builder) return null;
    const list = [];
    for (let i = 0; i < count; i++) {
      const inst = new VfxLabInstance(this.eng, builder());
      this.scene.add(inst.group);
      list.push(inst);
      this.allInstances.push(inst);
    }
    this.pools[name] = list;
    return list;
  }

  lazyPresetNames() {
    return Object.keys(POOL_COUNTS).filter(function (k) { return !CORE_PRESETS[k]; });
  }

  setQuality(q) {
    this.quality = q || 'high';
    if (this.quality === 'off') this.clear();
  }

  clear() {
    for (let i = 0; i < this.allInstances.length; i++) {
      const inst = this.allInstances[i];
      inst.active = false;
      inst.group.visible = false;
    }
  }

  _play(name, x, z, opts) {
    if (this.quality === 'off') return null;
    const list = this.pools[name] || this.ensurePreset(name);
    if (!list || !list.length) return null;
    const cap = this.quality === 'low' ? 1 : list.length;
    let slot = list[0];
    for (let i = 0; i < cap; i++) {
      if (!list[i].active) { slot = list[i]; break; }
      if (list[i].t > slot.t) slot = list[i];
    }
    const o = opts || {};
    const y = o.y != null ? o.y : 0.04;
    const scale = o.scale != null ? o.scale : 1.0;
    const rotY = o.rotY != null ? o.rotY : 0;
    const speed = o.speed != null ? o.speed : (o.dur ? (slot.duration / Math.max(0.15, o.dur)) : 1.0);
    slot.play(x, y, z, scale, rotY, speed, o.noDisc);
    return slot;
  }

  /* 1. VFX.LAB 원본 Flame Pillar */
  spawnFlamePillar(x, z, opts) {
    const o = opts || {};
    const sc = o.scale != null ? o.scale : Math.max(0.45, Math.min(1.8, (o.r || 2.8) / 2.6));
    return this._play('flamePillar', x, z, {
      noDisc: o.noDisc, scale: sc,
      rotY: o.rotY || 0,
      speed: o.speed || (o.dur ? Math.max(0.8, 3.0 / Math.max(0.4, o.dur * 2.2)) : 1.5)
    });
  }

  /* 2. VFX.LAB 원본 Crescent Slash / Spiral Ward (영웅 참·패링) */
  spawnInkSlashBurst(x, z, opts) {
    const o = opts || {};
    if (o.parry) {
      const sc = o.scale != null ? o.scale : Math.max(0.55, Math.min(1.5, (o.r || 3.2) / 2.8));
      return this._play('spiralWard', x, z, { noDisc: o.noDisc, scale: sc, speed: o.speed || 2.2 });
    }
    const sc = o.scale != null ? o.scale : Math.max(0.7, Math.min(2.0, (o.r || 4.0) / 2.8));
    const rotY = o.rotY != null ? o.rotY : (Math.random() * Math.PI * 2);
    this._play('crescentSlash', x, z, { noDisc: o.noDisc, scale: sc, rotY, speed: o.speed || 1.25 });
    return this._play('inkSlash', x, z, { noDisc: o.noDisc, scale: sc * 1.04, rotY: rotY + 0.12, speed: o.speed || 1.25 });
  }

  /* 3. VFX.LAB 원본 Crescent Slash 단독 */
  spawnCrescentSlash(x, z, opts) {
    const o = opts || {};
    return this._play('crescentSlash', x, z, {
      scale: o.scale != null ? o.scale : 1.15,
      rotY: o.rotY != null ? o.rotY : 0,
      speed: o.speed || 1.0
    });
  }

  /* 4. VFX.LAB 원본 Black Hole */
  spawnBlackHole(x, z, opts) {
    const o = opts || {};
    const sc = o.scale != null ? o.scale : Math.max(0.65, Math.min(1.6, (o.r || 4.0) / 3.4));
    return this._play('blackHole', x, z, {
      noDisc: o.noDisc, scale: sc,
      rotY: o.rotY || 0,
      speed: o.speed || (o.dur ? Math.max(0.8, 4.0 / Math.max(0.8, o.dur * 2.2)) : 1.2)
    });
  }

  /* 5. VFX.LAB 원본 Frost Nova */
  spawnFrostNova(x, z, opts) {
    const o = opts || {};
    const sc = o.scale != null ? o.scale : Math.max(0.55, Math.min(1.6, (o.r || 3.0) / 2.8));
    return this._play('frostNova', x, z, {
      noDisc: o.noDisc, scale: sc,
      rotY: o.rotY || 0,
      speed: o.speed || 1.25
    });
  }

  /* 6. VFX.LAB 원본 Toxic Cloud */
  spawnToxicPlume(x, z, opts) {
    const o = opts || {};
    const sc = o.scale != null ? o.scale : Math.max(0.55, Math.min(1.6, (o.r || 2.8) / 2.6));
    return this._play('toxicCloud', x, z, {
      noDisc: o.noDisc, scale: sc,
      rotY: o.rotY || 0,
      speed: o.speed || 1.35
    });
  }

  /* 7. VFX.LAB 원본 Toon Blast (보스 광역 폭발) */
  spawnBossBurst(x, z, opts) {
    const o = opts || {};
    const sc = o.scale != null ? o.scale : Math.max(0.75, Math.min(2.0, (o.r || 6.0) / 4.2));
    return this._play('toonBlast', x, z, {
      noDisc: o.noDisc, scale: sc,
      rotY: o.rotY || 0,
      speed: o.speed || 1.3
    });
  }

  /* 8. VFX.LAB 원본 Thunder Strike */
  spawnThunderStrike(x, z, opts) {
    const o = opts || {};
    const sc = o.scale != null ? o.scale : 1.0;
    return this._play('thunderStrike', x, z, {
      noDisc: o.noDisc, scale: sc,
      rotY: o.rotY || 0,
      speed: o.speed || 1.15
    });
  }

  /* 9. VFX.LAB 원본 Spiral Ward */
  spawnSpiralWard(x, z, opts) {
    const o = opts || {};
    const sc = o.scale != null ? o.scale : 1.0;
    return this._play('spiralWard', x, z, {
      noDisc: o.noDisc, scale: sc,
      rotY: o.rotY || 0,
      speed: o.speed || 1.15
    });
  }

  update(dt, camera) {
    if (!dt || this.quality === 'off') return;
    for (let i = 0; i < this.allInstances.length; i++) {
      this.allInstances[i].step(dt, camera);
    }
  }
}
