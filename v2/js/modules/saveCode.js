/* v2/js/modules/saveCode.js — 세이브 백업 코드 인코딩/디코딩 (FNV-1a 체크섬 + 구형 Base64 하위호환) */

const PREFIX = 'SIMAN1:';

function fnv1aHex(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}

function utf8ToBase64Url(str) {
  const bytes = new TextEncoder().encode(str);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToUtf8(b64u) {
  const b64 = b64u.replace(/-/g, '+').replace(/_/g, '/');
  const pad = b64.length % 4 ? '='.repeat(4 - (b64.length % 4)) : '';
  const bin = atob(b64 + pad);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}

/** 세이브 객체를 체크섬 포함 백업 코드(`SIMAN1:<chk8>:<b64url>`)로 인코딩 */
export function encodeSaveCode(saveObj) {
  const json = JSON.stringify(saveObj);
  const payload = utf8ToBase64Url(json);
  return PREFIX + fnv1aHex(payload) + ':' + payload;
}

/** 체크섬 검증 포함 디코딩 (구형 raw Base64 코드도 하위 호환 복원) */
export function decodeSaveCode(rawInput) {
  const trimmed = String(rawInput || '').trim();
  if (!trimmed) return { ok: false, error: 'empty' };
  let jsonStr = '';
  try {
    if (trimmed.startsWith(PREFIX)) {
      const rest = trimmed.slice(PREFIX.length);
      const sep = rest.indexOf(':');
      if (sep !== 8) return { ok: false, error: 'format' };
      const chk = rest.slice(0, 8).toLowerCase();
      const payload = rest.slice(9);
      if (fnv1aHex(payload) !== chk) return { ok: false, error: 'checksum' };
      jsonStr = base64UrlToUtf8(payload);
    } else {
      jsonStr = base64UrlToUtf8(trimmed);
    }
    const parsed = JSON.parse(jsonStr);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed) || typeof parsed.coins !== 'number') {
      return { ok: false, error: 'schema' };
    }
    return { ok: true, data: parsed };
  } catch (e) {
    return { ok: false, error: 'parse' };
  }
}
