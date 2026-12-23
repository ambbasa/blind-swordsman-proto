/* v2/js/modules/bossRiteBeacons.js — v590 visible 3D beacons & luminous cores for boss signature props */
import { SWIRL_VERT, BOSS_RUNE_FRAG } from './simanVfxShaders.js?v=v597';

export function addRitePropBeacon(THREE, parent, p) {
  const isPearl = p.model === 'interactiveBloodstone';
  const isLantern = p.model === 'lantern';
  const col = isPearl ? 0x5ef0d4 : (isLantern ? 0xffa64a : 0xffc852);
  const bRing = new THREE.Mesh(
    new THREE.PlaneGeometry(isPearl ? 2.2 : 2.9, isPearl ? 2.2 : 2.9),
    new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uOpacity: { value: 0.62 }, uColor: { value: new THREE.Color(col) } },
      vertexShader: SWIRL_VERT, fragmentShader: BOSS_RUNE_FRAG,
      transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide
    })
  );
  bRing.rotation.x = -Math.PI / 2;
  bRing.position.set(p.x, 0.065, p.z);
  bRing.renderOrder = 4;
  bRing.userData.riteProp = p;
  bRing.visible = !p.used;
  parent.add(bRing);

  /* v597: 원시 팔면체 덩어리 대신 은은한 PBR 등불 잔광 점광원(PointLight)으로 상호작용 기물 강조 */
  const ptLight = new THREE.PointLight(col, isPearl ? 2.2 : 1.8, 7.5, 1.8);
  ptLight.position.set(p.x, isPearl ? 1.1 : 1.8, p.z);
  ptLight.userData.riteProp = p;
  ptLight.visible = !p.used;
  parent.add(ptLight);
}

export function tintRitePropModel(THREE, model, p) {
  if (!THREE || !model || !model.traverse) return;
  const isPearlM = p.model === 'interactiveBloodstone';
  const isLanternM = p.model === 'lantern';
  const rimCol = new THREE.Color(isPearlM ? 0x4ee8cc : (isLanternM ? 0xffa64a : 0xd9a84e));
  /* v597: 원본 PBR 기와·목재·청동 텍스처/거칠기/그림자를 100% 보존하고 극미세 림발광만 추가 (플라스틱 노랑 뭉개짐 완전 제거) */
  model.traverse(function (n) {
    if (!n.isMesh || !n.material) return;
    n.castShadow = true;
    n.receiveShadow = true;
    const nm = n.material.clone ? n.material.clone() : n.material;
    if (nm.emissiveMap) {
      if (nm.emissive && nm.emissive.setHex) nm.emissive.setHex(0xffffff);
      nm.emissiveIntensity = isPearlM ? 0.85 : 0.65;
    } else if (nm.emissive && nm.emissive.copy) {
      nm.emissive.copy(rimCol);
      nm.emissiveIntensity = isPearlM ? 0.14 : 0.05;
    }
    if ('envMapIntensity' in nm) nm.envMapIntensity = 1.15;
    n.material = nm;
  });
}
