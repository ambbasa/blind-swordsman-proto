/* v0.29 §13 데이터 기록 — 기기 안에만 쌓고, 사용자가 내보낼 때만 파일로 나간다.
   상용 튜닝은 숫자 없이는 불가능하다. 서버가 없으므로 우선 '기기 저장 + 수동 내보내기'만 한다.

   이벤트: stage_start · stage_end · death · stroke · card_pick · boss_pattern · parry · fps
   저장: localStorage 한 칸(최근 2,000개). 개인정보는 담지 않는다(장·시각·수치만).
   설정에서 켠 경우에만 기록한다. 자동 전송은 없으며, 파일 내보내기는
          사용자가 직접 누를 때만 일어난다. */
export function createTelemetry(opts) {
  opts = opts || {};
  const KEY = opts.key || 'gesture-proto.v2.telemetry';
  const OPT_KEY = KEY + '.optin';
  const MAX = opts.max || 2000;
  const VERSION = opts.version || '0.29';
  let events = [];
  let optIn = false;
  let dirty = 0;

  function load() {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) {
        const o = JSON.parse(raw);
        if (o && Array.isArray(o.e)) events = o.e.slice(-MAX);
      }
      optIn = localStorage.getItem(OPT_KEY) === '1';
    } catch (e) { events = []; }
  }
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify({ v: VERSION, e: events.slice(-MAX) })); dirty = 0; } catch (e) { /* non-fatal fallback */ }
  }
  let _saveTimer = 0;
  function scheduleSave() {
    if (_saveTimer) return;
    const run = function () { _saveTimer = 0; if (dirty > 0) save(); };
    if (typeof requestIdleCallback === 'function') {
      _saveTimer = requestIdleCallback(run, { timeout: 5000 });
    } else {
      _saveTimer = setTimeout(run, 4000);
    }
  }
  function event(name, data) {
    if (!optIn) return;
    events.push({ t: Date.now(), n: name, d: data || null });
    if (events.length > MAX) events.splice(0, events.length - MAX);
    /* v2.21: 전투 중 동기 localStorage.setItem(2000건 JSON 직렬화) 끊김 차단 — 유휴 시 지연 저장 */
    if (++dirty >= 60) scheduleSave();
  }
  function all() { return events.slice(); }
  function clear() { events = []; save(); }
  function setOptIn(v) { optIn = !!v; try { localStorage.setItem(OPT_KEY, optIn ? '1' : '0'); } catch (e) { /* non-fatal fallback */ } return optIn; }
  function stats() {
    const by = {};
    events.forEach(function (e) { by[e.n] = (by[e.n] || 0) + 1; });
    return { total: events.length, by: by, optIn: optIn, version: VERSION };
  }
  function exportJSON(nowIso) {
    return JSON.stringify({
      app: '심안', version: VERSION, exportedAt: nowIso || new Date().toISOString(),
      note: '기기에서 쌓인 기록. 개인정보 없음.', events: events
    }, null, 1);
  }
  function download(name) {
    try {
      const blob = new Blob([exportJSON()], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = name || ('siman-telemetry-' + new Date().toISOString().slice(0, 10) + '.json');
      document.body.appendChild(a); a.click();
      setTimeout(function () { URL.revokeObjectURL(url); a.remove(); }, 500);
      return true;
    } catch (e) { return false; }
  }
  const runtimeErrors = [];
  function recordError(kind, msg) {
    const clean = String(msg || 'unknown').slice(0, 180);
    runtimeErrors.push({ t: Date.now(), k: String(kind || 'error'), m: clean });
    if (runtimeErrors.length > 20) runtimeErrors.shift();
    if (optIn) event('runtime_error', { k: String(kind || 'error'), m: clean });
  }
  if (typeof window !== 'undefined' && !window.__simanErrGuardBound) {
    window.__simanErrGuardBound = true;
    window.addEventListener('error', function (ev) {
      if (ev && ev.message) recordError('error', ev.message);
    });
    window.addEventListener('unhandledrejection', function (ev) {
      const r = ev && ev.reason;
      recordError('rejection', r && r.message ? r.message : String(r || 'rejection'));
    });
  }
  load();
  return {
    event: event, all: all, clear: clear, save: save, stats: stats,
    recordError: recordError, errors: function () { return runtimeErrors.slice(); },
    setOptIn: setOptIn, isOptIn: function () { return optIn; },
    exportJSON: exportJSON, download: download, KEY: KEY
  };
}
