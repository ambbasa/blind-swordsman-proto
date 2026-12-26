export const JACKPOT_PILLAR_COLORS = {
  charm: 0xffd65c,
  magnet: 0xffb84d,
  bell: 0xffc864,
  heal: 0xff5a4a,
  herb: 0xff6e5a,
  dashplus: 0x58e6a8,
  bang: 0xff7a33
};

export function isJackpotLootKind(kind) {
  return !!(kind && JACKPOT_PILLAR_COLORS[kind]);
}

function paintRadial(THREE, geo, shade) {
  const pos = geo.attributes.position;
  const col = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const v = shade(Math.hypot(pos.getX(i), pos.getZ(i)));
    col[i * 3] = v; col[i * 3 + 1] = v; col[i * 3 + 2] = v;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
}

function glowMaterial(THREE, opts) {
  return new THREE.MeshBasicMaterial(Object.assign({
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
    vertexColors: true,
    toneMapped: false
  }, opts));
}

export function createLootPillar3d(rt, THREE) {
  const POOL_SIZE = 8;
  let root = null;
  let auraGeo = null;
  let runeGeo = null;
  let beamGeo = null;
  let orbGeo = null;
  let slots = [];

  function ensurePool(scene) {
    if (root && root.parent === scene) return;
    dispose();
    if (!scene || !THREE || !THREE.Group) return;

    root = new THREE.Group();
    root.name = 'loot-pillars-pool';

    auraGeo = new THREE.CircleGeometry(1.0, 32);
    auraGeo.rotateX(-Math.PI / 2);
    paintRadial(THREE, auraGeo, (r) => Math.pow(Math.max(0, 1 - r), 2.4));
    auraGeo.userData.sharedGeom = true;

    runeGeo = new THREE.RingGeometry(0.5, 0.92, 36, 3);
    runeGeo.rotateX(-Math.PI / 2);
    {
      const pos = runeGeo.attributes.position;
      const col = new Float32Array(pos.count * 3);
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i), z = pos.getZ(i);
        const r = Math.hypot(x, z);
        const band = Math.sin(Math.PI * Math.min(1, Math.max(0, (r - 0.5) / 0.42)));
        const spokes = 0.35 + 0.65 * Math.pow(Math.abs(Math.cos(Math.atan2(z, x) * 6)), 3);
        const v = band * band * spokes;
        col[i * 3] = v; col[i * 3 + 1] = v; col[i * 3 + 2] = v;
      }
      runeGeo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    }
    runeGeo.userData.sharedGeom = true;

    beamGeo = new THREE.CylinderGeometry(0.17, 0.24, 3.6, 14, 6, true);
    beamGeo.translate(0, 1.8, 0);
    {
      const pos = beamGeo.attributes.position;
      const nrm = beamGeo.attributes.normal;
      const col = new Float32Array(pos.count * 3);
      for (let i = 0; i < pos.count; i++) {
        const h = Math.min(1, Math.max(0, pos.getY(i) / 3.6));
        const facing = 0.3 + 0.7 * Math.abs(nrm.getZ(i));
        const v = Math.pow(1 - h, 1.35) * facing;
        col[i * 3] = v; col[i * 3 + 1] = v; col[i * 3 + 2] = v;
      }
      beamGeo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    }
    beamGeo.userData.sharedGeom = true;

    orbGeo = new THREE.SphereGeometry(0.24, 14, 10);
    orbGeo.userData.sharedGeom = true;

    for (let i = 0; i < POOL_SIZE; i++) {
      const g = new THREE.Group();
      g.visible = false;

      const auraMat = glowMaterial(THREE, { color: 0xffd65c, opacity: 0.42 });
      const runeMat = glowMaterial(THREE, { color: 0xffd65c, opacity: 0.95 });
      const beamMat = glowMaterial(THREE, { color: 0xffd65c, opacity: 0.62 });
      const orbMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });

      const aura = new THREE.Mesh(auraGeo, auraMat);
      aura.position.y = 0.035;
      aura.renderOrder = 2;
      const rune = new THREE.Mesh(runeGeo, runeMat);
      rune.position.y = 0.045;
      rune.renderOrder = 2;
      const beam = new THREE.Mesh(beamGeo, beamMat);
      beam.renderOrder = 3;
      const orb = new THREE.Mesh(orbGeo, orbMat);
      orb.renderOrder = 4;

      g.add(aura, rune, beam, orb);
      root.add(g);

      slots.push({ group: g, aura, rune, beam, orb, auraMat, runeMat, beamMat, orbMat, colorHex: 0 });
    }
    scene.add(root);
  }

  function syncLootPillars(items, elapsed) {
    const scene = rt && rt.three && rt.three.scene;
    if (!scene) return;
    if (!items || !items.length) {
      hideAll();
      return;
    }

    let used = 0;
    const t = Number(elapsed || 0);
    const reduced = !!(rt.reducedMotion && rt.reducedMotion());

    for (let i = 0; i < items.length && used < POOL_SIZE; i++) {
      const it = items[i];
      if (!it || !it.alive || it.home) continue;
      const hex = JACKPOT_PILLAR_COLORS[it.kind];
      if (!hex) continue;
      ensurePool(scene);
      if (!slots.length) return;

      const s = slots[used++];
      s.group.visible = true;
      const gy = (rt.groundYAt ? rt.groundYAt(it.x, it.z) : 0);
      s.group.position.set(it.x, gy, it.z);

      if (s.colorHex !== hex) {
        s.colorHex = hex;
        s.auraMat.color.setHex(hex);
        s.runeMat.color.setHex(hex);
        s.beamMat.color.setHex(hex);
      }

      const isGrand = it.kind === 'charm';
      const phase = t * 3.2 + (it.id || used) * 1.1;
      const pulse = reduced ? 1.0 : 1.0 + 0.1 * Math.sin(phase);
      const k = (isGrand ? 1.3 : 1.0) * pulse;
      s.aura.scale.set(k, 1, k);
      s.rune.scale.set(k, 1, k);
      s.beam.scale.set(k, isGrand ? 1.25 : 1.0, k);
      if (!reduced) s.rune.rotation.y = t * 0.7 + used;
      const breath = reduced ? 1.0 : 1.0 + 0.16 * Math.sin(phase * 1.3);
      s.orb.visible = !(it.obj && it.obj.userData && it.obj.userData.drop3d);
      s.orb.position.y = 0.95 + (reduced ? 0 : 0.07 * Math.sin(phase));
      s.orb.scale.setScalar((isGrand ? 1.35 : 1.0) * breath);
      s.orbMat.color.setHex(hex).lerp(_white, 0.55);
      s.auraMat.opacity = (isGrand ? 0.56 : 0.44) * pulse;
      s.runeMat.opacity = isGrand ? 1.0 : 0.85;
      s.beamMat.opacity = isGrand ? 0.95 : 0.8;
    }

    for (let j = used; j < slots.length; j++) {
      if (slots[j].group.visible) slots[j].group.visible = false;
    }
  }

  const _white = new THREE.Color(0xffffff);

  function hideAll() {
    for (let i = 0; i < slots.length; i++) {
      if (slots[i].group.visible) slots[i].group.visible = false;
    }
  }

  function dispose() {
    for (let i = 0; i < slots.length; i++) {
      const s = slots[i];
      s.auraMat.dispose();
      s.runeMat.dispose();
      s.beamMat.dispose();
      s.orbMat.dispose();
    }
    slots.length = 0;
    for (const g of [auraGeo, runeGeo, beamGeo, orbGeo]) if (g) g.dispose();
    auraGeo = null;
    runeGeo = null;
    beamGeo = null;
    orbGeo = null;
    if (root && root.parent) root.parent.remove(root);
    root = null;
  }

  return {
    syncLootPillars: syncLootPillars,
    hideLootPillars: hideAll,
    disposeLootPillars: dispose
  };
}
