/* v2/js/modules/simanVfxShaders.js — Unified PBR 3D Combat VFX GLSL Library */
const NOISE_GLSL = /* glsl */`
float svH21(vec2 p) {
  p = fract(p * vec2(127.1, 311.7));
  p += dot(p, p + 34.12);
  return fract(p.x * p.y);
}
float svNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(svH21(i), svH21(i + vec2(1.0, 0.0)), f.x),
    mix(svH21(i + vec2(0.0, 1.0)), svH21(i + vec2(1.0, 1.0)), f.x),
    f.y
  );
}
float svFbm(vec2 p) {
  float v = 0.0, a = 0.5;
  for (int i = 0; i < 3; i++) {
    v += a * svNoise(p);
    p = p * 2.04 + vec2(13.7, 7.3);
    a *= 0.5;
  }
  return v;
}
`;
export const SWIRL_VERT = /* glsl */`
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;
export const SWIRL_FRAG = /* glsl */`
uniform float uProgress;
uniform float uSeed;
uniform vec3 uInkCol;
uniform vec3 uAccentCol;
varying vec2 vUv;
${NOISE_GLSL}
void main() {
  vec2 p = (vUv - 0.5) * 2.0;
  float r = length(p);
  if (r > 0.98) discard;
  float ang = atan(p.y, p.x);
  float spin = ang + uProgress * 4.8 + uSeed;
  float flow = svFbm(vec2(spin * 1.8, r * 3.2 - uProgress * 1.8));
  float ringPos = 0.34 + uProgress * 0.44;
  float outerEdge = exp(-pow((r - ringPos) / 0.048, 2.0));
  float innerMist = smoothstep(ringPos - 0.26, ringPos, r) * (1.0 - smoothstep(ringPos, ringPos + 0.04, r)) * (0.28 + 0.52 * flow);
  float arcSweep = 0.52 + 0.48 * sin(spin * 2.0 + flow * 1.2);
  float lifeFade = smoothstep(0.0, 0.07, uProgress) * (1.0 - smoothstep(0.45, 1.0, uProgress));
  float alpha = clamp((outerEdge * 0.86 + innerMist * 0.36) * arcSweep * lifeFade, 0.0, 0.84);
  if (alpha < 0.015) discard;
  vec3 col = mix(uInkCol, uAccentCol * 1.28, clamp(outerEdge * 0.82 + flow * 0.38, 0.0, 1.0));
  col += (uAccentCol * 0.72 + vec3(0.95, 0.98, 1.0)) * outerEdge * arcSweep * (1.0 - uProgress * 0.65);
  gl_FragColor = vec4(col, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;
export const BOLT_RIBBON_VERT = /* glsl */`
attribute vec3 aOther;
attribute float aSide;
attribute float aHalfW;
attribute vec3 aCoreCol;
attribute vec3 aGlowCol;
attribute float aBright;
attribute float aArrive;
attribute vec2 aBoltMeta;
varying float vSide;
varying vec3 vCoreCol;
varying vec3 vGlowCol;
varying float vBright;
void main() {
  vSide = aSide;
  vCoreCol = aCoreCol;
  vGlowCol = aGlowCol;
  float age = aBoltMeta.x;
  float growT = aBoltMeta.y;
  float prog = growT > 0.001 ? age / growT : 9.0;
  float tip = (1.0 - smoothstep(0.0, 0.14, abs(prog - aArrive))) * step(prog, 1.15);
  float ret = prog >= 1.0 ? exp(-(age - growT) * 20.0) : 0.0;
  float leadMask = smoothstep(aArrive - 0.08, aArrive, prog);
  float bOut = aBright * leadMask * (1.0 + tip * 1.3 + ret * 0.8);
  vBright = bOut;
  if (bOut <= 0.002) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }
  vec4 mv0 = modelViewMatrix * vec4(position, 1.0);
  vec4 mv1 = modelViewMatrix * vec4(aOther, 1.0);
  vec2 seg = mv1.xy - mv0.xy;
  float sLen = length(seg);
  vec2 perp = sLen > 0.0001 ? vec2(-seg.y, seg.x) / sLen : vec2(0.0, 1.0);
  mv0.xy += perp * aSide * aHalfW;
  vec4 clip = projectionMatrix * mv0;
  if (position.y < 0.25) clip.z -= 0.0005 * clip.w;
  gl_Position = clip;
}
`;
export const BOLT_RIBBON_FRAG = /* glsl */`
varying float vSide;
varying vec3 vCoreCol;
varying vec3 vGlowCol;
varying float vBright;
void main() {
  float d = abs(vSide);
  if (d >= 0.99) discard;
  float core = exp(-pow(d / 0.14, 2.0));
  float sheath = exp(-pow(d / 0.42, 2.0));
  float halo = pow(max(0.0, 1.0 - d), 2.6) * 0.54;
  vec3 col = (vCoreCol * core * 1.9 + vGlowCol * (sheath * 1.18 + halo)) * vBright;
  float alpha = clamp((core + sheath * 0.72 + halo * 0.50) * vBright, 0.0, 1.0);
  if (alpha < 0.008) discard;
  gl_FragColor = vec4(col, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;
export const EMBER_VERT = /* glsl */`
attribute vec3 aOther;
attribute float aSide;
attribute float aHalfW;
attribute float aEnd;
attribute vec3 aColor;
attribute float aBright;
varying float vSide;
varying float vEnd;
varying vec3 vColor;
varying float vBright;
void main() {
  vSide = aSide;
  vEnd = aEnd;
  vColor = aColor;
  vBright = aBright;
  if (aBright <= 0.002) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }
  vec4 mv0 = modelViewMatrix * vec4(position, 1.0);
  vec4 mv1 = modelViewMatrix * vec4(aOther, 1.0);
  vec2 seg = mv1.xy - mv0.xy;
  float sLen = length(seg);
  vec2 perp = sLen > 0.0001 ? vec2(-seg.y, seg.x) / sLen : vec2(0.0, 1.0);
  float taper = mix(1.0, 0.24, aEnd);
  mv0.xy += perp * aSide * aHalfW * taper;
  gl_Position = projectionMatrix * mv0;
}
`;
export const EMBER_FRAG = /* glsl */`
varying float vSide;
varying float vEnd;
varying vec3 vColor;
varying float vBright;
void main() {
  float d = abs(vSide);
  if (d >= 0.99) discard;
  float core = exp(-pow(d / 0.24, 2.0));
  float glow = pow(max(0.0, 1.0 - d), 2.2) * 0.58;
  float lenFade = (1.0 - smoothstep(0.18, 1.0, vEnd)) * (0.30 + 0.70 * (1.0 - vEnd));
  vec3 hotHead = mix(vColor, vec3(1.45, 1.32, 1.08), (1.0 - vEnd) * core * 0.78);
  vec3 col = hotHead * (core * 1.55 + glow) * lenFade * vBright;
  float alpha = clamp((core + glow) * lenFade * vBright, 0.0, 1.0);
  if (alpha < 0.008) discard;
  gl_FragColor = vec4(col, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;
export const STRIKE_HALO_FRAG = /* glsl */`
uniform float uProgress;
uniform vec3 uColor;
uniform vec3 uCore;
varying vec2 vUv;
void main() {
  vec2 p = (vUv - 0.5) * 2.0;
  float r = length(p);
  if (r > 0.98) discard;
  float ang = atan(p.y, p.x);
  float star = pow(abs(cos(ang * 2.0)), 10.0) * exp(-r * 2.4) * 0.75 + pow(abs(cos(ang * 2.0 + 0.7854)), 14.0) * exp(-r * 3.2) * 0.45;
  float core = exp(-pow(r / 0.26, 2.0));
  float ring = exp(-pow((r - (0.22 + uProgress * 0.62)) / 0.075, 2.0));
  float halo = pow(max(0.0, 1.0 - r), 2.3) * 0.52;
  float pop = 1.0 + 0.65 * exp(-pow(uProgress / 0.14, 2.0));
  float fade = 1.0 - smoothstep(0.04, 1.0, uProgress);
  vec3 col = (uCore * (core * 4.4 + star * 3.6) + uColor * (ring * 2.4 + halo * 1.55)) * fade * pop;
  float alpha = clamp((core + star * 0.8 + ring * 0.78 + halo * 0.52) * fade, 0.0, 0.96);
  if (alpha < 0.008) discard;
  gl_FragColor = vec4(col, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;
export const BILLOW_VERT = /* glsl */`
attribute vec3 aPos;
attribute float aScale;
attribute float aAlpha;
attribute float aRot;
varying vec2 vUv;
varying float vAlpha;
varying float vRot;
void main() {
  vUv = uv;
  vAlpha = aAlpha;
  vRot = aRot;
  if (aAlpha <= 0.005) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }
  vec4 mv = modelViewMatrix * vec4(aPos, 1.0);
  float c = cos(aRot), s = sin(aRot);
  vec2 q = (uv - 0.5);
  vec2 rq = vec2(q.x * c - q.y * s, q.x * s + q.y * c) * aScale;
  mv.xy += rq;
  gl_Position = projectionMatrix * mv;
}
`;
export const BILLOW_FRAG = /* glsl */`
varying vec2 vUv;
varying float vAlpha;
varying float vRot;
${NOISE_GLSL}
void main() {
  vec2 p = (vUv - 0.5) * 2.0;
  float r = length(p);
  if (r > 0.98) discard;
  float n1 = svFbm(vUv * 4.8 + vec2(vRot, -vRot * 0.7));
  float n2 = svNoise(vUv * 11.5 - vRot * 1.5);
  float fray = 1.0 - smoothstep(0.24, 0.96, r + (n1 - 0.5) * 0.52 + (n2 - 0.5) * 0.24);
  float a = fray * vAlpha;
  if (a < 0.015) discard;
  float nz = sqrt(max(0.04, 1.0 - r * r));
  vec3 nrm = normalize(vec3(p.x + (n1 - 0.5) * 0.55, p.y + (n2 - 0.5) * 0.45, nz));
  float rim = clamp(dot(nrm, normalize(vec3(-0.45, 0.65, 0.60))) * 0.5 + 0.5, 0.0, 1.0);
  vec3 col = mix(vec3(0.012, 0.016, 0.022), vec3(0.11, 0.16, 0.21), pow(rim, 1.6) * (0.55 + 0.45 * n1));
  gl_FragColor = vec4(col, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;
export const SLASH_RIBBON_VERT = /* glsl */`
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;
export const SLASH_RIBBON_FRAG = /* glsl */`
uniform float uProgress;
uniform float uSeed;
uniform vec3 uColor;
uniform vec3 uCore;
uniform vec3 uInk;
uniform sampler2D uMask;
uniform float uUseMask;
varying vec2 vUv;
${NOISE_GLSL}
void main() {
  float u = vUv.x, v = vUv.y;
  float pop = 1.0 + 0.52 * exp(-pow((uProgress - 0.04) / 0.045, 2.0));
  float head = clamp(uProgress * 8.4 + 0.46, 0.0, 1.35);
  float tail = clamp((uProgress - 0.14) / 0.86, 0.0, 1.18);
  float grain = svFbm(vec2(u * 9.2 + uSeed, v * 5.2 - uProgress * 2.8));
  float streak = svNoise(vec2(u * 24.0 + uSeed * 1.7, v * 3.2 - uProgress * 3.6));
  float along = (1.0 - smoothstep(head - 0.10, head + 0.02, u)) * smoothstep(tail - 0.22, tail + 0.16, u + (grain - 0.5) * 0.36);
  float outerProfile = pow(max(0.0, sin(clamp(u, 0.0, 1.0) * 3.14159265)), 0.42);
  float razor = exp(-pow((v - 0.92) / 0.030, 2.0)) * outerProfile;
  float subArc = exp(-pow((v - 0.72) / 0.065, 2.0)) * outerProfile * (0.35 + 0.65 * streak);
  float bodyFan = smoothstep(0.22, 0.72, v) * (1.0 - smoothstep(0.93, 1.0, v)) * outerProfile;
  float midGlow = exp(-pow((v - 0.68) / 0.22, 2.0)) * outerProfile;
  float coreFade = pow(max(0.0, 1.0 - smoothstep(0.06, 0.54, uProgress)), 1.25);
  float lifeFade = pow(max(0.0, 1.0 - smoothstep(0.22, 1.0, uProgress)), 1.22);
  float edgeTear = smoothstep(0.22 + uProgress * 0.54, 0.78, grain * 0.66 + streak * 0.34 + bodyFan * 0.38);
  vec4 m = mix(vec4(1.0), texture2D(uMask, vUv), uUseMask);
  float alpha = clamp((bodyFan * 0.54 + midGlow * 0.48 + subArc * 0.55 + razor * 1.05) * along * lifeFade * edgeTear * m.a, 0.0, 0.92);
  if (alpha < 0.015) discard;
  vec3 deepColor = uColor * (1.28 * midGlow + 1.05 * bodyFan * (0.45 + 0.75 * streak) + 0.95 * subArc) * (0.84 + 0.16 * m.r);
  vec3 whiteHot = uCore * (2.55 * razor * coreFade + 0.28 * subArc * coreFade);
  gl_FragColor = vec4((deepColor + whiteHot) * pop, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;
export const SLASH_INK_VERT = /* glsl */`
uniform float uProgress;
uniform float uSeed;
varying vec2 vUv;
void main() {
  vUv = uv;
  vec3 p = position;
  float lift = sin(uv.x * 3.14159265) * (0.18 + 0.44 * uProgress) * (1.0 - uv.y * 0.35);
  float wave = sin(uv.x * 11.0 + uSeed + uProgress * 5.0) * 0.07 * uProgress;
  p.y += lift + wave;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}
`;
export const SLASH_INK_FRAG = /* glsl */`
uniform float uProgress;
uniform float uSeed;
uniform vec3 uInk;
varying vec2 vUv;
${NOISE_GLSL}
void main() {
  float u = vUv.x, v = vUv.y;
  float head = clamp(uProgress * 5.4 + 0.42, 0.0, 1.30);
  float tail = clamp((uProgress - 0.16) / 0.84, 0.0, 1.15);
  float n = svFbm(vec2(u * 6.8 + uSeed, v * 4.6 - uProgress * 1.4));
  float wisps = svFbm(vec2(u * 13.5 - uSeed, v * 7.5 + uProgress * 2.1));
  float along = (1.0 - smoothstep(head - 0.16, head + 0.02, u)) * smoothstep(tail - 0.28, tail + 0.20, u + (n - 0.5) * 0.36);
  float prof = pow(max(0.0, sin(clamp(u, 0.0, 1.0) * 3.14159265)), 0.38);
  float band = smoothstep(0.0, 0.28, v) * (1.0 - smoothstep(0.72, 0.98, v)) * prof;
  float tear = smoothstep(0.14 + uProgress * 0.58, 0.72, n * 0.62 + wisps * 0.38 + band * 0.36);
  float fade = 1.0 - smoothstep(0.32, 1.0, uProgress);
  float alpha = clamp(band * along * tear * fade * 0.94, 0.0, 0.90);
  if (alpha < 0.015) discard;
  float edgeMist = smoothstep(0.45, 0.88, wisps) * (1.0 - uProgress * 0.45);
  vec3 col = mix(vec3(0.010, 0.014, 0.020), uInk * 0.72 + vec3(0.11, 0.17, 0.20), edgeMist * 0.72);
  gl_FragColor = vec4(col, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;
export const SMOKE_PLUME_VERT = /* glsl */`
attribute vec3 aPos;
attribute float aScale;
attribute float aAlpha;
attribute float aRot;
attribute vec3 aTint;
varying vec2 vUv;
varying float vAlpha;
varying float vRot;
varying vec3 vTint;
void main() {
  vUv = uv;
  vAlpha = aAlpha;
  vRot = aRot;
  vTint = aTint;
  if (aAlpha <= 0.005) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }
  vec4 mv = modelViewMatrix * vec4(aPos, 1.0);
  float c = cos(aRot), s = sin(aRot);
  vec2 q = uv - 0.5;
  vec2 rq = vec2(q.x * c - q.y * s, q.x * s + q.y * c) * aScale;
  mv.xy += rq;
  gl_Position = projectionMatrix * mv;
}
`;
export const SMOKE_PLUME_FRAG = /* glsl */`
varying vec2 vUv;
varying float vAlpha;
uniform sampler2D uSmokeTex;
varying float vRot;
varying vec3 vTint;
${NOISE_GLSL}
void main() {
  vec2 p = (vUv - 0.5) * 2.0;
  float r = length(p);
  if (r > 0.98) discard;
  vec4 st = texture2D(uSmokeTex, vUv);
  float n1 = svFbm(vUv * 4.2 + vec2(vRot * 0.7, -vRot * 0.4));
  float edge = (1.0 - smoothstep(0.28, 0.98, r + (n1 - 0.5) * 0.35)) * st.a;
  float bottomSoft = smoothstep(0.0, 0.22, vUv.y);
  float a = edge * bottomSoft * vAlpha;
  if (a < 0.012) discard;
  float sunLight = clamp(0.42 + 0.52 * vUv.y + (st.r - 0.5) * 0.45, 0.18, 1.25);
  vec3 shadowCol = vTint * vec3(0.42, 0.44, 0.50);
  vec3 litCol = vTint * 1.18 + vec3(0.03, 0.025, 0.02);
  vec3 col = mix(shadowCol, litCol, smoothstep(0.28, 0.92, sunLight));
  gl_FragColor = vec4(col, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

export const GROUND_MARK_VERT = /* glsl */`
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

export const GROUND_MARK_FRAG = /* glsl */`
uniform float uProgress;
uniform float uMode;
uniform float uSeed;
uniform vec3 uColor;
uniform sampler2D uCraterTex;
varying vec2 vUv;
${NOISE_GLSL}
void main() {
  vec2 p = (vUv - 0.5) * 2.0;
  float r = length(p);
  if (r > 0.98) discard;
  float fadeIn = smoothstep(0.0, 0.07, uProgress);
  float fadeOut = 1.0 - smoothstep(0.58, 1.0, uProgress);
  float n1 = svFbm(p * 3.1 + vec2(uSeed, -uSeed * 0.6));
  float n2 = svNoise(p * 11.0 + uSeed * 2.3);
  float alpha = 0.0;
  vec3 col = vec3(0.02);

  if (uMode < 0.5) {
    vec4 t = texture2D(uCraterTex, vUv);
    float cracks = smoothstep(0.66, 0.90, svNoise(vec2(atan(p.y, p.x) * 4.5 + uSeed, r * 6.5))) * (1.0 - smoothstep(0.25, 0.78, r));
    float emberLife = pow(max(0.0, 1.0 - uProgress * 2.8), 1.8);
    float craterCore = pow(max(0.0, 1.0 - r * 2.2), 2.0) * emberLife;
    col = t.rgb + uColor * cracks * emberLife * 1.7 + vec3(1.0, 0.86, 0.62) * craterCore * 1.6;
    alpha = clamp(t.a * 0.88 * fadeIn * fadeOut, 0.0, 0.88);
  } else if (uMode < 1.5) {
    /* 1: v596 FBM frost-crack fissures + cold mist + fresnel rim + HDR emissive crystal core */
    float ang = atan(p.y, p.x);
    float iceNoise = svFbm(p * 4.2 + vec2(uSeed, -uSeed * 0.7));
    float crystal = svFbm(p * 11.2 + vec2(-uSeed * 0.4, uSeed * 0.9));
    float patchMask = 1.0 - smoothstep(0.24, 0.92, r + (iceNoise - 0.5) * 0.36);
    float crackLine = smoothstep(0.66, 0.90, svNoise(vec2(ang * 5.2 + iceNoise * 2.2 + uSeed, r * 7.8))) * (1.0 - smoothstep(0.18, 0.82, r));
    float mist = smoothstep(0.30, 0.82, svFbm(p * 3.0 + vec2(uProgress * 1.1, -uProgress * 0.9 + uSeed))) * patchMask;
    float rim = exp(-pow((r - 0.72) / 0.08, 2.0)) * smoothstep(0.34, 0.80, iceNoise);
    float corePeak = pow(max(0.0, 1.0 - r * 1.65), 2.4) * pow(max(0.0, 1.0 - uProgress * 1.45), 1.3);
    float rime = smoothstep(0.56, 0.88, crystal) * patchMask;
    col = mix(vec3(0.08, 0.24, 0.36), uColor * 0.88, rime * 0.55 + mist * 0.45);
    col += vec3(0.72, 0.98, 1.18) * (crackLine * 0.85 + rim * 0.62);
    col += vec3(1.18, 1.46, 1.72) * (corePeak * 0.95 + crackLine * corePeak * 0.75);
    alpha = clamp((patchMask * 0.36 + rime * 0.22 + crackLine * 0.34 + rim * 0.30 + mist * 0.16) * fadeIn * fadeOut, 0.0, 0.78);
  } else if (uMode < 2.5) {
    /* 2: Gouged blade slash scar along local X with cooling energy fissure */
    float px = p.x;
    float py = p.y * (1.0 + 0.35 * px * px);
    float distY = abs(py + (n1 - 0.5) * 0.08);
    float taperX = 1.0 - smoothstep(0.45, 0.98, abs(px));
    float gouge = (1.0 - smoothstep(0.025, 0.16, distY)) * taperX;
    float seam = exp(-pow(distY / 0.032, 2.0)) * taperX;
    float emberLife = pow(max(0.0, 1.0 - uProgress * 2.6), 1.6);
    col = vec3(0.02, 0.022, 0.026) + uColor * seam * emberLife * 1.4;
    alpha = clamp((gouge * 0.62 + seam * 0.35 * emberLife) * fadeIn * fadeOut, 0.0, 0.78);
  } else {
    /* 3: Grounded dark ink / crimson stain (v590: subtle, never white/beige) */
    float blob = 1.0 - smoothstep(0.18, 0.86, r + (n1 - 0.5) * 0.52 + (n2 - 0.5) * 0.22);
    col = mix(uColor * 0.16, uColor * 0.38, n2);
    alpha = clamp(blob * 0.42 * fadeIn * fadeOut, 0.0, 0.46);
  }
  if (alpha < 0.012) discard;
  gl_FragColor = vec4(col, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

export const SHOCK_RING_FRAG = /* glsl */`
uniform float uProgress;
uniform vec3 uColor;
uniform vec3 uCore;
varying vec2 vUv;
${NOISE_GLSL}
void main() {
  vec2 p = (vUv - 0.5) * 2.0;
  float r = length(p);
  if (r > 0.98) discard;
  float n = svFbm(p * 4.2 + vec2(uProgress * 1.6, -uProgress * 1.3));
  float rad = 0.16 + pow(uProgress, 0.72) * 0.78;
  float lead = exp(-pow((r - rad) / (0.036 + 0.028 * uProgress), 2.0));
  float wake = smoothstep(rad - 0.22, rad, r) * (1.0 - smoothstep(rad, rad + 0.03, r)) * (0.20 + 0.38 * n);
  float pop = 1.0 + 0.50 * exp(-pow(uProgress / 0.11, 2.0));
  float fade = 1.0 - smoothstep(0.12, 1.0, uProgress);
  vec3 col = (uCore * lead * 2.6 + uColor * (lead * 1.85 + wake * 0.95)) * fade * pop;
  float alpha = clamp((lead * 0.95 + wake * 0.42) * fade, 0.0, 0.96);
  if (alpha < 0.01) discard;
  gl_FragColor = vec4(col, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

export const WARD_DOME_VERT = /* glsl */`
varying vec3 vNorm;
varying vec3 vViewPos;
varying vec3 vLocal;
void main() {
  vLocal = position;
  vNorm = normalize(normalMatrix * normal);
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vViewPos = -mv.xyz;
  gl_Position = projectionMatrix * mv;
}
`;

export const WARD_DOME_FRAG = /* glsl */`
uniform float uTime;
uniform float uHitPulse;
uniform vec3 uColor;
uniform vec3 uRim;
varying vec3 vNorm;
varying vec3 vViewPos;
varying vec3 vLocal;
void main() {
  vec3 N = normalize(vNorm);
  vec3 V = normalize(vViewPos);
  float ndv = abs(dot(N, V));
  float fres = pow(max(0.0, 1.0 - ndv), 3.15);
  float band = 0.5 + 0.5 * sin(vLocal.y * 10.0 - uTime * 3.2);
  float topFade = smoothstep(-0.35, 0.65, vLocal.y);
  float baseRim = fres * (0.42 + 0.20 * band) * (0.55 + 0.45 * topFade);
  float pulse = uHitPulse * (0.28 + fres * 0.78);
  vec3 col = mix(uColor * 0.82, uRim, clamp(fres * 0.75 + uHitPulse * 0.6, 0.0, 1.0)) * (0.95 + uHitPulse * 0.95);
  float alpha = clamp(baseRim + pulse * 0.50, 0.0, 0.62);
  if (alpha < 0.015) discard;
  gl_FragColor = vec4(col, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

export const GROUND_ZONE_FRAG = /* glsl */`
uniform float uTime;
uniform float uFade;
uniform float uMode;
uniform float uSeed;
varying vec2 vUv;
${NOISE_GLSL}
void main() {
  vec2 p = (vUv - 0.5) * 2.0;
  float r = length(p);
  if (r > 0.98) discard;
  float ang = atan(p.y, p.x);
  float n1 = svFbm(p * 3.4 + vec2(uTime * 0.35 + uSeed, -uTime * 0.28));
  float n2 = svFbm(p * 6.8 - vec2(uTime * 0.45, uTime * 0.32 - uSeed));
  float mask = 1.0 - smoothstep(0.32, 0.96, r + (n1 - 0.5) * 0.36);
  vec3 col = vec3(0.0);
  float alpha = 0.0;
  if (uMode < 0.5) {
    /* 0: Smoldering fire ash & ember bed */
    float hot = smoothstep(0.46, 0.84, n1 * 0.62 + n2 * 0.46) * (1.0 - smoothstep(0.25, 0.88, r));
    vec3 ash = vec3(0.035, 0.025, 0.022);
    vec3 ember = mix(vec3(0.75, 0.16, 0.04), vec3(1.25, 0.62, 0.16), smoothstep(0.55, 0.90, n2));
    col = mix(ash, ember, hot);
    alpha = clamp(mask * (0.44 + hot * 0.42) * uFade, 0.0, 0.82);
  } else if (uMode < 1.5) {
    /* 1: Muted dark toxic miasma pool */
    float swirl = svNoise(vec2(ang * 2.5 + uTime * 0.6, r * 4.5 - uTime * 0.5));
    col = mix(vec3(0.04, 0.075, 0.045), vec3(0.18, 0.42, 0.20), smoothstep(0.36, 0.82, n1 * 0.6 + swirl * 0.4));
    alpha = clamp(mask * 0.56 * uFade, 0.0, 0.68);
  } else if (uMode < 2.5) {
    /* 2: Dark watery ink vortex pool (Susal) */
    float ripple = smoothstep(0.62, 0.90, sin(r * 16.0 - uTime * 3.8 + n1 * 3.0) * 0.5 + 0.5);
    col = mix(vec3(0.025, 0.022, 0.055), vec3(0.26, 0.20, 0.48), ripple * 0.72 + (1.0 - r) * 0.18);
    alpha = clamp(mask * 0.64 * uFade, 0.0, 0.76);
  } else {
    /* 3: Wet obsidian ink-step vulnerability pool */
    float sheen = smoothstep(0.56, 0.92, sin(r * 12.0 - uTime * 2.2 + n1 * 2.6) * 0.5 + 0.5);
    float rim = exp(-pow((r - 0.74) / 0.09, 2.0)) * (0.45 + 0.55 * n2);
    col = mix(vec3(0.012, 0.018, 0.024), vec3(0.14, 0.28, 0.34), rim * 0.72 + sheen * 0.24);
    alpha = clamp(mask * (0.68 + rim * 0.22) * uFade, 0.0, 0.80);
  }
  if (alpha < 0.012) discard;
  gl_FragColor = vec4(col, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

export const ELITE_RING_FRAG = /* glsl */`
uniform float uTime;
uniform float uMode;
uniform float uSeed;
uniform float uBroken;
varying vec2 vUv;
${NOISE_GLSL}
void main() {
  vec2 p = (vUv - 0.5) * 2.0;
  float r = length(p);
  if (r > 0.99) discard;
  float ang = atan(p.y, p.x);
  vec3 col = vec3(0.0);
  float alpha = 0.0;

  if (uMode < 0.5) {
    /* 0: Shield — forged antique-gold/steel 120-deg directional arc facing +X (rotated by -faceAng) */
    float arcMask = 1.0 - smoothstep(0.92, 1.12, abs(ang));
    float ring = exp(-pow((r - 0.80) / 0.075, 2.0));
    float bevel = exp(-pow((r - 0.72) / 0.025, 2.0)) * 0.65;
    float glint = pow(max(0.0, 0.5 + 0.5 * sin(ang * 4.0 - uTime * 3.2)), 4.0);
    vec3 goldCol = mix(vec3(0.68, 0.52, 0.24), vec3(1.18, 0.96, 0.56), glint * 0.7 + ring * 0.3);
    vec3 brokenCol = vec3(0.26, 0.78, 0.66);
    col = mix(goldCol, brokenCol, uBroken) + vec3(1.1, 1.0, 0.78) * bevel * (1.0 - uBroken) * glint;
    alpha = clamp((ring * 0.92 + bevel) * arcMask * mix(1.0, 0.35, uBroken), 0.0, 0.92);
  } else if (uMode < 1.5) {
    /* 1: Ward — bloodstone crimson sigil ring */
    float n = svFbm(vec2(ang * 3.0 + uTime * 0.4 + uSeed, r * 4.5));
    float outer = exp(-pow((r - 0.84) / 0.048, 2.0));
    float inner = exp(-pow((r - 0.58) / 0.032, 2.0)) * smoothstep(0.32, 0.78, n);
    float pulse = 0.72 + 0.28 * sin(uTime * 3.8 + uSeed);
    vec3 crimson = vec3(0.95, 0.16, 0.14);
    vec3 core = vec3(1.38, 0.68, 0.42);
    col = mix(crimson, core, outer * 0.55) * pulse;
    alpha = clamp((outer * 0.88 + inner * 0.54) * pulse, 0.0, 0.86);
  } else if (uMode < 2.5) {
    /* 2: Fog — dark obsidian-violet miasma ground ring */
    float n1 = svFbm(p * 3.2 + vec2(uTime * 0.28 + uSeed, -uTime * 0.22));
    float n2 = svNoise(vec2(ang * 5.0 - uTime * 0.8, r * 7.0));
    float rim = exp(-pow((r - 0.80) / 0.11, 2.0)) * (0.45 + 0.55 * n1);
    float veil = (1.0 - smoothstep(0.28, 0.94, r)) * smoothstep(0.24, 0.78, n1 * 0.68 + n2 * 0.36);
    col = mix(vec3(0.035, 0.028, 0.068), vec3(0.42, 0.28, 0.72), rim * 0.75 + n2 * 0.25);
    alpha = clamp((rim * 0.78 + veil * 0.44), 0.0, 0.78);
  } else {
    /* 3: Split — paired arcane violet-gold resonance ring */
    float spin = ang + uTime * 1.9 + uSeed;
    float seg = 0.55 + 0.45 * sin(spin * 3.0);
    float outer = exp(-pow((r - 0.82) / 0.05, 2.0)) * seg;
    float inner = exp(-pow((r - 0.66) / 0.022, 2.0)) * (1.0 - seg * 0.35);
    col = mix(vec3(0.56, 0.28, 0.92), vec3(1.18, 0.88, 0.56), inner * 0.8);
    alpha = clamp(outer * 0.85 + inner * 0.62, 0.0, 0.88);
  }
  if (alpha < 0.015) discard;
  gl_FragColor = vec4(col, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

export const ELITE_LANE_FRAG = /* glsl */`
uniform float uTime;
uniform float uUrgency;
varying vec2 vUv;
${NOISE_GLSL}
void main() {
  /* vUv.x = along lane (0..1), vUv.y = across width (0..1) */
  float x = vUv.x;
  float y = abs(vUv.y - 0.5) * 2.0;
  float edge = exp(-pow((y - 0.82) / 0.09, 2.0));
  float center = exp(-pow(y / (0.10 - 0.04 * uUrgency), 2.0));
  float chevron = smoothstep(0.45, 0.88, sin(x * 22.0 - uTime * 14.0 + y * 3.8) * 0.5 + 0.5);
  float body = (1.0 - smoothstep(0.18, 0.92, y)) * (0.22 + 0.28 * chevron);
  float fadeEnds = smoothstep(0.0, 0.06, x) * (1.0 - smoothstep(0.90, 1.0, x));
  vec3 red = vec3(0.92, 0.14, 0.12);
  vec3 hot = mix(vec3(1.18, 0.42, 0.18), vec3(1.58, 1.32, 0.86), uUrgency);
  vec3 col = mix(red, hot, clamp(center * (0.65 + 0.35 * uUrgency) + edge * 0.35, 0.0, 1.0));
  float alpha = clamp((body + edge * 0.78 + center * (0.68 + 0.32 * uUrgency)) * fadeEnds, 0.0, 0.92);
  if (alpha < 0.015) discard;
  gl_FragColor = vec4(col, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

export const ICE_SHELL_VERT = /* glsl */`
varying vec3 vNormalV;
varying vec3 vViewDir;
varying float vYn;
varying vec3 vLocal;
void main() {
  vLocal = position;
  vYn = clamp(position.y, 0.0, 1.0);
  vNormalV = normalize(normalMatrix * normal);
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vViewDir = normalize(-mv.xyz);
  gl_Position = projectionMatrix * mv;
}
`;
export const ICE_SHELL_FRAG = /* glsl */`
uniform float uOpacity;
varying vec3 vNormalV;
varying vec3 vViewDir;
varying float vYn;
varying vec3 vLocal;
${NOISE_GLSL}
void main() {
  vec3 N = normalize(vNormalV);
  vec3 V = normalize(vViewDir);
  float ndv = clamp(abs(dot(N, V)), 0.0, 1.0);
  float fres = pow(1.0 - ndv, 2.35);
  float ang = atan(vLocal.z, vLocal.x);
  float vein = smoothstep(0.56, 0.86, svNoise(vec2(ang * 4.5 + vYn * 1.8, vYn * 6.0)));
  float frostBase = (1.0 - smoothstep(0.0, 0.42, vYn)) * (0.45 + 0.55 * vein);
  float spec = pow(max(0.0, dot(reflect(-normalize(vec3(0.45, 0.82, 0.35)), N), V)), 22.0);
  float groundFade = smoothstep(0.0, 0.06, vYn);
  vec3 deepIce = vec3(0.16, 0.44, 0.62);
  vec3 rimIce = vec3(0.76, 0.94, 1.08);
  vec3 col = mix(deepIce, rimIce, clamp(fres * 0.85 + vein * 0.35 + frostBase * 0.35, 0.0, 1.0));
  col += vec3(1.18, 1.38, 1.56) * spec * 1.15 + vec3(0.42, 0.74, 0.96) * fres * 0.36;
  float alpha = clamp((0.12 + fres * 0.66 + vein * 0.18 + frostBase * 0.34 + spec * 0.36) * groundFade * uOpacity, 0.0, 0.78);
  if (alpha < 0.015) discard;
  gl_FragColor = vec4(col, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

export const GLOW_SHELL_VERT = /* glsl */`
varying vec3 vNormV;
varying vec3 vViewD;
varying vec2 vUv;
void main() {
  vUv = uv;
  vNormV = normalize(normalMatrix * normal);
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vViewD = normalize(-mv.xyz);
  gl_Position = projectionMatrix * mv;
}
`;
export const GLOW_SHELL_FRAG = /* glsl */`
uniform vec3 uColor;
uniform float uOpacity;
uniform float uRimPow;
uniform float uGain;
varying vec3 vNormV;
varying vec3 vViewD;
varying vec2 vUv;
void main() {
  float ndv = clamp(abs(dot(normalize(vNormV), normalize(vViewD))), 0.0, 1.0);
  float fres = pow(1.0 - ndv, uRimPow);
  float core = pow(ndv, 1.8) * 0.65;
  vec3 col = uColor * (core + fres * 1.15) * uGain;
  float alpha = clamp((core * 0.55 + fres * 0.85) * uOpacity, 0.0, 0.96);
  if (alpha < 0.012) discard;
  gl_FragColor = vec4(col, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

export const BOSS_RUNE_FRAG = /* glsl */`
uniform float uTime;
uniform float uOpacity;
uniform vec3 uColor;
varying vec2 vUv;
${NOISE_GLSL}
void main() {
  vec2 p = (vUv - 0.5) * 2.0;
  float r = length(p);
  if (r > 0.99) discard;
  float ang = atan(p.y, p.x);
  float n1 = svFbm(p * 3.8 + vec2(uTime * 0.22, -uTime * 0.18));
  float n2 = svFbm(vec2(ang * 2.2, r * 4.5 - uTime * 0.55));
  float rr = r + (n1 - 0.5) * 0.085;
  /* Organic ink-wash outer rim + soft charred floor mist instead of crisp neon bullseyes */
  float inkBand = exp(-pow((rr - 0.82) / 0.075, 2.0)) * (0.42 + 0.58 * smoothstep(0.22, 0.78, n2));
  float emberEdge = exp(-pow((rr - 0.84) / 0.024, 2.0)) * smoothstep(0.32, 0.84, sin(ang * 2.0 + uTime * 1.15) * 0.5 + 0.5 + (n1 - 0.45) * 0.65);
  float wash = exp(-pow(rr / 0.72, 2.0)) * (0.07 + 0.09 * n1);
  float a = clamp((inkBand * 0.48 + emberEdge * 0.52 + wash) * uOpacity, 0.0, 0.68);
  if (a < 0.012) discard;
  vec3 darkInk = mix(vec3(0.05, 0.04, 0.05), uColor * 0.42, 0.45);
  vec3 col = mix(darkInk, uColor * 1.18, clamp(emberEdge * 1.15 + n2 * 0.28, 0.0, 1.0));
  gl_FragColor = vec4(col, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

export const SHOT_ORB_VERT = /* glsl */`
varying vec3 vNormalV;
varying vec3 vViewPos;
varying vec3 vLocalPos;
void main() {
  vLocalPos = position;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vViewPos = -mv.xyz;
  vNormalV = normalize(normalMatrix * normal);
  gl_Position = projectionMatrix * mv;
}
`;

export const SHOT_ORB_FRAG = /* glsl */`
uniform vec3 uCoreCol;
uniform vec3 uOuterCol;
uniform vec3 uBodyCol;
uniform float uTime;
varying vec3 vNormalV;
varying vec3 vViewPos;
varying vec3 vLocalPos;
${NOISE_GLSL}
void main() {
  vec3 N = normalize(vNormalV);
  vec3 V = normalize(vViewPos);
  float ndv = clamp(abs(dot(N, V)), 0.0, 1.0);
  float fres = pow(1.0 - ndv, 2.4);
  float turb = svFbm(vLocalPos.xy * 4.5 + vec2(vLocalPos.z * 3.2 - uTime * 3.8, uTime * 2.1));
  float core = pow(ndv, 4.0) * (0.82 + 0.18 * turb);
  vec3 shell = mix(uBodyCol * 1.15, uOuterCol * 0.95, smoothstep(0.25, 0.85, turb));
  vec3 col = mix(shell, uCoreCol * 1.25, smoothstep(0.35, 0.92, core));
  col = mix(col, uBodyCol * 0.7, fres * 0.55);
  float alpha = clamp(0.90 + core * 0.10, 0.0, 1.0);
  gl_FragColor = vec4(col, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

export const SHOT_TAIL_VERT = /* glsl */`
varying vec2 vUv;
uniform float uTime;
uniform float uMotion;
${NOISE_GLSL}
void main() {
  vUv = uv;
  vec3 pos = position;
  float rad = length(pos.xy);
  if (rad > 0.0001) {
    float t = uTime * uMotion;
    float wob = svFbm(vec2(uv.x * 5.0 + t * 0.4, uv.y * 3.0 - t * 1.3));
    pos.xy *= 0.72 + 0.56 * wob;
  }
  gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
}
`;

export const SHOT_TAIL_FRAG = /* glsl */`
uniform vec3 uColor;
uniform vec3 uCoreCol;
uniform float uTime;
uniform float uOpacity;
uniform float uMotion;
varying vec2 vUv;
${NOISE_GLSL}
void main() {
  float along = vUv.y;
  float t = uTime * uMotion;
  vec2 flow = vec2(vUv.x * 4.0, along * 3.2 - t * 1.6);
  float warp = svFbm(flow + vec2(t * 0.35, 0.0));
  float n = svFbm(flow + vec2(warp * 1.4, -warp * 0.9));
  float across = abs(vUv.x - 0.5) * 2.0;
  float width = mix(0.95, 0.06, pow(along, 0.85)) * (0.72 + 0.55 * n);
  float ribbon = 1.0 - smoothstep(width * 0.25, width, across + (n - 0.5) * 0.28);
  float tipFade = 1.0 - smoothstep(0.42 + 0.38 * n, 1.0, along);
  float head = smoothstep(0.0, 0.08, along);
  float a = ribbon * tipFade * head * (0.45 + 0.55 * n) * uOpacity * 1.35;
  if (a < 0.015) discard;
  float spine = (1.0 - across) * (1.0 - along);
  vec3 col = mix(uColor * 0.75, uCoreCol * 1.15, spine * (0.4 + 0.6 * n));
  gl_FragColor = vec4(col, clamp(a, 0.0, 0.82));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

export const BOSS_ENERGY_VERT = /* glsl */`
varying vec2 vUv;
varying vec3 vNormalV;
varying vec3 vViewPos;
void main() {
  vUv = uv;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vViewPos = -mv.xyz;
  vNormalV = normalize(normalMatrix * normal);
  gl_Position = projectionMatrix * mv;
}
`;

export const BOSS_ENERGY_FRAG = /* glsl */`
uniform vec3 uColor;
uniform float uOpacity;
uniform float uTime;
varying vec2 vUv;
varying vec3 vNormalV;
varying vec3 vViewPos;
${NOISE_GLSL}
void main() {
  vec3 N = normalize(vNormalV);
  vec3 V = normalize(vViewPos);
  float fres = pow(1.0 - clamp(abs(dot(N, V)), 0.0, 1.0), 1.45);
  float flow = svFbm(vec2(vUv.x * 4.0 + uTime * 0.8, vUv.y * 4.5 - uTime * 1.6));
  float a = clamp((0.28 + 0.52 * fres + 0.32 * flow) * uOpacity, 0.0, 0.82);
  if (a < 0.012) discard;
  vec3 col = mix(uColor * 0.52, uColor * 1.25, clamp(fres * 0.7 + flow * 0.45, 0.0, 1.0));
  gl_FragColor = vec4(col, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

export const BATTLE_SCAR_VERT = /* glsl */`
attribute vec3 aScarPos;
attribute vec3 aScarRotScale;
attribute vec2 aScarLife;
attribute vec3 aScarColor;
varying vec2 vUv;
varying float vAge;
varying float vDur;
varying vec3 vColor;
varying float vSeed;
void main() {
  vUv = uv;
  vAge = aScarLife.x;
  vDur = max(0.01, aScarLife.y);
  vColor = aScarColor;
  vSeed = aScarPos.x * 1.7 + aScarPos.z * 2.3;
  float c = cos(aScarRotScale.x);
  float s = sin(aScarRotScale.x);
  vec3 scaled = vec3(position.x * aScarRotScale.y, 0.0, position.z * aScarRotScale.z);
  vec3 rotated = vec3(scaled.x * c - scaled.z * s, 0.0, scaled.x * s + scaled.z * c);
  vec3 worldPos = aScarPos + rotated;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(worldPos, 1.0);
}
`;

export const BATTLE_SCAR_FRAG = /* glsl */`
varying vec2 vUv;
varying float vAge;
varying float vDur;
varying vec3 vColor;
varying float vSeed;
${NOISE_GLSL}
void main() {
  if (vAge >= vDur) discard;
  vec2 p = (vUv - 0.5) * 2.0;
  float u = clamp(vAge / vDur, 0.0, 1.0);
  float fade = smoothstep(0.0, 0.02, u) * (1.0 - smoothstep(0.60, 1.0, u));
  float n = svFbm(p * 4.5 + vec2(vSeed, -vSeed * 0.7));
  float n2 = svNoise(p * 11.0 + vSeed * 1.9);
  float dMain = abs(p.y * (1.0 + 0.26 * p.x * p.x) + (n - 0.5) * 0.28);
  float taper = 1.0 - smoothstep(0.48, 0.98, abs(p.x));
  float chasm = (1.0 - smoothstep(0.11, 0.34, dMain)) * taper;
  float r = length(vec2(p.x * 0.82, p.y));
  float ang = atan(p.y, p.x);
  float webA = 1.0 - smoothstep(0.05, 0.26, abs(sin(ang * 5.0 + vSeed * 2.3 + (n - 0.5) * 2.6)));
  float webB = 1.0 - smoothstep(0.04, 0.20, abs(sin(ang * 7.0 - vSeed * 1.7 + r * 3.8 + (n2 - 0.5) * 1.8)));
  float web = clamp(webA * 0.95 + webB * 0.72, 0.0, 1.0) * (1.0 - smoothstep(0.22, 0.96, r + (n2 - 0.5) * 0.18));
  float rubble = (1.0 - smoothstep(0.26, 0.68, dMain)) * taper * smoothstep(0.34, 0.74, n2) * 0.52;
  float mask = clamp(chasm * 1.12 + web * 0.96 + rubble, 0.0, 1.0);
  float alpha = clamp(mask * fade * 0.96, 0.0, 0.96);
  if (alpha < 0.02) discard;
  vec3 col = mix(vec3(0.055, 0.058, 0.068), vec3(0.010, 0.012, 0.016), clamp(chasm + web * 0.8, 0.0, 1.0));
  gl_FragColor = vec4(col, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

export const BATTLE_SCAR_GLOW_FRAG = /* glsl */`
varying vec2 vUv;
varying float vAge;
varying float vDur;
varying vec3 vColor;
varying float vSeed;
${NOISE_GLSL}
void main() {
  if (vAge >= vDur) discard;
  vec2 p = (vUv - 0.5) * 2.0;
  float u = clamp(vAge / vDur, 0.0, 1.0);
  float heat = pow(max(0.0, 1.0 - smoothstep(0.05, 0.92, u)), 1.45);
  if (heat < 0.015) discard;
  float n = svFbm(p * 4.5 + vec2(vSeed, -vSeed * 0.7));
  float dMain = abs(p.y * (1.0 + 0.32 * p.x * p.x) + (n - 0.5) * 0.24);
  float taper = 1.0 - smoothstep(0.45, 0.98, abs(p.x));
  float coreRim = exp(-pow((dMain - 0.16) / 0.065, 2.0)) * taper;
  float r = length(vec2(p.x * 0.82, p.y));
  float ang = atan(p.y, p.x);
  float webA = exp(-pow(abs(sin(ang * 5.0 + vSeed * 2.3 + (n - 0.5) * 2.6)) / 0.09, 2.0));
  float webB = exp(-pow(abs(sin(ang * 7.0 - vSeed * 1.7 + r * 3.8)) / 0.08, 2.0));
  float webSeam = clamp(webA * 0.85 + webB * 0.55, 0.0, 1.0) * smoothstep(0.14, 0.32, r) * (1.0 - smoothstep(0.28, 0.94, r));
  float seam = clamp(coreRim * 1.05 + webSeam * 0.78, 0.0, 1.25);
  vec3 emberCol = mix(vColor * 2.2, vec3(3.8, 2.35, 0.80), 0.58 + 0.30 * (1.0 - u));
  float alpha = clamp(seam * heat * 0.84, 0.0, 0.88);
  if (alpha < 0.015) discard;
  gl_FragColor = vec4(emberCol * heat, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

export const BOSS_AFTERIMAGE_VERT = /* glsl */`
attribute vec3 aPos;
attribute vec2 aSize;
attribute float aAlpha;
attribute vec3 aColor;
varying vec2 vUv;
varying float vAlpha;
varying vec3 vColor;
void main() {
  vUv = uv;
  vAlpha = aAlpha;
  vColor = aColor;
  vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
  vec3 up = vec3(0.0, 1.0, 0.0);
  vec3 worldPos = aPos + right * (position.x * aSize.x) + up * (position.y * aSize.y);
  gl_Position = projectionMatrix * viewMatrix * vec4(worldPos, 1.0);
}
`;

export const BOSS_AFTERIMAGE_FRAG = /* glsl */`
varying vec2 vUv;
varying float vAlpha;
varying vec3 vColor;
void main() {
  if (vAlpha < 0.01) discard;
  vec2 p = (vUv - 0.5) * 2.0;
  float body = 1.0 - smoothstep(0.28, 0.88, length(vec2(p.x * 1.45, p.y * 0.92)));
  float head = 1.0 - smoothstep(0.18, 0.42, length(vec2(p.x * 1.6, (p.y - 0.58) * 1.5)));
  float rim = smoothstep(0.35, 0.75, max(body, head)) * (1.0 - smoothstep(0.75, 0.98, max(body, head)));
  float mask = clamp(max(body, head) * 0.78 + rim * 0.55, 0.0, 1.0);
  float a = mask * vAlpha;
  if (a < 0.015) discard;
  vec3 col = vColor * (0.9 + rim * 1.1) + vec3(0.35) * rim;
  gl_FragColor = vec4(col, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;
