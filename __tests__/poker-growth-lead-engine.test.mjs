import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';

import {
  ALLOWED_LANGUAGES,
  ALLOWED_VERTICALS,
  VERTICAL_CONFIG,
  buildCharityEventJsonLd,
  buildClubArenaRescueUrl,
  buildGroupChatInviteLinks,
  buildGrowthToolJsonLd,
  buildPrebuiltAssetPath,
  calculateCharityPlan,
  calculateHomeGamePlan,
  detectEventMonthAndAnniversary,
  draftLeadMessages,
  evaluateCaptureBotSignals,
  extractSocialCommentEvents,
  generateDealerCode,
  generateRefCode,
  generateTableCode,
  matchCommentKeyword,
  normalizeGrowthLang,
  normalizeHandle,
  normalizePhoneE164,
  parseOptedInRosterText,
  sanitizeHttpUrl,
  scoreSocialLead,
  slugifyCharityEvent,
  validateAndNormalizeContact,
  verifyVerbatimQuotes,
} from '../src/lib/growth/pokerLeadEngine.mjs';
import {
  hashProgressiveCaptureToken,
  issueGrowthUnsubscribeToken,
  issueProgressiveCaptureToken,
  verifyGrowthUnsubscribeToken,
} from '../src/lib/growth/pokerLeadTokens.server.mjs';
import {
  CHARITY_COMPLIANCE_DISCLAIMER,
  STATE_CHARITY_GUIDES,
  getStateCharityGuide,
  renderStateCharityGuidesMarkdown,
} from '../src/lib/growth/stateCharityGuides.mjs';
import { buildQrMatrix, renderQrSvgString } from '../src/lib/growth/qrSvg.mjs';
import { VENUE_SEARCH } from '../src/lib/requestPace/pacedRouteBudget.mjs';
import { auditMigration } from '../scripts/ci/check-explicit-table-access.mjs';

const REPO_ROOT = process.cwd();

test('pokerLeadEngine: supports all 6 acquisition verticals and bilingual hooks', () => {
  assert.equal(ALLOWED_VERTICALS.length, 6);
  for (const key of ALLOWED_VERTICALS) {
    const cfg = VERTICAL_CONFIG[key];
    assert.ok(cfg, `Missing config for ${key}`);
    assert.ok(cfg.keyword.length >= 4);
    assert.ok(cfg.startPath.startsWith('/start/'));
    assert.ok(cfg.queriesEn.length >= 2);
    assert.ok(cfg.queriesEs.length >= 2);
  }
});

test('verifyVerbatimQuotes: passes exact smart-quote/Spanish quotes and rejects hallucinated paraphrases', () => {
  const raw = 'Running our 60-player VFW charity Hold’em night in March — tired of spreadsheets and slow clocks!';
  const good = verifyVerbatimQuotes(raw, {
    problem: ['"tired of spreadsheets and slow clocks!"'],
    wish: ['60-player VFW charity Hold\'em night'],
  });
  assert.equal(good.ok, true);
  assert.equal(good.verified.problem[0], 'tired of spreadsheets and slow clocks!');

  const bad = verifyVerbatimQuotes(raw, {
    problem: ['tired of Excel sheets and broken timers'],
  });
  assert.equal(bad.ok, false);
  assert.match(bad.errors[0], /not verbatim/i);

  const empty = verifyVerbatimQuotes(raw, { problem: [], wish: [], objection: [] });
  assert.equal(empty.ok, false);
});

test('scoreSocialLead: ranks partner multipliers and organizers above single active seekers', () => {
  const vendor = scoreSocialLead({
    vertical: 'casino_vendors',
    rawText: 'We run a casino party rental company with 14 tables every weekend.',
    quoteProblem: ['14 tables every weekend'],
  });
  const charity = scoreSocialLead({
    vertical: 'charities',
    rawText: 'Organizing a 75 players nonprofit charity fundraiser.',
    quoteProblem: ['75 players nonprofit charity fundraiser'],
  });
  const switcher = scoreSocialLead({
    vertical: 'online_players',
    rawText: 'Pokerrrr 2 keeps crashing on PLO hands, looking for an alternative.',
    quoteProblem: ['Pokerrrr 2 keeps crashing'],
  });
  const seeker = scoreSocialLead({
    vertical: 'online_players',
    rawText: 'Want to play free poker tonight.',
    quoteWish: ['play free poker tonight'],
  });

  assert.equal(vendor.leadTier, 'partner_multiplier');
  assert.ok(vendor.whaleScore >= 92);
  assert.equal(charity.leadTier, 'organizer_whale');
  assert.ok(charity.whaleScore > switcher.whaleScore);
  assert.equal(switcher.leadTier, 'competitor_switcher');
  assert.ok(switcher.whaleScore > seeker.whaleScore);
});

test('detectEventMonthAndAnniversary: extracts EN/ES months, clamps imminent events to today, and schedules future pre-season dates', () => {
  const ref = new Date('2026-12-28T12:00:00Z');
  const march = detectEventMonthAndAnniversary('Our 4th Annual Lions Club Poker Night ran in March!', null, ref);
  assert.equal(march.eventMonth, 3);
  // March 15, 2027 minus 60 days = Jan 14, 2027 (upcoming >60 days out)
  assert.equal(march.nextAnniversaryRemindAt, '2027-01-14');

  const febEs = detectEventMonthAndAnniversary('Nuestro torneo benéfico fue en febrero.', null, ref);
  assert.equal(febEs.eventMonth, 2);
  // Feb 15, 2027 is 49 days away (already inside the 60-day pre-season window!) -> clamps to today (2026-12-28), never a stale past date!
  assert.equal(febEs.nextAnniversaryRemindAt, '2026-12-28');

  const nov = detectEventMonthAndAnniversary('Annual November Turkey Shootout Holdem', null, ref);
  assert.equal(nov.eventMonth, 11);
  // Nov 15, 2026 passed -> rolls to Nov 15, 2027 minus 60 days = 2027-09-16
  assert.equal(nov.nextAnniversaryRemindAt, '2027-09-16');

  // Hardening guard: English modal verb "may" must NOT trigger May (month 5)
  const modalMay = detectEventMonthAndAnniversary('We may host a 2-table poker night next Friday if enough friends reply.', null, ref);
  assert.equal(modalMay.eventMonth, null);
  assert.equal(modalMay.nextAnniversaryRemindAt, null);

  const realMay = detectEventMonthAndAnniversary('Our 501c3 fundraiser ran in May and had 70 players.', null, ref);
  assert.equal(realMay.eventMonth, 5);
  assert.equal(realMay.nextAnniversaryRemindAt, '2027-03-16');
});

test('sanitizeHttpUrl: permits http/https URLs and blocks javascript/data XSS schemes', () => {
  assert.equal(sanitizeHttpUrl('https://www.facebook.com/groups/poker/posts/123'), 'https://www.facebook.com/groups/poker/posts/123');
  assert.equal(sanitizeHttpUrl('javascript:alert(document.cookie)'), null);
  assert.equal(sanitizeHttpUrl('data:text/html,<script>alert(1)</script>'), null);
  assert.equal(sanitizeHttpUrl(''), null);
});

test('matchCommentKeyword: matches EN/ES trigger words on boundaries and rejects noise', () => {
  assert.deepEqual(matchCommentKeyword('CLOCK please!'), { keyword: 'CLOCK', vertical: 'home_games' });
  assert.deepEqual(matchCommentKeyword('¡Benéfico info por favor!'), { keyword: 'BENEFICO', vertical: 'charities' });
  assert.deepEqual(matchCommentKeyword('club'), { keyword: 'CLUB', vertical: 'poker_clubs' });
  assert.deepEqual(matchCommentKeyword('Need PLO tables'), { keyword: 'PLO', vertical: 'online_players' });
  assert.equal(matchCommentKeyword('Nice hand bro!'), null);
  assert.equal(matchCommentKeyword('x'.repeat(501)), null);
});

test('validateAndNormalizeContact & normalizeHandle: catches email domain typos and normalizes E.164', () => {
  const typo = validateAndNormalizeContact({ email: 'host@gmial.com', phone: '' });
  assert.equal(typo.ok, false);
  assert.equal(typo.suggestion, 'host@gmail.com');

  const okPhone = validateAndNormalizeContact({ email: '', phone: '(512) 555-0199' });
  assert.equal(okPhone.ok, true);
  assert.equal(okPhone.phoneE164, '+15125550199');
  assert.equal(okPhone.contactKey, 'phone:+15125550199');

  assert.equal(normalizePhoneE164('12345'), null);
  assert.equal(normalizeHandle('https://www.instagram.com/@TexasCardHouse/?hl=en'), 'texascardhouse');
});

test('calculateHomeGamePlan & calculateCharityPlan: preserve exact prize-pool penny invariants', () => {
  const hg = calculateHomeGamePlan({ players: 17, buyIn: 45, durationHours: 3.5, smallestChip: 25, rebuysExpected: 5 });
  const sumPayouts = hg.payouts.reduce((acc, p) => acc + p.amount, 0);
  assert.equal(sumPayouts, hg.totalPrizePool);
  assert.equal(hg.tablesNeeded, 2);
  assert.ok(hg.blindLevels.length >= 6);
  for (let i = 1; i < hg.blindLevels.length; i += 1) {
    assert.ok(hg.blindLevels[i].smallBlind > hg.blindLevels[i - 1].smallBlind);
  }

  const ch = calculateCharityPlan({
    expectedPlayers: 64,
    buyIn: 100,
    durationHours: 3.5,
    rebuyRate: 0.5,
    tableSponsorPrice: 300,
    charityRetainPct: 55,
  });
  assert.equal(ch.tablesNeeded, 8);
  assert.equal(ch.sponsorDollars, 2400);
  assert.equal(ch.prizePoolDollars + (ch.netCharityRaise - ch.sponsorDollars), ch.grossEntryDollars);
});

test('issueProgressiveCaptureToken & draftLeadMessages: tamper-proof token hashes and tracked URLs', () => {
  const { token, tokenHash } = issueProgressiveCaptureToken('email:organizer@charity.org', 'charities');
  assert.equal(hashProgressiveCaptureToken(token), tokenHash);
  assert.equal(hashProgressiveCaptureToken('tampered.token'), null);

  const ref = generateRefCode();
  const code = generateTableCode('charities');
  assert.match(ref, /^lf_[a-f0-9]{10}$/);
  assert.match(code, /^CH-[A-Z0-9]{6}$/);
  assert.match(slugifyCharityEvent('St. Jude Rotary Night', 'Austin'), /^st-jude-rotary-night-austin-[a-f0-9]{4}$/);

  const drafted = draftLeadMessages({
    vertical: 'poker_clubs',
    language: 'en',
    quoteProblem: ['PokerAtlas costs too much'],
    city: 'Austin',
    matchedVenueName: 'Austin Card Social',
    matchedVenueSlug: 'austin-card-social',
    refCode: ref,
  });
  assert.ok(drafted.prebuiltAssetPath.includes(`ref=${ref}`));
  assert.ok(drafted.prebuiltAssetPath.includes('venue=austin-card-social'));
  assert.ok(drafted.publicKeywordReply.includes('CLUB'));
  assert.ok(!drafted.publicKeywordReply.includes('https://'));
});

test('qrSvg: builds valid ISO/IEC 18004 finder patterns, dark module, and crisp SVG path', () => {
  const url = 'https://smarter.poker/table-scan/HG-7K9M2P';
  const qr = buildQrMatrix(url);
  assert.equal(qr.size, qr.version * 4 + 17);
  // Top-left, top-right, bottom-left finder corners & centers are dark (1)
  assert.equal(qr.modules[0][0], 1);
  assert.equal(qr.modules[3][3], 1);
  assert.equal(qr.modules[0][qr.size - 1], 1);
  assert.equal(qr.modules[qr.size - 1][0], 1);
  // Dark module at (4*V + 9, 8)
  assert.equal(qr.modules[4 * qr.version + 9][8], 1);

  const svg = renderQrSvgString(url);
  assert.ok(svg.startsWith('<svg '));
  assert.ok(svg.includes('<path d="M'));
});

test('extractSocialCommentEvents: extracts IG comments and FB feed comment additions only', () => {
  const events = extractSocialCommentEvents({
    object: 'instagram',
    entry: [
      {
        changes: [
          {
            field: 'comments',
            value: { id: 'ig_101', text: 'CHARITY', from: { id: 'u1', username: 'vfw_commander' }, media: { id: 'm1' } },
          },
          {
            field: 'feed',
            value: { item: 'comment', verb: 'add', comment_id: 'fb_202', message: 'CLOCK', from: { id: 'u2', name: 'Dan H' }, post_id: 'p1' },
          },
          {
            field: 'feed',
            value: { item: 'like', verb: 'add', post_id: 'p1' },
          },
        ],
      },
    ],
  });
  assert.equal(events.length, 2);
  assert.equal(events[0].platform, 'instagram');
  assert.equal(events[0].commentId, 'ig_101');
  assert.equal(events[1].platform, 'facebook');
  assert.equal(events[1].commentId, 'fb_202');
});

test('migration 20261228164804_poker_growth_lead_engine.sql enforces explicit RLS, service_role boundary, and installed lineage receipt', () => {
  const rel = 'supabase/migrations/20261228164804_poker_growth_lead_engine.sql';
  const migPath = join(REPO_ROOT, rel);
  assert.equal(existsSync(migPath), true);
  const raw = readFileSync(migPath, 'utf8');
  const issues = auditMigration(raw);
  assert.deepEqual(issues, []);

  const sha = createHash('sha256').update(raw, 'utf8').digest('hex');
  const lineage = JSON.parse(readFileSync(join(REPO_ROOT, 'supabase/history/installed-after-baseline.json'), 'utf8'));
  const entries = Array.isArray(lineage) ? lineage : lineage.migrations || lineage.installed || Object.values(lineage).find(Array.isArray) || [];
  const rec = entries.find((e) => e.path === rel);
  assert.ok(rec, `${rel} must be recorded in supabase/history/installed-after-baseline.json`);
  assert.equal(rec.installedVersion, '20261228164804');
  assert.equal(rec.sha256, sha);
});

test('browser-imported growth modules stay 100% pure isomorphic JS (no node: imports or server env secrets)', () => {
  const isoModules = [
    'src/lib/growth/pokerLeadEngine.mjs',
    'src/lib/growth/qrSvg.mjs',
    'src/lib/growth/stateCharityGuides.mjs',
  ];
  assert.equal(isoModules.length, 3);
  for (const rel of isoModules) {
    const src = readFileSync(join(REPO_ROOT, rel), 'utf8');
    assert.equal(/\bnode:crypto\b|\bfrom\s+['"]crypto['"]/.test(src), false, `${rel} must not import node:crypto`);
    assert.equal(/process\.env\./.test(src), false, `${rel} must not read server process.env secrets`);
  }
});

test('Phase 2 migration 20261228211835_poker_growth_lead_engine_phase2.sql enforces RLS, service_role boundary, and installed lineage receipt', () => {
  const rel = 'supabase/migrations/20261228211835_poker_growth_lead_engine_phase2.sql';
  const migPath = join(REPO_ROOT, rel);
  assert.equal(existsSync(migPath), true);
  const raw = readFileSync(migPath, 'utf8');
  const issues = auditMigration(raw);
  assert.deepEqual(issues, []);
  assert.ok(raw.includes('fn_growth_increment_venue_demand'));
  assert.ok(raw.includes('fn_growth_increment_event_counters'));
  assert.ok(raw.includes('fn_growth_link_user_conversion'));

  const sha = createHash('sha256').update(raw, 'utf8').digest('hex');
  const lineage = JSON.parse(readFileSync(join(REPO_ROOT, 'supabase/history/installed-after-baseline.json'), 'utf8'));
  const entries = Array.isArray(lineage) ? lineage : lineage.migrations || lineage.installed || Object.values(lineage).find(Array.isArray) || [];
  const rec = entries.find((e) => e.path === rel);
  assert.ok(rec, `${rel} must be recorded in supabase/history/installed-after-baseline.json`);
  assert.equal(rec.installedVersion, '20261228211835');
  assert.equal(rec.sha256, sha);
});

test('Phase 2 tri-lingual Portuguese (pt), dedicated vendor/campus funnels, and Dealer Ambassador codes', () => {
  assert.deepEqual(ALLOWED_LANGUAGES, ['en', 'es', 'pt']);
  assert.equal(normalizeGrowthLang('PT-BR'), 'pt');
  assert.equal(normalizeGrowthLang('es'), 'es');
  assert.equal(normalizeGrowthLang('fr'), 'en');
  assert.equal(VERTICAL_CONFIG.casino_vendors.startPath, '/start/casino-vendor');
  assert.equal(VERTICAL_CONFIG.college_corporate.startPath, '/start/campus-league');

  assert.deepEqual(matchCommentKeyword('Quero o RELOGIO da mesa'), { keyword: 'RELOGIO', vertical: 'home_games' });
  assert.deepEqual(matchCommentKeyword('Torneio BENEFICENTE'), { keyword: 'BENEFICENTE', vertical: 'charities' });

  const ref = new Date('2026-12-28T12:00:00Z');
  const maioPt = detectEventMonthAndAnniversary('Nosso torneio beneficente anual foi em maio com 80 jogadores.', null, ref);
  assert.equal(maioPt.eventMonth, 5);
  assert.equal(maioPt.nextAnniversaryRemindAt, '2027-03-16');

  const ptDraft = draftLeadMessages({
    vertical: 'casino_vendors',
    language: 'pt',
    quoteProblem: ['precisamos de relogio para 12 mesas'],
    city: 'Sao Paulo',
    refCode: 'lf_pt00112233',
  });
  assert.ok(ptDraft.prebuiltAssetPath.startsWith('/start/casino-vendor?'));
  assert.ok(ptDraft.prebuiltAssetPath.includes('lang=pt'));
  assert.ok(ptDraft.publicKeywordReply.includes('PARTNER'));

  assert.match(generateDealerCode(), /^DEALER-[A-Z0-9]{6}$/);
});

test('Phase 2 anti-bot guard, disposable email rejection, CSV/paste roster importer, and HMAC unsubscribe tokens', () => {
  assert.equal(evaluateCaptureBotSignals({ honeypot: 'http://spam.biz', elapsedMs: 3000 }).ok, false);
  assert.equal(evaluateCaptureBotSignals({ honeypot: '', elapsedMs: 120 }).ok, false);
  assert.equal(evaluateCaptureBotSignals({ honeypot: '', elapsedMs: 2500, email: 'bot@mailinator.com' }).ok, false);
  assert.equal(evaluateCaptureBotSignals({ honeypot: '', elapsedMs: 2500, email: 'organizer@rotaryclub.org' }).ok, true);

  assert.equal(validateAndNormalizeContact({ email: 'throwaway@yopmail.com', phone: '' }).ok, false);

  const roster = parseOptedInRosterText([
    'Name, Email, Phone',
    'Mike Reynolds, mike.reynolds@gmail.com, (512) 555-0141',
    'Sarah Chen <sarah.chen@outlook.com>',
    'Mike Duplicate, mike.reynolds@gmail.com',
    'Spam Burner, fake@mailinator.com',
    'Carlos Vega, +1 713-555-0188',
  ].join('\n'));
  assert.equal(roster.rows.length, 3);
  assert.equal(roster.rejectedCount, 1);
  assert.equal(roster.rows[0].name, 'Mike Reynolds');
  assert.equal(roster.rows[2].phoneE164, '+17135550188');

  const unsub = issueGrowthUnsubscribeToken('email:organizer@rotaryclub.org');
  assert.equal(verifyGrowthUnsubscribeToken(unsub), 'email:organizer@rotaryclub.org');
  assert.equal(verifyGrowthUnsubscribeToken(`${unsub}a`), null);
  assert.equal(verifyGrowthUnsubscribeToken('invalid'), null);
});

test('Phase 2 charity prize_in_kind mode, 51-state guides, group-chat invite links, Rainout Rescue, and JSON-LD builders', () => {
  const inKind = calculateCharityPlan({
    expectedPlayers: 72,
    buyIn: 100,
    tableSponsorPrice: 300,
    charityRetainPct: 55,
    prizeMode: 'prize_in_kind',
  });
  assert.equal(inKind.prizeMode, 'prize_in_kind');
  assert.equal(inKind.prizePoolDollars, 0);
  assert.equal(inKind.charityRetainPct, 100);
  assert.equal(inKind.netCharityRaise, inKind.grossEntryDollars + inKind.sponsorDollars);

  assert.equal(STATE_CHARITY_GUIDES.length, 51);
  assert.ok(CHARITY_COMPLIANCE_DISCLAIMER.includes('Not Legal Or Tax Advice'));
  for (const g of STATE_CHARITY_GUIDES) {
    assert.match(g.agencyUrl, /^https:\/\/\S+$/);
    assert.ok(g.organizerChecklist.length >= 4);
  }
  assert.equal(getStateCharityGuide('TX')?.recommendedPrizeMode, 'prize_in_kind');
  assert.equal(getStateCharityGuide('illinois')?.code, 'IL');

  const links = buildGroupChatInviteLinks({
    tableCode: 'HG-88K9P2',
    title: 'Thursday Holdem Crew',
    seatsTaken: 6,
    maxSeats: 9,
    inboundSmsNumber: '+15125550100',
  });
  assert.equal(links.seatsLeft, 3);
  assert.ok(links.whatsappUrl.startsWith('https://wa.me/?text='));
  assert.ok(links.scanToTextHref.includes('JOIN%20HG-88K9P2'));
  assert.ok(links.ogInviteImageUrl.includes('/api/og/table-invite?'));

  const rescue = buildClubArenaRescueUrl({ tableCode: 'HG-88K9P2', gameFormat: 'plo4', playersConfirmed: 4, fillWithAiHorses: true });
  assert.equal(rescue, '/hub/club-arena?rescue=1&table=HG-88K9P2&format=plo4&players=4&horses=1');

  const toolLd = buildGrowthToolJsonLd({
    name: 'Home Game Blind Clock',
    canonicalPath: '/start/home-game',
    faqs: [{ q: 'Is It Free?', a: 'Yes, Hosting Is Free.' }],
  });
  assert.equal(toolLd['@graph'].length, 2);
  const eventLd = buildCharityEventJsonLd({ slug: 'vfw-austin-1234', organization_name: 'Austin VFW', city: 'Austin', state: 'TX' });
  assert.equal(eventLd['@type'], 'Event');
});

test('Phase 2 MCP tools (plan_charity_poker_fundraiser & get_charity_poker_state_guide), .ics calendar, 50-state Markdown twin, and inbound SMS fail-closed guards', async () => {
  const { handleMcpRpc, MCP_TOOLS } = await import('../src/lib/mcp/mcpServer.mjs');
  const { MCP_TOOLS_COUNT } = await import('../src/lib/mcp/mcpToolCount.mjs');
  assert.equal(MCP_TOOLS.length, MCP_TOOLS_COUNT);
  assert.ok(MCP_TOOLS.some((t) => t.name === 'plan_charity_poker_fundraiser'));
  assert.ok(MCP_TOOLS.some((t) => t.name === 'get_charity_poker_state_guide'));

  const planRpc = await handleMcpRpc({
    jsonrpc: '2.0',
    id: 201,
    method: 'tools/call',
    params: {
      name: 'plan_charity_poker_fundraiser',
      arguments: { expected_players: 72, buy_in_usd: 100, table_sponsor_usd: 300, prize_mode: 'prize_in_kind' },
    },
  });
  const planPayload = JSON.parse(planRpc.result.content[0].text);
  assert.equal(planPayload.prizeMode || planPayload.plan?.prizeMode, 'prize_in_kind');

  const stateRpc = await handleMcpRpc({
    jsonrpc: '2.0',
    id: 202,
    method: 'tools/call',
    params: { name: 'get_charity_poker_state_guide', arguments: { state: 'TX' } },
  });
  const statePayload = JSON.parse(stateRpc.result.content[0].text);
  assert.ok(JSON.stringify(statePayload).includes('Texas'));

  // Verify 50-State Charity Guide SSR Markdown twin (?format=md)
  const mdBody = renderStateCharityGuidesMarkdown();
  const guidePageSrc = readFileSync(join(REPO_ROOT, 'pages/guides/charity-poker-by-state.js'), 'utf8');
  assert.ok(guidePageSrc.includes('renderStateCharityGuidesMarkdown()'));
  assert.ok(guidePageSrc.includes("text/markdown; charset=utf-8"));
  assert.ok(mdBody.includes('# 50-State'));
  assert.ok(mdBody.includes('Texas (TX)'));

  // Verify .ics calendar export & inbound SMS fail-closed guards (via api-route-vm when VM modules enabled, plus source contract assertions)
  const icsSrc = readFileSync(join(REPO_ROOT, 'pages/api/calendar/charity-event.ics.js'), 'utf8');
  assert.ok(icsSrc.includes('BEGIN:VCALENDAR') && icsSrc.includes('text/calendar; charset=utf-8'));

  const smsSrc = readFileSync(join(REPO_ROOT, 'pages/api/webhooks/growth-sms-inbound.js'), 'utf8');
  assert.ok(smsSrc.includes('signatureValid(') && smsSrc.includes('status(503)') && smsSrc.includes('status(401)'));

  const vm = await import('node:vm');
  if (typeof vm.SourceTextModule === 'function') {
    const { createRouteContext, loadModule, response } = await import('./helpers/api-route-vm.mjs');
    const engineMod = await import('../src/lib/growth/pokerLeadEngine.mjs');
    const tokensMod = await import('../src/lib/growth/pokerLeadTokens.server.mjs');
    const sharedDeps = {
      apiSupabase: { getServiceSupabase: () => null },
      apiRateLimit: { applyRateLimit: () => true, LIMITS: { read: {}, write: {} } },
      apiErrorHandler: { reportApiError() {} },
      twilioSignature: { signatureValid: () => false },
      pokerLeadEngine: engineMod,
      'pokerLeadTokens.server': tokensMod,
    };

    const icsRoute = await loadModule('pages/api/calendar/charity-event.ics.js', sharedDeps, createRouteContext());
    const icsRes = response();
    await icsRoute.namespace.default(
      { method: 'GET', query: { title: 'Rotary Holdem Gala', org: 'Austin Rotary', date: '2027-04-15' }, headers: {} },
      icsRes
    );
    assert.equal(icsRes.statusCode, 200);
    assert.ok(String(icsRes.rawBody || icsRes.body || '').includes('BEGIN:VCALENDAR'));

    const smsRoute = await loadModule('pages/api/webhooks/growth-sms-inbound.js', sharedDeps, createRouteContext());
    const smsRes = response();
    await smsRoute.namespace.default(
      { method: 'POST', headers: {}, body: { From: '+15125550199', Body: 'JOIN HG-TEST01' } },
      smsRes
    );
    assert.ok(smsRes.statusCode === 503 || smsRes.statusCode === 401);
  }
});

test('Phase 2 routing & postal-address hardening: /start/hub and all 6 vertical routes bypass redditStart edge middleware, and receipt emails import canonical POSTAL_ADDRESS', async () => {
  const { isStartDocumentPath } = await import('../src/lib/redditStart/paths.mjs');
  const growthRoutes = [
    '/start/hub',
    '/start/home-game',
    '/start/poker-club',
    '/start/charity-poker',
    '/start/play-online',
    '/start/casino-vendor',
    '/start/campus-league',
  ];
  assert.equal(growthRoutes.length, 7);
  for (const r of growthRoutes) {
    assert.equal(isStartDocumentPath(r), false, `${r} must not be intercepted by redditStart edge middleware`);
  }
  const dealerCardSrc = readFileSync(join(REPO_ROOT, 'src/components/growth/DealerAmbassadorCard.jsx'), 'utf8');
  assert.ok(dealerCardSrc.includes('/start/hub'), 'DealerAmbassadorCard must route referrals to /start/hub');

  const receiptSrc = readFileSync(join(REPO_ROOT, 'src/lib/growth/growthReceiptDelivery.server.mjs'), 'utf8');
  assert.ok(receiptSrc.includes("../email/postalAddress.mjs"), 'growthReceiptDelivery must import canonical POSTAL_ADDRESS');
});

test('poker-club room search uses shared VENUE_SEARCH paced budget instead of raw setTimeout', () => {
  assert.ok(VENUE_SEARCH.minGapMs >= 600);
  assert.equal(VENUE_SEARCH.limit.max, VENUE_SEARCH.ceiling + VENUE_SEARCH.direct);
  const clubPageSrc = readFileSync(join(REPO_ROOT, 'pages/start/poker-club.js'), 'utf8');
  assert.equal(clubPageSrc.includes('pacedTimeout('), true);
  assert.equal(clubPageSrc.includes('VENUE_SEARCH'), true);
});

test('compare-markdown: serves 200 text/markdown for smarter-poker-vs-meetup, club-commander-vs-pokeratlas, and every standalone pages/compare/*.js route', async () => {
  // next.config.js rewrites /compare/:slug?format=md, /compare/:slug.md, and Accept: text/markdown
  // directly to /api/compare-markdown?slug=:slug before page getServerSideProps runs.
  // Every standalone compare page (except index, [slug], and decision-matrix which has its own rule)
  // MUST resolve to HTTP 200 text/markdown in /api/compare-markdown so no compare twin can 404.
  const compareMarkdownHandler = (await import('../pages/api/compare-markdown.js')).default;
  const standaloneSlugs = readdirSync(join(REPO_ROOT, 'pages/compare'))
    .filter((f) => f.endsWith('.js') && !['index.js', '[slug].js', 'decision-matrix.js'].includes(f))
    .map((f) => f.replace(/\.js$/, ''))
    .sort();

  assert.ok(standaloneSlugs.length >= 20, 'found standalone compare pages');
  assert.ok(standaloneSlugs.includes('smarter-poker-vs-meetup'));
  assert.ok(standaloneSlugs.includes('club-commander-vs-pokeratlas'));

  const invoke = async (slug) => {
    const headers = {};
    let statusCode = 200;
    let body = '';
    const res = {
      setHeader(k, v) { headers[k.toLowerCase()] = v; },
      status(code) { statusCode = code; return this; },
      send(payload) { body = String(payload || ''); return this; },
    };
    await compareMarkdownHandler({ method: 'GET', query: { slug }, headers: {} }, res);
    return { statusCode, headers, body };
  };

  for (const slug of standaloneSlugs) {
    const out = await invoke(slug);
    assert.equal(out.statusCode, 200, `/api/compare-markdown?slug=${slug} returned ${out.statusCode} instead of 200`);
    assert.match(out.headers['content-type'] || '', /^text\/markdown/i, `${slug} must return text/markdown`);
    assert.equal(out.headers['x-robots-tag'], 'noindex, follow', `${slug} must carry noindex, follow`);
    assert.equal(out.headers.link, `<https://smarter.poker/compare/${slug}>; rel="canonical"`, `${slug} must point canonical Link header to /compare/${slug}`);
    assert.match(out.body, /^#\s+\S+/m, `${slug} Markdown body must contain an H1 heading`);
  }

  const meetupMd = await invoke('smarter-poker-vs-meetup');
  assert.ok(meetupMd.body.includes('https://smarter.poker/start/home-game'));

  const commanderMd = await invoke('club-commander-vs-pokeratlas');
  assert.ok(commanderMd.body.includes('https://smarter.poker/start/poker-club'));
  assert.ok(commanderMd.body.includes('PokerAtlas TableCaptain'));
});
