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

test('training controls inherit silver while the image header stays protected', () => {
  const css = readFileSync('styles/smarterdesign.css', 'utf8').split('/* Matte Silver V2.').pop();
  assert.match(css, /\.sp-training-image-header/);
  assert.doesNotMatch(css, /\.sp-training-head\b/);
  const board = readFileSync('src/components/training/academy/AcademyStudyGroupBoard.jsx', 'utf8');
  assert.doesNotMatch(board, /Back To Poker Academy/);
  assert.match(board, /Sign In To Start Or Join/);
});

test('personal and creator collections use flowing titles and readable text', () => {
  for (const file of ['pages/hub/reels/saved.js', 'pages/hub/reels/my-reels.js',
    'src/components/video-rights/VideoCreatorRightsConsole.jsx']) {
    assert.match(readFileSync(file, 'utf8'), /<VideoLibraryConsole\s+responsive\b/);
  }
  const css = readFileSync('src/components/video-library/console/VideoLibraryConsole.module.css', 'utf8');
  assert.match(css, /\.workspace \.dataFace\s*\{[^}]*white-space: normal/);
  assert.doesNotMatch(css, /#ffd700/i);
});

test('signed-out Creator Studio offers sign-in without a failed request or ledger actions', () => {
  const source = readFileSync('src/components/video-rights/VideoCreatorRightsConsole.jsx', 'utf8');
  assert.match(source, /if \(authReady && user\?\.id\) load\(\)/);
  assert.match(source, /signedOut \? 'Sign In Required'/);
  assert.match(source, /signedOut \? 'cap' : 'plates'/);
});

test('long archive identifiers can wrap on phones without truncation', () => {
  const report = readFileSync('pages/research/[slug].js', 'utf8');
  const links = report.slice(report.indexOf("flexWrap: 'wrap'"), report.indexOf('{report.swhid ||', report.indexOf('<main')));
  assert.match(links, /overflowWrap: 'anywhere'/);
  assert.doesNotMatch(links, /textOverflow: 'ellipsis'/);
});

test('recent artwork clips to the same curve as the compiled silver frame', async () => {
  const source = readFileSync('src/world/WorldHubLayout.module.css', 'utf8');
  const { root } = await postcss([matte()]).process(source, { from: undefined });
  const card = '.recentCards > li > :is(a, button)';
  const property = (selector, name) => root.nodes.find(rule => rule.selector === selector)
    ?.nodes.find(decl => decl.prop === name)?.value;
  assert.equal(property(card, 'overflow'), 'hidden');
  for (const selector of [card, card + '::after']) {
    assert.match(property(selector, 'border-radius'), /^var\(--sd-body-radius,/);
  }
  assert.match(property(card + '::after', 'outline'), /^var\(--sd-body-outline,/);
});
