import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

if (typeof vm.SourceTextModule !== 'function') {
  test('Phase 25 World Hub Forensic Hardening Suite (Groups 1-10)', () => {
    const childEnv = { ...process.env };
    delete childEnv.NODE_TEST_CONTEXT;
    execFileSync(
      process.execPath,
      ['--experimental-vm-modules', '--test', fileURLToPath(import.meta.url)],
      { stdio: 'inherit', env: childEnv }
    );
  });
} else {
  const { createRouteContext, loadModule } = await import('./helpers/api-route-vm.mjs');

  const ROOT = process.cwd();
  const read = (rel) => readFileSync(join(ROOT, rel), 'utf8');

  const identity = await import('../src/lib/growth/outreachIdentity.mjs');
  const lettersMod = await import('../src/lib/growth/outreachLetters.server.mjs');
  const scraper = await import('../src/lib/growth/autonomousLeadScraper.server.mjs');
  const lifecycle = await import('../src/lib/growth/growthEventLifecycle.server.mjs');
  const engine = await import('../src/lib/growth/pokerLeadEngine.mjs');
  const leadTokens = await import('../src/lib/growth/pokerLeadTokens.server.mjs');
  const receiptMod = await import('../src/lib/growth/growthReceiptDelivery.server.mjs');
  const demoReqMod = await import('../src/lib/growth/commanderDemoRequest.mjs');
  const demoReqServerMod = await import('../src/lib/growth/commanderDemoRequest.server.mjs');

  function createMockSupabase(initialTables = {}) {
    const tables = {};
    const upsertPayloadsByTable = {};
    for (const [k, rows] of Object.entries(initialTables)) {
      tables[k] = rows.map((r) => ({ ...r }));
    }

    const readField = (row, col) => {
      if (col === 'metadata->ownerApproval') return row?.metadata?.ownerApproval ?? null;
      if (col === 'metadata->claim') return row?.metadata?.claim ?? null;
      if (col === 'metadata->letter') return row?.metadata?.letter ?? null;
      return row?.[col] ?? null;
    };

    return {
      tables,
      upsertPayloadsByTable,
      failTables: {},
      rpc: async () => ({ data: null, error: { message: 'rpc_mock_unused' } }),
      from(tableName) {
        if (!tables[tableName]) tables[tableName] = [];
        const predicates = [];
        const orders = [];
        let pendingUpdate = null;
        let pendingInsert = null;
        let pendingUpsert = null;
        let upsertOptions = null;
        let pendingDelete = false;
        let singleMode = false;
        let headCountOnly = false;
        let maxRows = Infinity;

        const chain = new Proxy(
          {},
          {
            get(_, prop) {
              if (prop === 'then') {
                return (resolve, reject) =>
                  Promise.resolve()
                    .then(() => {
                      if (this?.failTables?.[tableName]) {
                        return { data: null, error: this.failTables[tableName], count: 0 };
                      }
                      const list = tables[tableName];

                      if (pendingInsert) {
                        const items = Array.isArray(pendingInsert) ? pendingInsert : [pendingInsert];
                        const inserted = items.map((item, idx) => {
                          const row = {
                            id:
                              item.id ||
                              `00000000-0000-4000-8000-${String(list.length + idx + 1).padStart(12, '0')}`,
                            created_at: item.created_at || new Date().toISOString(),
                            ...item,
                          };
                          list.push(row);
                          return { ...row };
                        });
                        return {
                          data: singleMode ? inserted[0] || null : inserted,
                          error: null,
                          count: inserted.length,
                        };
                      }

                      if (pendingUpsert) {
                        const items = Array.isArray(pendingUpsert) ? pendingUpsert : [pendingUpsert];
                        if (!upsertPayloadsByTable[tableName]) upsertPayloadsByTable[tableName] = [];
                        upsertPayloadsByTable[tableName].push({
                          items: items.map((r) => ({ ...r })),
                          options: { ...(upsertOptions || {}) },
                        });
                        // Simulate PostgREST PGRST102 strict uniform key validation across batch objects
                        if (items.length > 1) {
                          const expectedKeys = Object.keys(items[0]).sort().join(',');
                          for (const item of items.slice(1)) {
                            const actualKeys = Object.keys(item).sort().join(',');
                            if (actualKeys !== expectedKeys) {
                              return {
                                data: null,
                                error: {
                                  code: 'PGRST102',
                                  message: 'All object keys must match across batch upsert',
                                },
                                count: 0,
                              };
                            }
                          }
                        }

                        const conflictCols = String(upsertOptions?.onConflict || '')
                          .split(',')
                          .map((s) => s.trim())
                          .filter(Boolean);
                        const ignoreDuplicates = Boolean(upsertOptions?.ignoreDuplicates);
                        const upserted = [];
                        for (let idx = 0; idx < items.length; idx += 1) {
                          const item = items[idx];
                          const existing =
                            conflictCols.length > 0
                              ? list.find((r) =>
                                  conflictCols.every((c) => readField(r, c) === readField(item, c))
                                )
                              : null;
                          if (existing) {
                            if (!ignoreDuplicates) {
                              Object.assign(existing, item);
                              upserted.push({ ...existing });
                            }
                          } else {
                            const row = {
                              id:
                                item.id ||
                                `00000000-0000-4000-8000-${String(list.length + idx + 1).padStart(12, '0')}`,
                              created_at: item.created_at || new Date().toISOString(),
                              ...item,
                            };
                            list.push(row);
                            upserted.push({ ...row });
                          }
                        }
                        return {
                          data: singleMode ? upserted[0] || null : upserted,
                          error: null,
                          count: upserted.length,
                        };
                      }

                      let matched = list.filter((r) => predicates.every((fn) => fn(r)));
                      if (pendingDelete) {
                        tables[tableName] = list.filter((r) => !matched.includes(r));
                        return { data: matched, error: null, count: matched.length };
                      }
                      if (orders.length > 0) {
                        matched = [...matched].sort((a, b) => {
                          for (const ord of orders) {
                            const av = readField(a, ord.col);
                            const bv = readField(b, ord.col);
                            if (av == null && bv == null) continue;
                            if (av == null) return ord.nullsFirst ? -1 : 1;
                            if (bv == null) return ord.nullsFirst ? 1 : -1;
                            if (av < bv) return ord.ascending ? -1 : 1;
                            if (av > bv) return ord.ascending ? 1 : -1;
                          }
                          return 0;
                        });
                      }
                      matched = matched.slice(0, maxRows);

                      if (pendingUpdate) {
                        for (const r of matched) {
                          Object.assign(r, pendingUpdate);
                        }
                      }

                      if (headCountOnly) {
                        return { data: null, error: null, count: matched.length };
                      }
                      return {
                        data: singleMode
                          ? matched[0]
                            ? structuredClone(matched[0])
                            : null
                          : matched.map((r) => structuredClone(r)),
                        error: null,
                        count: matched.length,
                      };
                    })
                    .then(resolve, reject);
              }

              return (...args) => {
                if (prop === 'select') {
                  if (args[1]?.head) headCountOnly = true;
                  return chain;
                }
                if (prop === 'update') {
                  [pendingUpdate] = args;
                  return chain;
                }
                if (prop === 'insert') {
                  [pendingInsert] = args;
                  return chain;
                }
                if (prop === 'upsert') {
                  const fail = this?.failTables?.[tableName];
                  if (fail) {
                    return Promise.resolve({ data: null, error: fail, count: 0 });
                  }
                  [pendingUpsert, upsertOptions] = args;
                  return chain;
                }
                if (prop === 'delete') {
                  pendingDelete = true;
                  return chain;
                }
                if (prop === 'eq') {
                  predicates.push((r) => readField(r, args[0]) === args[1]);
                } else if (prop === 'neq') {
                  predicates.push((r) => readField(r, args[0]) !== args[1]);
                } else if (prop === 'is') {
                  predicates.push((r) => readField(r, args[0]) === args[1]);
                } else if (prop === 'in') {
                  const allowed = Array.isArray(args[1]) ? args[1] : [];
                  predicates.push((r) => allowed.includes(readField(r, args[0])));
                } else if (prop === 'not') {
                  if (args[1] === 'is') {
                    predicates.push((r) => readField(r, args[0]) !== args[2]);
                  } else if (args[1] === 'ilike') {
                    const needle = String(args[2] || '').replace(/%/g, '').toLowerCase();
                    predicates.push(
                      (r) => !String(readField(r, args[0]) || '').toLowerCase().includes(needle)
                    );
                  }
                } else if (prop === 'ilike') {
                  const rawPat = String(args[1] || '').replace(/\\/g, '');
                  if (rawPat.startsWith('%') && rawPat.endsWith('%')) {
                    const sub = rawPat.slice(1, -1).toLowerCase();
                    predicates.push((r) =>
                      String(readField(r, args[0]) || '').toLowerCase().includes(sub)
                    );
                  } else {
                    const exact = rawPat.toLowerCase();
                    predicates.push(
                      (r) => String(readField(r, args[0]) || '').toLowerCase() === exact
                    );
                  }
                } else if (prop === 'gte') {
                  predicates.push((r) => {
                    const v = readField(r, args[0]);
                    return v != null && v >= args[1];
                  });
                } else if (prop === 'lte') {
                  predicates.push((r) => {
                    const v = readField(r, args[0]);
                    return v != null && v <= args[1];
                  });
                } else if (prop === 'order') {
                  orders.push({
                    col: args[0],
                    ascending: args[1]?.ascending !== false,
                    nullsFirst: Boolean(args[1]?.nullsFirst),
                  });
                } else if (prop === 'limit') {
                  maxRows = Number(args[0]) || Infinity;
                } else if (prop === 'maybeSingle' || prop === 'single') {
                  singleMode = true;
                }
                return chain;
              };
            },
          }
        );
        return chain;
      },
    };
  }

  function createMockRes() {
    const headers = {};
    return {
      statusCode: 200,
      headersSent: false,
      headers,
      body: null,
      setHeader(k, v) {
        headers[k.toLowerCase()] = v;
      },
      status(code) {
        this.statusCode = code;
        return this;
      },
      json(payload) {
        this.body = payload;
        this.headersSent = true;
        return this;
      },
      send(payload) {
        this.body = payload;
        this.headersSent = true;
        return this;
      },
      end(payload) {
        if (payload !== undefined) this.body = payload;
        this.headersSent = true;
        return this;
      },
    };
  }

  function signTwilio(token, url, params) {
    const keys = Object.keys(params).sort();
    let data = url;
    for (const k of keys) data += k + String(params[k]);
    return crypto.createHmac('sha1', token).update(data, 'utf8').digest('base64');
  }

  test('Group 1: harvestPublicRedditLeads falls back per-feed to PullPush when Reddit returns 403/429 and Arctic-Shift fails or returns 0 items', async () => {
    const calledUrls = [];
    const pullPushRes = await lifecycle.harvestPublicRedditLeads({
      referenceDate: new Date('2027-01-02T16:00:00Z'),
      fetchImpl: async (url) => {
        const u = String(url);
        calledUrls.push(u);
        if (u.includes('arctic-shift.photon-reddit.com')) {
          return new Response('Mirror 500', { status: 500 });
        }
        if (u.includes('reddit.com')) {
          return new Response('Blocked', { status: 403 });
        }
        if (u.includes('api.pullpush.io/reddit/search/submission/')) {
          return Response.json({
            data: [
              {
                id: 'pp101',
                author: 'friday_poker_host',
                subreddit: 'poker',
                title: 'Running our weekly 18-player home game tournament - need a better blind timer clock',
                selftext: 'Our current iPad poker clock keeps freezing during rebuys and waitlist seating.',
                permalink: '/r/poker/comments/pp101/running_our_weekly_home_game/',
                created_utc: Math.floor(Date.parse('2027-01-02T14:00:00Z') / 1000),
              },
            ],
          });
        }
        return new Response('Not Found', { status: 404 });
      },
    });

    assert.equal(pullPushRes.ok, true);
    assert.equal(pullPushRes.usedArcticShiftFallback, false);
    assert.equal(pullPushRes.usedPullPushFallback, true);
    assert.equal(pullPushRes.telemetry.fallbackSource, 'pullpush');
    assert.match(String(pullPushRes.telemetry.arcticError || ''), /500|arctic/);
    assert.ok(pullPushRes.leads.length >= 1);
    assert.equal(pullPushRes.leads[0].author_handle, 'friday_poker_host');
    assert.equal(pullPushRes.leads[0].nonprofit_ein, null);
    assert.equal(pullPushRes.leads[0].nonprofit_revenue_dollars, null);
    assert.ok(calledUrls.some((u) => u.startsWith('https://api.pullpush.io/reddit/search/submission/?subreddit=')));

    // Verify dual-mirror failure records both arcticError and pullpushError cleanly
    const bothFail = await lifecycle.harvestPublicRedditLeads({
      referenceDate: new Date('2027-01-02T16:00:00Z'),
      fetchImpl: async (url) => {
        const u = String(url);
        if (u.includes('arctic-shift.photon-reddit.com')) return Response.json({ data: [] });
        if (u.includes('reddit.com')) return new Response('Rate limited', { status: 429 });
        if (u.includes('api.pullpush.io')) return new Response('Bad Gateway', { status: 502 });
        return new Response('Err', { status: 500 });
      },
    });
    assert.equal(bothFail.ok, false);
    assert.equal(bothFail.telemetry.arcticError, 'arctic_empty');
    assert.match(String(bothFail.telemetry.pullpushError || ''), /502|pullpush/);
  });

  test('Group 2 & Group 3: uniform growth_social_leads batch keys prevent PGRST102, HN uses typoTolerance=false, StackExchange merges tagged=home-game, and growthHarvesterHandler never masks upsertError', async () => {
    const requestedUrls = [];
    const db = createMockSupabase({
      poker_venues: [],
      growth_social_leads: [],
      growth_captured_leads: [],
      growth_charity_events: [{ id: 'ch1', is_public: true }],
      growth_auto_outreach_queue: [],
      cron_health_log: [],
    });

    const summary = await lifecycle.runHourlyPublicLeadHarvesterAndDigest(db, {
      referenceDate: new Date('2027-01-02T16:15:00Z'), // 10:15 AM CT (non-digest hour)
      scraperDeadlineMs: 100,
      fetchImpl: async (url) => {
        const u = String(url);
        requestedUrls.push(u);
        if (u.includes('api.stackexchange.com') && u.includes('tagged=home-game')) {
          return Response.json({
            items: [
              {
                question_id: 99101,
                title: 'How should I structure blinds when I host my home game tournament for 16 players?',
                body: '<p>I run a monthly poker home game and need a reliable blind clock and payout schedule.</p>',
                creation_date: Math.floor(Date.parse('2027-01-02T12:00:00Z') / 1000),
                owner: { display_name: 'AustinHomeHost', link: 'https://poker.stackexchange.com/users/99' },
              },
            ],
          });
        }
        if (u.includes('hn.algolia.com')) {
          return Response.json({ hits: [] });
        }
        if (u.includes('news.google.com') || u.includes('bing.com/news')) {
          return new Response(
            `<?xml version="1.0"?><rss><channel><item><title>Austin Rotary Foundation Annual Charity Poker Tournament Fundraiser</title><link>https://austinrotarygala.org/poker-night</link><description>Join our charity poker tournament fundraiser gala supporting local scholarships.</description><pubDate>Fri, 02 Jan 2027 12:00:00 GMT</pubDate></item></channel></rss>`,
            { status: 200, headers: { 'content-type': 'application/rss+xml' } }
          );
        }
        if (u.includes('projects.propublica.org/nonprofits/api/v2/search.json')) {
          return Response.json({
            organizations: [
              { ein: 741234567, name: 'Austin Rotary Foundation', city: 'Austin', state: 'TX', totrevenue: 850000 },
            ],
          });
        }
        return Response.json({ items: [], data: { children: [] } });
      },
    });

    // Verify HN &typoTolerance=false and StackExchange &tagged=home-game
    assert.ok(
      requestedUrls.some(
        (u) => u.includes('hn.algolia.com/api/v1/search_by_date') && u.includes('typoTolerance=false')
      ),
      'Hacker News Algolia query must enforce typoTolerance=false'
    );
    assert.ok(
      requestedUrls.some(
        (u) => u.includes('api.stackexchange.com/2.3/questions') && u.includes('tagged=home-game')
      ),
      'StackExchange query must include tagged=home-game'
    );

    // Our mock DB strictly enforces PGRST102 uniform keys across batch upserts!
    assert.equal(summary.upsertError, null);
    assert.ok(summary.insertedSocialCount >= 2);
    const batchCall = db.upsertPayloadsByTable.growth_social_leads?.[0];
    assert.ok(batchCall && batchCall.items.length >= 2);
    const firstKeySet = Object.keys(batchCall.items[0]).sort();
    for (const row of batchCall.items) {
      assert.deepEqual(Object.keys(row).sort(), firstKeySet);
      assert.ok('nonprofit_ein' in row);
      assert.ok('nonprofit_revenue_dollars' in row);
    }
    assert.ok(
      db.tables.growth_social_leads.some(
        (r) => r.platform === 'stackexchange' && r.author_handle === 'AustinHomeHost'
      )
    );

    // Verify live-reminders.js growthHarvesterHandler does NOT mask upsertError when insertedSocialCount === 0
    const cronSrc = read('pages/api/cron/live-reminders.js');
    assert.match(cronSrc, /hasFatalSocialUpsertFailure = Boolean\(upsertError && insertedSocialCount === 0\)/);
    assert.match(cronSrc, /freshCandidatesCount,/);
    assert.match(cronSrc, /upsertError,/);
  });

  test('Group 4: discoverDirectWebOrganizerWebsites writes source_kind venue_b2b and upserts on platform,normalized_handle,post_url', () => {
    const scraperSrc = read('src/lib/growth/autonomousLeadScraper.server.mjs');
    const fnStart = scraperSrc.indexOf('export async function discoverDirectWebOrganizerWebsites');
    const fnEnd = scraperSrc.indexOf('export async function ', fnStart + 40);
    assert.ok(fnStart > 0);
    const fnSlice = scraperSrc.slice(fnStart, fnEnd > fnStart ? fnEnd : fnStart + 12000);
    assert.doesNotMatch(fnSlice, /'website_scrape'/);
    assert.match(fnSlice, /target\.sourceType === 'meetup_event_website' \? 'event_feed' : 'venue_b2b'/);
    assert.match(fnSlice, /\{\s*onConflict:\s*'platform,normalized_handle,post_url'\s*\}/);
  });

  test('Group 5: isAttributableOutreachEmail honors v18.3+/v18.4 discovery methods and growthIngestHandler persists venueId, tableCount, bookingUrl, and extractionMethod end-to-end', async () => {
    // 1. Verify isAttributableOutreachEmail across new discovery methods + personal/parent-company mailboxes
    assert.equal(
      scraper.isAttributableOutreachEmail('charitychair@gmail.com', {
        websiteUrl: 'https://ohiocharitypoker.org',
        organizationName: 'Ohio Charity Poker',
        sourceMethod: 'state_registry',
      }),
      true
    );
    assert.equal(
      scraper.isAttributableOutreachEmail('cardroomowner@yahoo.com', {
        websiteUrl: 'https://lonewolfpoker.com',
        organizationName: 'Lone Wolf Poker',
        sourceMethod: 'venues_snapshot',
      }),
      true
    );
    assert.equal(
      scraper.isAttributableOutreachEmail('director@parentgamingholdings.com', {
        websiteUrl: 'https://rivercardhouse.com',
        organizationName: 'River Card House',
        sourceMethod: 'facebook_page_rescue',
      }),
      true
    );
    assert.equal(
      scraper.isAttributableOutreachEmail('poker@alamocardgroup.com', {
        websiteUrl: 'https://alamocardclub.com',
        organizationName: 'Alamo Card Club',
        sourceMethod: 'bing_rss_offsite_rescue',
      }),
      true
    );
    assert.equal(
      scraper.isAttributableOutreachEmail('td@houstonpokerhouse.com', {
        websiteUrl: 'https://houstonpokerhouse.com',
        organizationName: 'Houston Poker House',
        sourceMethod: 'direct_structure_pdf',
      }),
      true
    );
    assert.equal(
      scraper.isAttributableOutreachEmail('info@pacificcardroom.com', {
        websiteUrl: 'https://pacificcardroom.com',
        organizationName: 'Pacific Card Room',
        sourceMethod: 'verified_domain_candidate_probe',
      }),
      true
    );

    // 2. Verify upsertScrapedLeadAndEnqueueOutreach writes table_count onto growth_captured_leads and blocks venueId 1996
    const db = createMockSupabase({
      growth_suppressions: [],
      newsletter_subscribers: [],
      growth_captured_leads: [],
      growth_auto_outreach_queue: [],
    });

    const enq = await scraper.upsertScrapedLeadAndEnqueueOutreach(db, {
      email: 'gm@capitalcardclub.com',
      alternateEmails: ['td@capitalcardclub.com'],
      prospectName: 'Capital Card Club',
      organizationName: 'Capital Card Club',
      vertical: 'poker_clubs',
      sourceType: 'poker_venue_website',
      sourceUrl: 'https://capitalcardclub.com/contact',
      websiteUrl: 'https://capitalcardclub.com',
      venueId: 412,
      tableCount: 24,
      city: 'Austin',
      state: 'TX',
      prospectTimezone: 'America/Chicago',
      extraMetadata: {
        venueId: 412,
        tableCount: 24,
        pokerTables: 24,
        bookingUrl: 'https://smarter.poker/club-commander/book?org=Capital+Card+Club',
        setupBookingUrl: 'https://smarter.poker/club-commander/book?org=Capital+Card+Club',
        extractionMethod: 'venues_snapshot',
        roiCalculatorUrl: '/club-commander/poker-room-roi-calculator?tables=24',
        clubJaqkDemoUrl: 'https://commander.smarter.poker/commander/tables?demo=jaqk&fast=1&role=owner',
      },
      nowIso: '2027-01-02T16:30:00.000Z',
    });

    assert.equal(enq.queued, true);
    assert.equal(db.tables.growth_captured_leads.length, 1);
    assert.equal(db.tables.growth_captured_leads[0].table_count, 24);
    assert.equal(db.tables.growth_auto_outreach_queue.length, 1);
    assert.equal(db.tables.growth_auto_outreach_queue[0].venue_id, 412);
    assert.equal(db.tables.growth_auto_outreach_queue[0].metadata.tableCount, 24);
    assert.equal(db.tables.growth_auto_outreach_queue[0].metadata.pokerTables, 24);
    assert.equal(db.tables.growth_auto_outreach_queue[0].metadata.extractionMethod, 'venues_snapshot');
    assert.ok(db.tables.growth_auto_outreach_queue[0].metadata.setupBookingUrl.includes('/club-commander/book'));

    // Verify growthIngestHandler source contract includes venueId !== 1996, tableCount, bookingUrl, extractionMethod
    const cronSrc = read('pages/api/cron/live-reminders.js');
    assert.match(cronSrc, /rawVenueIdNum !== 1996/);
    assert.match(cronSrc, /pokerTables:\s*syncMeta\.tableCount/);
    assert.match(cronSrc, /setupBookingUrl:\s*syncMeta\.bookingUrl/);
    assert.match(cronSrc, /extractionMethod:\s*syncMeta\.extractionMethod/);
  });

  test('Group 6: previewOutreachDraftBatch renders exact LETTERS[kind] wording & fingerprints matching decideLetters across room, league, host, and non-approvable kinds', async () => {
    const idRoom = '33333333-3333-4333-8333-000000000001';
    const idLeague = '33333333-3333-4333-8333-000000000002';
    const idHost = '33333333-3333-4333-8333-000000000003';
    const idCharity = '33333333-3333-4333-8333-000000000004';
    const ownerActor = '47965354-0e56-43ef-931c-ddaab82af765';

    const db = createMockSupabase({
      growth_auto_outreach_queue: [
        {
          id: idRoom,
          tracking_token: 'ao_' + 'e1'.repeat(14),
          prospect_email: 'gm@bayoucardroom.com',
          organization_name: 'Bayou Card Room',
          venue_id: 501,
          vertical: 'poker_clubs',
          outreach_status: 'queued',
          touch_count: 0,
          touch1_sent_at: null,
          metadata: {},
        },
        {
          id: idLeague,
          tracking_token: 'ao_' + 'e2'.repeat(14),
          prospect_email: 'director@metrobarpoker.com',
          organization_name: 'Metro Bar Poker',
          venue_id: null,
          vertical: 'bar_leagues',
          outreach_status: 'queued',
          touch_count: 0,
          touch1_sent_at: null,
          metadata: {},
        },
        {
          id: idHost,
          tracking_token: 'ao_' + 'e3'.repeat(14),
          prospect_email: 'host@fridaynightcards.com',
          organization_name: 'Friday Night Cards',
          venue_id: null,
          vertical: 'home_games',
          outreach_status: 'queued',
          touch_count: 0,
          touch1_sent_at: null,
          metadata: {},
        },
        {
          id: idCharity,
          tracking_token: 'ao_' + 'e4'.repeat(14),
          prospect_email: 'events@helpinghandsgala.org',
          organization_name: 'Helping Hands Gala',
          venue_id: null,
          vertical: 'charities',
          outreach_status: 'queued',
          touch_count: 0,
          touch1_sent_at: null,
          metadata: {},
        },
      ],
    });

    const preview = await lifecycle.previewOutreachDraftBatch(db, {
      ids: [idRoom, idLeague, idHost, idCharity],
    });
    assert.equal(preview.ok, true);
    assert.equal(preview.count, 4);
    const byId = new Map(preview.drafts.map((d) => [d.id, d]));

    assert.equal(byId.get(idRoom).letterKind, 'room');
    assert.equal(byId.get(idRoom).approvable, true);
    assert.equal(byId.get(idLeague).letterKind, 'league');
    assert.equal(byId.get(idLeague).approvable, true);
    assert.equal(byId.get(idHost).letterKind, 'host');
    assert.equal(byId.get(idHost).approvable, true);
    assert.equal(byId.get(idCharity).letterKind, null);
    assert.equal(byId.get(idCharity).approvable, false);

    // Approve mixed-kind batch in ONE single decideLetters call via lettersByKind (zero per-item HTTP loops) and verify exact wording & fingerprint match!
    const batchRes = await lettersMod.decideLetters(
      db,
      {
        decision: 'approve',
        ids: [idRoom, idLeague, idHost, idCharity],
        lettersByKind: {
          room: lettersMod.LETTERS.room,
          league: lettersMod.LETTERS.league,
          host: lettersMod.LETTERS.host,
        },
        words: 'Batch verified',
      },
      ownerActor,
      new Date('2027-01-02T17:00:00Z')
    );
    assert.equal(batchRes.ok, true);
    assert.equal(batchRes.done.length, 3);
    assert.deepEqual(batchRes.refused, ['Helping Hands Gala']);
    for (const id of [idRoom, idLeague, idHost]) {
      const savedRow = db.tables.growth_auto_outreach_queue.find((r) => r.id === id);
      assert.equal(byId.get(id).subject, savedRow.metadata.letter.subject);
      assert.equal(byId.get(id).text, savedRow.metadata.letter.text);
      assert.equal(byId.get(id).fingerprint, savedRow.metadata.ownerApproval.fingerprints[0]);
    }

    // Verify AdminGrowthLeadsClient.jsx source wiring for resolveClientLetterKind, 'letter' touch check, and partitioned batch approval
    const adminSrc = read('src/components/growth/clients/AdminGrowthLeadsClient.jsx');
    assert.match(adminSrc, /given\.touches\.includes\('letter'\) \|\| given\.touches\.includes\(1\)/);
    assert.match(adminSrc, /export function resolveClientLetterKind\(row\)/);
    assert.match(adminSrc, /isRowTierAPlusDirectDomain\(r\) && resolveClientLetterKind\(r\) !== null/);
    assert.match(adminSrc, /handleApproveSelectedDraftBatch/);
  });

  test('Group 7: two-pass DST localWallClockToUtcIso refinement, equal-offset slotLabel sync, default /club-commander/book source, and 15-Minute confirmation receipt with .ics attachment', async () => {
    const slugSrc = read('pages/club-commander/[slug].js');
    assert.match(slugSrc, /const firstGuess = guessUtcMs - offsetAt\(guessUtcMs\);/);
    assert.match(slugSrc, /return new Date\(guessUtcMs - offsetAt\(firstGuess\)\)\.toISOString\(\);/);
    assert.match(slugSrc, /matchedSlot\.slotLabel !== selectedSlotLabel/);
    assert.match(slugSrc, /landingPath:\s*'\/club-commander\/'\s*\+\s*slug/);

    // Execute real localWallClockToUtcIso across US DST spring-forward boundary (Sunday March 8, 2026 at 03:30 AM America/Chicago -> CDT UTC-5 = 08:30Z, whereas 1-pass wrongly returned 09:30Z)
    const fnStart = slugSrc.indexOf('export function localWallClockToUtcIso');
    const fnEnd = slugSrc.indexOf('export function buildUpcomingWeekdaySetupSlots');
    const ctx = vm.createContext({ Date, Intl, Number });
    vm.runInContext(
      `${slugSrc.slice(fnStart, fnEnd).replace('export ', '')}\nthis.toUtc = localWallClockToUtcIso;`,
      ctx
    );
    assert.equal(ctx.toUtc(2026, 3, 8, 3, 30, 'America/Chicago'), '2026-03-08T08:30:00.000Z');
    assert.equal(ctx.toUtc(2026, 11, 1, 1, 30, 'America/Chicago'), '2026-11-01T06:30:00.000Z');

    // Verify dispatchSetupCallBookingReceipt sends 15-Minute confirmation + personalized jaqkDemoUrl + .ics attachment
    const sentEmails = [];
    const savedKey = process.env.RESEND_API_KEY;
    process.env.RESEND_API_KEY = 're_test_booking';
    try {
      const receipt = await lifecycle.dispatchSetupCallBookingReceipt({
        toEmail: 'gm@mountainpoker.com',
        contactKey: 'email:gm@mountainpoker.com',
        organizationName: 'Mountain Poker Club',
        preferredSlot: 'Tue, Jan 5 at 10:00 AM (America/Phoenix)',
        timezone: 'America/Phoenix',
        slotIso: '2027-01-05T17:00:00.000Z',
        jaqkDemoUrl:
          'https://commander.smarter.poker/commander/tables?demo=jaqk&fast=1&role=owner&org=Mountain+Poker+Club&tables=16',
        icsContent: 'BEGIN:VCALENDAR\r\nVERSION:2.0\r\nEND:VCALENDAR\r\n',
        fetchImpl: async (_url, init) => {
          sentEmails.push(JSON.parse(init.body));
          return Response.json({ id: 'mail-setup-15m' });
        },
      });
      assert.equal(receipt.sent, true);
      assert.equal(sentEmails.length, 1);
      assert.match(sentEmails[0].subject, /15-Minute Club Commander Setup Call/);
      assert.match(sentEmails[0].text, /15-Minute Club Commander/);
      assert.match(sentEmails[0].text, /org=Mountain\+Poker\+Club&tables=16/);
      assert.equal(Array.isArray(sentEmails[0].attachments), true);
      assert.equal(sentEmails[0].attachments[0].filename, 'smarter-poker-club-commander-setup-call.ics');
    } finally {
      if (savedKey === undefined) delete process.env.RESEND_API_KEY;
      else process.env.RESEND_API_KEY = savedKey;
    }

    // Verify capture.js defaults source to '/club-commander/book'
    const db = createMockSupabase({
      growth_suppressions: [],
      growth_captured_leads: [],
      growth_auto_outreach_queue: [],
    });
    const captureRoute = (
      await loadModule(
        'pages/api/growth/capture.js',
        {
          apiSupabase: { getServiceSupabase: () => db },
          apiRateLimit: { applyRateLimit: () => true, LIMITS: { write: {}, read: {} } },
          apiErrorHandler: { reportApiError: () => {} },
          indexingService: { submitToIndexNow: async () => {} },
          pokerLeadEngine: engine,
          'pokerLeadTokens.server': leadTokens,
          commanderDemoRequest: demoReqMod,
          'commanderDemoRequest.server': demoReqServerMod,
          'growthReceiptDelivery.server': receiptMod,
          'growthEventLifecycle.server': {
            ...lifecycle,
            dispatchSetupCallBookingReceipt: async () => ({ sent: true }),
          },
        },
        createRouteContext()
      )
    ).namespace;

    const res = createMockRes();
    await captureRoute.default(
      {
        method: 'POST',
        headers: {},
        body: {
          action: 'book_commander_setup_call',
          organizationName: 'Phoenix Card House',
          email: 'owner@phoenixcardhouse.com',
          timezone: 'America/Phoenix',
          slotIso: '2027-01-05T17:00:00.000Z',
          slotLabel: 'Tue, Jan 5 at 10:00 AM (America/Phoenix)',
          isSyntheticProbe: true,
        },
      },
      res
    );
    assert.equal(res.statusCode, 200);
    assert.equal(
      db.tables.growth_captured_leads[0]?.tool_config?.demoRequests?.[0]?.source,
      '/club-commander/book'
    );
  });

  test('Group 8: synthetic probes short-circuit cleanly on Step 1 capture, and free organizer calculators persist organizer role_type/expected_players, seed growth_live_clocks, and email structure summaries keyed by sourceTool', async () => {
    const db = createMockSupabase({
      growth_suppressions: [],
      growth_captured_leads: [],
      growth_live_clocks: [],
      growth_social_leads: [],
    });
    const sentReceipts = [];
    const ownerAlerts = [];
    const savedKey = process.env.RESEND_API_KEY;
    process.env.RESEND_API_KEY = 're_test_calc';

    try {
      const captureRoute = (
        await loadModule(
          'pages/api/growth/capture.js',
          {
            apiSupabase: { getServiceSupabase: () => db },
            apiRateLimit: { applyRateLimit: () => true, LIMITS: { write: {}, read: {} } },
            apiErrorHandler: { reportApiError: () => {} },
            indexingService: { submitToIndexNow: async () => {} },
            pokerLeadEngine: engine,
            'pokerLeadTokens.server': leadTokens,
            commanderDemoRequest: demoReqMod,
            'commanderDemoRequest.server': demoReqServerMod,
            'growthReceiptDelivery.server': {
              sendGrowthCaptureReceipt: (adm, opts) =>
                receiptMod.sendGrowthCaptureReceipt(adm, {
                  ...opts,
                  fetchImpl: async (_url, init) => {
                    sentReceipts.push(JSON.parse(init.body));
                    return Response.json({ id: `rcpt-${sentReceipts.length}` });
                  },
                }),
            },
            'growthEventLifecycle.server': {
              ...lifecycle,
              sendInstantOwnerWhaleAlert: async (_adm, lead) => {
                ownerAlerts.push(lead);
                return { alerted: true };
              },
            },
          },
          createRouteContext()
        )
      ).namespace;

      // 1. Synthetic probe flag & synthetic probe email return 200 with ZERO DB writes and ZERO alerts
      for (const probeBody of [
        { email: 'reallooking@club.com', vertical: 'poker_clubs', elapsedMs: 3000, isSyntheticProbe: true },
        { email: 'e2e-probe@audit.smarter.poker', vertical: 'poker_clubs', elapsedMs: 3000 },
      ]) {
        const probeRes = createMockRes();
        await captureRoute.default({ method: 'POST', headers: {}, body: probeBody }, probeRes);
        assert.equal(probeRes.statusCode, 200);
        assert.equal(probeRes.body?.ok, true);
        assert.equal(probeRes.body?.syntheticProbe, true);
        assert.equal(probeRes.body?.leadId, null);
      }
      assert.equal(db.tables.growth_captured_leads.length, 0);
      assert.equal(ownerAlerts.length, 0);
      assert.equal(sentReceipts.length, 0);

      // 2. Blind Structure Calculator submission -> infers club_manager, expected_players=27, seeds growth_live_clocks, and emails summaryLines
      const blindRes = createMockRes();
      await captureRoute.default(
        {
          method: 'POST',
          headers: {},
          body: {
            email: 'td@lonestarcardhouse.com',
            vertical: 'poker_clubs',
            elapsedMs: 3200,
            landingPath: '/tools/blind-structure-calculator',
            toolConfig: {
              sourceTool: 'blind-structure-calculator',
              players: 27,
              startingStack: 20000,
              levelMinutes: 20,
              blindSchedule: [
                { level: 1, smallBlind: 100, bigBlind: 100, ante: 100, minutes: 20 },
                { level: 2, smallBlind: 100, bigBlind: 200, ante: 200, minutes: 20 },
              ],
              summaryLines: [
                '27 Entries | 20,000 Starting Stack | 20-Min Levels',
                'Level 1: 100/100 (BB Ante 100) (20 Mins)',
              ],
            },
          },
        },
        blindRes
      );
      assert.equal(blindRes.statusCode, 200);
      assert.equal(db.tables.growth_captured_leads.length, 1);
      const savedLead = db.tables.growth_captured_leads[0];
      assert.equal(savedLead.role_type, 'club_manager');
      assert.equal(savedLead.expected_players, 27);
      assert.equal(db.tables.growth_live_clocks.length, 1);
      assert.equal(db.tables.growth_live_clocks[0].table_code, blindRes.body.tableCode);
      assert.equal(db.tables.growth_live_clocks[0].remaining_seconds, 1200);
      assert.equal(db.tables.growth_live_clocks[0].total_entrants, 27);
      assert.equal(db.tables.growth_live_clocks[0].blind_structure.length, 2);
      assert.equal(sentReceipts.length, 1);
      assert.match(sentReceipts[0].text, /Calculated Structure Summary:/);
      assert.match(sentReceipts[0].text, /Level 1: 100\/100/);

      // 3. Immediate Payout Calculator submission by same organizer within 5 minutes -> different sourceTool bypasses 5-min cooldown and sends payout summary!
      const payoutRes = createMockRes();
      await captureRoute.default(
        {
          method: 'POST',
          headers: {},
          body: {
            email: 'td@lonestarcardhouse.com',
            vertical: 'poker_clubs',
            elapsedMs: 3500,
            landingPath: '/tools/payout-calculator',
            toolConfig: {
              sourceTool: 'payout-calculator',
              entries: 45,
              netPrizePool: 4325,
              placesPaid: 7,
              payoutSchedule: [
                { place: 1, pct: 34, amount: 1470 },
                { place: 2, pct: 22, amount: 952 },
              ],
              summaryLines: ['Net Prize Pool: $4,325 | 7 Places Paid', 'Place #1: $1,470 (34.00%)'],
            },
          },
        },
        payoutRes
      );
      assert.equal(payoutRes.statusCode, 200);
      assert.equal(sentReceipts.length, 2);
      assert.match(sentReceipts[1].text, /Place #1: \$1,470/);
      assert.equal(db.tables.growth_live_clocks[0].payout_structure.length, 2);

      // Verify all 3 calculator pages wire roleType, expectedPlayers, and summaryLines
      for (const p of [
        'pages/tools/blind-structure-calculator.js',
        'pages/tools/payout-calculator.js',
        'pages/tools/chop-calculator.js',
      ]) {
        const calcSrc = read(p);
        assert.match(calcSrc, /roleType:\s*resolvedRoleType/);
        assert.match(calcSrc, /expectedPlayers:/);
        assert.match(calcSrc, /summaryLines/);
      }
    } finally {
      if (savedKey === undefined) delete process.env.RESEND_API_KEY;
      else process.env.RESEND_API_KEY = savedKey;
    }
  });

  test('Group 9: resend.js unwraps object recipients & matches outreachToken-only inbound replies with zero new imports; Twilio webhooks skip applyRateLimit, dedupe MessageSid, and achieve full B2B closer parity', async () => {
    // 1. Verify resend.js VM loader compatibility (strictly zero new static imports), object address unwrapping, and outreachToken-only guard
    const tokInbound = 'ao_' + 'f1'.repeat(14);
    const db = createMockSupabase({
      newsletter_subscribers: [
        { id: 'sub-1', email: 'vip@clubplayer.com', source: 'admin_import', is_active: true },
      ],
      newsletter_campaigns: [],
      profiles: [],
      growth_suppressions: [],
      growth_captured_leads: [],
      growth_auto_outreach_queue: [
        {
          id: 'q-tok-only',
          tracking_token: tokInbound,
          prospect_email: 'gm@hiddenfromroom.com',
          organization_name: 'Hidden From Room',
          outreach_status: 'touch1_sent',
          touch_count: 1,
          next_touch_after: '2027-01-06T15:00:00Z',
          metadata: {},
        },
      ],
    });

    const resendMod = (
      await loadModule(
        'pages/api/webhooks/resend.js',
        {
          supabaseServerClient: { createClient: () => db },
          svixSignature: { verifySvixSignature: () => true },
          webhookReplay: { claimWebhookEventId: async () => ({ duplicate: false }) },
          campaignTelemetry: {
            applyCampaignTelemetryEvent: () => ({ errorSummary: '', opens: 0, clicks: 0 }),
            parseCampaignTelemetrySummary: () => ({}),
            parseCampaignSectionClicks: () => ({}),
          },
          utmAttribution: { classifyClickedEmailSection: () => 'cta' },
          outreachIdentity: identity,
          resendAccount: await import('../src/lib/email/resendAccount.mjs'),
          pokerLeadEngine: engine,
          'growthEventLifecycle.server': {
            ...lifecycle,
            notifyOwnerOnInboundGrowthReply: async () => ({ ok: true, alerted: true }),
          },
        },
        createRouteContext({ process: { env: { RESEND_WEBHOOK_SECRET: 'whsec_test' } } })
      )
    ).namespace;

    // Telemetry event with `{ email }` object recipient
    const openRes = createMockRes();
    await resendMod.default(
      {
        method: 'POST',
        headers: {},
        body: JSON.stringify({
          type: 'email.opened',
          data: { to: [{ email: 'VIP Player <vip@clubplayer.com>' }] },
        }),
      },
      openRes
    );
    assert.equal(openRes.statusCode, 200);
    assert.match(String(db.tables.newsletter_subscribers[0].source), /^engaged:/);

    // Bounce event with `{ address }` object recipient
    const bounceRes = createMockRes();
    await resendMod.default(
      {
        method: 'POST',
        headers: {},
        body: JSON.stringify({
          type: 'email.bounced',
          data: { to: [{ address: 'Dead Mailbox <deadbox@bouncedclub.com>' }] },
        }),
      },
      bounceRes
    );
    assert.equal(bounceRes.statusCode, 200);
    assert.equal(bounceRes.body?.suppressed, 1);
    assert.ok(
      db.tables.growth_suppressions.some((s) => s.normalized_value === 'deadbox@bouncedclub.com')
    );

    // Inbound reply with empty `from` but valid `outreachToken` in `to`
    const tokOnlyReply = await resendMod.handleInboundGrowthEmailReply(
      db,
      {
        data: {
          from: '',
          to: [{ email: `organizers+${tokInbound.slice(3)}@outreach.smarter.poker` }],
          subject: 'Re: Hidden From Room',
          text: 'Can we book a 15-minute call Thursday afternoon?',
        },
      },
      '2027-01-02T17:00:00.000Z'
    );
    assert.equal(tokOnlyReply.matched, true);
    assert.equal(db.tables.growth_auto_outreach_queue[0].outreach_status, 'replied');
    assert.equal(db.tables.growth_auto_outreach_queue[0].next_touch_after, null);

    // 2. Verify growth-sms-inbound.js skips shared-IP applyRateLimit after valid X-Twilio-Signature
    const seenSids = new Set();
    let rateLimiterCalled = false;
    const smsDb = createMockSupabase({
      growth_suppressions: [],
      newsletter_subscribers: [],
      profiles: [],
      sms_delivery_receipts: [],
      growth_auto_outreach_queue: [
        {
          id: 'q-sms-1',
          prospect_phone: '+15125550177',
          prospect_email: 'gm@austincards.com',
          organization_name: 'Austin Cards',
          vertical: 'poker_clubs',
          outreach_status: 'touch1_sent',
          next_touch_after: '2027-01-05T15:00:00Z',
          metadata: {},
        },
      ],
      growth_captured_leads: [
        {
          id: 'cap-sms-1',
          table_code: 'PC-AUST01',
          vertical: 'poker_clubs',
          role_type: 'club_manager',
          email: 'gm@austincards.com',
          phone_e164: '+15125550177',
          organization_name: 'Austin Cards',
          triage_status: 'new',
          parent_table_code: null,
          tool_config: {},
        },
      ],
    });

    const twilioSecret = 'twilio_phase25_secret';
    const savedTwilio = process.env.TWILIO_AUTH_TOKEN;
    process.env.TWILIO_AUTH_TOKEN = twilioSecret;
    try {
      // Verify VM loadModule with rateLimiter returning FALSE still succeeds on valid X-Twilio-Signature!
      const { signatureValid } = await import('../src/lib/sms/twilioSignature.mjs');
      const vmSms = await loadModule(
        'pages/api/webhooks/growth-sms-inbound.js',
        {
          apiSupabase: { getServiceSupabase: () => smsDb },
          apiRateLimit: {
            applyRateLimit: () => {
              rateLimiterCalled = true;
              return false;
            },
            LIMITS: { write: {}, read: {} },
          },
          apiErrorHandler: { reportApiError() {} },
          twilioSignature: { signatureValid },
          pokerLeadEngine: engine,
          'pokerLeadTokens.server': leadTokens,
        },
        createRouteContext({ process: { env: { TWILIO_AUTH_TOKEN: twilioSecret } } })
      );

      const url = 'https://smarter.poker/api/webhooks/growth-sms-inbound';
      const stopParams = { From: '+15125550188', Body: 'STOP', MessageSid: 'SM_STOP_1' };
      const stopSig = signTwilio(twilioSecret, url, stopParams);
      const stopRes = createMockRes();
      await vmSms.namespace.default(
        {
          method: 'POST',
          headers: { host: 'smarter.poker', 'x-forwarded-proto': 'https', 'x-twilio-signature': stopSig },
          body: stopParams,
        },
        stopRes
      );
      assert.equal(rateLimiterCalled, false, 'signed Twilio webhook must never invoke shared-IP applyRateLimit');
      assert.equal(stopRes.statusCode, 200);
      assert.ok(
        smsDb.tables.growth_suppressions.some((s) => s.normalized_value === '+15125550188')
      );

      // Verify both twilio-inbound.js and growth-sms-inbound.js wire claimWebhookEventId, B2B unsubscribe outreach_status, inboundSmsReplies, vip_starred, and notifyOwnerOnInboundGrowthReply
      for (const hookPath of [
        'pages/api/webhooks/growth-sms-inbound.js',
        'pages/api/webhooks/twilio-inbound.js',
      ]) {
        const src = read(hookPath);
        assert.match(src, /claimWebhookEventId\(/, `${hookPath} must dedupe Twilio MessageSid replays`);
        assert.match(src, /outreach_status:\s*'unsubscribed'/, `${hookPath} must mark outreach_status unsubscribed on B2B SMS opt-out`);
        assert.match(src, /recordUnifiedGrowthSuppression\(/, `${hookPath} must invoke recordUnifiedGrowthSuppression on B2B SMS opt-out`);
        assert.match(src, /notifyOwnerOnInboundGrowthReply\(/, `${hookPath} must alert owner on B2B SMS human reply`);
        assert.match(src, /inboundSmsReplies/, `${hookPath} must append inboundSmsReplies on growth_captured_leads`);
        assert.match(src, /'vip_starred'/, `${hookPath} must promote B2B SMS replier triage_status to vip_starred`);
      }
      void seenSids;
    } finally {
      if (savedTwilio === undefined) delete process.env.TWILIO_AUTH_TOKEN;
      else process.env.TWILIO_AUTH_TOKEN = savedTwilio;
    }
  });

  test('Group 10: warmup club URL bridge, preserved ref_player/ref_handle/UTMs across StartHub & all 8 StartClients, diacritic/punctuation folding, and 24-char CODE_RE parity', async () => {
    // 1. Verify CODE_RE widened to {4,24} across all 4 table-scan & TV surfaces
    for (const rel of [
      'pages/table-scan/[code].js',
      'pages/api/growth/table-scan.js',
      'src/components/growth/clients/TableScanClient.jsx',
      'pages/tv/[code].js',
    ]) {
      assert.match(
        read(rel),
        /const CODE_RE = \/\^\[A-Z0-9-\]\{4,24\}\$\/i;/,
        `${rel} must support 4..24 char table codes`
      );
    }

    // 2. Verify pages/table-scan/[code].js exposes online_warmup_club_url
    const tableScanPageSrc = read('pages/table-scan/[code].js');
    assert.match(tableScanPageSrc, /online_warmup_club_url/);
    assert.match(tableScanPageSrc, /onlineWarmupClubUrl/);

    // 3. Verify buildWaitlistWarmupArenaHref & buildPlayerToHostBountyUrls in TableScanClient.jsx
    const tableScanClientSrc = read('src/components/growth/clients/TableScanClient.jsx');
    const hStart = tableScanClientSrc.indexOf('const ALLOWED_RESCUE_PATH_RE');
    const hEnd = tableScanClientSrc.indexOf('function normalizeRsvpChoice');
    const helperJs = tableScanClientSrc
      .slice(hStart, hEnd)
      .replace(/export function /g, 'function ');
    const ctx = vm.createContext({ URL, encodeURIComponent });
    vm.runInContext(
      `${helperJs}\nthis.warmupHref = buildWaitlistWarmupArenaHref;\nthis.bountyUrls = buildPlayerToHostBountyUrls;`,
      ctx
    );

    assert.equal(
      ctx.warmupHref('HG-FRIDAY2027', '/clubs/austin-home-club?auto=1'),
      '/clubs/austin-home-club?warmup=1&return_clock=HG-FRIDAY2027&utm_source=waitlist_warmup'
    );
    assert.equal(
      ctx.warmupHref('HG-FRIDAY2027', 'https://smarter.poker/hub/club-arena/?club=ca_99&auto=1'),
      'https://smarter.poker/hub/club-arena/?club=ca_99&warmup=1&return_clock=HG-FRIDAY2027&utm_source=waitlist_warmup'
    );
    assert.equal(
      ctx.warmupHref('HG-FRIDAY2027', 'https://evil.example/phish'),
      '/hub/club-arena/?warmup=1&return_clock=HG-FRIDAY2027&utm_source=waitlist_warmup'
    );

    // Diacritics & benign punctuation folding in both TableScanClient and capture.js cleanRefPlayerToken
    const bounty = ctx.bountyUrls("@José O'Connor (#7)");
    assert.equal(bounty.encodedHandle, 'Jose_OConnor_7');
    assert.match(bounty.relativePath, /ref_player=Jose_OConnor_7/);

    const captureMod = (
      await loadModule(
        'pages/api/growth/capture.js',
        {
          apiSupabase: { getServiceSupabase: () => null },
          apiRateLimit: { applyRateLimit: () => true, LIMITS: { write: {}, read: {} } },
          apiErrorHandler: { reportApiError: () => {} },
          indexingService: { submitToIndexNow: async () => {} },
          pokerLeadEngine: engine,
          'pokerLeadTokens.server': leadTokens,
          commanderDemoRequest: demoReqMod,
          'commanderDemoRequest.server': demoReqServerMod,
          'growthReceiptDelivery.server': receiptMod,
          'growthEventLifecycle.server': lifecycle,
        },
        createRouteContext()
      )
    ).namespace;

    assert.equal(captureMod.cleanRefPlayerToken("@José O'Connor (#7)"), 'Jose OConnor 7');
    assert.equal(captureMod.cleanRefPlayerToken('François_Poker (VIP)'), 'Francois_Poker VIP');
    assert.equal(captureMod.cleanRefPlayerToken('Jose_OConnor_7'), 'Jose_OConnor_7');
    assert.equal(captureMod.cleanRefPlayerToken('<script>alert(1)</script>'), null);

    // 4. Verify StartHubClient and all 8 *StartClient.jsx preserve ref_player, ref_handle, utm_source, utm_medium, utm_campaign and pass refPlayer/refHandle
    const startHubSrc = read('src/components/growth/clients/StartHubClient.jsx');
    for (const key of ['ref_player', 'ref_handle', 'utm_source', 'utm_medium', 'utm_campaign']) {
      assert.ok(startHubSrc.includes(`'${key}'`), `StartHubClient must preserve ${key}`);
    }

    const startClients = [
      'BarLeagueStartClient.jsx',
      'CampusLeagueStartClient.jsx',
      'CasinoVendorStartClient.jsx',
      'CharityPokerStartClient.jsx',
      'CreatorStartClient.jsx',
      'HomeGameStartClient.jsx',
      'PlayOnlineStartClient.jsx',
      'PokerClubStartClient.jsx',
    ];
    for (const file of startClients) {
      const src = read(`src/components/growth/clients/${file}`);
      for (const key of ['ref_player', 'ref_handle', 'utm_source', 'utm_medium', 'utm_campaign']) {
        assert.ok(src.includes(`'${key}'`), `${file} preservedBackHref must preserve ${key}`);
      }
      assert.match(src, /\brefPlayer\b/, `${file} must pass refPlayer in Step 1 capture`);
      assert.match(src, /\brefHandle\b/, `${file} must pass refHandle in Step 1 capture`);
    }
  });
}
