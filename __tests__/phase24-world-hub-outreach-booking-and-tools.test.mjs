import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

if (typeof vm.SourceTextModule !== 'function') {
  test('Phase 24 World Hub Outreach, Webhooks, Booking & Free SEO Tools Suite', () => {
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
  const demoReqMod = await import('../src/lib/growth/commanderDemoRequest.mjs');
  const demoReqServerMod = await import('../src/lib/growth/commanderDemoRequest.server.mjs');
  const { hubProductSchema } = await import('../src/lib/seo/hubPageSchema.js');

function createMockSupabase(initialTables = {}) {
  const tables = {};
  for (const [k, rows] of Object.entries(initialTables)) {
    tables[k] = rows.map((r) => ({ ...r }));
  }

  const readField = (row, col) => {
    if (col === 'metadata->ownerApproval') return row?.metadata?.ownerApproval ?? null;
    if (col === 'metadata->claim') return row?.metadata?.claim ?? null;
    if (col === 'metadata->letter') return row?.metadata?.letter ?? null;
    if (col.startsWith('tool_config->>')) {
      const k = col.slice('tool_config->>'.length);
      return row?.tool_config?.[k] != null ? String(row.tool_config[k]) : null;
    }
    if (col.startsWith('metadata->>')) {
      const k = col.slice('metadata->>'.length);
      return row?.metadata?.[k] != null ? String(row.metadata[k]) : null;
    }
    if (col.startsWith('data->>')) {
      const k = col.slice('data->>'.length);
      return row?.data?.[k] != null ? String(row.data[k]) : null;
    }
    return row?.[col] ?? null;
  };

  return {
    tables,
    rpc: async () => ({ data: null, error: { message: 'rpc_mock_unused' } }),
    from(tableName) {
      if (!tables[tableName]) tables[tableName] = [];
      const predicates = [];
      const orders = [];
      let pendingUpdate = null;
      let pendingInsert = null;
      let pendingUpsert = null;
      let upsertOptions = null;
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
                      data: singleMode ? matched[0] || null : matched.map((r) => ({ ...r })),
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
                [pendingUpsert, upsertOptions] = args;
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
              } else if (prop === 'gt') {
                predicates.push((r) => {
                  const v = readField(r, args[0]);
                  return v != null && v > args[1];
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
      return this;
    },
    end(payload) {
      if (payload !== undefined) this.body = payload;
      return this;
    },
  };
}

test('Item 7: recoverStrandedOwnerApprovalDrafts restores valid drafts to queued and disqualifies single-word domain mismatches, department mailboxes, PR agencies, and closed rooms', async () => {
  const nowIso = '2027-01-02T15:00:00.000Z';
  const db = createMockSupabase({
    poker_venues: [
      { id: 101, is_active: true, is_suppressed: false, website_health_status: 'verified_poker' },
      { id: 105, is_active: false, is_suppressed: true, website_health_status: 'permanently_closed' },
    ],
    growth_suppressions: [],
    newsletter_subscribers: [],
    growth_auto_outreach_queue: [
      {
        id: '11111111-1111-4111-8111-000000000001',
        tracking_token: 'ao_' + 'a1'.repeat(14),
        prospect_email: 'poker@lodgecardclub.com',
        organization_name: 'Lodge Card Club',
        prospect_name: 'Lodge Card Club',
        website_url: 'https://lodgecardclub.com/',
        venue_id: 101,
        city: 'Round Rock',
        state: 'TX',
        vertical: 'poker_clubs',
        source_type: 'poker_venue_website',
        outreach_status: 'skipped',
        last_error: 'owner_approval_required',
        touch_count: 0,
        touch1_sent_at: null,
        metadata: { extractionMethod: 'mailto', domainConfidenceTier: 'A+' },
      },
      {
        // Single-generic-word mismatch ("Golden" shared with unrelated plumbing business)
        id: '11111111-1111-4111-8111-000000000002',
        tracking_token: 'ao_' + 'a2'.repeat(14),
        prospect_email: 'info@goldenplumbing.com',
        organization_name: 'Golden Card Club',
        prospect_name: 'Golden Card Club',
        website_url: 'https://goldenplumbing.com/',
        city: 'Boise',
        state: 'ID',
        vertical: 'poker_clubs',
        source_type: 'public_web_scrape',
        outreach_status: 'skipped',
        last_error: 'owner_approval_required',
        touch_count: 0,
        metadata: { extractionMethod: 'mailto' },
      },
      {
        // Blocked department mailbox (privacy@ / hr@ / careers@ / abuse@ / noreply@)
        id: '11111111-1111-4111-8111-000000000003',
        tracking_token: 'ao_' + 'a3'.repeat(14),
        prospect_email: 'privacy@lodgecardclub.com',
        organization_name: 'Lodge Card Club',
        prospect_name: 'Lodge Card Club',
        website_url: 'https://lodgecardclub.com/',
        city: 'Round Rock',
        state: 'TX',
        vertical: 'poker_clubs',
        source_type: 'poker_venue_website',
        outreach_status: 'skipped',
        last_error: 'owner_approval_required',
        touch_count: 0,
        metadata: { extractionMethod: 'mailto' },
      },
      {
        // PR agency domain
        id: '11111111-1111-4111-8111-000000000004',
        tracking_token: 'ao_' + 'a4'.repeat(14),
        prospect_email: 'press.contact@golin.com',
        organization_name: 'Hard Rock Poker Room',
        prospect_name: 'Hard Rock Poker Room',
        website_url: 'https://casino.hardrock.com/poker',
        city: 'Tampa',
        state: 'FL',
        vertical: 'poker_clubs',
        source_type: 'poker_venue_website',
        outreach_status: 'skipped',
        last_error: 'owner_approval_required',
        touch_count: 0,
        metadata: { extractionMethod: 'mailto' },
      },
      {
        // Permanently closed / parked room
        id: '11111111-1111-4111-8111-000000000005',
        tracking_token: 'ao_' + 'a5'.repeat(14),
        prospect_email: 'poker@closedcardroom.com',
        organization_name: 'Closed Card Room',
        prospect_name: 'Closed Card Room',
        website_url: 'https://closedcardroom.com/',
        venue_id: 105,
        city: 'Dallas',
        state: 'TX',
        vertical: 'poker_clubs',
        source_type: 'poker_venue_website',
        outreach_status: 'skipped',
        last_error: 'owner_approval_required',
        touch_count: 0,
        metadata: {
          extractionMethod: 'mailto',
          directoryHygieneStatus: 'permanently_closed',
          excludeFromOutreach: true,
        },
      },
    ],
  });

  const res = await lifecycle.recoverStrandedOwnerApprovalDrafts(db, { nowIso });
  assert.equal(res.ok, true);
  assert.equal(res.scannedCount, 5);
  assert.equal(res.recoveredCount, 1);
  assert.equal(res.disqualifiedCount, 4);
  assert.deepEqual(res.recoveredIds, ['11111111-1111-4111-8111-000000000001']);

  const byId = new Map(db.tables.growth_auto_outreach_queue.map((r) => [r.id, r]));
  assert.equal(byId.get('11111111-1111-4111-8111-000000000001').outreach_status, 'queued');
  assert.equal(
    byId.get('11111111-1111-4111-8111-000000000001').last_error,
    'owner_approval_required'
  );
  assert.equal(byId.get('11111111-1111-4111-8111-000000000002').outreach_status, 'skipped');
  assert.match(
    byId.get('11111111-1111-4111-8111-000000000002').last_error,
    /^disqualified_/
  );
  assert.equal(
    byId.get('11111111-1111-4111-8111-000000000003').last_error,
    'disqualified_department_mailbox'
  );
  assert.match(
    byId.get('11111111-1111-4111-8111-000000000004').last_error,
    /^disqualified_/
  );
  assert.equal(
    byId.get('11111111-1111-4111-8111-000000000005').last_error,
    'disqualified_closed_or_parked_room'
  );
});

test('Item 8: previewOutreachDraftBatch + canonical decideLetters/sendApprovedLetters stamp emailFingerprint-verified ownerApproval and pass live send gate + 8am/12pm/5pm CT digest pins hot JAQK visitors', async () => {
  const draftId1 = '22222222-2222-4222-8222-000000000001';
  const draftId2 = '22222222-2222-4222-8222-000000000002';
  const ownerActor = '47965354-0e56-43ef-931c-ddaab82af765';
  const nowIso = '2027-01-02T16:30:00.000Z';

  const db = createMockSupabase({
    growth_suppressions: [],
    newsletter_subscribers: [],
    growth_captured_leads: [],
    growth_auto_outreach_queue: [
      {
        id: draftId1,
        dedupe_key: 'email:td@austincardroom.com',
        tracking_token: 'ao_' + 'b1'.repeat(14),
        prospect_email: 'td@austincardroom.com',
        organization_name: 'Austin Card Room',
        prospect_name: 'Austin Card Room',
        website_url: 'https://austincardroom.com/',
        source_url: 'https://austincardroom.com/contact',
        venue_id: 301,
        recipient_domain: 'austincardroom.com',
        city: 'Austin',
        state: 'TX',
        prospect_timezone: 'America/Chicago',
        vertical: 'poker_clubs',
        source_type: 'poker_venue_website',
        outreach_status: 'queued',
        touch_count: 0,
        touch1_sent_at: null,
        mx_verified_at: nowIso,
        metadata: { extractionMethod: 'mailto', domainConfidenceTier: 'A+' },
      },
      {
        id: draftId2,
        dedupe_key: 'email:info@suspectclub.com',
        tracking_token: 'ao_' + 'b2'.repeat(14),
        prospect_email: 'info@suspectclub.com',
        organization_name: 'Suspect Club',
        prospect_name: 'Suspect Club',
        website_url: 'https://suspectclub.com/',
        source_url: 'https://suspectclub.com/contact',
        venue_id: 302,
        recipient_domain: 'suspectclub.com',
        city: 'Dallas',
        state: 'TX',
        vertical: 'poker_clubs',
        source_type: 'poker_venue_website',
        outreach_status: 'queued',
        touch_count: 0,
        touch1_sent_at: null,
        metadata: { extractionMethod: 'mailto', domainConfidenceTier: 'C' },
      },
    ],
  });

  // 1. Preview exact wording
  const preview = await lifecycle.previewOutreachDraftBatch(db, { ids: [draftId1, draftId2] });
  assert.equal(preview.ok, true);
  assert.equal(preview.count, 2);
  assert.equal(preview.drafts[0].to, 'td@austincardroom.com');
  assert.equal(preview.drafts[0].touchStep, 1);
  assert.equal(
    preview.drafts[0].fingerprint,
    identity.emailFingerprint({
      subject: preview.drafts[0].subject,
      text: preview.drafts[0].text,
    })
  );

  // 2. Reject draft 2 through canonical decideLetters
  const rejected = await lettersMod.decideLetters(
    db,
    { decision: 'reject', ids: [draftId2] },
    ownerActor,
    new Date(nowIso)
  );
  assert.equal(rejected.ok, true);
  assert.deepEqual(rejected.done, ['Suspect Club']);
  const row2AfterReject = db.tables.growth_auto_outreach_queue.find((r) => r.id === draftId2);
  assert.equal(row2AfterReject.outreach_status, 'skipped');
  assert.equal(row2AfterReject.last_error, 'owner_rejected');

  // 3. Approve draft 1 through canonical decideLetters and prove sendApprovedLetters dispatch
  const approved = await lettersMod.decideLetters(
    db,
    {
      decision: 'approve',
      ids: [draftId1],
      ...lettersMod.LETTERS.room,
      words: 'Approved verified batch in Admin Growth Leads',
    },
    ownerActor,
    new Date(nowIso)
  );
  assert.equal(approved.ok, true);
  assert.deepEqual(approved.done, ['Austin Card Room']);

  const row1AfterApprove = db.tables.growth_auto_outreach_queue.find((r) => r.id === draftId1);
  assert.equal(
    identity.ownerApproved(
      row1AfterApprove,
      lettersMod.LETTER,
      identity.emailFingerprint(row1AfterApprove.metadata.letter)
    ),
    true
  );

  const sentPayloads = [];
  const savedSecret = process.env.CRON_SECRET;
  process.env.CRON_SECRET = 'fixture';
  try {
    const sendRes = await lettersMod.sendApprovedLetters(db, {
      now: Date.parse('2027-01-02T17:00:00.000Z'), // 11:00 AM CT
      env: { RESEND_API_KEY: 're_test', RESEND_BULK_API_KEY: 're_bulk' },
      optedOut: async () => false,
      allowance: async () => ({ left: 10 }),
      mailbox: async () => ({ valid: true }),
      invite: async (_db, r) => ({
        state: 'ready',
        link: `https://smarter.poker/api/growth/capture?outreach=${r.tracking_token}&dest=%2Fclaim#proof=x`,
      }),
      fetchImpl: async (_url, init) => {
        sentPayloads.push(JSON.parse(init.body));
        return Response.json({ id: 'msg-approved-1' });
      },
    });
    assert.equal(sendRes.sent, 1);
    assert.equal(sentPayloads.length, 1);
    assert.deepEqual([sentPayloads[0].to].flat(), ['td@austincardroom.com']);
    assert.equal(sentPayloads[0].subject, 'Is this right for Austin Card Room?');
  } finally {
    if (savedSecret === undefined) delete process.env.CRON_SECRET;
    else process.env.CRON_SECRET = savedSecret;
  }

  // 4. Verify 8am / 12pm / 5pm CT digest schedule lock and #1 Hot Priority Club JAQK visitor pinning
  assert.deepEqual([...lifecycle.OWNER_LEAD_DIGEST_HOURS_CT], [8, 12, 17]);
  assert.equal(
    lifecycle.getScheduledOwnerLeadDigestSlotCt(new Date('2027-01-02T16:15:00.000Z')).allowed, // 10 AM CT -> NOT allowed
    false
  );
  assert.equal(
    lifecycle.getScheduledOwnerLeadDigestSlotCt(new Date('2027-01-02T14:05:00.000Z')).allowed, // 8 AM CT -> allowed
    true
  );

  db.tables.growth_auto_outreach_queue[0].demo_launched_at = '2027-01-02T16:45:00.000Z';
  db.tables.growth_auto_outreach_queue[0].demo_surfaces_explored = ['tables', 'waitlist', 'tournaments'];
  const hotProspects = await lifecycle.loadAttributedJaqkDigestPriorityProspects(db);
  assert.equal(hotProspects.length, 1);
  assert.equal(hotProspects[0].organization_name, 'Austin Card Room');

  const adminClientSrc = read('src/components/growth/clients/AdminGrowthLeadsClient.jsx');
  assert.ok(adminClientSrc.includes('Bulk Draft Review &amp; 1-Tap Approve Verified A+ Batch'));
  assert.ok(adminClientSrc.includes('Select All Tier A+ Drafts'));
  assert.ok(adminClientSrc.includes('Preview Exact Wording'));
  assert.ok(adminClientSrc.includes('Approve Selected Batch'));
  assert.ok(adminClientSrc.includes('Reject Selected'));
  assert.ok(adminClientSrc.includes('Recover Stranded Drafts'));
});

test('Item 9: backfillUnqueuedPokerVenues excludes id 1996 & suppressed rooms, prioritizes uncrawled highest-table venues, stamps cursor v22, and advances across runs', async () => {
  const t1 = '2027-01-02T15:00:00.000Z';
  const t2 = '2027-01-02T16:00:00.000Z';

  const db = createMockSupabase({
    growth_suppressions: [],
    newsletter_subscribers: [],
    growth_captured_leads: [],
    growth_auto_outreach_queue: [
      { id: 'q-already', venue_id: 204, prospect_email: 'info@alreadyqueued.com', outreach_status: 'queued' },
    ],
    poker_venues: [
      {
        id: 1996, // Club JAQK sandbox -> MUST NEVER BE CRAWLED OR QUEUED
        name: 'Club JAQK',
        slug: 'club-jaqk',
        city: 'Chicago',
        state: 'IL',
        website: 'https://clubjaqk.test',
        poker_tables: 40,
        is_active: true,
        is_suppressed: false,
        canonical_venue_id: null,
        last_outreach_crawled_at: null,
      },
      {
        id: 201, // Suppressed -> MUST BE SKIPPED
        name: 'Suppressed Room',
        slug: 'suppressed-room',
        city: 'Miami',
        state: 'FL',
        website: 'https://suppressedpoker.com',
        poker_tables: 50,
        is_active: true,
        is_suppressed: true,
        canonical_venue_id: null,
        last_outreach_crawled_at: null,
      },
      {
        id: 202, // Uncrawled 30-table room -> Batch 1 #1
        name: ' Monarch Poker Club ',
        slug: 'monarch-poker-club',
        city: 'Houston',
        state: 'TX',
        website: 'https://monarchpokerclub.com',
        poker_tables: 30,
        venue_type: 'poker_club',
        is_active: true,
        is_suppressed: false,
        canonical_venue_id: null,
        last_outreach_crawled_at: null,
      },
      {
        id: 203, // Uncrawled 12-table room -> Batch 2 #1 when maxVenues=1
        name: 'Desert Card House',
        slug: 'desert-card-house',
        city: 'Phoenix',
        state: 'AZ',
        website: 'https://desertcardhouse.com',
        poker_tables: 12,
        venue_type: 'card_room',
        is_active: true,
        is_suppressed: false,
        canonical_venue_id: null,
        last_outreach_crawled_at: null,
      },
      {
        id: 204, // Already in growth_auto_outreach_queue -> MUST BE EXCLUDED
        name: 'Already Queued Club',
        slug: 'already-queued-club',
        city: 'Tampa',
        state: 'FL',
        website: 'https://alreadyqueued.com',
        poker_tables: 45,
        venue_type: 'poker_club',
        is_active: true,
        is_suppressed: false,
        canonical_venue_id: null,
        last_outreach_crawled_at: null,
      },
    ],
  });

  const htmlByHost = {
    'monarchpokerclub.com': `<html><head><title>Monarch Poker Club Houston TX</title></head><body><h1>Monarch Poker Club</h1><p>${'Daily No-Limit Holdem cash games, PLO tournaments, live poker waitlist and tournament blind clock in Houston TX. '.repeat(5)}</p><a href="mailto:td@monarchpokerclub.com">Email Tournament Director</a><a href="mailto:privacy@monarchpokerclub.com">Privacy</a></body></html>`,
    'desertcardhouse.com': `<html><head><title>Desert Card House Phoenix AZ</title></head><body><h1>Desert Card House</h1><p>${'Arizona poker tournaments, live Holdem and Omaha card room waitlists and daily guarantees in Phoenix AZ. '.repeat(5)}</p><a href="mailto:poker@desertcardhouse.com">Poker Desk</a></body></html>`,
  };

  const mockFetch = async (url) => {
    const u = new URL(String(url));
    const host = u.hostname.replace(/^www\./, '');
    const body = htmlByHost[host];
    if (!body) return new Response('Not Found', { status: 404 });
    return new Response(body, {
      status: 200,
      headers: { 'content-type': 'text/html; charset=utf-8' },
    });
  };

  // Run 1 with maxVenues = 1 -> processes 30-table Monarch Poker Club (id 202), stamps cursor + v22
  const run1 = await scraper.backfillUnqueuedPokerVenues(db, {
    maxVenues: 1,
    fetchImpl: mockFetch,
    verifyMxImpl: async () => ({ valid: true }),
    dnsResolver: { resolveMx: async () => [{ exchange: 'mx.monarchpokerclub.com', priority: 10 }] },
    nowIso: t1,
  });
  assert.equal(run1.ok, true);
  assert.equal(run1.scanned, 1);
  assert.equal(run1.queuedCount, 1);
  assert.equal(run1.extractorVersion, 22);

  const v202 = db.tables.poker_venues.find((v) => v.id === 202);
  assert.equal(v202.last_outreach_crawled_at, t1);
  assert.equal(v202.outreach_extractor_version, 22);

  const q202 = db.tables.growth_auto_outreach_queue.find((q) => q.venue_id === 202);
  assert.ok(q202);
  assert.equal(q202.prospect_email, 'td@monarchpokerclub.com');
  assert.equal(q202.outreach_status, 'queued');
  assert.equal(q202.source_type, 'poker_venue_website');
  assert.equal(q202.prospect_timezone, 'America/Chicago');
  assert.equal(q202.metadata.domainConfidenceTier, 'A+');
  assert.ok(q202.metadata.previewUrl.includes('/preview/monarch-poker-club?outreach=ao_'));
  assert.ok(
    q202.metadata.clubJaqkDemoUrl.startsWith(
      'https://commander.smarter.poker/commander/tables?demo=jaqk&fast=1&role=owner'
    )
  );
  assert.ok(q202.metadata.setupBookingUrl.includes('/club-commander/book?'));

  // Run 2 with maxVenues = 1 -> advances cleanly to Desert Card House (id 203), never re-crawling 202 or touching 1996/201/204
  const run2 = await scraper.backfillUnqueuedPokerVenues(db, {
    maxVenues: 1,
    fetchImpl: mockFetch,
    verifyMxImpl: async () => ({ valid: true }),
    dnsResolver: { resolveMx: async () => [{ exchange: 'mx.desertcardhouse.com', priority: 10 }] },
    nowIso: t2,
  });
  assert.equal(run2.scanned, 1);
  assert.equal(run2.queuedCount, 1);
  const q203 = db.tables.growth_auto_outreach_queue.find((q) => q.venue_id === 203);
  assert.ok(q203);
  assert.equal(q203.prospect_email, 'poker@desertcardhouse.com');
  assert.equal(q203.prospect_timezone, 'America/Phoenix');
  assert.equal(
    db.tables.growth_auto_outreach_queue.some((q) => q.venue_id === 1996 || q.venue_id === 201),
    false
  );
});

test('Items 11 & 13: Resend webhook classifies inbound reply intents, halts sequence, dedupes 24h human-reply owner alerts, quarantines complaints/bounces, and rotates verified alternate_emails with ownerApproval reset to null', async () => {
  const ownerAlerts = [];
  const resendRoute = (
    await loadModule(
      'pages/api/webhooks/resend.js',
      {
        supabaseServerClient: { createClient: () => null },
        svixSignature: { verifySvixSignature: () => true },
        webhookReplay: { claimWebhookEventId: async () => ({ duplicate: false }) },
        campaignTelemetry: {
          applyCampaignTelemetryEvent: () => ({ errorSummary: '', opens: 0, clicks: 0 }),
          parseCampaignTelemetrySummary: () => ({}),
          parseCampaignSectionClicks: () => ({}),
        },
        utmAttribution: { classifyClickedEmailSection: () => 'cta' },
        outreachIdentity: identity,
        'outreachLetters.server': lettersMod,
        resendAccount: await import('../src/lib/email/resendAccount.mjs'),
        pokerLeadEngine: engine,
        'growthEventLifecycle.server': {
          ...lifecycle,
          notifyOwnerOnInboundGrowthReply: async (sb, lead, entry, opts) => {
            ownerAlerts.push({ lead, entry, opts });
            return { ok: true, alerted: true };
          },
        },
      },
      createRouteContext()
    )
  ).namespace;

  const tokBook = 'ao_' + 'c1'.repeat(14);
  const tokOoo = 'ao_' + 'c2'.repeat(14);
  const tokWrong = 'ao_' + 'c3'.repeat(14);

  const db = createMockSupabase({
    growth_suppressions: [],
    newsletter_subscribers: [],
    growth_captured_leads: [],
    growth_auto_outreach_queue: [
      {
        id: 'q-book',
        tracking_token: tokBook,
        prospect_email: 'gm@vegascardroom.com',
        organization_name: 'Vegas Card Room',
        outreach_status: 'touch1_sent',
        touch_count: 1,
        next_touch_after: '2027-01-06T15:00:00.000Z',
        metadata: {},
      },
      {
        id: 'q-ooo',
        tracking_token: tokOoo,
        prospect_email: 'gm@oooroom.com',
        organization_name: 'OOO Room',
        outreach_status: 'touch1_sent',
        touch_count: 1,
        next_touch_after: '2027-01-06T15:00:00.000Z',
        metadata: {},
      },
      {
        id: 'q-wrong',
        tracking_token: tokWrong,
        prospect_email: 'frontdesk@wrongdesk.com',
        organization_name: 'Wrong Desk Club',
        website_url: 'https://wrongdesk.com/',
        outreach_status: 'touch1_sent',
        touch_count: 1,
        next_touch_after: '2027-01-06T15:00:00.000Z',
        resend_message_id: '55555555-5555-4555-8555-555555555555',
        metadata: {},
      },
      {
        id: 'q-bounce',
        dedupe_key: 'email:dead@bounceroom.com',
        tracking_token: 'ao_' + 'c4'.repeat(14),
        prospect_email: 'dead@bounceroom.com',
        organization_name: 'Bounce Room',
        website_url: 'https://bounceroom.com/',
        outreach_status: 'touch1_sent',
        touch_count: 1,
        touch1_sent_at: '2027-01-02T14:00:00.000Z',
        next_touch_after: '2027-01-06T14:00:00.000Z',
        alternate_emails: ['hr@bounceroom.com', 'badmx@deadhost.invalid', 'td@bounceroom.com'],
        fallback_attempted: false,
        metadata: {
          ownerApproval: {
            recipient: 'dead@bounceroom.com',
            touches: [1],
            fingerprints: ['fp_old'],
            at: '2027-01-02T13:00:00.000Z',
            words: 'approved',
          },
        },
      },
      {
        id: 'q-complaint',
        dedupe_key: 'email:angry@complaintroom.com',
        tracking_token: 'ao_' + 'c5'.repeat(14),
        prospect_email: 'angry@complaintroom.com',
        organization_name: 'Complaint Room',
        outreach_status: 'touch1_sent',
        touch_count: 1,
        next_touch_after: '2027-01-06T14:00:00.000Z',
        alternate_emails: ['poker@complaintroom.com'],
        fallback_attempted: false,
        metadata: {},
      },
    ],
  });

  // 1. Human booking_request reply -> halts sequence, alerts owner ONCE, and dedupes a 2nd reply within 24h
  const firstReply = await resendRoute.handleInboundGrowthEmailReply(
    db,
    {
      data: {
        from: 'gm@vegascardroom.com',
        to: [`organizers+${tokBook.slice(3)}@outreach.smarter.poker`],
        subject: 'Re: Vegas Card Room floor clock',
        text: 'Looks awesome - can we schedule a call Tuesday afternoon to set up our tables?',
      },
    },
    '2027-01-02T16:00:00.000Z'
  );
  assert.equal(firstReply.intent, 'booking_request');
  assert.equal(firstReply.ownerAlerted, true);
  assert.equal(ownerAlerts.length, 1);
  const qBook = db.tables.growth_auto_outreach_queue.find((q) => q.id === 'q-book');
  assert.equal(qBook.outreach_status, 'replied');
  assert.equal(qBook.next_touch_after, null);
  assert.equal(qBook.reply_intent, 'booking_request');
  assert.equal(qBook.metadata.owner_reply_alerted_at, '2027-01-02T16:00:00.000Z');

  // Second reply 2 hours later -> sequence remains halted, owner alert deduped!
  const secondReply = await resendRoute.handleInboundGrowthEmailReply(
    db,
    {
      data: {
        from: 'gm@vegascardroom.com',
        to: [`organizers+${tokBook.slice(3)}@outreach.smarter.poker`],
        subject: 'Re: Vegas Card Room floor clock',
        text: 'Also quick question: does it support PLO waitlists?',
      },
    },
    '2027-01-02T18:00:00.000Z'
  );
  assert.equal(secondReply.intent, 'question');
  assert.equal(secondReply.ownerAlerted, false);
  assert.equal(secondReply.ownerAlertDeduped24h, true);
  assert.equal(ownerAlerts.length, 1);

  // 2. Out-of-office reply -> cancels pending touches, does NOT fire owner alert
  const oooReply = await resendRoute.handleInboundGrowthEmailReply(
    db,
    {
      data: {
        from: 'gm@oooroom.com',
        to: [`organizers+${tokOoo.slice(3)}@outreach.smarter.poker`],
        subject: 'Automatic reply: Out of Office',
        text: 'I am out of the office on vacation until Monday with limited access to email.',
      },
    },
    '2027-01-02T18:15:00.000Z'
  );
  assert.equal(oooReply.intent, 'out_of_office');
  assert.equal(oooReply.ownerAlerted, false);
  const qOoo = db.tables.growth_auto_outreach_queue.find((q) => q.id === 'q-ooo');
  assert.equal(qOoo.outreach_status, 'replied');
  assert.equal(qOoo.next_touch_after, null);
  assert.equal(ownerAlerts.length, 1);

  // 3. Wrong-contact reply matched via `in_reply_to` (`resend_message_id`) -> halts sequence, does NOT fire owner alert
  const wrongReply = await resendRoute.handleInboundGrowthEmailReply(
    db,
    {
      data: {
        from: 'colleague@wrongdesk.com',
        to: ['dan@outreach.smarter.poker'],
        in_reply_to: '<55555555-5555-4555-8555-555555555555@resend.dev>',
        subject: 'Re: Wrong Desk Club',
        text: 'I am the wrong person for poker operations - I do not handle the poker room.',
      },
    },
    '2027-01-02T18:30:00.000Z'
  );
  assert.equal(wrongReply.matched, true);
  assert.equal(wrongReply.intent, 'wrong_contact');
  assert.equal(wrongReply.ownerAlerted, false);
  const qWrong = db.tables.growth_auto_outreach_queue.find((q) => q.id === 'q-wrong');
  assert.equal(qWrong.outreach_status, 'replied');
  assert.equal(qWrong.next_touch_after, null);
  assert.equal(ownerAlerts.length, 1);

  // 4. Hard bounce skips blocked `hr@` & invalid-MX `badmx@`, promotes verified `td@bounceroom.com`, resets ownerApproval to null & records bounced_primary_email
  await resendRoute.incrementGrowthBounceAndQuarantine(
    db,
    'dead@bounceroom.com',
    { type: 'email.bounced' },
    '2027-01-02T19:00:00.000Z',
    {
      verifyMxImpl: async (addr) => ({ valid: !String(addr).endsWith('@deadhost.invalid') }),
    }
  );
  const qBounce = db.tables.growth_auto_outreach_queue.find((q) => q.id === 'q-bounce');
  assert.equal(qBounce.prospect_email, 'td@bounceroom.com');
  assert.equal(qBounce.outreach_status, 'queued');
  assert.equal(qBounce.fallback_attempted, true);
  assert.equal(qBounce.touch_count, 0);
  assert.equal(qBounce.touch1_sent_at, null);
  assert.equal(qBounce.metadata.ownerApproval, undefined);
  assert.equal(qBounce.metadata.bounced_primary_email, 'dead@bounceroom.com');
  assert.equal(identity.ownerApproved(qBounce, 1), false);

  // Second bounce after fallback_attempted === true quarantines row permanently as `bounced`
  await resendRoute.incrementGrowthBounceAndQuarantine(
    db,
    'td@bounceroom.com',
    { type: 'email.bounced' },
    '2027-01-02T20:00:00.000Z',
    { verifyMxImpl: async () => ({ valid: true }) }
  );
  assert.equal(qBounce.outreach_status, 'bounced');
  assert.equal(qBounce.next_touch_after, null);

  // 5. Spam complaint (`email.complained`) marks `unsubscribed` and NEVER rotates alternates
  await resendRoute.incrementGrowthBounceAndQuarantine(
    db,
    'angry@complaintroom.com',
    { type: 'email.complained' },
    '2027-01-02T20:05:00.000Z',
    { verifyMxImpl: async () => ({ valid: true }) }
  );
  const qComplaint = db.tables.growth_auto_outreach_queue.find((q) => q.id === 'q-complaint');
  assert.equal(qComplaint.outreach_status, 'unsubscribed');
  assert.equal(qComplaint.prospect_email, 'angry@complaintroom.com');
  assert.equal(qComplaint.next_touch_after, null);
});

test('Item 12: book_commander_setup_call persists lead + outreach metadata, generates valid RFC-5545 .ics, and /club-commander/book renders weekday slots with zero new files', async () => {
  const tokSetup = 'ao_' + 'd1'.repeat(14);
  const db = createMockSupabase({
    growth_suppressions: [],
    growth_captured_leads: [],
    growth_auto_outreach_queue: [
      {
        id: 'q-setup-1',
        tracking_token: tokSetup,
        prospect_email: 'owner@emeraldcoastcards.com',
        organization_name: 'Emerald Coast Cards',
        city: 'Pensacola',
        state: 'FL',
        outreach_status: 'clicked',
        next_touch_after: '2027-01-05T15:00:00.000Z',
        metadata: {},
      },
    ],
  });

  const captureRoute = (
    await loadModule(
      'pages/api/growth/capture.js',
      {
        apiSupabase: { getServiceSupabase: () => db },
        apiRateLimit: { applyRateLimit: () => true, LIMITS: { write: {} } },
        apiErrorHandler: { reportApiError: () => {} },
        indexingService: { submitToIndexNow: async () => {} },
        pokerLeadEngine: engine,
        'pokerLeadTokens.server': leadTokens,
        commanderDemoRequest: demoReqMod,
        'commanderDemoRequest.server': demoReqServerMod,
        'growthReceiptDelivery.server': { sendGrowthCaptureReceipt: async () => ({ sent: true }) },
        'growthEventLifecycle.server': lifecycle,
      },
      createRouteContext()
    )
  ).namespace;

  const slotIso = '2027-01-05T15:00:00.000Z';
  const req = {
    method: 'POST',
    headers: {},
    body: {
      action: 'book_commander_setup_call',
      organizationName: 'Emerald Coast Cards',
      city: 'Pensacola',
      state: 'FL',
      tables: 18,
      email: 'owner@emeraldcoastcards.com',
      timezone: 'America/Chicago',
      slotIso,
      slotLabel: 'Tue, Jan 5 at 9:00 AM (America/Chicago)',
      currentSystemNotes: 'Running PokerAtlas + Spreadsheets today',
      outreachToken: tokSetup,
      isSyntheticProbe: true,
    },
  };
  const res = createMockRes();
  await captureRoute.default(req, res);

  assert.equal(res.statusCode, 200);
  assert.equal(res.body?.ok, true);
  assert.equal(res.body?.bookingConfirmed, true);
  assert.equal(res.body?.slotIso, slotIso);
  assert.equal(res.body?.timezone, 'America/Chicago');
  assert.match(res.body?.icsContent || '', /^BEGIN:VCALENDAR\r\n/);
  assert.match(res.body?.icsContent || '', /\r\nBEGIN:VEVENT\r\n/);
  assert.match(res.body?.icsContent || '', /\r\nDTSTART:20270105T150000Z\r\n/);
  assert.match(res.body?.icsContent || '', /\r\nDTEND:20270105T151500Z\r\n/);
  assert.match(res.body?.icsContent || '', /\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n$/);
  assert.match(
    res.body?.jaqkDemoUrl || '',
    /^https:\/\/commander\.smarter\.poker\/commander\/tables\?demo=jaqk&fast=1&role=owner/
  );

  // Verify growth_captured_leads & growth_auto_outreach_queue updated
  assert.equal(db.tables.growth_captured_leads.length, 1);
  const qSetup = db.tables.growth_auto_outreach_queue[0];
  assert.equal(qSetup.outreach_status, 'claimed');
  assert.equal(qSetup.next_touch_after, null);
  assert.ok(qSetup.metadata.setup_call_booked_at);
  assert.equal(qSetup.metadata.setup_call_slot_iso, slotIso);
  assert.equal(qSetup.metadata.setup_call_timezone, 'America/Chicago');

  // Verify /club-commander/[slug].js handles slug === 'book' & 'schedule-demo'
  const commanderSlugSrc = read('pages/club-commander/[slug].js');
  assert.ok(commanderSlugSrc.includes("new Set(['book', 'schedule-demo'])"));
  assert.ok(commanderSlugSrc.includes('Download Calendar Invite (.ics)'));
  assert.ok(commanderSlugSrc.includes('Explore Live 24/7 Club JAQK Floor While You Wait'));
  assert.ok(commanderSlugSrc.includes('What are you running today? Bravo / PokerAtlas / TTD / Spreadsheets'));
  assert.ok(commanderSlugSrc.includes("action: 'book_commander_setup_call'"));
});

test('Item 14: blind-structure-calculator, payout-calculator, and chop-calculator emit valid SoftwareApplication + FAQPage JSON-LD and wire #SMARTERDESIGN Club JAQK organizer conversion bars', () => {
  const toolFiles = [
    {
      path: 'pages/tools/blind-structure-calculator.js',
      slug: '/tools/blind-structure-calculator',
      name: 'Smarter.Poker Tournament Blind Structure & Chip Generator',
    },
    {
      path: 'pages/tools/payout-calculator.js',
      slug: '/tools/payout-calculator',
      name: 'Smarter.Poker Tournament Payout & Prize Pool Distribution Calculator',
    },
    {
      path: 'pages/tools/chop-calculator.js',
      slug: '/tools/chop-calculator',
      name: 'Smarter.Poker Final Table Deal & ICM Chop Calculator',
    },
  ];

  for (const tf of toolFiles) {
    const src = read(tf.path);
    assert.ok(src.includes('<SEOHead'), `${tf.path} must render SEOHead`);
    assert.ok(src.includes('hubProductSchema('), `${tf.path} must build hubProductSchema JSON-LD`);
    assert.ok(src.includes('featureList:'), `${tf.path} must declare SoftwareApplication featureList`);
    assert.ok(src.includes("fetch('/api/growth/capture'"), `${tf.path} must submit inbound organizer leads to /api/growth/capture`);
    assert.ok(src.includes('Email Me This Structure'), `${tf.path} must render Email Me This Structure CTA`);
    assert.ok(src.includes('Launch On 4K Lobby TV'), `${tf.path} must render Launch On 4K Lobby TV CTA`);
    assert.ok(src.includes('Test Full 24/7 Live Club JAQK Room'), `${tf.path} must render Live Club JAQK CTA`);
    assert.ok(src.includes('/start/home-game'), `${tf.path} must link to /start/home-game`);
    assert.ok(src.includes('/start/charity-poker'), `${tf.path} must link to /start/charity-poker`);
    assert.ok(
      src.includes('https://commander.smarter.poker/commander/tournaments?demo=jaqk&fast=1&role=td'),
      `${tf.path} must link to Club JAQK TD demo`
    );
    // Enforce #SMARTERDESIGN steel/cyan palette and zero banned generic green
    assert.doesNotMatch(src, /#00ff00|#10b981/i, `${tf.path} must contain zero banned generic green hexes`);

    // Verify generated JSON-LD graph contains both SoftwareApplication and FAQPage
    const nodes = hubProductSchema({
      path: tf.slug,
      name: tf.name,
      description: 'Interactive Poker Organizer Calculator',
      trail: [['Poker Tools', '/tools'], [tf.name, tf.slug]],
      faqs: [{ question: 'How Does It Work?', answer: 'Runs 100% Free In Any Browser.' }],
    });
    const hasSoftwareApp = nodes.some((n) =>
      Array.isArray(n['@type'])
        ? n['@type'].includes('SoftwareApplication')
        : n['@type'] === 'SoftwareApplication'
    );
    const hasFaqPage = nodes.some((n) => n['@type'] === 'FAQPage');
    assert.equal(hasSoftwareApp, true, `${tf.path} JSON-LD must include SoftwareApplication`);
    assert.equal(hasFaqPage, true, `${tf.path} JSON-LD must include FAQPage`);
  }
});
}
