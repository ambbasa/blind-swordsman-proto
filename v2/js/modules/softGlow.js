import * as THREE from 'three';

let _sharedGlowTex = null;

export function getSharedSoftGlowTexture() {
  if (_sharedGlowTex) return _sharedGlowTex;
  if (typeof document === 'undefined') return null;
  const size = 128;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  if (!ctx) return null;
  const half = size * 0.5;
  const g = ctx.createRadialGradient(half, half, 0, half, half, half);
  g.addColorStop(0.0, 'rgba(255,255,255,0.85)');
  g.addColorStop(0.22, 'rgba(255,255,255,0.46)');
  g.addColorStop(0.50, 'rgba(255,255,255,0.15)');
  g.addColorStop(0.78, 'rgba(255,255,255,0.03)');
  g.addColorStop(0.95, 'rgba(255,255,255,0.0)');
  g.addColorStop(1.0, 'rgba(255,255,255,0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = false;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  _sharedGlowTex = tex;
  return _sharedGlowTex;
}

export function createSoftGlowMaterial(colorHex = 0xffffff, opacity = 0.35) {
  return new THREE.SpriteMaterial({
    map: getSharedSoftGlowTexture(),
    color: colorHex,
    transparent: true,
    opacity,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    fog: false
  });
}

export function createSoftGlowSprite(colorHex = 0xffffff, opacity = 0.35, scale = 1.0, renderOrder = 6) {
  const mat = createSoftGlowMaterial(colorHex, opacity);
  const spr = new THREE.Sprite(mat);
  spr.scale.set(scale, scale, 1);
  spr.renderOrder = renderOrder;
  spr.frustumCulled = false;
  return spr;
}
