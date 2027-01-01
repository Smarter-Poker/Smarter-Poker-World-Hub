/**
 * In the installed iPhone app every page must claim the whole screen. 2026-12-31:
 * Messenger declared its own viewport without viewport-fit=cover. Moving between it
 * and any other page changed the screen area while the app ran, and iOS drew the
 * page one status bar away from where taps landed: Hub, Back and the bottom menu
 * did nothing. Found on a real iPhone 15; no simulator shows it.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true })
  .flatMap((entry) => (entry.isDirectory() ? walk(path.join(dir, entry.name)) : [path.join(dir, entry.name)]));

test('no page inside the app changes the viewport the app opened with', () => {
  const app = fs.readFileSync(path.join(root, 'pages/_app.js'), 'utf8');
  assert.match(app, /'width=device-width, initial-scale=1, viewport-fit=cover'/);
  const wrong = [];
  const pages = walk(path.join(root, 'pages/hub')).filter((name) => /\.jsx?$/.test(name));
  assert.ok(pages.length > 100, `only ${pages.length} pages were read`);
  for (const file of pages) {
    for (const [tag] of fs.readFileSync(file, 'utf8').matchAll(/<meta[^>]*name=["']viewport["'][^>]*>/g)) {
      if (!tag.includes('content="width=device-width, initial-scale=1, viewport-fit=cover"')) wrong.push(path.relative(root, file));
    }
  }
  assert.deepEqual(wrong, [], 'use the viewport _app.js already declares');
});

test('Messenger stops focus zoom with text size, not with its own viewport', () => {
  const page = fs.readFileSync(path.join(root, 'pages/hub/messenger.js'), 'utf8');
  assert.doesNotMatch(page, /name="viewport"/);
  assert.match(page, /input, textarea, select, \[contenteditable="true"\] \{\s*font-size: 16px !important;/);
});

test('Messenger undoes the scroll iOS leaves behind when the keyboard closes', () => {
  const page = fs.readFileSync(path.join(root, 'pages/hub/messenger.js'), 'utf8');
  assert.match(page, /document\.addEventListener\('focusout', settle\)/);
  assert.match(page, /if \(!typing && window\.innerWidth < 768 && window\.scrollY > 0\) window\.scrollTo\(0, 0\)/);
});

test('a page shorter than the iPhone screen still reaches the bottom of it', () => {
  const css = fs.readFileSync(path.join(root, 'src/index.css'), 'utf8');
  assert.match(css, /display-mode: standalone\) \{\s*html \{\s*min-height: max\(100%, min\(var\(--sp-screen-height, 0px\), calc\(env\(safe-area-inset-top, 0px\) \* 1000\)\)\);/);
  const nav = fs.readFileSync(path.join(root, 'src/components/ui/BottomNavBar.jsx'), 'utf8');
  assert.match(nav, /navigator\?\.standalone !== true/);
  assert.match(nav, /setProperty\('--sp-screen-height'/);
});

test('the Training arena leaves room for the status bar it now draws under', () => {
  const page = fs.readFileSync(path.join(root, 'pages/hub/training/arena/[gameId].js'), 'utf8');
  assert.match(page, /data-testid="arena-status-bar-space" style=\{\{ height: 'env\(safe-area-inset-top, 0px\)'/);
});
