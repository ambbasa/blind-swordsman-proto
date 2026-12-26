import * as THREE from 'three';
import { WF } from '../cardstock.js';

export const SIMAN_FOG = { inner: 0.88, outer: 1.32, amount: 0.9, color: [0.012, 0.01, 0.014] };

const VERT = /* glsl */`
varying vec2 vNdc;
void main() {
  vNdc = position.xy;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

const FRAG = /* glsl */`
uniform mat4 uInvProj;
uniform mat4 uCamWorld;
uniform vec3 uCamPos;
uniform vec3 uHero;
uniform float uGroundY;
uniform float uRadius;
uniform float uAmount;
uniform float uTime;
uniform float uWobble;
uniform vec3 uColor;
varying vec2 vNdc;
void main() {
  vec4 vp = uInvProj * vec4(vNdc, 1.0, 1.0);
  vec3 rd = normalize((uCamWorld * vec4(vp.xyz / vp.w, 0.0)).xyz);
  float t = (uGroundY - uCamPos.y) / min(rd.y, -1e-3);
  vec2 hit = uCamPos.xz + rd.xz * t;
  vec2 rel = hit - uHero.xz;
  float d = length(rel);
  float ang = atan(rel.y, rel.x);
  float edge = smoothstep(uRadius * 0.78, uRadius * 0.88, d) * (1.0 - smoothstep(uRadius * 1.32, uRadius * 1.52, d));
  float wob = (sin(ang * 5.0 + uTime * 0.45) * 0.6 + sin(ang * 9.0 - uTime * 0.31 + hit.x * 0.2) * 0.4) * uRadius * 0.045 * uWobble * edge;
  float band = smoothstep(uRadius * 0.88, uRadius * 1.32, d + wob);
  gl_FragColor = vec4(uColor, band * uAmount);
}
`;

export function createSimanFog3d(rt) {
  let mesh = null;
  const uniforms = {
    uInvProj: { value: new THREE.Matrix4() },
    uCamWorld: { value: new THREE.Matrix4() },
    uCamPos: { value: new THREE.Vector3() },
    uHero: { value: new THREE.Vector3() },
    uGroundY: { value: 0 },
    uRadius: { value: 6 },
    uAmount: { value: SIMAN_FOG.amount },
    uTime: { value: 0 },
    uWobble: { value: 1 },
    uColor: { value: new THREE.Vector3(...SIMAN_FOG.color) }
  };

  function ensure(scene) {
    if (mesh && mesh.parent === scene) return;
    if (mesh && mesh.parent) mesh.parent.remove(mesh);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    const mat = new THREE.ShaderMaterial({
      uniforms: uniforms,
      vertexShader: VERT,
      fragmentShader: FRAG,
      transparent: true,
      depthTest: false,
      depthWrite: false
    });
    mesh = new THREE.Mesh(geo, mat);
    mesh.name = 'siman-fog';
    mesh.frustumCulled = false;
    mesh.renderOrder = 900;
    mesh.visible = false;
    scene.add(mesh);
  }

  function syncSimanFog() {
    const three = rt.three;
    const scene = three && three.scene;
    const cam = three && three.camera;
    const S = rt.S;
    if (!scene || !cam) return;
    const on = !!(S && S.playing && S.hero && WF.uWfAmt.value.w > 0.5);
    if (!on) { if (mesh) mesh.visible = false; return; }
    ensure(scene);
    mesh.visible = true;
    cam.updateMatrixWorld();
    uniforms.uInvProj.value.copy(cam.projectionMatrixInverse);
    uniforms.uCamWorld.value.copy(cam.matrixWorld);
    uniforms.uCamPos.value.setFromMatrixPosition(cam.matrixWorld);
    const hero = S.hero;
    uniforms.uHero.value.set(hero.x, 0, hero.z);
    uniforms.uGroundY.value = rt.groundYAt ? rt.groundYAt(hero.x, hero.z) : 0;
    uniforms.uRadius.value = WF.uWfRange.value.x / SIMAN_FOG.inner;
    uniforms.uTime.value = S.elapsed || 0;
    uniforms.uWobble.value = rt.reducedMotion && rt.reducedMotion() ? 0 : 1;
  }

  return { syncSimanFog: syncSimanFog };
}
