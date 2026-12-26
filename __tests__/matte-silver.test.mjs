import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import postcss from 'postcss';
import matte from '../scripts/matte-silver.cjs';
import config from '../postcss.config.js';
test('World Hub builds the frame theme', () => {
  assert.ok(Object.keys(config.plugins).some(key => key.endsWith('/matte-silver.cjs')));
});

const input = `
  .row { border: 5px solid transparent; border-image: url('/chrome-row.webp') 13 / 6px stretch; border-radius: 0; }
  .tab::after { border-image-source: var(--vlc-stat) !important; }
  .other { border-image: url('/button.png') 12 fill; }
  .contrast { border-image: none !important; }
`;
test('Matte Silver V2 preserves spacing, pseudo elements and header/footer fallbacks', async () => {
  const { css } = await postcss([matte()]).process(input, { from: undefined });
  assert.ok(css.includes('border: 5px solid transparent'));
  assert.ok(css.includes("border-image: var(--sd-body-image, url('/chrome-row.webp') 13 / 6px stretch)"));
  assert.ok(css.includes('border-radius: var(--sd-body-radius, 0)'));
  assert.ok(css.includes('border-image-source: var(--sd-body-image, var(--vlc-stat)) !important'));
  assert.ok(css.includes('outline: var(--sd-body-outline, revert) !important'));
  assert.ok(css.includes(".other { border-image: url('/button.png') 12 fill; }"));
  assert.ok(css.includes('.contrast { border-image: none !important; }'));
  const tokens = readFileSync('styles/smarterdesign.css', 'utf8');
  assert.ok(tokens.includes('--sd-body-outline: 2px solid #a3b2be'));
  assert.ok(tokens.includes('--sd-body-radius: 10px'));
  assert.ok(tokens.includes(':is(header, footer,'));
  assert.doesNotMatch(tokens.split('/* Matte Silver V2.')[1], /\n:focus-visible\s*\{/);
  assert.ok(tokens.includes('--sd-body-image: initial'));
});

test('Marketplace listing, detail and account surfaces compile with V2 corners and stroke', async () => {
  for (const module of [
    'diamond-store/SmarterStoreShowcase', 'diamond-store/DiamondStoreShell',
    'store/MarketplaceDetailExperience', 'store/MarketplaceSubpageShell',
    'store/MarketplaceCommerceNav', 'store/VipMembershipPage',
  ]) {
    const source = readFileSync('src/components/' + module + '.module.css', 'utf8');
    const { root } = await postcss([matte()]).process(source, { from: undefined });
    let frames = 0;
    root.walkDecls('border-image', (decl) => {
      if (!decl.value.includes('chrome-')) return;
      frames++;
      assert.ok(decl.value.startsWith('var(--sd-body-image,'), module);
      for (const token of ['--sd-body-radius', '--sd-body-outline', '--sd-body-offset']) {
        assert.ok(decl.parent.nodes.some(node => node.value?.startsWith('var(' + token + ',')), module);
      }
    });
    assert.ok(frames > 0, module);
  }
});
