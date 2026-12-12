#!/usr/bin/env node
/**
 * scripts/ui_ux_audit.mjs
 * Automated DESIGN.md + a11y-debugging + gemini-frontend-design + modern-web-guidance gate.
 * Run before every release: `node scripts/ui_ux_audit.mjs`
 */
import fs from 'node:fs';
import assert from 'node:assert/strict';

const css = fs.readFileSync('v2/css/siman.css', 'utf8');
const html = fs.readFileSync('v2/index.html', 'utf8');
const missionsJs = fs.readFileSync('v2/js/modules/runMissions.js', 'utf8');

// 1) DESIGN.md Single Source of Truth tokens + color-scheme: dark
assert.ok(css.includes('--ds-ink-void:'), 'Missing DESIGN.md :root tokens');
assert.ok(css.includes('color-scheme: dark;'), 'Missing color-scheme: dark');
assert.ok(css.includes('prefers-reduced-motion: reduce'), 'Missing prefers-reduced-motion guardrail');

// 2) Zero font-size < 10.5px anywhere in siman.css
const fontMatches = [...css.matchAll(/font-size:\s*([0-9.]+)px/g)];
const tinyFonts = fontMatches.map((m) => parseFloat(m[1])).filter((v) => v < 10.5);
assert.equal(tinyFonts.length, 0, `Found font-size < 10.5px: ${tinyFonts.join(', ')}`);

// 3) Zero `transition: all` (gemini-frontend-design rule)
const transAll = [...css.matchAll(/transition:\s*all\b/g)];
assert.equal(transAll.length, 0, 'Found forbidden `transition: all` in siman.css');

// 4) All modal overlays in v2/index.html have ARIA dialog/region semantics
const ovMatches = [...html.matchAll(/<div id="(ov-[^"]+)"([^>]*)>/g)];
assert.ok(ovMatches.length >= 13, 'Expected >= 13 overlays');
for (const [, id, attrs] of ovMatches) {
  assert.ok(/role="/.test(attrs), `Overlay #${id} missing ARIA role`);
  assert.ok(/aria-label="/.test(attrs), `Overlay #${id} missing aria-label`);
  if (id !== 'ov-title') {
    assert.ok(/aria-modal="true"/.test(attrs), `Dialog #${id} missing aria-modal="true"`);
  }
}

// 5) All buttons in v2/index.html have explicit type=
const btnMatches = [...html.matchAll(/<button\b([^>]*)>/g)];
for (const [, attrs] of btnMatches) {
  assert.ok(/type="/.test(attrs), `Button missing type attribute: <button${attrs}>`);
}

// 6) Zero legacy broken strings in UI/missions
assert.ok(!html.includes('색약 팔레트:'), 'Legacy wrapping label `색약 팔레트:` still in index.html');
assert.ok(!html.includes('화면 흔들림:'), 'Legacy wrapping label `화면 흔들림:` still in index.html');
assert.ok(!missionsJs.includes('V 도약 찍기'), 'Legacy unachievable `V 도약 찍기` still in runMissions.js');
assert.ok(!missionsJs.includes('참(O)'), 'Legacy `참(O)` label still in runMissions.js');

// 7) Self-learned regression guards: no <button class="cos-tile"> Blink SVG collapse, no min-height:0 on .cos-desc
const shopViewJs = fs.readFileSync('v2/js/modules/shopView.js', 'utf8');
assert.ok(!/<button[^>]*class="cos-tile/.test(shopViewJs), 'cos-tile must use <div role="button"> to prevent Blink button-flex collapse');
assert.ok(!/\.cos-desc\s*\{[^}]*min-height:\s*0/.test(css), '.cos-desc must never set min-height: 0 (causes text-footer overlap)');


// 6. Inline flex-row .btn width:auto guard (prevents siman.css .btn { width: 100% } from crushing sibling text)
const soCss = fs.readFileSync(new URL('../v2/css/screen-overhaul.css', import.meta.url), 'utf8');
for (const sel of ['.st-detail-compact .btn', '.g3-dock .btn', '.dq-row .btn', '.claim-all-bar .claim-all-btn']) {
  if (!soCss.includes(sel)) throw new Error(`Missing inline flex .btn width:auto guard for ${sel}`);
}


// 7. Dead Gear-1 CSS guard (removed in v464)
for (const deadSel of ['.gs-sheet', '.gs-stage', '.gs-slot', '.gs-inv-grid', '.gs-act-bar']) {
  if (soCss.includes(deadSel)) throw new Error(`Dead Gear-1 CSS selector still present in screen-overhaul.css: ${deadSel}`);
}

// 8. Legacy hidden .ov-close-x guard (removed in v462)
if (html.includes('class="ov-close-x"')) throw new Error('Legacy .ov-close-x button found in v2/index.html; use bottom close CTA only');

// 9. Zero duplicate top-level selectors guard in screen-overhaul.css
{
  const stripped = soCss.replace(/\/\*[\s\S]*?\*\//g, '').replace(/@layer\s+[a-zA-Z0-9_-]+\s*\{/, '').replace(/\}\s*$/, '');
  let depth = 0, buf = '', counts = new Map();
  for (let i = 0; i < stripped.length; i++) {
    const ch = stripped[i];
    if (ch === '{') {
      if (depth === 0) {
        const sel = buf.trim().replace(/\s+/g, ' ');
        if (sel && !sel.startsWith('@')) counts.set(sel, (counts.get(sel) || 0) + 1);
      }
      buf = ''; depth++;
    } else if (ch === '}') {
      depth = Math.max(0, depth - 1); buf = '';
    } else if (depth === 0) {
      buf += ch;
    }
  }
  const dupes = [...counts.entries()].filter(([, n]) => n > 1);
  if (dupes.length > 0) {
    throw new Error(`Duplicate top-level selectors in screen-overhaul.css (${dupes.length}): ` + dupes.slice(0, 6).map(([s, n]) => `${s} (${n}x)`).join(', '));
  }
}

// 10. Phase 4 CSS @layer architecture & !important ratchet (707 -> <= 25)
const menuCss = fs.readFileSync(new URL('../v2/css/menu-ux.css', import.meta.url), 'utf8');
assert.ok(css.includes('@layer base, theme, menu, overhaul;'), 'siman.css must declare @layer base, theme, menu, overhaul;');
const totalImportant = (css.match(/!important/g) || []).length
  + (menuCss.match(/!important/g) || []).length
  + (soCss.match(/!important/g) || []).length;
assert.ok(totalImportant <= 25, `CSS !important ratchet exceeded: ${totalImportant} > 25`);

console.log(
  `UI/UX AUDIT PASSED: ${fontMatches.length} font rules (>=10.5px), ${ovMatches.length} ARIA overlays, ${btnMatches.length} typed buttons, 0 transition:all, ${totalImportant} !important (<=25), DESIGN.md tokens verified.`
);
