/* v642: 혈석 균열 emissiveMap(최대 ~0.5, 가늘고 어두움)을 고대비 심홍 혈맥 마스크로 증폭 */
let _veinTex = null;
export function boostVeinMap(THREE, tex) {
  if (_veinTex) return _veinTex;
  if (!tex || !tex.image || typeof document === 'undefined') return null;
  try {
    const img = tex.image;
    const w = img.width || 1024, h = img.height || 1024;
    const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
    const cx = cv.getContext('2d', { willReadFrequently: true });
    cx.drawImage(img, 0, 0, w, h);
    /* 인게임 거리(수십 px)에서도 혈맥이 읽히도록 균열선을 1px 팽창 */
    cx.globalCompositeOperation = 'lighten';
    const src = document.createElement('canvas'); src.width = w; src.height = h;
    src.getContext('2d').drawImage(cv, 0, 0);
    for (const [ox, oy] of [[2, 0], [-2, 0], [0, 2], [0, -2], [1, 1], [-1, -1], [1, -1], [-1, 1]]) cx.drawImage(src, ox, oy);
    cx.globalCompositeOperation = 'source-over';
    const id = cx.getImageData(0, 0, w, h); const d = id.data;
    for (let i = 0; i < d.length; i += 4) {
      const v = Math.max(d[i], d[i + 1] * 2.2, d[i + 2] * 2.0) / 255;
      const k = Math.pow(Math.min(1, v / 0.42), 0.6);
      d[i] = Math.round(255 * k); d[i + 1] = Math.round(70 * k * k); d[i + 2] = Math.round(52 * k * k); d[i + 3] = 255;
    }
    cx.putImageData(id, 0, 0);
    const t = new THREE.CanvasTexture(cv);
    t.colorSpace = tex.colorSpace; t.flipY = tex.flipY; t.wrapS = tex.wrapS; t.wrapT = tex.wrapT;
    t.channel = tex.channel || 0;
    t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; t.anisotropy = 4; /* 축소 시 밉맵 평균으로 혈맥이 몸체에 번지는 것 방지 */
    t.needsUpdate = true;
    _veinTex = t;
    return t;
  } catch (_) { return null; }
}
