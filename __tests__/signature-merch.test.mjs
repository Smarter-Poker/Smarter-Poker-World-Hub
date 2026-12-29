import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { alternateMerchPhoto, merchArchive, signatureMerch, isStoreOption, spadeDecks, cuffedBeanies, teeChoice, teeColors } from '../src/data/signatureMerch.mjs';
import { premiumPolos } from '../src/data/signatureApparel.mjs';
import { sortMerch } from '../src/lib/store/sortMerch.mjs';

test('each reviewed design has one distinct listing with artwork and no checkout identifiers', () => {
  assert.equal(merchArchive.length, 225);
  assert.equal(new Set(merchArchive.map(i => i.key)).size, 225);
  assert.equal(new Set(merchArchive.map(i => i.backImage || i.image)).size, 225);
  const art = new Set();
  assert.deepEqual(spadeDecks.map(i => i.key), ['sapphire', 'platinum', 'onyx'].flatMap(color => ['poker-deck-' + color, 'poker-deck-' + color + '-wordmark']));
  for (const item of merchArchive) {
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

test('premium crewnecks use three approved Printful fronts at $69', () => {
  const items = signatureMerch.filter(item => item.key.startsWith('crew-'));
  assert.deepEqual(items.map(item => item.key), ['crew-smoke-sapphire', 'crew-sandshell-onyx', 'crew-cardinal-platinum']);
  const images = new Set();
  for (const item of items) {
    assert.equal(item.category, 'apparel');
    assert.equal(item.launchUsd, 69);
    assert.match(item.description, /Smarter\.Poker .*on one line.*Left chest embroidery on the Lane Seven LS14004.*Printful mockup/);
    assert.equal(item.image, `/images/merch/printful/${item.key}-front.webp`);
    const bytes = readFileSync(new URL('../public' + item.image, import.meta.url));
    assert.equal(bytes.toString('ascii', 8, 12), 'WEBP');
    images.add(bytes.toString('base64'));
  }
  assert.equal(images.size, 3);
});

test('all six $49 laptop sleeves offer both sizes and have separate Printful fronts under Accessories', () => {
  const items = signatureMerch.filter(item => item.key.startsWith('laptop-'));
  const finishes = ['Steel Grey Wordmark', 'Midnight Navy Wordmark', 'Black Wordmark',
    'Steel Grey Silver King', 'Midnight Navy Silver King', 'Black Silver King'];
  assert.deepEqual(items.map(item => item.name), finishes.map(finish => 'Smarter.Poker Laptop Sleeve · ' + finish));
  const images = new Set();
  for (const [index, item] of items.entries()) {
    assert.equal(item.key, 'laptop-0' + (index + 1));
    assert.equal(item.launchUsd, 49);
    assert.equal(item.category, 'accessories');
    assert.match(item.description, index < 3 ? /one-line Smarter\.Poker wordmark/ : /Silver King crest/);
    assert.match(item.description, /neoprene.*printed on the front.*black back.*13″ or 15″.*Printful mockup/);
    assert.equal(item.image, `/images/merch/printful/${item.key}-front.webp`);
    const bytes = readFileSync(new URL('../public' + item.image, import.meta.url));
    assert.equal(bytes.toString('ascii', 8, 12), 'WEBP');
    images.add(bytes.toString('base64'));
  }
  assert.equal(images.size, 6);
});

test('all six $119 duffels have separate Printful fronts under Accessories', () => {
  const items = signatureMerch.filter(item => item.key.startsWith('duffel-'));
  const finishes = ['Steel Grey Wordmark', 'Midnight Navy Wordmark', 'Black Wordmark',
    'Steel Grey Silver King', 'Midnight Navy Silver King', 'Black Silver King'];
  assert.deepEqual(items.map(item => item.name), finishes.map(finish => 'Smarter.Poker Duffel Bag · ' + finish));
  const images = new Set();
  for (const [index, item] of items.entries()) {
    assert.equal(item.key, 'duffel-0' + (index + 1));
    assert.equal(item.launchUsd, 119);
    assert.equal(item.category, 'accessories');
    assert.match(item.description, index < 3 ? /one-line Smarter\.Poker wordmark/ : /Silver King crest/);
    assert.match(item.description, /printed between the handles.*22 × 11.5 × 11.5 inches.*Printful mockup/);
    assert.equal(item.image, `/images/merch/printful/${item.key}-front.webp`);
    const bytes = readFileSync(new URL('../public' + item.image, import.meta.url));
    assert.equal(bytes.toString('ascii', 8, 12), 'WEBP');
    images.add(bytes.toString('base64'));
  }
  assert.equal(images.size, 6);
});

test('Hustle backpacks pair the three approved fronts with the $99 Accessories previews', () => {
  const items = signatureMerch.filter(item => item.key.startsWith('backpack-'));
  assert.deepEqual(items.map(item => item.key), ['backpack-black-sapphire', 'backpack-castlerock-onyx', 'backpack-midnight-navy-platinum']);
  const images = new Set();
  for (const item of items) {
    assert.equal(item.category, 'accessories');
    assert.equal(item.launchUsd, 99);
    assert.match(item.description, /Under Armour Team Hustle Backpack 6\.0.*Smarter\.Poker .*on one line.*Front embroidery.*27\.4 L.*16-inch laptop/);
    assert.equal(item.image, `/images/merch/printful/${item.key}-front.webp`);
    const bytes = readFileSync(new URL('../public' + item.image, import.meta.url));
    assert.equal(bytes.toString('ascii', 8, 12), 'WEBP');
    images.add(bytes.toString('base64'));
  }
  assert.equal(images.size, 3);
});

test('only the two king and six spade warmups carry the printed wrist wordmark at $79', () => {
  const items = merchArchive.filter(item => item.key.startsWith('warmup-'));
  const finishes = [
    'Black Silver King', 'Graphite Royal King', 'Black Sapphire Spade', 'White Onyx Spade',
    'Navy Platinum Spade', 'Smoke Sapphire Spade', 'Sand Onyx Spade', 'Cardinal Platinum Spade',
  ];
  assert.deepEqual(items.map(item => item.name), finishes.map(finish => 'Smarter.Poker Warmup · ' + finish));
  const images = new Set();
  for (const [index, item] of items.entries()) {
    assert.equal(item.key, 'warmup-0' + (index + 1));
    assert.equal(item.category, 'apparel');
    assert.equal(item.launchUsd, 79);
    assert.match(item.description, /Smarter\.Poker printed on one line low on the wearer’s right sleeve/);
    assert.doesNotMatch(item.description, /embroider|Signature/i);
    assert.equal(item.image, `/images/merch/printful/${item.key}-front.webp`);
    const bytes = readFileSync(new URL('../public' + item.image, import.meta.url));
    assert.equal(bytes.toString('ascii', 8, 12), 'WEBP');
    images.add(bytes.toString('base64'));
  }
  assert.equal(images.size, 8);
});

test('quarter-zips have approved Front and Back views without changing sleeve labels', () => {
  const items = signatureMerch.filter(item => item.key.startsWith('quarter-zip-'));
  assert.deepEqual(items.map(item => item.key), ['quarter-zip-01', 'quarter-zip-02', 'quarter-zip-03']);
  assert.deepEqual(items.map(item => item.name), ['Iron Grey Silver King', 'True Royal King', 'Black Silver King']
    .map(finish => 'Smarter.Poker Quarter-Zip · ' + finish));
  const artwork = new Set();
  for (const item of signatureMerch) {
    if (item.key.startsWith('graphic-full-zip-')) {
      assert.equal(item.backImage, `/images/merch/printful/${item.key}-back.webp`);
      assert.equal(item.rightSleeveImage, undefined);
      assert.deepEqual(alternateMerchPhoto(item), { image: item.backImage, label: 'Back' });
      continue;
    }
    if (!items.includes(item)) {
      assert.equal(item.backImage, undefined);
      assert.deepEqual(alternateMerchPhoto(item), item.rightSleeveImage
        ? { image: item.rightSleeveImage, label: 'Right Sleeve' }
        : null);
      continue;
    }
    assert.equal(item.category, 'apparel');
    assert.equal(item.launchUsd, 69);
    assert.match(item.description, /one-line Smarter\.Poker.*king graphic on the back.*DTF.*ST357.*XS–4XL/);
    assert.equal(item.image, `/images/merch/printful/${item.key}-front.webp`);
    assert.equal(item.backImage, `/images/merch/printful/${item.key}-back.webp`);
    assert.deepEqual(alternateMerchPhoto(item), { image: item.backImage, label: 'Back' });
    for (const src of [item.image, item.backImage]) {
      const bytes = readFileSync(new URL('../public' + src, import.meta.url));
      assert.equal(bytes.toString('ascii', 8, 12), 'WEBP');
      artwork.add(bytes.toString('base64'));
    }
  }
  assert.equal(artwork.size, 6);
});

test('the three $59 joggers show only the vertical left-leg wordmark', () => {
  const items = signatureMerch.filter(item => item.key.startsWith('jogger-'));
  assert.deepEqual(items.map(item => item.key), ['jogger-01', 'jogger-02', 'jogger-03']);
  assert.deepEqual(items.map(item => item.name), ['Black Heather Sapphire', 'J. Navy Platinum', 'Black Sapphire']
    .map(finish => 'Smarter.Poker Joggers · ' + finish));
  const images = new Set();
  for (const item of items) {
    assert.equal(item.category, 'apparel');
    assert.equal(item.launchUsd, 59);
    assert.match(item.description, /vertical Smarter\.Poker wordmark.*wearer’s left leg only.*right leg is blank.*DTG.*Jerzees 975MPR.*S–2XL/);
    assert.doesNotMatch(item.description, /embroid|spade|crest/i);
    assert.equal(item.image, `/images/merch/printful/${item.key}-left.webp`);
    assert.equal(alternateMerchPhoto(item), null);
    const bytes = readFileSync(new URL('../public' + item.image, import.meta.url));
    assert.equal(bytes.toString('ascii', 8, 12), 'WEBP');
    images.add(bytes.toString('base64'));
  }
  assert.equal(images.size, 3);
});

test('the three wordmark shorts retain the small horizontal left hem embroidery', () => {
  const items = signatureMerch.filter(item => /^shorts-0[123]$/.test(item.key));
  assert.deepEqual(items.map(item => item.key), ['shorts-01', 'shorts-02', 'shorts-03']);
  const finishes = ['Heather Grey Sapphire', 'White Onyx', 'Black Sapphire'];
  const threads = ['black and blue', 'black', 'white and blue'];
  const images = new Set();
  for (const [index, item] of items.entries()) {
    assert.equal(item.name, 'Smarter.Poker Fleece Shorts · ' + finishes[index]);
    assert.equal(item.category, 'apparel');
    assert.equal(item.launchUsd, 55);
    assert.ok(item.description.includes(`small, horizontal Smarter.Poker wordmark embroidered in ${threads[index]} on one line at the wearer’s left hem`));
    assert.match(item.description, /IND20SRT.*S–2XL/);
    assert.doesNotMatch(item.description, /vertical|spade|crest|DTG/i);
    assert.equal(item.image, `/images/merch/printful/${item.key}-left.webp`);
    assert.equal(alternateMerchPhoto(item), null);
    const bytes = readFileSync(new URL('../public' + item.image, import.meta.url));
    assert.equal(bytes.toString('ascii', 8, 12), 'WEBP');
    images.add(bytes.toString('base64'));
  }
  assert.equal(images.size, 3);
});

test('Silver King prints and embroidered Champion windbreakers use their own approved fronts', () => {
  const shorts = signatureMerch.filter(item => item.key.startsWith('shorts-'));
  assert.deepEqual(shorts.map(item => item.key).sort(), ['shorts-01', 'shorts-02', 'shorts-03', 'shorts-04', 'shorts-05', 'shorts-06']);
  const kings = shorts.filter(item => item.key >= 'shorts-04');
  const jackets = signatureMerch.filter(item => item.key.startsWith('windbreaker-'));
  assert.deepEqual(jackets.map(item => item.key), [
    'windbreaker-04', 'windbreaker-05', 'windbreaker-06', 'windbreaker-01', 'windbreaker-02', 'windbreaker-03',
  ]);
  const images = new Set();
  for (const [i, item] of kings.entries()) {
    assert.equal(item.name, 'Smarter.Poker Fleece Shorts · ' + ['Heather Grey', 'White', 'Black'][i] + ' Silver King');
    assert.equal(item.launchUsd, 55);
    assert.match(item.description, /Silver King crest printed on the front of the wearer’s left leg.*IND20SRT/);
    assert.doesNotMatch(item.description, /embroid|wordmark/i);
  }
  for (const [i, item] of jackets.slice(0, 3).entries()) {
    assert.equal(item.name, 'Smarter.Poker Windbreaker · ' + ['Graphite', 'Navy', 'Black'][i] + ' Silver King');
    assert.equal(item.launchUsd, 89);
    assert.match(item.description, /simplified Silver King crest.*left chest.*3\.76 × 4 inches.*flat, unlimited-color embroidery.*Champion CO200/);
  }
  for (const [i, item] of jackets.slice(3).entries()) {
    assert.equal(item.name, 'Smarter.Poker Windbreaker · ' + ['Graphite Onyx', 'Navy Platinum', 'Black Sapphire'][i]);
    assert.equal(item.launchUsd, 89);
    const thread = ['black', 'white and grey', 'white and blue'][i];
    assert.ok(item.description.includes(`Smarter.Poker embroidered in ${thread} on one line on the wearer’s left chest`));
    assert.match(item.description, /Champion CO200/);
  }
  for (const item of [...kings, ...jackets]) {
    assert.equal(item.category, 'apparel');
    assert.match(item.description, /S–2XL/);
    assert.equal(item.image, `/images/merch/printful/${item.key}-front.webp`);
    assert.equal(alternateMerchPhoto(item), null);
    const bytes = readFileSync(new URL('../public' + item.image, import.meta.url));
    assert.equal(bytes.toString('ascii', 8, 12), 'WEBP');
    images.add(bytes.toString('base64'));
  }
  assert.equal(images.size, 9);
});

test('sort by displayed prices within sections, leaving unpriced concepts last', () => {
  const concept = { preview: true, priceUsd: 1 };
  const rows = [concept, ...signatureMerch, { priceUsd: 60 }, { priceUsd: 30 }];
  for (const [mode, prices] of [['price-low', [30, 60, 25, 119]], ['price-high', [60, 30, 119, 25]]]) {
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
  const items = merchArchive.filter(i => i.key.startsWith('zip-'));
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

test('all premium polos show the approved one-line chest and sleeve designs at $59', () => {
  assert.deepEqual(premiumPolos.map(i => i.key), ['polo-sapphire-black', 'polo-onyx-white', 'polo-platinum-navy']);
  assert.deepEqual(premiumPolos.map(i => i.name), ['Sapphire Black', 'Onyx White', 'Platinum Navy'].map(
    finish => 'Smarter.Poker Premium Polo · ' + finish
  ));
  const art = new Set();
  for (const item of premiumPolos) {
    assert.ok(signatureMerch.includes(item));
    assert.equal(item.category, 'apparel');
    assert.equal(item.launchUsd, 59);
    assert.match(item.description, /Smarter[.]Poker .* on one line[.] Left chest embroidery on the Port Authority K500[.]/);
    assert.ok(item.image.endsWith('/' + item.key + '-front.webp'));
    const bytes = readFileSync(new URL('../public' + item.image, import.meta.url));
    assert.equal(bytes.toString('ascii', 8, 12), 'WEBP');
    art.add(bytes.toString('base64'));
  }
  assert.equal(art.size, 3);
});

test('the embroidered low right sleeve wordmark applies only to all ten tees and all three polos', () => {
  const tops = merchArchive.filter(i => /^(signature-tee-|polo-)/.test(i.key));
  assert.equal(tops.length, 13);
  for (const item of merchArchive) {
    assert.equal(item.description.includes('One-line Smarter.Poker embroidery low on the wearer’s right sleeve.'), tops.includes(item), item.key);
  }
});

test('the printed Royal Circuit tee identifies the low right sleeve print', () => {
  const seed = readFileSync(new URL('../src/data/diamondStoreData.js', import.meta.url), 'utf8');
  const item = seed.split("id: 'tshirt-gto'")[1].split('},')[0];
  assert.ok(item.includes("Black tee with the Royal Circuit poker graphic and Smarter.Poker printed on one line low on the wearer’s right sleeve."));
});

test('six $49 long sleeve tees pair the approved front with a right forearm wordmark', () => {
  const items = merchArchive.filter(item => item.key.startsWith('long-sleeve-'));
  assert.equal(items.length, 6);
  for (const [i, item] of items.entries()) {
    const fabric = ['Carbon Grey', 'Harbor Blue', 'Black'][i % 3];
    const design = i < 3 ? 'Wordmark' : 'Silver King';
    assert.equal(item.key, 'long-sleeve-0' + (i + 1));
    assert.equal(item.name, `Smarter.Poker Long Sleeve Tee · ${fabric} ${design}`);
    assert.equal(item.category, 'apparel');
    assert.equal(item.launchUsd, 49);
    assert.match(item.description, i < 3 ? /one-line Smarter\.Poker wordmark on the front/ : /Silver King crest on the front/);
    assert.match(item.description, /single line of Smarter\.Poker lettering.*wearer’s right forearm, about 8 inches above the cuff.*DTFlex.*Cotton Heritage MC1186.*S–3XL/);
    assert.deepEqual(alternateMerchPhoto(item), { image: item.rightSleeveImage, label: 'Right Sleeve' });
  }
});

test('the 90 sleeve designs have two real, product-specific WebP views with truthful captions', () => {
  const tops = merchArchive.filter(i => /^(polo-|signature-tee-|long-sleeve-|graphic-tee-)/.test(i.key));
  assert.equal(tops.length, 90);
  const fronts = new Set();
  for (const item of merchArchive) {
    if (!tops.includes(item)) {
      assert.equal(item.rightSleeveImage, undefined);
      continue;
    }
    assert.match(item.description, /Printful mockups/);
    assert.doesNotMatch(item.description, /concept rendering|illustrated preview/i);
    assert.equal(item.image, `/images/merch/printful/${item.key}-front.webp`);
    const photoKey = item.key.startsWith('graphic-tee-') && item.description.includes('AS Colour 5082')
      ? 'graphic-tee-faded-black' : item.key;
    assert.equal(item.rightSleeveImage, `/images/merch/printful/${photoKey}-right.webp`);
    const [front, right] = [item.image, item.rightSleeveImage].map((src) => {
      const bytes = readFileSync(new URL('../public' + src, import.meta.url));
      assert.equal(bytes.toString('ascii', 8, 12), 'WEBP');
      return bytes.toString('base64');
    });
    assert.notEqual(front, right);
    fronts.add(front);
  }
  assert.equal(fronts.size, 90);
});

test('71 graphic shirts and 50 fleece listings retain their prices and placement photos', () => {
  const items = merchArchive.filter(i => i.key.startsWith('graphic-'));
  const tees = items.filter(i => i.key.startsWith('graphic-tee-'));
  assert.equal(items.length, 121);
  assert.equal(tees.length, 71);
  assert.equal(items.filter(i => i.backImage).length, 25);
  for (const item of items) {
    assert.equal(item.category, 'apparel');
    assert.equal(item.launchUsd, tees.includes(item) ? 39 : 79);
    if (tees.includes(item)) {
      assert.match(item.description, /Smarter\.Poker on one line low on the wearer’s right sleeve/);
      assert.deepEqual(alternateMerchPhoto(item), {image: item.rightSleeveImage, label: 'Right Sleeve'});
    } else {
      if (item.key.startsWith('graphic-full-zip-')) {
        assert.equal(item.backImage, '/images/merch/printful/' + item.key + '-back.webp');
        assert.equal(alternateMerchPhoto(item).label, 'Back');
      }
      for (const file of [item.image, item.backImage].filter(Boolean)) {
        assert.equal(readFileSync(new URL('../public' + file, import.meta.url)).toString('ascii', 8, 12), 'WEBP');
      }
    }
  }
});

test('featured order ranks all short-sleeve tees independently of provider order and keeps availability first', () => {
  const shirts = signatureMerch.filter(i => /^(graphic|signature)-tee-/.test(i.key));
  assert.equal(shirts.length, 70);
  const ranked = sortMerch(signatureMerch, 'featured');
  assert.deepEqual(ranked.slice(0, 70).map(i => i.key).sort(), shirts.map(i => i.key).sort());
  assert.deepEqual(ranked.slice(0, 6).map(i => i.key), [
    'graphic-tee-a01', 'graphic-tee-k08', 'graphic-tee-q01', 'graphic-tee-a07',
    'graphic-tee-a06', 'graphic-tee-k01',
  ]);
  assert.deepEqual(ranked.slice(70), signatureMerch.filter(i => !shirts.includes(i)));
  const published = [...shirts].reverse().map(i => ({ ...i, preview: false }));
  assert.deepEqual(sortMerch(published, 'featured').map(i => i.key), ranked.slice(0, 70).map(i => i.key));
  assert.equal(sortMerch([ranked[0], published[0]], 'featured')[0], published[0]);
  assert.deepEqual(sortMerch(shirts, 'name'), [...shirts].sort((a, b) => a.name.localeCompare(b.name)));
});

test('each short sleeve design can preview every garment swatch with contrasting ink', () => {
  const shirts = signatureMerch.filter(item => /^(graphic|signature)-tee-/.test(item.key));
  assert.deepEqual(Object.values(teeColors).map(colors => Object.keys(colors).length), [6, 3, 5]);
  const art = new Set();
  for (const { key } of shirts) {
    for (const [fit, colors] of Object.entries(teeColors)) {
      for (const [name, hex] of Object.entries(colors)) {
        const choice = teeChoice(key, fit, name);
        assert.equal(choice.hex, hex);
        assert.ok(choice.rgb.every(c => Number.isInteger(c) && c >= 0 && c <= 255));
        assert.ok(isStoreOption('graphic-tee-r01', fit + ' - ' + name));
        assert.equal(choice.catalogId, undefined);
        art.add(choice.art);
      }
    }
    assert.equal(teeChoice(key, 'Dry Fit', 'Black').light, false);
    assert.equal(teeChoice(key, 'Dry Fit', 'White').light, true);
    assert.equal(teeChoice(key, 'Dry Fit', 'Safety Yellow'), null);
    assert.equal(teeChoice(key, 'Dry Fit', 'Cardinal'), null);
    assert.equal(teeChoice(key, 'Classic', '__proto__'), null);
  }
  assert.equal(art.size, 63);
  assert.equal(shirts.length, 70);
  assert.equal(teeChoice('graphic-tee-f27', 'Classic', 'Black'), null);
  assert.equal(isStoreOption('graphic-tee-r01', 'Classic - Burnt Orange'), false);
  assert.equal(isStoreOption('graphic-tee-r01', 'Dry Fit - Safety Yellow'), false);
  assert.equal(isStoreOption('graphic-tee-r01', 'Oversized - Faded Eucalyptus'), false);
  assert.equal(isStoreOption('graphic-tee-r01', 'Classic - Black Heather'), false);
  assert.equal(isStoreOption('graphic-tee-r01', 'Dry Fit - Red'), false);
  assert.equal(isStoreOption('graphic-tee-r01', null), false);
  assert.equal(teeChoice('graphic-pullover-a07', 'Classic', 'Black'), null);
  const atlas = readFileSync(new URL('../public/images/merch/printful/tee-studio.webp', import.meta.url));
  assert.equal(atlas.toString('ascii', 8, 12), 'WEBP');
  assert.equal(atlas.readUIntLE(24, 3) + 1, 3080);
  assert.equal(atlas.readUIntLE(27, 3) + 1, 4840);
});

test('performance photos and published colors stay tied to the verified tee designs', () => {
  const items = signatureMerch.filter(item => item.key.startsWith('graphic-tee-r'));
  assert.equal(items.length, 23);
  const slots = new Set();
  for (const item of items) {
    const choice = teeChoice(item.key, 'Dry Fit', 'Black');
    assert.equal(choice.published, true);
    assert.equal(choice.photo, Number(item.key.slice(-2)) - 1);
    slots.add(choice.photo);
    assert.equal(teeChoice(item.key, 'Dry Fit', 'Royal').photo, null);
    const classic = Object.keys(teeColors.Classic).filter(color => teeChoice(item.key, 'Classic', color).published);
    assert.equal(classic.length, 6);
    assert.equal(classic.length + Object.keys(teeColors.Oversized).length + Object.keys(teeColors['Dry Fit']).length, 14);
    assert.ok(classic.includes('White'));
    assert.ok(!classic.includes('Heather Prism Peach'));
    for (const fit of ['Oversized', 'Dry Fit']) {
      for (const color of Object.keys(teeColors[fit])) {
        const selected = teeChoice(item.key, fit, color);
        assert.equal(selected.published, true);
        assert.equal(selected.light, !['Faded Black', 'Faded Coal', 'Faded Indigo', 'Black', 'Navy', 'Forest Green', 'Purple', 'Royal'].includes(color), color);
      }
    }
  }
  assert.equal(slots.size, 23);
  assert.equal(teeChoice('graphic-tee-k01', 'Dry Fit', 'Black').photo, null);
  const pullovers = signatureMerch.filter(i => i.key.startsWith('graphic-pullover-'));
  assert.equal(pullovers.length, 25);
  assert.equal(new Set(pullovers.map(item => readFileSync(new URL('../public' + item.image, import.meta.url)).toString('base64'))).size, 25);
  for (const item of pullovers) {
    assert.match(item.description, /12-inch print area in width or height above the pocket without cropping/);
  }
});

test('each new full zip matches a pullover and has distinct Printful back artwork', () => {
  const zips = signatureMerch.filter(i => i.key.startsWith('graphic-full-zip-r'));
  assert.equal(zips.length, 23);
  const backs = new Set();
  for (const zip of zips) {
    const hoodie = signatureMerch.find(i => i.key === zip.key.replace('full-zip', 'pullover'));
    assert.equal(zip.name, hoodie.name.replace('Pullover', 'Full Zip'));
    assert.equal(zip.image, '/images/merch/printful/graphic-full-zip-navy-front.webp');
    backs.add(readFileSync(new URL('../public' + zip.backImage, import.meta.url)).toString('base64'));
  }
  assert.equal(backs.size, zips.length);
});

test('graphic apparel intake keeps provider products separate from size and color mappings', () => {
  const sql = readFileSync(new URL('../supabase/migrations/20261229083910_approved_graphic_apparel_catalog.sql', import.meta.url), 'utf8');
  const rows = JSON.parse(sql.split('$designs$')[1]);
  const products = rows.flatMap(r => Object.values(r.products));
  assert.equal(rows.length, 121);
  assert.equal(new Set(rows.map(r => r.id)).size, 121);
  assert.equal(products.length, 374);
  assert.equal(new Set(products).size, products.length);
  assert.ok(products.every(id => Number.isSafeInteger(id) && id > 0));
  for (const row of rows) {
    assert.match(row.id, /^graphic-(tee|pullover|full-zip)-/);
    assert.equal(row.usd, row.id.startsWith('graphic-tee-') ? 39 : 79);
    assert.equal(Object.keys(row.products).length, row.id.startsWith('graphic-tee-r') ? 12 : 1);
  }
  assert.match(sql, /rank, true, false, 0,/);
  assert.match(sql, /ON CONFLICT \(id\) DO NOTHING/);
  assert.doesNotMatch(sql, /sync_variant_id|external_variant_id/);
});
