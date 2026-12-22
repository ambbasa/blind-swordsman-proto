/* v2/js/modules/bossRiteBeacons.js — v590 visible 3D beacons & luminous cores for boss signature props */
import { SWIRL_VERT, BOSS_RUNE_FRAG } from './simanVfxShaders.js?v=v592';

export function addRitePropBeacon(THREE, parent, p) {
  const isPearl = p.model === 'interactiveBloodstone';
  const isLantern = p.model === 'lantern';
  const col = isPearl ? 0x5ef0d4 : (isLantern ? 0xffa64a : 0xffc852);
  const bRing = new THREE.Mesh(
    new THREE.PlaneGeometry(isPearl ? 2.1 : 2.6, isPearl ? 2.1 : 2.6),
    new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uOpacity: { value: 0.92 }, uColor: { value: new THREE.Color(col) } },
      vertexShader: SWIRL_VERT, fragmentShader: BOSS_RUNE_FRAG,
      transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide
    })
  );
  bRing.rotation.x = -Math.PI / 2;
  bRing.position.set(p.x, 0.08, p.z);
  bRing.renderOrder = 4;
  bRing.userData.riteProp = p;
  bRing.visible = !p.used;
  parent.add(bRing);

  const coreGeo = isPearl ? new THREE.SphereGeometry(0.32, 16, 12) : new THREE.OctahedronGeometry(0.40, 0);
  const coreMat = new THREE.MeshStandardMaterial({
    color: col, emissive: new THREE.Color(col), emissiveIntensity: 1.55,
    roughness: 0.18, metalness: 0.25, transparent: true, opacity: 0.95
  });
  const core = new THREE.Mesh(coreGeo, coreMat);
  core.position.set(p.x, isPearl ? 0.62 : 0.88, p.z);
  core.userData.riteProp = p;
  core.userData.beaconCore = true;
  core.userData.baseY = core.position.y;
  core.visible = !p.used;
  parent.add(core);
}

export function tintRitePropModel(THREE, model, p) {
  if (!THREE || !model || !model.traverse) return;
  const isPearlM = p.model === 'interactiveBloodstone';
  const isLanternM = p.model === 'lantern';
  const tintCol = new THREE.Color(isPearlM ? 0x4ee8cc : (isLanternM ? 0xffa64a : 0xffc852));
  model.traverse(function (n) {
    if (!n.isMesh || !n.material) return;
    const nm = n.material.clone ? n.material.clone() : n.material;
    if (nm.emissiveMap) {
      if (nm.emissive && nm.emissive.setHex) nm.emissive.setHex(0xffffff);
      nm.emissiveIntensity = isPearlM ? 1.45 : 1.15;
      if ('envMapIntensity' in nm) nm.envMapIntensity = 1.28;
    } else {
      if (nm.color && nm.color.lerp) nm.color.lerp(tintCol, isPearlM ? 0.28 : 0.22);
      if (nm.emissive && nm.emissive.copy) { nm.emissive.copy(tintCol); nm.emissiveIntensity = isPearlM ? 0.42 : 0.34; }
      if ('roughness' in nm) nm.roughness = isPearlM ? 0.38 : 0.46;
      if ('envMapIntensity' in nm) nm.envMapIntensity = 1.05;
    }
    n.material = nm;
  });
}
