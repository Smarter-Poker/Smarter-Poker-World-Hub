// The marketplace render harness (scripts/render-marketplace) mocks every
// store endpoint with fixtures. A fixture the repo's own normalizers reject
// renders an error state instead of the page being reviewed, so BEFORE/AFTER
// sheets would silently compare broken screens. This keeps them in contract.
import test from 'node:test';
import assert from 'node:assert/strict';
import { validateFixtures, REPO_ROOT } from '../scripts/render-marketplace/validate-fixtures.mjs';
import * as F from '../scripts/render-marketplace/fixtures.mjs';

test('render-marketplace fixtures pass the repo store normalizers', async () => {
    const result = await validateFixtures(REPO_ROOT);
    assert.equal(result.items, F.CLUB_ITEMS.length);
    assert.equal(result.purchases, F.CLUB_PURCHASES.length);
});

test('render-marketplace fixtures expose the mocks the render scripts need', () => {
    assert.equal(typeof F.prep, 'function');
    assert.ok(F.CATALOG.diamondPackages.length > 0);
    assert.ok(F.ORDERS.some((o) => o.id === F.ORDER_ID && o.source === 'merchandise'));
    assert.equal(F.MERCH_CATALOG.data.count, F.MERCH_CATALOG.data.items.length);
});

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
const harness = (f) => readFileSync(join(REPO_ROOT, 'scripts/render-marketplace', f), 'utf8');

test('a render group fails when next/font fell back to system fonts', () => {
    // Fallback fonts change every wrap and width, so such sheets would lie.
    const run = harness('run.sh');
    assert.match(run, /grep -q "from Google Fonts" "\$LOG"/);
    assert.match(run, /FONTS FELL BACK[\s\S]*?status=1/);
    assert.match(run, /export NEXT_FONT_GOOGLE_MOCKED_RESPONSES="\$RENDER_FONT_CACHE\/mock\.cjs"/);
    const urls = JSON.parse(harness('fonts-urls.json'));
    assert.ok(urls.length > 0 && urls.every((u) => u.startsWith('https://fonts.googleapis.com/css2?')));
});

test('full-page shots hide bottom-pinned bars, and every VIP state waits for its masthead', () => {
    assert.match(harness('common.mjs'), /export async function settleForShot\(page, \{ fullPage = true \} = \{\}\)/);
    assert.match(harness('states.mjs'), /settleForShot\(p, \{ fullPage: !s\.viewport \}\)/);
    for (const name of ['vip-compare', 'vip-manage', 'vip-gift']) {
        assert.match(harness('states.mjs'), new RegExp(`name: '${name}'[^}]*ready: '\\[data-vip-masthead\\]`));
    }
});

test('the wallet cap-hit state is wired to a daily-cap refusal fixture', () => {
    assert.match(harness('states.mjs'), /name: 'wallet-cap-hit'/);
    assert.equal(F.CAP_HIT_REFUSAL.gateType.length > 0, true);
    assert.equal(F.CAP_HIT_REFUSAL.amount_sent_24h, F.CAP_HIT_REFUSAL.amount_cap_24h);
    assert.ok(F.WALLET_FRIENDS.length > 0);
});
