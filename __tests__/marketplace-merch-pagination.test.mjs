import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';

const root = resolve(import.meta.dirname, '..');
const component = readFileSync(resolve(root, 'src/components/store/MerchStore.jsx'), 'utf8');
const styles = readFileSync(resolve(root, 'src/components/store/MerchStore.module.css'), 'utf8');

test('merch discovery renders a bounded first page and expands without discarding filters', () => {
  assert.match(component, /const MERCH_PAGE_SIZE = 12/);
  assert.match(component, /visibleProducts\.slice\(0, visibleLimit\)/);
  assert.match(component, /setVisibleLimit\(MERCH_PAGE_SIZE\)/);
  assert.match(component, /categoryFilter, focusProductId, searchQuery, sortMode/);
  assert.match(component, /Load More Products \(\{visibleProducts\.length - pagedProducts\.length\} Remaining\)/);
  assert.match(component, /catalog_page_loaded/);
});

test('detail mode remains a single-product surface and the load control is accessible', () => {
  assert.match(component, /detailMode \? visibleProducts : visibleProducts\.slice/);
  assert.match(component, /!detailMode && pagedProducts\.length < visibleProducts\.length/);
  assert.match(component, /type="button"[\s\S]*loadMoreControl/);
  assert.match(styles, /\.loadMoreControl/);
});

test('preview selection cannot expose seed prices, purchase links or wishlist actions', () => {
  const selection = component.slice(component.indexOf('const previewOrder ='), component.indexOf('function PreviewCollection'));
  const keys = [...selection.split('];')[0].matchAll(/'([a-z0-9-]+)'/g)].map((m) => m[1]);
  assert.equal(new Set(keys).size, 16);
  assert.ok(!keys.includes('stack-pressure-zip-hoodie'));
  assert.ok(!keys.includes('midnight-circuit-beanie'));
  const seed = readFileSync(resolve(root, 'src/data/diamondStoreData.js'), 'utf8');
  for (const key of keys) assert.ok(seed.includes(`id: '${key}'`), key);
  const viewer = component.slice(component.indexOf('function PreviewCollection'), component.indexOf('function errorCodeOf'));
  assert.match(viewer, /Not For Sale/);
  assert.doesNotMatch(viewer, /price|catalogId|href=|onBuy|onAddToCart|Wishlist|MerchProductCard/i);
  assert.match(component, /previews.filter\(\(item\) => !listed.has\(item.key\)\)/);
  assert.match(component, /if \(detailMode\) return products/);
  assert.match(component, /if \(detailMode && liveAvailabilityRequired\)/);
});

test('the photo stays part of the link throughout a press', () => {
  assert.match(styles, /\.openProduct::after\s*\{[^}]*position: absolute;[^}]*inset: 0;/);
  assert.match(styles, /\.actionControl:active:not\(:disabled\):not\(\.openProduct\)/);
  assert.match(styles, /\.productCard:has\(\.openProduct:active\)\s*\{[^}]*filter: brightness/);
  assert.doesNotMatch(styles, /\.openProduct:active\s*\{[^}]*(?:filter|transform):/);
});

test('illustrated filters use distinct navigation artwork and preserve catalog categories', () => {
  const seed = readFileSync(resolve(root, 'src/data/diamondStoreData.js'), 'utf8');
  const categories = ['apparel', 'headwear', 'tabletop', 'lifestyle', 'eyewear', 'accessories'];
  const positions = new Set();
  for (const category of categories) {
    assert.ok(seed.includes(`category: '${category}'`));
    const rule = styles.split(`.categoryArt[data-art='${category}']`)[1]?.split('}')[0];
    assert.ok(rule?.includes('background-position:'));
    positions.add(rule.trim());
  }
  assert.equal(positions.size, categories.length);
  assert.match(component, /categories\.map\(\(category\)[\s\S]*setCategoryFilter\(category\)[\s\S]*data-art=\{category\}/);
  assert.match(component, /categoryFilter === 'all'[\s\S]*setCategoryFilter\('all'\)/);
  const iconFile = 'collection-icons.webp';
  assert.ok(styles.includes(iconFile));
  assert.ok(!component.includes(iconFile), 'navigation art stays out of product image data');
  const bytes = readFileSync(resolve(root, 'public/images/merch/neural-steel', iconFile));
  assert.equal(bytes.toString('ascii', 8, 12), 'WEBP');
  assert.ok(bytes.length > 1024 && bytes.length < 200 * 1024);
});

test('filtered previews and lower merchandise controls share the content center', () => {
  assert.match(styles, /\.previewGrid\s*\{[^}]*flex-wrap: wrap;[^}]*justify-content: center;/);
  assert.match(styles, /\.storefront \.faq\s*\{[^}]*text-align: center;/);
  assert.match(styles, /\.storefront \.operatorRow\s*\{[^}]*justify-content: center;/);
  const footer = readFileSync(resolve(root, 'src/components/store/MarketplaceCommerceNav.module.css'), 'utf8');
  assert.match(footer, /\[data-marketplace-route='\/hub\/merch-store'\] \.rail\.pageFooter\s*\{[^}]*margin-inline: auto;/);
});
