/* v2/js/modules/bossRiteBeacons.js — v584 3D PBR/Fresnel beacons for boss signature props */
import { GLOW_SHELL_VERT, GLOW_SHELL_FRAG } from './simanVfxShaders.js?v=v584';

export function addRitePropBeacon(THREE, parent, p) {
  const col = p.model === 'interactiveBloodstone' ? 0x5ef0d4 : (p.model === 'lantern' ? 0xffa64a : 0xffcc5c);
  const bRing = new THREE.Mesh(
    new THREE.RingGeometry(0.62, 0.92, 32),
    new THREE.ShaderMaterial({
      uniforms: { uColor: { value: new THREE.Color(col) }, uOpacity: { value: 0.80 }, uRimPow: { value: 1.4 }, uGain: { value: 1.35 } },
      vertexShader: GLOW_SHELL_VERT, fragmentShader: GLOW_SHELL_FRAG,
      transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, side: THREE.DoubleSide
    })
  );
  bRing.rotation.x = -Math.PI / 2;
  bRing.position.set(p.x, 0.06, p.z);
  bRing.userData.riteProp = p;
  bRing.visible = !p.used;
  parent.add(bRing);

  const bH = Math.max(2.2, (p.height || 1.4) * 1.5);
  const bRay = new THREE.Mesh(
    new THREE.CylinderGeometry(0.08, 0.34, bH, 16, 1, true),
    new THREE.ShaderMaterial({
      uniforms: { uColor: { value: new THREE.Color(col) }, uOpacity: { value: 0.34 }, uRimPow: { value: 1.8 }, uGain: { value: 1.28 } },
      vertexShader: GLOW_SHELL_VERT, fragmentShader: GLOW_SHELL_FRAG,
      transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, side: THREE.DoubleSide
    })
  );
  bRay.position.set(p.x, bH * 0.5, p.z);
  bRay.userData.riteProp = p;
  bRay.visible = !p.used;
  parent.add(bRay);
}
