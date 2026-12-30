import * as THREE from 'three';
import { WF } from '../cardstock.js';
import { computeVisionRadius, computeVisionFogAmount } from './bossVision.js?v=v707';

export const SIMAN_FOG = { inner: 0.85, outer: 1.38, amount: 0.9, color: [0.012, 0.01, 0.014] };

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
float hash21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x), mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x), f.y);
}
float fbm(vec2 p) {
  float a = 0.5, s = 0.0;
  for (int i = 0; i < 4; i++) { s += a * vnoise(p); p = p * 2.03 + vec2(1.7, 9.2); a *= 0.5; }
  return s;
}
void main() {
  vec4 vp = uInvProj * vec4(vNdc, 1.0, 1.0);
  vec3 rd = normalize((uCamWorld * vec4(vp.xyz / vp.w, 0.0)).xyz);
  float t = (uGroundY - uCamPos.y) / min(rd.y, -1e-3);
  vec2 hit = uCamPos.xz + rd.xz * t;
  vec2 rel = hit - uHero.xz;
  float d = length(rel);
  float rn = d / max(uRadius, 0.001);
  vec2 q = rel / max(uRadius, 0.001);
  float tm = uTime * uWobble;
  vec2 flow = vec2(tm * 0.035, -tm * 0.027);
  vec2 warp = vec2(fbm(q * 1.6 + flow), fbm(q * 1.6 - flow + vec2(5.2, 1.3))) - 0.5;
  float n = fbm(q * 2.4 + warp * 1.4 + flow * 0.7);
  float edgeMask = smoothstep(0.5, 0.8, rn) * (1.0 - smoothstep(1.45, 1.9, rn));
  float warped = rn + (n - 0.5) * 0.85 * edgeMask + (warp.x - warp.y) * 0.4 * edgeMask;
  float band = smoothstep(0.85, 1.38, warped);
  float smoke = fbm(q * 4.2 + warp * 2.0 - flow * 1.3);
  band *= 1.0 - 0.28 * (1.0 - smoothstep(1.0, 1.6, rn)) * smoothstep(0.35, 0.75, smoke) * edgeMask;
  band = clamp(band + (smoke - 0.5) * 0.22 * edgeMask * band * (1.0 - band) * 2.0, 0.0, 1.0);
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
    const baseR = rt.ringR ? rt.ringR() : WF.uWfRange.value.x / 0.88;
    uniforms.uRadius.value = computeVisionRadius(S, baseR);
    uniforms.uAmount.value = computeVisionFogAmount(S, SIMAN_FOG.amount);
    uniforms.uTime.value = S.elapsed || 0;
    uniforms.uWobble.value = rt.reducedMotion && rt.reducedMotion() ? 0 : 1;
  }

  return { syncSimanFog: syncSimanFog };
}
