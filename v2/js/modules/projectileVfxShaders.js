const PROJ_NOISE_GLSL = /* glsl */`
float pjH21(vec2 p) {
  p = fract(p * vec2(127.1, 311.7));
  p += dot(p, p + 34.12);
  return fract(p.x * p.y);
}
float pjNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(pjH21(i), pjH21(i + vec2(1.0, 0.0)), f.x),
    mix(pjH21(i + vec2(0.0, 1.0)), pjH21(i + vec2(1.0, 1.0)), f.x),
    f.y
  );
}
float pjFbm(vec2 p) {
  float v = 0.0, a = 0.5;
  for (int i = 0; i < 3; i++) {
    v += a * pjNoise(p);
    p = p * 2.04 + vec2(13.7, 7.3);
    a *= 0.5;
  }
  return v;
}
`;

export const PROJ_CORE_VERT = /* glsl */`
uniform float uTime;
uniform float uMotion;
varying vec3 vNormalV;
varying vec3 vViewPos;
varying vec3 vLocalPos;
varying float vDisp;
${PROJ_NOISE_GLSL}
void main() {
  float t = uTime * uMotion;
  vec3 worldOrigin = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
  float ph = dot(worldOrigin.xz, vec2(0.55, 0.41));
  float n1 = pjFbm(position.xy * 4.2 + vec2(position.z * 3.6 - t * 3.4 + ph, t * 2.2));
  float wave = sin(position.x * 11.0 + t * 7.0 + ph) * cos(position.y * 10.0 - t * 6.0) * 0.5 + 0.5;
  float disp = (n1 * 0.72 + wave * 0.28 - 0.45) * 0.14;
  vec3 p = position + normal * disp;
  vLocalPos = p;
  vDisp = n1;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  vViewPos = -mv.xyz;
  vNormalV = normalize(normalMatrix * normal);
  gl_Position = projectionMatrix * mv;
}
`;

export const PROJ_CORE_FRAG = /* glsl */`
uniform vec3 uCoreCol;
uniform vec3 uOuterCol;
uniform vec3 uBodyCol;
uniform float uTime;
uniform float uMotion;
varying vec3 vNormalV;
varying vec3 vViewPos;
varying vec3 vLocalPos;
varying float vDisp;
${PROJ_NOISE_GLSL}
void main() {
  float t = uTime * uMotion;
  vec3 N = normalize(vNormalV);
  vec3 V = normalize(vViewPos);
  float ndv = clamp(abs(dot(N, V)), 0.0, 1.0);
  vec2 flow = vLocalPos.xy * 5.2 + vec2(vLocalPos.z * 4.0 - t * 4.2, t * 2.6);
  float warp = pjFbm(flow + vec2(t * 0.6, -t * 0.4));
  float turb = pjFbm(flow + vec2(warp * 1.5, -warp * 1.1));
  float hotCore = pow(ndv, 2.8) * (0.62 + 0.55 * turb);
  float edgeErode = smoothstep(0.10, 0.48, ndv + (turb - 0.48) * 0.52);
  if (edgeErode < 0.02) discard;
  vec3 midTone = mix(uBodyCol * 1.15, uOuterCol * 1.38, smoothstep(0.22, 0.78, turb * 0.75 + vDisp * 0.35));
  vec3 col = mix(midTone, uCoreCol * 1.75, smoothstep(0.32, 0.88, hotCore));
  gl_FragColor = vec4(col, clamp(edgeErode * 0.96, 0.0, 0.98));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

export const PROJ_SHELL_VERT = /* glsl */`
uniform float uTime;
uniform float uMotion;
varying vec3 vNormalV;
varying vec3 vViewPos;
varying vec3 vLocalPos;
varying float vNoise;
${PROJ_NOISE_GLSL}
void main() {
  float t = uTime * uMotion;
  vec3 worldOrigin = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
  float ph = dot(worldOrigin.xz, vec2(0.47, 0.63));
  vec3 p = position;
  float backStretch = max(0.0, -p.z);
  p.z -= backStretch * 0.58;
  float n = pjFbm(p.xy * 3.8 + vec2(p.z * 3.0 + t * 3.6 + ph, -t * 2.1));
  float lick = pjNoise(p.xy * 8.5 + vec2(p.z * 6.0 + t * 5.2, ph));
  p += normal * ((n * 0.65 + lick * 0.35 - 0.38) * 0.22);
  vLocalPos = p;
  vNoise = n;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  vViewPos = -mv.xyz;
  vNormalV = normalize(normalMatrix * normal);
  gl_Position = projectionMatrix * mv;
}
`;

export const PROJ_SHELL_FRAG = /* glsl */`
uniform vec3 uOuterCol;
uniform vec3 uInkCol;
uniform vec3 uCoreCol;
uniform float uTime;
uniform float uMotion;
uniform float uOpacity;
varying vec3 vNormalV;
varying vec3 vViewPos;
varying vec3 vLocalPos;
varying float vNoise;
${PROJ_NOISE_GLSL}
void main() {
  float t = uTime * uMotion;
  vec3 N = normalize(vNormalV);
  vec3 V = normalize(vViewPos);
  float ndv = clamp(abs(dot(N, V)), 0.0, 1.0);
  float rim = pow(1.0 - ndv, 1.35);
  vec2 flow = vec2(vLocalPos.x * 4.8 + vLocalPos.y * 3.2, vLocalPos.z * 4.4 + t * 4.0);
  float warp = pjFbm(flow + vec2(t * 0.5, -t * 0.3));
  float flames = pjFbm(flow + vec2(warp * 1.6, -warp * 1.2));
  float wisps = pjNoise(flow * 2.2 - vec2(0.0, t * 2.8));
  float tear = smoothstep(0.28, 0.76, flames * 0.68 + wisps * 0.32 + rim * 0.34);
  float silhouette = smoothstep(0.04, 0.34, ndv + (flames - 0.5) * 0.42);
  float alpha = tear * silhouette * (0.42 + 0.58 * rim) * uOpacity;
  if (alpha < 0.018) discard;
  float hot = smoothstep(0.46, 0.84, flames * 0.7 + vNoise * 0.3);
  vec3 darkBase = mix(uInkCol, uOuterCol * 1.28, hot);
  vec3 col = mix(darkBase, uCoreCol * 1.35, smoothstep(0.76, 0.96, flames + rim * 0.25) * 0.55);
  gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.88));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

export const PROJ_TAIL_VERT = /* glsl */`
uniform float uTime;
uniform float uMotion;
uniform float uWaveAmp;
varying vec2 vUv;
varying float vWave;
${PROJ_NOISE_GLSL}
void main() {
  vUv = uv;
  vec3 pos = position;
  float along = uv.y;
  float t = uTime * uMotion;
  vec3 worldOrigin = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
  float ph = dot(worldOrigin.xz, vec2(0.55, 0.41));
  float bend = pow(along, 1.15);
  float swayX = (sin(along * 7.8 - t * 9.2 + ph) * 0.16 + sin(along * 14.5 - t * 13.5 + ph * 1.7) * 0.055) * bend * uWaveAmp;
  float swayY = (cos(along * 6.8 - t * 8.0 + ph * 1.3) * 0.10 + sin(along * 12.2 - t * 11.4 + ph) * 0.04) * bend * uWaveAmp;
  float rad = length(pos.xy);
  float wob = pjFbm(vec2(uv.x * 4.5 + t * 0.6 + ph, along * 3.4 - t * 2.4));
  if (rad > 0.0001) {
    pos.xy *= 0.74 + 0.58 * wob;
  }
  pos.x += swayX;
  pos.y += swayY;
  vWave = wob;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
}
`;

export const PROJ_TAIL_FRAG = /* glsl */`
uniform vec3 uColor;
uniform vec3 uCoreCol;
uniform vec3 uInkCol;
uniform float uTime;
uniform float uOpacity;
uniform float uMotion;
uniform float uInkMode;
varying vec2 vUv;
varying float vWave;
${PROJ_NOISE_GLSL}
void main() {
  float along = vUv.y;
  float t = uTime * uMotion;
  vec2 flow = vec2(vUv.x * 4.4, along * 3.8 - t * 2.8);
  float warp = pjFbm(flow + vec2(t * 0.45, -t * 0.25));
  float n = pjFbm(flow + vec2(warp * 1.55, -warp * 1.15));
  float streak = pjNoise(vec2(vUv.x * 11.0, along * 9.5 - t * 4.6));
  float across = abs(vUv.x - 0.5) * 2.0;
  float width = mix(0.98, 0.10, pow(along, 0.78)) * (0.64 + 0.68 * n);
  float ribbon = 1.0 - smoothstep(width * 0.18, width, across + (n - 0.5) * 0.36);
  float tipFade = 1.0 - smoothstep(0.30 + 0.48 * n, 1.0, along);
  float head = smoothstep(0.0, 0.07, along);
  float tear = smoothstep(0.18 + along * 0.34, 0.78, n * 0.66 + streak * 0.34 + (1.0 - across) * 0.24);
  float a = ribbon * tipFade * head * tear * (0.55 + 0.45 * vWave) * uOpacity;
  if (a < 0.015) discard;
  float spine = (1.0 - across) * (1.0 - along * 0.75);
  vec3 coreCol = mix(uColor * 1.15, uCoreCol * 1.75, clamp(spine * (0.45 + 0.65 * streak), 0.0, 1.0));
  vec3 inkCol = mix(uInkCol, uColor * 1.05, smoothstep(0.42, 0.85, n * 0.7 + streak * 0.3) * (1.0 - along * 0.35));
  vec3 col = mix(coreCol, inkCol, uInkMode);
  gl_FragColor = vec4(col, clamp(a, 0.0, 0.90));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

export const PROJ_CRESCENT_VERT = /* glsl */`
uniform float uTime;
uniform float uMotion;
varying vec2 vUv;
void main() {
  vUv = uv;
  float t = uTime * uMotion;
  vec3 p = position;
  float arch = sin(uv.x * 3.14159265);
  float flutter = sin(uv.x * 12.0 - t * 10.0) * 0.045 * (1.0 - uv.y * 0.55) * arch;
  p.y += flutter;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}
`;

export const PROJ_CRESCENT_FRAG = /* glsl */`
uniform vec3 uColor;
uniform vec3 uCoreCol;
uniform vec3 uInkCol;
uniform float uTime;
uniform float uMotion;
uniform float uInkMode;
varying vec2 vUv;
${PROJ_NOISE_GLSL}
void main() {
  float u = vUv.x;
  float v = vUv.y;
  float t = uTime * uMotion;
  float outerProfile = pow(max(0.0, sin(clamp(u, 0.0, 1.0) * 3.14159265)), 0.72);
  float grain = pjFbm(vec2(u * 8.5, v * 5.4 + t * 3.6));
  float streak = pjNoise(vec2(u * 20.0, v * 4.2 + t * 5.2));
  float wisps = pjFbm(vec2(u * 13.0 - t * 0.6, v * 7.2 + t * 2.8));

  float razor = exp(-pow((v - 0.91) / 0.036, 2.0)) * outerProfile;
  float subArc = exp(-pow((v - 0.70) / 0.072, 2.0)) * outerProfile * (0.38 + 0.62 * streak);
  float bodyFan = smoothstep(0.16, 0.70, v) * (1.0 - smoothstep(0.93, 1.0, v)) * outerProfile;
  float midGlow = exp(-pow((v - 0.66) / 0.24, 2.0)) * outerProfile;
  float edgeTear = smoothstep(0.20, 0.76, grain * 0.64 + streak * 0.36 + bodyFan * 0.42);
  float coreAlpha = clamp((bodyFan * 0.70 + midGlow * 0.56 + subArc * 0.62 + razor * 1.18) * edgeTear, 0.0, 0.94);

  float inkBand = smoothstep(0.02, 0.30, v) * (1.0 - smoothstep(0.76, 0.99, v)) * outerProfile;
  float inkTear = smoothstep(0.18, 0.74, grain * 0.58 + wisps * 0.42 + inkBand * 0.38);
  float inkAlpha = clamp(inkBand * inkTear * 0.92, 0.0, 0.88);

  float alpha = mix(coreAlpha, inkAlpha, uInkMode);
  if (alpha < 0.015) discard;

  vec3 bladeCol = uColor * (1.35 * midGlow + 1.10 * bodyFan * (0.45 + 0.75 * streak) + 0.98 * subArc)
                + uCoreCol * (2.35 * razor + 0.35 * subArc);
  float emberEdge = smoothstep(0.45, 0.86, wisps);
  vec3 inkCol = mix(uInkCol, uColor * 0.85, emberEdge * 0.62);
  vec3 col = mix(bladeCol, inkCol, uInkMode);
  gl_FragColor = vec4(col, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

export const PROJ_RUNE_EDGE_VERT = /* glsl */`
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

export const PROJ_RUNE_EDGE_FRAG = /* glsl */`
uniform vec3 uColor;
uniform vec3 uCoreCol;
uniform float uTime;
uniform float uMotion;
varying vec2 vUv;
${PROJ_NOISE_GLSL}
void main() {
  float t = uTime * uMotion;
  vec2 d = abs(vUv - 0.5) * 2.0;
  float boxDist = max(d.x, d.y);
  float n = pjFbm(vec2(vUv.x * 6.0, vUv.y * 7.5 - t * 3.8));
  float lick = pjNoise(vec2(vUv.x * 14.0 + t * 1.2, vUv.y * 12.0 - t * 5.2));
  float innerCut = smoothstep(0.54, 0.74, boxDist + (n - 0.5) * 0.20);
  float outerFade = 1.0 - smoothstep(0.72, 1.0, boxDist - (n - 0.45) * 0.26);
  float flameMask = innerCut * outerFade * smoothstep(0.24, 0.78, n * 0.65 + lick * 0.35);
  if (flameMask < 0.02) discard;
  vec3 col = mix(uColor * 1.25, uCoreCol * 1.85, smoothstep(0.55, 0.90, lick * 0.6 + n * 0.4));
  gl_FragColor = vec4(col, clamp(flameMask * 0.88, 0.0, 0.88));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;
