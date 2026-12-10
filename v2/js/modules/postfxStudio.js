/* v2/js/modules/postfxStudio.js — v514: Studio PMREM PBR EnvMap + pmndrs/postprocessing (Mipmap Bloom + SMAA + ACES) */

/**
 * Installs a dark-studio HDRI light-card PMREM environment on `scene.environment`
 * so metallic boss weapons, armor plates, gold ornaments, and Hunyuan3D 2.1 PBR
 * maps catch crisp warm/cool specular highlights instead of looking like matte plastic.
 */
export function installStudioPbrEnv(THREE, renderer, scene) {
  if (!THREE || !renderer || !scene || typeof THREE.PMREMGenerator !== 'function') return null;
  try {
    const pmrem = new THREE.PMREMGenerator(renderer);
    pmrem.compileEquirectangularShader();
    const envScene = new THREE.Scene();
    envScene.background = new THREE.Color(0x090b12);

    const addCard = (w, h, colorHex, intensity, pos, lookAt) => {
      const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(colorHex).multiplyScalar(intensity), side: THREE.DoubleSide });
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
      mesh.position.set(pos[0], pos[1], pos[2]);
      mesh.lookAt(lookAt[0], lookAt[1], lookAt[2]);
      envScene.add(mesh);
    };

    // Key warm torch/lantern studio card (front-right-high)
    addCard(6.5, 4.5, 0xffd6a5, 3.2, [5.5, 4.8, 5.2], [0, 0, 0]);
    // Cool moonlit rim card (back-left-high) for sharp metallic edge separation
    addCard(7.0, 4.2, 0x8cb8ff, 2.8, [-6.0, 4.5, -5.5], [0, 0, 0]);
    // Crimson ember bounce strip (low-back) for dark-fantasy Eastern lacquer & bronze
    addCard(8.0, 1.8, 0xff5a36, 1.4, [0.0, -1.8, -6.5], [0, 0, 0]);
    // Soft overhead skylight strip
    addCard(5.0, 5.0, 0xd8e4ff, 1.5, [0.0, 7.2, 0.5], [0, 0, 0]);

    const rt = pmrem.fromScene(envScene, 0.035);
    scene.environment = rt.texture;
    if ('environmentIntensity' in scene) scene.environmentIntensity = 0.78;
    envScene.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      if (o.material) o.material.dispose();
    });
    pmrem.dispose();
    return {
      texture: rt.texture,
      dispose() { rt.dispose(); }
    };
  } catch (e) {
    return null;
  }
}

/**
 * Creates a pmndrs/postprocessing EffectComposer (async browser loader) with single-pass
 * Mipmap Blur Bloom + SMAA + ACES Filmic ToneMapping + subtle Vignette.
 */
export function createStudioPostComposer(THREE, renderer, scene, camera, opts) {
  const o = opts || {};
  let q = o.quality || 'high';
  let composer = null;
  let bloom = null;
  let disposed = false;

  if (typeof document !== 'undefined') {
    import('postprocessing').then((PP) => {
      if (disposed) return;
      composer = new PP.EffectComposer(renderer, { frameBufferType: THREE.HalfFloatType });
      composer.addPass(new PP.RenderPass(scene, camera));
      bloom = new PP.BloomEffect({
        mipmapBlur: true,
        luminanceThreshold: o.threshold != null ? o.threshold : 1.12,
        luminanceSmoothing: 0.18,
        intensity: q === 'off' ? 0 : (o.strength != null ? o.strength : 0.42),
        radius: o.radius != null ? o.radius : 0.58,
        kernelSize: PP.KernelSize.MEDIUM
      });
      const smaa = new PP.SMAAEffect();
      const tone = new PP.ToneMappingEffect({ mode: PP.ToneMappingMode.ACES_FILMIC });
      const vig = new PP.VignetteEffect({ eskil: false, offset: 0.24, darkness: 0.42 });
      composer.addPass(new PP.EffectPass(camera, smaa, bloom, tone, vig));
      const sz = renderer.getSize(new THREE.Vector2());
      composer.setSize(sz.x, sz.y);
    }).catch((err) => { void err; });
  }

  return {
    get quality() { return q; },
    get composer() { return composer; },
    get bloomPass() { return bloom; },
    get post() { return []; },
    get hasDepth() { return false; },
    render(dt) {
      if (composer) composer.render(dt);
      else renderer.render(scene, camera);
    },
    setSize(w, h) { if (composer) composer.setSize(w, h); },
    setQuality(nq) {
      q = nq;
      if (bloom) bloom.intensity = nq === 'off' ? 0 : (nq === 'low' ? 0.28 : (o.strength != null ? o.strength : 0.42));
    },
    setStrength(s) { if (bloom) bloom.intensity = s; },
    dispose() { disposed = true; if (composer) composer.dispose(); composer = null; }
  };
}
