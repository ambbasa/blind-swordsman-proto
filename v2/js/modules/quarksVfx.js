/* v2/js/modules/quarksVfx.js — v514: three.quarks GPU instanced particle bursts & projectile trails */

const PRESETS = {
  arrow:    { a: [1.0, 0.36, 0.22, 1.0], b: [0.55, 0.04, 0.08, 0.0], size: [0.16, 0.28], speed: [2.2, 5.2], life: [0.22, 0.42], count: 10 },
  foxfire:  { a: [0.76, 0.45, 1.0, 1.0], b: [0.28, 0.96, 0.82, 0.0], size: [0.22, 0.38], speed: [1.8, 4.4], life: [0.30, 0.58], count: 12 },
  frost:    { a: [0.82, 0.96, 1.0, 1.0], b: [0.18, 0.62, 1.0, 0.0],  size: [0.18, 0.34], speed: [2.0, 5.0], life: [0.28, 0.52], count: 12 },
  talisman: { a: [1.0, 0.84, 0.32, 1.0], b: [0.88, 0.22, 0.38, 0.0], size: [0.18, 0.30], speed: [1.6, 3.8], life: [0.26, 0.48], count: 10 },
  flame:    { a: [1.0, 0.72, 0.24, 1.0], b: [0.92, 0.16, 0.06, 0.0], size: [0.24, 0.42], speed: [2.4, 5.6], life: [0.25, 0.50], count: 14 },
  slam:     { a: [1.0, 0.62, 0.28, 1.0], b: [0.38, 0.10, 0.06, 0.0], size: [0.26, 0.48], speed: [3.2, 7.2], life: [0.30, 0.60], count: 18 },
  parry:    { a: [1.0, 0.98, 0.82, 1.0], b: [1.0, 0.74, 0.26, 0.0],  size: [0.18, 0.34], speed: [3.8, 8.2], life: [0.20, 0.38], count: 16 }
};

function makeGlowSpriteTex(THREE) {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 64; c.height = 64;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
  g.addColorStop(0.0, 'rgba(255,255,255,1.0)');
  g.addColorStop(0.35, 'rgba(255,255,255,0.72)');
  g.addColorStop(0.75, 'rgba(255,255,255,0.18)');
  g.addColorStop(1.0, 'rgba(255,255,255,0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  const tx = new THREE.CanvasTexture(c);
  tx.needsUpdate = true;
  return tx;
}

/**
 * Lightweight GPU-instanced particle VFX system powered by three.quarks.
 * Loads three.quarks asynchronously in the browser so Node.js unit tests stay dependency-free.
 */
export function createQuarksVfx(THREE, scene, opts) {
  const o = opts || {};
  const systems = {};
  const _trailCd = {};
  let batch = null;
  let glowTex = null;
  let _clock = 0;
  let disposed = false;

  if (THREE && scene && typeof document !== 'undefined') {
    Promise.all([import('three.quarks'), import('quarks.core')]).then(([TQ, QC]) => {
      if (disposed) return;
      batch = new TQ.BatchedRenderer();
      batch.frustumCulled = false;
      scene.add(batch);
      glowTex = makeGlowSpriteTex(THREE);
      const scaleMul = o.quality === 'low' ? 0.65 : 1.0;

      Object.keys(PRESETS).forEach((key) => {
        const cfg = PRESETS[key];
        const mat = new THREE.MeshBasicMaterial({
          map: glowTex,
          blending: THREE.AdditiveBlending,
          transparent: true,
          depthWrite: false,
          side: THREE.DoubleSide
        });
        const ps = new TQ.ParticleSystem({
          duration: 0.6,
          looping: false,
          autoDestroy: false,
          startLife: new QC.IntervalValue(cfg.life[0], cfg.life[1]),
          startSpeed: new QC.IntervalValue(cfg.speed[0], cfg.speed[1]),
          startSize: new QC.IntervalValue(cfg.size[0] * scaleMul, cfg.size[1] * scaleMul),
          startColor: new QC.ConstantColor(new THREE.Vector4(cfg.a[0], cfg.a[1], cfg.a[2], cfg.a[3])),
          worldSpace: true,
          maxParticle: 96,
          emissionOverTime: new QC.ConstantValue(0),
          emissionBursts: [{ time: 0, count: new QC.ConstantValue(Math.max(4, Math.round(cfg.count * scaleMul))), cycle: 1, interval: 0.01, probability: 1 }],
          shape: new QC.SphereEmitter({ radius: 0.22, thickness: 0.8 }),
          material: mat,
          renderMode: TQ.RenderMode.BillBoard,
          renderOrder: 6
        });
        ps.addBehavior(new QC.SizeOverLife(new QC.PiecewiseBezier([[new QC.Bezier(1.0, 0.85, 0.45, 0.0), 0]])));
        ps.addBehavior(new QC.ColorOverLife(new QC.ColorRange(
          new THREE.Vector4(cfg.a[0], cfg.a[1], cfg.a[2], cfg.a[3]),
          new THREE.Vector4(cfg.b[0], cfg.b[1], cfg.b[2], cfg.b[3])
        )));
        ps.pause();
        scene.add(ps.emitter);
        batch.addSystem(ps);
        systems[key] = ps;
      });
    }).catch((err) => { void err; });
  }

  return {
    burst(x, y, z, preset) {
      const ps = systems[preset] || systems.flame;
      if (!ps) return;
      ps.emitter.position.set(x, y, z);
      ps.restart();
    },
    trail(x, y, z, preset) {
      const key = preset || 'flame';
      if ((_clock - (_trailCd[key] || -1)) < 0.075) return;
      _trailCd[key] = _clock;
      const ps = systems[key] || systems.flame;
      if (!ps) return;
      ps.emitter.position.set(x, y, z);
      ps.restart();
    },
    update(dt) {
      if (!(dt > 0) || !batch) return;
      _clock += dt;
      batch.update(Math.min(0.05, dt));
    },
    dispose() {
      disposed = true;
      Object.keys(systems).forEach((k) => {
        const ps = systems[k];
        if (ps.emitter && ps.emitter.parent) ps.emitter.parent.remove(ps.emitter);
        ps.dispose();
      });
      if (batch && batch.parent) batch.parent.remove(batch);
      if (glowTex) glowTex.dispose();
    }
  };
}
