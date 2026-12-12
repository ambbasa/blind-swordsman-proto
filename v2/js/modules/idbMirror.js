/* v2/js/modules/idbMirror.js — IndexedDB 자동 미러 백업·복구 (Safari ITP / localStorage 유실 방어) */

const DB_NAME = 'siman_save_mirror_v1';
const STORE_NAME = 'saves';
const DB_VERSION = 1;

let _dbPromise = null;

function openMirrorDb() {
  if (_dbPromise) return _dbPromise;
  if (typeof indexedDB === 'undefined' || !indexedDB || typeof indexedDB.open !== 'function') {
    return Promise.resolve(null);
  }
  _dbPromise = new Promise(function (resolve) {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = function () {
        try {
          const db = req.result;
          if (db && !db.objectStoreNames.contains(STORE_NAME)) {
            db.createObjectStore(STORE_NAME, { keyPath: 'key' });
          }
        } catch (e) { /* non-fatal */ }
      };
      req.onsuccess = function () { resolve(req.result || null); };
      req.onerror = function () { _dbPromise = null; resolve(null); };
      req.onblocked = function () { resolve(null); };
    } catch (e) {
      _dbPromise = null;
      resolve(null);
    }
  });
  return _dbPromise;
}

/** 비동기 IndexedDB 미러 쓰기 (메인 스레드 차단 없음, 실패 시 무음 무시) */
export function idbWriteSave(key, rawJson) {
  if (!key || typeof rawJson !== 'string' || !rawJson) return Promise.resolve(false);
  return openMirrorDb().then(function (db) {
    if (!db) return false;
    return new Promise(function (resolve) {
      try {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).put({ key: String(key), raw: rawJson, savedAt: Date.now() });
        tx.oncomplete = function () { resolve(true); };
        tx.onerror = function () { resolve(false); };
        tx.onabort = function () { resolve(false); };
      } catch (e) {
        resolve(false);
      }
    });
  });
}

/** 비동기 IndexedDB 미러 읽기 */
export function idbReadSave(key) {
  if (!key) return Promise.resolve(null);
  return openMirrorDb().then(function (db) {
    if (!db) return null;
    return new Promise(function (resolve) {
      try {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const req = tx.objectStore(STORE_NAME).get(String(key));
        req.onsuccess = function () {
          const rec = req.result;
          resolve(rec && typeof rec.raw === 'string' ? rec.raw : null);
        };
        req.onerror = function () { resolve(null); };
      } catch (e) {
        resolve(null);
      }
    });
  });
}

/** 비동기 IndexedDB 미러 삭제 (QA 초기화용) */
export function idbDeleteSave(key) {
  if (!key) return Promise.resolve(false);
  return openMirrorDb().then(function (db) {
    if (!db) return false;
    return new Promise(function (resolve) {
      try {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).delete(String(key));
        tx.oncomplete = function () { resolve(true); };
        tx.onerror = function () { resolve(false); };
      } catch (e) {
        resolve(false);
      }
    });
  });
}

function parseSaveSafe(raw) {
  if (typeof raw !== 'string' || !raw) return null;
  try {
    const o = JSON.parse(raw);
    return (o && typeof o === 'object' && !Array.isArray(o)) ? o : null;
  } catch (e) {
    return null;
  }
}

function saveProgressScore(o) {
  if (!o || typeof o !== 'object') return 0;
  let starSum = 0;
  if (o.stars && typeof o.stars === 'object') {
    for (const k in o.stars) starSum += Math.max(0, Number(o.stars[k]) || 0);
  }
  return (Math.max(1, Number(o.stage) || 1) - 1) * 100
    + starSum * 25
    + Math.max(0, Number(o.runs) || 0) * 5
    + (Number(o.coins) > 0 ? 1 : 0);
}

/**
 * localStorage 값이 비어 있거나 손상된 경우, 또는 초기화된 빈 세이브보다
 * IndexedDB 미러에 실제 진행도가 있을 때 복구 대상을 판정한다.
 */
export function pickRecoveredSave(localRaw, idbRaw) {
  const idbObj = parseSaveSafe(idbRaw);
  if (!idbObj) return null;
  const localObj = parseSaveSafe(localRaw);
  if (!localObj) return idbObj;
  if (saveProgressScore(localObj) === 0 && saveProgressScore(idbObj) > 0) {
    return idbObj;
  }
  return null;
}
