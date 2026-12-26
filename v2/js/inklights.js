/* v2/js/inklights.js — Three.js r170 동적 점광원 풀 & 3D 지면 소나 셰이더 모듈.
   v0.39: 지면 전용 시야안개(uSightFog) 블록은 은퇴했다 — 같은 계산을 cardstock.js 의
   월드 공통 재질 패치가 지면·소품·캐릭터까지 한 규칙으로 나눠 맡는다(이중 안개 방지).
   여기에는 소나 링 하나만 남는다. */
import * as THREE from 'three';
import { color as palColor } from './palette.js';

/** Pool of short-lived point lights for slash/impact flashes.
 *  Lights stay `visible` for their whole life and are "off" at intensity 0: three.js bakes the number of
 *  visible lights into every lit material's program, so toggling visibility would relink every
 *  MeshStandardMaterial on each burst (frame hitches). Create the pool before any material prewarm. */
export class InkLightPool {
  constructor(scene, { maxLights = 4, distance = 14, decay = 2 } = {}) {
    this.scene = scene;
    this.pool = [];
    this.active = [];
    for (let i = 0; i < maxLights; i++) {
      const light = new THREE.PointLight(0xffffff, 0, distance, decay);
      light.castShadow = false;
      scene.add(light);
      this.pool.push({ light, life: 0, maxLife: 1, peak: 0 });
    }
  }

  /** Flashes one light at (x, y, z); steals the slot closest to expiring when all are busy. */
  burst(x, y, z, { color = 0, intensity = 4.5, duration = 0.28, distance = 14 } = {}) {
    if (!this.pool.length) return;
    let slot = this.pool.find((s) => s.life <= 0);
    if (!slot) slot = this.pool.reduce((a, b) => (a.life < b.life ? a : b));
    if (color && color.isColor) slot.light.color.copy(color);
    else if (color) slot.light.color.setHex(color);
    else slot.light.color.copy(palColor('jade'));
    slot.light.distance = distance;
    slot.light.position.set(x, y, z);
    slot.light.intensity = intensity;
    slot.peak = intensity;
    slot.life = duration;
    slot.maxLife = Math.max(0.01, duration);
    if (!this.active.includes(slot)) this.active.push(slot);
  }

  /** Fades active lights (quadratic falloff); call once per frame. */
  update(dt) {
    for (let i = this.active.length - 1; i >= 0; i--) {
      const s = this.active[i];
      s.life -= dt;
      if (s.life <= 0) {
        s.life = 0;
        s.light.intensity = 0;
        this.active.splice(i, 1);
      } else {
        const k = s.life / s.maxLife;
        s.light.intensity = s.peak * k * k;
      }
    }
  }

  dispose() {
    for (const s of this.pool) this.scene.remove(s.light);
    this.pool.length = 0;
    this.active.length = 0;
  }
}

/** Shared uniforms for attachGroundInkShader. All lengths are world units (metres). */
export function createWorldInkUniforms() {
  return {
    uHeroPos: { value: new THREE.Vector3(0, 0, 0) },
    uSonarOrigin: { value: new THREE.Vector3(0, 0, 0) },
    uSonarRadius: { value: 0.0 },
    uSonarWidth: { value: 0.4 },
    uSonarAlpha: { value: 0.0 },
    uSonarColor: { value: palColor('jade').clone() },
    /* v0.62 lightning-energy-skill-vfx: 스캔 바닥 균열 틈새 발열 글로우(번개·참·보스 강타 연동) */
    uCrackHeatPos: { value: new THREE.Vector3(0, 0, 0) },
    uCrackHeatRadius: { value: 3.5 },
    uCrackHeatAmt: { value: 0.0 },
    uCrackHeatCol: { value: new THREE.Color(0xff9838) },
    /* v0.97 전투 바닥 달빛·테마 프레넬 반사광(추가 드로우콜 없음) */
    uGroundSheenCol: { value: new THREE.Color(0xffebb8) },
    uGroundSheenAmt: { value: 0.20 },
    uGroundMode: { value: 0.0 },
    uGroundTime: { value: 0.0 },
    uMoonDir: { value: new THREE.Vector3(-0.42, 0.72, 0.55) },
    uMoonCol: { value: new THREE.Color(0x8ec8f0) },
    uWarmCol: { value: new THREE.Color(0xff8a34) },
    uWarmPool0: { value: new THREE.Vector4(0, 0, 8, 0) },
    uWarmPool1: { value: new THREE.Vector4(0, 0, 8, 0) },
    uWarmPool2: { value: new THREE.Vector4(0, 0, 8, 0) },
    uWarmPool3: { value: new THREE.Vector4(0, 0, 8, 0) },
    uLowMistCol: { value: new THREE.Color(0x13222e) },
    uLowMistAmt: { value: 0.26 }
  };
}

/** Injects the ground-projected sonar ring into a lit material.
 *  Meant for ground materials only (userData.inkGround); idempotent per material. */
export function attachGroundInkShader(material, uniforms) {
  if (!material || material.userData._inkShaderAttached) return;
  material.userData._inkShaderAttached = true;

  const prevCompile = material.onBeforeCompile;
  material.onBeforeCompile = (shader, renderer) => {
    if (prevCompile) prevCompile(shader, renderer);
    Object.assign(shader.uniforms, uniforms);
    shader.uniforms.uMacroMap = { value: material.userData.macroMap || null };
    shader.uniforms.uHasMacroMap = { value: material.userData.macroMap ? 1.0 : 0.0 };

    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vInkWorldPos;`)
      .replace('#include <worldpos_vertex>', `#include <worldpos_vertex>
        vec4 inkWp = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          inkWp = instanceMatrix * inkWp;
        #endif
        inkWp = modelMatrix * inkWp;
        vInkWorldPos = inkWp.xyz;`);

    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vInkWorldPos;
        uniform vec3 uSonarOrigin;
        uniform float uSonarRadius;
        uniform float uSonarWidth;
        uniform float uSonarAlpha;
        uniform vec3 uSonarColor;
        uniform vec3 uCrackHeatPos;
        uniform float uCrackHeatRadius;
        uniform float uCrackHeatAmt;
        uniform vec3 uCrackHeatCol;
        uniform vec3 uGroundSheenCol;
        uniform float uGroundSheenAmt;
        uniform float uGroundMode;
        uniform float uGroundTime;
        uniform vec3 uHeroPos;
        uniform vec3 uMoonDir;
        uniform vec3 uMoonCol;
        uniform vec3 uWarmCol;
        uniform vec4 uWarmPool0;
        uniform vec4 uWarmPool1;
        uniform vec4 uWarmPool2;
        uniform vec4 uWarmPool3;
        uniform vec3 uLowMistCol;
        uniform float uLowMistAmt;
        uniform sampler2D uMacroMap;
        uniform float uHasMacroMap;
        float _gH21(vec2 p) {
          p = fract(p * vec2(123.34, 456.21));
          p += dot(p, p + 45.32);
          return fract(p.x * p.y);
        }
        float _gNoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          float a = _gH21(i);
          float b = _gH21(i + vec2(1.0, 0.0));
          float c = _gH21(i + vec2(0.0, 1.0));
          float d = _gH21(i + vec2(1.0, 1.0));
          return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
        }
        float _gFbm(vec2 p) {
          return _gNoise(p) * 0.62 + _gNoise(p * 2.13 + 7.4) * 0.28 + _gNoise(p * 4.37 - 3.1) * 0.10;
        }
        /* Wave H3 (v563): 순수 회전 삼각 FBM — 모바일 GPU에서도 축 정렬 45도 사각 격자 생성 원천 불가 */
        float _gRippleLayer(vec2 p, float t) {
          vec2 cell = floor(p);
          vec2 lv = fract(p);
          float h = _gH21(cell);
          float h2 = _gH21(cell + vec2(17.3, 9.1));
          vec2 ctr = vec2(0.24 + 0.52 * h, 0.24 + 0.52 * h2);
          float ph = fract(t * (0.68 + 0.36 * h) + h2 * 3.17);
          float d = length(lv - ctr);
          float rad = ph * 0.42;
          float ring = exp(-pow((d - rad) / 0.038, 2.0)) * 0.72 + exp(-pow((d - rad * 0.62) / 0.032, 2.0)) * 0.35;
          float env = (1.0 - ph) * (1.0 - ph) * smoothstep(0.0, 0.10, ph);
          return ring * env * step(0.48, h);
        }
        float _gWave(vec2 p) {
          float v = 0.0;
          v += sin(p.x * 1.13 + p.y * 0.71) * cos(p.y * 1.07 - p.x * 0.63) * 0.48;
          vec2 q = vec2(p.x * 0.86 - p.y * 0.51, p.x * 0.51 + p.y * 0.86) * 2.17 + vec2(3.7, -2.1);
          v += sin(q.x * 1.09 - q.y * 0.83) * cos(q.y * 1.21 + q.x * 0.59) * 0.30;
          vec2 r = vec2(p.x * 0.42 + p.y * 0.91, -p.x * 0.91 + p.y * 0.42) * 4.43 + vec2(-5.2, 6.8);
          v += sin(r.x + cos(r.y * 1.15)) * 0.22;
          return clamp(0.5 + 0.48 * v, 0.0, 1.0);
        }
        float _gGoboShadow(vec2 wp, float t) {
          vec2 cloudP = wp * 0.082 + vec2(t * 0.048, -t * 0.028);
          float cloudBand = smoothstep(0.46, 0.82, _gWave(cloudP));
          float sway = sin(t * 0.46 + wp.y * 0.14) * 0.55 + cos(t * 0.31 + wp.x * 0.11) * 0.35;
          vec2 pineP = vec2(wp.x * 0.34 + wp.y * 0.22 + sway * 0.28, wp.y * 0.26 - wp.x * 0.16);
          float boughEnv = smoothstep(0.38, 0.76, _gWave(wp * 0.17 + vec2(sway * 0.18, -sway * 0.12)));
          float needles = smoothstep(0.30, 0.82, 0.5 + 0.5 * sin(pineP.x * 2.15 + sin(pineP.y * 1.85) * 1.15));
          float pineShadow = boughEnv * needles;
          return clamp(cloudBand * 0.52 + pineShadow * 0.62, 0.0, 1.0);
        }`)
      .replace('#include <map_fragment>', `#include <map_fragment>
        if (uHasMacroMap > 0.5) {
          vec2 macroUv = clamp(vInkWorldPos.xz / 116.0 + 0.5, 0.002, 0.998);
          vec3 macroCol = texture2D(uMacroMap, macroUv).rgb;
          if (uGroundMode > 3.5) {
            /* 강(river): 수로 청록·심연 톤은 강하게 살리고 강변 둑은 실사 균열 진흙 PBR 유지 */
            float waterMask = smoothstep(0.02, 0.14, macroCol.b - macroCol.r * 0.85);
            vec3 bankTint = mix(vec3(1.0), clamp(macroCol * 2.1, vec3(0.45), vec3(1.35)), 0.58);
            diffuseColor.rgb = mix(diffuseColor.rgb * bankTint, macroCol * 1.15, waterMask * 0.72);
          } else if (uGroundMode > 2.5) {
            /* 설산(snow): 실사 눈 입자·바람결 보존 + 푸른 설원 음영·프롭 기저 어둠만 부드럽게 반영 */
            vec3 snowMacro = mix(vec3(1.0), clamp(macroCol * 1.18, vec3(0.52), vec3(1.14)), 0.42);
            diffuseColor.rgb *= snowMacro;
          } else if (uGroundMode > 1.5) {
            /* 숲길(forest): 실사 낙엽·이끼·부엽토 디테일 보존 + 스테이지 비취/숲 톤과 길·프롭 침상 반영 */
            vec3 forestMacro = mix(vec3(1.0), clamp(macroCol * 2.35, vec3(0.32), vec3(1.42)), 0.62);
            diffuseColor.rgb *= forestMacro;
          } else {
            /* 석조광장·장터(stone/court): 실사 돌바닥 요철 보존 + 스테이지 색감·팔각단·화로 주변 음영 반영 */
            vec3 stoneMacro = mix(vec3(1.0), clamp(macroCol * 2.45, vec3(0.28), vec3(1.38)), 0.66);
            diffuseColor.rgb *= stoneMacro;
          }
        }
        float _gContrastLum = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));
        diffuseColor.rgb = mix(vec3(_gContrastLum), diffuseColor.rgb, 0.84) * 0.84;`)
      .replace('#include <dithering_fragment>', `
        if (uSonarAlpha > 0.001) {
          float dSonar = abs(length(vInkWorldPos.xz - uSonarOrigin.xz) - uSonarRadius);
          float wMod = 0.52 + 0.48 * _gWave(vInkWorldPos.xz * 2.1 + uSonarOrigin.xz * 0.4);
          float ring = (1.0 - smoothstep(0.0, max(0.08, uSonarWidth * 0.62), dSonar)) * wMod;
          vec3 waveTint = mix(uSonarColor, vec3(0.76, 0.90, 0.88), 0.35);
          gl_FragColor.rgb += waveTint * ring * uSonarAlpha * 0.48;
        }
        if (uCrackHeatAmt > 0.002) {
          float dHeat = length(vInkWorldPos.xz - uCrackHeatPos.xz);
          float hFall = 1.0 - smoothstep(0.15, max(0.5, uCrackHeatRadius), dHeat);
          if (hFall > 0.005) {
            /* v572: 스캔 PBR 바닥 ARM AO 틈새 + 미세 충격 균열맥이 백열→원소색으로 타오른다 */
            float crackMask = 0.48;
            #ifdef USE_ROUGHNESSMAP
              float aoVal = texture2D(roughnessMap, vRoughnessMapUv).r;
              crackMask = 1.0 - smoothstep(0.24, 0.58, aoVal);
            #endif
            float vein = smoothstep(0.56, 0.84, _gWave(vInkWorldPos.xz * 2.8 + uCrackHeatPos.xz * 0.5));
            float fissure = clamp(crackMask * 0.78 + vein * 0.58, 0.0, 1.25);
            float centerHot = pow(hFall, 3.0);
            vec3 heatCol = mix(uCrackHeatCol, vec3(1.0, 0.96, 0.86), centerHot * 0.52);
            float glow = hFall * hFall * (0.28 + 1.95 * fissure) * uCrackHeatAmt;
            gl_FragColor.rgb += heatCol * glow;
          }
        }
        if (uGroundSheenAmt > 0.002) {
          vec3 vDir = normalize(cameraPosition - vInkWorldPos);
          float fres = pow(1.0 - clamp(vDir.y, 0.0, 1.0), 2.6);
          float stoneVar = 0.65;
          float creviceAo = 1.0;
          #ifdef USE_ROUGHNESSMAP
            vec2 armRG = texture2D(roughnessMap, vRoughnessMapUv).rg;
            stoneVar = 1.0 - smoothstep(0.32, 0.88, armRG.g);
            creviceAo = mix(0.76, 1.0, smoothstep(0.22, 0.62, armRG.r));
          #endif
          vec2 wp = vInkWorldPos.xz;
          vec3 mLight = normalize(uMoonDir);
          vec3 hVec = normalize(mLight + vDir);
          float distFade = 1.0 - smoothstep(10.0, 30.0, length(wp - cameraPosition.xz));
          float wetMask = 0.0;
          if (uGroundMode < 1.5) {
            float wMacro = _gWave(wp * 0.18 + vec2(1.4, -2.3));
            float wMid = _gWave(wp * 0.54 + vec2(-3.2, 4.1));
            float wFine = _gWave(wp * 2.3 + vec2(2.7, -1.5));
            float puddle = smoothstep(0.56, 0.72, wMacro * 0.64 + wMid * 0.36);
            float dampRim = smoothstep(0.40, 0.56, wMacro * 0.64 + wMid * 0.36) * (1.0 - puddle);
            wetMask = clamp(puddle + dampRim * 0.38, 0.0, 1.0);
            vec2 slabUv = wp * vec2(0.44, 0.58);
            float rowId = floor(slabUv.y);
            slabUv.x += mod(rowId, 2.0) * 0.5;
            vec2 slabCell = floor(slabUv);
            vec2 slabF = fract(slabUv);
            float edgeD = min(min(slabF.x, 1.0 - slabF.x), min(slabF.y, 1.0 - slabF.y));
            float jointMask = 1.0 - smoothstep(0.015, 0.058, edgeD + (wFine - 0.5) * 0.018);
            float slabShade = 0.90 + 0.18 * _gH21(slabCell);
            float grit = (_gH21(floor(wp * 13.5)) - 0.5) * 0.10 * (1.0 - puddle);
            float mossMask = jointMask * smoothstep(0.42, 0.78, wMacro) * (1.0 - puddle * 0.75);
            float wear = (0.86 + 0.18 * wMid + 0.07 * wFine + grit) * slabShade;
            gl_FragColor.rgb *= creviceAo * wear * vec3(0.80, 0.90, 1.08) * mix(1.0, 0.72, jointMask) * mix(1.0, 0.46, puddle) * mix(1.0, 0.78, dampRim);
            gl_FragColor.rgb = mix(gl_FragColor.rgb, gl_FragColor.rgb * vec3(0.56, 0.88, 0.52) + vec3(0.018, 0.036, 0.016), mossMask * 0.55);
            float rainRip = (_gRippleLayer(wp * 0.78, uGroundTime) + _gRippleLayer(wp * 1.28 + vec2(3.7, -2.1), uGroundTime * 1.12)) * (puddle + dampRim * 0.35);
            float rippleN = (wFine - 0.5) * 0.08 * sin(uGroundTime * 1.4 + wMid * 6.28) + rainRip * 0.16;
            float wetSpec = pow(max(hVec.y, 0.0), 22.0) * (0.06 + 1.45 * puddle + 0.36 * dampRim) + pow(max(hVec.y + rippleN, 0.0), 42.0) * puddle * 1.45;
            float rimGlint = fres * (0.08 + 1.08 * puddle + 0.24 * dampRim + 0.16 * stoneVar);
            vec3 moonTint = mix(uGroundSheenCol, uMoonCol, 0.68);
            gl_FragColor.rgb += moonTint * (rimGlint * 1.18 + wetSpec * 1.15 + rainRip * 0.34) * distFade * (uGroundSheenAmt * 1.45);
          } else if (uGroundMode < 2.5) {
            /* Mode 2 (trail-forest: 3장 대나무 골, 7장 고목 골): 순수 회전 삼각 FBM(45도 격자 0%) + 풍성한 이끼·흙길·낙엽 결 */
            float macro = _gWave(wp * 0.14 + vec2(2.3, -1.7));
            float midN = _gWave(wp * 0.48 + vec2(-4.1, 3.2));
            float microN = _gWave(wp * 1.95 + vec2(1.4, -2.6));
            float leafGrain = _gWave(wp * 4.8 + vec2(-3.1, 5.4));
            float mossMask = smoothstep(0.44, 0.74, macro) * smoothstep(0.30, 0.72, midN);
            float dampSoil = smoothstep(0.28, 0.64, 1.0 - macro) * (0.78 + 0.28 * midN);
            float canopyDapple = mix(0.76, 1.14, smoothstep(0.28, 0.76, _gWave(wp * 0.19 + vec2(5.1, -3.4))));
            vec3 mossTint = vec3(0.62, 0.88, 0.60);
            vec3 earthTint = vec3(0.92, 0.82, 0.64);
            float grainContrast = 0.82 + 0.22 * midN + 0.11 * microN + 0.07 * leafGrain;
            gl_FragColor.rgb *= creviceAo * canopyDapple * grainContrast;
            gl_FragColor.rgb = mix(gl_FragColor.rgb, gl_FragColor.rgb * mossTint, mossMask * 0.68);
            gl_FragColor.rgb = mix(gl_FragColor.rgb, gl_FragColor.rgb * earthTint, dampSoil * 0.44);
            float mudPuddle = smoothstep(0.60, 0.76, (1.0 - macro) * 0.64 + midN * 0.36);
            gl_FragColor.rgb *= mix(1.0, 0.68, mudPuddle);
            float dewSpec = pow(max(hVec.y, 0.0), 24.0) * (smoothstep(0.58, 0.86, microN) * 0.35 + mudPuddle * 0.95);
            gl_FragColor.rgb += uGroundSheenCol * (fres * (0.10 + 0.54 * mudPuddle) + dewSpec * 0.42) * distFade * uGroundSheenAmt;
          } else if (uGroundMode < 3.5) {
            /* Mode 3 (trail-snow: 6장 설산 폐사찰): v569 은백색 설원 보존 + 푸른 바람결 음영 + 서리 결정 반짝임 */
            vec2 windP = vec2(wp.x * 0.16 + wp.y * 0.09, wp.y * 0.30 - wp.x * 0.16);
            float drift = _gWave(windP + vec2(1.7, -0.9));
            float softSlope = _gWave(windP * 1.75 + vec2(2.3, drift * 1.1));
            float fineSnow = _gWave(wp * 3.4);
            float snowCover = smoothstep(0.22, 0.78, drift * 0.65 + softSlope * 0.35);
            vec3 snowTint = mix(vec3(0.82, 0.89, 0.98), vec3(1.04, 1.05, 1.06), snowCover);
            gl_FragColor.rgb *= snowTint * (0.94 + 0.08 * fineSnow) * mix(0.90, 1.0, creviceAo);
            float glintCell = _gH21(floor(wp * 24.0 + vDir.xz * 3.5));
            float frostGlint = smoothstep(0.982, 0.999, glintCell) * (0.45 + 0.55 * snowCover);
            float iceSpec = pow(max(hVec.y, 0.0), 18.0) * (0.20 + 0.45 * softSlope);
            gl_FragColor.rgb += (vec3(0.94, 0.98, 1.0) * frostGlint * 0.42 + uGroundSheenCol * (fres * 0.16 + iceSpec * 0.18) * uGroundSheenAmt) * distFade;
          } else {
            /* Mode 4 (river: 10장 뼈의 강, 14장 망각의 나루): 순수 회전 삼각 FBM(45도 격자 0%), 젖은 자갈 강변 */
            float tFlow = uGroundTime * 0.42;
            vec2 flowUv = vec2(wp.x * 0.45 + tFlow, wp.y * 0.72 - tFlow * 0.35);
            float rip1 = _gWave(flowUv);
            float rip2 = _gWave(flowUv * 1.85 - vec2(tFlow * 1.2, -tFlow * 0.5));
            float ripple = rip1 * 0.58 + rip2 * 0.42;
            float silt = _gWave(wp * 0.44 + vec2(4.2, -2.1));
            float pebble = _gWave(wp * 2.6 - vec2(1.4, 2.3));
            gl_FragColor.rgb *= creviceAo * (0.82 + 0.24 * silt + 0.10 * pebble);
            float waterSpec = pow(max(hVec.y, 0.0), 34.0) * smoothstep(0.48, 0.84, ripple);
            float crest = smoothstep(0.72, 0.94, ripple) * 0.09;
            gl_FragColor.rgb += (uGroundSheenCol * (fres * 0.28 + waterSpec * 0.44) * uGroundSheenAmt + vec3(0.65, 0.86, 0.94) * crest) * distFade;
          }
          float warmAccum = 0.0;
          float warmSpec = 0.0;
          vec4 wPools[4];
          wPools[0] = uWarmPool0; wPools[1] = uWarmPool1; wPools[2] = uWarmPool2; wPools[3] = uWarmPool3;
          for (int wi = 0; wi < 4; wi++) {
            float wInt = wPools[wi].w;
            if (wInt > 0.005) {
              vec2 toL = wPools[wi].xy - wp;
              float dL = length(toL);
              float rL = max(2.5, wPools[wi].z);
              float fall = 1.0 - smoothstep(0.35, rL, dL);
              float f2 = fall * fall;
              warmAccum += f2 * wInt;
              vec3 lDir = normalize(vec3(toL.x, 1.85, toL.y));
              vec3 hW = normalize(lDir + vDir);
              warmSpec += pow(max(hW.y, 0.0), 22.0) * f2 * wInt * (0.18 + 1.55 * wetMask);
            }
          }
          float goboMask = _gGoboShadow(wp, uGroundTime);
          float goboWarmCancel = 1.0 - clamp(warmAccum * 1.25, 0.0, 0.94);
          float goboStrength = (uGroundMode < 2.5 ? 0.32 : 0.20) * distFade * goboWarmCancel;
          gl_FragColor.rgb *= mix(1.0, 0.66, clamp(goboMask * goboStrength * 3.4, 0.0, 1.0));
          if (warmAccum > 0.001) {
            gl_FragColor.rgb += uWarmCol * (warmAccum * (0.20 + 0.22 * wetMask) + warmSpec * 0.82);
          }
          if (uLowMistAmt > 0.005) {
            float heroD = length(wp - uHeroPos.xz);
            float mistBand = smoothstep(10.5, 24.5, heroD);
            float mistDrift = 0.65 + 0.35 * _gWave(wp * 0.14 + vec2(uGroundTime * 0.08, -uGroundTime * 0.05));
            gl_FragColor.rgb = mix(gl_FragColor.rgb, uLowMistCol, clamp(mistBand * mistDrift * uLowMistAmt, 0.0, 0.55));
          }
        }
        #include <dithering_fragment>`);
  };
  /* Same injected source for every patched material, but keep patched/unpatched programs apart. */
  const prevKey = material.customProgramCacheKey.bind(material);
  material.customProgramCacheKey = () => prevKey() + '|inkground2';
  material.needsUpdate = true;
}
