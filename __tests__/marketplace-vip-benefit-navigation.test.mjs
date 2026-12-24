import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';

const root = resolve(import.meta.dirname, '..');
const read = (path) => readFileSync(resolve(root, path), 'utf8');
const page = read('pages/hub/diamond-store.js');
const wall = read('src/components/vip/VipWall.jsx');

test('the VIP page keeps its same-page targets: the wall and the questions', () => {
  assert.match(wall, /id="vip-wall"/);
  assert.match(read('src/components/vip/VipKit.jsx'), /href="\/hub\/vip-membership#vip-wall"/);
  assert.match(page, /helpHref="#vip-faq"/);
  assert.match(page, /id="vip-faq"/);
});

test('VIP controls retain touch targets, visible keyboard focus and clear scroll targets', () => {
  const styles = read('src/components/store/VipMembershipPage.module.css');
  assert.match(styles, /\.action, \.heroAction[\s\S]*?min-height: 50px/);
  assert.match(read('src/components/diamond-store/DiamondStoreShell.module.css'), /:focus-visible/);
  assert.match(styles, /\.faq summary:focus-visible/);
  assert.match(styles, /scroll-margin-top: 120px/);
  assert.match(read('src/components/vip/VipWall.module.css'), /\.wall \{[^}]*scroll-margin-top/);
});
