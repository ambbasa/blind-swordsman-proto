/* v2/js/modules/lootPillar3d.js — 뱀서류 잭팟 전리품 3겹 빛기둥 오브젝트 풀
 * - 일반 엽전(coin)·경험치 구슬(xp)은 제외해 난전 시야 오염 방지
 * - 부적 상자(charm)·자석(magnet)·종(bell)·회복(heal/herb)·일섬+(dashplus)·화약(bang)만 3겹 빛기둥 표시
 * - 고정 풀(8슬롯) + 공유 Geometry 3종으로 런타임 할당 0 & GPU 누수 방지
 */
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

export function createLootPillar3d(rt, THREE) {
  const POOL_SIZE = 8;
  let root = null;
  let coreGeo = null;
  let bodyGeo = null;
  let ringGeo = null;
  let slots = [];

  function ensurePool(scene) {
    if (root && root.parent === scene) return;
    dispose();
    if (!scene || !THREE || !THREE.Group) return;

    root = new THREE.Group();
    root.name = 'loot-pillars-pool';

    /* 공유 지오메트리 3종 (코어 빔 / 본체 기둥 / 바닥 글로우 링) */
    coreGeo = new THREE.CylinderGeometry(0.045, 0.065, 3.4, 8, 1, true);
    coreGeo.translate(0, 1.7, 0);
    coreGeo.userData.sharedGeom = true;

    bodyGeo = new THREE.CylinderGeometry(0.11, 0.24, 2.6, 10, 1, true);
    bodyGeo.translate(0, 1.3, 0);
    bodyGeo.userData.sharedGeom = true;

    ringGeo = new THREE.RingGeometry(0.24, 0.58, 16);
    ringGeo.rotateX(-Math.PI / 2);
    ringGeo.userData.sharedGeom = true;

    for (let i = 0; i < POOL_SIZE; i++) {
      const g = new THREE.Group();
      g.visible = false;

      const coreMat = new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.72,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide
      });
      const bodyMat = new THREE.MeshBasicMaterial({
        color: 0xffd65c,
        transparent: true,
        opacity: 0.34,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide
      });
      const ringMat = new THREE.MeshBasicMaterial({
        color: 0xffd65c,
        transparent: true,
        opacity: 0.48,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide
      });

      const core = new THREE.Mesh(coreGeo, coreMat);
      const body = new THREE.Mesh(bodyGeo, bodyMat);
      const ring = new THREE.Mesh(ringGeo, ringMat);
      ring.position.y = 0.045;
      ring.renderOrder = 2;
      body.renderOrder = 3;
      core.renderOrder = 4;

      g.add(ring);
      g.add(body);
      g.add(core);
      root.add(g);

      slots.push({
        group: g,
        coreMat: coreMat,
        bodyMat: bodyMat,
        ringMat: ringMat,
        ring: ring,
        body: body,
        colorHex: 0
      });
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
        s.bodyMat.color.setHex(hex);
        s.ringMat.color.setHex(hex);
      }

      const isGrand = it.kind === 'charm';
      const pulse = reduced ? 1.0 : (1.0 + 0.14 * Math.sin(t * 3.4 + (it.id || used) * 1.1));
      const scaleXZ = (isGrand ? 1.28 : 1.0) * pulse;
      const scaleY = isGrand ? 1.25 : 0.92;
      s.body.scale.set(scaleXZ, scaleY, scaleXZ);
      s.ring.scale.set(scaleXZ, 1, scaleXZ);
      s.coreMat.opacity = isGrand ? 0.82 : 0.62;
      s.bodyMat.opacity = (isGrand ? 0.40 : 0.28) * (reduced ? 1.0 : (0.88 + 0.12 * Math.sin(t * 4.2 + used)));
      s.ringMat.opacity = isGrand ? 0.56 : 0.42;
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
      const s = slots[i];
      if (s.coreMat && s.coreMat.dispose) s.coreMat.dispose();
      if (s.bodyMat && s.bodyMat.dispose) s.bodyMat.dispose();
      if (s.ringMat && s.ringMat.dispose) s.ringMat.dispose();
    }
    slots.length = 0;
    if (coreGeo && coreGeo.dispose) coreGeo.dispose();
    if (bodyGeo && bodyGeo.dispose) bodyGeo.dispose();
    if (ringGeo && ringGeo.dispose) ringGeo.dispose();
    coreGeo = null;
    bodyGeo = null;
    ringGeo = null;
    if (root && root.parent) root.parent.remove(root);
    root = null;
  }

  return {
    syncLootPillars: syncLootPillars,
    hideLootPillars: hideAll,
    disposeLootPillars: dispose
  };
}
