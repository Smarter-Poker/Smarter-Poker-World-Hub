// A dialog puts focus on its first control a moment after it opens. Until
// 2026-12-24 it did so even when somebody had already reached a field, so the
// rest of what they typed went somewhere else. World Hub run 51650156008
// (WebKit) sent a game without the name typed into it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const source = readFileSync(new URL('../src/hooks/useAccessibleDialog.js', import.meta.url), 'utf8')
  .replace(/^import .*$/gm, '')
  .replace('export default function', 'return function');

function openDialog() {
  const el = (name, parent = null) => ({
    name, parentElement: parent, children: [], isConnected: true,
    contains(node) { for (let n = node; n; n = n.parentElement) if (n === this) return true; return false; },
    querySelector: () => null, querySelectorAll: () => [],
    focus() { document.activeElement = this; },
  });
  const body = el('body');
  const root = el('dialog', body);
  const first = el('date', root);
  const other = el('game name', root);
  const opener = el('opener', body);
  const document = {
    body, activeElement: opener, contains: () => true,
    addEventListener() {}, removeEventListener() {},
  };
  const timers = [];
  const window = { setTimeout: (fn) => timers.push(fn), clearTimeout() {} };
  const refs = [];
  const effects = [];
  const hook = new Function('useEffect', 'useRef', 'acquireScrollLock', 'document', 'window', source)(
    (fn) => effects.push(fn),
    (current) => { refs.push({ current }); return refs.at(-1); },
    () => () => {}, document, window,
  );
  const { dialogRef, initialFocusRef } = hook({ open: true, onClose() {} });
  dialogRef.current = root;
  initialFocusRef.current = first;
  effects.forEach((fn) => fn());
  return { document, root, first, other, runTimers: () => timers.forEach((fn) => fn()) };
}

test('an opening dialog focuses its first control', () => {
  const d = openDialog();
  d.runTimers();
  assert.equal(d.document.activeElement, d.first);
});

test('the dialog box itself holding focus is not somebody using a field', () => {
  const d = openDialog();
  d.root.focus();
  d.runTimers();
  assert.equal(d.document.activeElement, d.first);
});

test('a field somebody already reached keeps focus', () => {
  const d = openDialog();
  d.other.focus();
  d.runTimers();
  assert.equal(d.document.activeElement, d.other);
});
