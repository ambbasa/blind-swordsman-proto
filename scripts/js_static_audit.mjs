#!/usr/bin/env node
/**
 * scripts/js_static_audit.mjs
 * Zero-dependency static JS safety audit for v2/js/:
 *  1) Scope-aware undeclared-identifier check (catches ReferenceError bugs that `node --check` misses).
 *  2) `_rt` runtime contract check (every property read on `rt`/`ctx` in `_rt`-wired modules must exist
 *     on `_rt` in `v2/js/game.js` or be initialized on `rt` by a module).
 *
 * Run standalone: `node scripts/js_static_audit.mjs`
 * Also executed automatically by `tests/unit/modules.test.mjs` (and `scripts/bump_version.py`).
 */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const KEYWORDS = new Set([
  'await', 'break', 'case', 'catch', 'class', 'const', 'continue', 'debugger',
  'default', 'delete', 'do', 'else', 'enum', 'export', 'extends', 'false',
  'finally', 'for', 'function', 'if', 'import', 'in', 'instanceof', 'let',
  'new', 'null', 'return', 'static', 'super', 'switch', 'this', 'throw',
  'true', 'try', 'typeof', 'var', 'void', 'while', 'with', 'yield'
]);

const REGEX_PREV_KEYWORDS = new Set([
  'return', 'case', 'throw', 'in', 'instanceof', 'typeof', 'void', 'delete',
  'new', 'of', 'await', 'yield', 'else', 'do'
]);

const EXPR_BEFORE_BRACE_PUNCTS = new Set([
  '=', '(', '[', ',', ':', '?', '!', '~', '+', '-', '*', '/', '%', '**',
  '&&', '||', '??', '&', '|', '^', '<', '>', '<=', '>=', '==', '!=', '===', '!==',
  '<<', '>>', '>>>', '+=', '-=', '*=', '/=', '%=', '&&=', '||=', '??=',
  '&=', '|=', '^=', '<<=', '>>=', '>>>=', '**=', '...'
]);

const EXPR_BEFORE_BRACE_KEYWORDS = new Set([
  'return', 'throw', 'case', 'default', 'in', 'instanceof', 'of', 'typeof',
  'void', 'delete', 'new', 'await', 'yield', 'export'
]);

const BROWSER_GLOBALS = new Set([
  // ECMAScript built-ins
  'undefined', 'NaN', 'Infinity', 'globalThis', 'arguments',
  'Object', 'Function', 'Boolean', 'Symbol', 'Error', 'EvalError', 'RangeError',
  'ReferenceError', 'SyntaxError', 'TypeError', 'URIError', 'AggregateError',
  'Number', 'BigInt', 'Math', 'Date', 'String', 'RegExp', 'Array', 'Map', 'Set',
  'WeakMap', 'WeakSet', 'WeakRef', 'FinalizationRegistry', 'Promise', 'Proxy',
  'Reflect', 'JSON', 'Intl', 'ArrayBuffer', 'SharedArrayBuffer', 'DataView',
  'Int8Array', 'Uint8Array', 'Uint8ClampedArray', 'Int16Array', 'Uint16Array',
  'Int32Array', 'Uint32Array', 'Float32Array', 'Float64Array', 'BigInt64Array',
  'BigUint64Array', 'Atomics', 'isNaN', 'isFinite', 'parseInt', 'parseFloat',
  'decodeURI', 'decodeURIComponent', 'encodeURI', 'encodeURIComponent', 'eval',
  'escape', 'unescape', 'structuredClone', 'queueMicrotask',
  // Browser / Web / PWA globals
  'window', 'self', 'document', 'console', 'navigator', 'location', 'history',
  'screen', 'localStorage', 'sessionStorage', 'performance', 'crypto', 'caches',
  'clients', 'importScripts', 'indexedDB', 'fetch', 'Headers', 'Request',
  'Response', 'AbortController', 'AbortSignal', 'URL', 'URLSearchParams',
  'Blob', 'File', 'FileReader', 'FormData', 'TextEncoder', 'TextDecoder',
  'atob', 'btoa', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval',
  'requestAnimationFrame', 'cancelAnimationFrame', 'requestIdleCallback',
  'cancelIdleCallback', 'matchMedia', 'getComputedStyle', 'devicePixelRatio',
  'innerWidth', 'innerHeight', 'outerWidth', 'outerHeight', 'scrollX', 'scrollY',
  'addEventListener', 'removeEventListener', 'dispatchEvent', 'postMessage',
  'Event', 'CustomEvent', 'MouseEvent', 'PointerEvent', 'TouchEvent',
  'KeyboardEvent', 'UIEvent', 'ErrorEvent', 'PromiseRejectionEvent',
  'HTMLElement', 'Element', 'Node', 'SVGElement', 'HTMLCanvasElement',
  'HTMLImageElement', 'HTMLVideoElement', 'HTMLAudioElement', 'CanvasRenderingContext2D',
  'OffscreenCanvas', 'Path2D', 'Image', 'ImageData', 'ImageBitmap',
  'createImageBitmap', 'Audio', 'AudioContext', 'webkitAudioContext',
  'OfflineAudioContext', 'WebGLRenderingContext', 'WebGL2RenderingContext',
  'ResizeObserver', 'IntersectionObserver', 'MutationObserver', 'PerformanceObserver',
  'DOMParser', 'XMLSerializer', 'XMLHttpRequest', 'WebSocket', 'Worker',
  'SharedWorker', 'ServiceWorker', 'Notification', 'CSS', 'FontFace', 'alert',
  'confirm', 'prompt', 'open', 'close', 'print', 'focus', 'blur',
  // Third-party globals loaded via <script> if any
  'THREE'
]);

const MULTI_PUNCTS = [
  '>>>=', '===', '!==', '>>>', '&&=', '||=', '??=', '**=', '<<=', '>>=', '...',
  '=>', '?.', '&&', '||', '??', '==', '!=', '<=', '>=', '++', '--', '<<', '>>',
  '**', '+=', '-=', '*=', '/=', '%=', '&=', '|=', '^='
];

function isIdentStart(ch) {
  const c = ch.charCodeAt(0);
  return (c >= 65 && c <= 90) || (c >= 97 && c <= 122) || c === 95 || c === 36 || c >= 128;
}

function isIdentPart(ch) {
  const c = ch.charCodeAt(0);
  return isIdentStart(ch) || (c >= 48 && c <= 57);
}

function isDigit(ch) {
  const c = ch.charCodeAt(0);
  return c >= 48 && c <= 57;
}

export function tokenize(src) {
  if (src.charCodeAt(0) === 0xFEFF) src = src.slice(1);
  const tokens = [];
  const n = src.length;
  let i = 0;
  let line = 1;
  const tplBraceStack = [];
  const parenKindStack = [];

  function canStartRegex() {
    if (tokens.length === 0) return true;
    const prev = tokens[tokens.length - 1];
    if (prev.type === 'keyword') return REGEX_PREV_KEYWORDS.has(prev.value);
    if (prev.type === 'punct') {
      if (prev.value === '++' || prev.value === '--' || prev.value === ']') return false;
      if (prev.value === ')') return !!prev._ctrlClose;
      return true;
    }
    return false;
  }

  function readTemplateChunk(startType) {
    const startLine = line;
    const start = i;
    i++; // skip ` or }
    while (i < n) {
      const ch = src[i];
      if (ch === '\\') {
        if (src[i + 1] === '\n') line++;
        i += 2;
        continue;
      }
      if (ch === '`') {
        i++;
        const type = startType === 'head' ? 'template_no_sub' : 'template_tail';
        tokens.push({ type, value: src.slice(start, i), line: startLine });
        return;
      }
      if (ch === '$' && src[i + 1] === '{') {
        i += 2;
        const type = startType === 'head' ? 'template_head' : 'template_middle';
        tokens.push({ type, value: src.slice(start, i), line: startLine });
        tplBraceStack.push(0);
        return;
      }
      if (ch === '\n') line++;
      i++;
    }
  }

  while (i < n) {
    const ch = src[i];
    if (ch === ' ' || ch === '\t' || ch === '\r' || ch === '\f' || ch === '\v') {
      i++;
      continue;
    }
    if (ch === '\n') {
      line++;
      i++;
      continue;
    }
    // Line comment or hashbang
    if ((ch === '/' && src[i + 1] === '/') || (i === 0 && ch === '#' && src[i + 1] === '!')) {
      i += 2;
      while (i < n && src[i] !== '\n') i++;
      continue;
    }
    // Block comment
    if (ch === '/' && src[i + 1] === '*') {
      i += 2;
      while (i < n && !(src[i] === '*' && src[i + 1] === '/')) {
        if (src[i] === '\n') line++;
        i++;
      }
      i += 2;
      continue;
    }
    // String literal
    if (ch === '\'' || ch === '"') {
      const q = ch;
      const startLine = line;
      const start = i;
      i++;
      while (i < n && src[i] !== q) {
        if (src[i] === '\\') {
          if (src[i + 1] === '\n') line++;
          i += 2;
        } else {
          if (src[i] === '\n') line++;
          i++;
        }
      }
      i++;
      tokens.push({ type: 'string', value: src.slice(start, i), line: startLine });
      continue;
    }
    // Template literal
    if (ch === '`') {
      readTemplateChunk('head');
      continue;
    }
    // Closing brace of template ${ ... }
    if (ch === '}' && tplBraceStack.length > 0 && tplBraceStack[tplBraceStack.length - 1] === 0) {
      tplBraceStack.pop();
      readTemplateChunk('middle');
      continue;
    }
    // Regex literal
    if (ch === '/' && canStartRegex()) {
      const startLine = line;
      const start = i;
      i++;
      let inClass = false;
      while (i < n) {
        const c = src[i];
        if (c === '\\') { i += 2; continue; }
        if (c === '[') inClass = true;
        else if (c === ']') inClass = false;
        else if (c === '/' && !inClass) { i++; break; }
        else if (c === '\n') { line++; break; }
        i++;
      }
      while (i < n && /[a-zA-Z]/.test(src[i])) i++;
      tokens.push({ type: 'regex', value: src.slice(start, i), line: startLine });
      continue;
    }
    // Number literal
    if (isDigit(ch) || (ch === '.' && i + 1 < n && isDigit(src[i + 1]))) {
      const startLine = line;
      const start = i;
      if (ch === '0' && (src[i + 1] === 'x' || src[i + 1] === 'X' || src[i + 1] === 'b' || src[i + 1] === 'B' || src[i + 1] === 'o' || src[i + 1] === 'O')) {
        i += 2;
        while (i < n && /[0-9a-fA-F_]/.test(src[i])) i++;
      } else {
        while (i < n && /[0-9_]/.test(src[i])) i++;
        if (src[i] === '.') {
          i++;
          while (i < n && /[0-9_]/.test(src[i])) i++;
        }
        if (src[i] === 'e' || src[i] === 'E') {
          i++;
          if (src[i] === '+' || src[i] === '-') i++;
          while (i < n && /[0-9_]/.test(src[i])) i++;
        }
      }
      if (src[i] === 'n') i++;
      tokens.push({ type: 'number', value: src.slice(start, i), line: startLine });
      continue;
    }
    // Private field #ident
    if (ch === '#' && i + 1 < n && isIdentStart(src[i + 1])) {
      const startLine = line;
      const start = i;
      i++;
      while (i < n && isIdentPart(src[i])) i++;
      tokens.push({ type: 'private_ident', value: src.slice(start, i), line: startLine });
      continue;
    }
    // Identifier / keyword
    if (isIdentStart(ch)) {
      const startLine = line;
      const start = i;
      while (i < n && isIdentPart(src[i])) i++;
      const value = src.slice(start, i);
      tokens.push({ type: KEYWORDS.has(value) ? 'keyword' : 'ident', value, line: startLine });
      continue;
    }
    // Punctuator
    let matched = null;
    for (const p of MULTI_PUNCTS) {
      if (src.startsWith(p, i)) { matched = p; break; }
    }
    const value = matched || ch;
    const tok = { type: 'punct', value, line };
    if (value === '{' && tplBraceStack.length > 0) {
      tplBraceStack[tplBraceStack.length - 1]++;
    } else if (value === '}' && tplBraceStack.length > 0) {
      tplBraceStack[tplBraceStack.length - 1]--;
    } else if (value === '(') {
      const prev = tokens[tokens.length - 1];
      const isCtrl = prev && prev.type === 'keyword' && (prev.value === 'if' || prev.value === 'while' || prev.value === 'for' || prev.value === 'with');
      parenKindStack.push(isCtrl);
    } else if (value === ')') {
      tok._ctrlClose = parenKindStack.pop() || false;
    }
    tokens.push(tok);
    i += value.length;
  }
  return tokens;
}

function createScope(kind, parent) {
  return { kind, parent, decls: new Set() };
}

function declareVar(scope, name) {
  let s = scope;
  while (s && s.kind === 'block') s = s.parent;
  if (s) s.decls.add(name);
}

function declareLex(scope, name) {
  scope.decls.add(name);
}

function isDeclared(scope, name) {
  for (let s = scope; s; s = s.parent) {
    if (s.decls.has(name)) return true;
  }
  return false;
}

function analyzeTokens(tokens, opts = {}) {
  const moduleScope = createScope('module', null);
  const refs = []; // { name, line, scope, tokenIdx }
  const typeofGuarded = new Set();
  const runtimeReads = []; // when tracking a specific runtime param binding
  const runtimeWrites = new Set();
  const trackRuntimeParam = opts.trackRuntimeParam || null;
  let runtimeParamScope = null;

  let pos = 0;
  const len = tokens.length;
  const peek = (off = 0) => tokens[pos + off] || null;
  const isP = (v, off = 0) => { const t = peek(off); return t && t.type === 'punct' && t.value === v; };
  const isK = (v, off = 0) => { const t = peek(off); return t && t.type === 'keyword' && t.value === v; };
  const isId = (v, off = 0) => { const t = peek(off); return t && t.type === 'ident' && (v == null || t.value === v); };

  function findMatchingClose(openIdx, openCh, closeCh) {
    let depth = 0;
    for (let k = openIdx; k < len; k++) {
      const t = tokens[k];
      if (t.type === 'punct' && t.value === openCh) depth++;
      else if (t.type === 'punct' && t.value === closeCh) {
        depth--;
        if (depth === 0) return k;
      }
    }
    return -1;
  }

  function isArrowAhead(startIdx) {
    const t = tokens[startIdx];
    if (!t) return false;
    if (t.type === 'ident' && tokens[startIdx + 1]?.type === 'punct' && tokens[startIdx + 1].value === '=>') {
      return { kind: 'single', arrowIdx: startIdx + 1 };
    }
    if (t.type === 'ident' && t.value === 'async') {
      const n1 = tokens[startIdx + 1];
      if (n1 && n1.type === 'ident' && n1.line === t.line && tokens[startIdx + 2]?.type === 'punct' && tokens[startIdx + 2].value === '=>') {
        return { kind: 'async-single', arrowIdx: startIdx + 2 };
      }
      if (n1 && n1.type === 'punct' && n1.value === '(' && n1.line === t.line) {
        const close = findMatchingClose(startIdx + 1, '(', ')');
        if (close !== -1 && tokens[close + 1]?.type === 'punct' && tokens[close + 1].value === '=>') {
          return { kind: 'async-parens', openIdx: startIdx + 1, closeIdx: close, arrowIdx: close + 1 };
        }
      }
    }
    if (t.type === 'punct' && t.value === '(') {
      const close = findMatchingClose(startIdx, '(', ')');
      if (close !== -1 && tokens[close + 1]?.type === 'punct' && tokens[close + 1].value === '=>') {
        return { kind: 'parens', openIdx: startIdx, closeIdx: close, arrowIdx: close + 1 };
      }
    }
    return false;
  }

  function recordRef(tok, scope, tokenIdx) {
    refs.push({ name: tok.value, line: tok.line, scope, tokenIdx });
    if (trackRuntimeParam && runtimeParamScope && tok.value === trackRuntimeParam) {
      // Ensure this `rt`/`ctx` resolves to the tracked runtime parameter, not a shadowing local!
      let s = scope;
      while (s && !s.decls.has(trackRuntimeParam)) s = s.parent;
      if (s === runtimeParamScope) {
        const next1 = tokens[tokenIdx + 1];
        const next2 = tokens[tokenIdx + 2];
        if (next1 && next1.type === 'punct' && (next1.value === '.' || next1.value === '?.') && next2 && (next2.type === 'ident' || next2.type === 'keyword')) {
          const prop = next2.value;
          const after = tokens[tokenIdx + 3];
          const isDirectAssign = after && after.type === 'punct' &&
            (after.value === '=' || after.value === '||' + '=' || after.value === '&&=' || after.value === '??=' ||
             after.value === '+=' || after.value === '-=' || after.value === '++' || after.value === '--');
          if (isDirectAssign && after.value === '=') {
            runtimeWrites.add(prop);
          } else {
            runtimeReads.push({ prop, line: next2.line });
          }
        }
      }
    }
  }

  function parseBindingPattern(scope, declFn) {
    if (isP('...')) pos++;
    if (isId()) {
      declFn(scope, tokens[pos].value);
      pos++;
      return;
    }
    if (isP('[')) {
      pos++;
      while (pos < len && !isP(']')) {
        if (isP(',')) { pos++; continue; }
        parseBindingPattern(scope, declFn);
        if (isP('=')) { pos++; parseExpressionUntil(scope, [',', ']']); }
        if (isP(',')) pos++;
      }
      if (isP(']')) pos++;
      return;
    }
    if (isP('{')) {
      pos++;
      while (pos < len && !isP('}')) {
        if (isP(',')) { pos++; continue; }
        if (isP('...')) {
          pos++;
          parseBindingPattern(scope, declFn);
          if (isP(',')) pos++;
          continue;
        }
        if (isP('[')) {
          pos++;
          parseExpressionUntil(scope, [']']);
          if (isP(']')) pos++;
          if (isP(':')) {
            pos++;
            parseBindingPattern(scope, declFn);
            if (isP('=')) { pos++; parseExpressionUntil(scope, [',', '}']); }
          }
        } else {
          const keyTok = peek();
          if (keyTok && (keyTok.type === 'ident' || keyTok.type === 'keyword' || keyTok.type === 'string' || keyTok.type === 'number')) {
            pos++;
            if (isP(':')) {
              pos++;
              parseBindingPattern(scope, declFn);
              if (isP('=')) { pos++; parseExpressionUntil(scope, [',', '}']); }
            } else if (keyTok.type === 'ident') {
              declFn(scope, keyTok.value);
              if (isP('=')) { pos++; parseExpressionUntil(scope, [',', '}']); }
            }
          } else {
            pos++;
          }
        }
        if (isP(',')) pos++;
      }
      if (isP('}')) pos++;
    }
  }

  function parseParamsAndBody(parentScope, fnName, isExpr, isExportedFactory) {
    const fnScope = createScope('function', parentScope);
    if (fnName) {
      if (isExpr) declareLex(fnScope, fnName);
      else declareVar(parentScope, fnName);
    }
    if (isP('(')) {
      pos++;
      let paramIndex = 0;
      while (pos < len && !isP(')')) {
        if (isP(',')) { pos++; continue; }
        const firstTok = peek();
        if (isExportedFactory && paramIndex === 0 && trackRuntimeParam && firstTok && firstTok.type === 'ident' && firstTok.value === trackRuntimeParam) {
          runtimeParamScope = fnScope;
        }
        parseBindingPattern(fnScope, declareLex);
        if (isP('=')) { pos++; parseExpressionUntil(fnScope, [',', ')']); }
        if (isP(',')) pos++;
        paramIndex++;
      }
      if (isP(')')) pos++;
    }
    if (isP('{')) {
      pos++;
      parseBlockBody(fnScope);
      if (isP('}')) pos++;
    }
  }

  function parseObjectLiteral(scope) {
    pos++; // consume {
    while (pos < len && !isP('}')) {
      if (isP(',')) { pos++; continue; }
      if (isP('...')) {
        pos++;
        parseExpressionUntil(scope, [',', '}']);
        if (isP(',')) pos++;
        continue;
      }
      // async / get / set / generator method modifiers
      if ((isId('get') || isId('set') || isId('async')) && !isP(':', 1) && !isP(',', 1) && !isP('}', 1) && !isP('(', 1)) {
        pos++;
      }
      if (isP('*')) pos++;

      let keyTok = null;
      if (isP('[')) {
        pos++;
        parseExpressionUntil(scope, [']']);
        if (isP(']')) pos++;
      } else {
        keyTok = peek();
        if (keyTok && (keyTok.type === 'ident' || keyTok.type === 'keyword' || keyTok.type === 'string' || keyTok.type === 'number')) {
          pos++;
        } else {
          pos++;
          continue;
        }
      }

      if (isP('(')) {
        parseParamsAndBody(scope, null, true, false);
      } else if (isP(':')) {
        pos++;
        parseExpressionUntil(scope, [',', '}']);
      } else {
        // Shorthand property `{ foo }` (or default `{ foo = bar }` in cover grammar)
        if (keyTok && keyTok.type === 'ident') {
          recordRef(keyTok, scope, pos - 1);
        }
        if (isP('=')) {
          pos++;
          parseExpressionUntil(scope, [',', '}']);
        }
      }
      if (isP(',')) pos++;
    }
    if (isP('}')) pos++;
  }

  function parseClassBody(scope) {
    pos++; // consume {
    while (pos < len && !isP('}')) {
      if (isP(';')) { pos++; continue; }
      if (isK('static') && isP('{', 1)) {
        pos += 2;
        const staticScope = createScope('function', scope);
        parseBlockBody(staticScope);
        if (isP('}')) pos++;
        continue;
      }
      while (isK('static') || (isId('async') && !isP('(', 1) && !isP('=', 1) && !isP(';', 1)) ||
             ((isId('get') || isId('set')) && !isP('(', 1) && !isP('=', 1) && !isP(';', 1))) {
        pos++;
      }
      if (isP('*')) pos++;
      if (isP('[')) {
        pos++;
        parseExpressionUntil(scope, [']']);
        if (isP(']')) pos++;
      } else if (peek() && (peek().type === 'ident' || peek().type === 'keyword' || peek().type === 'private_ident' || peek().type === 'string' || peek().type === 'number')) {
        pos++;
      } else {
        pos++;
        continue;
      }
      if (isP('(')) {
        parseParamsAndBody(scope, null, true, false);
      } else if (isP('=')) {
        pos++;
        parseExpressionUntil(scope, [';', '}']);
        if (isP(';')) pos++;
      } else if (isP(';')) {
        pos++;
      }
    }
    if (isP('}')) pos++;
  }

  function parseImport() {
    pos++; // consume import
    if (peek()?.type === 'string') { pos++; if (isP(';')) pos++; return; }
    while (pos < len) {
      if (isId('from') && peek(1)?.type === 'string') { pos += 2; break; }
      if (isP('*')) {
        pos++;
        if (isId('as') && isId(null, 1)) { declareLex(moduleScope, peek(1).value); pos += 2; }
      } else if (isP('{')) {
        pos++;
        while (pos < len && !isP('}')) {
          if (isP(',')) { pos++; continue; }
          const first = peek();
          if (first && (first.type === 'ident' || first.type === 'keyword')) {
            pos++;
            if (isId('as') && isId(null, 1)) {
              declareLex(moduleScope, peek(1).value);
              pos += 2;
            } else if (first.type === 'ident') {
              declareLex(moduleScope, first.value);
            }
          } else {
            pos++;
          }
          if (isP(',')) pos++;
        }
        if (isP('}')) pos++;
      } else if (isId()) {
        declareLex(moduleScope, peek().value);
        pos++;
      } else if (isP(',')) {
        pos++;
      } else {
        break;
      }
    }
    if (isP(';')) pos++;
  }

  function parseExport(scope) {
    pos++; // consume export
    if (isK('default')) {
      pos++;
      if (isK('function') || (isId('async') && isK('function', 1))) {
        parseFunctionDecl(scope, false, false);
        return;
      }
      if (isK('class')) {
        parseClassDecl(scope, false);
        return;
      }
      return;
    }
    if (isP('*')) {
      pos++;
      if (isId('as') && isId(null, 1)) pos += 2;
      if (isId('from') && peek(1)?.type === 'string') pos += 2;
      if (isP(';')) pos++;
      return;
    }
    if (isP('{')) {
      const close = findMatchingClose(pos, '{', '}');
      const isReExport = close !== -1 && tokens[close + 1]?.type === 'ident' && tokens[close + 1].value === 'from';
      if (isReExport) {
        pos = close + 3;
        if (isP(';')) pos++;
        return;
      }
      pos++;
      while (pos < len && !isP('}')) {
        if (isP(',')) { pos++; continue; }
        const first = peek();
        if (first && first.type === 'ident') {
          recordRef(first, scope, pos);
          pos++;
          if (isId('as') && peek(1)) pos += 2;
        } else {
          pos++;
        }
        if (isP(',')) pos++;
      }
      if (isP('}')) pos++;
      if (isP(';')) pos++;
      return;
    }
    if (isK('function') || (isId('async') && isK('function', 1))) {
      parseFunctionDecl(scope, false, true);
      return;
    }
    if (isK('class')) {
      parseClassDecl(scope, false);
      return;
    }
    if (isK('const') || isK('let') || isK('var')) {
      parseVarDecl(scope, false);
    }
  }

  function parseFunctionDecl(scope, isExpr, isExported) {
    if (isId('async')) pos++;
    pos++; // consume function
    if (isP('*')) pos++;
    let fnName = null;
    if (isId()) {
      fnName = peek().value;
      pos++;
    }
    const isFactory = !!(isExported && fnName && /^create[A-Z]/.test(fnName));
    parseParamsAndBody(scope, fnName, isExpr, isFactory);
  }

  function parseClassDecl(scope, isExpr) {
    pos++; // consume class
    let clsName = null;
    if (isId()) {
      clsName = peek().value;
      if (!isExpr) declareLex(scope, clsName);
      pos++;
    }
    const bodyScope = isExpr && clsName ? createScope('block', scope) : scope;
    if (isExpr && clsName) declareLex(bodyScope, clsName);
    if (isK('extends')) {
      pos++;
      parseExpressionUntil(scope, ['{']);
    }
    if (isP('{')) parseClassBody(bodyScope);
  }

  function parseVarDecl(scope, inForHeader) {
    const kind = peek().value;
    const declFn = kind === 'var' ? declareVar : declareLex;
    pos++;
    while (pos < len) {
      parseBindingPattern(scope, declFn);
      if (isP('=')) {
        pos++;
        parseExpressionUntil(scope, inForHeader ? [',', ';', ')'] : [',', ';', '}']);
      }
      if (isP(',')) { pos++; continue; }
      if (inForHeader && (isK('in') || isId('of'))) break;
      break;
    }
  }

  function parseArrow(scope, info) {
    const fnScope = createScope('function', scope);
    if (info.kind === 'single') {
      declareLex(fnScope, tokens[pos].value);
      pos = info.arrowIdx + 1;
    } else if (info.kind === 'async-single') {
      declareLex(fnScope, tokens[pos + 1].value);
      pos = info.arrowIdx + 1;
    } else {
      pos = info.openIdx + 1;
      while (pos < info.closeIdx) {
        if (isP(',')) { pos++; continue; }
        parseBindingPattern(fnScope, declareLex);
        if (isP('=')) { pos++; parseExpressionUntil(fnScope, [',', ')']); }
        if (isP(',')) pos++;
      }
      pos = info.arrowIdx + 1;
    }
    if (isP('{')) {
      pos++;
      parseBlockBody(fnScope);
      if (isP('}')) pos++;
    } else {
      parseExpressionUntil(fnScope, [',', ';', ')', ']', '}']);
    }
  }

  function isObjectBraceContext(prevTok) {
    if (!prevTok) return false;
    if (prevTok.type === 'punct') return EXPR_BEFORE_BRACE_PUNCTS.has(prevTok.value);
    if (prevTok.type === 'keyword') return EXPR_BEFORE_BRACE_KEYWORDS.has(prevTok.value);
    if (prevTok.type === 'template_head' || prevTok.type === 'template_middle') return true;
    return false;
  }

  function parseExpressionUntil(scope, stopPuncts) {
    const stopSet = new Set(stopPuncts);
    let parenDepth = 0;
    let bracketDepth = 0;
    let tplDepth = 0;
    let ternaryDepth = 0;
    let lastTok = pos > 0 ? tokens[pos - 1] : null;
    while (pos < len) {
      const t = peek();
      if (parenDepth === 0 && bracketDepth === 0 && tplDepth === 0) {
        if (t.type === 'punct' && stopSet.has(t.value)) {
          if (t.value === ':' && ternaryDepth > 0) {
            ternaryDepth--;
          } else {
            return;
          }
        }
        // Statement-ending ASI after `const a = expr\nnextStmt`
        if (stopSet.has(';') && lastTok && t.line > lastTok.line) {
          const prevAllowsAsi =
            lastTok.type === 'ident' || lastTok.type === 'number' || lastTok.type === 'string' ||
            lastTok.type === 'regex' || lastTok.type === 'template_no_sub' || lastTok.type === 'template_tail' ||
            (lastTok.type === 'keyword' && (lastTok.value === 'true' || lastTok.value === 'false' || lastTok.value === 'null' || lastTok.value === 'this')) ||
            (lastTok.type === 'punct' && (lastTok.value === ')' || lastTok.value === ']' || lastTok.value === '}' || lastTok.value === '++' || lastTok.value === '--'));
          const nextStartsNewStmt =
            t.type === 'keyword' && (t.value === 'const' || t.value === 'let' || t.value === 'var' ||
              t.value === 'function' || t.value === 'class' || t.value === 'if' || t.value === 'for' ||
              t.value === 'while' || t.value === 'do' || t.value === 'switch' || t.value === 'try' ||
              t.value === 'return' || t.value === 'throw' || t.value === 'break' || t.value === 'continue' ||
              t.value === 'export' || t.value === 'import');
          if (prevAllowsAsi && nextStartsNewStmt) return;
        }
      }

      // Arrow function check
      const arrowInfo = isArrowAhead(pos);
      if (arrowInfo) {
        parseArrow(scope, arrowInfo);
        lastTok = tokens[pos - 1];
        continue;
      }

      if (t.type === 'keyword' && t.value === 'function') {
        parseFunctionDecl(scope, true, false);
        lastTok = tokens[pos - 1];
        continue;
      }
      if (t.type === 'ident' && t.value === 'async' && isK('function', 1) && peek(1).line === t.line) {
        parseFunctionDecl(scope, true, false);
        lastTok = tokens[pos - 1];
        continue;
      }
      if (t.type === 'keyword' && t.value === 'class') {
        parseClassDecl(scope, true);
        lastTok = tokens[pos - 1];
        continue;
      }
      if (t.type === 'punct' && t.value === '{') {
        parseObjectLiteral(scope);
        lastTok = tokens[pos - 1];
        continue;
      }
      if (t.type === 'punct' && t.value === '?') {
        ternaryDepth++;
        lastTok = t;
        pos++;
        continue;
      }
      if (t.type === 'punct' && t.value === '(') { parenDepth++; lastTok = t; pos++; continue; }
      if (t.type === 'punct' && t.value === ')') {
        if (parenDepth === 0) return;
        parenDepth--; lastTok = t; pos++; continue;
      }
      if (t.type === 'punct' && t.value === '[') { bracketDepth++; lastTok = t; pos++; continue; }
      if (t.type === 'punct' && t.value === ']') {
        if (bracketDepth === 0) return;
        bracketDepth--; lastTok = t; pos++; continue;
      }
      if (t.type === 'template_head') { tplDepth++; lastTok = t; pos++; continue; }
      if (t.type === 'template_tail') { if (tplDepth > 0) tplDepth--; lastTok = t; pos++; continue; }

      if (t.type === 'punct' && (t.value === '.' || t.value === '?.')) {
        lastTok = t;
        pos++;
        if (peek() && (peek().type === 'ident' || peek().type === 'keyword' || peek().type === 'private_ident')) {
          lastTok = peek();
          pos++;
        }
        continue;
      }

      if (t.type === 'keyword' && t.value === 'typeof') {
        lastTok = t;
        pos++;
        // Bare `typeof ident` never throws ReferenceError in JS (standard feature check)
        if (isId() && !(isP('.', 1) || isP('?.', 1) || isP('[', 1))) {
          typeofGuarded.add(peek().value);
          lastTok = peek();
          pos++;
        }
        continue;
      }

      if (t.type === 'ident') {
        recordRef(t, scope, pos);
      }
      lastTok = t;
      pos++;
    }
  }

  function parseBlockBody(scope) {
    let lastTok = null;
    while (pos < len && !isP('}')) {
      const t = peek();

      if (t.type === 'keyword' && t.value === 'import' && !isP('(', 1) && !isP('.', 1)) {
        parseImport();
        lastTok = tokens[pos - 1];
        continue;
      }
      if (t.type === 'keyword' && t.value === 'export') {
        parseExport(scope);
        lastTok = tokens[pos - 1];
        continue;
      }
      if (t.type === 'keyword' && (t.value === 'const' || t.value === 'let' || t.value === 'var')) {
        parseVarDecl(scope, false);
        lastTok = tokens[pos - 1];
        continue;
      }
      if (t.type === 'keyword' && t.value === 'function') {
        const isExpr = isObjectBraceContext(lastTok);
        parseFunctionDecl(scope, isExpr, false);
        lastTok = tokens[pos - 1];
        continue;
      }
      if (t.type === 'ident' && t.value === 'async' && isK('function', 1) && peek(1).line === t.line) {
        const isExpr = isObjectBraceContext(lastTok);
        parseFunctionDecl(scope, isExpr, false);
        lastTok = tokens[pos - 1];
        continue;
      }
      if (t.type === 'keyword' && t.value === 'class') {
        const isExpr = isObjectBraceContext(lastTok);
        parseClassDecl(scope, isExpr);
        lastTok = tokens[pos - 1];
        continue;
      }
      if (t.type === 'keyword' && t.value === 'for') {
        pos++;
        if (isK('await')) pos++;
        const forScope = createScope('block', scope);
        if (isP('(')) {
          pos++;
          if (isK('const') || isK('let') || isK('var')) {
            parseVarDecl(forScope, true);
            if (isId('of') || isK('in')) pos++;
          }
          parseExpressionUntil(forScope, [')']);
          if (isP(')')) pos++;
        }
        if (isP('{')) {
          pos++;
          parseBlockBody(forScope);
          if (isP('}')) pos++;
        } else {
          // Single-statement loop body in forScope
          parseSingleStatement(forScope);
        }
        lastTok = tokens[pos - 1];
        continue;
      }
      if (t.type === 'keyword' && t.value === 'case') {
        pos++;
        parseExpressionUntil(scope, [':']);
        if (isP(':')) pos++;
        lastTok = null;
        continue;
      }
      if (t.type === 'keyword' && t.value === 'default' && isP(':', 1)) {
        pos += 2;
        lastTok = null;
        continue;
      }
      if (t.type === 'keyword' && t.value === 'catch') {
        pos++;
        const catchScope = createScope('block', scope);
        if (isP('(')) {
          pos++;
          parseBindingPattern(catchScope, declareLex);
          if (isP(')')) pos++;
        }
        if (isP('{')) {
          pos++;
          parseBlockBody(catchScope);
          if (isP('}')) pos++;
        }
        lastTok = tokens[pos - 1];
        continue;
      }
      if (t.type === 'keyword' && (t.value === 'break' || t.value === 'continue')) {
        pos++;
        if (isId() && peek().line === t.line) pos++; // skip label
        lastTok = tokens[pos - 1];
        continue;
      }
      // Labelled statement: `outer: for (...)`
      if (t.type === 'ident' && isP(':', 1) && !isObjectBraceContext(lastTok) &&
          (!lastTok || lastTok.value === ';' || lastTok.value === '}' || lastTok.value === '{' || t.line > lastTok.line)) {
        // Guard against ternary `cond ? a : b` by checking if there's an unclosed `?` on the same statement
        let prevIdx = pos - 1;
        let sawQ = false;
        while (prevIdx >= 0 && tokens[prevIdx].line === t.line) {
          if (tokens[prevIdx].type === 'punct' && tokens[prevIdx].value === '?') { sawQ = true; break; }
          if (tokens[prevIdx].type === 'punct' && tokens[prevIdx].value === ';') break;
          prevIdx--;
        }
        if (!sawQ) {
          pos += 2;
          lastTok = tokens[pos - 1];
          continue;
        }
      }

      const arrowInfo = isArrowAhead(pos);
      if (arrowInfo) {
        parseArrow(scope, arrowInfo);
        lastTok = tokens[pos - 1];
        continue;
      }

      if (t.type === 'punct' && t.value === '{') {
        if (isObjectBraceContext(lastTok)) {
          parseObjectLiteral(scope);
        } else {
          pos++;
          const blk = createScope('block', scope);
          parseBlockBody(blk);
          if (isP('}')) pos++;
        }
        lastTok = tokens[pos - 1];
        continue;
      }

      if (t.type === 'punct' && (t.value === '.' || t.value === '?.')) {
        lastTok = t;
        pos++;
        if (peek() && (peek().type === 'ident' || peek().type === 'keyword' || peek().type === 'private_ident')) {
          lastTok = peek();
          pos++;
        }
        continue;
      }

      if (t.type === 'keyword' && t.value === 'typeof') {
        lastTok = t;
        pos++;
        if (isId() && !(isP('.', 1) || isP('?.', 1) || isP('[', 1))) {
          typeofGuarded.add(peek().value);
          lastTok = peek();
          pos++;
        }
        continue;
      }

      if (t.type === 'ident') {
        recordRef(t, scope, pos);
      }
      lastTok = t;
      pos++;
    }
  }

  function parseSingleStatement(scope) {
    if (isP('{')) {
      pos++;
      parseBlockBody(scope);
      if (isP('}')) pos++;
      return;
    }
    if (isK('if') || isK('while')) {
      pos++;
      if (isP('(')) {
        pos++;
        parseExpressionUntil(scope, [')']);
        if (isP(')')) pos++;
      }
      parseSingleStatement(scope);
      if (isK('else')) { pos++; parseSingleStatement(scope); }
      return;
    }
    if (isK('for')) {
      pos++;
      const inner = createScope('block', scope);
      if (isP('(')) {
        pos++;
        if (isK('const') || isK('let') || isK('var')) {
          parseVarDecl(inner, true);
          if (isId('of') || isK('in')) pos++;
        }
        parseExpressionUntil(inner, [')']);
        if (isP(')')) pos++;
      }
      parseSingleStatement(inner);
      return;
    }
    if (isK('const') || isK('let') || isK('var')) {
      parseVarDecl(scope, false);
      if (isP(';')) pos++;
      return;
    }
    parseExpressionUntil(scope, [';', '}']);
    if (isP(';')) pos++;
  }

  parseBlockBody(moduleScope);
  return { moduleScope, refs, typeofGuarded, runtimeReads, runtimeWrites };
}

export function auditUndeclaredSource(source, filePath = '<memory>', opts = {}) {
  const tokens = tokenize(source);
  const { refs, typeofGuarded } = analyzeTokens(tokens);
  const hasThreeImport = /\bimport\b[\s\S]*?\bTHREE\b/.test(source);
  const extraGlobals = new Set(opts.extraGlobals || []);
  // Files that do NOT import THREE and are not classic scripts should NOT treat bare THREE as a global
  const allowThree = opts.allowThree === true;

  const violations = [];
  const seen = new Set();
  for (const r of refs) {
    if (isDeclared(r.scope, r.name)) continue;
    if (extraGlobals.has(r.name)) continue;
    if (typeofGuarded.has(r.name)) continue;
    if (r.name === 'THREE' && !allowThree && !hasThreeImport) {
      const key = `${r.line}:${r.name}`;
      if (seen.has(key)) continue;
      seen.add(key);
      violations.push({
        file: filePath,
        line: r.line,
        rule: 'no-undef',
        name: r.name,
        message: `'THREE' is not imported in this ES module`,
        fix: `Use 'rt.THREE' (in _rt modules) or add \`import * as THREE from 'three';\``
      });
      continue;
    }
    if (BROWSER_GLOBALS.has(r.name)) continue;
    const key = `${r.line}:${r.name}`;
    if (seen.has(key)) continue;
    seen.add(key);
    violations.push({
      file: filePath,
      line: r.line,
      rule: 'no-undef',
      name: r.name,
      message: `'${r.name}' is not defined in this scope (would throw ReferenceError at runtime)`,
      fix: `Declare '${r.name}', destructure it from params/deps, or prefix with 'rt.' if it belongs on the game runtime`
    });
  }
  return violations;
}

export function extractGameRtKeyInfo(gameSrc) {
  const tokens = tokenize(gameSrc);
  const keys = new Set();
  const getters = new Set();
  const setters = new Set();

  // 1) Find `const _rt = { ... };`
  for (let i = 0; i < tokens.length - 3; i++) {
    if (tokens[i].type === 'ident' && tokens[i].value === '_rt' &&
        tokens[i + 1].type === 'punct' && tokens[i + 1].value === '=' &&
        tokens[i + 2].type === 'punct' && tokens[i + 2].value === '{') {
      let depth = 0;
      let j = i + 3;
      while (j < tokens.length) {
        const t = tokens[j];
        if (t.type === 'punct' && t.value === '{') { depth++; j++; continue; }
        if (t.type === 'punct' && t.value === '}') {
          if (depth === 0) break;
          depth--; j++; continue;
        }
        if (depth === 0) {
          // Top-level property of `_rt`
          if (t.type === 'ident' && (t.value === 'get' || t.value === 'set') &&
              tokens[j + 1] && (tokens[j + 1].type === 'ident' || tokens[j + 1].type === 'keyword') &&
              tokens[j + 2]?.type === 'punct' && tokens[j + 2].value === '(') {
            const propName = tokens[j + 1].value;
            keys.add(propName);
            if (t.value === 'get') getters.add(propName);
            else setters.add(propName);
            // Skip to matching `}` of getter/setter body
            j += 2;
            let pd = 0;
            while (j < tokens.length) {
              if (tokens[j].type === 'punct' && tokens[j].value === '(') pd++;
              else if (tokens[j].type === 'punct' && tokens[j].value === ')') { pd--; if (pd === 0) { j++; break; } }
              j++;
            }
            if (tokens[j]?.type === 'punct' && tokens[j].value === '{') {
              let bd = 0;
              while (j < tokens.length) {
                if (tokens[j].type === 'punct' && tokens[j].value === '{') bd++;
                else if (tokens[j].type === 'punct' && tokens[j].value === '}') { bd--; if (bd === 0) { j++; break; } }
                j++;
              }
            }
            continue;
          }
          if ((t.type === 'ident' || t.type === 'keyword') &&
              tokens[j + 1]?.type === 'punct' && (tokens[j + 1].value === ':' || tokens[j + 1].value === ',' || tokens[j + 1].value === '}' || tokens[j + 1].value === '(')) {
            keys.add(t.value);
            if (tokens[j + 1].value === ':') {
              // Skip value until top-level `,` or `}`
              j += 2;
              let nested = 0;
              while (j < tokens.length) {
                const tk = tokens[j];
                if (tk.type === 'punct' && (tk.value === '(' || tk.value === '[' || tk.value === '{')) nested++;
                else if (tk.type === 'punct' && (tk.value === ')' || tk.value === ']')) nested--;
                else if (tk.type === 'punct' && tk.value === '}') { if (nested === 0) break; nested--; }
                else if (tk.type === 'punct' && tk.value === ',' && nested === 0) { j++; break; }
                j++;
              }
              continue;
            }
          }
        }
        j++;
      }
      break;
    }
  }

  // 2) Also pick up any direct `_rt.<prop> = ...` assignments in game.js
  for (let i = 0; i < tokens.length - 3; i++) {
    if (tokens[i].type === 'ident' && tokens[i].value === '_rt' &&
        tokens[i + 1].type === 'punct' && tokens[i + 1].value === '.' &&
        (tokens[i + 2].type === 'ident' || tokens[i + 2].type === 'keyword') &&
        tokens[i + 3].type === 'punct' && tokens[i + 3].value === '=') {
      keys.add(tokens[i + 2].value);
    }
  }

  const readonlyKeys = new Set([...getters].filter((k) => !setters.has(k)));
  return { keys, readonlyKeys };
}

export function extractGameRtKeys(gameSrc) {
  return extractGameRtKeyInfo(gameSrc).keys;
}

function findRuntimeParamName(source) {
  const m = source.match(/export\s+function\s+create[A-Z][A-Za-z0-9_]*\s*\(\s*(rt|ctx)\b/);
  return m ? m[1] : null;
}

export function auditRuntimeContractSource(moduleSources, gameSrc) {
  const { keys: definedKeys, readonlyKeys } = extractGameRtKeyInfo(gameSrc);
  const allModuleWrites = new Set();
  const pendingReads = [];
  const violations = [];
  const seenRo = new Set();

  for (const { file, source } of moduleSources) {
    const tokens = tokenize(source);
    const param = findRuntimeParamName(source);
    if (param) {
      const { runtimeReads, runtimeWrites } = analyzeTokens(tokens, { trackRuntimeParam: param });
      for (const w of runtimeWrites) allModuleWrites.add(w);
      for (const r of runtimeReads) pendingReads.push({ file, param, prop: r.prop, line: r.line });
    }
    /* Guard: forbid writing to getter-only _rt properties across ALL module functions taking rt/ctx */
    const checkParam = param || (/\bfunction\s+[A-Za-z0-9_$]+\s*\(\s*rt\b/.test(source) ? 'rt' : null);
    if (checkParam) {
      for (let i = 0; i < tokens.length - 3; i++) {
        if (tokens[i].type === 'ident' && tokens[i].value === checkParam &&
            tokens[i + 1].type === 'punct' && tokens[i + 1].value === '.' &&
            (tokens[i + 2].type === 'ident' || tokens[i + 2].type === 'keyword') &&
            tokens[i + 3].type === 'punct' &&
            (tokens[i + 3].value === '=' || tokens[i + 3].value === '+=' || tokens[i + 3].value === '-=' || tokens[i + 3].value === '++' || tokens[i + 3].value === '--')) {
          const prop = tokens[i + 2].value;
          if (readonlyKeys.has(prop)) {
            const rk = `${file}:${tokens[i + 2].line}:${prop}`;
            if (!seenRo.has(rk)) {
              seenRo.add(rk);
              violations.push({
                file,
                line: tokens[i + 2].line,
                rule: 'readonly-rt-write',
                name: `${checkParam}.${prop}`,
                message: `Cannot assign to getter-only _rt property '${prop}' (throws TypeError in strict mode)`,
                fix: `Do not reassign '${checkParam}.${prop}'; add a setter on _rt in v2/js/game.js or remove the assignment`
              });
            }
          }
        }
      }
    }
  }
  const seen = new Set();
  for (const item of pendingReads) {
    if (definedKeys.has(item.prop) || allModuleWrites.has(item.prop)) continue;
    const key = `${item.file}:${item.line}:${item.prop}`;
    if (seen.has(key)) continue;
    seen.add(key);
    violations.push({
      file: item.file,
      line: item.line,
      rule: 'rt-missing-prop',
      name: `${item.param}.${item.prop}`,
      message: `${item.param}.${item.prop} is not defined on _rt in v2/js/game.js`,
      fix: `Expose '${item.prop}' on _rt in v2/js/game.js, or fix the property name on '${item.param}'`
    });
  }
  return { definedKeyCount: definedKeys.size, violations };
}


function stripSpecifierQuery(spec) {
  return spec.replace(/[?#].*$/, '');
}

function unquoteStringToken(val) {
  if (!val || val.length < 2) return '';
  return val.slice(1, -1);
}

function collectDeclNames(tokens, startIdx) {
  const names = [];
  let i = startIdx;
  let depth = 0;
  let expectingBinding = true;
  while (i < tokens.length) {
    const t = tokens[i];
    if (depth === 0 && t.type === 'punct' && t.value === ';') break;
    if (t.type === 'punct' && (t.value === '(' || t.value === '[' || t.value === '{')) {
      if (depth === 0 && expectingBinding && (t.value === '{' || t.value === '[')) {
        // Destructuring binding at top level
        let bd = 1;
        let j = i + 1;
        while (j < tokens.length && bd > 0) {
          const bt = tokens[j];
          if (bt.type === 'punct' && (bt.value === '{' || bt.value === '[' || bt.value === '(')) bd++;
          else if (bt.type === 'punct' && (bt.value === '}' || bt.value === ']' || bt.value === ')')) bd--;
          else if (bd === 1 && bt.type === 'ident') {
            const next = tokens[j + 1];
            if (!next || next.type !== 'punct' || next.value !== ':') names.push(bt.value);
          }
          j++;
        }
        i = j;
        expectingBinding = false;
        continue;
      }
      depth++; i++; continue;
    }
    if (t.type === 'punct' && (t.value === ')' || t.value === ']' || t.value === '}')) {
      if (depth > 0) depth--;
      i++; continue;
    }
    if (depth === 0) {
      if (expectingBinding && t.type === 'ident') {
        names.push(t.value);
        expectingBinding = false;
      } else if (t.type === 'punct' && t.value === ',') {
        expectingBinding = true;
      } else if (t.type === 'keyword' && (t.value === 'export' || t.value === 'import' || t.value === 'function' || t.value === 'class' || t.value === 'const' || t.value === 'let' || t.value === 'var' || t.value === 'return')) {
        if (!expectingBinding) break;
      }
    }
    i++;
  }
  return { names, nextIdx: i };
}

export function extractModuleExports(source, absPath = null, cache = new Map(), visiting = new Set()) {
  const named = new Set();
  let hasDefault = false;
  const tokens = tokenize(source);
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    if (t.type !== 'keyword' || t.value !== 'export') continue;
    const n1 = tokens[i + 1];
    if (!n1) break;
    if (n1.type === 'keyword' && n1.value === 'default') {
      hasDefault = true;
      named.add('default');
      continue;
    }
    if (n1.type === 'ident' && n1.value === 'async' && tokens[i + 2]?.type === 'keyword' && tokens[i + 2].value === 'function') {
      let k = i + 3;
      if (tokens[k]?.type === 'punct' && tokens[k].value === '*') k++;
      if (tokens[k]?.type === 'ident') named.add(tokens[k].value);
      continue;
    }
    if (n1.type === 'keyword' && (n1.value === 'function' || n1.value === 'class')) {
      let k = i + 2;
      if (n1.value === 'function' && tokens[k]?.type === 'punct' && tokens[k].value === '*') k++;
      if (tokens[k]?.type === 'ident') named.add(tokens[k].value);
      continue;
    }
    if (n1.type === 'keyword' && (n1.value === 'const' || n1.value === 'let' || n1.value === 'var')) {
      const res = collectDeclNames(tokens, i + 2);
      for (const nm of res.names) named.add(nm);
      continue;
    }
    if (n1.type === 'punct' && n1.value === '{') {
      let k = i + 2;
      while (k < tokens.length && !(tokens[k].type === 'punct' && tokens[k].value === '}')) {
        const cur = tokens[k];
        if (cur.type === 'ident' || cur.type === 'keyword') {
          if (tokens[k + 1]?.type === 'ident' && tokens[k + 1].value === 'as' && tokens[k + 2] && (tokens[k + 2].type === 'ident' || tokens[k + 2].type === 'keyword')) {
            const exportedName = tokens[k + 2].value;
            named.add(exportedName);
            if (exportedName === 'default') hasDefault = true;
            k += 3;
            continue;
          }
          named.add(cur.value);
          if (cur.value === 'default') hasDefault = true;
        }
        k++;
      }
      continue;
    }
    if (n1.type === 'punct' && n1.value === '*') {
      if (tokens[i + 2]?.type === 'ident' && tokens[i + 2].value === 'as' && tokens[i + 3]?.type === 'ident') {
        named.add(tokens[i + 3].value);
      } else if (tokens[i + 2]?.type === 'ident' && tokens[i + 2].value === 'from' && tokens[i + 3]?.type === 'string' && absPath) {
        const relSpec = stripSpecifierQuery(unquoteStringToken(tokens[i + 3].value));
        if (relSpec.startsWith('.')) {
          const target = path.resolve(path.dirname(absPath), relSpec);
          if (fs.existsSync(target) && !visiting.has(target)) {
            const sub = getExportsForFile(target, cache, visiting);
            for (const nm of sub.named) {
              if (nm !== 'default') named.add(nm);
            }
          }
        }
      }
    }
  }
  return { named, hasDefault };
}

function getExportsForFile(absPath, cache, visiting) {
  const norm = path.resolve(absPath);
  if (cache.has(norm)) return cache.get(norm);
  visiting.add(norm);
  const src = fs.readFileSync(norm, 'utf8');
  const res = extractModuleExports(src, norm, cache, visiting);
  visiting.delete(norm);
  cache.set(norm, res);
  return res;
}

export function auditEsmImportsForSource(source, filePath, absPath, exportCache = new Map()) {
  const violations = [];
  const tokens = tokenize(source);
  const baseDir = path.dirname(path.resolve(absPath));

  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    if (t.type !== 'keyword' || t.value !== 'import') continue;
    const next = tokens[i + 1];
    if (!next) break;
    // Skip import.meta
    if (next.type === 'punct' && next.value === '.') continue;
    // Dynamic import('./foo.js')
    if (next.type === 'punct' && next.value === '(') {
      const arg = tokens[i + 2];
      const close = tokens[i + 3];
      if (arg?.type === 'string' && close?.type === 'punct' && close.value === ')') {
        const spec = stripSpecifierQuery(unquoteStringToken(arg.value));
        if (spec.startsWith('.')) {
          const target = path.resolve(baseDir, spec);
          if (!fs.existsSync(target)) {
            violations.push({
              file: filePath,
              line: arg.line,
              rule: 'esm-missing-file',
              name: spec,
              message: `Dynamic import target '${spec}' does not exist`,
              fix: `Fix the relative path '${spec}' in ${filePath}:${arg.line} or create the missing module`
            });
          }
        }
      }
      continue;
    }

    // Static import: side-effect `import './foo.js'`
    let wantDefault = false;
    const wantNamed = [];
    let specTok = null;
    if (next.type === 'string') {
      specTok = next;
    } else {
      let k = i + 1;
      if (tokens[k]?.type === 'ident') {
        wantDefault = true;
        k++;
        if (tokens[k]?.type === 'punct' && tokens[k].value === ',') k++;
      }
      if (tokens[k]?.type === 'punct' && tokens[k].value === '*') {
        // namespace import `* as ns`
        while (k < tokens.length && !(tokens[k].type === 'ident' && tokens[k].value === 'from')) k++;
      } else if (tokens[k]?.type === 'punct' && tokens[k].value === '{') {
        k++;
        while (k < tokens.length && !(tokens[k].type === 'punct' && tokens[k].value === '}')) {
          const cur = tokens[k];
          if (cur.type === 'ident' || cur.type === 'keyword') {
            wantNamed.push({ name: cur.value, line: cur.line });
            if (tokens[k + 1]?.type === 'ident' && tokens[k + 1].value === 'as' && tokens[k + 2]) {
              k += 3;
              continue;
            }
          }
          k++;
        }
        if (tokens[k]?.type === 'punct' && tokens[k].value === '}') k++;
      }
      if (tokens[k]?.type === 'ident' && tokens[k].value === 'from' && tokens[k + 1]?.type === 'string') {
        specTok = tokens[k + 1];
      }
    }

    if (!specTok) continue;
    const rawSpec = unquoteStringToken(specTok.value);
    const cleanSpec = stripSpecifierQuery(rawSpec);
    if (!cleanSpec.startsWith('.')) continue;

    const targetAbs = path.resolve(baseDir, cleanSpec);
    const targetRel = path.relative(process.cwd(), targetAbs).replace(/\\/g, '/');
    if (!fs.existsSync(targetAbs)) {
      violations.push({
        file: filePath,
        line: specTok.line,
        rule: 'esm-missing-file',
        name: cleanSpec,
        message: `Imported module '${cleanSpec}' does not exist (resolved: ${targetRel})`,
        fix: `Correct the import path in ${filePath}:${specTok.line} or create '${targetRel}'`
      });
      continue;
    }

    const exportsInfo = getExportsForFile(targetAbs, exportCache, new Set());
    if (wantDefault && !exportsInfo.hasDefault) {
      violations.push({
        file: filePath,
        line: specTok.line,
        rule: 'esm-missing-default',
        name: 'default',
        message: `Module '${targetRel}' has no default export`,
        fix: `Use named import from '${cleanSpec}' or add 'export default' in ${targetRel}`
      });
    }
    for (const item of wantNamed) {
      if (!exportsInfo.named.has(item.name)) {
        violations.push({
          file: filePath,
          line: item.line,
          rule: 'esm-missing-export',
          name: item.name,
          message: `'${item.name}' is not exported by '${targetRel}' (imported from '${cleanSpec}')`,
          fix: `Export '${item.name}' from ${targetRel} or import it from the module that actually exports it`
        });
      }
    }
  }
  return violations;
}


export function auditUnreachableAfterReturn(source, filePath = '<memory>') {
  const tokens = tokenize(source);
  const violations = [];
  const stack = [];
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    const prev = i > 0 ? tokens[i - 1] : null;
    if (t.type === 'punct' && t.value === '{') {
      const isObj = prev && ((prev.type === 'punct' && ['=', '(', '[', ',', ':', '?', '&&', '||', '??', '+', '-', '!'].includes(prev.value)) || (prev.type === 'keyword' && ['return', 'case', 'in', 'of', 'typeof', 'void', 'delete', 'throw', 'yield', 'await'].includes(prev.value)));
      const isSwitch = prev && prev.type === 'punct' && prev.value === ')' && (() => {
        let d = 0;
        for (let k = i - 1; k >= 0; k--) {
          if (tokens[k].type === 'punct' && tokens[k].value === ')') d++;
          else if (tokens[k].type === 'punct' && tokens[k].value === '(') {
            d--;
            if (d === 0) return tokens[k - 1]?.type === 'keyword' && tokens[k - 1].value === 'switch';
          }
        }
        return false;
      })();
      stack.push({ isStmtBlock: !isObj && !isSwitch, depthParen: 0, terminated: false, reported: false });
      continue;
    }
    if (t.type === 'punct' && t.value === '}') {
      if (stack.length) stack.pop();
      continue;
    }
    const top = stack.length ? stack[stack.length - 1] : null;
    if (!top || !top.isStmtBlock) continue;
    if (t.type === 'punct' && (t.value === '(' || t.value === '[')) { top.depthParen++; continue; }
    if (t.type === 'punct' && (t.value === ')' || t.value === ']')) { if (top.depthParen > 0) top.depthParen--; continue; }
    if (top.depthParen > 0) continue;

    if (top.terminated) {
      if (t.type === 'punct' && t.value === ';') continue;
      if (t.type === 'keyword' && t.value === 'function') {
        top.terminated = false;
        continue;
      }
      if (!top.reported) {
        top.reported = true;
        violations.push({
          file: filePath,
          line: t.line,
          rule: 'unreachable-after-return',
          name: t.value,
          message: `Unreachable code after unconditional 'return' statement`,
          fix: `Delete the dead code after 'return' in ${filePath}:${t.line}`
        });
      }
      continue;
    }

    if (t.type === 'keyword' && t.value === 'return') {
      const isUncond = !prev || (prev.type === 'punct' && (prev.value === '{' || prev.value === ';' || prev.value === '}'));
      if (!isUncond) continue;
      let j = i + 1;
      let d = 0;
      const retLine = t.line;
      while (j < tokens.length) {
        const tk = tokens[j];
        if (d === 0 && tk.type === 'punct' && tk.value === ';') { i = j; break; }
        if (d === 0 && tk.type === 'punct' && tk.value === '}') { i = j - 1; break; }
        if (d === 0 && j === i + 1 && tk.line > retLine) { i = j - 1; break; }
        if (tk.type === 'punct' && (tk.value === '(' || tk.value === '[' || tk.value === '{')) d++;
        else if (tk.type === 'punct' && (tk.value === ')' || tk.value === ']' || tk.value === '}')) { if (d > 0) d--; }
        j++;
      }
      top.terminated = true;
    }
  }
  return violations;
}

export function auditUnusedImportsForSource(source, filePath = '<memory>') {
  const tokens = tokenize(source);
  const violations = [];
  const imports = [];
  const importTokenRanges = [];

  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    if (t.type !== 'keyword' || t.value !== 'import') continue;
    const next = tokens[i + 1];
    if (!next || (next.type === 'punct' && (next.value === '.' || next.value === '(')) || next.type === 'string') continue;
    let k = i + 1;
    if (tokens[k]?.type === 'ident') {
      k++;
      if (tokens[k]?.type === 'punct' && tokens[k].value === ',') k++;
    }
    if (tokens[k]?.type === 'punct' && tokens[k].value === '{') {
      k++;
      while (k < tokens.length && !(tokens[k].type === 'punct' && tokens[k].value === '}')) {
        const cur = tokens[k];
        if (cur.type === 'ident' || cur.type === 'keyword') {
          if (tokens[k + 1]?.type === 'ident' && tokens[k + 1].value === 'as' && tokens[k + 2]?.type === 'ident') {
            imports.push({ name: tokens[k + 2].value, line: tokens[k + 2].line });
            k += 3;
            continue;
          }
          imports.push({ name: cur.value, line: cur.line });
        }
        k++;
      }
      if (tokens[k]?.type === 'punct' && tokens[k].value === '}') k++;
      importTokenRanges.push([i, k + 2]);
    }
  }
  if (imports.length === 0) return violations;

  const used = new Set();
  for (let i = 0; i < tokens.length; i++) {
    let inImp = false;
    for (let r = 0; r < importTokenRanges.length; r++) {
      if (i >= importTokenRanges[r][0] && i <= importTokenRanges[r][1]) { inImp = true; break; }
    }
    if (inImp) continue;
    const t = tokens[i];
    if (t.type === 'ident') {
      const prev = i > 0 ? tokens[i - 1] : null;
      if (prev && prev.type === 'punct' && prev.value === '.') continue;
      used.add(t.value);
    }
  }

  for (const imp of imports) {
    if (!used.has(imp.name)) {
      violations.push({
        file: filePath,
        line: imp.line,
        rule: 'unused-import',
        name: imp.name,
        message: `Imported symbol '${imp.name}' is never used`,
        fix: `Remove unused import '${imp.name}' in ${filePath}:${imp.line}`
      });
    }
  }
  return violations;
}

function walkJs(dir) {
  const out = [];
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) out.push(...walkJs(full));
    else if (ent.name.endsWith('.js')) out.push(full);
  }
  return out.sort();
}

export function auditJsDir(jsDir = path.resolve('v2/js')) {
  const files = walkJs(jsDir);
  const violations = [];
  const moduleSources = [];
  const exportCache = new Map();
  let gameSrc = null;

  for (const fp of files) {
    const src = fs.readFileSync(fp, 'utf8');
    const rel = path.relative(process.cwd(), fp).replace(/\\/g, '/');
    violations.push(...auditUndeclaredSource(src, rel));
    violations.push(...auditUnreachableAfterReturn(src, rel));
    violations.push(...auditUnusedImportsForSource(src, rel));
    violations.push(...auditEsmImportsForSource(src, rel, fp, exportCache));
    if (rel === 'v2/js/game.js') gameSrc = src;
    else if (rel.startsWith('v2/js/modules/')) moduleSources.push({ file: rel, source: src });
  }

  let definedKeyCount = 0;
  if (gameSrc) {
    const rtRes = auditRuntimeContractSource(moduleSources, gameSrc);
    definedKeyCount = rtRes.definedKeyCount;
    violations.push(...rtRes.violations);
  }

  return { filesScanned: files.length, definedKeyCount, violations };
}

export function formatJsViolations(violations) {
  return violations
    .map((v) => `  ${v.file}:${v.line} [${v.rule}] ${v.message}\n    fix: ${v.fix}`)
    .join('\n');
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (isMain) {
  const target = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve('v2/js');
  const { filesScanned, definedKeyCount, violations } = auditJsDir(target);
  if (violations.length > 0) {
    console.error(`JS STATIC AUDIT FAILED: ${violations.length} violation(s) across ${filesScanned} file(s):`);
    console.error(formatJsViolations(violations));
    process.exit(1);
  }
  console.log(`JS STATIC AUDIT PASSED: 0 undeclared-identifier, _rt contract, or ESM import/export violations (${filesScanned} files, ${definedKeyCount} _rt keys).`);
}
