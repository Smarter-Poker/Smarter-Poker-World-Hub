import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import http from 'node:http';
import { registerHooks } from 'node:module';
import { createRouteContext, loadModule } from './helpers/api-route-vm.mjs';

registerHooks({
  resolve(specifier, context, nextResolve) {
    try {
      return nextResolve(specifier, context);
    } catch (err) {
      if (
        err?.code === 'ERR_MODULE_NOT_FOUND' &&
        !specifier.endsWith('.js') &&
        !specifier.endsWith('.mjs') &&
        !specifier.endsWith('.json')
      ) {
        try {
          return nextResolve(`${specifier}.js`, context);
        } catch {
          return nextResolve(`${specifier}/index.js`, context);
        }
      }
      throw err;
    }
  },
});

import * as identity from '../src/lib/growth/outreachIdentity.mjs';
import * as engine from '../src/lib/growth/pokerLeadEngine.mjs';
import * as scraper from '../src/lib/growth/autonomousLeadScraper.server.mjs';
import * as lifecycle from '../src/lib/growth/growthEventLifecycle.server.mjs';

const OWNER_USER_ID = '47965354-0e56-43ef-931c-ddaab82af765';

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

function createInMemorySupabase(initialTables = {}) {
  const tables = {
    growth_auto_outreach_queue: [],
    growth_captured_leads: [],
    growth_social_leads: [],
    growth_suppressions: [],
    growth_mx_domain_cache: [],
    growth_live_clocks: [],
    growth_charity_events: [],
    growth_venue_demand: [],
    growth_comment_dm_receipts: [],
    growth_dealer_ambassadors: [],
    commander_subscriptions: [],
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
      if (name === 'organizer_invite_canary') {
        return { data: { ok: false, reason: 'disabled_in_unit' }, error: null };
      }
      return { data: null, error: null };
    },
    from(table) {
      const predicates = [];
      let selectOptions = null;
      let pendingUpdate = null;
      let pendingInsert = null;
      let pendingDelete = false;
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

                    if (pendingDelete) {
                      const kept = [];
                      const deleted = [];
                      for (const r of rows) {
                        if (predicates.every((fn) => fn(r))) deleted.push(r);
                        else kept.push(r);
                      }
                      tables[table] = kept;
                      return {
                        data: singleRow ? deleted[0] || null : deleted,
                        error: null,
                        count: deleted.length,
                      };
                    }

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
                    const totalMatched = matched.length;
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
              } else if (prop === 'delete') {
                pendingDelete = true;
              } else if (prop === 'eq') {
                predicates.push((r) => getNestedField(r, args[0]) === args[1]);
              } else if (prop === 'neq') {
                predicates.push((r) => getNestedField(r, args[0]) !== args[1]);
              } else if (prop === 'in') {
                const set = new Set(Array.isArray(args[1]) ? args[1] : []);
                predicates.push((r) => set.has(getNestedField(r, args[0])));
              } else if (prop === 'is') {
                predicates.push((r) => getNestedField(r, args[0]) === args[1]);
              } else if (prop === 'not') {
                if (args[1] === 'is') {
                  predicates.push((r) => getNestedField(r, args[0]) !== args[2]);
                }
              } else if (prop === 'like' || prop === 'ilike') {
                const rawPat = String(args[1] || '').toLowerCase();
                const regexStr =
                  '^' +
                  rawPat
                    .replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
                    .replace(/%/g, '.*')
                    .replace(/_/g, '.') +
                  '$';
                const re = new RegExp(regexStr, 'i');
                predicates.push((r) => re.test(String(getNestedField(r, args[0]) || '')));
              } else if (prop === 'or') {
                /* keep all rows on complex .or() in mock */
              } else if (prop === 'gte') {
                predicates.push((r) => {
                  const v = getNestedField(r, args[0]);
                  return v != null && v >= args[1];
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

/**
 * Lightweight local PostgREST + GoTrue HTTP test server so Next.js API handlers
 * using `@supabase/supabase-js` execute end-to-end against in-memory tables.
 */
async function startMockPostgrestServer(tables, authUser = null) {
  const matchPostgrestFilter = (row, col, expr) => {
    const val = getNestedField(row, col);
    if (expr.startsWith('eq.')) {
      const target = expr.slice(3);
      if (target === 'true') return val === true;
      if (target === 'false') return val === false;
      return String(val ?? '') === target;
    }
    if (expr.startsWith('neq.')) {
      const target = expr.slice(4);
      if (target === 'true') return val !== true;
      if (target === 'false') return val !== false;
      return String(val ?? '') !== target;
    }
    if (expr === 'is.null') return val === null || val === undefined;
    if (expr === 'not.is.null') return val !== null && val !== undefined;
    if (expr.startsWith('in.(') && expr.endsWith(')')) {
      const inner = expr.slice(4, -1);
      const parts = inner
        .split(',')
        .map((s) => s.trim().replace(/^"|"$/g, ''));
      return parts.includes(String(val ?? ''));
    }
    if (expr.startsWith('gte.')) {
      return val != null && String(val) >= expr.slice(4);
    }
    if (expr.startsWith('lte.')) {
      return val != null && String(val) <= expr.slice(4);
    }
    if (expr.startsWith('like.') || expr.startsWith('ilike.')) {
      const pat = expr.replace(/^i?like\./, '').replace(/\*/g, '%');
      const re = new RegExp(
        '^' +
          pat
            .replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
            .replace(/%/g, '.*') +
          '$',
        'i'
      );
      return re.test(String(val ?? ''));
    }
    return true;
  };

  const server = http.createServer((req, res) => {
    const parsed = new URL(req.url, 'http://127.0.0.1');
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      const rawBody = Buffer.concat(chunks).toString('utf8');
      let jsonBody = null;
      if (rawBody) {
        try {
          jsonBody = JSON.parse(rawBody);
        } catch {
          jsonBody = null;
        }
      }

      if (parsed.pathname === '/auth/v1/user') {
        if (!authUser) {
          res.writeHead(401, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ message: 'Unauthorized' }));
          return;
        }
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(authUser));
        return;
      }

      if (parsed.pathname.startsWith('/rest/v1/rpc/')) {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: true }));
        return;
      }

      if (!parsed.pathname.startsWith('/rest/v1/')) {
        res.writeHead(404, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ message: 'Not found' }));
        return;
      }

      const table = decodeURIComponent(parsed.pathname.slice('/rest/v1/'.length));
      if (!tables[table]) tables[table] = [];
      const rows = tables[table];
      const prefer = String(req.headers.prefer || '');
      const wantsSingle =
        String(req.headers.accept || '').includes('application/vnd.pgrst.object+json');
      const wantsCount = prefer.includes('count=exact');

      const applyQueryFilters = (list) => {
        let filtered = [...list];
        for (const [k, v] of parsed.searchParams.entries()) {
          if (['select', 'order', 'limit', 'offset', 'on_conflict'].includes(k) || k === 'or') {
            continue;
          }
          filtered = filtered.filter((r) => matchPostgrestFilter(r, k, v));
        }
        const limitParam = Number(parsed.searchParams.get('limit') || 0);
        const total = filtered.length;
        if (limitParam > 0) filtered = filtered.slice(0, limitParam);
        return { filtered, total };
      };

      const sendRows = (outRows, totalCount = outRows.length, status = 200) => {
        const headers = { 'Content-Type': 'application/json' };
        if (wantsCount) {
          headers['Content-Range'] =
            outRows.length > 0 ? `0-${outRows.length - 1}/${totalCount}` : `*/${totalCount}`;
        }
        if (req.method === 'HEAD') {
          res.writeHead(status, headers);
          res.end();
          return;
        }
        if (wantsSingle) {
          if (outRows.length === 0) {
            res.writeHead(406, headers);
            res.end(
              JSON.stringify({
                code: 'PGRST116',
                details: 'The result contains 0 rows',
                message: 'JSON object requested, multiple (or no) rows returned',
              })
            );
            return;
          }
          res.writeHead(status, headers);
          res.end(JSON.stringify(outRows[0]));
          return;
        }
        res.writeHead(status, headers);
        res.end(JSON.stringify(outRows));
      };

      if (req.method === 'GET' || req.method === 'HEAD') {
        const { filtered, total } = applyQueryFilters(rows);
        sendRows(filtered, total, 200);
        return;
      }

      if (req.method === 'POST') {
        const incoming = Array.isArray(jsonBody) ? jsonBody : jsonBody ? [jsonBody] : [];
        const onConflict = parsed.searchParams.get('on_conflict');
        const conflictCols = onConflict
          ? onConflict.split(',').map((s) => s.trim()).filter(Boolean)
          : null;
        const isMerge = prefer.includes('resolution=merge-duplicates');
        const isIgnore = prefer.includes('resolution=ignore-duplicates');
        const written = [];

        for (const item of incoming) {
          const idx = conflictCols
            ? rows.findIndex((r) =>
                conflictCols.every((c) => r[c] !== undefined && r[c] === item[c])
              )
            : -1;
          if (idx >= 0 && (isMerge || isIgnore)) {
            if (isMerge) {
              rows[idx] = { ...rows[idx], ...item };
              written.push(rows[idx]);
            }
          } else {
            const next = {
              id:
                item.id ||
                `00000000-0000-4000-8000-${String(rows.length + 1).padStart(12, '0')}`,
              created_at: item.created_at || new Date().toISOString(),
              ...item,
            };
            rows.push(next);
            written.push(next);
          }
        }
        sendRows(written, written.length, 201);
        return;
      }

      if (req.method === 'PATCH') {
        const { filtered } = applyQueryFilters(rows);
        for (const target of filtered) {
          Object.assign(target, jsonBody || {});
        }
        sendRows(filtered, filtered.length, 200);
        return;
      }

      if (req.method === 'DELETE') {
        const { filtered } = applyQueryFilters(rows);
        const delSet = new Set(filtered);
        tables[table] = rows.filter((r) => !delSet.has(r));
        sendRows(filtered, filtered.length, 200);
        return;
      }

      res.writeHead(405);
      res.end();
    });
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  return {
    url: `http://127.0.0.1:${addr.port}`,
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}

function createMockRes() {
  const headers = {};
  let statusCode = 200;
  let body = null;
  let headersSent = false;
  return {
    get statusCode() {
      return statusCode;
    },
    get body() {
      return body;
    },
    get headers() {
      return headers;
    },
    get headersSent() {
      return headersSent;
    },
    setHeader(k, v) {
      headers[k.toLowerCase()] = v;
    },
    getHeader(k) {
      return headers[k.toLowerCase()];
    },
    status(code) {
      statusCode = code;
      return this;
    },
    json(payload) {
      headersSent = true;
      body = payload;
      return this;
    },
    send(payload) {
      headersSent = true;
      body = payload;
      return this;
    },
  };
}

function computeTwilioSignature(authToken, url, params) {
  const sortedKeys = Object.keys(params || {}).sort();
  let payload = url;
  for (const k of sortedKeys) {
    payload += k + String(params[k] ?? '');
  }
  return crypto.createHmac('sha1', authToken).update(payload, 'utf8').digest('base64');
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

test('Governance guard: outreachIdentity.mjs invariants remain untouched (AUTO_REPLIES_APPROVED === false, strict ownerApproved)', () => {
  assert.equal(identity.AUTO_REPLIES_APPROVED, false);
  const unapprovedRow = {
    prospect_email: 'poker@texascardhouse.com',
    metadata: {},
  };
  assert.equal(identity.ownerApproved(unapprovedRow, 1, 'abc'), false);
});

test('Deliverable 1: Digest & CRM Bucket Separation separates human inbound leads from autonomous_scraper contacts across all 3x/day CT digest entrypoints', async () => {
  assert.equal(
    lifecycle.isAutonomousScraperCapturedRow({ utm_source: 'autonomous_scraper' }),
    true
  );
  assert.equal(
    lifecycle.isAutonomousScraperCapturedRow({
      utm_source: null,
      tool_config: { utmSource: 'autonomous_scraper' },
    }),
    true
  );
  assert.equal(
    lifecycle.isAutonomousScraperCapturedRow({
      utm_source: 'organic',
      tool_config: { source: 'autonomous_scraper' },
    }),
    true
  );
  assert.equal(
    lifecycle.isAutonomousScraperCapturedRow({
      utm_source: 'sms_keyword',
      tool_config: { smsKeyword: 'CLOCK' },
    }),
    false
  );

  const db = createInMemorySupabase({
    profiles: [{ id: OWNER_USER_ID, email: 'owner@smarter.poker' }],
    growth_captured_leads: [
      {
        id: 'human-1',
        table_code: 'HG-100001',
        vertical: 'home_games',
        role_type: 'host',
        email: 'mike@hostgame.com',
        organization_name: 'Friday Home Game',
        triage_status: 'new',
        utm_source: 'instagram',
        created_at: '2026-12-31T16:00:00Z',
        tool_config: {},
      },
      {
        id: 'human-2',
        table_code: 'PC-100002',
        vertical: 'poker_clubs',
        role_type: 'club_manager',
        email: 'gm@realinboundclub.com',
        organization_name: 'Real Inbound Poker Club',
        triage_status: 'new',
        utm_source: 'sms_keyword',
        created_at: '2026-12-31T16:10:00Z',
        tool_config: {},
      },
      ...Array.from({ length: 5 }, (_, idx) => ({
        id: `scraped-${idx}`,
        table_code: `PC-90000${idx}`,
        vertical: 'poker_clubs',
        role_type: 'club_manager',
        email: `poker@scrapedvenue${idx}.com`,
        organization_name: `Scraped Venue ${idx}`,
        triage_status: 'new',
        utm_source: idx < 3 ? 'autonomous_scraper' : null,
        created_at: '2026-12-31T16:20:00Z',
        tool_config:
          idx === 3
            ? { utmSource: 'autonomous_scraper' }
            : idx === 4
              ? { source: 'autonomous_scraper' }
              : { autoScraped: true },
      })),
    ],
  });

  // Outside [8, 12, 17] America/Chicago -> 10:15 AM CT (16:15 UTC) MUST hold!
  const outsideCtDate = new Date('2026-12-31T16:15:00Z');
  const heldDelta = await lifecycle.runHourlyLeadDeltaAlert(db, {
    referenceDate: outsideCtDate,
  });
  assert.equal(heldDelta.triggered, false);
  assert.equal(heldDelta.reason, 'outside_scheduled_digest_window');
  assert.deepEqual(heldDelta.scheduledDigestHoursCt, [8, 12, 17]);

  // Inside 12:00 PM America/Chicago window -> 12:10 PM CT (18:10 UTC) MUST separate 2 Inbound vs 5 Scraped!
  const noonCtDate = new Date('2026-12-31T18:10:00Z');
  const pushNotifications = [];
  const sentEmails = [];

  await withEnv({ RESEND_API_KEY: 're_test_digest' }, async () => {
    const digestRes = await lifecycle.runDailyOwnerLeadDigest(db, {
      referenceDate: noonCtDate,
      notifyFn: async (_sb, payload) => {
        pushNotifications.push(payload);
        db.tables.notifications.push({
          id: 'notif-12pm',
          user_id: payload.userId,
          type: payload.type,
          data: payload.data,
          created_at: noonCtDate.toISOString(),
        });
        return { ok: true };
      },
      fetchImpl: async (_url, init) => {
        sentEmails.push(JSON.parse(String(init?.body || '{}')));
        return Response.json({ id: 're_digest_1' });
      },
    });

    assert.equal(digestRes.triggered, true);
    assert.equal(digestRes.newInboundCount, 2);
    assert.equal(digestRes.newScrapedContactsCount, 5);
    assert.equal(pushNotifications.length, 1);
    assert.match(pushNotifications[0].body, /2 Inbound Funnel Lead\(s\)/);
    assert.match(pushNotifications[0].body, /5 Scraped Venue Contact\(s\)/);
    assert.equal(sentEmails.length, 1);
    assert.match(sentEmails[0].html, /Inbound Funnel Leads \(2\)/);
    assert.match(sentEmails[0].html, /Scraped Venue Contacts \(5\)/);
    assert.match(sentEmails[0].text, /INBOUND FUNNEL LEADS \(2\)/);
    assert.match(sentEmails[0].text, /SCRAPED VENUE CONTACTS \(5\)/);
  });
});

test('Deliverable 2: Single-Word Venue Disambiguation, DOM Evidence Tiers (A+/B/C), Directory Hygiene & Peak Floor Crunch Radar', async () => {
  // 2a. GENERIC_SINGLE_TOKEN_VENUE_WORDS & verifyEntityMatchesDiscoveredDomain
  assert.equal(scraper.GENERIC_SINGLE_TOKEN_VENUE_WORDS.length, 32);
  assert.equal(scraper.GENERIC_SINGLE_TOKEN_VENUE_WORDS.includes('oasis'), true);
  assert.equal(scraper.GENERIC_SINGLE_TOKEN_VENUE_WORDS.has('grand'), true);

  // Single shared generic token with zero city or poker-floor corroboration -> REJECT
  assert.equal(
    scraper.verifyEntityMatchesDiscoveredDomain(
      'Oasis Poker Club',
      'https://oasiscarwash.com',
      'Oasis Express Car Wash & Detailing'
    ),
    false
  );
  assert.equal(
    scraper.verifyEntityMatchesDiscoveredDomain(
      'Grand Card Room',
      'https://grandhotel.com',
      'Grand Boutique Hotel & Spa'
    ),
    false
  );
  // Single shared <5 char token without corroboration -> REJECT
  assert.equal(
    scraper.verifyEntityMatchesDiscoveredDomain(
      'Mint Poker',
      'https://mintorthodontics.com',
      'Mint Orthodontics Clinic'
    ),
    false
  );

  // Corroborated by city (>= 4 chars) -> ACCEPT
  assert.equal(
    scraper.verifyEntityMatchesDiscoveredDomain(
      'Oasis Poker Club',
      'https://oasisclub.com',
      'The Oasis Club',
      { city: 'Chandler', pageText: 'Welcome to The Oasis Club in Chandler Arizona' }
    ),
    true
  );

  // Corroborated by >= 2 explicit poker-floor keywords -> ACCEPT
  assert.equal(
    scraper.verifyEntityMatchesDiscoveredDomain(
      'Crown Social',
      'https://crownsocial.com',
      'Crown Social - Daily Poker Tournaments & Omaha Waitlist'
    ),
    true
  );

  // Multi-word / distinctive non-generic brand backward compatibility (2-arg & 3-arg) -> ACCEPT
  assert.equal(
    scraper.verifyEntityMatchesDiscoveredDomain(
      'Emerald Card House',
      'https://emeraldcardhouse.com'
    ),
    true
  );
  assert.equal(
    scraper.verifyEntityMatchesDiscoveredDomain(
      'Knights of Columbus',
      'https://kofc4422.org',
      'Knights of Columbus Council 4422 Poker Night'
    ),
    true
  );

  // 2b. DOM Evidence Extraction (buildScrapedEmailDomEvidence)
  const tierAPlus = scraper.buildScrapedEmailDomEvidence({
    email: 'td@alamocardhouse.com',
    html: '<div><h2>Poker Room Floor Desk</h2><p>Email our Tournament Director at <a href="mailto:td@alamocardhouse.com">td@alamocardhouse.com</a> for daily Hold\'em tournaments and live waitlist info.</p></div>',
    sourceUrl: 'https://alamocardhouse.com/contact',
    canonicalWebsite: 'https://alamocardhouse.com',
    sourceMethod: 'mailto',
    verifiedAt: '2026-12-31T18:00:00Z',
  });
  assert.equal(tierAPlus.confidenceTier, 'A+');
  assert.ok(tierAPlus.snippet.length <= 160);
  assert.doesNotMatch(tierAPlus.snippet, /<[^>]+>/);
  assert.match(tierAPlus.snippet, /td@alamocardhouse\.com/i);

  const tierB = scraper.buildScrapedEmailDomEvidence({
    email: 'info@resortvenue.com',
    html: '<footer>General Inquiries: info@resortvenue.com | 555 Main St</footer>',
    sourceUrl: 'https://resortvenue.com/contact',
    canonicalWebsite: 'https://resortvenue.com',
    sourceMethod: 'mailto',
  });
  assert.equal(tierB.confidenceTier, 'B');
  assert.ok(tierB.snippet.length <= 160);

  const tierCFreemail = scraper.buildScrapedEmailDomEvidence({
    email: 'alamopokerclub@gmail.com',
    html: '<p>Poker tournaments nightly: alamopokerclub@gmail.com</p>',
    sourceUrl: 'https://facebook.com/alamopoker',
    canonicalWebsite: 'https://alamocardhouse.com',
    sourceMethod: 'facebook_page_rescue',
  });
  assert.equal(tierCFreemail.confidenceTier, 'C');

  // 2c. Self-Healing Directory Hygiene (classifyVenueDirectoryHygiene)
  assert.deepEqual(
    scraper.classifyVenueDirectoryHygiene({
      httpStatus: 200,
      html: '<html><body><h1>Notice: Our card room is permanently closed. Thank you for 5 great years.</h1></body></html>',
    }),
    {
      status: 'permanently_closed',
      excludeFromOutreach: true,
      reason: 'venue_permanently_closed_notice',
    }
  );
  assert.equal(
    scraper.classifyVenueDirectoryHygiene({
      httpStatus: 200,
      html: '<html><body>This domain is for sale! Buy this domain today.</body></html>',
    }).status,
    'suspect_parked'
  );
  assert.equal(
    scraper.classifyVenueDirectoryHygiene({ httpStatus: 410, html: '' }).status,
    'dead_domain'
  );
  assert.equal(
    scraper.classifyVenueDirectoryHygiene({
      httpStatus: 200,
      html: '<p>Poker</p>',
      mxReason: 'no_mx_records',
    }).status,
    'dead_domain'
  );
  assert.equal(
    scraper.classifyVenueDirectoryHygiene({
      httpStatus: 200,
      html: '<html><body><h1>Live Poker Room & Daily Tournaments</h1></body></html>',
    }).excludeFromOutreach,
    false
  );

  // Verify upsertScrapedLeadAndEnqueueOutreach skips permanently_closed venues and stores domEvidence + peakFloorCrunch on active venues
  const scrapeDb = createInMemorySupabase();
  const closedEnq = await scraper.upsertScrapedLeadAndEnqueueOutreach(scrapeDb, {
    email: 'poker@oldclosedclub.com',
    organizationName: 'Old Closed Poker Club',
    websiteUrl: 'https://oldclosedclub.com',
    vertical: 'poker_clubs',
    state: 'TX',
    extraMetadata: {
      extractionMethod: 'mailto',
      homepageHtml: '<html><body>Old Closed Poker Club has closed its doors.</body></html>',
    },
  });
  assert.equal(closedEnq.queued, false);
  assert.equal(closedEnq.reason, 'directory_hygiene_permanently_closed');
  assert.equal(scrapeDb.tables.growth_auto_outreach_queue.length, 0);

  // 2d. Peak Floor Crunch & Competitor Outage Radar (detectPeakFloorCrunchSignal)
  const outageSignal = scraper.detectPeakFloorCrunchSignal({
    venue: { name: 'Bayou Poker Room' },
    feedStaleHours: 30,
    competitorSystem: 'Bravo',
  });
  assert.equal(outageSignal.trigger, 'competitor_outage');
  assert.equal(outageSignal.priorityBoost, 20);
  assert.match(outageSignal.hookLine, /4-Hour LAN Offline Continuity Relay/);

  const seriesSignal = scraper.detectPeakFloorCrunchSignal({
    venue: { name: 'Lone Star Card House' },
    upcomingSeriesCount: 2,
    maxGuaranteeDollars: 50000,
  });
  assert.equal(seriesSignal.trigger, 'series_gtd');
  assert.equal(seriesSignal.priorityBoost, 15);
  assert.match(seriesSignal.hookLine, /\$50,000\+ GTD/);

  const activeEnq = await scraper.upsertScrapedLeadAndEnqueueOutreach(scrapeDb, {
    email: 'poker@lonestarcardhouse.com',
    organizationName: 'Lone Star Card House',
    websiteUrl: 'https://lonestarcardhouse.com',
    vertical: 'poker_clubs',
    city: 'Houston',
    state: 'TX',
    extraMetadata: {
      extractionMethod: 'mailto',
      upcomingSeriesCount: 1,
      maxGuaranteeDollars: 100000,
      homepageHtml:
        '<html><body><h1>Lone Star Card House</h1><p>Contact poker@lonestarcardhouse.com for our $100,000 GTD Holdem Series & Cash Waitlist.</p></body></html>',
    },
  });
  assert.equal(activeEnq.queued, true);
  const savedQueueRow = scrapeDb.tables.growth_auto_outreach_queue[0];
  assert.equal(savedQueueRow.metadata.domEvidence.confidenceTier, 'A+');
  assert.equal(savedQueueRow.metadata.directoryHygiene.status, 'active');
  assert.equal(savedQueueRow.metadata.peakFloorCrunch.trigger, 'series_gtd');
});

test('Deliverable 3: Evidence-Backed Owner Approval, Batch A+ Approval, Multi-Venue Rollups, Non-Email Playbooks & Closed-Loop Stripe MRR Attribution', async () => {
  const initialTables = {
    profiles: [{ id: OWNER_USER_ID, email: 'owner@smarter.poker', is_admin: true, role: 'owner' }],
    poker_venues: [
      // Multi-venue cluster (same registrable domain texascardhouse.com)
      {
        id: 101,
        name: 'Texas Card House Austin',
        city: 'Austin',
        state: 'TX',
        venue_type: 'poker_club',
        poker_tables: 24,
        email: 'austin@texascardhouse.com',
        phone: '+15125550101',
        website: 'https://texascardhouse.com/austin',
        is_active: true,
        is_suppressed: false,
        is_claimed: false,
        commander_enabled: false,
      },
      {
        id: 102,
        name: 'Texas Card House Dallas',
        city: 'Dallas',
        state: 'TX',
        venue_type: 'poker_club',
        poker_tables: 32,
        email: 'dallas@texascardhouse.com',
        phone: '+12145550102',
        website: 'https://texascardhouse.com/dallas',
        is_active: true,
        is_suppressed: false,
        is_claimed: false,
        commander_enabled: false,
      },
      // 3 Non-email unclaimed venues: phoneOnly, facebookOnly, contactFormOnly
      {
        id: 201,
        name: 'River City Card Room',
        city: 'Waco',
        state: 'TX',
        venue_type: 'poker_club',
        poker_tables: 10,
        email: null,
        phone: '+12545550191',
        website: null,
        contact_form_url: null,
        social_links: null,
        is_active: true,
        is_suppressed: false,
        is_claimed: false,
        commander_enabled: false,
      },
      {
        id: 202,
        name: 'Bayou Social Poker',
        city: 'Lafayette',
        state: 'LA',
        venue_type: 'poker_club',
        poker_tables: 8,
        email: null,
        phone: null,
        website: null,
        contact_form_url: null,
        social_links: { facebook: 'https://www.facebook.com/bayousocialpoker' },
        is_active: true,
        is_suppressed: false,
        is_claimed: false,
        commander_enabled: false,
      },
      {
        id: 203,
        name: 'High Plains Poker Club',
        city: 'Lubbock',
        state: 'TX',
        venue_type: 'poker_club',
        poker_tables: 12,
        email: null,
        phone: null,
        website: 'https://highplainspoker.com',
        contact_form_url: 'https://highplainspoker.com/contact',
        social_links: null,
        is_active: true,
        is_suppressed: false,
        is_claimed: false,
        commander_enabled: false,
      },
    ],
    growth_captured_leads: [
      {
        id: 'cap-human-1',
        table_code: 'PC-111111',
        vertical: 'poker_clubs',
        role_type: 'club_manager',
        email: 'owner@paidclub.com',
        organization_name: 'Paid Commander Club',
        city: 'Tampa',
        state: 'FL',
        step_completed: 2,
        utm_source: 'instagram',
        triage_status: 'converted',
        created_at: '2026-12-30T10:00:00Z',
        tool_config: {},
      },
      {
        id: 'cap-scraped-1',
        table_code: 'PC-222222',
        vertical: 'poker_clubs',
        role_type: 'club_manager',
        email: 'austin@texascardhouse.com',
        organization_name: 'Texas Card House Austin',
        city: 'Austin',
        state: 'TX',
        step_completed: 1,
        utm_source: 'autonomous_scraper',
        triage_status: 'new',
        created_at: '2026-12-30T11:00:00Z',
        tool_config: { autoScraped: true },
      },
    ],
    growth_auto_outreach_queue: [
      // Single lead skipped due to owner_approval_required
      {
        id: '00000000-0000-4000-8000-000000000101',
        dedupe_key: 'email:austin@texascardhouse.com',
        tracking_token: 'ao_' + 'a'.repeat(28),
        prospect_email: 'austin@texascardhouse.com',
        organization_name: 'Texas Card House Austin',
        vertical: 'poker_clubs',
        venue_id: 101,
        city: 'Austin',
        state: 'TX',
        website_url: 'https://texascardhouse.com',
        outreach_status: 'skipped',
        touch_count: 0,
        subject_variant: 'b',
        last_error: 'owner_approval_required',
        metadata: {
          extractionMethod: 'mailto',
          domEvidence: {
            snippet: 'Contact our poker floor at austin@texascardhouse.com',
            sourceUrl: 'https://texascardhouse.com/austin',
            confidenceTier: 'A+',
            verifiedAt: '2026-12-31T12:00:00Z',
          },
        },
        created_at: '2026-12-31T12:00:00Z',
        updated_at: '2026-12-31T12:00:00Z',
      },
      // Tier A+ batch candidate
      {
        id: '00000000-0000-4000-8000-000000000102',
        dedupe_key: 'email:poker@dallascardclub.com',
        tracking_token: 'ao_' + 'b'.repeat(28),
        prospect_email: 'poker@dallascardclub.com',
        organization_name: 'Dallas Card Club',
        vertical: 'poker_clubs',
        city: 'Dallas',
        state: 'TX',
        website_url: 'https://dallascardclub.com',
        outreach_status: 'queued',
        touch_count: 0,
        subject_variant: 'a',
        metadata: {
          extractionMethod: 'mailto',
          domEvidence: {
            snippet: 'Tournament desk: poker@dallascardclub.com',
            sourceUrl: 'https://dallascardclub.com/contact',
            confidenceTier: 'A+',
            verifiedAt: '2026-12-31T12:00:00Z',
          },
        },
        created_at: '2026-12-31T12:05:00Z',
        updated_at: '2026-12-31T12:05:00Z',
      },
      // Tier C freemail candidate -> MUST NEVER be batch-approved!
      {
        id: '00000000-0000-4000-8000-000000000103',
        dedupe_key: 'email:somepokerclub@gmail.com',
        tracking_token: 'ao_' + 'c'.repeat(28),
        prospect_email: 'somepokerclub@gmail.com',
        organization_name: 'Some Facebook Poker Club',
        vertical: 'poker_clubs',
        city: 'Houston',
        state: 'TX',
        website_url: 'https://somepokerclub.com',
        outreach_status: 'queued',
        touch_count: 0,
        metadata: {
          extractionMethod: 'facebook_page_rescue',
          domEvidence: {
            snippet: 'Email somepokerclub@gmail.com',
            sourceUrl: 'https://facebook.com/somepokerclub',
            confidenceTier: 'C',
            verifiedAt: '2026-12-31T12:10:00Z',
          },
        },
        created_at: '2026-12-31T12:10:00Z',
        updated_at: '2026-12-31T12:10:00Z',
      },
    ],
    commander_subscriptions: [
      {
        id: 'sub-trial-1',
        venue_id: 101,
        billing_email: 'austin@texascardhouse.com',
        organization_name: 'Texas Card House Austin',
        status: 'trialing',
        amount_cents: 100,
        metadata: {},
      },
      {
        id: 'sub-paid-1',
        billing_email: 'owner@paidclub.com',
        organization_name: 'Paid Commander Club',
        status: 'active',
        mrr_cents: 39900,
        metadata: { subjectVariant: 'a' },
      },
    ],
  };

  const mockSrv = await startMockPostgrestServer(initialTables);
  try {
    await withEnv(
      {
        NEXT_PUBLIC_SUPABASE_URL: mockSrv.url,
        NEXT_PUBLIC_SUPABASE_ANON_KEY: 'anon-test-key',
        SUPABASE_SERVICE_ROLE_KEY: 'sr-test-key',
        ADMIN_ROUTE_SECRET: 'admin-secret-phase19-test',
        GROWTH_CAPTURE_SECRET: 'capture-secret-phase19-123456',
        RESEND_BULK_API_KEY: 're_bulk_test',
      },
      async () => {
        const { default: growthLeadsHandler } = await import('../pages/api/admin/growth-leads.js');

        // 1. GET /api/admin/growth-leads
        const getReq = {
          method: 'GET',
          headers: { 'x-admin-secret': 'admin-secret-phase19-test' },
          query: {},
          socket: { remoteAddress: '127.0.0.1' },
        };
        const getRes = createMockRes();
        await growthLeadsHandler(getReq, getRes);
        assert.equal(getRes.statusCode, 200);
        assert.equal(getRes.body.ok, true);
        assert.equal(getRes.body.inboundHumanCount, 1);
        assert.equal(getRes.body.scrapedContactCount, 1);
        assert.ok(Array.isArray(getRes.body.operatorRollups));
        assert.equal(getRes.body.operatorRollups.length, 1);
        assert.equal(getRes.body.operatorRollups[0].groupKey, 'domain:texascardhouse.com');
        assert.equal(getRes.body.operatorRollups[0].venueCount, 2);
        assert.equal(getRes.body.nonEmailVenuePlaybooks.counts.phoneOnly, 1);
        assert.equal(getRes.body.nonEmailVenuePlaybooks.counts.facebookOnly, 1);
        assert.equal(getRes.body.nonEmailVenuePlaybooks.counts.contactFormOnly, 1);
        assert.equal(getRes.body.nonEmailVenuePlaybooks.totalNonEmailVenues, 3);
        assert.equal(getRes.body.mrrAttribution.activeDollarTrialsCount, 1);
        assert.equal(getRes.body.mrrAttribution.activePaidRoomsCount, 1);
        assert.equal(getRes.body.mrrAttribution.attributedMrrCents, 39900);
        assert.equal(getRes.body.mrrAttribution.attributedArrCents, 39900 * 12);

        // 2. POST action: 'approve_outreach_lead' transitions skipped (owner_approval_required) -> queued with exact fingerprints
        const approveReq = {
          method: 'POST',
          headers: { 'x-admin-secret': 'admin-secret-phase19-test' },
          query: {},
          body: {
            action: 'approve_outreach_lead',
            id: '00000000-0000-4000-8000-000000000101',
            approvalWords: 'Owner verified Austin domain contact',
          },
          socket: { remoteAddress: '127.0.0.1' },
        };
        const approveRes = createMockRes();
        await growthLeadsHandler(approveReq, approveRes);
        assert.equal(approveRes.statusCode, 200);
        assert.equal(approveRes.body.ok, true);
        const approvedRow = initialTables.growth_auto_outreach_queue.find(
          (r) => r.id === '00000000-0000-4000-8000-000000000101'
        );
        assert.equal(approvedRow.outreach_status, 'queued');
        assert.equal(approvedRow.last_error, null);
        assert.deepEqual(approvedRow.metadata.ownerApproval.touches, [1, 2, 3]);
        assert.equal(approvedRow.metadata.ownerApproval.fingerprints.length, 3);

        // Prove real runAutonomousLeadOutreachAndFollowups (with real ownerApproved!) dispatches the approved row!
        const memDb = createInMemorySupabase({
          poker_venues: initialTables.poker_venues,
          growth_auto_outreach_queue: [structuredClone(approvedRow)],
        });
        const sentOutreach = [];
        const sendResult = await lifecycle.runAutonomousLeadOutreachAndFollowups(memDb, {
          referenceDate: new Date('2026-12-31T16:30:00Z'), // 10:30 AM CT
          verifyMxImpl: async () => ({ valid: true }),
          fetchImpl: async (_url, init) => {
            sentOutreach.push(JSON.parse(String(init?.body || '{}')));
            return Response.json({ id: 're_approved_1' });
          },
        });
        assert.equal(sendResult.touch1SentCount, 1);
        assert.equal(sendResult.awaitingApprovalCount, 0);
        assert.equal([sentOutreach[0].to].flat()[0], 'austin@texascardhouse.com');

        // 3. POST action: 'batch_approve_tier_aplus' approves ONLY Tier A+ and rejects Tier C freemail
        const batchReq = {
          method: 'POST',
          headers: { 'x-admin-secret': 'admin-secret-phase19-test' },
          query: {},
          body: {
            action: 'batch_approve_tier_aplus',
            ids: [
              '00000000-0000-4000-8000-000000000102',
              '00000000-0000-4000-8000-000000000103',
            ],
          },
          socket: { remoteAddress: '127.0.0.1' },
        };
        const batchRes = createMockRes();
        await growthLeadsHandler(batchReq, batchRes);
        assert.equal(batchRes.statusCode, 200);
        assert.deepEqual(batchRes.body.approvedIds, ['00000000-0000-4000-8000-000000000102']);
        assert.deepEqual(batchRes.body.skippedIds, ['00000000-0000-4000-8000-000000000103']);
        const freemailRow = initialTables.growth_auto_outreach_queue.find(
          (r) => r.id === '00000000-0000-4000-8000-000000000103'
        );
        assert.equal(freemailRow.metadata.ownerApproval, undefined);

        // 4. Watchdog Weekly Executive P&L Scorecard includes mrrAttribution
        const wdDb = createInMemorySupabase(initialTables);
        const wdRes = await lifecycle.runGrowthPipelineWatchdog(wdDb, {
          scorecard: true,
          skipDnsNetworkCheck: true,
          referenceDate: new Date('2027-01-04T01:30:00Z'), // Sunday evening CT
          notifyFn: async () => ({ ok: true }),
        });
        assert.ok(wdRes.mrrAttribution);
        assert.equal(wdRes.mrrAttribution.attributedMrrCents, 39900);
        assert.equal(wdRes.weeklyScorecard.mrrAttribution.activeDollarTrialsCount, 1);
      }
    );
  } finally {
    await mockSrv.close();
  }
});

test('Deliverable 4: Offline-to-Online SMS Keyword Capture provisions idempotent 6-char live clocks for CLOCK/HOME/CHARITY/BAR, demo links for DEMO, and preserves STOP', async () => {
  const smsTables = {
    profiles: [],
    growth_suppressions: [],
    growth_captured_leads: [],
    growth_live_clocks: [],
    newsletter_subscribers: [],
    sms_delivery_receipts: [],
    notification_preferences: [],
  };
  const mockSrv = await startMockPostgrestServer(smsTables);
  const webhookUrl = 'https://smarter.poker/api/webhooks/growth-sms-inbound';
  const twilioToken = 'twilio-secret-phase19';

  try {
    await withEnv(
      {
        NEXT_PUBLIC_SUPABASE_URL: mockSrv.url,
        SUPABASE_SERVICE_ROLE_KEY: 'sr-sms-test-key',
        TWILIO_AUTH_TOKEN: twilioToken,
        TWILIO_GROWTH_INBOUND_WEBHOOK_URL: webhookUrl,
        GROWTH_CAPTURE_SECRET: 'capture-secret-sms-123456',
      },
      async () => {
        const { default: smsHandler } = await import('../pages/api/webhooks/growth-sms-inbound.js');

        const sendInboundSms = async (from, bodyText) => {
          const params = { From: from, Body: bodyText, MessageSid: 'SM' + crypto.randomBytes(6).toString('hex') };
          const sig = computeTwilioSignature(twilioToken, webhookUrl, params);
          const req = {
            method: 'POST',
            headers: {
              host: 'smarter.poker',
              'x-forwarded-proto': 'https',
              'x-twilio-signature': sig,
            },
            body: params,
            socket: { remoteAddress: '127.0.0.1' },
          };
          const res = createMockRes();
          await smsHandler(req, res);
          return res;
        };

        // 1. CLOCK MIKE21 -> upserts lead + provisions 6-char live clock + replies with /tv/<CODE> & /join/<CODE>
        const clockRes1 = await sendInboundSms('+15125550155', 'clock mike21');
        assert.equal(clockRes1.statusCode, 200);
        const tvMatch = /https:\/\/smarter\.poker\/tv\/([A-Z0-9]{6})/.exec(clockRes1.body);
        assert.ok(tvMatch, `Expected 6-char /tv/<CODE> in TwiML: ${clockRes1.body}`);
        const code1 = tvMatch[1];
        assert.ok(clockRes1.body.includes(`https://smarter.poker/join/${code1}`));
        assert.ok(clockRes1.body.includes('Reply STOP to opt out.'));

        assert.equal(smsTables.growth_live_clocks.length, 1);
        assert.equal(smsTables.growth_live_clocks[0].table_code, code1);
        assert.equal(smsTables.growth_captured_leads.length, 1);
        const capLead = smsTables.growth_captured_leads[0];
        assert.equal(capLead.phone_e164, '+15125550155');
        assert.equal(capLead.contact_key, 'phone:+15125550155');
        assert.equal(capLead.vertical, 'home_games');
        assert.equal(capLead.utm_source, 'sms_keyword');
        assert.equal(capLead.utm_campaign, 'clock');
        assert.equal(capLead.tool_config.smsKeyword, 'CLOCK');
        assert.equal(capLead.tool_config.partnerCode, 'MIKE21');
        assert.ok(capLead.tool_config.optedInViaSmsKeywordAt);

        // 2. Immediate retry within 15 minutes -> idempotent (reuses same 6-char clock code, 0 extra rows!)
        const clockRes2 = await sendInboundSms('+15125550155', 'CLOCK MIKE21');
        assert.equal(clockRes2.statusCode, 200);
        assert.ok(clockRes2.body.includes(`https://smarter.poker/tv/${code1}`));
        assert.equal(smsTables.growth_live_clocks.length, 1, 'must not spam duplicate clock rows within 15m');

        // 3. DEMO -> poker_clubs lead + /commander/demo + /start/poker-club
        const demoRes = await sendInboundSms('+12145550188', 'demo');
        assert.equal(demoRes.statusCode, 200);
        assert.ok(demoRes.body.includes('https://smarter.poker/commander/demo'));
        assert.ok(demoRes.body.includes('https://smarter.poker/start/poker-club'));
        assert.ok(demoRes.body.includes('Reply STOP to opt out.'));
        const demoLead = smsTables.growth_captured_leads.find(
          (r) => r.phone_e164 === '+12145550188'
        );
        assert.equal(demoLead.vertical, 'poker_clubs');
        assert.equal(demoLead.utm_source, 'sms_keyword');
        assert.equal(demoLead.utm_campaign, 'demo');

        // 4. STOP -> suppression recorded cleanly
        const stopRes = await sendInboundSms('+12145550188', 'STOP');
        assert.equal(stopRes.statusCode, 200);
        assert.match(stopRes.body, /opted out/i);
        assert.ok(
          smsTables.growth_suppressions.some((s) => s.normalized_value === '+12145550188')
        );
      }
    );
  } finally {
    await mockSrv.close();
  }
});

test('Deliverable 5: Player-to-Host Bounty, ES/PT Localization (zero US city false triggers), $1-Trial Retention Autopilot & Zero-Residue Self-Test', async () => {
  // 5a. Player-to-Host Bounty via verifyPlayerToHostClockBounty AND POST /api/growth/arena-referral
  const referrerId = '11111111-2222-4333-8444-555555555555';
  const hostUserId = '99999999-8888-4777-8666-444444444444';
  const bountyTables = {
    profiles: [{ id: referrerId, email: 'player1@arena.test', phone: '+15125550001' }],
    growth_live_clocks: [{ table_code: 'HG-BOUNTY', vertical: 'home_games' }],
    growth_captured_leads: [
      {
        id: 'host-bounty-1',
        table_code: 'HG-BOUNTY',
        vertical: 'home_games',
        role_type: 'host',
        email: 'newhost@homegame.test',
        phone_e164: '+15125550999',
        converted_user_id: hostUserId,
        tool_config: { ref_player: referrerId },
      },
      ...Array.from({ length: 5 }, (_, i) => ({
        id: `player-checkin-${i}`,
        table_code: `HG-P0000${i}`,
        parent_table_code: 'HG-BOUNTY',
        vertical: 'home_games',
        role_type: 'table_player',
        phone_e164: `+1512555100${i}`,
        contact_key: `table:HG-BOUNTY:phone:+1512555100${i}`,
        seat_status: 'confirmed',
        tool_config: {},
      })),
    ],
  };

  // Only 5 distinct check-ins -> NOT yet qualified
  const memBountyDb = createInMemorySupabase(bountyTables);
  const fiveCheck = await lifecycle.verifyPlayerToHostClockBounty(memBountyDb, {
    referringUserId: referrerId,
    tableCode: 'HG-BOUNTY',
    nowIso: '2026-12-31T18:00:00Z',
  });
  assert.equal(fiveCheck.qualified, false);
  assert.equal(fiveCheck.distinctCheckInsCount, 5);

  // Add 6th distinct player check-in and verify via POST /api/growth/arena-referral
  bountyTables.growth_captured_leads.push({
    id: 'player-checkin-5',
    table_code: 'HG-P00005',
    parent_table_code: 'HG-BOUNTY',
    vertical: 'home_games',
    role_type: 'table_player',
    phone_e164: '+15125551005',
    contact_key: 'table:HG-BOUNTY:phone:+15125551005',
    seat_status: 'confirmed',
    tool_config: {},
  });

  const bountySrv = await startMockPostgrestServer(bountyTables, {
    id: referrerId,
    email: 'player1@arena.test',
  });
  try {
    await withEnv(
      {
        SUPABASE_URL: bountySrv.url,
        NEXT_PUBLIC_SUPABASE_URL: bountySrv.url,
        NEXT_PUBLIC_SUPABASE_ANON_KEY: 'anon-bounty',
        SUPABASE_ANON_KEY: 'anon-bounty',
        SUPABASE_SECRET_KEY: 'sr-bounty',
        SUPABASE_SERVICE_ROLE_KEY: 'sr-bounty',
      },
      async () => {
        const vmCtx = createRouteContext({
          process: {
            env: {
              SUPABASE_URL: bountySrv.url,
              NEXT_PUBLIC_SUPABASE_URL: bountySrv.url,
              SUPABASE_SECRET_KEY: 'sr-bounty',
              SUPABASE_SERVICE_ROLE_KEY: 'sr-bounty',
            },
          },
          fetch,
        });
        const bountyDbClient = createInMemorySupabase(bountyTables);
        const arenaMod = await loadModule(
          'pages/api/growth/arena-referral.js',
          {
            supabaseServerClient: { createClient: () => bountyDbClient },
            serverAuth: {
              getServerUserWithFallback: async (req) => {
                const hdr = String(req?.headers?.authorization || '');
                if (hdr === 'Bearer valid-player-jwt') {
                  return {
                    user: { id: referrerId, email: 'player1@arena.test', user_metadata: {} },
                    error: null,
                  };
                }
                return { user: null, error: new Error('Not authenticated') };
              },
            },
            apiRateLimit: { applyRateLimit: () => true, LIMITS: { read: 120, write: 30 } },
            apiErrorHandler: { reportApiError: () => {} },
            growthServer: {
              bindArenaInvite: async () => ({ ok: true, result: {} }),
              referralCard: async () => ({ ok: true, card: {} }),
              requestOrigin: () => 'https://smarter.poker',
              settleArenaReferrals: async () => ({ ok: true, result: {} }),
            },
            'growthEventLifecycle.server': lifecycle,
          },
          vmCtx
        );
        const arenaReferralHandler = arenaMod.namespace?.default || arenaMod.default;
        const unauthRes = createMockRes();
        await arenaReferralHandler(
          { method: 'POST', headers: {}, body: { action: 'verify_host_bounty' }, socket: { remoteAddress: '127.0.0.1' } },
          unauthRes
        );
        assert.equal(unauthRes.statusCode, 401);

        const req1 = {
          method: 'POST',
          headers: { authorization: 'Bearer valid-player-jwt' },
          body: { action: 'verify_host_bounty', tableCode: 'HG-BOUNTY' },
          socket: { remoteAddress: '127.0.0.1' },
        };
        const res1 = createMockRes();
        await arenaReferralHandler(req1, res1);
        assert.equal(res1.statusCode, 200);
        assert.equal(res1.body.qualified, true);
        assert.equal(res1.body.alreadyVerified, false);
        const firstStamp =
          bountyDbClient.tables.growth_captured_leads[0].tool_config.playerHostBountyVerifiedAt;
        assert.ok(firstStamp);

        // Second call is idempotent (preserves original playerHostBountyVerifiedAt)
        const res2 = createMockRes();
        await arenaReferralHandler(req1, res2);
        assert.equal(res2.statusCode, 200);
        assert.equal(res2.body.qualified, true);
        assert.equal(res2.body.alreadyVerified, true);
        assert.equal(
          bountyDbClient.tables.growth_captured_leads[0].tool_config.playerHostBountyVerifiedAt,
          firstStamp
        );
      }
    );
  } finally {
    await bountySrv.close();
  }

  // Self-referral (host === referring player) MUST be rejected even with 6+ players
  const selfRefDb = createInMemorySupabase({
    growth_live_clocks: [{ table_code: 'HG-SELF' }],
    growth_captured_leads: [
      {
        id: 'host-self',
        table_code: 'HG-SELF',
        vertical: 'home_games',
        converted_user_id: referrerId,
        tool_config: { ref_player: referrerId },
      },
      ...Array.from({ length: 6 }, (_, i) => ({
        id: `sp-${i}`,
        parent_table_code: 'HG-SELF',
        phone_e164: `+1512555200${i}`,
        seat_status: 'confirmed',
      })),
    ],
  });
  const selfCheck = await lifecycle.verifyPlayerToHostClockBounty(selfRefDb, {
    referringUserId: referrerId,
    tableCode: 'HG-SELF',
  });
  assert.equal(selfCheck.qualified, false);
  assert.equal(selfCheck.reason, 'host_equals_referring_player');

  // 5b. Spanish & Portuguese Outreach Localization (detectOrganizerLocalePreference + Touch 1/2/3)
  assert.equal(
    lifecycle.detectOrganizerLocalePreference({
      organization_name: 'El Paso Social Card House',
      city: 'El Paso',
      state: 'TX',
      pageText: 'Live Texas Holdem in El Paso, San Antonio, and Las Vegas tournament action.',
    }),
    'en',
    'US Spanish-origin city names with <2 explicit Spanish poker terms must NEVER false-trigger ES'
  );
  assert.equal(
    lifecycle.detectOrganizerLocalePreference({
      organization_name: 'Club de Poker Monterrey',
      pageText: 'Torneo de poker nocturno con pozo garantizado y mesa de efectivo.',
    }),
    'es'
  );
  assert.equal(
    lifecycle.detectOrganizerLocalePreference({
      organization_name: 'Clube de Poker Paulista',
      pageText: 'Torneio de poker com premiacao garantida e mesas de cash.',
    }),
    'pt'
  );

  await withEnv({ GROWTH_CAPTURE_SECRET: 'locale-secret-123456' }, async () => {
    for (const [lang, rowFixture] of [
      [
        'es',
        {
          tracking_token: 'ao_' + 'e'.repeat(28),
          prospect_email: 'director@clubmonterrey.mx',
          organization_name: 'Club de Poker Monterrey',
          metadata: {
            venueSlug: 'club-monterrey',
            pageText: 'Club de poker con torneo de poker y pozo garantizado.',
          },
        },
      ],
      [
        'pt',
        {
          tracking_token: 'ao_' + 'f'.repeat(28),
          prospect_email: 'contato@clubepaulista.com.br',
          organization_name: 'Clube de Poker Paulista',
          metadata: {
            venueSlug: 'clube-paulista',
            pageText: 'Clube de poker com torneio de poker e premiacao garantida.',
          },
        },
      ],
    ]) {
      for (const touchNumber of [1, 2, 3]) {
        const built = lifecycle.buildAutonomousProspectOutreachEmail(rowFixture, { touchNumber });
        assert.equal(built.locale, lang);
        assert.ok(
          built.floorPreviewUrl.includes(`/preview/${rowFixture.metadata.venueSlug}?lang=${lang}`),
          `Expected ?lang=${lang} on preview URL: ${built.floorPreviewUrl}`
        );
        assert.match(built.html, /\/api\/growth\/unsubscribe\?t=/);
        assert.doesNotMatch(built.subject, /[\u2013\u2014]/);
        assert.doesNotMatch(built.html, /[\u2013\u2014]/);
        assert.doesNotMatch(built.text, /[\u2013\u2014]/);
      }
    }
  });

  // 5c. $1-Trial-to-Paid Retention Autopilot (Day-5 Stalled-Trial Rescue & Day-21 Executive Value Receipt)
  const refNow = new Date('2026-12-31T18:00:00Z');
  const retentionDb = createInMemorySupabase({
    commander_subscriptions: [
      {
        id: 'trial-stalled-5d',
        status: 'trialing',
        organization_name: 'Stalled Card Lounge',
        owner_email: 'gm@stalledcardlounge.com',
        trial_started_at: new Date(refNow.getTime() - 6 * 86_400_000).toISOString(),
        players_seated: 0,
        sms_alerts_sent: 0,
        clock_hours_run: 0,
        metadata: {},
      },
      {
        id: 'trial-active-21d',
        status: 'trialing',
        organization_name: 'Booming Poker House',
        owner_email: 'owner@boomingpokerhouse.com',
        trial_started_at: new Date(refNow.getTime() - 22 * 86_400_000).toISOString(),
        players_seated: 148,
        sms_alerts_sent: 312,
        clock_hours_run: 64.5,
        poker_tables: 12,
        metadata: {},
      },
    ],
  });

  const ownerTags = [];
  const retentionEmails = [];
  await withEnv(
    {
      RESEND_API_KEY: 're_trial_retention',
      GROWTH_CAPTURE_SECRET: 'trial-secret-123456',
    },
    async () => {
      const firstRun = await lifecycle.runGrowthEventLifecycle(retentionDb, {
        referenceDate: refNow,
        skipAutonomousOutreach: true,
        notifyFn: async (_sb, payload) => {
          ownerTags.push(payload.tag);
          return { ok: true };
        },
        fetchImpl: async (_url, init) => {
          retentionEmails.push(JSON.parse(String(init?.body || '{}')));
          return Response.json({ id: 're_ret_' + retentionEmails.length });
        },
      });

      assert.equal(firstRun.trialRetentionAutopilot.day5StalledRescuesSent, 1);
      assert.equal(firstRun.trialRetentionAutopilot.day21ValueReceiptsSent, 1);
      assert.ok(ownerTags.includes('growth-trial-stalled-trial-stalled-5d'));
      assert.equal(retentionEmails.length, 2);
      for (const mail of retentionEmails) {
        assert.match(String(mail.headers?.['List-Unsubscribe'] || ''), /\/api\/growth\/unsubscribe\?t=/);
        assert.doesNotMatch(mail.html, /[\u2013\u2014]/);
      }
      const receiptMail = retentionEmails.find(
        (m) => [m.to].flat()[0] === 'owner@boomingpokerhouse.com'
      );
      assert.match(receiptMail.html, /148/);
      assert.match(receiptMail.html, /312/);
      assert.match(receiptMail.html, /64\.5/);

      assert.ok(
        retentionDb.tables.growth_captured_leads.some(
          (r) =>
            r.contact_key === 'trial_retention:trial-stalled-5d' &&
            r.tool_config?.day5StalledRescueSentAt
        )
      );
      assert.ok(
        retentionDb.tables.growth_captured_leads.some(
          (r) =>
            r.contact_key === 'trial_retention:trial-active-21d' &&
            r.tool_config?.day21ValueReceiptSentAt
        )
      );

      // Second run is 100% idempotent
      const secondRun = await lifecycle.runCommanderTrialRetentionAutopilot(retentionDb, {
        referenceDate: refNow,
        notifyFn: async () => ({ ok: true }),
        fetchImpl: async () => Response.json({ id: 're_dup' }),
      });
      assert.equal(secondRun.day5StalledRescuesSent, 0);
      assert.equal(secondRun.day21ValueReceiptsSent, 0);
    }
  );

  // 5d. Zero-Residue Pre-Market Self-Test (runGrowthPreMarketSelfTest)
  const selfTestRes = await lifecycle.runGrowthPreMarketSelfTest(retentionDb, {
    referenceDate: refNow,
  });
  assert.equal(selfTestRes.ok, true);
  assert.equal(selfTestRes.failedChecksCount, 0);
  assert.equal(selfTestRes.syntheticResidueCount, 0);
  assert.deepEqual(selfTestRes.checks, {
    digestBucketSeparation: true,
    singleWordDisambiguation: true,
    smsKeywordParsing: true,
    trialRetentionDryRun: true,
  });
});
