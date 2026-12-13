import assert from 'node:assert/strict';
import fs from 'node:fs';

/* 1. Production QA/Dev gating in v2/js/game.js */
const gameSrc = fs.readFileSync('v2/js/game.js', 'utf8');
assert.match(gameSrc, /function\s+_isLocalDevHost\s*\(\)/, '_isLocalDevHost helper missing in game.js');
assert.match(gameSrc, /const\s+developerMode\s*=\s*_IS_LOCAL_DEV_HOST\s*&&/, 'developerMode must be gated by _IS_LOCAL_DEV_HOST');
assert.match(gameSrc, /function\s+loadSimanQa\s*\(\)\s*\{\s*if\s*\(!_IS_LOCAL_DEV_HOST\)\s*return\s*Promise\.resolve\(null\)/, 'loadSimanQa must refuse non-local hosts');
assert.match(gameSrc, /if\s*\(_IS_LOCAL_DEV_HOST\)\s*\{\s*window\.loadSimanQa\s*=\s*loadSimanQa;/, 'window.loadSimanQa must only attach on local dev hosts');

/* 2. Debug HTML pages redirect non-local visitors to ./index.html */
for (const hp of ['v2/boss-fitting.html', 'v2/boss-study.html', 'v2/pose-lab.html']) {
  const html = fs.readFileSync(hp, 'utf8');
  assert.ok(html.includes("location.replace('./index.html')"), `${hp} missing production host redirect guard`);
}

/* 3. WebGL context recovery handler in v2/js/modules/world3d.js */
const worldSrc = fs.readFileSync('v2/js/modules/world3d.js', 'utf8');
assert.ok(worldSrc.includes("'webglcontextlost'"), 'webglcontextlost listener missing');
assert.ok(worldSrc.includes("'webglcontextrestored'"), 'webglcontextrestored recovery listener missing');
assert.ok(worldSrc.includes('world.contextLost = false'), 'world.contextLost reset missing on restore');

/* 4. Anonymized runtime error guard in v2/js/telemetry.js */
const telSrc = fs.readFileSync('v2/js/telemetry.js', 'utf8');
assert.ok(telSrc.includes('recordError'), 'telemetry recordError missing');
assert.ok(telSrc.includes("'unhandledrejection'"), 'telemetry unhandledrejection capture missing');

/* 5. Legal & Privacy Policy page + links from v2/index.html */
const legalHtml = fs.readFileSync('v2/legal.html', 'utf8');
for (const token of ['이용약관', '개인정보처리방침', '청약철회', '문의']) {
  assert.ok(legalHtml.includes(token), `v2/legal.html missing required section: ${token}`);
}
const indexHtml = fs.readFileSync('v2/index.html', 'utf8');
assert.ok(indexHtml.includes('href="legal.html"'), 'v2/index.html must link to legal.html');

/* 6. Automated PR CI workflow */
const ciYml = fs.readFileSync('.github/workflows/ci.yml', 'utf8');
assert.ok(ciYml.includes('pull_request:'), 'CI workflow must trigger on pull_request');
assert.ok(ciYml.includes('state_seam_verify.mjs'), 'CI workflow must run state_seam_verify.mjs');
assert.ok(ciYml.includes('ui_ux_audit.mjs'), 'CI workflow must run ui_ux_audit.mjs');

console.log('[openBetaHardening.test] ALL PASSED');
