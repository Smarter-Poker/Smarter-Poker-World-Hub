// Owner, 2026-12-05: "clean up the vip membership screen. there is too much
// text that should be inside the question mark icon and there is nothing about
// the $1 first month, that should be front and center for all users who have
// never paid for a membership or used their first month free when they
// verified their phone number."
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { readVipIntroPriorMembership, resolveVipIntroOffer } from '../src/lib/store/vipIntroEligibility.js';

const USER = '11111111-1111-4111-8111-111111111111';
const verified = { id: USER, email_confirmed_at: '2026-11-01T00:00:00Z' };

function fake({ cardRows = [], termRows = [], freeMonthRows = [], fail = null } = {}) {
  const reads = [];
  return {
    reads,
    from(table) {
      const filters = [];
      const query = {
        select: () => query,
        eq: (column, value) => { filters.push(['eq', column, value]); return query; },
        not: (column, op, value) => { filters.push(['not', column, op, value]); return query; },
        limit: async () => {
          reads.push({ table, filters });
          if (fail === table) return { data: null, error: { message: 'down' } };
          if (table === 'diamond_transactions') return { data: freeMonthRows, error: null };
          const cardOnly = filters.some(f => f[0] === 'not' && f[2] === 'like');
          return { data: cardOnly ? cardRows : termRows, error: null };
        },
      };
      return query;
    },
    auth: { admin: { async getUserById() { return { data: null, error: new Error('missing') }; } } },
  };
}

test('a never-paid account that has not used its phone month is offered $1', async () => {
  assert.equal(await readVipIntroPriorMembership(fake(), USER), 'none');
  assert.deepEqual(await resolveVipIntroOffer(fake(), verified, { env: {} }), { eligible: true, reason: null });
});

test('a VIP term bought with Diamonds is a paid membership', async () => {
  const db = fake({ termRows: [{ stripe_subscription_id: 'diamond_abc' }] });
  assert.equal(await readVipIntroPriorMembership(db, USER), 'paid_with_diamonds');
  assert.deepEqual(await resolveVipIntroOffer(db, verified, { env: {} }), { eligible: false, reason: 'already_subscribed' });
});

test('the free month from phone verification rules the $1 month out', async () => {
  const db = fake({ freeMonthRows: [{ id: 'tx' }] });
  assert.equal(await readVipIntroPriorMembership(db, USER), 'used_free_month');
  assert.deepEqual(await resolveVipIntroOffer(db, verified, { env: {} }), { eligible: false, reason: 'used_free_month' });
  const ledgerRead = db.reads.find(read => read.table === 'diamond_transactions');
  assert.deepEqual(ledgerRead.filters, [['eq', 'user_id', USER], ['eq', 'metadata->>source', 'phone_verification_vip']]);
});

test('an unreadable history is unknown, never a price', async () => {
  for (const table of ['diamond_transactions']) {
    assert.equal(await readVipIntroPriorMembership(fake({ fail: table }), USER), null);
    assert.deepEqual(await resolveVipIntroOffer(fake({ fail: table }), verified, { env: {} }), { eligible: null, reason: 'eligibility_unknown' });
  }
});

test('the VIP page leads with the $1 month and keeps the fine print inside the "?"', () => {
  const page = readFileSync(new URL('../pages/hub/diamond-store.js', import.meta.url), 'utf8');
  const offer = page.indexOf('Your First Month Of VIP For $1');
  const plans = page.indexOf('<section id="vip-plans"');
  assert.ok(offer > 0 && offer < plans, 'the offer sits above the plans');
  assert.match(page, /!vipProduct && !isVip && vipIntro\.display && \(/);
  assert.match(page, /onHelp=\{vipProductCopy \? undefined : \(\) => setVipHelpOpen\(true\)\}/);
  const dialog = page.indexOf('title="VIP Membership Help"');
  assert.ok(dialog > 0);
  for (const moved of ['Your Edge, Compounded.', "vipMembershipTerms('monthly')", 'Monthly Flexibility, A Year Of Access, Or Lifetime Membership.']) {
    assert.ok(page.indexOf(moved) > dialog, `${moved} lives in the help panel`);
  }
  const kit = readFileSync(new URL('../src/components/vip/VipKit.jsx', import.meta.url), 'utf8');
  assert.match(kit, /onHelp \? \(\s*<button type="button" className="sd-header-help"/);
});
