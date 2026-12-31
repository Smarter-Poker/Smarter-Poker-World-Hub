import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const scraper = await import('../src/lib/growth/autonomousLeadScraper.server.mjs');
const lifecycle = await import('../src/lib/growth/growthEventLifecycle.server.mjs');
const source = (file) => readFileSync(new URL('../' + file, import.meta.url), 'utf8');

// Every address the engine wrote to on 2026-12-30, as recorded. Three were not
// the business: a PR agency, an ad agency and a site builder's placeholder.
const december30 = [
  ['info@lodgecc.com', 'https://thelodgepokerclub.com/', 'Lodge Poker Club', 'cfemail', true],
  ['winstar@ldww.co', 'https://www.winstar.com/', 'WinStar World Casino', 'body', false],
  ['info@hon-dah.com', 'https://www.hon-dah.com/service-b', 'Hon-Dah Casino', 'body', true],
  [
    'agency.person@golin.com',
    'https://casino.hardrock.com/cincinnati/casino/poker',
    'Hard Rock Cincinnati',
    'jsonld',
    false,
  ],
  [
    'marketing@northernquest.com',
    'https://www.northernquest.com/',
    'Northern Quest Casino',
    'jsonld',
    true,
  ],
  ['info@website.com', 'https://bulletscardclub.com/', 'Bullets Card Club', 'mailto', false],
  [
    'info@doghousepokerclub.com',
    'https://www.doghousepokerclub.com/',
    'Doghouse Poker Club',
    'jsonld',
    true,
  ],
  [
    'info@kojackspokerclub.com',
    'https://www.kojackspokerclub.com/',
    "KoJack's Poker Club",
    'cfemail',
    true,
  ],
  ['owner512@gmail.com', 'https://shuffle512.com/', 'Shuffle 512', 'mailto', true],
];

test('an address must belong to the business, not merely appear on its page', () => {
  for (const [email, websiteUrl, organizationName, sourceMethod, expected] of december30) {
    assert.equal(
      scraper.isAttributableOutreachEmail(email, { websiteUrl, organizationName, sourceMethod }),
      expected,
      email
    );
  }
  const site = {
    websiteUrl: 'https://royalflushroom.example/',
    organizationName: 'Royal Flush Room',
  };
  for (const [email, sourceMethod] of [
    ['info@someagency.example', 'mailto'], // a role mailbox on an unrelated domain
    ['info@pokerclubhosting.example', 'mailto'], // generic words are not a shared brand
    ['jane.doe@royalflushgroup.example', 'mailto'], // a person on a second domain
    ['someone@gmail.com', 'body'], // a consumer mailbox that is only text
    ['someone@gmail.com', 'inline_post_text'], // lifted from a social post
    ['someone@gmail.com', undefined],
  ])
    assert.equal(
      scraper.isAttributableOutreachEmail(email, { ...site, sourceMethod }),
      false,
      email
    );
  assert.equal(
    scraper.isAttributableOutreachEmail('info@royalflushgroup.example', {
      ...site,
      sourceMethod: 'mailto',
    }),
    true
  );
  assert.equal(
    scraper.isAttributableOutreachEmail('info@royalflushroom.example', { sourceMethod: 'mailto' }),
    false,
    'no known website'
  );
});

test('a page never yields an agency address, and still yields the real one beside it', () => {
  const html =
    '<script type="application/ld+json">{"email":"agency.person@golin.example"}</script>' +
    '<a href="mailto:info@website.com">Email</a><p>poker@hardrock.example</p>';
  const found = scraper.extractContactsFromOrgHtml(html, 'https://casino.hardrock.example/poker');
  assert.deepEqual(found.emails, ['poker@hardrock.example']);
});

function database(rows, { fail = [] } = {}) {
  const updates = [];
  return {
    updates,
    from(table) {
      const filters = {};
      let patch = null;
      const query = new Proxy(
        {},
        {
          get(_, key) {
            if (key === 'then') {
              const run = () => {
                if (fail.includes(table) && !patch)
                  return { data: null, error: { message: 'unreadable' } };
                if (table !== 'growth_auto_outreach_queue')
                  return { data: [], error: null, count: 0 };
                const matched = rows.filter((row) =>
                  Object.entries(filters).every(([k, v]) => row[k] === v)
                );
                if (patch) {
                  matched.forEach((row) => Object.assign(row, patch));
                  updates.push(patch);
                }
                return { data: matched.map((row) => ({ ...row })), error: null, count: 0 };
              };
              return (resolve, reject) => Promise.resolve().then(run).then(resolve, reject);
            }
            if (key === 'update')
              return (value) => {
                patch = value;
                return query;
              };
            if (key === 'eq')
              return (k, v) => {
                filters[k] = v;
                return query;
              };
            return () => query;
          },
        }
      );
      return query;
    },
  };
}
const queued = ([prospect_email, website_url, organization_name, extractionMethod], index) => ({
  id: 'row-' + index,
  prospect_email,
  website_url,
  organization_name,
  prospect_name: organization_name,
  metadata: { extractionMethod },
  outreach_status: 'queued',
  touch_count: 0,
  vertical: 'poker_clubs',
  tracking_token: 'ao_' + String(index).padStart(28, '0'),
});
async function send(db, extra = {}) {
  const sent = [];
  const saved = {
    RESEND_API_KEY: process.env.RESEND_API_KEY,
    CRON_SECRET: process.env.CRON_SECRET,
  };
  Object.assign(process.env, { RESEND_API_KEY: 're_test_key', CRON_SECRET: 'test-secret' });
  try {
    const result = await lifecycle.runAutonomousLeadOutreachAndFollowups(db, {
      approval: () => true, // who may be written to is this law; approval has its own
      referenceDate: new Date('2026-12-30T18:30:00Z'),
      maxTouch1: 30,
      fetchImpl: async (_url, init) => {
        sent.push([JSON.parse(init.body).to].flat()[0]);
        return new Response(JSON.stringify({ id: 'msg-' + sent.length }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      },
      ...extra,
    });
    return { sent, result };
  } finally {
    for (const [key, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
}

test('the sender checks attribution again, so rows queued before the rule are skipped', async () => {
  const rows = december30.map(queued);
  const { sent } = await send(database(rows));
  assert.deepEqual(
    sent,
    december30.filter((row) => row[4]).map((row) => row[0])
  );
  for (const [index, entry] of december30.entries()) {
    assert.equal(rows[index].outreach_status, entry[4] ? 'touch1_sent' : 'skipped', entry[0]);
  }
  const legacy = { ...queued(december30[0], 99), metadata: null, website_url: null };
  assert.deepEqual((await send(database([legacy]))).sent, []);
});

test('an opt-out list that cannot be read stops the email and keeps the row for later', async () => {
  for (const table of ['growth_suppressions', 'newsletter_subscribers']) {
    const rows = [queued(december30[2], 1)];
    const { sent, result } = await send(database(rows, { fail: [table] }));
    assert.deepEqual(sent, [], table);
    assert.equal(result.optOutUnreadableCount, 1);
    assert.equal(rows[0].outreach_status, 'queued');
    const outcome = await scraper.upsertScrapedLeadAndEnqueueOutreach(
      database([], { fail: [table] }),
      {
        email: 'info@hon-dah.com',
        websiteUrl: 'https://www.hon-dah.com/',
        organizationName: 'Hon-Dah Casino',
        extraMetadata: { extractionMethod: 'body' },
      }
    );
    assert.equal(outcome.reason, 'already_queued_or_suppressed', table);
  }
});

test('a scraped business never receives signup recovery or nurture emails', () => {
  assert.equal(lifecycle.isScrapedColdLead({ tool_config: { autoScraped: true } }), true);
  assert.equal(lifecycle.isScrapedColdLead({ tool_config: {} }), false);
  assert.equal(lifecycle.isScrapedColdLead({}), false);
  assert.match(source('src/lib/growth/autonomousLeadScraper.server.mjs'), /autoScraped: true/);
  const code = source('src/lib/growth/growthEventLifecycle.server.mjs');
  for (const list of ['eligibleStep1Recovery', 'eligibleNurtureD2', 'eligibleNurtureD7']) {
    const start = code.indexOf('const ' + list + ' = coldNurturesPaused');
    assert.ok(start > 0, list);
    const block = code.slice(start, code.indexOf('\n  const ', start + 10));
    assert.match(block, /isScrapedColdLead\(r\)/, list);
  }
});

test('a link opened by a mail scanner is not interest', () => {
  const code = source('pages/api/growth/capture.js');
  const body = code
    .match(/export const OUTREACH_SCANNER_WINDOW_MS[\s\S]*?\n}\n/)[0]
    .replace(/export /g, '');
  const scanner = new Function(body + 'return isLikelyMailScannerClick;')();
  const sent = Date.parse('2026-12-30T20:42:16Z');
  const row = { touch1_sent_at: new Date(sent).toISOString() };
  for (const seconds of [18, 40, 43]) assert.equal(scanner(row, sent + seconds * 1000), true);
  assert.equal(scanner(row, sent + 10 * 60000), false);
  assert.equal(
    scanner(
      { ...row, touch2_sent_at: new Date(sent + 4 * 86400000).toISOString() },
      sent + 4 * 86400000 + 5000
    ),
    true
  );
  assert.equal(scanner({}, sent), false);
  assert.match(code, /if \(qRow && isLikelyMailScannerClick\(qRow\)\)/);
  assert.match(code, /first_clicked_at, touch1_sent_at, touch2_sent_at'/);
});
