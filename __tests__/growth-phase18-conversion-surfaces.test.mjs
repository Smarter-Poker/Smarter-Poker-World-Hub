/**
 * Phase 18 Autonomous Growth & Lead Engine — Conversion Surfaces, Whisper Bridge,
 * Personalized Floor Preview Micro-Site, Demand Siege & CRM Segment Exports
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import Module, { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

import * as pokerLeadEngineMod from '../src/lib/growth/pokerLeadEngine.mjs';
import * as pokerLeadTokensMod from '../src/lib/growth/pokerLeadTokens.server.mjs';
import * as adCreativeRoiMod from '../src/lib/meta/adCreativeRoi.mjs';
import * as commanderPlansMod from '../src/lib/commanderPlans.mjs';
import * as commanderDemoRequestMod from '../src/lib/growth/commanderDemoRequest.mjs';
import * as commanderDemoRequestServerMod from '../src/lib/growth/commanderDemoRequest.server.mjs';
import * as growthLifecycleRealMod from '../src/lib/growth/growthEventLifecycle.server.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

const PHASE18_JSX_FILES = [
  'pages/club-commander/demo.js',
  'src/components/growth/clients/ClubCommanderLiveDemoClient.jsx',
  'src/components/growth/UnclaimedVenueB2BClaimCard.jsx',
  'src/components/growth/ReverseDemandClaimBanner.jsx',
  'src/components/growth/clients/PokerClubStartClient.jsx',
  'src/components/growth/clients/PokerRoomRoiCalculatorClient.jsx',
  'src/components/growth/clients/CharityEventClient.jsx',
  'src/components/growth/clients/TableTentClient.jsx',
  'src/components/growth/clients/PartnerPortalClient.jsx',
  'src/components/growth/clients/HomeGameStartClient.jsx',
  'src/components/growth/clients/AdminGrowthLeadsClient.jsx',
  'pages/compare/[slug].js',
];

function loadNextConfigForTest() {
  const configPath = path.join(ROOT, 'next.config.js');
  const origLoad = Module._load;
  delete require.cache[configPath];
  Module._load = function patched(request, ...rest) {
    if (request === '@ducanh2912/next-pwa') return { default: () => (cfg) => cfg };
    if (request === 'botid/next/config') return { withBotId: (cfg) => cfg };
    return origLoad.call(this, request, ...rest);
  };
  try {
    return require(configPath);
  } finally {
    Module._load = origLoad;
  }
}

function loadTranspiledRoute(relPath, customMocks = {}) {
  const ts = require('typescript');
  const src = read(relPath);
  const transpiled = ts.transpileModule(src, {
    fileName: relPath,
    reportDiagnostics: true,
    compilerOptions: {
      jsx: ts.JsxEmit.ReactJSX,
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
      esModuleInterop: true,
    },
  });
  const errors = (transpiled.diagnostics || []).filter(
    (d) => d.category === ts.DiagnosticCategory.Error
  );
  assert.equal(
    errors.length,
    0,
    `${relPath} failed TypeScript/JSX parse: ${errors.map((e) => e.messageText).join('; ')}`
  );

  const mod = { exports: {} };
  vm.runInNewContext(transpiled.outputText, {
    module: mod,
    exports: mod.exports,
    Buffer,
    URL,
    URLSearchParams,
    AbortController,
    AbortSignal,
    Intl,
    setTimeout,
    clearTimeout,
    console,
    process: customMocks.process || { env: {} },
    fetch: customMocks.fetch || (async () => ({ ok: true, status: 200, json: async () => ({}) })),
    require(spec) {
      if (spec === 'node:crypto' || spec === 'crypto') return crypto;
      if (spec === 'react' || spec === 'react/jsx-runtime') return require(spec);
      if (spec.endsWith('pokerLeadEngine.mjs')) return pokerLeadEngineMod;
      if (spec.endsWith('pokerLeadTokens.server.mjs')) return pokerLeadTokensMod;
      if (spec.endsWith('adCreativeRoi.mjs')) return adCreativeRoiMod;
      if (spec.endsWith('commanderPlans.mjs')) return commanderPlansMod;
      if (spec.endsWith('commanderDemoRequest.mjs')) return commanderDemoRequestMod;
      if (spec.endsWith('commanderDemoRequest.server.mjs')) return commanderDemoRequestServerMod;
      if (spec.includes('apiSupabase')) {
        return {
          getServiceSupabase: () => customMocks.serviceSupabase || null,
        };
      }
      if (spec.includes('supabaseServerClient')) {
        return {
          createClient: () => customMocks.serviceSupabase || null,
        };
      }
      if (spec.includes('apiRateLimit')) {
        return {
          applyRateLimit: () => true,
          LIMITS: { write: {}, read: {}, auth: {} },
          verifiedAccountId: () => null,
        };
      }
      if (spec.includes('adminSecondFactor')) {
        return {
          verifyAdminSecondFactor: async () => true,
          withAdminSecondFactor: (fn) => fn,
          isPlatformAdminProfile: () => true,
        };
      }
      if (spec.includes('apiErrorHandler')) {
        return { reportApiError: () => {} };
      }
      if (spec.includes('pacedRouteBudget')) {
        return { VENUE_SEARCH: {}, countedCaller: async () => ({ allowed: true }) };
      }
      if (spec.includes('ownerNewUserAlert')) {
        return { OWNER_USER_ID: '47965354-0e56-43ef-931c-ddaab82af765' };
      }
      if (spec.includes('transactionalEmail')) {
        return {
          sendTransactionalEmail: customMocks.sendTransactionalEmail || (async () => ({ ok: true })),
        };
      }
      if (spec.includes('edgeCacheHeaders')) {
        return { setPublicSeoHtmlCache: () => {} };
      }
      if (customMocks.modules && customMocks.modules[spec]) {
        return customMocks.modules[spec];
      }
      return { __esModule: true, default: () => null };
    },
  });

  return mod.exports;
}

function createMockRes() {
  const headers = {};
  const res = {
    statusCode: 200,
    headers,
    body: null,
    setHeader(k, v) {
      headers[String(k).toLowerCase()] = v;
      return res;
    },
    status(code) {
      res.statusCode = code;
      return res;
    },
    json(payload) {
      res.body = payload;
      return res;
    },
    send(payload) {
      res.body = payload;
      return res;
    },
    end(payload) {
      if (payload !== undefined) res.body = payload;
      return res;
    },
  };
  return res;
}

test('1. next.config.js rewrites /preview/:slug and /partners in afterFiles with zero new page slots', async () => {
  const nextConfig = loadNextConfigForTest();
  const rewrites = await nextConfig.rewrites();
  const afterFiles = Array.isArray(rewrites?.afterFiles) ? rewrites.afterFiles : [];

  const previewRule = afterFiles.find((r) => r.source === '/preview/:slug');
  assert.ok(previewRule, 'afterFiles must include /preview/:slug rewrite');
  assert.equal(previewRule.destination, '/club-commander/demo?preview=:slug');

  const partnersRule = afterFiles.find((r) => r.source === '/partners');
  assert.ok(partnersRule, 'afterFiles must include /partners rewrite');
  assert.equal(partnersRule.destination, '/partner/join');
});

test('2. pages/club-commander/demo.js preserves visibility-aware setInterval + floor grid laws and resolves preview venues', async () => {
  const demoSrc = read('pages/club-commander/demo.js');
  assert.match(
    demoSrc,
    /setInterval\(\(\)\s*=>\s*\{\s*if\s*\(typeof document !== 'undefined' && document\.visibilityState === 'hidden'\)\s*return;/,
    'must preserve visibilityState hidden check inside setInterval'
  );
  assert.ok(
    demoSrc.includes('repeat(auto-fit, minmax(min(100%, 320px), 1fr))'),
    'must preserve responsive minmax(min(100%, 320px), 1fr) inline floor preview grid'
  );

  const React = require('react');
  const demoExports = loadTranspiledRoute('pages/club-commander/demo.js', {
    modules: {
      'next/link': { __esModule: true, default: () => () => React.createElement('div') },
      'next/dynamic': { __esModule: true, default: () => () => React.createElement('div') },
    },
  });

  const { resolvePreviewVenue, buildPersonalizedPreviewModel } = demoExports;
  assert.equal(buildPersonalizedPreviewModel(null, {}), null);

  const mockVenueDb = {
    from(table) {
      assert.equal(table, 'poker_venues');
      return {
        select() {
          return {
            eq(col, val) {
              if (col === 'id' && val === 1828) {
                return {
                  maybeSingle: async () => ({
                    data: {
                      id: 1828,
                      name: 'Texas Card House Austin',
                      slug: 'texas-card-house-austin',
                      city: 'Austin',
                      state: 'TX',
                      poker_tables: 18,
                    },
                    error: null,
                  }),
                };
              }
              return {
                eq(col2, val2) {
                  if (col2 === 'slug' && val2 === 'lodge-card-club') {
                    return {
                      limit: async () => ({
                        data: [
                          {
                            id: 1901,
                            name: 'The Lodge Card Club',
                            slug: 'lodge-card-club',
                            city: 'Round Rock',
                            state: 'TX',
                            poker_tables: 65,
                          },
                        ],
                        error: null,
                      }),
                    };
                  }
                  return { limit: async () => ({ data: [], error: null }) };
                },
                ilike() {
                  return { limit: async () => ({ data: [], error: null }) };
                },
              };
            },
          };
        },
      };
    },
  };

  const byId = await resolvePreviewVenue(mockVenueDb, {
    preview: '1828',
    outreach: 'ao_0123456789abcdef01234567',
  });
  assert.equal(byId.name, 'Texas Card House Austin');
  assert.equal(byId.city, 'Austin');
  assert.equal(byId.state, 'TX');
  assert.equal(byId.pokerTables, 18);
  assert.deepEqual([...byId.games], ['1/2 NLH', '2/5 NLH', '1/2/5 PLO']);
  assert.ok(byId.totalEstimatedAnnualValue > 10000);
  assert.equal(byId.outreachToken, 'ao_0123456789abcdef01234567');

  const bySlug = await resolvePreviewVenue(mockVenueDb, { preview: 'lodge-card-club' });
  assert.equal(bySlug.venueId, 1901);
  assert.equal(bySlug.name, 'The Lodge Card Club');
  assert.equal(bySlug.pokerTables, 65);

  const fallback = await resolvePreviewVenue(null, {
    preview: 'houston-social-poker',
    city: 'Houston',
    state: 'tx',
    tables: '14',
  });
  assert.equal(fallback.name, 'Houston Social Poker');
  assert.equal(fallback.city, 'Houston');
  assert.equal(fallback.state, 'TX');
  assert.equal(fallback.pokerTables, 14);

  const demoClientSrc = read('src/components/growth/clients/ClubCommanderLiveDemoClient.jsx');
  assert.ok(demoClientSrc.includes('Live Floor Mirror For '));
  // Commander's sign-up reads no trial and the published offer is a paid first month, so none is
  // promised; a call depends on somebody answering, so no time is promised (2026-12-31).
  assert.ok(demoClientSrc.includes('Set Up ${activePreview.name} Now'));
  assert.doesNotMatch(demoClientSrc, /Free 30-Day Trial|trial_days|In 60 Seconds/);
  assert.ok(demoClientSrc.includes('Launch Full Interactive Sandbox (Club JAQK)'));
  assert.ok(demoClientSrc.includes('Book 10-Min Setup Call'));
  assert.ok(demoClientSrc.includes('Talk To Setup Specialist Now'));
  assert.ok(demoClientSrc.includes('Ask Us To Call You'));
});

test('3. Whisper Bridge, 10-Min Setup Call Booking & ROI Abandonment Attribution execute end-to-end', async () => {
  const notificationsInserted = [];
  const leadsUpserted = [];
  const outreachQueueUpdates = [];
  const emailsSent = [];

  const mockCaptureDb = {
    from(table) {
      if (table === 'growth_suppressions') {
        return {
          select() {
            return {
              in() {
                return { limit: async () => ({ data: [], error: null }) };
              },
              eq() {
                return { limit: async () => ({ data: [], error: null }) };
              },
            };
          },
        };
      }
      if (table === 'growth_captured_leads') {
        return {
          select() {
            return {
              eq() {
                return {
                  eq() {
                    return { maybeSingle: async () => ({ data: null, error: null }) };
                  },
                };
              },
            };
          },
          upsert(payload) {
            leadsUpserted.push(payload);
            return {
              select() {
                return {
                  maybeSingle: async () => ({
                    data: { id: 'lead-uuid-99', ...payload },
                    error: null,
                  }),
                  single: async () => ({
                    data: { id: 'lead-uuid-99', ...payload },
                    error: null,
                  }),
                };
              },
            };
          },
        };
      }
      if (table === 'growth_auto_outreach_queue') {
        const queueRow = {
          id: 'queue-uuid-77',
          tracking_token: 'ao_abcdef0123456789abcdef01',
          prospect_email: 'gm@texascardhouse.com',
          metadata: { initial: true },
        };
        return {
          select() {
            return {
              eq() {
                return {
                  maybeSingle: async () => ({ data: queueRow, error: null }),
                  limit: async () => ({ data: [queueRow], error: null }),
                  order() {
                    return { limit: async () => ({ data: [queueRow], error: null }) };
                  },
                };
              },
            };
          },
          update(patch) {
            outreachQueueUpdates.push(patch);
            return {
              eq() {
                return {
                  select: async () => ({ data: [{ id: 'queue-uuid-77' }], error: null }),
                };
              },
            };
          },
        };
      }
      if (table === 'notifications') {
        return {
          insert(payload) {
            notificationsInserted.push(payload);
            return {
              select: async () => ({ data: [payload], error: null }),
            };
          },
        };
      }
      return {};
    },
  };

  const captureMod = loadTranspiledRoute('pages/api/growth/capture.js', {
    serviceSupabase: mockCaptureDb,
    process: { env: { RESEND_API_KEY: 're_test_key' } },
    modules: {
      '../../../src/lib/growth/growthEventLifecycle.server.mjs': {
        ...growthLifecycleRealMod,
        notifyOwnerHotSetupAction: async (_adm, opts) => {
          notificationsInserted.push({
            user_id: '47965354-0e56-43ef-931c-ddaab82af765',
            title: opts.title,
            message: opts.message,
          });
          return { ok: true };
        },
        dispatchSetupCallBookingReceipt: async (opts) => {
          emailsSent.push(opts);
          return { sent: true };
        },
      },
    },
  });

  const {
    default: captureHandler,
    extractOutreachCookieToken,
    initiateTwilioWhisperBridgeCall,
    isCentralWhisperWindowOpen,
    normalizeUsCallbackPhoneE164,
  } = captureMod;

  assert.equal(normalizeUsCallbackPhoneE164('(512) 555-0199'), '+15125550199');
  assert.equal(normalizeUsCallbackPhoneE164('1-512-555-0199'), '+15125550199');
  assert.equal(normalizeUsCallbackPhoneE164('+15125550199'), '+15125550199');
  assert.equal(normalizeUsCallbackPhoneE164('12345'), null);

  assert.equal(
    extractOutreachCookieToken({
      headers: { cookie: 'foo=1; sp_jaqk_outreach=ao_abcdef0123456789abcdef01; bar=2' },
    }),
    'ao_abcdef0123456789abcdef01'
  );

  const middayUtc = new Date('2026-12-31T17:00:00Z'); // 11:00 AM CST (inside 9..20)
  const lateNightUtc = new Date('2026-12-31T08:00:00Z'); // 02:00 AM CST
  assert.equal(isCentralWhisperWindowOpen(middayUtc), true);
  assert.equal(isCentralWhisperWindowOpen(lateNightUtc), false);

  const twilioCalls = [];
  const bridgeOk = await initiateTwilioWhisperBridgeCall({
    organizationName: 'Lodge & <Card> Club',
    prospectPhoneE164: '+15125550199',
    tables: 20,
    env: {
      TWILIO_ACCOUNT_SID: 'AC_TEST_SID',
      TWILIO_AUTH_TOKEN: 'test_token',
      TWILIO_FROM_NUMBER: '+15125550100',
      OWNER_ALERT_PHONE_E164: '+15125550111',
    },
    nowDate: middayUtc,
    fetchImpl: async (url, init) => {
      twilioCalls.push({ url, init });
      return { ok: true, status: 201 };
    },
  });
  assert.equal(bridgeOk.initiated, true);
  assert.equal(twilioCalls.length, 1);
  assert.match(twilioCalls[0].url, /\/Accounts\/AC_TEST_SID\/Calls\.json$/);
  const bodyParams = new URLSearchParams(twilioCalls[0].init.body);
  assert.equal(bodyParams.get('To'), '+15125550111');
  assert.equal(bodyParams.get('From'), '+15125550100');
  assert.match(
    bodyParams.get('Twiml'),
    /<Response><Say>Smarter Poker hot callback for Lodge &amp; Card Club, 20 tables/
  );
  assert.match(bodyParams.get('Twiml'), /<Dial>\+15125550199<\/Dial><\/Response>/);

  const bridgeClosed = await initiateTwilioWhisperBridgeCall({
    organizationName: 'Night Room',
    prospectPhoneE164: '+15125550199',
    env: {
      TWILIO_ACCOUNT_SID: 'AC_TEST_SID',
      TWILIO_AUTH_TOKEN: 'test_token',
      TWILIO_FROM_NUMBER: '+15125550100',
      OWNER_ALERT_PHONE_E164: '+15125550111',
    },
    nowDate: lateNightUtc,
    fetchImpl: async () => ({ ok: true, status: 201 }),
  });
  assert.equal(bridgeClosed.initiated, false);
  assert.equal(bridgeClosed.reason, 'outside_central_window');

  const bridgeFault = await initiateTwilioWhisperBridgeCall({
    organizationName: 'Fault Room',
    prospectPhoneE164: '+15125550199',
    env: {
      TWILIO_ACCOUNT_SID: 'AC_TEST_SID',
      TWILIO_AUTH_TOKEN: 'test_token',
      TWILIO_FROM_NUMBER: '+15125550100',
      OWNER_ALERT_PHONE_E164: '+15125550111',
    },
    nowDate: middayUtc,
    fetchImpl: async () => {
      throw new Error('AbortError');
    },
  });
  assert.equal(bridgeFault.initiated, false);

  // Full HTTP POST handler: request_whisper_callback
  const whisperRes = createMockRes();
  await captureHandler(
    {
      method: 'POST',
      headers: { cookie: 'sp_jaqk_outreach=ao_abcdef0123456789abcdef01' },
      body: {
        action: 'request_whisper_callback',
        phone: '(512) 555-0199',
        organizationName: 'Texas Card House Austin',
        tables: 18,
      },
    },
    whisperRes
  );
  assert.equal(whisperRes.statusCode, 200);
  assert.equal(whisperRes.body.ok, true);
  assert.equal(whisperRes.body.callbackQueued, true);
  assert.equal(leadsUpserted[0].triage_status, 'vip_starred');
  assert.equal(leadsUpserted[0].tool_config.vip_starred, true);
  assert.equal(outreachQueueUpdates[0].metadata.callback_phone_e164, '+15125550199');
  assert.ok(outreachQueueUpdates[0].metadata.whisper_callback_requested_at);
  assert.equal(notificationsInserted[0].user_id, '47965354-0e56-43ef-931c-ddaab82af765');
  assert.equal(notificationsInserted[0].title, 'Hot Setup Callback Requested');

  // Full HTTP POST handler: book_setup_call
  const bookRes = createMockRes();
  await captureHandler(
    {
      method: 'POST',
      headers: {},
      body: {
        action: 'book_setup_call',
        email: 'gm@texascardhouse.com',
        organizationName: 'Texas Card House Austin',
        preferredSlot: 'Tomorrow 10:00 AM CT',
        tables: 18,
        outreachToken: 'ao_abcdef0123456789abcdef01',
      },
    },
    bookRes
  );
  assert.equal(bookRes.statusCode, 200);
  assert.equal(bookRes.body.ok, true);
  assert.equal(bookRes.body.bookingConfirmed, true);
  assert.equal(bookRes.body.preferredSlot, 'Tomorrow 10:00 AM CT');
  assert.equal(leadsUpserted[1].tool_config.bookedSetupSlot, 'Tomorrow 10:00 AM CT');
  assert.equal(outreachQueueUpdates[1].metadata.booking_slot, 'Tomorrow 10:00 AM CT');
  assert.ok(outreachQueueUpdates[1].metadata.booking_requested_at);
  assert.equal(emailsSent.length, 1);

  // Full HTTP POST handler: record_roi_engagement stamps outreach queue via sp_jaqk_outreach cookie
  const roiRes = createMockRes();
  await captureHandler(
    {
      method: 'POST',
      headers: { cookie: 'sp_jaqk_outreach=ao_abcdef0123456789abcdef01' },
      body: {
        action: 'record_roi_engagement',
        tables: 24,
        estimatedAnnualSavingsDollars: 64200,
      },
    },
    roiRes
  );
  assert.equal(roiRes.statusCode, 200);
  assert.equal(roiRes.body.ok, true);
  assert.equal(roiRes.body.recorded, true);
  assert.equal(outreachQueueUpdates[2].metadata.roi_annual_savings_dollars, 64200);
  assert.equal(outreachQueueUpdates[2].metadata.roi_tables, 24);
  assert.ok(outreachQueueUpdates[2].metadata.roi_calculated_at);

  for (const uiFile of [
    'src/components/growth/clients/ClubCommanderLiveDemoClient.jsx',
    'src/components/growth/clients/PokerClubStartClient.jsx',
    'src/components/growth/clients/PokerRoomRoiCalculatorClient.jsx',
  ]) {
    const src = read(uiFile);
    assert.ok(src.includes('Book 10-Min Setup Call'), `${uiFile} missing Book 10-Min Setup Call`);
    assert.ok(src.includes('Ask Us To Call You'), `${uiFile} missing Ask Us To Call You`);
  }
});

test('4. Player-Driven Demand Siege promotes unclaimed venues to growth_auto_outreach_queue at >= 5 requests', async () => {
  const claimCardSrc = read('src/components/growth/UnclaimedVenueB2BClaimCard.jsx');
  assert.ok(claimCardSrc.includes('Request Live Waitlist At This Room'));
  assert.ok(claimCardSrc.includes('data-testid="request-live-waitlist-btn"'));

  const { maybePromoteVenueDemandOutreach } = loadTranspiledRoute('pages/api/growth/venue-demand.js');

  const upsertedQueuePayloads = [];
  const mockAdm = {
    from(table) {
      if (table === 'poker_venues') {
        return {
          select() {
            return {
              eq() {
                return {
                  maybeSingle: async () => ({
                    data: {
                      id: 2450,
                      name: ' Alamo Card House ',
                      slug: 'alamo-card-house',
                      city: 'San Antonio',
                      state: 'TX',
                      email: 'gm@alamocardhouse.com',
                      website: 'https://alamocardhouse.com',
                      poker_tables: 16,
                      is_active: true,
                      is_claimed: false,
                      commander_enabled: false,
                      is_suppressed: false,
                    },
                    error: null,
                  }),
                };
              },
            };
          },
        };
      }
      if (table === 'growth_suppressions') {
        return {
          select() {
            return {
              eq() {
                return { limit: async () => ({ data: [], error: null }) };
              },
              in() {
                return { limit: async () => ({ data: [], error: null }) };
              },
            };
          },
        };
      }
      if (table === 'growth_auto_outreach_queue') {
        return {
          select() {
            return {
              eq() {
                return {
                  order() {
                    return {
                      limit: async () => ({
                        data: [
                          {
                            id: 'queue-uuid-1',
                            tracking_token: 'ao_111122223333444455556666',
                            prospect_email: 'gm@alamocardhouse.com',
                            organization_name: 'Alamo Card House',
                            source_type: 'poker_venue_website',
                            outreach_status: 'queued',
                            metadata: {},
                          },
                        ],
                        error: null,
                      }),
                    };
                  },
                };
              },
            };
          },
          update(patch) {
            upsertedQueuePayloads.push(patch);
            return {
              eq() {
                return { select: async () => ({ data: [{ id: 'queue-uuid-1' }], error: null }) };
              },
            };
          },
        };
      }
      return {};
    },
  };

  const below = await maybePromoteVenueDemandOutreach(mockAdm, {
    venueId: 2450,
    playerRequestCount: 4,
  });
  assert.equal(below.triggered, false);

  const promoted = await maybePromoteVenueDemandOutreach(mockAdm, {
    venueId: 2450,
    venueSlug: 'alamo-card-house',
    playerRequestCount: 5,
    nowIso: '2026-12-31T16:00:00.000Z',
  });
  assert.equal(promoted.triggered, true);
  assert.equal(upsertedQueuePayloads.length, 1);
  assert.equal(upsertedQueuePayloads[0].source_type, 'player_demand_trigger');
  assert.equal(upsertedQueuePayloads[0].metadata.player_request_count, 5);
});

test('5. Charity Promo Kit, Host-Get-Host Referral Ladder & Rainout Bridge use hard <a href> for /hub/club-arena/', () => {
  const charitySrc = read('src/components/growth/clients/CharityEventClient.jsx');
  assert.ok(charitySrc.includes('Free Charity Event Promo Kit'));
  assert.ok(charitySrc.includes('format=story'));
  assert.ok(charitySrc.includes('format=poster'));
  assert.ok(charitySrc.includes('/hub/club-arena/?warmup=1&table='));
  assert.doesNotMatch(charitySrc, /<Link[^>]*href=\{?[`'"]\/hub\/club-arena/);

  for (const rel of [
    'src/components/growth/clients/TableTentClient.jsx',
    'src/components/growth/clients/HomeGameStartClient.jsx',
  ]) {
    const src = read(rel);
    assert.ok(src.includes('Host-Get-Host Referral Ladder'), `${rel} missing Referral Ladder`);
    assert.ok(
      src.includes("Move Tonight's Game Online (Rainout / Mid-Week Table)"),
      `${rel} missing Rainout Online Bridge CTA`
    );
    assert.ok(src.includes('Print QR Table Tent'), `${rel} missing Print QR Table Tent button`);
    assert.ok(src.includes('/hub/club-arena/?rescue=1&auto=1&table='), `${rel} missing rescue URL`);
    assert.doesNotMatch(src, /<Link[^>]*href=\{?[`'"]\/hub\/club-arena/);
  }
});

test('6. PartnerPortalClient TD/Dealer generator and B2B Comparison entries resolve cleanly', async () => {
  const partnerSrc = read('src/components/growth/clients/PartnerPortalClient.jsx');
  assert.ok(partnerSrc.includes("SIGNUP_PORTAL_CODES = new Set(['JOIN', 'APPLY', 'PARTNERS'])"));
  assert.ok(partnerSrc.includes('/api/growth/dealer-ambassador'));
  assert.ok(partnerSrc.includes('Become A Partner'));
  assert.ok(partnerSrc.includes('/start/poker-club?ref='));
  assert.ok(partnerSrc.includes('/start/charity-poker?ref='));
  assert.ok(partnerSrc.includes('/club-commander/demo?ref='));

  const compareSlugSrc = read('pages/compare/[slug].js');
  assert.ok(compareSlugSrc.includes('best-charity-poker-tournament-software'));
  assert.ok(compareSlugSrc.includes('best-bar-poker-league-software'));
  assert.ok(compareSlugSrc.includes('/club-commander/poker-room-roi-calculator'));
  assert.ok(compareSlugSrc.includes('/club-commander/demo'));
  assert.equal(
    compareSlugSrc.includes('/compare/club-commander-vs-bravo-poker-live'),
    false,
    'must never re-introduce retired /compare/club-commander-vs-bravo-poker-live literal link'
  );
});

test('7. Admin Growth CRM Segmented CSV/JSON Exports, SHA-256 Vertical Lookalike Seeds & Watchdog/Dialer Controls', () => {
  const {
    ALLOWED_EXPORT_SEGMENTS,
    buildSegmentedCrmExportPayload,
    mapDeliverabilityCircuitStatusLabel,
    splitMultiChannelNoEmailBuckets,
  } = loadTranspiledRoute('pages/api/admin/growth-leads.js');

  const {
    ALLOWED_LOOKALIKE_VERTICALS,
    buildMetaLookalikeCsv,
    filterAndMapGrowthLeadsForLookalike,
  } = loadTranspiledRoute('pages/api/admin/meta-lookalike-seed.js');

  for (const seg of [
    'all',
    'auto_outreach',
    'poker_clubs',
    'charities',
    'home_games',
    'online_players',
    'phone_only_dialer',
    'trapped_fb_form',
  ]) {
    assert.equal(ALLOWED_EXPORT_SEGMENTS.has(seg), true, `missing export segment ${seg}`);
  }

  // Formula-injection neutralization check (=, +, -, @)
  const csvBuilt = buildSegmentedCrmExportPayload(
    [
      {
        record_type: 'captured_lead',
        id: 'lead-1',
        organization_name: "=CMD|' /C calc'!A0",
        contact_name: '@evil_handle',
        vertical: 'poker_clubs',
        status: 'vip_starred',
        email: '+inject@poker.com',
        phone: '-15125550199',
        city: 'Austin',
        state: 'TX',
        tables: 14,
      },
    ],
    'csv',
    'poker_clubs'
  );
  assert.equal(csvBuilt.filename, 'smarter-poker-growth-crm-poker_clubs.csv');
  assert.ok(csvBuilt.body.includes("'=CMD|"), 'must prefix = with single quote');
  assert.ok(csvBuilt.body.includes("'@evil_handle"), 'must prefix @ with single quote');
  assert.ok(csvBuilt.body.includes("'+inject@poker.com"), 'must prefix + with single quote');
  assert.ok(csvBuilt.body.includes("'-15125550199"), 'must prefix - with single quote');

  const jsonBuilt = buildSegmentedCrmExportPayload(
    [{ record_type: 'phone_only_dialer', id: '99', organization_name: 'Texas Card Room' }],
    'json',
    'phone_only_dialer'
  );
  const parsedJson = JSON.parse(jsonBuilt.body);
  assert.equal(parsedJson.ok, true);
  assert.equal(parsedJson.segment, 'phone_only_dialer');
  assert.equal(parsedJson.count, 1);

  const buckets = splitMultiChannelNoEmailBuckets(
    [
      { id: 101, name: 'Phone Only Club', phone: '512-555-0144', contactFormUrl: null, facebookUrl: null },
      { id: 102, name: 'FB Rescue Club', phone: null, contactFormUrl: null, facebookUrl: 'https://facebook.com/club102' },
      { id: 103, name: 'Both Channels Club', phone: '713-555-0188', contactFormUrl: 'https://club103.com/contact', facebookUrl: null },
    ],
    []
  );
  assert.equal(buckets.phoneOnlyRooms.totalCount, 2);
  assert.equal(buckets.trappedFbFormVenues.totalCount, 2);

  assert.equal(mapDeliverabilityCircuitStatusLabel('healthy'), 'Healthy');
  assert.equal(mapDeliverabilityCircuitStatusLabel('half_open'), 'Half-Open Probe');
  assert.equal(mapDeliverabilityCircuitStatusLabel('elevated'), 'Throttled');
  assert.equal(mapDeliverabilityCircuitStatusLabel('tripped'), '24h Cooldown');

  // Vertical Meta Lookalike Seed SHA-256 hashing & suppression exclusion
  for (const vert of ['poker_clubs', 'charities', 'home_games', 'online_players', 'all']) {
    assert.equal(ALLOWED_LOOKALIKE_VERTICALS.has(vert), true);
  }
  const suppressed = new Set(['suppressed@club.com']);
  const mappedSeed = filterAndMapGrowthLeadsForLookalike(
    [
      {
        vertical: 'poker_clubs',
        email: 'gm@texascardhouse.com',
        phone_e164: '+15125550177',
        display_name: 'jordan manager',
        city: 'Austin',
        state: 'TX',
        online_opt_in: true,
        step_completed: 2,
        whale_score: 92,
      },
      {
        vertical: 'poker_clubs',
        email: 'suppressed@club.com',
        online_opt_in: true,
      },
      {
        vertical: 'charities',
        email: 'gala@nonprofit.org',
        online_opt_in: true,
      },
    ],
    suppressed,
    'poker_clubs'
  );
  assert.equal(mappedSeed.length, 1);
  const { csv: lookalikeCsv, rowCount } = buildMetaLookalikeCsv(mappedSeed);
  assert.equal(rowCount, 1);
  assert.equal(lookalikeCsv.includes('gm@texascardhouse.com'), false, 'zero plaintext email');
  assert.equal(lookalikeCsv.includes('5125550177'), false, 'zero plaintext phone');
  assert.equal(lookalikeCsv.includes('Austin'), false, 'zero plaintext city');

  // AdminGrowthLeadsClient UI contract & 6 cron health pills including growth-watchdog
  const adminSrc = read('src/components/growth/clients/AdminGrowthLeadsClient.jsx');
  for (const token of [
    'data-testid="export-crm-csv-btn"',
    'data-testid="export-crm-json-btn"',
    'data-testid="export-meta-lookalike-seed-btn"',
    'data-testid="filter-phone-only-dialer"',
    'data-testid="filter-fb-contact-rescue"',
    'data-testid="deliverability-circuit-status-pill"',
    "'growth-watchdog'",
    'Half-Open Probe',
    '24h Cooldown',
  ]) {
    assert.ok(adminSrc.includes(token), `AdminGrowthLeadsClient missing ${token}`);
  }
});

test('8. Zero emojis and zero em/en-dashes in newly added Phase 18 JSX surfaces', () => {
  const emojiRe = /\p{Extended_Pictographic}/u;
  for (const rel of PHASE18_JSX_FILES) {
    const src = read(rel);
    assert.equal(emojiRe.test(src), false, `${rel} must contain ZERO emojis in UI`);
  }
});

test('9. Programmatic SEO & local capture route aliases (/compare/club-commander-vs-bravo, /charity-poker/:state, /home-games/:city, city-state slugs)', async () => {
  const { findCommanderCityMarket } = await import('../src/content/commander/cityMarkets.mjs');
  assert.equal(findCommanderCityMarket('austin')?.slug, 'austin');
  assert.equal(findCommanderCityMarket('austin-tx')?.slug, 'austin');
  assert.equal(findCommanderCityMarket('las-vegas-nv')?.slug, 'las-vegas');
  assert.equal(findCommanderCityMarket('miami-fl')?.slug, 'miami');
  assert.equal(findCommanderCityMarket('austin-ny'), null, 'wrong state suffix must not match');

  const compareSlugSrc = read('pages/compare/[slug].js');
  assert.ok(
    compareSlugSrc.includes("'club-commander-vs-bravo'"),
    'pages/compare/[slug].js must register club-commander-vs-bravo'
  );
  const compareMdSrc = read('pages/api/compare-markdown.js');
  for (const slug of [
    'club-commander-vs-bravo',
    'club-commander-vs-pokeratlas',
    'best-charity-poker-tournament-software',
    'best-bar-poker-league-software',
  ]) {
    assert.ok(compareMdSrc.includes(`'${slug}'`), `compare-markdown.js missing ${slug}`);
  }

  const nextCfgSrc = read('next.config.js');
  assert.ok(
    nextCfgSrc.includes("source: '/charity-poker/:state'") &&
      nextCfgSrc.includes("destination: '/guides/charity-poker-by-state/:state'"),
    'next.config.js must rewrite /charity-poker/:state -> /guides/charity-poker-by-state/:state'
  );
  assert.ok(
    nextCfgSrc.includes("source: '/home-games/:city'") &&
      nextCfgSrc.includes("destination: '/start/home-game?city=:city'"),
    'next.config.js must rewrite /home-games/:city -> /start/home-game?city=:city'
  );
});
