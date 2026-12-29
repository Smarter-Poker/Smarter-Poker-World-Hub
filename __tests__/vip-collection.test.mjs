import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { createElement as h, loadJsx, renderToStaticMarkup as html } from './helpers/render-jsx.mjs';
import { visibleVipWallRows } from '../src/data/vipWall.js';
import { recordVipCancellation } from '../src/lib/store/vipLifecycleNotices.mjs';

const { VipWallList, VipWallStatus, vipWallOffer } = await loadJsx('src/components/vip/VipWall.jsx');

test('the explorer renders all six categories and keeps every applicable comparison', () => {
  for (const lifetime of [true, false]) {
    const markup = html(h(VipWallList, { lifetime }));
    assert.equal((markup.match(/aria-controls="vip-feature"/g) || []).length, 6);
    assert.equal((markup.match(/aria-pressed="true"/g) || []).length, 1);
    assert.match(markup, /data-vip-art="watch"/);
    for (const row of visibleVipWallRows({ lifetime })) assert.ok(markup.includes('data-vip-wall-row="' + row.id + '"'));
    assert.equal(markup.includes('data-vip-wall-row="promo-chips"'), !lifetime);
  }
  assert.doesNotMatch(html(h(VipWallList, { off: true })), /id="vip-feature"/);
  const art = readFileSync('public/images/smarterdesign/vip-collection.webp');
  assert.equal(art.toString('ascii', 8, 12), 'WEBP');
});

test('the membership pass reflects actual offer rewards beside renewal terms', () => {
  for (const kind of ['regular','intro']) {
    const offer = vipWallOffer(kind, { amount: kind === 'intro' ? '$1' : '$20' });
    const markup = html(h(VipWallStatus, { view: { state: 'visitor' }, offer }));
    assert.match(markup, /data-vip-art="pass"/);
    assert.match(markup, /500 Diamonds/);
    assert.ok(markup.includes((kind === 'intro' ? '25' : '20') + ' Promo Chips'));
    assert.ok(markup.includes(offer.terms));
  }
});

test('only a confirmed end receives a notice, even when two provider paths race', async () => {
  const records = new Map();
  const db = { from(table) {
    assert.equal(table, 'notifications');
    return { insert(row) {
      const duplicate = records.has(row.id);
      records.set(row.id, row);
      return { select: () => ({ maybeSingle: async () => duplicate
        ? { error: { code: '23505', message: 'notifications_pkey' } } : { data: row } }) };
    } };
  } };
  const sub = { id: 'sub_test', status: 'past_due', current_period_end: 1800000000, canceled_at: 1799000000 };
  assert.equal(await recordVipCancellation(db, 'member', sub), null);
  sub.cancel_at_period_end = true;
  const send = () => recordVipCancellation(db, 'member', sub);
  assert.deepEqual((await Promise.all([send(),send()])).sort(), ['duplicate','recorded']);
  assert.equal(records.size, 1);
  const [row] = records.values();
  assert.match(row.message, /Already Open May Still Be Charged/);
  assert.doesNotMatch(row.message, /Privileges Continue/);
  sub.canceled_at += 600;
  assert.equal(await send(), 'recorded');
  assert.equal(records.size, 2);
});
