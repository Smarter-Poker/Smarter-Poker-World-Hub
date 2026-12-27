/**
 * Daily Digest quiet review queue for `club_invite_ad_offer_map` rows with
 * `source = 'auto_inferred'` created in the last 7 days (2026-12-26).
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { loadAutoInferredMetaAdMappings } from '../src/lib/meta/adCreativeRoi.mjs';
import { autoInferredMappingsRows, buildHtml, buildText } from '../src/lib/dailyDigest/render.mjs';

test('loadAutoInferredMetaAdMappings reads only source=auto_inferred within the 7-day window', async () => {
  const seen = { eq: null, gte: null };
  const supabase = {
    from(table) {
      assert.equal(table, 'club_invite_ad_offer_map');
      return {
        select() { return this; },
        eq(col, val) { seen.eq = [col, val]; return this; },
        gte(col, val) { seen.gte = [col, val]; return this; },
        order() { return this; },
        limit() {
          return Promise.resolve({
            data: [
              {
                ad_or_campaign_id: '120234567890123456',
                offer_type: 'ticket35',
                label: 'Kings Club $35 Ticket Ad',
                source: 'auto_inferred',
                created_at: '2026-12-25T15:30:00.000Z',
              },
            ],
            error: null,
          });
        },
      };
    },
  };

  const items = await loadAutoInferredMetaAdMappings(supabase, {
    windowDays: 7,
    nowMs: Date.parse('2026-12-26T12:00:00.000Z'),
  });
  assert.deepEqual(seen.eq, ['source', 'auto_inferred']);
  assert.equal(seen.gte[0], 'created_at');
  assert.equal(seen.gte[1], '2026-12-19T12:00:00.000Z');
  assert.deepEqual(items, [{
    adId: '120234567890123456',
    offerType: 'ticket35',
    label: 'Kings Club $35 Ticket Ad',
    source: 'auto_inferred',
    createdAt: '2026-12-25T15:30:00.000Z',
  }]);
});

test('auto_inferred mappings render as a quiet informational section in HTML and text, never as a Needs Your Attention alert', () => {
  const digest = {
    day: '2026-12-26',
    day_label: 'Saturday, Dec 26',
    metrics: {},
    attention: [],
    meta_auto_inferred_mappings: {
      window_days: 7,
      items: [
        {
          adId: '120234567890123456',
          offerType: 'ticket35',
          label: 'Kings Club $35 Ticket Ad',
          source: 'auto_inferred',
          createdAt: '2026-12-25T15:30:00.000Z',
        },
      ],
    },
  };

  const rows = autoInferredMappingsRows(digest);
  assert.equal(rows.length, 1);
  assert.match(rows[0][0], /Kings Club \$35 Ticket Ad/);
  assert.equal(rows[0][1], 'ticket35');
  assert.match(rows[0][2], /source='operator'/);

  const html = buildHtml(digest, { email: true });
  const text = buildText(digest);
  assert.match(html, /Nothing needs your attention\./);
  assert.match(html, /Meta Ad Mappings Awaiting Review \(7d\)/);
  assert.match(html, /120234567890123456/);
  assert.match(text, /Nothing needs your attention\./);
  assert.match(text, /META AD MAPPINGS AWAITING REVIEW \(7D\)/);
  assert.match(text, /120234567890123456/);
});
