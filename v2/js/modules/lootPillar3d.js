export const LOOT_GLOW_COLORS = {
  coin: 0xa88a52,
  xp: 0x5f8f80, dashplus: 0x5f8f80,
  heal: 0x8e4438, herb: 0x8e4438,
  charm: 0xa88a52, bell: 0x8a6a45, magnet: 0x8a6a45,
  ice: 0x4f7484, fire: 0x8c4a30, poison: 0x4c7a5c,
  bang: 0x8a6a45
};

const COMMON_KINDS = { coin: true, xp: true, dashplus: true };

export const JACKPOT_PILLAR_COLORS = {
  charm: LOOT_GLOW_COLORS.charm,
  magnet: LOOT_GLOW_COLORS.magnet,
  bell: LOOT_GLOW_COLORS.bell,
  heal: LOOT_GLOW_COLORS.heal,
  herb: LOOT_GLOW_COLORS.herb,
  dashplus: LOOT_GLOW_COLORS.dashplus,
  bang: LOOT_GLOW_COLORS.bang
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

export function createLootPillar3d(rt, THREE) {
  const POOL_SIZE = 24;
  let root = null;
  let auraGeo = null;
  let wispGeo = null;
  let slots = [];

  function ensurePool(scene) {
    if (root && root.parent === scene) return;
    dispose();
    if (!scene || !THREE || !THREE.Group) return;

    root = new THREE.Group();
    root.name = 'loot-pillars-pool';

    auraGeo = new THREE.CircleGeometry(1.0, 40);
    auraGeo.rotateX(-Math.PI / 2);
    paintRadial(THREE, auraGeo, (r) => Math.pow(Math.max(0, 1 - r), 3.2));
    auraGeo.userData.sharedGeom = true;

    wispGeo = new THREE.CylinderGeometry(0.012, 0.03, 2.2, 8, 8, true);
    wispGeo.translate(0, 1.1, 0);
    {
      const pos = wispGeo.attributes.position;
      const col = new Float32Array(pos.count * 3);
      for (let i = 0; i < pos.count; i++) {
        const h = Math.min(1, Math.max(0, pos.getY(i) / 2.2));
        const v = Math.pow(1 - h, 1.8);
        const base = Math.min(1, pos.getY(i) / 0.12);
        col[i * 3] = v * base; col[i * 3 + 1] = v * base; col[i * 3 + 2] = v * base;
      }
      wispGeo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    }
    wispGeo.userData.sharedGeom = true;

    for (let i = 0; i < POOL_SIZE; i++) {
      const g = new THREE.Group();
      g.visible = false;
      const auraMat = new THREE.MeshBasicMaterial({ color: 0xa88a52, transparent: true, opacity: 0.3, blending: THREE.AdditiveBlending, depthWrite: false, vertexColors: true, toneMapped: false });
      const wispMat = new THREE.MeshBasicMaterial({ color: 0xa88a52, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, vertexColors: true, toneMapped: false });
      const aura = new THREE.Mesh(auraGeo, auraMat);
      aura.position.y = 0.03;
      aura.renderOrder = 2;
      const wisp = new THREE.Mesh(wispGeo, wispMat);
      wisp.renderOrder = 3;
      g.add(aura, wisp);
      root.add(g);
      slots.push({ group: g, aura, wisp, auraMat, wispMat, colorHex: 0 });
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
      const hex = LOOT_GLOW_COLORS[it.kind];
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
        s.wispMat.color.setHex(hex);
      }

      const common = !!COMMON_KINDS[it.kind];
      const phase = t * 1.6 + (it.id || used) * 1.1;
      const pulse = reduced ? 1.0 : 1.0 + 0.06 * Math.sin(phase);
      const k = (common ? 0.42 : 0.62) * pulse;
      s.aura.scale.set(k, 1, k);
      s.auraMat.opacity = (common ? 0.26 : 0.36) * pulse;
      s.wisp.visible = !common;
      s.wispMat.opacity = 0.42 * pulse;
    }

    for (let j = used; j < slots.length; j++) {
      if (slots[j].group.visible) slots[j].group.visible = false;
    }
  }

  function hideAll() {
    for (let i = 0; i < slots.length; i++) {
      if (slots[i].group.visible) slots[i].group.visible = false;
    }
  }

  function dispose() {
    for (let i = 0; i < slots.length; i++) {
      slots[i].auraMat.dispose();
      slots[i].wispMat.dispose();
    }
    slots.length = 0;
    for (const g of [auraGeo, wispGeo]) if (g) g.dispose();
    auraGeo = null;
    wispGeo = null;
    if (root && root.parent) root.parent.remove(root);
    root = null;
  }

  return {
    syncLootPillars: syncLootPillars,
    hideLootPillars: hideAll,
    disposeLootPillars: dispose
  };
}
