import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { signatureMerch, spadeDecks, cuffedBeanies } from '../src/data/signatureMerch.mjs';
import { sortMerch } from '../src/lib/store/sortMerch.mjs';

test('each reviewed design has one distinct listing with artwork and no checkout identifiers', () => {
  assert.equal(signatureMerch.length, 51);
  assert.equal(new Set(signatureMerch.map(i => i.key)).size, 51);
  assert.equal(new Set(signatureMerch.map(i => i.image)).size, 51);
  const art = new Set();
  assert.deepEqual(spadeDecks.map(i => i.key), ['sapphire', 'platinum', 'onyx'].flatMap(color => ['poker-deck-' + color, 'poker-deck-' + color + '-wordmark']));
  for (const item of signatureMerch) {
    assert.equal(item.preview, true);
    assert.equal(item.priceUsd, undefined);
    assert.equal(item.catalogId, undefined);
    if (!spadeDecks.includes(item)) continue;
    assert.equal(item.category, 'tabletop');
    assert.equal(item.launchUsd, 25);
    const bytes = readFileSync(new URL('../public' + item.image, import.meta.url));
    assert.equal(bytes.toString('ascii', 8, 12), 'WEBP');
    art.add(bytes.toString('base64'));
  }
  assert.equal(art.size, 6);
  assert.equal(spadeDecks.filter(i => i.name.includes('Smarter.Poker') && i.description.includes('directional')).length, 3);
});

test('sort by displayed prices within sections, leaving unpriced concepts last', () => {
  const concept = { preview: true, priceUsd: 1 };
  const rows = [concept, ...signatureMerch, { priceUsd: 60 }, { priceUsd: 30 }];
  for (const [mode, prices] of [['price-low', [30, 60, 25, 79]], ['price-high', [60, 30, 79, 25]]]) {
    const sorted = sortMerch(rows, mode);
    assert.equal(sorted.at(-1), concept);
    assert.deepEqual([sorted[0].priceUsd, sorted[1].priceUsd, sorted[2].launchUsd, sorted.at(-2).launchUsd], prices);
    assert.deepEqual(sorted.filter(i => spadeDecks.includes(i)), spadeDecks);
  }
  assert.equal(rows[0], concept);
});

test('approved beanies retain their distinct artwork, price and one-line brand', () => {
  assert.deepEqual(cuffedBeanies.map(i => i.key), ['beanie-sapphire-black', 'beanie-platinum-navy', 'beanie-signature-charcoal']);
  const images = new Set();
  for (const item of cuffedBeanies) {
    assert.ok(signatureMerch.includes(item));
    assert.equal(item.category, 'headwear');
    assert.equal(item.launchUsd, 35);
    assert.match(item.name, /^Smarter[.]Poker Cuffed Beanie/);
    assert.ok(item.image.endsWith('/' + item.key + '.webp'));
    const bytes = readFileSync(new URL('../public' + item.image, import.meta.url));
    assert.equal(bytes.toString('ascii', 8, 12), 'WEBP');
    images.add(bytes.toString('base64'));
  }
  assert.equal(images.size, 3);
});

test('full-zip previews pair each approved fabric with its own $79 left chest design', () => {
  const items = signatureMerch.filter(i => i.key.startsWith('zip-'));
  assert.deepEqual(items.map(i => i.key), ['zip-sapphire-black', 'zip-platinum-navy', 'zip-sapphire-sandshell']);
  assert.deepEqual(items.map(i => i.name), ['Sapphire Black', 'Platinum Navy', 'Sapphire Sandshell'].map(
    finish => 'Smarter.Poker Full-Zip Hoodie · ' + finish
  ));
  const images = new Set();
  for (const item of items) {
    assert.equal(item.category, 'apparel');
    assert.equal(item.launchUsd, 79);
    assert.match(item.description, /Smarter[.]Poker .* on one line[.] Left chest embroidery .* LS14003/);
    assert.ok(item.image.endsWith('/' + item.key + '.webp'));
    const bytes = readFileSync(new URL('../public' + item.image, import.meta.url));
    assert.equal(bytes.toString('ascii', 8, 12), 'WEBP');
    images.add(bytes.toString('base64'));
  }
  assert.equal(images.size, 3);
});
