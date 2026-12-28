/* v2/js/modules/postfxStudio.js — v518: Studio PMREM PBR EnvMap (Joseon Ember & Jade) + pmndrs/postprocessing Mipmap Bloom/SMAA/ACES */

/**
 * Installs a dark-studio HDRI light-card PMREM environment on `scene.environment`
 * tuned for Joseon dark-fantasy ink/lacquer/forged-steel contrast so metallic boss
 * weapons, armor plates, gold ornaments, and Hunyuan3D 2.1 PBR catch crisp highlights.
 */
export function installStudioPbrEnv(THREE, renderer, scene) {
  if (!THREE || !renderer || !scene || typeof THREE.PMREMGenerator !== 'function') return null;
  try {
    const pmrem = new THREE.PMREMGenerator(renderer);
    pmrem.compileEquirectangularShader();
    const envScene = new THREE.Scene();
    envScene.background = new THREE.Color(0x080a11);

    const addCard = (w, h, colorHex, intensity, pos, lookAt) => {
      const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(colorHex).multiplyScalar(intensity), side: THREE.DoubleSide });
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
      mesh.position.set(pos[0], pos[1], pos[2]);
      mesh.lookAt(lookAt[0], lookAt[1], lookAt[2]);
      envScene.add(mesh);
    };

    // Low-glare dark-fantasy PBR light cards for forged steel blades & armor plates
    addCard(6.8, 4.6, 0xffd49a, 1.5, [5.5, 4.8, 5.2], [0, 0, 0]);
    addCard(7.2, 4.4, 0x8ad8ff, 1.2, [-6.0, 4.5, -5.5], [0, 0, 0]);
    addCard(8.2, 2.0, 0xff5430, 0.55, [0.0, -1.8, -6.5], [0, 0, 0]);
    addCard(5.2, 5.2, 0xdbe6ff, 0.65, [0.0, 7.2, 0.5], [0, 0, 0]);

    const rt = pmrem.fromScene(envScene, 0.032);
    scene.environment = rt.texture;
    if ('environmentIntensity' in scene) scene.environmentIntensity = 0.48;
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
 * Mipmap Blur Bloom (threshold tuned to 0.88 so SDR emissive ink/quarks sprites catch glow)
 * + SMAA + ACES Filmic ToneMapping + subtle Vignette.
 */
export function createStudioPostComposer(THREE, renderer, scene, camera, opts) {
  const o = opts || {};
  let q = o.quality || 'high';
  let composer = null;
  let bloom = null;
  let chroma = null;
  let chromaPass = null;
  let chromaT = 0;
  let disposed = false;

  if (typeof document !== 'undefined') {
    import('postprocessing').then((PP) => {
      if (disposed) return;
      const isMob = !!(o.isMobile || q === 'mobile');
      composer = new PP.EffectComposer(renderer, { frameBufferType: THREE.HalfFloatType, multisampling: 0 });
      composer.addPass(new PP.RenderPass(scene, camera));
      bloom = new PP.BloomEffect({
        mipmapBlur: true,
        luminanceThreshold: o.threshold != null ? o.threshold : 1.24,
        luminanceSmoothing: 0.24,
        intensity: q === 'off' ? 0 : (o.strength != null ? o.strength : (isMob ? 0.26 : 0.30)),
        radius: o.radius != null ? o.radius : 0.46,
        kernelSize: isMob ? PP.KernelSize.SMALL : PP.KernelSize.MEDIUM
      });
      const tone = new PP.ToneMappingEffect({ mode: PP.ToneMappingMode.ACES_FILMIC });
      const vig = new PP.VignetteEffect({ eskil: false, offset: 0.28, darkness: isMob ? 0.46 : 0.52 });
      if (isMob) {
        composer.addPass(new PP.EffectPass(camera, bloom, vig, tone));
      } else {
        const smaa = new PP.SMAAEffect();
        composer.addPass(new PP.EffectPass(camera, smaa, bloom, vig, tone));
      }
      try {
        chroma = new PP.ChromaticAberrationEffect({ offset: new THREE.Vector2(0, 0), radialModulation: true, modulationOffset: 0.35 });
        chromaPass = new PP.EffectPass(camera, chroma);
        chromaPass.enabled = false;
        composer.insertPass(chromaPass, composer.passes.length - 1);
      } catch (ce) { chroma = null; }
      const sz = renderer.getSize(new THREE.Vector2());
      composer.setSize(sz.x, sz.y);
    }).catch((err) => { console.warn('[postfxStudio] composer init failed:', err); });
  }

  return {
    get quality() { return q; },
    get composer() { return composer; },
    get isStudio() { return true; },
    get active() { return !!composer && q !== 'off'; },
    get bloomPass() { return bloom; },
    get post() { return []; },
    get hasDepth() { return false; },
    pulseChromatic(strength) {
      if (q === 'off') return;
      chromaT = Math.min(1.0, Math.max(chromaT, strength || 0.7));
      if (chromaPass) chromaPass.enabled = true;
    },
    render(dt) {
      if (chroma) {
        if (chromaT > 0.004) {
          const amt = chromaT * 0.0026;
          chroma.offset.set(amt, amt * 0.45);
          chromaT *= Math.exp(-(dt || 0.016) * 11.0);
        } else if (chromaT > 0) {
          chromaT = 0;
          chroma.offset.set(0, 0);
          if (chromaPass) chromaPass.enabled = false;
        }
      }
      /* v652: 품질 off 면 EffectComposer(SMAA+Bloom) 패스를 건너뛰고 씬을 직접 그린다. */
      if (composer && q !== 'off') composer.render(dt);
      else renderer.render(scene, camera);
    },
    setSize(w, h) { if (composer) composer.setSize(w, h); },
    setQuality(nq) {
      q = nq;
      if (bloom) bloom.intensity = nq === 'off' ? 0 : (nq === 'low' ? 0.14 : (o.strength != null ? o.strength : (nq === 'mobile' ? 0.26 : 0.30)));
    },
    setStrength(s) { if (bloom) bloom.intensity = s; },
    dispose() { disposed = true; if (composer) composer.dispose(); composer = null; }
  };
}
