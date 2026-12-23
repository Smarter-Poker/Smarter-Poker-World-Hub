import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';

test('series/[id].js event table uses semantic caption and col scopes', async () => {
  const content = await fs.readFile('pages/hub/series/[id].js', 'utf8');

  assert.ok(content.includes('<table className="events-table" aria-label="Official Tournament Event Schedule">'), 'Must have accessible table tag');
  assert.ok(content.includes('<caption className="sr-only">'), 'Must contain accessible table caption');
  assert.ok(content.includes('<th scope="col"'), 'Must have th with col scope');
});

test('venues/[id].js carries no amenities matrix that repeats Quick Facts', async () => {
  // 2026-11-28: the four-row matrix repeated the fact grid's hours, phone and
  // tournaments and stated claims the record did not support ("Verified"
  // for any phone, "Daily Or Weekly Tournament Schedule" with nothing
  // listed). Its one distinct fact, the table count, is a Quick Facts row.
  const content = await fs.readFile('pages/hub/venues/[id].js', 'utf8');
  assert.ok(!content.includes('venue-amenities-table'), 'the duplicated amenities matrix is gone');
  assert.ok(content.includes('<dt className="info-label">Poker Tables</dt>'), 'the table count lives in Quick Facts');
});

test('venues/[id].js daily tournaments matrix table uses semantic caption and scopes', async () => {
  const content = await fs.readFile('pages/hub/venues/[id].js', 'utf8');

  assert.ok(content.includes('<table className="daily-tournaments-matrix-table"'), 'Must contain daily tournaments matrix table');
  assert.ok(content.includes('<caption className="sr-only">'), 'Must contain accessible caption for daily tournaments');
  assert.ok(content.includes('<th scope="col"'), 'Must have column header scopes');
  assert.ok(content.includes('<th scope="row"'), 'Must have row header scopes');
});

test('compare/index.js features comprehensive comparative matrices and schema', async () => {
  const content = await fs.readFile('pages/compare/index.js', 'utf8');

  assert.ok(content.includes('Smarter.Poker Vs. Other Poker Software'), 'Must compare against other poker software');
  assert.ok(content.includes('ICMIZER'), 'Must compare against ICMIZER');
  assert.ok(content.includes('Equilab'), 'Must compare against Equilab');
  assert.ok(content.includes('PokerAtlas'), 'Must compare against PokerAtlas');
  assert.ok(content.includes('role="complementary"'), 'Must contain executive AI citation block');
  assert.ok(content.includes('faqSchema'), 'Must wire faqSchema');
  assert.ok(!content.includes('—'), 'Must contain zero em dashes');
});
