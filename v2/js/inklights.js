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
    /* Wave G2 (v560): 5종 바이옴 지형 모드 (0=석조광장, 1=포장길, 2=숲길/대나무, 3=설산, 4=강변/수면) */
    uGroundMode: { value: 0.0 },
    uGroundTime: { value: 0.0 }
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
        }`)
      .replace('#include <dithering_fragment>', `
        if (uSonarAlpha > 0.001) {
          float dSonar = abs(length(vInkWorldPos.xz - uSonarOrigin.xz) - uSonarRadius);
          float ring = 1.0 - smoothstep(0.0, uSonarWidth, dSonar);
          gl_FragColor.rgb += uSonarColor * ring * uSonarAlpha * 1.35;
        }
        if (uCrackHeatAmt > 0.002) {
          float dHeat = length(vInkWorldPos.xz - uCrackHeatPos.xz);
          float hFall = 1.0 - smoothstep(0.15, max(0.5, uCrackHeatRadius), dHeat);
          if (hFall > 0.005) {
            /* 스캔 바닥 ARM 맵의 AO 채널(r)이 낮은 깊은 균열 틈새만 가늘게 달아오른다 */
            float crackMask = 0.55;
            #ifdef USE_ROUGHNESSMAP
              float aoVal = texture2D(roughnessMap, vRoughnessMapUv).r;
              crackMask = 1.0 - smoothstep(0.28, 0.52, aoVal);
            #endif
            float glow = hFall * hFall * (0.22 + 1.45 * crackMask) * uCrackHeatAmt;
            gl_FragColor.rgb += uCrackHeatCol * glow;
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
          vec3 mLight = normalize(vec3(-0.42, 0.72, 0.55));
          vec3 hVec = normalize(mLight + vDir);
          float distFade = 1.0 - smoothstep(9.0, 28.0, length(wp - cameraPosition.xz));
          if (uGroundMode < 1.5) {
            /* Mode 0 (court/stone) & Mode 1 (street): 엇갈림 풍화 판석/박석 (기계적 모눈종이 배제) */
            vec2 scale = uGroundMode < 0.5 ? vec2(0.44, 0.44) : vec2(0.68, 0.38);
            vec2 wJitter = vec2(_gNoise(wp * 0.35), _gNoise(wp * 0.35 + 19.7)) - 0.5;
            vec2 sp = wp * scale + wJitter * 0.14;
            float rowId = floor(sp.y);
            sp.x += mod(rowId, 2.0) * 0.5;
            vec2 tileUv = fract(sp);
            vec2 tileId = floor(sp);
            float tHash = _gH21(tileId);
            float fineW = _gFbm(wp * 0.75);
            float groutW = uGroundMode < 0.5 ? 0.028 : 0.036;
            float grout = smoothstep(0.0, groutW, min(tileUv.x, 1.0 - tileUv.x))
                        * smoothstep(0.0, groutW, min(tileUv.y, 1.0 - tileUv.y));
            float bevelHi = (1.0 - smoothstep(groutW, groutW + 0.055, tileUv.x)) * smoothstep(groutW * 0.4, groutW + 0.008, tileUv.x)
                          + (1.0 - smoothstep(groutW, groutW + 0.055, tileUv.y)) * smoothstep(groutW * 0.4, groutW + 0.008, tileUv.y);
            float wear = mix(0.88, 1.08, fineW) * (0.91 + 0.16 * tHash);
            float relief = mix(0.82, 1.0, grout) * wear + bevelHi * 0.038 * grout;
            float microWet = smoothstep(0.46, 0.88, stoneVar * 0.65 + fineW * 0.35);
            gl_FragColor.rgb *= creviceAo * relief * mix(1.0, 0.91, microWet * 0.42);
            float wetSpec = pow(max(hVec.y, 0.0), 30.0) * microWet;
            gl_FragColor.rgb += uGroundSheenCol * (fres * (0.22 + 0.48 * stoneVar) + wetSpec * 0.30) * distFade * uGroundSheenAmt;
          } else if (uGroundMode < 2.5) {
            /* Mode 2 (trail-forest: 3장 대나무 골, 7장 고목 골): 사각 격자 0%, 유기 흙길·이끼·낙엽·숲그늘 */
            float macro = _gFbm(wp * 0.16 + 3.1);
            float midN = _gFbm(wp * 0.62 - 5.4);
            float microN = _gNoise(wp * 2.8);
            float leafBed = _gNoise(wp * 5.2 + 9.3);
            float mossMask = smoothstep(0.48, 0.76, macro) * smoothstep(0.32, 0.72, midN);
            float dampSoil = smoothstep(0.28, 0.58, 1.0 - macro) * (0.88 + 0.22 * midN);
            float canopyDapple = mix(0.84, 1.12, smoothstep(0.26, 0.74, _gNoise(wp * 0.20 + vec2(4.2, -2.8))));
            vec3 mossTint = vec3(0.76, 0.96, 0.74);
            vec3 earthTint = vec3(0.95, 0.90, 0.80);
            gl_FragColor.rgb *= creviceAo * canopyDapple * (0.88 + 0.16 * midN + 0.07 * microN + 0.03 * leafBed);
            gl_FragColor.rgb = mix(gl_FragColor.rgb, gl_FragColor.rgb * mossTint, mossMask * 0.58);
            gl_FragColor.rgb = mix(gl_FragColor.rgb, gl_FragColor.rgb * earthTint, dampSoil * 0.28);
            float dewSpec = pow(max(hVec.y, 0.0), 22.0) * smoothstep(0.55, 0.85, microN) * (0.35 + 0.65 * mossMask);
            gl_FragColor.rgb += uGroundSheenCol * (fres * 0.20 + dewSpec * 0.22) * distFade * uGroundSheenAmt;
          } else if (uGroundMode < 3.5) {
            /* Mode 3 (trail-snow: 6장 설산 폐사찰): 사각 격자 0%, 부드러운 바람결 설원 + 미세 서리 반짝임 */
            vec2 windP = vec2(wp.x * 0.18 + wp.y * 0.10, wp.y * 0.34 - wp.x * 0.18);
            float drift = _gFbm(windP + 1.7);
            float softSlope = _gFbm(windP * 1.65 + vec2(2.3, drift * 0.9));
            float fineSnow = _gNoise(wp * 3.8);
            float snowCover = smoothstep(0.22, 0.78, drift);
            vec3 snowBright = vec3(0.56, 0.66, 0.76);
            vec3 snowShadow = vec3(0.24, 0.34, 0.45);
            vec3 exposedRock = vec3(0.18, 0.24, 0.31);
            float rockReveal = 1.0 - smoothstep(0.14, 0.36, drift);
            vec3 snowBase = mix(snowShadow, snowBright, snowCover * 0.65 + softSlope * 0.35);
            snowBase = mix(snowBase, exposedRock, rockReveal * 0.52);
            gl_FragColor.rgb = mix(gl_FragColor.rgb, snowBase, 0.64);
            gl_FragColor.rgb *= (0.93 + 0.09 * softSlope + 0.04 * fineSnow) * mix(0.90, 1.0, creviceAo);
            float glintCell = _gH21(floor(wp * 26.0 + vDir.xz * 4.0));
            float frostGlint = smoothstep(0.982, 0.999, glintCell) * (0.4 + 0.6 * snowCover);
            float iceSpec = pow(max(hVec.y, 0.0), 24.0) * (0.25 + 0.45 * softSlope);
            gl_FragColor.rgb += (vec3(0.90, 0.96, 1.0) * frostGlint * 0.36 + uGroundSheenCol * (fres * 0.22 + iceSpec * 0.20) * uGroundSheenAmt) * distFade;
          } else {
            /* Mode 4 (river: 10장 뼈의 강, 14장 망각의 나루): 사각 격자 0%, 젖은 자갈 강변 + 흐르는 잔물결 반사 */
            float tFlow = uGroundTime * 0.42;
            vec2 flowUv = vec2(wp.x * 0.55 + tFlow, wp.y * 0.85 - tFlow * 0.35);
            float rip1 = _gNoise(flowUv);
            float rip2 = _gNoise(flowUv * 1.9 - vec2(tFlow * 1.3, -tFlow * 0.6));
            float ripple = rip1 * 0.58 + rip2 * 0.42;
            float silt = _gFbm(wp * 0.52 + 6.2);
            float pebble = _gNoise(wp * 2.9 - 1.4);
            gl_FragColor.rgb *= creviceAo * (0.84 + 0.22 * silt + 0.08 * pebble);
            float waterSpec = pow(max(hVec.y, 0.0), 34.0) * smoothstep(0.46, 0.84, ripple);
            float crest = smoothstep(0.72, 0.94, ripple) * 0.09;
            gl_FragColor.rgb += (uGroundSheenCol * (fres * 0.30 + waterSpec * 0.46) * uGroundSheenAmt + vec3(0.65, 0.86, 0.94) * crest) * distFade;
          }
        }
        #include <dithering_fragment>`);
  };
  /* Same injected source for every patched material, but keep patched/unpatched programs apart. */
  const prevKey = material.customProgramCacheKey.bind(material);
  material.customProgramCacheKey = () => prevKey() + '|inkground2';
  material.needsUpdate = true;
}
