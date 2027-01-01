import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

import * as identity from '../src/lib/growth/outreachIdentity.mjs';
import * as scraper from '../src/lib/growth/autonomousLeadScraper.server.mjs';
import * as lifecycle from '../src/lib/growth/growthEventLifecycle.server.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OWNER_USER_ID = '47965354-0e56-43ef-931c-ddaab82af765';

function readSource(relPath) {
  return readFileSync(join(ROOT, relPath), 'utf8');
}

function getNestedField(row, rawPath) {
  if (!row || typeof row !== 'object') return null;
  if (rawPath.includes('->>')) {
    const [objCol, jsonKey] = rawPath.split('->>');
    const container = row[objCol];
    if (!container || typeof container !== 'object') return null;
    const val = container[jsonKey];
    return val === undefined || val === null ? null : String(val);
  }
  if (rawPath.includes('->')) {
    const [objCol, jsonKey] = rawPath.split('->');
    const container = row[objCol];
    if (!container || typeof container !== 'object') return null;
    return container[jsonKey] ?? null;
  }
  return row[rawPath] ?? null;
}

function createInMemorySupabase(initialTables = {}, exactCountsOverride = {}) {
  const tables = {
    growth_auto_outreach_queue: [],
    growth_captured_leads: [],
    growth_social_leads: [],
    growth_suppressions: [],
    growth_mx_domain_cache: [],
    growth_live_clocks: [],
    growth_charity_events: [],
    growth_venue_demand: [],
    newsletter_subscribers: [],
    notifications: [],
    profiles: [],
    cron_health_log: [],
    poker_venues: [],
    poker_series: [],
    ...initialTables,
  };

  return {
    tables,
    async rpc(name) {
      if (name === 'organizer_invite_canary') return { data: { ok: false, reason: 'disabled_in_unit' }, error: null };
      return { data: null, error: null };
    },
    from(table) {
      const predicates = [];
      let selectOptions = null;
      let pendingUpdate = null;
      let pendingInsert = null;
      let pendingUpsertOpts = null;
      let singleRow = false;
      let maxRows = Infinity;
      let sortCol = null;
      let sortAsc = true;

      const builder = new Proxy(
        {},
        {
          get(_, prop) {
            if (prop === 'then') {
              return (resolve, reject) =>
                Promise.resolve()
                  .then(() => {
                    if (!tables[table]) tables[table] = [];
                    const rows = tables[table];

                    if (pendingInsert !== null) {
                      const items = Array.isArray(pendingInsert) ? pendingInsert : [pendingInsert];
                      const written = [];
                      for (const item of items) {
                        const conflictCols = pendingUpsertOpts?.onConflict
                          ? String(pendingUpsertOpts.onConflict)
                              .split(',')
                              .map((s) => s.trim())
                          : null;
                        const existingIdx = conflictCols
                          ? rows.findIndex((r) =>
                              conflictCols.every((c) => r[c] !== undefined && r[c] === item[c])
                            )
                          : -1;
                        if (existingIdx >= 0) {
                          if (!pendingUpsertOpts?.ignoreDuplicates) {
                            rows[existingIdx] = { ...rows[existingIdx], ...item };
                            written.push(rows[existingIdx]);
                          }
                        } else {
                          const nextRow = {
                            id:
                              item.id ||
                              `00000000-0000-4000-8000-${String(rows.length + 1).padStart(12, '0')}`,
                            created_at: item.created_at || new Date().toISOString(),
                            ...item,
                          };
                          rows.push(nextRow);
                          written.push(nextRow);
                        }
                      }
                      return {
                        data: singleRow ? written[0] || null : written,
                        error: null,
                        count: written.length,
                      };
                    }

                    let matched = rows.filter((r) => predicates.every((fn) => fn(r)));
                    if (sortCol) {
                      matched = [...matched].sort((a, b) => {
                        const av = getNestedField(a, sortCol) ?? '';
                        const bv = getNestedField(b, sortCol) ?? '';
                        if (av === bv) return 0;
                        return (av > bv ? 1 : -1) * (sortAsc ? 1 : -1);
                      });
                    }
                    const totalMatched =
                      selectOptions?.head && exactCountsOverride[table] !== undefined
                        ? exactCountsOverride[table]
                        : matched.length;
                    const sliced = matched.slice(0, maxRows);

                    if (pendingUpdate !== null) {
                      for (const target of sliced) {
                        Object.assign(target, pendingUpdate);
                      }
                    }

                    if (selectOptions?.head) {
                      return { data: null, error: null, count: totalMatched };
                    }
                    return {
                      data: singleRow
                        ? sliced[0]
                          ? { ...sliced[0] }
                          : null
                        : sliced.map((r) => ({ ...r })),
                      error: null,
                      count: totalMatched,
                    };
                  })
                  .then(resolve, reject);
            }

            return (...args) => {
              if (prop === 'select') {
                selectOptions = args[1] || null;
              } else if (prop === 'insert') {
                pendingInsert = args[0];
              } else if (prop === 'upsert') {
                pendingInsert = args[0];
                pendingUpsertOpts = args[1] || {};
              } else if (prop === 'update') {
                pendingUpdate = args[0];
              } else if (prop === 'eq') {
                predicates.push((r) => getNestedField(r, args[0]) === args[1]);
              } else if (prop === 'neq') {
                predicates.push((r) => getNestedField(r, args[0]) !== args[1]);
              } else if (prop === 'in') {
                const set = new Set(Array.isArray(args[1]) ? args[1] : []);
                predicates.push((r) => set.has(getNestedField(r, args[0])));
              } else if (prop === 'ilike') {
                const pat = String(args[1] || '')
                  .replace(/\\([_%\\*])/g, '$1')
                  .toLowerCase();
                predicates.push(
                  (r) => String(getNestedField(r, args[0]) || '').toLowerCase() === pat
                );
              } else if (prop === 'is') {
                predicates.push((r) => getNestedField(r, args[0]) === args[1]);
              } else if (prop === 'not') {
                if (args[1] === 'is') {
                  predicates.push((r) => getNestedField(r, args[0]) !== args[2]);
                }
              } else if (prop === 'gte') {
                predicates.push((r) => {
                  const v = getNestedField(r, args[0]);
                  return v != null && v >= args[1];
                });
              } else if (prop === 'gt') {
                predicates.push((r) => {
                  const v = getNestedField(r, args[0]);
                  return v != null && Number(v) > Number(args[1]);
                });
              } else if (prop === 'lte') {
                predicates.push((r) => {
                  const v = getNestedField(r, args[0]);
                  return v != null && v <= args[1];
                });
              } else if (prop === 'order') {
                sortCol = args[0];
                sortAsc = args[1]?.ascending !== false;
              } else if (prop === 'limit') {
                maxRows = Number(args[0]) || Infinity;
              } else if (prop === 'maybeSingle' || prop === 'single') {
                singleRow = true;
              }
              return builder;
            };
          },
        }
      );
      return builder;
    },
  };
}

async function withEnv(overrides, fn) {
  const saved = {};
  for (const k of Object.keys(overrides)) saved[k] = process.env[k];
  for (const [k, v] of Object.entries(overrides)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
  try {
    return await fn();
  } finally {
    for (const [k, v] of Object.entries(saved)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  }
}

test('Deliverable 1: Circuit breaker excludes skipped rows, throttles 1-2 bounces, enters 24h half_open_probe, and alerts owner on true pause', async () => {
  const refNow = new Date('2026-12-31T16:00:00Z');

  // Exact production deadlock reproduction: 4 skipped rows with touch1_sent_at != null + 15 real sends + 1 bounce
  const deadlockRows = [
    ...Array.from({ length: 4 }, (_, i) => ({
      id: `sk-${i}`,
      outreach_status: 'skipped',
      touch1_sent_at: '2026-12-30T14:00:00Z',
    })),
    ...Array.from({ length: 15 }, (_, i) => ({
      id: `ok-${i}`,
      outreach_status: 'touch1_sent',
      touch1_sent_at: '2026-12-30T15:00:00Z',
    })),
    {
      id: 'b-1',
      outreach_status: 'bounced',
      touch1_sent_at: '2026-12-31T12:00:00Z',
      updated_at: '2026-12-31T12:05:00Z',
    },
  ];
  const cured = lifecycle.evaluateOutreachDeliverabilityCircuitBreaker(deadlockRows, 90, {
    referenceDate: refNow,
  });
  assert.equal(cured.sent7d, 16, 'skipped rows must be excluded from sent7d');
  assert.equal(cured.bounced7d, 1);
  assert.equal(cured.state, 'healthy');
  assert.equal(cured.effectiveDailyCap, 90);

  // 1 bounce in 25 real sends (4%) -> throttled (45), NEVER 0!
  const oneInTwentyFive = lifecycle.evaluateOutreachDeliverabilityCircuitBreaker(
    Array.from({ length: 25 }, (_, i) => ({
      outreach_status: i === 0 ? 'bounced' : 'touch1_sent',
      touch1_sent_at: '2026-12-31T10:00:00Z',
      updated_at: '2026-12-31T10:05:00Z',
    })),
    90,
    { referenceDate: refNow }
  );
  assert.equal(oneInTwentyFive.state, 'throttled');
  assert.equal(oneInTwentyFive.effectiveDailyCap, 45);

  // True hard pause: sent7d >= 20 && rawRate >= 0.05 WITH fresh <12h bounce
  const freshSpikeRows = Array.from({ length: 35 }, (_, i) => ({
    outreach_status: i < 3 ? 'bounced' : 'touch1_sent',
    touch1_sent_at: i === 0 ? '2026-12-31T08:00:00Z' : '2026-12-29T10:00:00Z',
    updated_at: i === 0 ? '2026-12-31T11:00:00Z' : '2026-12-29T10:00:00Z',
  }));
  const hardPaused = lifecycle.evaluateOutreachDeliverabilityCircuitBreaker(freshSpikeRows, 90, {
    referenceDate: refNow,
  });
  assert.equal(hardPaused.state, 'paused_high_bounce');
  assert.equal(hardPaused.effectiveDailyCap, 0);
  assert.equal(hardPaused.bounces24h, 1);

  // 12h+ Auto-Recovery Trial Probe (outreachTrialCap): all bounces older than 12h reopen at OUTREACH_TRIAL_DAILY_CAP (10)
  const cooledOffRows = Array.from({ length: 35 }, (_, i) => ({
    outreach_status: i < 3 ? 'bounced' : 'touch1_sent',
    touch1_sent_at: '2026-12-29T10:00:00Z',
    updated_at: '2026-12-29T12:00:00Z',
  }));
  const cooledGuard = lifecycle.evaluateOutreachDeliverabilityCircuitBreaker(cooledOffRows, 90, {
    referenceDate: refNow,
  });
  assert.equal(cooledGuard.state, 'paused_high_bounce');
  assert.equal(cooledGuard.bounces24h, 0);
  assert.equal(lifecycle.outreachTrialCap(cooledOffRows, refNow.getTime()), lifecycle.OUTREACH_TRIAL_DAILY_CAP);

  // Owner alert deduplication on paused_high_bounce inside processAutonomousOutreachQueue
  const dbPaused = createInMemorySupabase({
    growth_auto_outreach_queue: freshSpikeRows.map((r, idx) => ({ id: `sp-${idx}`, ...r })),
  });
  await withEnv({ RESEND_BULK_API_KEY: 're_test', CRON_SECRET: 'sec' }, async () => {
    const firstTick = await lifecycle.processAutonomousOutreachQueue(dbPaused, { approval: () => true,
      referenceDate: refNow,
      fetchImpl: async () => Response.json({ id: 'msg-1' }),
    });
    assert.equal(firstTick.pausedByCircuitBreaker, true);
    assert.equal(firstTick.deliverabilityCircuit.state, 'paused_high_bounce');

    // Simulate existing notification row written within 24h -> second tick must NOT send duplicate alert
    dbPaused.tables.notifications.push({
      id: 'notif-cb-1',
      user_id: OWNER_USER_ID,
      type: 'system',
      title: 'Outreach Circuit Breaker Paused (24h Cooldown)',
      created_at: '2026-12-31T15:30:00Z',
    });
    const secondTick = await lifecycle.processAutonomousOutreachQueue(dbPaused, { approval: () => true,
      referenceDate: refNow,
      fetchImpl: async () => Response.json({ id: 'msg-2' }),
    });
    assert.equal(secondTick.ownerAlertSent, false, 'duplicate 24h circuit-breaker owner alert must be suppressed');
  });
});

test('Deliverable 2: Department-role local-parts, sports-media/affiliate domains, parked MX cache, and pre-send quality gate', async () => {
  const blockedLocalParts = [
    'hr', 'humanresources', 'human-resources', 'careers', 'jobs', 'recruiting',
    'recruitment', 'talent', 'mediarelations', 'media-relations', 'press',
    'publicrelations', 'pr', 'webaccess', 'accessibility', 'ada', 'boxoffice',
    'tickets', 'ticketing', 'legal', 'privacy', 'dmca', 'copyright', 'billing',
    'ap', 'ar', 'payroll', 'accounting', 'compliance', 'abuse', 'security',
    'postmaster', 'webmaster', 'hostmaster', 'noreply', 'no-reply', 'donotreply',
    'do-not-reply', 'mailer-daemon',
  ];
  for (const local of blockedLocalParts) {
    assert.equal(
      scraper.isEligibleScrapedOutreachEmail(`${local}@royalcardhouse.com`, {
        sourceMethod: 'mailto',
      }),
      false,
      `Expected department role ${local}@ to be hard-blocked`
    );
  }
  for (const goodEmail of [
    'poker@royalcardhouse.com',
    'director@royalcardhouse.com',
    'info@royalcardhouse.com',
    'april@royalcardhouse.com',
    'art@royalcardhouse.com',
    'president@royalcardhouse.com',
    'marketing@northernquest.com',
  ]) {
    assert.equal(
      scraper.isEligibleScrapedOutreachEmail(goodEmail, { sourceMethod: 'mailto' }),
      true,
      `Expected organizer inbox ${goodEmail} to remain eligible`
    );
  }

  const sportsAffiliateDomains = [
    'actionnetwork.com', 'oddsshark.com', 'vegasinsider.com', 'covers.com',
    'draftkings.com', 'fanduel.com', 'betmgm.com', 'espn.com', 'cbssports.com',
    'bleacherreport.com', 'sbnation.com', 'theathletic.com', 'rotowire.com',
    'fantasypros.com', 'gambling.com', 'usbets.com', 'legalsportsreport.com',
  ];
  for (const dom of sportsAffiliateDomains) {
    assert.equal(
      scraper.isEligibleScrapedOutreachEmail(`poker@${dom}`, {
        pageHost: dom,
        sourceMethod: 'mailto',
      }),
      false,
      `Expected sports/affiliate domain ${dom} to be hard-blocked`
    );
    assert.equal(
      scraper.verifyEntityMatchesDiscoveredDomain(
        'Vegas Insider Poker Room',
        `https://www.${dom}/poker`,
        'Poker Room Schedule'
      ),
      false,
      `Expected entity domain matcher to reject ${dom}`
    );
  }

  // Parked / sinkhole MX detection + DB cache round-trip
  const mxDb = createInMemorySupabase();
  for (const sinkhole of [
    'mail.sedoparking.com',
    'mx.bodis.com',
    'mail.parkingcrew.net',
    'mx.above.com',
    'mx1.parklogic.com',
    'localhost',
    '0.0.0.0',
    'sinkhole.invalid',
  ]) {
    const domSlug = sinkhole.replace(/[^a-z0-9]/gi, '') + 'cardroom.com';
    const verdict = await scraper.verifyPreSendOutreachMailbox(`poker@${domSlug}`, {
      adm: mxDb,
      nowMs: Date.parse('2026-12-31T16:00:00Z'),
      dnsResolver: {
        resolveMx: async () => [{ exchange: sinkhole, priority: 10 }],
      },
    });
    assert.equal(verdict.valid, false, `Expected parked MX ${sinkhole} to fail`);
    assert.equal(verdict.reason, 'parked_or_sinkhole_mx');
  }
  const allowedReasons = new Set([
    'mx_ok',
    'implicit_a_ok',
    'rfc7505_null_mx',
    'no_mx_or_a',
    'dns_error',
    'unknown',
  ]);
  assert.ok(mxDb.tables.growth_mx_domain_cache.length >= 8);
  for (const row of mxDb.tables.growth_mx_domain_cache) {
    assert.ok(
      allowedReasons.has(row.mx_reason),
      `Cached mx_reason ${row.mx_reason} must satisfy Postgres CHECK constraint`
    );
  }

  // Pre-send queue quality gate rotates to alternate email or skips with disqualified_presend_quality_gate
  const queueDb = createInMemorySupabase({
    growth_auto_outreach_queue: [
      {
        id: 'q-rot',
        dedupe_key: 'email:hr@lonestarpokerclub.com',
        tracking_token: 'ao_' + 'a'.repeat(28),
        prospect_email: 'hr@lonestarpokerclub.com',
        alternate_emails: ['poker@lonestarpokerclub.com'],
        organization_name: 'Lone Star Poker Club',
        website_url: 'https://lonestarpokerclub.com',
        vertical: 'poker_clubs',
        state: 'TX',
        outreach_status: 'queued',
        touch_count: 0,
        metadata: { extractionMethod: 'mailto' },
      },
      {
        id: 'q-skip',
        dedupe_key: 'email:tickets@bayoucardclub.com',
        tracking_token: 'ao_' + 'b'.repeat(28),
        prospect_email: 'tickets@bayoucardclub.com',
        alternate_emails: ['careers@bayoucardclub.com'],
        organization_name: 'Bayou Card Club',
        website_url: 'https://bayoucardclub.com',
        vertical: 'poker_clubs',
        state: 'LA',
        outreach_status: 'queued',
        touch_count: 0,
        metadata: { extractionMethod: 'mailto' },
      },
    ],
  });
  const sentTo = [];
  await withEnv(
    {
      RESEND_BULK_API_KEY: 're_bulk',
      CRON_SECRET: 'sec',
      GROWTH_CAPTURE_SECRET: 'capture-secret-123456',
    },
    async () => {
      await lifecycle.processAutonomousOutreachQueue(queueDb, { approval: () => true,
        referenceDate: new Date('2026-12-31T16:30:00Z'),
        verifyMxImpl: async () => ({ valid: true }),
        fetchImpl: async (_url, init) => {
          sentTo.push([JSON.parse(init.body).to].flat()[0]);
          return Response.json({ id: 'msg-ok' });
        },
      });
    }
  );
  assert.deepEqual(sentTo, ['poker@lonestarpokerclub.com']);
  const skippedRow = queueDb.tables.growth_auto_outreach_queue.find((r) => r.id === 'q-skip');
  assert.equal(skippedRow.outreach_status, 'skipped');
  assert.equal(skippedRow.last_error, 'disqualified_presend_quality_gate');
});

test('Deliverable 3: Multi-subdomain sender pool & cross-vertical 30-day organization cooldown', async () => {
  // Default unset -> outreach.smarter.poker
  assert.deepEqual(identity.listOutreachSendingDomains({}), ['outreach.smarter.poker']);
  const defaultSender = identity.outreachSender('ao_' + '1'.repeat(28), {
    RESEND_BULK_API_KEY: 're_pro',
  });
  assert.equal(defaultSender.from, 'Dan at Smarter.Poker <dan@outreach.smarter.poker>');

  // Multi-subdomain pool deterministic selection & reply token extraction
  const poolEnv = {
    RESEND_BULK_API_KEY: 're_pro',
    OUTREACH_SENDING_DOMAINS:
      'outreach.smarter.poker, clubs.smarter.poker, organizers.smarter.poker',
  };
  assert.deepEqual(identity.listOutreachSendingDomains(poolEnv), [
    'outreach.smarter.poker',
    'clubs.smarter.poker',
    'organizers.smarter.poker',
  ]);
  const pickedDomains = new Set();
  for (let i = 0; i < 30; i += 1) {
    const tok = 'ao_' + i.toString(16).padStart(28, 'a');
    const dom = identity.selectOutreachSendingDomain(tok, poolEnv);
    pickedDomains.add(dom);
    assert.equal(identity.selectOutreachSendingDomain(tok, poolEnv), dom, 'must be deterministic');
    const sender = identity.outreachSender(tok, poolEnv);
    assert.equal(identity.outreachTokenFromRecipients([sender.replyTo], poolEnv), tok);
  }
  assert.equal(pickedDomains.size, 3, 'tokens must distribute across all 3 pool subdomains');

  // Cross-vertical 30-day org cooldown
  assert.equal(
    scraper.normalizeOrganizationCooldownKey('The Lodge Card Club LLC', 'TX'),
    scraper.normalizeOrganizationCooldownKey('Lodge Card Club Championship Series', 'TX')
  );
  assert.notEqual(
    scraper.normalizeOrganizationCooldownKey('Texas Card House', 'TX'),
    scraper.normalizeOrganizationCooldownKey('Texas Poker Club', 'TX')
  );

  const cooldownDb = createInMemorySupabase({
    growth_auto_outreach_queue: [
      {
        id: 'q-existing-venue',
        prospect_email: 'info@lodgecardclub.com',
        organization_name: 'The Lodge Card Club',
        vertical: 'poker_clubs',
        venue_id: 501,
        state: 'TX',
        outreach_status: 'touch1_sent',
        touch_count: 1,
        touch1_sent_at: '2026-12-20T15:00:00Z',
      },
    ],
  });
  const blockedEnqueue = await scraper.upsertScrapedLeadAndEnqueueOutreach(cooldownDb, {
    email: 'series@lodgecardclub.com',
    organizationName: 'Lodge Card Club Winter Poker Series',
    vertical: 'charities',
    state: 'TX',
    websiteUrl: 'https://lodgecardclub.com',
    extraMetadata: { extractionMethod: 'mailto' },
    nowIso: '2026-12-31T16:00:00Z',
  });
  assert.equal(blockedEnqueue.queued, false);
  assert.equal(blockedEnqueue.reason, 'org_cooldown_30d');
});

test('Deliverable 4: Operational pain-point hook + /preview/<slug> floor link + 1-click setup booking link in Touch 1/2/3', () => {
  const tok = 'ao_' + 'c'.repeat(28);
  const baseRow = {
    tracking_token: tok,
    prospect_email: 'gm@emeraldcardhouse.com',
    organization_name: 'Emerald Card House',
    vertical: 'poker_clubs',
    city: 'Seattle',
    state: 'WA',
    metadata: {
      venueSlug: 'emerald-card-house',
      pokerTables: 16,
      playerRequestCount: 19,
    },
  };

  for (const touchNumber of [1, 2, 3]) {
    const built = lifecycle.buildAutonomousProspectOutreachEmail(baseRow, {
      touchNumber,
      unsubUrl: 'https://smarter.poker/api/growth/unsubscribe?t=test',
    });
    assert.match(
      built.floorPreviewUrl,
      /^https:\/\/smarter\.poker\/preview\/emerald-card-house\?.*outreach=ao_c{28}/
    );
    assert.match(
      built.setupBookingUrl,
      /^https:\/\/smarter\.poker\/start\/poker-club\?book=1&.*outreach=ao_c{28}/
    );
    assert.ok(built.html.includes('/preview/emerald-card-house'), `Touch ${touchNumber} HTML missing /preview/<slug>`);
    assert.ok(built.html.includes('/start/poker-club?book=1'), `Touch ${touchNumber} HTML missing 1-click setup link`);
    assert.ok(built.text.includes('/preview/emerald-card-house'), `Touch ${touchNumber} text missing /preview/<slug>`);
    assert.ok(built.text.includes('/start/poker-club?book=1'), `Touch ${touchNumber} text missing 1-click setup link`);
    assert.doesNotMatch(built.html, /[\u2013\u2014]/);
    assert.ok(built.text.includes(lifecycle.CANONICAL_POSTAL_ADDRESS));
  }

  const charityHook = lifecycle.buildOperationalPainPointHook({
    organization_name: 'Rotary 501(c)(3) Charity Gala',
    vertical: 'charities',
  });
  assert.match(charityHook, /501\(c\)\(3\)|3\.5-hour/i);
});

test('Deliverable 5: 30-min Demo/ROI recovery, 60d dead-lead resurrection, 7d activation autopilot, and vertical yield allocator', async () => {
  const refNow = new Date('2026-12-31T16:30:00Z');
  const db = createInMemorySupabase({
    growth_auto_outreach_queue: [
      // 1) ROI-calculator-only abandonment 40 minutes ago (>= 30m, <= 48h)
      {
        id: 'q-roi-35m',
        dedupe_key: 'email:owner@sunsetpokerroom.com',
        tracking_token: 'ao_' + 'd'.repeat(28),
        prospect_email: 'owner@sunsetpokerroom.com',
        organization_name: 'Sunset Poker Room',
        website_url: 'https://sunsetpokerroom.com',
        vertical: 'poker_clubs',
        state: 'TX',
        outreach_status: 'clicked',
        touch_count: 1,
        touch1_sent_at: '2026-12-30T15:00:00Z',
        demo_launched_at: null,
        demo_followup_sent_at: null,
        trial_provisioned_at: null,
        replied_at: null,
        metadata: {
          extractionMethod: 'mailto',
          roi_calculated_at: '2026-12-31T15:45:00Z',
          roi_annual_savings_dollars: 14400,
          roi_tables: 18,
        },
      },
      // 2) 60-day dead-lead resurrection candidate
      {
        id: 'q-res-60d',
        dedupe_key: 'email:director@harborcardclub.com',
        tracking_token: 'ao_' + 'e'.repeat(28),
        prospect_email: 'director@harborcardclub.com',
        organization_name: 'Harbor Card Club',
        website_url: 'https://harborcardclub.com',
        vertical: 'poker_clubs',
        state: 'FL',
        outreach_status: 'touch3_sent',
        touch_count: 3,
        touch1_sent_at: '2026-10-15T15:00:00Z',
        touch3_sent_at: '2026-10-29T15:00:00Z',
        replied_at: null,
        trial_provisioned_at: null,
        metadata: { extractionMethod: 'mailto' },
      },
      // 3) Vertical yield allocator Touch 1 ordering: low-yield web scrape vs player_demand_trigger
      {
        id: 'q-t1-low',
        dedupe_key: 'email:info@lowyieldclub.com',
        tracking_token: 'ao_' + '1'.repeat(28),
        prospect_email: 'info@lowyieldclub.com',
        organization_name: 'Low Yield Club',
        website_url: 'https://lowyieldclub.com',
        vertical: 'creators',
        source_type: 'public_web_scrape',
        state: 'TX',
        outreach_status: 'queued',
        touch_count: 0,
        metadata: { extractionMethod: 'mailto' },
      },
      {
        id: 'q-t1-high',
        dedupe_key: 'email:poker@highdemandcharity.org',
        tracking_token: 'ao_' + '2'.repeat(28),
        prospect_email: 'poker@highdemandcharity.org',
        organization_name: 'High Demand Charity Gala',
        website_url: 'https://highdemandcharity.org',
        vertical: 'charities',
        source_type: 'player_demand_trigger',
        state: 'TX',
        outreach_status: 'queued',
        touch_count: 0,
        metadata: { extractionMethod: 'mailto', playerRequestCount: 11 },
      },
    ],
    growth_captured_leads: [
      // +4h no clock opted-in host
      {
        id: 'cap-4h',
        table_code: 'HG-444444',
        vertical: 'home_games',
        role_type: 'host',
        email: 'host4h@gmail.com',
        display_name: 'Alex Host',
        created_at: '2026-12-31T10:00:00Z',
        tool_config: {},
      },
      // +24h with live clock
      {
        id: 'cap-24h',
        table_code: 'HG-242424',
        vertical: 'home_games',
        role_type: 'host',
        email: 'host24h@gmail.com',
        display_name: 'Sam Host',
        created_at: '2026-12-30T10:00:00Z',
        tool_config: {},
      },
      // Completed/active session (>= 2 player scans)
      {
        id: 'cap-viral',
        table_code: 'BL-999999',
        vertical: 'bar_leagues',
        role_type: 'bar_league_host',
        email: 'leaguehost@gmail.com',
        display_name: 'Pat League',
        created_at: '2026-12-28T10:00:00Z',
        tool_config: {},
      },
      {
        id: 'scan-1',
        table_code: 'BL-000001',
        parent_table_code: 'BL-999999',
        vertical: 'bar_leagues',
        role_type: 'table_player',
        seat_status: 'confirmed',
      },
      {
        id: 'scan-2',
        table_code: 'BL-000002',
        parent_table_code: 'BL-999999',
        vertical: 'bar_leagues',
        role_type: 'table_player',
        seat_status: 'confirmed',
      },
      // Scraped cold business lead -> MUST NEVER receive activation autopilot!
      {
        id: 'cap-cold-scraped',
        table_code: 'PC-888888',
        vertical: 'poker_clubs',
        role_type: 'club_manager',
        email: 'info@scrapedcoldroom.com',
        display_name: 'Scraped Cold Room',
        created_at: '2026-12-30T08:00:00Z',
        tool_config: { autoScraped: true },
      },
    ],
    growth_live_clocks: [{ table_code: 'HG-242424', created_at: '2026-12-30T12:00:00Z' }],
  });

  const sentPayloads = [];
  await withEnv(
    {
      RESEND_BULK_API_KEY: 're_bulk',
      CRON_SECRET: 'sec',
      GROWTH_CAPTURE_SECRET: 'capture-secret-123456',
    },
    async () => {
      const outreachRes = await lifecycle.processAutonomousOutreachQueue(db, { approval: () => true,
        referenceDate: refNow,
        maxTouch1: 1, // Only 1 Touch 1 slot -> vertical yield allocator MUST pick highdemandcharity first!
        verifyMxImpl: async () => ({ valid: true }),
        fetchImpl: async (_url, init) => {
          sentPayloads.push(JSON.parse(init.body));
          return Response.json({ id: 'msg-' + sentPayloads.length });
        },
      });

      assert.equal(outreachRes.demoFollowupSentCount, 1, '30-min ROI abandonment follow-up must fire');
      assert.equal(outreachRes.resurrection60dSentCount, 1, '60-day resurrection check-in must fire');
      assert.equal(outreachRes.touch1SentCount, 1);

      const roiMail = sentPayloads.find((p) => [p.to].flat()[0] === 'owner@sunsetpokerroom.com');
      assert.ok(roiMail, 'ROI abandonment email sent');
      assert.match(roiMail.html, /\$14,400\/yr/);
      assert.match(roiMail.html, /18 tables/);

      const t1Mail = sentPayloads.find((p) =>
        ['poker@highdemandcharity.org', 'info@lowyieldclub.com'].includes([p.to].flat()[0])
      );
      assert.equal(
        [t1Mail.to].flat()[0],
        'poker@highdemandcharity.org',
        'Vertical yield allocator must dispatch player_demand_trigger charity ahead of low-yield web scrape'
      );

      const resRow = db.tables.growth_auto_outreach_queue.find((r) => r.id === 'q-res-60d');
      assert.ok(resRow.metadata.resurrection_60d_sent_at);

      // Activation Autopilot
      const activationPayloads = [];
      const actRes = await lifecycle.runOrganizerActivationAutopilot(db, {
        referenceDate: refNow,
        fetchImpl: async (_url, init) => {
          activationPayloads.push(JSON.parse(init.body));
          return Response.json({ id: 'act-' + activationPayloads.length });
        },
      });
      assert.equal(actRes.sent4hCount, 1);
      assert.equal(actRes.sent24hCount, 1);
      assert.equal(actRes.sentViralCount, 1);
      assert.equal(
        activationPayloads.some((p) => [p.to].flat()[0] === 'info@scrapedcoldroom.com'),
        false,
        'Scraped cold leads must NEVER receive activation autopilot emails'
      );
      const kitMail = activationPayloads.find((p) => [p.to].flat()[0] === 'host24h@gmail.com');
      assert.match(kitMail.html, /\/tools\/home-game-kit\?code=HG-242424/);
      const viralMail = activationPayloads.find((p) => [p.to].flat()[0] === 'leaguehost@gmail.com');
      assert.match(viralMail.html, /warmup=1/);
    }
  );
});

test('Deliverable 6: Multi-turn AI closer, unified cross-channel suppression, exact 3x/day digest counts, and self-healing watchdog + scorecard', async () => {
  // 6a. Stateful Multi-Turn AI Closer (caps conversation_history at 8 turns & handles objections)
  let history = Array.from({ length: 8 }, (_, idx) => ({
    role: idx % 2 === 0 ? 'prospect' : 'assistant',
    channel: 'email',
    text: `Turn ${idx + 1}`,
    at: '2026-12-30T10:00:00Z',
  }));
  const bravoTurn = lifecycle.classifyAndDraftMultiTurnCloserReply({
    text: 'We already use Bravo Poker Live across our 14 tables and are under contract.',
    channel: 'email',
    organizationName: 'riverfront poker club',
    existingHistory: history,
    metadata: { roi_annual_savings_dollars: 9800, roi_tables: 14 },
    row: { tracking_token: 'ao_' + '9'.repeat(28), city: 'Portland', state: 'OR' },
    nowIso: '2026-12-31T15:00:00Z',
  });
  assert.equal(bravoTurn.intent, 'competitor_bravo_pokeratlas');
  assert.equal(bravoTurn.conversationHistory.length, 8, 'conversation_history must stay capped at last 8 turns');
  assert.match(bravoTurn.replyDraft, /\$9,800\/yr/);
  assert.match(bravoTurn.replyDraft, /\/preview\//);

  const callTurn = lifecycle.classifyAndDraftMultiTurnCloserReply({
    text: 'Can you give me a call tomorrow morning to discuss a custom multi-room enterprise deal?',
    channel: 'sms',
    organizationName: 'Riverfront Poker Club',
    existingHistory: bravoTurn.conversationHistory,
    nowIso: '2026-12-31T16:00:00Z',
  });
  assert.equal(callTurn.intent, 'call_or_enterprise_request');
  assert.equal(callTurn.requiresImmediateOwnerAlert, true);

  // 6b. Unified Cross-Channel Global Suppression (+ owner immunity)
  const supDb = createInMemorySupabase({
    profiles: [
      { id: OWNER_USER_ID, email: 'dan.owner@smarter.poker', phone: '+17088863172' },
    ],
    growth_captured_leads: [
      {
        id: 'cap-optout-1',
        email: 'manager@crosschannelclub.com',
        phone_e164: '+15125550177',
        triage_status: 'new',
        tool_config: {},
      },
    ],
    growth_auto_outreach_queue: [
      {
        id: 'q-optout-1',
        prospect_email: 'manager@crosschannelclub.com',
        prospect_phone: '+15125550177',
        outreach_status: 'touch1_sent',
        next_touch_after: '2027-01-03T15:00:00Z',
        metadata: {},
      },
    ],
  });

  // Owner phone STOP immunity
  const ownerAttempt = await lifecycle.recordUnifiedGrowthSuppression(supDb, {
    phoneE164: '+17088863172',
    channel: 'twilio_sms_stop',
    reason: 'sms_stop',
  });
  assert.equal(ownerAttempt.ownerProtected, true);
  assert.equal(supDb.tables.growth_suppressions.length, 0);

  // Prospect SMS STOP -> suppresses BOTH phone AND linked email across all 3 tables!
  const crossOptOut = await lifecycle.recordUnifiedGrowthSuppression(supDb, {
    phoneE164: '+15125550177',
    channel: 'twilio_sms_stop',
    reason: 'sms_stop',
    nowIso: '2026-12-31T16:15:00Z',
  });
  assert.equal(crossOptOut.ok, true);
  assert.deepEqual(crossOptOut.suppressedEmails, ['manager@crosschannelclub.com']);
  assert.deepEqual(crossOptOut.suppressedPhones, ['+15125550177']);
  assert.equal(supDb.tables.growth_suppressions.length, 2);
  assert.equal(supDb.tables.growth_auto_outreach_queue[0].outreach_status, 'unsubscribed');
  assert.equal(
    supDb.tables.growth_auto_outreach_queue[0].metadata.suppressionAudit.channel,
    'twilio_sms_stop'
  );
  assert.equal(supDb.tables.growth_captured_leads[0].triage_status, 'suppressed');

  // 6c. Exact 3x/Day Digest (8 AM / 12 PM / 5 PM CT) True Counts (232 Inbound Leads, not capped at 30!) + Slot Dedupe
  const digestNotifs = [];
  const digestDb = createInMemorySupabase(
    {
      growth_captured_leads: Array.from({ length: 35 }, (_, i) => ({
        id: `cap-dig-${i}`,
        table_code: `PC-${100000 + i}`,
        vertical: 'poker_clubs',
        role_type: 'club_manager',
        email: `club${i}@cardroom${i}.com`,
        organization_name: `Card Room ${i}`,
        triage_status: 'new',
        created_at: '2026-12-31T15:00:00Z',
        tool_config: {},
      })),
    },
    { growth_captured_leads: 232, growth_social_leads: 0 }
  );
  // 18:14 UTC = 12:14 PM CT (12 PM Midday digest window!)
  const noonCtDate = new Date('2026-12-31T18:14:00Z');
  const earlyTrigger = await lifecycle.maybeTriggerScheduledOwnerDigestFromEvents(digestDb, {
    referenceDate: noonCtDate,
    notifyFn: async (_sb, payload) => {
      digestNotifs.push(payload);
      digestDb.tables.notifications.push({
        id: 'notif-digest-noon',
        user_id: payload.userId,
        type: payload.type,
        title: payload.title,
        data: payload.data,
        created_at: noonCtDate.toISOString(),
      });
      return { ok: true };
    },
  });
  assert.equal(earlyTrigger.triggered, true);
  assert.equal(earlyTrigger.undigestedCapturedCount, 232);
  assert.equal(digestNotifs.length, 1);
  assert.match(digestNotifs[0].body, /232 Inbound Funnel Lead\(s\)/);

  // Subsequent check at 12:26 PM CT for the same slot must dedupe cleanly
  const repeatSlot = await lifecycle.maybeTriggerScheduledOwnerDigestFromEvents(digestDb, {
    referenceDate: new Date('2026-12-31T18:26:00Z'),
    notifyFn: async () => {
      digestNotifs.push({ duplicate: true });
      return { ok: true };
    },
  });
  assert.equal(repeatSlot.triggered, false);
  assert.equal(repeatSlot.reason, 'already_sent_for_digest_window');
  assert.equal(digestNotifs.length, 1);

  // 6d. Self-Healing Pipeline Watchdog & Weekly Executive Funnel P&L Scorecard
  const watchdogAlerts = [];
  const wdDb = createInMemorySupabase({
    growth_auto_outreach_queue: Array.from({ length: 12 }, (_, i) => ({
      id: `q-stall-${i}`,
      prospect_email: `info@stall${i}.test`,
      metadata: { ownerApproval: { recipient: `info@stall${i}.test`, touches: [1], fingerprints: ['f'], at: '2026-12-31T09:00:00Z', words: 'approved' } },
      vertical: i % 2 === 0 ? 'charities' : 'poker_clubs',
      outreach_status: 'queued',
      subject_variant: 'b',
      mx_verified_at: '2026-12-31T10:00:00Z',
      updated_at: '2026-12-31T10:00:00Z',
    })),
    cron_health_log: [
      {
        cron_name: 'growth-lead-harvester',
        last_run_at: '2026-12-31T10:00:00Z', // 6.5h stale (> 3h)
        last_status: 'success',
      },
    ],
  });

  const wdRes = await lifecycle.runGrowthPipelineWatchdog(wdDb, {
    referenceDate: new Date('2026-12-31T16:30:00Z'),
    scorecard: true,
    skipDnsNetworkCheck: true,
    notifyFn: async (_sb, payload) => {
      watchdogAlerts.push(payload);
      return { ok: true };
    },
  });
  assert.equal(wdRes.ok, true);
  assert.equal(wdRes.healthy, false);
  assert.ok(wdRes.anomalies.some((a) => a.code === 'outreach_zero_sends_18h'));
  assert.ok(wdRes.anomalies.some((a) => a.code === 'stale_growth_lead_harvester'));
  assert.equal(wdRes.ownerAlertSent, true);
  assert.ok(wdRes.weeklyScorecard);
  assert.match(wdRes.weeklyScorecard.summaryLine, /Scraped:.*MX Verified:.*Sent:.*Trials:/);

  // Verify ?mode=growth-watchdog is wired in pages/api/cron/live-reminders.js (no new cron route!)
  const liveRemindersSrc = readSource('pages/api/cron/live-reminders.js');
  assert.match(liveRemindersSrc, /req\.query\?\.mode === 'growth-watchdog'/);
  assert.match(liveRemindersSrc, /withCronHealth\('growth-pipeline-watchdog'/);

  // Verify :00 exact 8 AM / 12 PM / 5 PM CT Owner Lead Digest wiring in pages/api/cron/daily-digest.js
  const dailyDigestSrc = readSource('pages/api/cron/daily-digest.js');
  assert.match(dailyDigestSrc, /maybeTriggerScheduledOwnerDigestFromEvents/);
  assert.match(dailyDigestSrc, /now\.hour === 8 \|\| now\.hour === 12 \|\| now\.hour === 17/);

  // Verify maybeTriggerScheduledOwnerDigestFromEvents stamps hourlyDigestIncludedAt on captured rows
  const stampedRow = digestDb.tables.growth_captured_leads[0];
  assert.ok(
    stampedRow?.tool_config?.hourlyDigestIncludedAt,
    'maybeTriggerScheduledOwnerDigestFromEvents must stamp hourlyDigestIncludedAt so subsequent slots never double-count'
  );

  // 6e. Upcoming 10-Min Setup Call T-2h Reminder (idempotent & quiet-hours compliant)
  const bookedAtIso = '2026-12-31T14:30:00Z'; // 8:30 AM CT
  const targetAfternoonMs = lifecycle.resolveBookedSetupCallTargetMs(bookedAtIso, 'today_afternoon');
  assert.ok(Number.isFinite(targetAfternoonMs), 'today_afternoon resolves to 2:00 PM CT');

  const reminderEmails = [];
  const reminderBells = [];
  const setupCallDb = createInMemorySupabase({
    growth_captured_leads: [
      {
        id: 'lead-setup-2h-1',
        vertical: 'poker_clubs',
        organization_name: 'Alamo Card House',
        email: 'gm@alamocardhouse.test',
        phone_e164: '+12105550144',
        contact_key: 'email:gm@alamocardhouse.test',
        triage_status: 'vip_starred',
        tool_config: {
          bookedSetupSlot: 'today_afternoon',
          setupCallBookedAt: bookedAtIso,
        },
        updated_at: bookedAtIso,
      },
    ],
  });

  // 12:15 PM CT (18:15Z) is T-1h45m before 2:00 PM CT (20:00Z) -> fires once
  const prevResendKey = process.env.RESEND_API_KEY;
  process.env.RESEND_API_KEY = 're_test_key_setup_2h';
  try {
    const remRes1 = await lifecycle.dispatchUpcomingSetupCallReminders(setupCallDb, {
      referenceDate: new Date(targetAfternoonMs - 105 * 60 * 1000),
      fetchImpl: async (_url, init) => {
        reminderEmails.push(JSON.parse(String(init?.body || '{}')));
        return { ok: true, status: 200, json: async () => ({ id: 're_msg_setup_2h' }) };
      },
      notifyFn: async (_sb, payload) => {
        reminderBells.push(payload);
        return { ok: true };
      },
    });
    assert.equal(remRes1.ok, true);
    assert.equal(remRes1.remindersSentCount, 1);
    assert.equal(reminderEmails.length, 1);
    assert.match(
      String(reminderEmails[0]?.headers?.['List-Unsubscribe'] || ''),
      /\/api\/growth\/unsubscribe\?t=/,
      'Setup-call reminder must use canonical ?t= unsubscribe URL via buildGrowthUnsubscribeUrl'
    );
    assert.equal(reminderBells.length, 1);
    assert.ok(setupCallDb.tables.growth_captured_leads[0].tool_config.setupCallReminderSentAt);

    // Repeat call 15m later is idempotent (0 duplicate reminders)
    const remRes2 = await lifecycle.dispatchUpcomingSetupCallReminders(setupCallDb, {
      referenceDate: new Date(targetAfternoonMs - 90 * 60 * 1000),
      fetchImpl: async () => ({ ok: true, status: 200, json: async () => ({ id: 'dup' }) }),
      notifyFn: async () => ({ ok: true }),
    });
    assert.equal(remRes2.remindersSentCount, 0);
  } finally {
    if (prevResendKey === undefined) delete process.env.RESEND_API_KEY;
    else process.env.RESEND_API_KEY = prevResendKey;
  }

  // 6f. dailySentCount excludes pre-send skipped/failed rows
  const skippedCountDb = createInMemorySupabase({
    growth_auto_outreach_queue: [
      {
        id: 'q-skip-1',
        outreach_status: 'skipped',
        prospect_email: 'hr@casino.test',
        recipient_domain: 'casino.test',
        touch1_sent_at: '2026-12-31T15:00:00Z',
      },
      {
        id: 'q-real-1',
        outreach_status: 'touch1_sent',
        prospect_email: 'gm@cardclub.test',
        recipient_domain: 'cardclub.test',
        touch1_sent_at: '2026-12-31T15:00:00Z',
      },
    ],
  });
  const dryOutreach = await lifecycle.runAutonomousLeadOutreachAndFollowups(skippedCountDb, {
    dryRun: true,
    referenceDate: new Date('2026-12-31T18:00:00Z'),
  });
  assert.equal(dryOutreach.dailySentCount, 1, 'skipped rows must not inflate dailySentCount');
});
