/* v2/js/modules/vfxLabEngine.js — VFX.LAB (MIT, Spellbound Labs) 100% 원본 이식 엔진 */
/* Zero CJK Hanja, WebGL1/WebGL2 호환 (texture2D path sampling + modelMatrix world placement) */

const PN = 256;
const RW = 64;
const TAU = Math.PI * 2;
const R_SEG = 160;
const R_MAXSTRANDS = 24;

/* ───────── math ───────── */
export function rng(seed) {
  let a = (Math.imul((seed | 0) + 1, 2654435761) >>> 0) || 1;
  return function () {
    a |= 0; a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
export const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
export const lerp = (a, b, t) => a + (b - a) * t;
export const EASE = {
  linear: t => t,
  in: t => t * t,
  out: t => 1 - (1 - t) * (1 - t),
  inOut: t => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2),
  cubicIn: t => t * t * t,
  cubicOut: t => 1 - Math.pow(1 - t, 3),
  expoIn: t => (t <= 0 ? 0 : Math.pow(2, 10 * t - 10)),
  expoOut: t => (t >= 1 ? 1 : 1 - Math.pow(2, -10 * t)),
  backOut: t => { const c = 1.70158; return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2); }
};
export const ease = (name, t) => (EASE[name] || EASE.linear)(clamp(t, 0, 1));

/* monotone cubic through [{t,v}] */
export function evalCurve(pts, t) {
  const n = pts ? pts.length : 0;
  if (!n) return 1;
  if (n === 1 || t <= pts[0].t) return pts[0].v;
  if (t >= pts[n - 1].t) return pts[n - 1].v;
  let i = 0;
  while (i < n - 2 && t > pts[i + 1].t) i++;
  const p0 = pts[i], p1 = pts[i + 1], h = p1.t - p0.t;
  if (h < 1e-6) return p1.v;
  const d = (p1.v - p0.v) / h;
  const dP = i > 0 ? (p0.v - pts[i - 1].v) / Math.max(1e-6, p0.t - pts[i - 1].t) : d;
  const dN = i < n - 2 ? (pts[i + 2].v - p1.v) / Math.max(1e-6, pts[i + 2].t - p1.t) : d;
  let m0 = dP * d <= 0 ? 0 : (dP + d) / 2;
  let m1 = dN * d <= 0 ? 0 : (d + dN) / 2;
  if (i === 0) m0 = d;
  if (i === n - 2) m1 = d;
  if (d === 0) { m0 = 0; m1 = 0; }
  else {
    const a = m0 / d, b = m1 / d, s = a * a + b * b;
    if (s > 9) { const k = 3 / Math.sqrt(s); m0 = k * a * d; m1 = k * b * d; }
  }
  const x = (t - p0.t) / h, x2 = x * x, x3 = x2 * x;
  return (2 * x3 - 3 * x2 + 1) * p0.v + (x3 - 2 * x2 + x) * h * m0 + (-2 * x3 + 3 * x2) * p1.v + (x3 - x2) * h * m1;
}

export function hexRGB(h) {
  h = (h || '#ffffff').replace('#', '');
  if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
  const n = parseInt(h, 16);
  return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255];
}

export function evalGradient(stops, t) {
  const n = stops ? stops.length : 0;
  if (!n) return [1, 1, 1];
  if (t <= stops[0].t) return hexRGB(stops[0].c);
  if (t >= stops[n - 1].t) return hexRGB(stops[n - 1].c);
  let i = 0;
  while (i < n - 2 && t > stops[i + 1].t) i++;
  const a = hexRGB(stops[i].c), b = hexRGB(stops[i + 1].c);
  const f = clamp((t - stops[i].t) / Math.max(1e-6, stops[i + 1].t - stops[i].t), 0, 1);
  return [lerp(a[0], b[0], f), lerp(a[1], b[1], f), lerp(a[2], b[2], f)];
}

/* ───────── ramp texture: row0 = colour+alpha, row1 = size (R) + visibility (G) ───────── */
export function makeRamp(T) {
  const tex = new T.DataTexture(new Uint8Array(RW * 2 * 4), RW, 2, T.RGBAFormat, T.UnsignedByteType);
  tex.minFilter = tex.magFilter = T.LinearFilter;
  tex.wrapS = tex.wrapT = T.ClampToEdgeWrapping;
  tex.generateMipmaps = false;
  return tex;
}

export function bakeRamp(tex, layer) {
  const d = tex.image.data;
  const g = (layer.grad || []).slice().sort((a, b) => a.t - b.t);
  for (let i = 0; i < RW; i++) {
    const t = i / (RW - 1), c = evalGradient(g, t);
    d[i * 4] = c[0] * 255; d[i * 4 + 1] = c[1] * 255; d[i * 4 + 2] = c[2] * 255;
    d[i * 4 + 3] = clamp(evalCurve(layer.alphaCurve, t), 0, 1) * 255;
    const o = (RW + i) * 4;
    d[o] = clamp(evalCurve(layer.sizeCurve, t), 0, 1) * 255;
    d[o + 1] = clamp(evalCurve(layer.visCurve, t), 0, 1) * 255;
    d[o + 2] = 0; d[o + 3] = 255;
  }
  tex.needsUpdate = true;
}

/* ───────── paths ───────── */
export class PathData {
  constructor(T) {
    this.T = T;
    this.P = new Float32Array(PN * 3);
    this.Tn = new Float32Array(PN * 3);
    this.Nn = new Float32Array(PN * 3);
    this.tex = new T.DataTexture(new Float32Array(PN * 3 * 4), PN, 3, T.RGBAFormat, T.FloatType);
    this.tex.minFilter = this.tex.magFilter = T.NearestFilter;
    this.tex.wrapS = this.tex.wrapT = T.ClampToEdgeWrapping;
    this.tex.generateMipmaps = false;
    this.closed = false;
    this.length = 1;
  }
  update(path) {
    const T = this.T;
    let pts = [];
    for (const p of (path.points || [])) {
      const v = new T.Vector3(p[0], p[1], p[2]);
      if (!pts.length || pts[pts.length - 1].distanceToSquared(v) > 1e-8) pts.push(v);
    }
    if (!pts.length) pts = [new T.Vector3(0, 0, 0)];
    if (pts.length < 2) pts.push(pts[0].clone().add(new T.Vector3(0, 0.001, 0)));
    this.closed = !!path.closed && pts.length > 2;
    const curve = new T.CatmullRomCurve3(pts, this.closed, 'centripetal');
    curve.arcLengthDivisions = 600;
    const sp = curve.getSpacedPoints(PN - 1);
    this.length = curve.getLength();
    const P = this.P, Tn = this.Tn, Nn = this.Nn;
    const v = new T.Vector3(), n = new T.Vector3(), tv = new T.Vector3();
    for (let i = 0; i < PN; i++) { P[i * 3] = sp[i].x; P[i * 3 + 1] = sp[i].y; P[i * 3 + 2] = sp[i].z; }
    for (let i = 0; i < PN; i++) {
      let a = i - 1, b = i + 1;
      if (this.closed) { a = (a + PN - 1) % (PN - 1); b = b % (PN - 1); }
      else { a = Math.max(0, a); b = Math.min(PN - 1, b); }
      v.subVectors(sp[b], sp[a]);
      if (v.lengthSq() < 1e-12) v.set(0, 1, 0);
      v.normalize();
      Tn[i * 3] = v.x; Tn[i * 3 + 1] = v.y; Tn[i * 3 + 2] = v.z;
    }
    tv.set(Tn[0], Tn[1], Tn[2]);
    n.set(0, 1, 0);
    if (Math.abs(tv.y) > 0.95) n.set(1, 0, 0);
    n.addScaledVector(tv, -n.dot(tv)).normalize();
    for (let i = 0; i < PN; i++) {
      tv.set(Tn[i * 3], Tn[i * 3 + 1], Tn[i * 3 + 2]);
      n.addScaledVector(tv, -n.dot(tv));
      if (n.lengthSq() < 1e-8) { n.set(1, 0, 0).addScaledVector(tv, -tv.x); }
      n.normalize();
      Nn[i * 3] = n.x; Nn[i * 3 + 1] = n.y; Nn[i * 3 + 2] = n.z;
    }
    const d = this.tex.image.data;
    for (let i = 0; i < PN; i++) {
      for (let k = 0; k < 3; k++) {
        d[i * 4 + k] = P[i * 3 + k];
        d[(PN + i) * 4 + k] = Tn[i * 3 + k];
        d[(2 * PN + i) * 4 + k] = Nn[i * 3 + k];
      }
      d[i * 4 + 3] = 1;
      d[(PN + i) * 4 + 3] = 1;
      d[(2 * PN + i) * 4 + 3] = 1;
    }
    this.tex.needsUpdate = true;
  }
  sample(u, oP, oT, oN) {
    u = this.closed ? u - Math.floor(u) : clamp(u, 0, 1);
    const x = u * (PN - 1), i = Math.min(Math.floor(x), PN - 2), f = x - i, a = i * 3, b = a + 3;
    const P = this.P, Tn = this.Tn, Nn = this.Nn;
    oP.set(lerp(P[a], P[b], f), lerp(P[a + 1], P[b + 1], f), lerp(P[a + 2], P[b + 2], f));
    if (oT) oT.set(lerp(Tn[a], Tn[b], f), lerp(Tn[a + 1], Tn[b + 1], f), lerp(Tn[a + 2], Tn[b + 2], f)).normalize();
    if (oN) oN.set(lerp(Nn[a], Nn[b], f), lerp(Nn[a + 1], Nn[b + 1], f), lerp(Nn[a + 2], Nn[b + 2], f)).normalize();
  }
  dispose() { this.tex.dispose(); }
}

/* ───────── GLSL chunks (100% VFX.LAB 원본 + WebGL1/2 texture2D 호환) ───────── */
const G_PATH = `
uniform highp sampler2D uPathTex; uniform float uClosed;
vec3 samplePathRow(float i, float row){
  return texture2D(uPathTex, vec2((i + 0.5) / 256.0, (row + 0.5) / 3.0)).xyz;
}
void pathAt(float u, out vec3 P, out vec3 Tn, out vec3 Nn){
  u = uClosed>.5 ? fract(u) : clamp(u,0.,1.);
  float x=u*255.; float i=min(floor(x),254.); float f=x-i;
  P=mix(samplePathRow(i,0.),samplePathRow(i+1.,0.),f);
  Tn=normalize(mix(samplePathRow(i,1.),samplePathRow(i+1.,1.),f));
  Nn=normalize(mix(samplePathRow(i,2.),samplePathRow(i+1.,2.),f));
}`;

const G_NOISE = `
float h21(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float vnP(vec2 p,float per){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
  float x0=mod(i.x,per),x1=mod(i.x+1.,per);
  return mix(mix(h21(vec2(x0,i.y)),h21(vec2(x1,i.y)),f.x),mix(h21(vec2(x0,i.y+1.)),h21(vec2(x1,i.y+1.)),f.x),f.y); }
float fbmP(vec2 p,float per){ float a=.5,s=0.; for(int i=0;i<4;i++){ s+=a*vnP(p,per); p*=2.; p.y+=7.3; per*=2.; a*=.5; } return s/.9375; }
float voroP(vec2 p,float per){ vec2 i=floor(p),f=fract(p); float md=1.;
  for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ vec2 g=vec2(float(x),float(y)); vec2 c=i+g; c.x=mod(c.x,per);
    vec2 o=vec2(h21(c),h21(c+19.7)); md=min(md,length(g+o-f)); }
  return md; }`;

const G_SURF = `
uniform sampler2D uRamp;
uniform float uTime,uT,uPer,uPer2,uDistort,uCut,uFill,uSoft,uEdgeBoost,uEdgeW,uCore,uCoreThr,uBands,uIntensity,uAdditive,uAlpha,uSkew,uContrast;
uniform vec2 uTile,uScroll,uTile2,uScroll2; uniform int uNoiseType,uGradMap;
uniform sampler2D uTex; uniform float uTexColor,uTexLuma; vec3 gTexCol=vec3(1.);
${G_NOISE}
float ln(float d,float w){ return 1.-smoothstep(w*.45,w,abs(d)); }
float sigil(vec2 q){
  float N=max(3.,uPer); float r=q.y; float sx=fract(q.x); float th=(sx-.5)*6.28318/N; float ap=cos(3.14159/N);
  float s=0.;
  s=max(s,ln(r-.965,.022)); s=max(s,ln(r-.84,.014)); s=max(s,ln(r-.47,.014)); s=max(s,ln(r-.2,.016));
  float band=step(.865,r)*step(r,.94);
  float cell=floor(mod(q.x,N)*7.);
  s=max(s,band*step(.42,h21(vec2(cell,3.)))*step(.18,fract(q.x*7.))*step(fract(q.x*7.),.82)*.9);
  float d1=r*cos(th)-.84*ap; s=max(s,ln(d1,.014)*step(r,.85));
  float th2=(fract(q.x+.5)-.5)*6.28318/N; float d2=r*cos(th2)-.84*ap; s=max(s,ln(d2,.014)*step(r,.85));
  float d3=r*cos(th2)-.47*ap; s=max(s,ln(d3,.012)*step(r,.48));
  vec2 gp=vec2(th*r,r-.655); s=max(s,ln(length(gp)-.055,.014)); s=max(s,1.-smoothstep(.012,.022,length(gp)));
  s=max(s,(1.-smoothstep(.0,.02,abs(th2*r)))*step(.2,r)*step(r,.47)*.8);
  return s; }
float pattern(vec2 q){
  if(uNoiseType==0){ float n=fbmP(q,uPer); return smoothstep(.5-.5/uContrast,.5+.5/uContrast,n); }
  if(uNoiseType==1){ float n=fbmP(q,uPer); n=1.-abs(2.*n-1.); n*=n; return smoothstep(.5-.5/uContrast,.5+.5/uContrast,n); }
  if(uNoiseType==2){ float v=voroP(q,uPer); return clamp(pow(clamp(1.-v,0.,1.),uContrast),0.,1.); }
  if(uNoiseType==3) return sigil(q);
  if(uNoiseType==5){ float n=vnP(vec2(q.x*4.,q.y*.22),uPer*4.)*.65+vnP(vec2(q.x*9.,q.y*.5+3.1),uPer*9.)*.35; return smoothstep(.5-.5/uContrast,.5+.5/uContrast,n*n*1.7); }
  if(uNoiseType==6){ float n=.5+.5*sin(6.28318*(q.y+.25*sin(6.28318*q.x)+.45*fbmP(q,uPer))); return smoothstep(.5-.5/uContrast,.5+.5/uContrast,n); }
  if(uNoiseType==7){ vec2 id=floor(q); id.x=mod(id.x,uPer); vec2 f=fract(q)-.5; float r=.14+.34*h21(id+3.7); return 1.-smoothstep(r*(1.-.6/uContrast),r,length(f)); }
  if(uNoiseType==8){ vec4 t=texture2D(uTex,q); gTexCol=t.rgb; return (uTexLuma>.5 ? dot(t.rgb,vec3(.299,.587,.114)) : 1.)*t.a; }
  return 1.; }
vec4 stylize(vec2 uv,float mask,float dissolve,float lifeCoord){
  uv.x+=uv.y*uSkew;
  vec2 q=uv*uTile-uTime*uScroll;
  if(uDistort>0.){ float dn=fbmP(uv*uTile2-uTime*uScroll2,uPer2); q+=(dn-.5)*uDistort; }
  float n=pattern(q);
  float v=mix(n,1.,uFill)*mask;
  float thr=mix(max(uCut,uSoft+.002),1.+uSoft,clamp(dissolve,0.,1.));
  float a=smoothstep(thr-uSoft,thr+uSoft,v);
  float vr=clamp((v-thr)/max(.001,1.-thr),0.,1.);
  float vb=uBands>.5 ? floor(vr*uBands+.5)/uBands : vr;
  float gc=uGradMap==0 ? lifeCoord : (uGradMap==1 ? vb : uv.y);
  vec3 col=texture2D(uRamp,vec2(clamp(gc,.01,.99),.25)).rgb;
  if(uNoiseType==8 && uTexColor>.5) col*=gTexCol;
  float ga=texture2D(uRamp,vec2(clamp(lifeCoord,.01,.99),.25)).a;
  float edge=1.-smoothstep(thr+uSoft,thr+uSoft+uEdgeW+.0001,v);
  col*=1.+uEdgeBoost*edge;
  float core=smoothstep(uCoreThr,uCoreThr+max(uSoft,.015),vr);
  col=mix(col,vec3(1.),core*uCore);
  a*=ga*uAlpha;
  if(a<0.002) discard;
  return vec4(col*uIntensity*a,a*(1.-uAdditive));
}`;

const NOISE_TYPES = ['clouds', 'flames', 'cells', 'sigil', 'none', 'streaks', 'waves', 'dots', 'image'];
const GRAD_MAPS = ['life', 'noise', 'v'];
const SPRITES = ['glow', 'disc', 'ring', 'star', 'streak', 'smoke', 'flame', 'diamond', 'shard', 'cross', 'crescent', 'square', 'image', 'heart', 'drop', 'vein', 'bang', 'spiral'];
const FACES = ['camera', 'flat', 'upright'];
const WRAPPED = { ring: 1, disc: 1, cylinder: 1, sphere: 1, dome: 1, torus: 1 };

function surfUniforms(T, nullTex) {
  return {
    uRamp: { value: null }, uTime: { value: 0 }, uT: { value: 0 }, uPer: { value: 64 }, uPer2: { value: 64 },
    uDistort: { value: 0 }, uCut: { value: 0 }, uFill: { value: 0.3 }, uSoft: { value: 0.03 }, uEdgeBoost: { value: 0 }, uEdgeW: { value: 0.1 },
    uCore: { value: 0 }, uCoreThr: { value: 0.7 }, uBands: { value: 0 }, uIntensity: { value: 1 }, uAdditive: { value: 1 },
    uAlpha: { value: 1 }, uSkew: { value: 0 }, uContrast: { value: 1.4 },
    uTile: { value: new T.Vector2(1, 1) }, uScroll: { value: new T.Vector2() }, uTile2: { value: new T.Vector2(1, 1) }, uScroll2: { value: new T.Vector2() },
    uNoiseType: { value: 0 }, uGradMap: { value: 0 }, uTex: { value: nullTex }, uTexColor: { value: 1 }, uTexLuma: { value: 1 }
  };
}

function applySurf(u, l, wrapped, eng) {
  u.uTex.value = eng.nullTex;
  u.uTexColor.value = l.texColor === false ? 0 : 1;
  u.uTexLuma.value = l.texLuma === false ? 0 : 1;
  const tx = wrapped ? Math.max(1, Math.round(l.tile[0])) : l.tile[0];
  const tx2 = wrapped ? Math.max(1, Math.round(l.tile2[0])) : l.tile2[0];
  u.uTile.value.set(tx, l.tile[1]); u.uScroll.value.set(l.scroll[0], l.scroll[1]);
  u.uTile2.value.set(tx2, l.tile2[1]); u.uScroll2.value.set(l.scroll2[0], l.scroll2[1]);
  u.uPer.value = wrapped ? tx : 64; u.uPer2.value = wrapped ? tx2 : 64;
  u.uDistort.value = l.distort; u.uCut.value = l.cut || 0; u.uFill.value = l.fill; u.uSoft.value = Math.max(0.003, l.soft);
  u.uEdgeBoost.value = l.edgeBoost; u.uEdgeW.value = l.edgeW; u.uCore.value = l.core; u.uCoreThr.value = l.coreThr;
  u.uBands.value = l.bands; u.uIntensity.value = l.intensity; u.uAdditive.value = l.additive; u.uAlpha.value = l.alpha;
  u.uSkew.value = l.skew || 0; u.uContrast.value = Math.max(0.2, l.contrast || 1.4);
  u.uNoiseType.value = Math.max(0, NOISE_TYPES.indexOf(l.noise));
  u.uGradMap.value = Math.max(0, GRAD_MAPS.indexOf(l.gradMap));
}

function fxMaterial(T, o) {
  return new T.ShaderMaterial(Object.assign({
    transparent: true, depthWrite: false, depthTest: true, side: T.DoubleSide,
    blending: T.CustomBlending, blendEquation: T.AddEquation, blendSrc: T.OneFactor, blendDst: T.OneMinusSrcAlphaFactor
  }, o));
}

/* ───────── ParticleFX (100% VFX.LAB 원본 + modelViewMatrix 월드 배치) ───────── */
const P_VS = `
attribute vec3 aPos; attribute vec3 aVel; attribute vec3 aEmit; attribute vec3 aPath; attribute vec2 aBL; attribute vec4 aSeed;
uniform sampler2D uRamp;
uniform float uTime,uLoop,uDur,uGravity,uDrag,uOrbit,uConverge,uTurbAmp,uTurbFreq,uTurbSpeed,uStretch,uSpin,uRotRand,uPathTravel;
uniform int uMotion; uniform vec2 uSize; uniform vec3 uOffset,uAxis;
varying vec2 vUv; varying float vT; varying vec4 vSeed;
${G_PATH}
vec3 rotAx(vec3 v,vec3 k,float a){ float c=cos(a),s=sin(a); return v*c+cross(k,v)*s+k*dot(k,v)*(1.-c); }
vec3 sn3(vec3 p){ return vec3(sin(p.y*1.3+sin(p.z*1.7))+sin(p.z*2.1+p.x),sin(p.z*1.1+sin(p.x*1.9))+sin(p.x*2.3+p.y),sin(p.x*1.5+sin(p.y*1.3))+sin(p.y*1.9+p.z))*.5; }
vec3 ppos(float age,float life){
  float t=age/life; vec3 p; float k=uDrag;
  float e=k>1e-3 ? (1.-exp(-k*age))/k : age;
  if(uMotion==1){
    vec3 P,Tn,Nn; pathAt(aPath.x+uPathTravel*t,P,Tn,Nn); vec3 B=cross(Tn,Nn);
    float ang=aPath.z+uOrbit*age; float r=aPath.y*(1.-uConverge*t);
    p=P+(Nn*cos(ang)+B*sin(ang))*r+aVel*e;
  } else {
    vec3 d=aPos-aEmit+aVel*e;
    if(uOrbit!=0.) d=rotAx(d,uAxis,uOrbit*age);
    d*=(1.-uConverge*t);
    p=aEmit+d;
  }
  float ge=k>1e-3 ? (age-e)/k : .5*age*age;
  p.y-=uGravity*ge;
  if(uTurbAmp>0.) p+=sn3(aPos*uTurbFreq+aSeed.xyz*6.28+age*uTurbSpeed)*uTurbAmp*smoothstep(0.,.35,t);
  return p;
}
void main(){
  float birth=aBL.x, life=aBL.y;
  float age=uLoop>.5 ? mod(uTime-birth,uDur) : uTime-birth;
  vSeed=aSeed; vUv=position.xy; vT=0.;
  if(age<0.||age>life){ gl_Position=vec4(2.,2.,2.,1.); return; }
  float t=age/life; vT=t;
  vec3 p=ppos(age,life)+uOffset;
  float mScale=length(modelMatrix[0].xyz);
  vec4 mv=modelViewMatrix*vec4(p,1.);
  float size=mix(uSize.x,uSize.y,aSeed.x)*texture2D(uRamp,vec2(t,.75)).r*mScale;
  vec2 q=position.xy; vec2 ax=vec2(1.,0.),ay=vec2(0.,1.); float sx=1.; bool st=false;
  if(uStretch>0.){
    vec3 p0=ppos(age-.02,life)+uOffset; vec3 dv=(modelViewMatrix*vec4(p-p0,0.)).xyz/.02; float sp=length(dv.xy);
    if(sp>1e-4){ ax=dv.xy/sp; ay=vec2(-ax.y,ax.x); sx=1.+uStretch*sp/max(size,1e-4); st=true; }
  }
  if(!st){ float a=aSeed.y*6.2832*uRotRand+uSpin*age*(aSeed.z>.5?1.:-1.); ax=vec2(cos(a),sin(a)); ay=vec2(-ax.y,ax.x); }
  mv.xy+=(ax*q.x*sx+ay*q.y)*size;
  gl_Position=projectionMatrix*mv;
}`;

const P_FS = `
uniform sampler2D uRamp; uniform int uShape;
uniform float uSoft,uHalo,uDissolve,uCore,uIntensity,uAdditive,uHueVar,uFlicker,uTime,uAlpha,uShade;
uniform sampler2D uTex; uniform vec2 uFlip; uniform float uTexColor,uTexLuma,uFlipFps;
varying vec2 vUv; varying float vT; varying vec4 vSeed;
${G_NOISE}
vec3 hueRot(vec3 c,float a){ const vec3 k=vec3(.57735); float ca=cos(a),sa=sin(a); return c*ca+cross(k,c)*sa+k*dot(k,c)*(1.-ca); }
void main(){
  vec2 p=vUv; float r=length(p); float d; float a;
  if(uShape==0) d=r-.45;
  else if(uShape==1) d=r-.8;
  else if(uShape==2) d=abs(r-.72)-.1;
  else if(uShape==3) d=(sqrt(abs(p.x))+sqrt(abs(p.y))-.92)*.6;
  else if(uShape==4){ float w=.26*pow(clamp((p.x+1.)/1.75,0.,1.),1.4); d=max(abs(p.y)-w,(p.x-.75)*.8+abs(p.y)*.6-.1); }
  else if(uShape==5){ float nz=fbmP(p*1.4+vSeed.xy*17.+vec2(0.,-vT*.5),64.); d=r-.72+(nz-.5)*.6; }
  else if(uShape==6){ vec2 f=vec2(p.x*(1.+(p.y+1.)*.6),p.y*.9+.12); float nz=fbmP(vec2(p.x*2.,p.y*1.5-vT*2.)+vSeed.xy*9.,64.); d=length(f)-.7+(nz-.5)*.5; }
  else if(uShape==7) d=(abs(p.x)*1.7+abs(p.y)-.86)*.55;
  else if(uShape==8) d=max(max(dot(p,vec2(.9,.44))-.34,dot(p,vec2(-.75,.66))-.3),-p.y*.9-p.x*.25-.5);
  else if(uShape==9) d=min(max(abs(p.x)-.17,abs(p.y)-.85),max(abs(p.y)-.17,abs(p.x)-.85));
  else if(uShape==10) d=max(r-.86,.72-length(p-vec2(.38,0.)));
  else if(uShape==12) d=-.5;
  else if(uShape==13){ vec2 q=vec2(abs(p.x),p.y+.8)/1.6; float dd; if(q.y+q.x>1.) dd=length(q-vec2(.25,.75))-.35355; else { vec2 a2=q-vec2(0.,1.), b2=q-.5*max(q.x+q.y,0.); dd=sqrt(min(dot(a2,a2),dot(b2,b2)))*sign(q.x-q.y); } d=dd*1.6; }
  else if(uShape==14) d=p.y<-.3 ? length(p+vec2(0.,.3))-.45 : max(abs(p.x)-.45*(1.-(p.y+.3)/1.15),p.y-.85);
  else if(uShape==15){ vec2 q=abs(p); d=max(abs(length(q-vec2(.8))-.55)-.11,max(q.x-.8,q.y-.8)); }
  else if(uShape==16){ float w=.12+.11*clamp((p.y+.3)/1.15,0.,1.); d=min(max(abs(p.x)-w,abs(p.y-.28)-.58),length(p-vec2(0.,-.68))-.17); }
  else if(uShape==17){ float s2=r*2.4-atan(p.y,p.x)/6.28318; d=max((abs(fract(s2)-.5)-.2)*.32,r-.88); }
  else d=max(abs(p.x),abs(p.y))-.7;
  if(uShape==0) a=exp(-r*r*mix(9.,3.,uSoft))*(1.-smoothstep(.7,1.,r));
  else a=1.-smoothstep(-uSoft*.5-.012,uSoft*.5+.012,d);
  vec3 tcol=vec3(1.);
  if(uShape==12){ float nf=uFlip.x*uFlip.y; float fr=uFlipFps>0. ? mod(floor(uTime*uFlipFps+vSeed.x*nf),nf) : min(floor(vT*nf),nf-1.);
    vec2 tuv=(vec2(mod(fr,uFlip.x),uFlip.y-1.-floor(fr/uFlip.x))+(p*.5+.5))/uFlip;
    vec4 t=texture2D(uTex,tuv); a=t.a*(uTexLuma>.5 ? dot(t.rgb,vec3(.299,.587,.114)) : 1.); tcol=t.rgb; d=.3-a; }
  float box=1.-smoothstep(.72,1.,max(abs(p.x),abs(p.y)));
  a=clamp(a+uHalo*exp(-max(d,0.)*5.)*box*(1.-a)*.75,0.,1.);
  if(uDissolve>0.){ float n2=fbmP(p*2.2+vSeed.zw*23.,64.); float e=uDissolve*vT*1.1; a*=smoothstep(e-.06,e+.06,n2*.85+.15); }
  vec4 g=texture2D(uRamp,vec2(clamp(vT,.01,.99),.25));
  vec3 col=g.rgb;
  if(uShape==12 && uTexColor>.5) col*=tcol;
  if(uHueVar>0.) col=max(hueRot(col,(vSeed.w-.5)*uHueVar*6.2832),0.);
  if(uShade>0.){ float sh=smoothstep(-.06,.06,dot(p,vec2(-.45,.6))+(fbmP(p*1.8+vSeed.xy*31.,64.)-.5)*.7+.12); col*=mix(1.-uShade,1.,sh); }
  float core=1.-smoothstep(-.03,.03,d+.38);
  col=mix(col,vec3(1.),core*uCore);
  a*=1.-uFlicker*step(.5,fract(vSeed.z*13.+uTime*17.));
  a*=g.a*uAlpha;
  if(a<0.002) discard;
  gl_FragColor=vec4(col*uIntensity*a,a*(1.-uAdditive));
}`;

export class ParticleFX {
  constructor(eng) {
    const T = eng.T;
    this.eng = eng;
    this.T = T;
    this.ramp = makeRamp(T);
    this.count = -1;
    this.mat = fxMaterial(T, {
      vertexShader: P_VS,
      fragmentShader: P_FS,
      uniforms: {
        uPathTex: { value: eng.nullPath.tex }, uClosed: { value: 0 }, uRamp: { value: this.ramp },
        uTime: { value: 0 }, uLoop: { value: 0 }, uDur: { value: 1 }, uGravity: { value: 0 }, uDrag: { value: 0 }, uOrbit: { value: 0 },
        uConverge: { value: 0 }, uTurbAmp: { value: 0 }, uTurbFreq: { value: 1 }, uTurbSpeed: { value: 0 }, uStretch: { value: 0 },
        uSpin: { value: 0 }, uRotRand: { value: 1 }, uPathTravel: { value: 0 }, uMotion: { value: 0 },
        uSize: { value: new T.Vector2(0.1, 0.2) }, uOffset: { value: new T.Vector3() }, uAxis: { value: new T.Vector3(0, 1, 0) },
        uShape: { value: 0 }, uSoft: { value: 0.1 }, uHalo: { value: 0 }, uDissolve: { value: 0 }, uCore: { value: 0 }, uIntensity: { value: 1 },
        uAdditive: { value: 1 }, uHueVar: { value: 0 }, uFlicker: { value: 0 }, uAlpha: { value: 1 }, uShade: { value: 0 },
        uTex: { value: eng.nullTex }, uFlip: { value: new T.Vector2(1, 1) }, uTexColor: { value: 1 }, uTexLuma: { value: 0 }, uFlipFps: { value: 0 }
      }
    });
    this.obj = new T.Mesh(new T.BufferGeometry(), this.mat);
    this.obj.frustumCulled = false;
    this.obj.renderOrder = 6;
  }
  alloc(n) {
    const T = this.T;
    if (this.obj.geometry) this.obj.geometry.dispose();
    const g = new T.InstancedBufferGeometry();
    g.setAttribute('position', new T.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    const A = (name, size) => { const a = new T.InstancedBufferAttribute(new Float32Array(n * size), size); g.setAttribute(name, a); return a; };
    this.a = { pos: A('aPos', 3), vel: A('aVel', 3), emit: A('aEmit', 3), path: A('aPath', 3), bl: A('aBL', 2), seed: A('aSeed', 4) };
    g.instanceCount = n;
    this.obj.geometry = g;
    this.count = n;
  }
  sync(l, paths) {
    const T = this.T, eng = this.eng, pd = l.pathId ? paths.get(l.pathId) : null, u = this.mat.uniforms;
    const scaleQ = eng.quality === 'low' ? 0.6 : 1.0;
    const n = clamp(Math.round(l.count * scaleQ), 1, 40000);
    if (n !== this.count) this.alloc(n);
    bakeRamp(this.ramp, l);
    const R = rng((l.seed | 0) * 7919 + 13);
    const a = this.a, pos = a.pos.array, vel = a.vel.array, em = a.emit.array, pa = a.path.array, bl = a.bl.array, sd = a.seed.array;
    const P = new T.Vector3(), Tn = new T.Vector3(0, 1, 0), Nn = new T.Vector3(1, 0, 0), B = new T.Vector3(0, 0, 1);
    const L = new T.Vector3(), V = new T.Vector3(), O = new T.Vector3(), D = new T.Vector3(), tmp = new T.Vector3(), e1 = new T.Vector3(), e2 = new T.Vector3();
    const rotQ = new T.Quaternion().setFromEuler(new T.Euler(l.rot[0] * Math.PI / 180, l.rot[1] * Math.PI / 180, l.rot[2] * Math.PI / 180));
    const dir = new T.Vector3(l.dir[0], l.dir[1], l.dir[2]);
    if (dir.lengthSq() < 1e-6) dir.set(0, 1, 0);
    dir.normalize();
    e1.set(1, 0, 0); if (Math.abs(dir.x) > 0.9) e1.set(0, 0, 1);
    e1.addScaledVector(dir, -e1.dot(dir)).normalize();
    e2.crossVectors(dir, e1);
    const cosMax = Math.cos(clamp(l.spread, 0, 180) * Math.PI / 180);
    const burst = l.emit === 'burst', dur = Math.max(1e-4, l.dur), inner = 1 - clamp(l.thickness, 0, 1);
    for (let i = 0; i < n; i++) {
      const birth = burst ? R() * l.burstSpread : (i + R()) / n * dur;
      const life = Math.max(0.02, lerp(l.life[0], l.life[1], R()));
      let uu = 0; P.set(0, 0, 0);
      if (pd) {
        uu = l.emitMode === 'along' ? lerp(l.pathFrom, l.pathTo, R()) : lerp(l.pathFrom, l.pathTo, ease(l.pathEase, birth / dur));
        pd.sample(uu, P, Tn, Nn); B.crossVectors(Tn, Nn);
      }
      const r1 = R(), r2 = R(), r3 = R();
      switch (l.shape) {
        case 'sphere': {
          const z = r1 * 2 - 1, ph = r2 * 6.2832, s = Math.sqrt(1 - z * z), rr = Math.cbrt(lerp(inner * inner * inner, 1, r3));
          L.set(s * Math.cos(ph) * rr, z * rr, s * Math.sin(ph) * rr); break;
        }
        case 'ring': {
          const ph = r1 * 6.2832, rr = Math.sqrt(lerp(inner * inner, 1, r2));
          L.set(Math.cos(ph) * rr, 0, Math.sin(ph) * rr); break;
        }
        case 'box': L.set(r1 * 2 - 1, r2 * 2 - 1, r3 * 2 - 1); break;
        case 'line': L.set(r1 * 2 - 1, 0, 0); break;
        default: L.set(0, 0, 0);
      }
      L.x *= l.radius * l.shapeScale[0]; L.y *= l.radius * l.shapeScale[1]; L.z *= l.radius * l.shapeScale[2];
      if (L.lengthSq() > 1e-8) O.copy(L).normalize();
      else { const z = R() * 2 - 1, ph = R() * 6.2832, s = Math.sqrt(1 - z * z); O.set(s * Math.cos(ph), z, s * Math.sin(ph)); }
      const ct = lerp(cosMax, 1, R()), st = Math.sqrt(Math.max(0, 1 - ct * ct)), ph2 = R() * 6.2832;
      D.copy(dir).multiplyScalar(ct).addScaledVector(e1, st * Math.cos(ph2)).addScaledVector(e2, st * Math.sin(ph2));
      V.copy(O).multiplyScalar(lerp(l.radial[0], l.radial[1], R())).addScaledVector(D, lerp(l.speed[0], l.speed[1], R()));
      const rad = Math.hypot(L.x, L.z), ang = Math.atan2(L.z, L.x);
      L.applyQuaternion(rotQ); V.applyQuaternion(rotQ);
      if (pd && l.alignPath) {
        tmp.set(0, 0, 0).addScaledVector(Nn, L.x).addScaledVector(Tn, L.y).addScaledVector(B, L.z); L.copy(tmp);
        tmp.set(0, 0, 0).addScaledVector(Nn, V.x).addScaledVector(Tn, V.y).addScaledVector(B, V.z); V.copy(tmp);
      }
      const j = i * 3;
      em[j] = P.x; em[j + 1] = P.y; em[j + 2] = P.z;
      pos[j] = P.x + L.x; pos[j + 1] = P.y + L.y; pos[j + 2] = P.z + L.z;
      vel[j] = V.x; vel[j + 1] = V.y; vel[j + 2] = V.z;
      pa[j] = uu; pa[j + 1] = rad; pa[j + 2] = ang;
      bl[i * 2] = birth; bl[i * 2 + 1] = life;
      sd[i * 4] = R(); sd[i * 4 + 1] = R(); sd[i * 4 + 2] = R(); sd[i * 4 + 3] = R();
    }
    for (const k in a) a[k].needsUpdate = true;
    u.uPathTex.value = (pd || eng.nullPath).tex; u.uClosed.value = pd && pd.closed ? 1 : 0;
    u.uMotion.value = (pd && l.motion === 'path') ? 1 : 0; u.uPathTravel.value = l.pathTravel;
    u.uLoop.value = l.loop && !burst ? 1 : 0; u.uDur.value = dur;
    u.uGravity.value = l.gravity; u.uDrag.value = l.drag; u.uOrbit.value = l.orbit; u.uConverge.value = l.converge;
    u.uTurbAmp.value = l.turbAmp; u.uTurbFreq.value = l.turbFreq; u.uTurbSpeed.value = l.turbSpeed;
    u.uStretch.value = l.stretch; u.uSpin.value = l.spin; u.uRotRand.value = l.rotRand;
    u.uSize.value.set(l.size[0], l.size[1]); u.uOffset.value.set(l.pos[0], l.pos[1], l.pos[2]);
    u.uAxis.value.copy(dir).applyQuaternion(rotQ);
    u.uShape.value = Math.max(0, SPRITES.indexOf(l.sprite)); u.uSoft.value = l.soft; u.uHalo.value = l.halo; u.uDissolve.value = l.dissolve;
    u.uCore.value = l.core; u.uIntensity.value = l.intensity; u.uAdditive.value = l.additive; u.uHueVar.value = l.hueVar;
    u.uFlicker.value = l.flicker; u.uAlpha.value = l.alpha; u.uShade.value = l.shade;
    u.uTex.value = eng.nullTex; u.uFlip.value.set(Math.max(1, Math.round(l.flipCols || 1)), Math.max(1, Math.round(l.flipRows || 1)));
    u.uTexColor.value = l.texColor === false ? 0 : 1; u.uTexLuma.value = l.texLuma ? 1 : 0; u.uFlipFps.value = l.flipFps || 0;
  }
  update(l, time) {
    const t = time - l.start, u = this.mat.uniforms;
    u.uTime.value = t;
    const loop = u.uLoop.value > 0.5;
    const end = (l.emit === 'burst' ? l.burstSpread : l.dur) + l.life[1];
    this.obj.visible = l.visible && (loop || (t >= 0 && t <= end));
  }
  dispose() { this.obj.geometry.dispose(); this.mat.dispose(); this.ramp.dispose(); }
}

/* ───────── RibbonFX (100% VFX.LAB 원본 + modelMatrix 월드 배치) ───────── */
const R_VS = `
attribute float aS; attribute float aSide; attribute float aStrand;
uniform sampler2D uRamp;
uniform float uHead,uTail,uFrom,uTo,uLen,uWidth,uTime,uStrands,uHelixR,uHelixTurns,uHelixSpin,uJitAmp,uJitFreq,uJitRate,uPin,uStrandVar;
uniform int uFace; uniform vec3 uOffset;
varying vec2 vUv; varying float vU; varying float vStrand;
${G_PATH}
float n1(float x){ float i=floor(x),f=fract(x); f=f*f*(3.-2.*f); return mix(fract(sin(i*127.1)*43758.5453),fract(sin((i+1.)*127.1)*43758.5453),f); }
vec3 rpos(float u,float un){
  vec3 P,Tn,Nn; pathAt(u,P,Tn,Nn); vec3 B=normalize(cross(Tn,Nn));
  float env=mix(1.,sin(3.14159*clamp(un,0.,1.)),uPin);
  if(uHelixR>0.){ float ph=aStrand/uStrands*6.28318+un*uHelixTurns*6.28318+uTime*uHelixSpin; P+=(Nn*cos(ph)+B*sin(ph))*uHelixR*env; }
  if(uJitAmp>0.){
    float st=(uJitRate>0. ? floor(uTime*uJitRate) : 0.)*17.3+aStrand*31.7; float x=un*uJitFreq;
    vec2 j=vec2(n1(x+st)+.5*n1(x*2.3+st+5.)+.25*n1(x*5.1+st+9.),n1(x+st+50.)+.5*n1(x*2.3+st+55.)+.25*n1(x*5.1+st+59.))/1.75-.5;
    P+=(Nn*j.x+B*j.y)*2.*uJitAmp*env*(1.+aStrand*.25);
  }
  return P;
}
void main(){
  float hi=min(uHead,uTo), lo=max(max(uHead-uLen,uTail),uFrom);
  vUv=vec2(aS,aSide*.5+.5); vStrand=aStrand; vU=0.;
  if(hi<=lo+1e-5){ gl_Position=vec4(2.,2.,2.,1.); return; }
  float u=mix(hi,lo,aS); float span=max(1e-5,uTo-uFrom); float un=(u-uFrom)/span; vU=un;
  float sg=(uClosed<.5 && u+.004>1.) ? -1. : 1.;
  vec3 P=rpos(u,un); vec3 P2=rpos(u+sg*.004,un+sg*.004/span);
  vec3 Tg=(P2-P)*sg; float tl=length(Tg);
  vec3 Pp,Tp,Np; pathAt(u,Pp,Tp,Np);
  Tg=tl>1e-6 ? Tg/tl : Tp;
  float mScale=length(modelMatrix[0].xyz);
  mat3 mRot=mat3(modelMatrix);
  vec3 wp=(modelMatrix*vec4(P+uOffset,1.)).xyz;
  vec3 wTg=normalize(mRot*Tg);
  vec3 wNp=normalize(mRot*Np);
  vec3 side;
  if(uFace==0) side=cross(wTg,cameraPosition-wp); else if(uFace==1) side=cross(wTg,wNp); else side=wNp-wTg*dot(wNp,wTg);
  float sl=length(side); side=sl>1e-6 ? side/sl : vec3(1.,0.,0.);
  float w=uWidth*mScale*texture2D(uRamp,vec2(aS,.75)).r*(1.-uStrandVar*fract(aStrand*.618+.31));
  wp+=side*aSide*w*.5;
  gl_Position=projectionMatrix*viewMatrix*vec4(wp,1.);
}`;

const R_FS = `
uniform float uEdgePow,uBias,uTailErode,uAnchor;
varying vec2 vUv; varying float vU; varying float vStrand;
${G_SURF}
void main(){
  float y=pow(clamp(vUv.y,0.,1.),exp2(uBias*1.6));
  float across=1.-pow(abs(y*2.-1.),uEdgePow);
  vec2 uv=vec2(mix(vUv.x,vU,uAnchor)+vStrand*.37,vUv.y);
  float dissolve=1.-texture2D(uRamp,vec2(clamp(uT,.01,.99),.75)).g*(1.-uTailErode*vUv.x);
  gl_FragColor=stylize(uv,across,dissolve,vUv.x);
}`;

function ribbonGeometry(T) {
  const g = new T.InstancedBufferGeometry(), nV = (R_SEG + 1) * 2;
  const s = new Float32Array(nV), side = new Float32Array(nV), idx = [];
  for (let i = 0; i <= R_SEG; i++) { s[i * 2] = s[i * 2 + 1] = i / R_SEG; side[i * 2] = -1; side[i * 2 + 1] = 1; }
  for (let i = 0; i < R_SEG; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  g.setAttribute('position', new T.BufferAttribute(new Float32Array(nV * 3), 3));
  g.setAttribute('aS', new T.BufferAttribute(s, 1));
  g.setAttribute('aSide', new T.BufferAttribute(side, 1));
  const st = new Float32Array(R_MAXSTRANDS);
  for (let i = 0; i < R_MAXSTRANDS; i++) st[i] = i;
  g.setAttribute('aStrand', new T.InstancedBufferAttribute(st, 1));
  g.setIndex(idx);
  return g;
}

export class RibbonFX {
  constructor(eng) {
    const T = eng.T;
    this.eng = eng;
    this.T = T;
    this.ramp = makeRamp(T);
    const u = surfUniforms(T, eng.nullTex);
    u.uRamp.value = this.ramp;
    Object.assign(u, {
      uPathTex: { value: eng.nullPath.tex }, uClosed: { value: 0 }, uHead: { value: 0 }, uTail: { value: 0 }, uFrom: { value: 0 }, uTo: { value: 1 },
      uLen: { value: 1 }, uWidth: { value: 0.3 }, uStrands: { value: 1 }, uHelixR: { value: 0 }, uHelixTurns: { value: 0 }, uHelixSpin: { value: 0 },
      uJitAmp: { value: 0 }, uJitFreq: { value: 6 }, uJitRate: { value: 0 }, uPin: { value: 0 }, uStrandVar: { value: 0 }, uFace: { value: 0 },
      uOffset: { value: new T.Vector3() }, uEdgePow: { value: 2 }, uBias: { value: 0 }, uTailErode: { value: 0 }, uAnchor: { value: 0 }
    });
    this.mat = fxMaterial(T, { vertexShader: R_VS, fragmentShader: R_FS, uniforms: u });
    this.obj = new T.Mesh(ribbonGeometry(T), this.mat);
    this.obj.frustumCulled = false;
    this.obj.renderOrder = 6;
    this.has = false;
  }
  sync(l, paths) {
    const pd = l.pathId ? paths.get(l.pathId) : null, u = this.mat.uniforms;
    this.has = !!pd;
    bakeRamp(this.ramp, l);
    applySurf(u, l, false, this.eng);
    u.uPathTex.value = (pd || this.eng.nullPath).tex;
    u.uClosed.value = pd && pd.closed ? 1 : 0;
    u.uFrom.value = Math.min(l.pathFrom, l.pathTo);
    u.uTo.value = Math.max(l.pathFrom, l.pathTo);
    u.uLen.value = l.len;
    u.uWidth.value = l.width;
    const n = clamp(Math.round(l.strands), 1, R_MAXSTRANDS);
    u.uStrands.value = n;
    this.obj.geometry.instanceCount = n;
    u.uHelixR.value = l.helixR; u.uHelixTurns.value = l.helixTurns; u.uHelixSpin.value = l.helixSpin;
    u.uJitAmp.value = l.jitAmp; u.uJitFreq.value = l.jitFreq; u.uJitRate.value = l.jitRate;
    u.uPin.value = l.pin; u.uStrandVar.value = l.strandVar;
    u.uFace.value = Math.max(0, FACES.indexOf(l.face));
    u.uOffset.value.set(l.pos[0], l.pos[1], l.pos[2]);
    u.uEdgePow.value = Math.max(0.2, l.edgePow);
    u.uBias.value = l.bias; u.uTailErode.value = l.tailErode;
    u.uAnchor.value = l.anchor ? 1 : 0;
  }
  update(l, time) {
    const t = time - l.start, u = this.mat.uniforms, tn = clamp(t / Math.max(1e-4, l.dur), 0, 1);
    this.obj.visible = l.visible && this.has && t >= 0 && t <= l.dur;
    if (!this.obj.visible) return;
    u.uTime.value = t; u.uT.value = tn;
    const from = u.uFrom.value, to = u.uTo.value;
    if (l.mode === 'full') {
      u.uHead.value = to; u.uTail.value = from; u.uLen.value = 1e3;
    } else {
      const tr = Math.max(0.01, l.travel);
      u.uHead.value = lerp(from, to, ease(l.pathEase, tn / tr));
      u.uTail.value = l.tailDelay >= 1 ? from : lerp(from, to, ease(l.pathEase, (tn - l.tailDelay) / tr));
      u.uLen.value = l.len;
    }
  }
  dispose() { this.obj.geometry.dispose(); this.mat.dispose(); this.ramp.dispose(); }
}

/* ───────── MeshFX (100% VFX.LAB 원본) ───────── */
const M_VS = `
uniform float uTwist,uWobble,uWobTile,uWobSpeed,uWobPer,uTimeV;
varying vec2 vUv; varying vec3 vN; varying vec3 vV;
${G_NOISE}
void main(){
  vec3 p=position; vec3 n=normal;
  if(uWobble>0.){ float w=fbmP(vec2(uv.x*uWobPer,uv.y*uWobTile-uTimeV*uWobSpeed),uWobPer); p+=n*(w-.5)*2.*uWobble; }
  if(uTwist!=0.){ float a=uTwist*uv.y; float c=cos(a),s=sin(a); mat2 m=mat2(c,-s,s,c); p.xz=m*p.xz; n.xz=m*n.xz; }
  vec4 mv=modelViewMatrix*vec4(p,1.); vN=normalize(normalMatrix*n); vV=-mv.xyz; vUv=uv;
  gl_Position=projectionMatrix*mv;
}`;

const M_FS = `
uniform float uFadeV0,uFadeV1,uFresnel,uFresPow;
varying vec2 vUv; varying vec3 vN; varying vec3 vV;
${G_SURF}
void main(){
  float m=1.;
  if(uFadeV0>0.) m*=smoothstep(0.,uFadeV0,vUv.y);
  if(uFadeV1>0.) m*=smoothstep(0.,uFadeV1,1.-vUv.y);
  if(uFresnel!=0.){ float f=pow(clamp(1.-abs(dot(normalize(vN),normalize(vV))),0.,1.),uFresPow); m*=uFresnel>0. ? mix(1.,f,uFresnel) : mix(1.,1.-f,-uFresnel); }
  float dissolve=1.-texture2D(uRamp,vec2(clamp(uT,.01,.99),.75)).g;
  gl_FragColor=stylize(vUv,m,dissolve,uT);
}`;

function surfGeo(T, fn, su, sv) {
  const pos = [], nor = [], uv = [], idx = [], e = 1e-3;
  const a = new T.Vector3(), b = new T.Vector3(), n = new T.Vector3(), p = new T.Vector3();
  const F = (u, v, o) => { const r = fn(u, v); return o.set(r[0], r[1], r[2]); };
  for (let j = 0; j <= sv; j++) {
    for (let i = 0; i <= su; i++) {
      const u = i / su, v = j / sv, v0 = Math.max(0, v - e), v1 = Math.min(1, v + e);
      F(u, v, p);
      F(u + e, v, a).sub(F(u - e, v, n));
      F(u, v1, b).sub(F(u, v0, n));
      n.crossVectors(a, b);
      if (n.lengthSq() < 1e-14) { n.copy(p); if (n.lengthSq() < 1e-10) n.set(0, 1, 0); }
      n.normalize();
      pos.push(p.x, p.y, p.z); nor.push(n.x, n.y, n.z); uv.push(u, v);
    }
  }
  for (let j = 0; j < sv; j++) {
    for (let i = 0; i < su; i++) {
      const k = j * (su + 1) + i;
      idx.push(k, k + 1, k + su + 1, k + 1, k + su + 2, k + su + 1);
    }
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new T.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

function spikesGeo(T, count, inner, seed, flat) {
  const R = rng(seed * 31 + 7), pos = [], nor = [], uv = [];
  const d = new T.Vector3(), s1 = new T.Vector3(), s2 = new T.Vector3(), up = new T.Vector3();
  for (let k = 0; k < count; k++) {
    if (flat) { const a = (k + R() * 0.8) / count * 6.2832; d.set(Math.cos(a), 0, Math.sin(a)); }
    else { const z = R() * 2 - 1, ph = R() * 6.2832, s = Math.sqrt(1 - z * z); d.set(s * Math.cos(ph), z, s * Math.sin(ph)); }
    const len = lerp(0.45, 1, R()), w = lerp(0.02, 0.07, R()), ux = R();
    up.set(0, 1, 0); if (Math.abs(d.y) > 0.9) up.set(1, 0, 0);
    s1.crossVectors(d, up).normalize(); s2.crossVectors(d, s1).normalize();
    const axes = flat ? [s1, new T.Vector3(0, 1, 0)] : [s1, s2];
    for (let ai = 0; ai < axes.length; ai++) {
      const s = axes[ai];
      const bx = d.x * inner, by = d.y * inner, bz = d.z * inner, tl = inner + len * (1 - inner);
      pos.push(bx - s.x * w, by - s.y * w, bz - s.z * w, bx + s.x * w, by + s.y * w, bz + s.z * w, d.x * tl, d.y * tl, d.z * tl);
      for (let q = 0; q < 3; q++) nor.push(d.x, d.y, d.z);
      uv.push(ux, 0, ux, 0, ux, 1);
    }
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new T.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  return g;
}

function primGeometry(T, l) {
  const inner = clamp(l.inner, 0, 0.99), tp = l.taper;
  switch (l.prim) {
    case 'disc': return surfGeo(T, (u, v) => [Math.cos(u * TAU) * v, 0, Math.sin(u * TAU) * v], 72, 18);
    case 'cylinder': return surfGeo(T, (u, v) => { const r = lerp(1, tp, v); return [Math.cos(u * TAU) * r, v, Math.sin(u * TAU) * r]; }, 72, 32);
    case 'sphere': return surfGeo(T, (u, v) => { const s = Math.sin(v * Math.PI); return [Math.cos(u * TAU) * s, -Math.cos(v * Math.PI), Math.sin(u * TAU) * s]; }, 56, 32);
    case 'dome': return surfGeo(T, (u, v) => { const c = Math.cos(v * Math.PI / 2); return [Math.cos(u * TAU) * c, Math.sin(v * Math.PI / 2), Math.sin(u * TAU) * c]; }, 56, 22);
    case 'torus': { const tr = Math.max(0.01, inner * 0.5); return surfGeo(T, (u, v) => { const r = 1 + tr * Math.cos(v * TAU); return [Math.cos(u * TAU) * r, tr * Math.sin(v * TAU), Math.sin(u * TAU) * r]; }, 84, 16); }
    case 'plane': return surfGeo(T, (u, v) => [u * 2 - 1, 0, v * 2 - 1], 18, 18);
    case 'spikes': return spikesGeo(T, clamp(Math.round(l.spikes), 3, 400), inner * 0.9, l.seed | 0, false);
    case 'burst': return spikesGeo(T, clamp(Math.round(l.spikes), 3, 400), inner * 0.9, l.seed | 0, true);
    default: return surfGeo(T, (u, v) => { const r = lerp(inner, 1, v); return [Math.cos(u * TAU) * r, 0, Math.sin(u * TAU) * r]; }, 88, 10);
  }
}

export class MeshFX {
  constructor(eng) {
    const T = eng.T;
    this.eng = eng;
    this.T = T;
    this.ramp = makeRamp(T);
    this.key = '';
    const u = surfUniforms(T, eng.nullTex);
    u.uRamp.value = this.ramp;
    Object.assign(u, {
      uTwist: { value: 0 }, uWobble: { value: 0 }, uWobTile: { value: 2 }, uWobSpeed: { value: 1 }, uWobPer: { value: 4 }, uTimeV: { value: 0 },
      uFadeV0: { value: 0 }, uFadeV1: { value: 0 }, uFresnel: { value: 0 }, uFresPow: { value: 2 }
    });
    this.mat = fxMaterial(T, { vertexShader: M_VS, fragmentShader: M_FS, uniforms: u });
    this.obj = new T.Mesh(new T.BufferGeometry(), this.mat);
    this.obj.frustumCulled = false;
    this.obj.renderOrder = 6;
    this.P = new T.Vector3();
    this.Tn = new T.Vector3();
    this.q = new T.Quaternion();
    this.q2 = new T.Quaternion();
    this.qInv = new T.Quaternion();
    this.eu = new T.Euler();
  }
  sync(l) {
    const key = [l.prim, l.inner, l.taper, l.spikes, l.seed].join('|');
    if (key !== this.key) {
      let geo = this.eng.geoCache.get(key);
      if (!geo) {
        geo = primGeometry(this.T, l);
        this.eng.geoCache.set(key, geo);
      }
      this.obj.geometry = geo;
      this.key = key;
    }
    const u = this.mat.uniforms;
    bakeRamp(this.ramp, l);
    applySurf(u, l, !!WRAPPED[l.prim], this.eng);
    u.uTwist.value = l.twist; u.uWobble.value = l.wobble; u.uWobTile.value = l.wobTile; u.uWobSpeed.value = l.wobSpeed;
    u.uWobPer.value = Math.max(1, Math.round(l.wobTile));
    u.uFadeV0.value = l.fadeV0; u.uFadeV1.value = l.fadeV1; u.uFresnel.value = l.fresnel; u.uFresPow.value = l.fresPow;
  }
  update(l, time, paths, camera, parentQuat) {
    const t = time - l.start, u = this.mat.uniforms, tn = clamp(t / Math.max(1e-4, l.dur), 0, 1);
    this.obj.visible = l.visible && t >= 0 && t <= l.dur;
    if (!this.obj.visible) return;
    u.uTime.value = t; u.uTimeV.value = t; u.uT.value = tn;
    const pd = l.pathId ? paths.get(l.pathId) : null, o = this.obj;
    this.q.set(0, 0, 0, 1);
    o.position.set(l.pos[0], l.pos[1], l.pos[2]);
    if (pd) {
      pd.sample(lerp(l.pathFrom, l.pathTo, ease(l.pathEase, tn)), this.P, this.Tn);
      o.position.add(this.P);
      if (l.alignPath) this.q.setFromUnitVectors(this.eng.UP, this.Tn);
    }
    if (l.facing === 'camera' && camera) {
      if (parentQuat) {
        this.qInv.copy(parentQuat).invert();
        this.q.copy(this.qInv).multiply(camera.quaternion).multiply(this.eng.QX90);
      } else {
        this.q.copy(camera.quaternion).multiply(this.eng.QX90);
      }
    }
    const D = Math.PI / 180;
    this.q2.setFromEuler(this.eu.set(l.rot[0] * D, l.rot[1] * D, l.rot[2] * D));
    this.q.multiply(this.q2);
    this.q2.setFromAxisAngle(this.eng.UP, l.spin * D * t);
    this.q.multiply(this.q2);
    o.quaternion.copy(this.q);
    const s = Math.max(1e-4, evalCurve(l.sizeCurve, tn));
    o.scale.set(l.size[0] * s, l.size[1] * s, l.size[2] * s);
  }
  dispose() { this.mat.dispose(); this.ramp.dispose(); }
}

/* ───────── Solid Core Occluder (Black Hole Event Horizon 등) ───────── */
export class CoreSphereFX {
  constructor(eng) {
    const T = eng.T;
    this.eng = eng;
    const key = 'core_sphere';
    let geo = eng.geoCache.get(key);
    if (!geo) {
      geo = new T.SphereGeometry(0.5, 24, 18);
      geo.translate(0, 0.5, 0);
      eng.geoCache.set(key, geo);
    }
    this.mat = new T.MeshBasicMaterial({ color: 0x050308, depthWrite: true, depthTest: true });
    this.obj = new T.Mesh(geo, this.mat);
    this.obj.frustumCulled = false;
    this.obj.renderOrder = 5;
  }
  sync() {}
  update(l, time) {
    const t = time - l.start;
    const on = l.visible && (l.always || (t >= 0 && t <= l.dur));
    this.obj.visible = on;
    if (!on) return;
    const tn = clamp(t / Math.max(1e-4, l.dur), 0, 1);
    const s = Math.max(1e-4, evalCurve(l.sizeCurve, tn));
    this.obj.position.set(l.pos[0], l.pos[1], l.pos[2]);
    this.obj.scale.set(l.size[0] * s, l.size[1] * s, l.size[2] * s);
  }
  dispose() { this.mat.dispose(); }
}

/* ───────── Shared Engine Context ───────── */
export class VfxLabSharedContext {
  constructor(T, opts) {
    this.T = T;
    this.quality = (opts && opts.quality) || 'high';
    this.UP = new T.Vector3(0, 1, 0);
    this.QX90 = new T.Quaternion().setFromAxisAngle(new T.Vector3(1, 0, 0), Math.PI / 2);
    this.geoCache = new Map();
    this.nullPath = new PathData(T);
    this.nullPath.update({ points: [[0, 0, 0], [0, 1, 0]], closed: false });
    this.nullTex = new T.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1, T.RGBAFormat, T.UnsignedByteType);
    this.nullTex.needsUpdate = true;
  }
}

/* ───────── Multi-Layer Preset Instance (Zero-GC 재사용 슬롯) ───────── */
export class VfxLabInstance {
  constructor(eng, presetProject) {
    const T = eng.T;
    this.eng = eng;
    this.preset = presetProject;
    this.duration = presetProject.duration || 2.0;
    this.group = new T.Group();
    this.group.visible = false;
    this.paths = new Map();
    for (let i = 0; i < presetProject.paths.length; i++) {
      const pDef = presetProject.paths[i];
      const pd = new PathData(T);
      pd.update(pDef);
      this.paths.set(pDef.id, pd);
    }
    this.entries = [];
    for (let i = 0; i < presetProject.layers.length; i++) {
      const l = presetProject.layers[i];
      let fx = null;
      if (l.type === 'particles') fx = new ParticleFX(eng);
      else if (l.type === 'ribbon') fx = new RibbonFX(eng);
      else if (l.type === 'mesh') fx = new MeshFX(eng);
      else if (l.type === 'occluder' && l.shape === 'sphere') fx = new CoreSphereFX(eng);
      if (!fx) continue;
      fx.sync(l, this.paths);
      this.group.add(fx.obj);
      this.entries.push({ layer: l, fx });
    }
    this.active = false;
    this.t = 0;
    this.timeScale = 1.0;
    this.maxTime = this.duration;
  }
  play(x, y, z, scale, rotY, speedScale, noDisc) {
    this.noDisc = !!noDisc;
    this.active = true;
    this.t = 0;
    this.timeScale = speedScale || 1.0;
    this.group.position.set(x, y, z);
    this.group.rotation.set(0, rotY || 0, 0);
    const sc = scale || 1.0;
    this.group.scale.set(sc, sc, sc);
    this.group.visible = true;
  }
  step(dt, camera) {
    if (!this.active) return;
    this.t += dt * this.timeScale;
    if (this.t >= this.maxTime) {
      this.active = false;
      this.group.visible = false;
      return;
    }
    const pq = this.group.quaternion;
    for (let i = 0; i < this.entries.length; i++) {
      const e = this.entries[i];
      // Combat supplies its own ground telegraph; keep airborne impact layers.
      if (this.noDisc && e.layer.type === 'mesh' && e.layer.prim === 'disc') {
        e.fx.obj.visible = false;
        continue;
      }
      e.fx.update(e.layer, this.t, this.paths, camera, pq);
    }
  }
}
