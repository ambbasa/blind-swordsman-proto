import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const AUDIO = path.join(ROOT, 'v2/assets/audio');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const sha = (p) => crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');

const V3_SHA256 = {
  sfx_slash_1: '0244b8108f22176b',
  sfx_slash_2: 'd3b4c8d538240190',
  sfx_slash_3_finisher: '4d41c66c1c73b41c',
  sfx_slash_heavy: 'd1021f28b3975426',
  sfx_hit_flesh: '10e90dd237aed179',
  sfx_hit_flesh_2: 'de56d20b2817038a',
  sfx_hit_crit: 'ff0298a1d33fd17e',
  sfx_kill_normal: 'd425ff655b49a7e6',
  sfx_kill_boss: '17a62d738c2a534a',
  sfx_backstab: '655ce6fc5207303e',
  sfx_parry_steel: '76802b2a9096bb9e'
};

test('phase3 audio pack: BGM 3 + every sample audio.js loads exists, combat 11 are the approved v3 files', () => {
  for (const k of ['bgm_lobby', 'bgm_battle', 'bgm_boss']) {
    assert.ok(fs.statSync(path.join(AUDIO, k + '.mp3')).size > 100000, k);
  }
  const src = read('v2/js/audio.js');
  const list = src.match(/for \(const sfx of \[([^\]]+)\]\) loadSample\(ctx, sfx, 'audio'\)/);
  assert.ok(list, 'sfx load list');
  const names = [...list[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);
  assert.equal(names.length, 27);
  for (const n of names) assert.ok(fs.existsSync(path.join(AUDIO, n + '.wav')), n);
  for (const [n, h] of Object.entries(V3_SHA256)) {
    assert.equal(sha(path.join(AUDIO, n + '.wav')).slice(0, 16), h, n + ' must be v3');
  }
  const shipped = fs.readdirSync(AUDIO).filter((f) => /\.(wav|mp3)$/.test(f)).map((f) => f.replace(/\.\w+$/, ''));
  assert.deepEqual(shipped.filter((n) => !names.includes(n) && !n.startsWith('bgm_')), [], 'no unused audio files');
});

test('audiobus.js punch mix: headroom, slower compressor attack, lighter early reflections, priority voices', () => {
  const bus = read('v2/js/audiobus.js');
  assert.match(bus, /pre\.gain\.value = 0\.85;/);
  assert.match(bus, /master\.gain\.value = 0\.85;/);
  assert.match(bus, /wetAmt = O\.wet != null \? O\.wet : 0\.07;/);
  assert.match(bus, /comp\.attack\.value = 0\.018;/);
  assert.match(bus, /comp\.ratio\.value = 2\.2;/);
  assert.match(bus, /comp\.threshold\.value = -10;/);
  assert.match(bus, /const taps = \[0\.0168, 0\.0213, 0\.0272, 0\.0338, 0\.0419\];/);
  assert.match(bus, /priority \? 0 : \(O\.duck != null \? O\.duck : 0\.25\)/);
  assert.doesNotMatch(bus, /1 \/ 2\.2/);
  const audio = read('v2/js/audio.js');
  assert.match(audio, /duck: 0\.25, room: 0\.6, wet: 0\.07 \}/);
  assert.doesNotMatch(audio, /muted \? 0 : 0\.7/);
});

test('audio.js: slash round-robin, crit/flesh hits, kill samples, parry levels, BGM cache buster', () => {
  const a = read('v2/js/audio.js');
  const slash = a.slice(a.indexOf('function slash('), a.indexOf('const _HIT_RR'));
  assert.match(slash, /name = 'sfx_slash_3_finisher'/);
  assert.match(slash, /name = 'sfx_slash_2'/);
  assert.match(slash, /'sfx_slash_heavy' : 'sfx_slash_1'/);
  assert.doesNotMatch(slash, /sfx_backstab/);
  const hit = a.slice(a.indexOf('function hit('), a.indexOf('function killInk('));
  assert.match(hit, /crit \? 'sfx_hit_crit' : \(\(_hitAlt\+\+ & 1\) \? 'sfx_hit_flesh_2' : 'sfx_hit_flesh'\)/);
  assert.doesNotMatch(hit, /sfx_backstab/);
  const kill = a.slice(a.indexOf('function killInk('), a.indexOf('function setCombatIntensity'));
  assert.match(kill, /sample\(isBoss \? 'sfx_kill_boss' : 'sfx_kill_normal'/);
  assert.match(a, /sample\('sfx_parry_steel', V, t0, 0\.98 \+ Math\.random\(\) \* 0\.06, 0\.95\)/);
  assert.match(a, /0\.97 \+ Math\.random\(\) \* 0\.06/);
  assert.match(a, /key \+ '\.mp3\?v=v629'/);
  assert.match(a, /'\.wav\?v=v629'/);
  assert.match(a, /desiredBgmKey\(\) \{\s*return bossMode \? 'bgm_boss' : \(lobbyMode \? 'bgm_lobby' : 'bgm_battle'\);/);
  assert.match(a, /src\.loop = true;/);
});

test('lobby BGM: title overlay and first unlock enter lobby mode, run start leaves it', () => {
  assert.match(read('v2/js/modules/saveHud.js'), /if \(id === 'ov-title'\) \{[\s\S]*?rt\.audio\.setLobbyMode\(true\); rt\.audio\.startBgm\(\);/);
  assert.match(read('v2/js/game.js'), /audio\.setLobbyMode\(true\); audio\.startBgm\(\);/);
  assert.match(read('v2/js/modules/stageFlow.js'), /rt\.audio\.setLobbyMode\(false\); rt\.audio\.startBgm\(\);/);
});
