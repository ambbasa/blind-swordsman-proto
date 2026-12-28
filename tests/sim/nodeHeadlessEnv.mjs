const noop = () => {};
function el() {
  const e = { style: { setProperty: noop, removeProperty: noop, getPropertyValue: () => '' }, classList: { add: noop, remove: noop, toggle: noop, contains: () => false }, children: [], dataset: {},
    addEventListener: noop, removeEventListener: noop, appendChild: (c) => c, removeChild: noop, remove: noop, setAttribute: noop, getAttribute: () => null,
    querySelector: () => null, querySelectorAll: () => [], getBoundingClientRect: () => ({ left: 0, top: 0, width: 390, height: 844 }),
    width: 390, height: 844, clientWidth: 390, clientHeight: 844, textContent: '', innerHTML: '', focus: noop, click: noop,
    getContext: (kind) => String(kind).includes('webgl') ? glStub(e) : new Proxy({}, { get: (t, k) => (k === 'createLinearGradient' || k === 'createRadialGradient') ? () => ({ addColorStop() {} }) : ((k === 'getImageData' || k === 'createImageData') ? ((a, b) => { const w = typeof a === 'number' ? a : 4, h = typeof b === 'number' ? b : 4; return { width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }; }) : (k === 'canvas' ? e : (k === 'measureText' ? (t) => ({ width: String(t).length * 8 }) : () => undefined))) }) };
  return e;
}
globalThis.window = globalThis;
globalThis.document = { querySelector: () => null, querySelectorAll: () => [], getElementById: () => el(), addEventListener: noop, removeEventListener: noop, createElement: () => el(), createElementNS: (ns, tag) => tag === 'img' ? imgEl() : el(), body: el(), documentElement: el(), head: el(), hidden: false };
const V2ROOT = new URL('../../v2/', import.meta.url).pathname;
const store = new Map();
globalThis.localStorage = { getItem: (k) => store.has(k) ? store.get(k) : null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k), clear: () => store.clear() };
globalThis.location = { search: '?qa=1', hostname: 'localhost', href: 'http://localhost/v2/index.html?qa=1', protocol: 'http:' };
try { Object.defineProperty(globalThis, 'navigator', { value: { userAgent: 'node', maxTouchPoints: 1 }, configurable: true }); } catch (e) {}
globalThis.requestAnimationFrame = () => 0; globalThis.cancelAnimationFrame = noop;
globalThis.addEventListener = noop; globalThis.removeEventListener = noop;
globalThis.innerWidth = 390; globalThis.innerHeight = 844; globalThis.devicePixelRatio = 2;
globalThis.matchMedia = () => ({ matches: false, addEventListener: noop, addListener: noop });
globalThis.Image = class { constructor() { this.width = 4; this.height = 4; this.naturalWidth = 4; this.naturalHeight = 4; this.complete = true; } set src(v) { this._src = v; setTimeout(() => { if (this.onload) this.onload({ target: this }); else if (this.onerror) this.onerror(new Error('no image')); }, 0); } get src() { return this._src; } };

import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
globalThis.fetch = async (u) => { if (process.env.V649_FETCH === '1') console.error('FETCH', String(u && u.url || u));
  let p = String(u && u.url || u);
  if (p.startsWith('file:')) p = fileURLToPath(p);
  else if (p.startsWith('http')) p = V2ROOT + p.replace(/^https?:\/\/[^/]+\//, '').replace(/^v2\//, '');
  else p = V2ROOT + p.replace(/^\.\//, '').replace(/^\//, '');
  try { const buf = await readFile(p); return { ok: true, status: 200, json: async () => JSON.parse(buf.toString()), text: async () => buf.toString(), arrayBuffer: async () => buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), blob: async () => new Blob([buf]) }; }
  catch (e) { return { ok: false, status: 404, json: async () => { throw e; }, text: async () => '' }; }
};


function glStub(canvas) {
  const consts = {};
  const base = {
    canvas, drawingBufferWidth: 390, drawingBufferHeight: 844,
    getExtension: () => null, getSupportedExtensions: () => [],
    getShaderSource: () => 'precision highp float;\n#define SHADER_NAME x\nvoid main(){}', getParameter: (p) => { if (p === 0x1F00) return 'WebKit'; if (p === 0x1F01) return 'WebKit WebGL'; if (p === 0x1F02) return 'WebGL 1.0'; if (p === 0x1F02 || p === 0x1F01 || p === 0x1F00) return 'stub'; if (p === 0x0D33) return 4096; if (p === 0x8869) return 16; if (p === 0x8B4D) return 16; if (p === 0x8B4C) return 16; if (p === 0x8872) return 16; if (p === 0x84E8) return 4096; if (p === 0x851C) return 4096; return 0; },
    getShaderPrecisionFormat: () => ({ rangeMin: 127, rangeMax: 127, precision: 23 }),
    getContextAttributes: () => ({ alpha: false, antialias: true, depth: true, stencil: false }),
    createShader: () => ({}), createProgram: () => ({}), createBuffer: () => ({}), createTexture: () => ({}), createFramebuffer: () => ({}), createRenderbuffer: () => ({}), createVertexArray: () => ({}),
    getShaderParameter: () => true, getProgramParameter: () => true, getShaderInfoLog: () => '', getProgramInfoLog: () => '',
    getUniformLocation: () => ({}), getAttribLocation: () => 0, getActiveUniform: () => ({ name: 'u', size: 1, type: 0x1406 }), getActiveAttrib: () => ({ name: 'a', size: 1, type: 0x1406 }),
    checkFramebufferStatus: () => 0x8CD5, isContextLost: () => false,
  };
  return new Proxy(base, { get(t, k) { if (k in t) return t[k]; if (typeof k === 'symbol') return undefined; if (typeof k === 'string' && /^[A-Z][A-Z0-9_]*$/.test(k)) return GLC[k] != null ? GLC[k] : 0; return () => undefined; } });
}

globalThis.$ = undefined;

const GLC = { VERSION: 0x1F02, VENDOR: 0x1F00, RENDERER: 0x1F01, MAX_TEXTURE_SIZE: 0x0D33, MAX_COMBINED_TEXTURE_IMAGE_UNITS: 0x8B4D, MAX_VERTEX_TEXTURE_IMAGE_UNITS: 0x8B4C, MAX_TEXTURE_IMAGE_UNITS: 0x8872, MAX_CUBE_MAP_TEXTURE_SIZE: 0x851C, MAX_VERTEX_ATTRIBS: 0x8869, MAX_VARYING_VECTORS: 0x8DFC, MAX_VERTEX_UNIFORM_VECTORS: 0x8DFB, MAX_FRAGMENT_UNIFORM_VECTORS: 0x8DFD, SHADING_LANGUAGE_VERSION: 0x8B8C, FRAMEBUFFER_COMPLETE: 0x8CD5 };

function imgEl() {
  const ls = {};
  const im = { width: 4, height: 4, naturalWidth: 4, naturalHeight: 4, complete: false, style: {},
    addEventListener: (t, f) => { (ls[t] = ls[t] || []).push(f); },
    removeEventListener: (t, f) => { ls[t] = (ls[t] || []).filter(x => x !== f); },
    remove: () => {} };
  Object.defineProperty(im, 'src', { set(v) { im._src = v; setTimeout(() => { im.complete = true; (ls.load || []).slice().forEach(f => f.call(im, { target: im })); if (im.onload) im.onload({ target: im }); }, 0); }, get() { return im._src; } });
  return im;
}
