/* v2/js/modules/arenaPrewarm.js — 보스 결계(아레나) 3D 연출·레이아웃 소품·셰이더/타이틀 유휴 예열 모듈 (stageFlow.js 분리) */
import { devWarn } from './combatJuice.js?v=v489';

export function createArenaPrewarm(rt) {
  let _arenaLayoutCache = {};
  let _arenaCache = null;
  let _warmP = null;
  let _titleWarm = false;

  /* 결계는 판마다 같은 모양이라 한 번만 만들어 재사용한다.
     매번 새로 만들면 재질이 새로 생기고(→ 프로그램 재링크) 지오메트리도 다시 올라간다. */
  function makeArenaGroup(r) {
    if (_arenaCache && _arenaCache.r === r) return _arenaCache.a;
    if (_arenaCache) {
      _arenaCache.a.group.traverse(function (o) {
        if (o.geometry) o.geometry.dispose();
        if (o.material) {
          const ms = Array.isArray(o.material) ? o.material : [o.material];
          for (let i = 0; i < ms.length; i++) if (ms[i] && ms[i].dispose) ms[i].dispose();
        }
      });
    }
    const group = new rt.THREE.Group();
    group.name = 'boss-arena';
    const ringGeo = new rt.THREE.RingGeometry(r - 0.65, r, 128, 1);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new rt.THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: rt.THREE.AdditiveBlending, side: rt.THREE.DoubleSide, fog: false,
      uniforms: { uColor: { value: new rt.THREE.Color(0xe0522c) }, uOpacity: { value: 0.44 } },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: [
        'precision mediump float;',
        'uniform vec3 uColor; uniform float uOpacity; varying vec2 vUv;',
        'void main() {',
        '  float edge = smoothstep(0.0, 0.35, vUv.y) * (1.0 - smoothstep(0.75, 1.0, vUv.y));',
        '  float core = exp(-pow((vUv.y - 0.55) / 0.16, 2.0));',
        '  vec3 col = mix(uColor, vec3(1.0, 0.88, 0.65), core * 0.45);',
        '  gl_FragColor = vec4(col, (edge * 0.55 + core * 0.45) * uOpacity);',
        '}'
      ].join('\n')
    });
    ringMat.color = ringMat.uniforms.uColor.value;
    const ring = new rt.THREE.Mesh(ringGeo, ringMat);
    ring.position.y = 0.06;
    ring.renderOrder = 4;
    group.add(ring);
    const innerGeo = new rt.THREE.RingGeometry(r * 0.94, r * 0.955, 64, 1);
    innerGeo.rotateX(-Math.PI / 2);
    const innerMat = new rt.THREE.MeshBasicMaterial({
      color: 0xffd7a0, transparent: true, opacity: 0,
      depthWrite: false, side: rt.THREE.DoubleSide, fog: false
    });
    const inner = new rt.THREE.Mesh(innerGeo, innerMat);
    inner.position.y = 0.07;
    inner.visible = false;
    group.add(inner);
    /* 결계 벽: 바닥에서 은은히 피어올라 상단으로 사라지는 수묵-화염 결계 장막 */
    const wallGeo = new rt.THREE.CylinderGeometry(r, r, 2.2, 96, 1, true);
    const wallMat = new rt.THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: rt.THREE.AdditiveBlending, side: rt.THREE.DoubleSide, fog: false,
      uniforms: { uColor: { value: new rt.THREE.Color(0xe85a34) }, uOpacity: { value: 0.20 } },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: [
        'precision mediump float;',
        'uniform vec3 uColor; uniform float uOpacity; varying vec2 vUv;',
        'void main() {',
        '  float vFade = smoothstep(0.0, 0.10, vUv.y) * (1.0 - smoothstep(0.24, 0.92, vUv.y));',
        '  float ribs = 0.55 + 0.45 * sin(vUv.x * 100.53);',
        '  float baseGlow = exp(-vUv.y * 5.2) * 0.65;',
        '  vec3 col = mix(uColor, vec3(1.0, 0.82, 0.55), baseGlow * 0.5);',
        '  gl_FragColor = vec4(col, clamp((vFade * ribs + baseGlow) * uOpacity, 0.0, 0.42));',
        '}'
      ].join('\n')
    });
    wallMat.color = wallMat.uniforms.uColor.value;
    const wall = new rt.THREE.Mesh(wallGeo, wallMat);
    wall.position.y = 1.1;
    wall.renderOrder = 4;
    group.add(wall);
    const out = { group: group, ring: ring, inner: inner, wall: wall, ringMat: ringMat, innerMat: innerMat, wallMat: wallMat, t: 0, r: r };
    _arenaCache = { r: r, a: out };
    return out;
  }

  function closeArena(instant) {
    if (rt.three && rt.three.arena) {
      const a = rt.three.arena;
      a.group.visible = false;
      a.group.scale.set(1, 1, 1);
      a.t = 0;
      a.ring.scale.set(1, 1, 1);
      a.inner.scale.set(1, 1, 1);
      rt.three.arena = null;
    }
    if (rt.S) rt.S.arena = null;
    rt.applyCameraLens();
  }

  function openArena(cx, cz) {
    closeArena(true);
    if (!rt.S) return null;
    const r = rt.CFG.arenaR || 12;
    rt.S.arena = { x: cx || 0, z: cz || 0, r: r, t: 0 };
    if (!rt.three) return rt.S.arena;
    const a = makeArenaGroup(r);
    a.group.scale.set(1, 1, 1);
    a.t = 0;
    a.group.position.set(rt.S.arena.x, 0, rt.S.arena.z);
    /* v1.03 / v1.22 보스전 외곽 테두리 결계 시각 링 완전 숨김 (열린 전장 시야 확보) */
    a.group.visible = false;
    if (a.group.parent !== rt.three.scene) rt.three.scene.add(a.group);
    rt.three.arena = a;
    rt.applyCameraLens();
    return rt.S.arena;
  }

  /* v2.20: 3종 아레나 3D 시각 강화 — 좁은 회랑(돌난간) · 저주 제단(4방 혈석 기둥) */
  function syncArenaLayoutProps3D(st) {
    if (!rt.three || !rt.three.scene || !rt.THREE) return;
    const THREE = rt.THREE;
    const al = st && st.arenaLayout;
    const kind = (al && al.kind) || 'plaza';
    Object.keys(_arenaLayoutCache).forEach(function (k) {
      const g = _arenaLayoutCache[k];
      if (g) g.visible = (k === kind);
    });
    if (kind === 'plaza') return;
    if (_arenaLayoutCache[kind]) {
      if (_arenaLayoutCache[kind].parent !== rt.three.scene) rt.three.scene.add(_arenaLayoutCache[kind]);
      _arenaLayoutCache[kind].visible = true;
      return;
    }
    const grp = new THREE.Group();
    grp.name = 'arena-layout-' + kind;
    if (kind === 'corridor') {
      const hw = (al && al.halfW) || 9.2;
      const hl = (al && al.halfL) || 22.8;
      const stoneMat = new THREE.MeshStandardMaterial({ color: 0x3b3835, roughness: 0.9, metalness: 0.08 });
      const capMat = new THREE.MeshStandardMaterial({ color: 0x6b5d49, roughness: 0.78, metalness: 0.14 });
      const postGeo = new THREE.BoxGeometry(0.62, 1.85, 0.62);
      const capGeo = new THREE.BoxGeometry(0.78, 0.24, 0.78);
      const railGeo = new THREE.BoxGeometry(0.28, 0.36, hl * 2);
      [-1, 1].forEach(function (side) {
        const x = side * (hw + 0.55);
        const rail = new THREE.Mesh(railGeo, stoneMat);
        rail.position.set(x, 0.92, 0);
        grp.add(rail);
        for (let z = -hl; z <= hl + 0.1; z += 4.56) {
          const post = new THREE.Mesh(postGeo, stoneMat);
          post.position.set(x, 0.92, z);
          grp.add(post);
          const cap = new THREE.Mesh(capGeo, capMat);
          cap.position.set(x, 1.94, z);
          grp.add(cap);
        }
      });
    } else if (kind === 'altar') {
      const R = ((al && al.r) || 21.5) + 0.4;
      const rockMat = new THREE.MeshStandardMaterial({ color: 0x261a1e, roughness: 0.85, metalness: 0.15 });
      const glowMat = new THREE.MeshBasicMaterial({ color: 0xe63b32, transparent: true, opacity: 0.85 });
      const baseGeo = new THREE.CylinderGeometry(1.15, 1.45, 0.7, 6);
      const bodyGeo = new THREE.CylinderGeometry(0.55, 0.95, 4.4, 6);
      const ringGeo = new THREE.TorusGeometry(0.88, 0.09, 8, 24);
      for (let i = 0; i < 4; i++) {
        const a = i * (Math.PI * 0.5);
        const px = Math.cos(a) * R, pz = Math.sin(a) * R;
        const b = new THREE.Mesh(baseGeo, rockMat); b.position.set(px, 0.35, pz); grp.add(b);
        const p = new THREE.Mesh(bodyGeo, rockMat); p.position.set(px, 2.55, pz); grp.add(p);
        const r1 = new THREE.Mesh(ringGeo, glowMat); r1.rotation.x = Math.PI * 0.5; r1.position.set(px, 2.1, pz); grp.add(r1);
        const r2 = new THREE.Mesh(ringGeo, glowMat); r2.rotation.x = Math.PI * 0.5; r2.scale.set(0.82, 0.82, 0.82); r2.position.set(px, 3.4, pz); grp.add(r2);
      }
    }
    _arenaLayoutCache[kind] = grp;
    rt.three.scene.add(grp);
  }

  function stepArena(dt) {
    const a = rt.three && rt.three.arena;
    if (!a) return;
    a.t += dt || 0;
    const p = 0.55 + 0.45 * Math.sin(a.t * 2.6);
    a.ringMat.opacity = 0.30 + 0.16 * p;
    a.innerMat.opacity = 0;
    a.wallMat.opacity = 0.14 + 0.09 * p;
    const s = 1 + 0.005 * Math.sin(a.t * 3.1);
    a.ring.scale.set(s, 1, s);
  }

  function prewarmRecipes() {
    const R = [];
    const add = function (label, make) { R.push({ label: label, make: make }); };
    add('hero', function () { return rt.art.makeChar('hero'); });
    add('afterimage', function () { return rt.art.makeChar('afterimage'); });
    Object.keys(rt.CFG.zombieTypes || {}).forEach(function (t) {
      add('zombie:' + t, function () { return rt.art.makeChar('zombie', t); });
    });
    add('zombie:status', function () {
      const g = rt.art.makeChar('zombie', 'imp');
      ['frozen', 'burning', 'poisoned'].forEach(function (st) { rt.art.tickChar(g, 'zombie', st, 0.016, 0, 1); });
      return g;
    });
    const warmShapes = rt.qa.warmCore ? ['hline'] : Object.keys(rt.SHAPE_MARK);
    warmShapes.forEach(function (sh) {
      add('spirit:' + sh, function () {
        const g = rt.art.makeChar('spirit', sh);
        const spr = g && g.userData && g.userData.sprite;
        if (spr && spr.material && rt.art.glowTex) { spr.material.map = rt.art.glowTex; spr.material.needsUpdate = true; }
        return g;
      });
    });
    for (let bv = 0; bv < 4; bv++) {
      (function (k) { add('boss:' + k, function () { return rt.art.makeChar('boss', 'hline', { bossVar: k }); }); })(bv);
    }
    add('boss:glb', function () { const G = rt.makeBossGlb(6.2); return G && G.root; });
    ['xp', 'heal', 'coin', 'elem-ice', 'elem-fire', 'elem-poison', 'one-bell', 'dash-plus', 'herb', 'magnet', 'bang', 'charm']
      .forEach(function (k) { add('item:' + k, function () { return rt.art.makeChar(k); }); });
    ['ink-splat', 'ice-shatter', 'poison-burst', 'fire-trail'].forEach(function (name) {
      add('fx:' + name, function () {
        const f = rt.art.playFx(rt.three.scene, name, 0, 0, 1.7);
        if (!f) return null;
        rt.three.scene.remove(f.mesh);
        return f.mesh;
      });
    });
    add('arena', function () { return makeArenaGroup(rt.CFG.arenaR || 12).group; });
    add('pillar', function () { return rt.makePillarObj(); });
    add('totem', function () { return rt.makeTotemObj(); });
    add('shot', function () { return new rt.THREE.Mesh(rt.shotGeo(), rt.shotMaterial()); });
    add('shot:gold', function () { return new rt.THREE.Mesh(rt.shotGeo(), rt.goldShotMaterial()); });
    add('reflect', function () { return rt.makeReflectMesh(); });
    add('hazard', function () {
      const m = new rt.THREE.Mesh(rt.hazardGeo(), new rt.THREE.MeshBasicMaterial({
        color: 0xff5a3c, transparent: true, opacity: 0.34, depthWrite: false, blending: rt.THREE.AdditiveBlending
      }));
      m.rotation.x = -Math.PI / 2;
      return m;
    });
    if (rt.three && rt.three.vfxLab && rt.three.vfxLab.lazyPresetNames) {
      rt.three.vfxLab.lazyPresetNames().forEach(function (pName) {
        add('vfxLab:' + pName, function () {
          const list = rt.three.vfxLab.ensurePreset(pName);
          return list && list[0] && list[0].group;
        });
      });
    }
    ['jade', 'fire', 'ice', 'poison', 'lightning'].forEach(function (el) {
      add('slash:' + el, function () {
        const s = rt.createInkSlash({ from: { x: 0, z: 0 }, to: { x: 0, z: 1 }, elem: el });
        return s.mesh;
      });
    });
    add('slash-arc', function () {
      const s = rt.createSlashArc({ from: { x: 0, z: 0 }, to: { x: 0, z: 1 }, elem: 'fire' });
      return s.mesh;
    });
    add('trail', function () { return new rt.THREE.Mesh(new rt.THREE.PlaneGeometry(1, 1), rt.trailMaterial()); });
    rt.materialVariants(rt.THREE, rt.art.glowTex || rt.art.trailTex || null).forEach(function (r) { R.push(r); });
    return R;
  }

  function warmShaders(budget) {
    if (!rt.three || !rt.three.renderer) return Promise.resolve();
    if (_warmP) return _warmP;
    const _tw = performance.now();
    _warmP = rt.warmScene({
      THREE: rt.THREE, renderer: rt.three.renderer, scene: rt.three.scene, camera: rt.three.camera,
      recipes: prewarmRecipes(),
      budgetMs: budget || 8, texPerFrame: 2,
      textures: [rt.art.trailTex, rt.art.torchGlow, rt.art.glowTex, rt.art.shadowTex,
        rt.art.images && rt.art.images.inkStroke, rt.art.images && rt.art.images.inkLit, rt.art.images && rt.art.images.inkDab]
    }).then(function (r) {
      rt.three.warm = r;
      try {
        const a = makeArenaGroup(rt.CFG.arenaR || 12);
        a.group.visible = false;
        if (a.group.parent !== rt.three.scene) rt.three.scene.add(a.group);
      } catch (e) { devWarn('[arenaPrewarm] warmShaders add', e); }
      if (window.console && console.info) console.info('[심안] 셰이더 예열 ' + r.ms + 'ms · 레시피 ' + r.recipes + ' · 텍스처 ' + r.textures + ' · 프로그램 ' + r.programs);
      rt.perfMark('warm', performance.now() - _tw, { budget: budget || 24, recipes: r.recipes, textures: r.textures, programs: r.programs });
      return r;
    }, function () { return null; });
    return _warmP;
  }

  function titlePrewarm() {
    if (_titleWarm || rt.qa.skipWarm) return _titleWarm;
    _titleWarm = true;
    const nextFrame = function (fn) {
      if (typeof requestAnimationFrame === 'function') requestAnimationFrame(function () { fn(); });
      else setTimeout(fn, 16);
    };
    const startWarm = function () {
      if (!rt.three || !rt.three.renderer || !rt.art) return;
      try { warmShaders(10); } catch (e) { devWarn('[arenaPrewarm] warmShaders', e); }
    };
    const startGround = function () {
      if (!rt.three || rt.S) return;
      const sel = ((rt.clamp(rt.titleSel || rt.save.stage || 1, 1, rt.MAX_STAGE || 999) - 1) % rt.STAGES.length) + 1;
      const act = rt.actOf(sel);
      const ids = rt.STAGES.filter(function (s) { return rt.actOf(s.id) === act; }).map(function (s) { return s.id; });
      ids.sort(function (a, b) { return (a === sel ? -1 : 0) - (b === sel ? -1 : 0); });
      const queue = ids.slice();
      const step = function () {
        if (!queue.length || rt.S) return;
        try { rt.prebakeGroundStage(queue.shift()); } catch (e) { devWarn('[arenaPrewarm] prebakeGroundStage', e); }
        nextFrame(step);
      };
      nextFrame(step);
    };
    nextFrame(function () { nextFrame(function () { startWarm(); startGround(); }); });
    return _titleWarm;
  }

  return {
    openArena,
    syncArenaLayoutProps3D,
    makeArenaGroup,
    prewarmRecipes,
    warmShaders,
    titlePrewarm,
    closeArena,
    stepArena
  };
}
