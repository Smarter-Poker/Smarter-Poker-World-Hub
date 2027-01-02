import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';

import {
  ALLOWED_LANGUAGES,
  ALLOWED_VERTICALS,
  VERTICAL_CONFIG,
  assignAndBalanceMultiTableSeats,
  buildCharityEventJsonLd,
  buildClubArenaRescueUrl,
  buildGroupChatInviteLinks,
  buildGrowthToolJsonLd,
  buildPoweredByOrganizerUrl,
  buildPrebuiltAssetPath,
  buildViralUnlockRewardPack,
  calculateBarLeaguePlan,
  calculateCharityPlan,
  calculateHomeGamePlan,
  calculateLeaguePoints,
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
  resolveGrowthAttributionUtms,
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
  renderSingleStateCharityGuideMarkdown,
  renderStateCharityGuidesMarkdown,
} from '../src/lib/growth/stateCharityGuides.mjs';
import { buildQrMatrix, renderQrSvgString } from '../src/lib/growth/qrSvg.mjs';
import { VENUE_SEARCH } from '../src/lib/requestPace/pacedRouteBudget.mjs';
import { auditMigration } from '../scripts/ci/check-explicit-table-access.mjs';

const REPO_ROOT = process.cwd();

const outreachIdentityDeps = await import('../src/lib/growth/outreachIdentity.mjs');
const resendAccountDeps = await import('../src/lib/email/resendAccount.mjs');

test('pokerLeadEngine: supports all 8 acquisition verticals and tri-lingual hooks', () => {
  assert.equal(ALLOWED_VERTICALS.length, 8);
  for (const key of ALLOWED_VERTICALS) {
    const cfg = VERTICAL_CONFIG[key];
    assert.ok(cfg, `Missing config for ${key}`);
    assert.ok(cfg.keyword.length >= 3);
    assert.ok(cfg.startPath.startsWith('/start/'));
    assert.ok(cfg.queriesEn.length >= 2);
    assert.ok(cfg.queriesEs.length >= 2);
    assert.ok(cfg.queriesPt.length >= 2);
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
    'src/lib/growth/blindClockAudio.mjs',
  ];
  assert.equal(isoModules.length, 4);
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
  assert.equal(rescue, '/hub/club-arena?rescue=1&table=HG-88K9P2&format=plo4&players=4&horses=1&auto=1');
  const rescueTitled = buildClubArenaRescueUrl({ tableCode: 'BL-ATX-01', gameFormat: 'PLO5', playersConfirmed: 24, fillWithAiHorses: true, title: 'Austin Thursday League' });
  assert.match(rescueTitled, /auto=1/);
  assert.match(rescueTitled, /players=24/);
  assert.match(rescueTitled, /title=Austin\+Thursday\+League|title=Austin%20Thursday%20League/);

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

test('Phase 3 migration 20261229022638_poker_growth_lead_engine_phase3.sql enforces RLS, service_role boundary, and installed lineage receipt', () => {
  const rel = 'supabase/migrations/20261229022638_poker_growth_lead_engine_phase3.sql';
  const migPath = join(REPO_ROOT, rel);
  assert.equal(existsSync(migPath), true);
  const raw = readFileSync(migPath, 'utf8');
  const issues = auditMigration(raw);
  assert.deepEqual(issues, []);
  assert.ok(raw.includes('growth_league_standings'));
  assert.ok(raw.includes('growth_table_push_subscriptions'));
  assert.ok(raw.includes('fn_growth_upsert_league_standing'));
  assert.equal(/CREATE\s+OR\s+REPLACE\s+FUNCTION/i.test(raw), false, 'brand-new function must use plain CREATE FUNCTION');

  const sha = createHash('sha256').update(raw, 'utf8').digest('hex');
  const lineage = JSON.parse(readFileSync(join(REPO_ROOT, 'supabase/history/installed-after-baseline.json'), 'utf8'));
  const entries = Array.isArray(lineage) ? lineage : lineage.migrations || lineage.installed || Object.values(lineage).find(Array.isArray) || [];
  const rec = entries.find((e) => e.path === rel);
  assert.ok(rec, `${rel} must be recorded in supabase/history/installed-after-baseline.json`);
  assert.equal(rec.installedVersion, '20261229022638');
  assert.equal(rec.sha256, sha);
});

test('Phase 3 bar_leagues 7th vertical, multi-table seat balancer & table-break solver, league points, firstTouch UTM fallback, and 51-state Markdown', () => {
  assert.deepEqual(matchCommentKeyword('Send BAR league kit'), { keyword: 'BAR', vertical: 'bar_leagues' });
  assert.deepEqual(matchCommentKeyword('PUB poker info'), { keyword: 'PUB', vertical: 'bar_leagues' });
  assert.match(generateTableCode('bar_leagues'), /^BL-[A-Z0-9]{6}$/);

  const barPlan = calculateBarLeaguePlan({
    venuesCount: 2,
    nightsPerWeek: 2,
    avgPlayersPerNight: 32,
    seasonWeeks: 10,
    nightlyBarGiftCard: 75,
    championshipPrizePool: 1000,
    avgPatronSpendUsd: 30,
  });
  assert.equal(barPlan.tablesPerNight, 4);
  assert.equal(barPlan.totalGamesInSeason, 40);
  assert.equal(barPlan.totalPlayerCheckIns, 1280);
  assert.equal(barPlan.estimatedNightlyBarSales, 960);
  assert.equal(barPlan.estimatedSeasonBarRevenue, 38400);
  assert.equal(barPlan.totalSeasonPrizeCost, 4000);
  assert.equal(barPlan.targetDurationHours, 2.5);

  const pts = calculateLeaguePoints({ finishPlace: 1, totalEntrants: 38, bountiesWon: 3 });
  assert.equal(pts.placementPoints, 125);
  assert.equal(pts.bountyPoints, 15);
  assert.equal(pts.totalPoints, 150);

  // Walk-in door check-in balances across tables within +-1 player
  let state = { assignments: [] };
  for (let i = 1; i <= 11; i += 1) {
    state = assignAndBalanceMultiTableSeats({
      existingAssignments: state.assignments,
      newPlayer: { playerKey: `p${i}`, displayName: `Player ${i}` },
      maxPerTable: 6,
    });
  }
  assert.equal(state.activeTablesCount, 2);
  assert.equal(state.totalSeated, 11);
  assert.ok(Math.abs(state.tables[0].seats.length - state.tables[1].seats.length) <= 1);

  // Busting 5 players drops 11 -> 6, breaking Table 2 into a single full 6-handed Table 1!
  const broken = assignAndBalanceMultiTableSeats({
    existingAssignments: state.assignments,
    bustedPlayerKeys: ['p1', 'p2', 'p3', 'p4', 'p5'],
    maxPerTable: 6,
  });
  assert.equal(broken.totalSeated, 6);
  assert.equal(broken.activeTablesCount, 1);
  assert.deepEqual(broken.brokenTables, [2]);
  assert.ok(broken.moves.some((m) => m.reason === 'table_break'));

  // 90-day firstTouch UTM fallback when child navigation drops query params
  const utms = resolveGrowthAttributionUtms({
    query: {},
    firstTouch: {
      acquisition_utm_source: 'instagram',
      acquisition_utm_medium: 'social',
      acquisition_utm_campaign: 'reel_clock_01',
    },
  });
  assert.equal(utms.utmSource, 'instagram');
  assert.equal(utms.utmMedium, 'social');
  assert.equal(utms.utmCampaign, 'reel_clock_01');

  const poweredBy = buildPoweredByOrganizerUrl({ surface: 'table_tent', vertical: 'charities', code: 'CH-123456' });
  assert.ok(poweredBy.includes('utm_source=powered_by'));
  assert.ok(poweredBy.includes('utm_medium=table_tent'));
  assert.ok(poweredBy.includes('utm_content=CH-123456'));

  const rewardPack = buildViralUnlockRewardPack({ tableCode: 'HG-778899', hostName: 'Friday Crew', gameFormat: 'PLO4' });
  assert.ok(rewardPack.tdaHouseRules.length >= 6);
  assert.ok(rewardPack.ecosystemLinks.bankrollPrefillUrl.includes('code=HG-778899'));

  // Verify all 51 individual state charity poker Markdown twins
  for (const g of STATE_CHARITY_GUIDES) {
    const singleMd = renderSingleStateCharityGuideMarkdown(g.slug);
    assert.ok(singleMd && singleMd.includes(`https://smarter.poker/guides/charity-poker-by-state/${g.slug}`));
    assert.ok(singleMd.includes(g.agencyUrl));
  }
});

test('Phase 3 end-to-end hardening: 84 MCP tools, SSR unfurling, Markdown noindex+canonical headers, auth conversion hook, Resend suppression schema, 5m receipt cooldown, and firstTouch UTM fallback', async () => {
  // 1. 84+ MCP tools live execution + per-state guide URL
  const { handleMcpRpc, MCP_TOOLS } = await import('../src/lib/mcp/mcpServer.mjs');
  const { MCP_TOOLS_COUNT } = await import('../src/lib/mcp/mcpToolCount.mjs');
  assert.equal(MCP_TOOLS_COUNT, 91);
  assert.equal(MCP_TOOLS.length, 91);

  const rebRpc = await handleMcpRpc({
    jsonrpc: '2.0',
    id: 301,
    method: 'tools/call',
    params: {
      name: 'rebalance_multi_table_poker_seats',
      arguments: {
        max_per_table: 6,
        existing_assignments: [
          { playerKey: 'a1', displayName: 'A1', tableNumber: 1, seatNumber: 1 },
          { playerKey: 'a2', displayName: 'A2', tableNumber: 1, seatNumber: 2 },
          { playerKey: 'a3', displayName: 'A3', tableNumber: 1, seatNumber: 3 },
          { playerKey: 'b1', displayName: 'B1', tableNumber: 2, seatNumber: 1 },
          { playerKey: 'b2', displayName: 'B2', tableNumber: 2, seatNumber: 2 },
          { playerKey: 'b3', displayName: 'B3', tableNumber: 2, seatNumber: 3 },
          { playerKey: 'b4', displayName: 'B4', tableNumber: 2, seatNumber: 4 },
        ],
        busted_player_keys: ['b4'],
      },
    },
  });
  const rebPayload = JSON.parse(rebRpc.result.content[0].text);
  assert.equal(rebPayload.activeTablesCount, 1);
  assert.deepEqual(rebPayload.brokenTables, [2]);

  const barRpc = await handleMcpRpc({
    jsonrpc: '2.0',
    id: 302,
    method: 'tools/call',
    params: {
      name: 'plan_bar_poker_league_season',
      arguments: { venues_count: 1, nights_per_week: 2, avg_players_per_night: 27, season_weeks: 8 },
    },
  });
  const barPayload = JSON.parse(barRpc.result.content[0].text);
  assert.equal(barPayload.tablesPerNight, 3);
  assert.ok(JSON.stringify(barPayload).includes('/start/bar-league'));

  const stateRpc = await handleMcpRpc({
    jsonrpc: '2.0',
    id: 303,
    method: 'tools/call',
    params: { name: 'get_charity_poker_state_guide', arguments: { state: 'michigan' } },
  });
  const statePayload = JSON.parse(stateRpc.result.content[0].text);
  assert.equal(statePayload.canonical_url, 'https://smarter.poker/guides/charity-poker-by-state/michigan');

  // 2. /start/bar-league bypasses redditStart edge middleware & all 7 /start/* funnels use firstTouchMetadata fallback
  const { isStartDocumentPath } = await import('../src/lib/redditStart/paths.mjs');
  assert.equal(isStartDocumentPath('/start/bar-league'), false);
  assert.equal(existsSync(join(REPO_ROOT, 'pages/start/index.js')), false, 'dead shadowed pages/start/index.js must remain removed');
  const startVerticalFiles = [
    'src/components/growth/clients/HomeGameStartClient.jsx',
    'pages/start/poker-club.js',
    'src/components/growth/clients/CharityPokerStartClient.jsx',
    'src/components/growth/clients/PlayOnlineStartClient.jsx',
    'src/components/growth/clients/CasinoVendorStartClient.jsx',
    'src/components/growth/clients/CampusLeagueStartClient.jsx',
    'src/components/growth/clients/BarLeagueStartClient.jsx',
  ];
  assert.equal(startVerticalFiles.length, 7);
  for (const rel of startVerticalFiles) {
    const src = readFileSync(join(REPO_ROOT, rel), 'utf8');
    assert.ok(src.includes('firstTouchMetadata'), `${rel} must use 90-day firstTouchMetadata fallback`);
    assert.ok(src.includes('resolveGrowthAttributionUtms'), `${rel} must resolve UTMs via resolveGrowthAttributionUtms`);
  }

  // 2b. Server webpack V8 heap guard: heavy interactive growth pages stay thin SSR shells with ssr: false client chunks
  const ssrShellPages = [
    'pages/admin/growth-leads.js',
    'pages/tv/[code].js',
    'pages/table-tent/[code].js',
    'pages/table-scan/[code].js',
    'pages/charity/[slug].js',
    'pages/start/home-game.js',
    'pages/start/charity-poker.js',
    'pages/start/play-online.js',
    'pages/start/bar-league.js',
    'pages/start/casino-vendor.js',
    'pages/start/campus-league.js',
  ];
  assert.equal(ssrShellPages.length, 11);
  for (const rel of ssrShellPages) {
    const src = readFileSync(join(REPO_ROOT, rel), 'utf8');
    assert.ok(src.includes('ssr: false'), `${rel} must isolate heavy interactive UI behind next/dynamic ssr: false`);
    assert.ok(src.split('\n').length <= 320, `${rel} SSR shell must stay <= 320 lines to protect the 4,096 MB server webpack V8 heap`);
  }

  // 3. True SSR unfurling (getServerSideProps) on /charity/[slug] & /table-scan/[code], plus new /tv/[code] and /league/[code]
  const charitySsrSrc = readFileSync(join(REPO_ROOT, 'pages/charity/[slug].js'), 'utf8');
  assert.ok(charitySsrSrc.includes('export async function getServerSideProps'), 'pages/charity/[slug].js must export getServerSideProps');
  assert.ok(charitySsrSrc.includes('notFound: true'), 'pages/charity/[slug].js must return true HTTP 404 for unknown slugs');

  const scanSsrSrc = readFileSync(join(REPO_ROOT, 'pages/table-scan/[code].js'), 'utf8');
  const scanClientSrc = readFileSync(join(REPO_ROOT, 'src/components/growth/clients/TableScanClient.jsx'), 'utf8');
  assert.ok(scanSsrSrc.includes('export async function getServerSideProps'), 'pages/table-scan/[code].js must export getServerSideProps');
  assert.ok(scanSsrSrc.includes('/api/og/table-invite'), 'pages/table-scan/[code].js must emit dynamic table-invite OG image');
  assert.ok(scanClientSrc.includes('solveChop'), 'TableScanClient.jsx must wire Final-Table ICM/Chip-Chop drawer');

  assert.equal(existsSync(join(REPO_ROOT, 'pages/tv/[code].js')), true);
  assert.equal(existsSync(join(REPO_ROOT, 'pages/league/[code].js')), true);
  assert.equal(existsSync(join(REPO_ROOT, 'pages/guides/charity-poker-by-state/[state].js')), true);

  // 4. Markdown twins enforce X-Robots-Tag: noindex, follow + canonical Link header & zero banned #fbbf24 amber colors
  const mdTwinPages = [
    'pages/guides/charity-poker-by-state.js',
    'pages/guides/charity-poker-by-state/[state].js',
    'pages/templates/charity-poker-blind-structure.js',
  ];
  assert.equal(mdTwinPages.length, 3);
  for (const rel of mdTwinPages) {
    const src = readFileSync(join(REPO_ROOT, rel), 'utf8');
    assert.ok(src.includes('noindex, follow'), `${rel} Markdown twin must set X-Robots-Tag: noindex, follow`);
    assert.ok(src.includes('rel="canonical"'), `${rel} Markdown twin must set canonical Link header`);
    assert.equal(/#fbbf24|#f59e0b/i.test(src), false, `${rel} must not use banned yellow/amber colors`);
  }

  // 5. Auth conversion hook, Resend suppression schema guard, 5-min receipt cooldown, and lifecycle cron multiplexing
  const ensureProfileSrc = readFileSync(join(REPO_ROOT, 'pages/api/auth/ensure-profile.js'), 'utf8');
  assert.ok(ensureProfileSrc.includes('fn_growth_link_user_conversion'), 'ensure-profile.js must auto-link growth lead conversions');

  const resendSrc = readFileSync(join(REPO_ROOT, 'pages/api/webhooks/resend.js'), 'utf8');
  assert.ok(resendSrc.includes('growth_suppressions'), 'resend.js must mirror bounces/complaints to growth_suppressions');
  assert.ok(resendSrc.includes('suppression_type,normalized_value'), 'resend.js must target actual suppression_type,normalized_value constraint');

  const receiptSrc = readFileSync(join(REPO_ROOT, 'src/lib/growth/growthReceiptDelivery.server.mjs'), 'utf8');
  assert.ok(receiptSrc.includes('cooldown_active'), 'growthReceiptDelivery must enforce per-lead 5-minute cooldown');

  const lifecycleSrc = readFileSync(join(REPO_ROOT, 'src/lib/growth/growthEventLifecycle.server.mjs'), 'utf8');
  assert.ok(lifecycleSrc.includes("../email/postalAddress.mjs"), 'growthEventLifecycle must import canonical POSTAL_ADDRESS');
  assert.ok(lifecycleSrc.includes('inSendHours(null, refDate)'), 'growthEventLifecycle must pass (null, refDate) to inSendHours');
  const { runGrowthEventLifecycle } = await import('../src/lib/growth/growthEventLifecycle.server.mjs');
  const emptyChain = {
    select() { return this; },
    gte() { return this; },
    lte() { return this; },
    eq() { return this; },
    is() { return this; },
    order() { return this; },
    limit() { return Promise.resolve({ data: [], error: null }); },
  };
  const heldNight = await runGrowthEventLifecycle({ from: () => emptyChain }, { dryRun: false, now: new Date('2026-12-26T08:17:00Z') });
  assert.equal(heldNight.ok, true);
  assert.equal(heldNight.heldQuietHours, true);
  const allowedNoon = await runGrowthEventLifecycle({ from: () => emptyChain }, { dryRun: false, now: new Date('2026-12-26T18:00:00Z') });
  assert.equal(allowedNoon.ok, true);
  assert.equal(Boolean(allowedNoon.heldQuietHours), false);
  const remindersCronSrc = readFileSync(join(REPO_ROOT, 'pages/api/cron/live-reminders.js'), 'utf8');
  assert.ok(remindersCronSrc.includes('growth-events') && remindersCronSrc.includes('growth-event-reminders'));
});

test('Phase 4 creators vertical, B2B domain scoring, governance-safe drafts, VIP vCard, HMAC triage tokens, whale alerts, and zero-empty-spam harvester', async () => {
  const engine = await import('../src/lib/growth/pokerLeadEngine.mjs');
  const tokens = await import('../src/lib/growth/pokerLeadTokens.server.mjs');
  const lifecycle = await import('../src/lib/growth/growthEventLifecycle.server.mjs');

  assert.ok(engine.ALLOWED_VERTICALS.includes('creators'));
  assert.ok(engine.ALLOWED_PLATFORMS.includes('linkedin'));
  assert.ok(engine.ALLOWED_PLATFORMS.includes('x'));
  assert.deepEqual(engine.matchCommentKeyword('Send CREATOR freeroll kit'), { keyword: 'CREATOR', vertical: 'creators' });
  assert.deepEqual(engine.matchCommentKeyword('TWITCH viewer game'), { keyword: 'TWITCH', vertical: 'creators' });
  assert.match(engine.generateTableCode('creators'), /^CR-[A-Z0-9]{6}$/);
  assert.match(engine.generateCreatorCode(), /^CREATOR-[A-Z0-9]{6}$/);

  const freemailHome = engine.classifyB2BDomainAndScore({
    email: 'player@gmail.com',
    vertical: 'home_games',
    roleType: 'player',
    stepCompleted: 1,
  });
  assert.equal(freemailHome.b2bDomainTier, 'freemail');
  assert.equal(freemailHome.isWhaleAlertEligible, false);

  const nonprofit = engine.classifyB2BDomainAndScore({
    email: 'events@austinrotary.org',
    vertical: 'home_games',
    roleType: 'charity_organizer',
    expectedPlayers: 65,
    stepCompleted: 2,
  });
  assert.equal(nonprofit.b2bDomainTier, 'nonprofit_org');
  assert.equal(nonprofit.isWhaleAlertEligible, true);
  assert.ok(nonprofit.whaleScore >= 85);

  const edu = engine.classifyB2BDomainAndScore({ email: 'poker@utexas.edu', vertical: 'college_corporate' });
  assert.equal(edu.b2bDomainTier, 'education_edu');
  assert.equal(edu.isWhaleAlertEligible, true);

  const gov = engine.classifyB2BDomainAndScore({ email: 'mwr@usmc.mil', vertical: 'home_games' });
  assert.equal(gov.b2bDomainTier, 'government_gov');
  assert.equal(gov.isWhaleAlertEligible, true);

  const corp = engine.classifyB2BDomainAndScore({ email: 'gm@texascardhouse.com', vertical: 'poker_clubs' });
  assert.equal(corp.b2bDomainTier, 'corporate_custom');
  assert.equal(corp.isWhaleAlertEligible, true);

  const draft = engine.buildGovernanceSafeSocialDraft({
    vertical: 'charities',
    quote_problem: ['keep charity poker tournament under 3 hours — without chaos'],
    city: 'Chicago',
    ref_code: 'lf_1234567890',
  });
  assert.ok(draft.startsWith('Full Disclosure: I Work With Smarter.Poker.'));
  assert.doesNotMatch(draft, /[\u2013\u2014]/);

  const vcard = engine.buildTableVipVcard({
    tableCode: 'HG-88K9P2',
    eventTitle: 'Friday Holdem Night',
    smsPhone: '+15125550199',
    scanUrl: 'https://smarter.poker/table-scan/HG-88K9P2',
  });
  assert.ok(vcard.startsWith('BEGIN:VCARD\r\nVERSION:3.0\r\n'));
  assert.ok(vcard.endsWith('END:VCARD\r\n'));
  assert.ok(vcard.includes('JOIN HG-88K9P2'));
  assert.ok(vcard.includes('TEL;TYPE=CELL,VOICE,PREF:+15125550199'));

  for (const action of ['contacted', 'vip_starred', 'snooze_7d', 'suppressed']) {
    const tok = tokens.issueOwnerLeadTriageToken({
      leadTable: 'captured',
      leadId: '11111111-1111-4111-8111-111111111111',
      action,
    });
    assert.ok(tok);
    const verified = tokens.verifyOwnerLeadTriageToken(tok);
    assert.equal(verified?.leadTable, 'captured');
    assert.equal(verified?.action, action);
    assert.equal(tokens.verifyOwnerLeadTriageToken(`${tok}x`), null);
  }
  const expiredTok = tokens.issueOwnerLeadTriageToken({
    leadTable: 'social',
    leadId: '22222222-2222-4222-8222-222222222222',
    action: 'contacted',
    ttlMs: 1,
  });
  await new Promise((r) => setTimeout(r, 5));
  assert.equal(tokens.verifyOwnerLeadTriageToken(expiredTok), null);

  // Atomic owner whale alert lock prevents duplicate sends
  const memLead = {
    id: '33333333-3333-4333-8333-333333333333',
    table_code: 'PC-ABC123',
    vertical: 'poker_clubs',
    role_type: 'club_manager',
    organization_name: 'Lone Star Card Club',
    email: 'owner@lonestarcardclub.com',
    phone_e164: '+15125550122',
    city: 'Austin',
    state: 'TX',
    tool_config: { whaleScore: 96, b2bDomainTier: 'corporate_custom' },
  };
  let bellCalls = 0;
  const mockSb = {
    from(table) {
      const state = { patch: null, nullJsonKey: null };
      const q = {
        select() { return q; },
        eq() { return q; },
        neq() { return q; },
        gte() { return q; },
        in() { return q; },
        or() { return q; },
        order() { return q; },
        contains() { return q; },
        is(col) {
          const m = /^tool_config->>(.+)$/.exec(col);
          if (m) state.nullJsonKey = m[1];
          return q;
        },
        update(patch) { state.patch = patch; return q; },
        limit() { return Promise.resolve({ data: [], error: null }); },
        maybeSingle() {
          if (table === 'profiles') return Promise.resolve({ data: { email: null, phone: null }, error: null });
          if (table === 'growth_captured_leads') return Promise.resolve({ data: memLead, error: null });
          return Promise.resolve({ data: null, error: null });
        },
        then(done) {
          if (table === 'growth_captured_leads' && state.patch) {
            if (state.nullJsonKey && memLead.tool_config?.[state.nullJsonKey]) {
              return Promise.resolve({ data: [], error: null }).then(done);
            }
            Object.assign(memLead, state.patch);
            return Promise.resolve({ data: [{ id: memLead.id }], error: null }).then(done);
          }
          return Promise.resolve({ data: [], error: null }).then(done);
        },
      };
      return q;
    },
  };

  const firstAlert = await lifecycle.sendInstantOwnerWhaleAlert(mockSb, memLead, {
    reason: 'new_whale_capture',
    referenceDate: new Date('2026-12-26T18:00:00Z'),
    notifyFn: async () => { bellCalls += 1; return { ok: true }; },
    fetchImpl: async () => ({ ok: true, status: 200, json: async () => ({}) }),
  });
  assert.equal(firstAlert.ok, true);
  assert.equal(firstAlert.alerted, true);
  assert.equal(bellCalls, 1);

  const secondAlert = await lifecycle.sendInstantOwnerWhaleAlert(mockSb, memLead, {
    reason: 'new_whale_capture',
    referenceDate: new Date('2026-12-26T18:01:00Z'),
    notifyFn: async () => { bellCalls += 1; return { ok: true }; },
  });
  assert.equal(secondAlert.alerted, false);
  assert.equal(bellCalls, 1);

  // Zero-empty-spam hourly harvester
  const quietHarvester = await lifecycle.runHourlyPublicLeadHarvesterAndDigest(mockSb, {
    referenceDate: new Date('2026-12-26T18:00:00Z'),
    fetchImpl: async () => ({ ok: true, json: async () => ({ data: { children: [] }, feed: { entry: [] } }) }),
    notifyFn: async () => { throw new Error('must not notify when 0 undigested leads'); },
  });
  assert.equal(quietHarvester.ok, true);
  assert.equal(quietHarvester.digestSent, false);
  assert.equal(quietHarvester.reason, 'zero_new_leads');

  // Verify ?format=vcf on /api/calendar/charity-event.ics
  const vm = await import('node:vm');
  if (typeof vm.SourceTextModule === 'function') {
    const { createRouteContext, loadModule, response } = await import('./helpers/api-route-vm.mjs');
    const icsRoute = await loadModule(
      'pages/api/calendar/charity-event.ics.js',
      {
        apiSupabase: { getServiceSupabase: () => null },
        apiRateLimit: { applyRateLimit: () => true, LIMITS: { read: {}, write: {} } },
        apiErrorHandler: { reportApiError() {} },
        pokerLeadEngine: engine,
      },
      createRouteContext()
    );
    const vcfRes = response();
    await icsRoute.namespace.default(
      { method: 'GET', query: { format: 'vcf', code: 'CR-778899', title: 'Creator Viewer Freeroll' }, headers: {} },
      vcfRes
    );
    assert.equal(vcfRes.statusCode, 200);
    assert.ok(String(vcfRes.rawBody || vcfRes.body || '').includes('BEGIN:VCARD'));
    assert.ok(String(vcfRes.rawBody || vcfRes.body || '').includes('JOIN CR-778899'));
  }
});

test('Phase 4 hardening: SSR page shells stay thin (ssr: false), .vercelignore retains build:vercel fs-read targets, and SEO/directory inputs pass UX & claim gates', () => {
  for (const rel of ['pages/start/creator.js', 'pages/charity/index.js', 'pages/start/poker-club.js']) {
    const src = readFileSync(join(REPO_ROOT, rel), 'utf8');
    assert.ok(src.split('\n').length <= 240, `${rel} must remain a thin <= 240-line SSR shell`);
    assert.match(src, /ssr:\s*false/, `${rel} must load interactive UI behind ssr: false`);
  }

  const vercelIgnoreSrc = readFileSync(join(REPO_ROOT, '.vercelignore'), 'utf8');
  assert.match(vercelIgnoreSrc, /!\/scripts\/openclaw-cron-dispatcher\.py/);
  assert.match(vercelIgnoreSrc, /!\/scripts\/ingest_god_mode\.py/);
  assert.match(vercelIgnoreSrc, /!\/scripts\/verify-database\.py/);
  for (const forbiddenDirExclusion of [
    '/scripts/render-marketplace/',
    '/scripts/preflop-deep/',
    '/scripts/harness/',
    '/scripts/solver/',
    '/scripts/qa/',
  ]) {
    assert.ok(
      !vercelIgnoreSrc.split('\n').some((l) => l.trim() === forbiddenDirExclusion),
      `.vercelignore must not exclude ${forbiddenDirExclusion} read by build:vercel tests`
    );
  }

  const bridgeSrc = readFileSync(join(REPO_ROOT, 'src/components/growth/GrowthContextualSeoBridge.jsx'), 'utf8');
  assert.doesNotMatch(bridgeSrc, /100%\s+Free/i);
  assert.doesNotMatch(bridgeSrc, /style=\{\{/);
  const bridgeCssSrc = readFileSync(join(REPO_ROOT, 'src/components/growth/GrowthContextualSeoBridge.module.css'), 'utf8');
  assert.match(bridgeCssSrc, /grid-template-columns:\s*minmax\(0,\s*1fr\)/, 'GrowthContextualSeoBridge CSS grids must clamp min-content width at 320px');
  assert.match(bridgeCssSrc, /font-size:\s*16px/, 'GrowthContextualSeoBridge input must stay 16px to prevent iOS zoom');

  const dirSrc = readFileSync(join(REPO_ROOT, 'src/components/growth/clients/CharityDirectoryClient.jsx'), 'utf8');
  assert.match(dirSrc, /autoComplete="off"/);
  assert.match(dirSrc, /spellCheck=\{false\}/);
  assert.match(dirSrc, /e\.key\s*===\s*'Escape'/);
});

test('Phase 5 & Forensic Root-Cause Hardening: 11 Markdown twins, 86th MCP tool, /embed/league-standings, seat rebuy/bounty queue, host_pin_hash redaction, TDZ/contrast/input/title guards, Step-2 tool_config preservation, and CRM CSV/duplicate merge', async () => {
  const engine = await import('../src/lib/growth/pokerLeadEngine.mjs');
  const tokens = await import('../src/lib/growth/pokerLeadTokens.server.mjs');
  const { handleMcpRpc, MCP_TOOLS } = await import('../src/lib/mcp/mcpServer.mjs');
  const { MCP_TOOLS_COUNT } = await import('../src/lib/mcp/mcpToolCount.mjs');

  // 1. 86th MCP tool live execution & embed iframe parity
  assert.equal(MCP_TOOLS_COUNT, 91);
  assert.equal(MCP_TOOLS.length, 91);
  const leagueMcpRes = await handleMcpRpc({
    jsonrpc: '2.0',
    id: 501,
    method: 'tools/call',
    params: {
      name: 'get_poker_league_standings_and_embed_kit',
      arguments: { code: 'bl-season', entrants_sample: 28, bounties_sample: 3 },
    },
  });
  const leagueMcpPayload = JSON.parse(leagueMcpRes.result.content[0].text);
  assert.equal(leagueMcpPayload.code, 'BL-SEASON');
  assert.equal(leagueMcpPayload.urls.leaderboardUrl, 'https://smarter.poker/league/BL-SEASON');
  assert.equal(leagueMcpPayload.urls.markdownUrl, 'https://smarter.poker/league/BL-SEASON?format=md');
  assert.equal(leagueMcpPayload.urls.embedWidgetUrl, 'https://smarter.poker/embed/league-standings?code=BL-SEASON');
  assert.match(leagueMcpPayload.iframeEmbedHtml, /https:\/\/smarter\.poker\/embed\/league-standings\?code=BL-SEASON/);
  assert.equal(Array.isArray(leagueMcpPayload.pointsScalePreview), true);
  assert.equal(leagueMcpPayload.pointsScalePreview.length, 10);

  // 2. Isomorphic renderGrowthPageMarkdown across all 11 pageKeys & EN/ES/PT
  const allMdPageKeys = [
    'hub',
    'home_games',
    'poker_clubs',
    'charities',
    'online_players',
    'casino_vendors',
    'college_corporate',
    'bar_leagues',
    'creators',
    'charity_directory',
    'league_standings',
  ];
  assert.equal(allMdPageKeys.length, 11);
  for (const pageKey of allMdPageKeys) {
    const md = engine.renderGrowthPageMarkdown({
      pageKey,
      lang: 'en',
      leagueCode: 'BL-SEASON',
      leagueTitle: 'Austin Pub Season 1',
      standings: [{ display_name: 'Alice Ace', season_points: 185, wins_count: 2, podiums_count: 3, bounties_won: 4, games_played: 4 }],
      events: [{ slug: 'austin-gala', event_title: 'Austin Charity Gala', organization_name: 'Rotary', city: 'Austin', state: 'TX', suggested_buyin_dollars: 100 }],
    });
    assert.ok(typeof md === 'string' && md.length > 200, `Markdown twin for ${pageKey} must be non-trivial`);
    assert.doesNotMatch(md, /[\u2013\u2014]/, `Markdown twin for ${pageKey} must contain zero em/en dashes`);
    assert.doesNotMatch(md, /100%\s+Free/i, `Markdown twin for ${pageKey} must use No-Cost terminology`);
  }
  const esHubMd = engine.renderGrowthPageMarkdown({ pageKey: 'hub', lang: 'es' });
  const ptHubMd = engine.renderGrowthPageMarkdown({ pageKey: 'hub', lang: 'pt' });
  assert.ok(esHubMd.includes('https://smarter.poker/start/hub'));
  assert.ok(ptHubMd.includes('https://smarter.poker/start/hub'));

  // 3. All 11 new Markdown-twin SSR pages enforce Content-Type: text/markdown, X-Robots-Tag: noindex, follow, canonical Link, and Vary: Accept
  const phase5MdPages = [
    'pages/start/hub.js',
    'pages/start/home-game.js',
    'pages/start/poker-club.js',
    'pages/start/charity-poker.js',
    'pages/start/play-online.js',
    'pages/start/casino-vendor.js',
    'pages/start/campus-league.js',
    'pages/start/bar-league.js',
    'pages/start/creator.js',
    'pages/charity/index.js',
    'pages/league/[code].js',
  ];
  assert.equal(phase5MdPages.length, 11);
  for (const rel of phase5MdPages) {
    const src = readFileSync(join(REPO_ROOT, rel), 'utf8');
    assert.match(src, /text\/markdown;\s*charset=utf-8/, `${rel} must serve text/markdown; charset=utf-8`);
    assert.match(src, /noindex,\s*follow/, `${rel} Markdown twin must set X-Robots-Tag: noindex, follow`);
    assert.match(src, /rel="canonical"/, `${rel} Markdown twin must emit RFC 8288 canonical Link header`);
    assert.match(src, /Vary['"],\s*['"]Accept/, `${rel} must set Vary: Accept`);
  }

  // 4. Thin SSR shells (<= 220 lines) + ssr: false client isolation across newly extracted & created pages
  for (const rel of [
    'pages/start/hub.js',
    'pages/league/[code].js',
    'pages/tv/[code].js',
    'pages/embed/home-game-clock.js',
    'pages/embed/charity-calculator.js',
    'pages/embed/league-standings.js',
  ]) {
    const src = readFileSync(join(REPO_ROOT, rel), 'utf8');
    assert.ok(src.split('\n').length <= 220, `${rel} must remain a thin <= 220-line SSR shell`);
    assert.match(src, /ssr:\s*false/, `${rel} must load heavy interactive client chunk via ssr: false`);
    assert.match(src, /<title>[^{}<]{10,55}<\/title>/, `${rel} must have a static literal <title> <= 55 chars`);
  }

  // 5. Forensic Root-Cause Guards (#32 TDZ in AdminGrowthLeadsClient, #40/#41 banned colors & contrast, #42 static titles, #43 search inputs)
  const adminClientSrc = readFileSync(join(REPO_ROOT, 'src/components/growth/clients/AdminGrowthLeadsClient.jsx'), 'utf8');
  const filteredLeadsIdx = adminClientSrc.indexOf('const filteredLeads');
  const approvalDraftLeadsIdx = adminClientSrc.indexOf('const approvalDraftLeads');
  assert.ok(filteredLeadsIdx > 0 && approvalDraftLeadsIdx > filteredLeadsIdx, 'filteredLeads must be initialized before approvalDraftLeads to prevent TDZ ReferenceError');
  assert.doesNotMatch(adminClientSrc, /#0284c7|#0369a1/i, 'AdminGrowthLeadsClient must not use < 4.5:1 #0284c7/#0369a1 with white text');
  assert.match(adminClientSrc, /export=captured_csv/, 'AdminGrowthLeadsClient must wire Export Captured Leads CSV');
  assert.match(adminClientSrc, /coalesce_duplicate_leads/, 'AdminGrowthLeadsClient must wire duplicate contact coalescing');
  assert.match(adminClientSrc, /wa\.me\//, 'AdminGrowthLeadsClient must wire 1-tap WhatsApp founder outreach');

  for (const ogRel of ['pages/api/og/charity-event.js', 'pages/api/og/podium-card.js', 'pages/api/og/table-invite.js']) {
    const ogSrc = readFileSync(join(REPO_ROOT, ogRel), 'utf8');
    assert.doesNotMatch(ogSrc, /#fbbf24|#f59e0b|#eab308|#a855f7|#ec4899/i, `${ogRel} must strictly honor #SMARTERDESIGN palette`);
  }
  assert.match(readFileSync(join(REPO_ROOT, 'pages/api/og/podium-card.js'), 'utf8'), /league/i);
  assert.match(readFileSync(join(REPO_ROOT, 'pages/api/og/table-invite.js'), 'utf8'), /league/i);

  for (const searchRel of [
    'pages/guides/charity-poker-by-state.js',
    'src/components/growth/clients/PokerClubStartClient.jsx',
    'src/components/growth/clients/EmbedLeagueStandingsClient.jsx',
  ]) {
    const sSrc = readFileSync(join(REPO_ROOT, searchRel), 'utf8');
    assert.match(sSrc, /type="search"/, `${searchRel} must use type="search"`);
    assert.match(sSrc, /autoComplete="off"/, `${searchRel} must set autoComplete="off"`);
    assert.match(sSrc, /spellCheck=\{false\}/, `${searchRel} must set spellCheck={false}`);
    assert.match(sSrc, /Escape/, `${searchRel} must support Escape-to-clear`);
  }

  // 6. All-8-vertical table-code prefix & keyword parity (#34, #38)
  for (const [codeSample, expectedVert] of [
    ['HG-123456', 'home_games'],
    ['PC-123456', 'poker_clubs'],
    ['CH-123456', 'charities'],
    ['OP-123456', 'online_players'],
    ['CV-123456', 'casino_vendors'],
    ['CC-123456', 'college_corporate'],
    ['BL-123456', 'bar_leagues'],
    ['CR-123456', 'creators'],
  ]) {
    assert.equal(engine.inferVerticalFromTableCode(codeSample), expectedVert);
  }
  assert.deepEqual(engine.matchCommentKeyword('RENTALS for corporate night'), { keyword: 'RENTALS', vertical: 'casino_vendors' });
  assert.deepEqual(engine.matchCommentKeyword('CRIADOR poker live'), { keyword: 'CRIADOR', vertical: 'creators' });
  assert.deepEqual(engine.matchCommentKeyword('ATLETICA poker'), { keyword: 'ATLETICA', vertical: 'college_corporate' });
  assert.equal(engine.toDbGrowthVertical('creators'), 'creators');
  assert.equal(engine.toDbGrowthRoleType('creator_partner', 'creators'), 'creator_partner');
  assert.equal(engine.toDbSocialPlatform('twitch'), 'twitch');
  assert.equal(engine.toDbSocialPlatform('kick'), 'kick');
  assert.equal(engine.toDbSocialPlatform('twitter'), 'x');

  // 7. VM Route E2E Proof: Seat-phone rebuy/bounty request + 60s dedupe + 403 unauthorized + Host PIN approval + host_pin_hash redaction on table-scan (#37, #44)
  const vm = await import('node:vm');
  if (typeof vm.SourceTextModule === 'function') {
    const { createRouteContext, loadModule, response } = await import('./helpers/api-route-vm.mjs');
    const lifecycle = await import('../src/lib/growth/growthEventLifecycle.server.mjs');
    const homeGameSolvers = await import('../src/lib/home-games/homeGameSolvers.mjs');

    const pinHash = tokens.hashHostPin('4829');
    const dbClock = {
      table_code: 'BL-E2ETST',
      vertical: 'bar_leagues',
      event_title: 'Tuesday Pub Poker',
      current_level: 2,
      remaining_seconds: 900,
      is_paused: false,
      players_remaining: 18,
      total_entrants: 20,
      max_seats: 27,
      rebuy_count: 1,
      blind_structure: [],
      payout_structure: [
        { place: 1, pct: 50 },
        {
          __clockMeta: true,
          host_pin_hash: pinHash,
          seat_requests: [],
          rebuy_count: 1,
          addon_count: 0,
          bounty_claims_approved: 0,
          player_bounties: {},
        },
      ],
    };
    const dbHostLead = {
      id: '99999999-9999-4999-8999-999999999999',
      table_code: 'BL-E2ETST',
      vertical: 'bar_leagues',
      display_name: 'Pub Director',
      organization_name: 'Downtown Taproom',
      max_seats: 27,
      created_at: new Date().toISOString(),
      tool_config: { hostPinHash: pinHash },
    };

    const mockClockSb = {
      from(tbl) {
        const state = { patch: null, headCount: false };
        const q = {
          select(_cols, opts) { if (opts?.head) state.headCount = true; return q; },
          eq() { return q; },
          in() { return q; },
          order() { return q; },
          limit() { return Promise.resolve({ data: [], error: null }); },
          update(patch) { state.patch = patch; return q; },
          upsert(row) { Object.assign(dbClock, row); return q; },
          maybeSingle() {
            if (tbl === 'growth_live_clocks') {
              if (state.patch) Object.assign(dbClock, state.patch);
              return Promise.resolve({ data: { ...dbClock }, error: null });
            }
            if (tbl === 'growth_captured_leads') {
              if (state.patch) Object.assign(dbHostLead, state.patch);
              return Promise.resolve({ data: { ...dbHostLead }, error: null });
            }
            return Promise.resolve({ data: null, error: null });
          },
          single() {
            return q.maybeSingle();
          },
          then(done) {
            if (state.headCount) return Promise.resolve({ count: 6, error: null }).then(done);
            if (tbl === 'growth_live_clocks' && state.patch) {
              Object.assign(dbClock, state.patch);
              return Promise.resolve({ data: [{ ...dbClock }], error: null }).then(done);
            }
            if (tbl === 'growth_captured_leads' && state.patch) {
              Object.assign(dbHostLead, state.patch);
              return Promise.resolve({ data: [{ ...dbHostLead }], error: null }).then(done);
            }
            return Promise.resolve({ data: [{ ...dbClock }], error: null }).then(done);
          },
        };
        return q;
      },
    };

    const clockSharedDeps = {
      apiSupabase: { getServiceSupabase: () => mockClockSb },
      apiRateLimit: { applyRateLimit: () => true, LIMITS: { read: {}, write: {} } },
      apiErrorHandler: { reportApiError() {} },
      pokerLeadEngine: engine,
      'pokerLeadTokens.server': tokens,
      outreachIdentity: outreachIdentityDeps,
      resendAccount: resendAccountDeps,
      'growthEventLifecycle.server': lifecycle,
      homeGameSolvers,
      'web-push': { vapidConfig: () => ({ publicKey: null }) },
      'push-endpoint': { validatePushEndpoint: () => true, validatePushKeys: () => true },
    };

    const clockSyncMod = await loadModule('pages/api/growth/clock-sync.js', clockSharedDeps, createRouteContext());

    // 7a. Checked-in player submits a Knockout Bounty claim
    const reqRes1 = response();
    await clockSyncMod.namespace.default(
      {
        method: 'POST',
        headers: {},
        query: {},
        body: {
          action: 'request_seat_action',
          code: 'BL-E2ETST',
          playerName: 'Sarah River',
          seatLabel: 'Table 1 - Seat 4',
          requestType: 'bounty_claim',
          targetPlayerName: 'Mike Villain',
        },
      },
      reqRes1
    );
    assert.equal(reqRes1.statusCode, 200);
    assert.equal(reqRes1.body.ok, true);
    assert.equal(reqRes1.body.pendingCount, 1);
    const createdReqId = reqRes1.body.request.id;
    assert.ok(createdReqId.startsWith('req_'));

    // 7b. Duplicate request within 60s deduplicates cleanly
    const reqResDup = response();
    await clockSyncMod.namespace.default(
      {
        method: 'POST',
        headers: {},
        query: {},
        body: {
          action: 'request_seat_action',
          code: 'BL-E2ETST',
          playerName: 'sarah river',
          requestType: 'bounty_claim',
        },
      },
      reqResDup
    );
    assert.equal(reqResDup.statusCode, 200);
    assert.equal(reqResDup.body.deduplicated, true);
    assert.equal(reqResDup.body.pendingCount, 1);

    // 7c. Wrong Host PIN is rejected with 403
    const unauthRes = response();
    await clockSyncMod.namespace.default(
      {
        method: 'POST',
        headers: {},
        query: {},
        body: {
          action: 'resolve_seat_action',
          code: 'BL-E2ETST',
          hostPin: '0000',
          requestId: createdReqId,
          resolution: 'approve',
        },
      },
      unauthRes
    );
    assert.equal(unauthRes.statusCode, 403);

    // 7d. Valid Host PIN approves bounty claim & increments playerBounties
    const approveRes = response();
    await clockSyncMod.namespace.default(
      {
        method: 'POST',
        headers: {},
        query: {},
        body: {
          action: 'resolve_seat_action',
          code: 'BL-E2ETST',
          hostPin: '4829',
          requestId: createdReqId,
          resolution: 'approve',
        },
      },
      approveRes
    );
    assert.equal(approveRes.statusCode, 200);
    assert.equal(approveRes.body.ok, true);
    assert.equal(approveRes.body.pendingCount, 0);
    assert.equal(approveRes.body.playerBounties['Sarah River'], 1);

    // 7e. Public GET /api/growth/table-scan strips __clockMeta and NEVER leaks host_pin_hash (#44)
    const tableScanMod = await loadModule(
      'pages/api/growth/table-scan.js',
      {
        ...clockSharedDeps,
        '../../../src/lib/growth/growthReceiptDelivery.server.mjs': await import('../src/lib/growth/growthReceiptDelivery.server.mjs'),
        '../../../src/lib/serverAuth.js': { getServerUserWithFallback: async () => ({ user: null }) },
      },
      createRouteContext()
    );
    const scanGetRes = response();
    await tableScanMod.namespace.default(
      { method: 'GET', headers: {}, query: { code: 'BL-E2ETST' } },
      scanGetRes
    );
    assert.equal(scanGetRes.statusCode, 200);
    const scanJsonStr = JSON.stringify(scanGetRes.body);
    assert.equal(scanJsonStr.includes('host_pin_hash'), false, 'table-scan GET must never leak host_pin_hash');
    assert.equal(scanJsonStr.includes('__clockMeta'), false, 'table-scan GET must unpack and strip __clockMeta from payout_structure');
    assert.equal(scanGetRes.body.liveClock.metadata.player_bounties['Sarah River'], 1);
  }
});

test('Phase 6 Master Build & Forensic Hardening: native Postgres Phase 6 constraints, 87th MCP tool, /leagues directory + Markdown twin, WakeLock & OBS overlays, EN/ES/PT table-tents, player_rank OG Brag card, playoff cutline/CSV/social post, urgency scorer, QR telemetry, pass_seat promotion, and scoped Assistant PIN + running-clock timer preservation (#46-#48)', async () => {
  const engine = await import('../src/lib/growth/pokerLeadEngine.mjs');
  const tokens = await import('../src/lib/growth/pokerLeadTokens.server.mjs');
  const { handleMcpRpc, MCP_TOOLS } = await import('../src/lib/mcp/mcpServer.mjs');
  const { MCP_TOOLS_COUNT } = await import('../src/lib/mcp/mcpToolCount.mjs');

  // 1. Phase 6 Migration Lineage & Native Constraint Promotion (#48)
  const p6MigPath = join(REPO_ROOT, 'supabase/migrations/20261229170446_poker_growth_lead_engine_phase6.sql');
  assert.equal(existsSync(p6MigPath), true, 'Phase 6 migration file must exist');
  const p6Sql = readFileSync(p6MigPath, 'utf8');
  assert.match(p6Sql, /'creators'/);
  assert.match(p6Sql, /'twitch'/);
  assert.match(p6Sql, /'kick'/);
  assert.match(p6Sql, /'creator_partner'/);
  assert.match(p6Sql, /circuit_code/);
  assert.match(p6Sql, /is_public_league/);
  assert.match(p6Sql, /qr_scans_count/);
  const installedHist = JSON.parse(readFileSync(join(REPO_ROOT, 'supabase/history/installed-after-baseline.json'), 'utf8'));
  assert.equal(installedHist.files.some((f) => f.installedVersion === '20261229170446'), true);

  // 2. 87th MCP Tool (discover_public_poker_leagues_and_circuits)
  assert.equal(MCP_TOOLS_COUNT, 91);
  assert.equal(MCP_TOOLS.length, 91);
  const discRes = await handleMcpRpc({
    jsonrpc: '2.0',
    id: 601,
    method: 'tools/call',
    params: {
      name: 'discover_public_poker_leagues_and_circuits',
      arguments: { state: 'TX', vertical: 'bar_leagues', limit: 10 },
    },
  });
  const discPayload = JSON.parse(discRes.result.content[0].text);
  assert.match(discPayload.directoryUrls.leaguesDirectoryUrl, /https:\/\/smarter\.poker\/leagues/);
  assert.equal(discPayload.directoryUrls.leaguesMarkdownUrl, 'https://smarter.poker/leagues?format=md');
  assert.match(discPayload.obsOverlayGuide.compactUrlTemplate, /\?obs=1/);

  // 3. Public /leagues SSR Page, Markdown Twin, Search UX, WakeLock, OBS Overlay, and EN/ES/PT Table-Tents
  const leaguesPageSrc = readFileSync(join(REPO_ROOT, 'pages/leagues/index.js'), 'utf8');
  assert.ok(leaguesPageSrc.split('\n').length <= 180, 'pages/leagues/index.js must remain a thin SSR shell');
  assert.match(leaguesPageSrc, /ssr:\s*false/);
  assert.match(leaguesPageSrc, /<title>[^{}<]{10,55}<\/title>/);
  assert.match(leaguesPageSrc, /text\/markdown;\s*charset=utf-8/);
  assert.match(leaguesPageSrc, /noindex,\s*follow/);
  assert.match(leaguesPageSrc, /EventSeries/);

  const leaguesClientSrc = readFileSync(join(REPO_ROOT, 'src/components/growth/clients/LeaguesDirectoryClient.jsx'), 'utf8');
  assert.match(leaguesClientSrc, /type="search"/);
  assert.match(leaguesClientSrc, /autoComplete="off"/);
  assert.match(leaguesClientSrc, /spellCheck=\{false\}/);
  assert.match(leaguesClientSrc, /Escape/);

  const leaguesMd = engine.renderGrowthPageMarkdown({
    pageKey: 'leagues_directory',
    lang: 'en',
    stateFilter: 'TX',
    leagues: [{ tableCode: 'BL-ATXPUB', eventTitle: 'Austin Tuesday Pub Poker', leagueCity: 'Austin', leagueState: 'TX', circuitCode: 'CIRCUIT-ATX', qualifyingSpots: 9 }],
  });
  assert.ok(leaguesMd.includes('https://smarter.poker/leagues'));
  assert.ok(leaguesMd.includes('CIRCUIT-ATX'));
  assert.doesNotMatch(leaguesMd, /[\u2013\u2014]/);

  const tvClientSrc = readFileSync(join(REPO_ROOT, 'src/components/growth/clients/TvSpectatorClient.jsx'), 'utf8');
  assert.match(tvClientSrc, /wakeLock/);
  assert.match(tvClientSrc, /obs_overlay/);
  assert.match(tvClientSrc, /start_break/);
  assert.match(tvClientSrc, /start_new_session_night/);

  const tentClientSrc = readFileSync(join(REPO_ROOT, 'src/components/growth/clients/TableTentClient.jsx'), 'utf8');
  assert.match(tentClientSrc, /src=qr_tent/);
  assert.match(tentClientSrc, /'es'/);
  assert.match(tentClientSrc, /'pt'/);

  const podiumOgSrc = readFileSync(join(REPO_ROOT, 'pages/api/og/podium-card.js'), 'utf8');
  assert.match(podiumOgSrc, /player_rank/);
  assert.doesNotMatch(podiumOgSrc, /#fbbf24|#f59e0b|#eab308|#a855f7|#ec4899/i);

  // 4. Playoff Cutline, Weekly Social Post, Formula-Safe CSV, and Same-Day Urgency Scorer
  const cutlineRows = engine.computeLeaguePlayoffCutline(
    [
      { displayName: 'Alice', seasonPoints: 220, wins: 2, podiums: 3, bounties: 4, gamesPlayed: 4 },
      { displayName: '=CMD()', seasonPoints: 180, wins: 1, podiums: 2, bounties: 2, gamesPlayed: 4 },
      { displayName: 'Charlie', seasonPoints: 140, wins: 0, podiums: 1, bounties: 1, gamesPlayed: 4 },
    ],
    2
  );
  assert.equal(cutlineRows.length, 3);
  assert.equal(cutlineRows[0].inPlayoffPosition, true);
  assert.equal(cutlineRows[1].inPlayoffPosition, true);
  assert.equal(cutlineRows[2].inPlayoffPosition, false);
  assert.equal(cutlineRows[2].pointsFromCutline, 41);

  const socialPost = engine.formatWeeklyLeagueSocialPost({
    leagueCode: 'BL-ATXPUB',
    leagueTitle: 'Austin Pub League',
    circuitCode: 'CIRCUIT-ATX',
    qualifyingSpots: 2,
    standings: cutlineRows,
  });
  assert.ok(socialPost.includes('https://smarter.poker/table-scan/BL-ATXPUB'));
  assert.doesNotMatch(socialPost, /[\u2013\u2014]/);

  const csvOut = engine.formatLeagueStandingsCsv(cutlineRows);
  assert.ok(csvOut.startsWith('rank,player_name,season_points'));
  assert.ok(csvOut.includes("'=CMD()"), 'CSV export must neutralize leading = formula injection');

  const urgentTonight = engine.detectSocialLeadUrgency({
    text: 'Hosting a 30-person poker tournament tonight and our blind timer app crashed!',
    referenceDate: new Date('2026-12-29T18:00:00Z'),
  });
  assert.equal(urgentTonight.urgencyTier, 'urgent_tonight');
  assert.equal(urgentTonight.urgencyBoost, 18);

  const pastStory = engine.detectSocialLeadUrgency({
    text: 'Last saturday we played a fun home game with friends',
    referenceDate: new Date('2026-12-29T18:00:00Z'),
  });
  assert.equal(pastStory.urgencyTier, 'standard');
  assert.equal(pastStory.urgencyBoost, 0);

  // 5. VM Route E2E Proof: QR Scan Telemetry, PIN Hash Redaction, Scoped Assistant PIN, Running-Clock Preservation (#46/#47), Break/Session Rollover, and Waitlist pass_seat
  const vm = await import('node:vm');
  if (typeof vm.SourceTextModule === 'function') {
    const { createRouteContext, loadModule, response } = await import('./helpers/api-route-vm.mjs');
    const lifecycle = await import('../src/lib/growth/growthEventLifecycle.server.mjs');
    const homeGameSolvers = await import('../src/lib/home-games/homeGameSolvers.mjs');

    const hostPinHash = tokens.hashHostPin('8421');
    const fixedStartedAt = '2026-12-29T17:00:00.000Z';
    const dbClock = {
      table_code: 'BL-P6TEST',
      vertical: 'bar_leagues',
      event_title: 'Austin Circuit Night',
      current_level: 3,
      remaining_seconds: 960,
      is_paused: false,
      level_started_at: fixedStartedAt,
      players_remaining: 15,
      total_entrants: 18,
      max_seats: 18,
      rebuy_count: 4,
      blind_structure: [{ level: 1, smallBlind: 25, bigBlind: 50, minutes: 20 }],
      payout_structure: [
        { place: 1, pct: 60 },
        {
          __clockMeta: true,
          host_pin_hash: hostPinHash,
          circuit_code: 'CIRCUIT-ATX',
          is_public_league: true,
          league_city: 'Austin',
          league_state: 'TX',
          qualifying_spots: 9,
          seat_requests: [],
          rebuy_count: 4,
          addon_count: 2,
          bounty_claims_approved: 1,
          player_bounties: { 'Alice Ace': 1 },
          qr_scans_total: 0,
          qr_scans_by_surface: {},
        },
      ],
    };
    const dbHostLead = {
      id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      table_code: 'BL-P6TEST',
      vertical: 'bar_leagues',
      display_name: 'Circuit Director',
      organization_name: 'Austin Taproom',
      max_seats: 18,
      created_at: new Date().toISOString(),
      tool_config: { hostPinHash },
    };
    const dbGuests = [
      {
        id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
        parent_table_code: 'BL-P6TEST',
        table_code: 'HG-G1',
        display_name: 'Seated Dan',
        contact_key: 'dan@example.com',
        seat_status: 'confirmed',
        created_at: '2026-12-29T16:00:00.000Z',
      },
      {
        id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
        parent_table_code: 'BL-P6TEST',
        table_code: 'HG-G2',
        display_name: 'Waitlist Wendy',
        contact_key: 'wendy@example.com',
        seat_status: 'waitlist',
        created_at: '2026-12-29T16:05:00.000Z',
      },
    ];

    const mockP6Sb = {
      from(tbl) {
        const st = { patch: null, headCount: false, filters: {} };
        const q = {
          select(_cols, opts) { if (opts?.head) st.headCount = true; return q; },
          eq(col, val) { st.filters[col] = val; return q; },
          in(col, vals) { st.filters[col] = vals; return q; },
          order() { return q; },
          limit(n) {
            if (tbl === 'growth_captured_leads') {
              let rows = dbGuests.filter((g) => !st.filters.seat_status || g.seat_status === st.filters.seat_status);
              if (st.filters.id) rows = rows.filter((g) => g.id === st.filters.id);
              return {
                maybeSingle: () => Promise.resolve({ data: rows[0] ? { ...rows[0] } : null, error: null }),
                then: (done) => Promise.resolve({ data: rows.slice(0, n), error: null }).then(done),
              };
            }
            return Promise.resolve({ data: [{ ...dbClock }], error: null });
          },
          update(patch) { st.patch = patch; return q; },
          upsert(row) { Object.assign(dbClock, row); return q; },
          maybeSingle() {
            if (tbl === 'growth_live_clocks') {
              if (st.patch) Object.assign(dbClock, st.patch);
              return Promise.resolve({ data: { ...dbClock }, error: null });
            }
            if (tbl === 'growth_captured_leads') {
              if (st.filters.id) {
                const g = dbGuests.find((x) => x.id === st.filters.id);
                if (g && st.patch) Object.assign(g, st.patch);
                return Promise.resolve({ data: g ? { ...g } : null, error: null });
              }
              if (st.filters.seat_status === 'waitlist') {
                const w = dbGuests.find((x) => x.seat_status === 'waitlist');
                return Promise.resolve({ data: w ? { ...w } : null, error: null });
              }
              if (st.patch) Object.assign(dbHostLead, st.patch);
              return Promise.resolve({ data: { ...dbHostLead }, error: null });
            }
            return Promise.resolve({ data: null, error: null });
          },
          single() { return q.maybeSingle(); },
          then(done) {
            if (st.headCount) {
              const cnt = dbGuests.filter((g) => g.seat_status === st.filters.seat_status).length;
              return Promise.resolve({ count: cnt, error: null }).then(done);
            }
            if (tbl === 'growth_live_clocks' && st.patch) {
              Object.assign(dbClock, st.patch);
              return Promise.resolve({ data: [{ ...dbClock }], error: null }).then(done);
            }
            if (tbl === 'growth_captured_leads' && st.patch && st.filters.id) {
              const g = dbGuests.find((x) => x.id === st.filters.id);
              if (g) Object.assign(g, st.patch);
              return Promise.resolve({ data: g ? [{ ...g }] : [], error: null }).then(done);
            }
            return Promise.resolve({ data: [], error: null }).then(done);
          },
        };
        return q;
      },
    };

    const p6Deps = {
      apiSupabase: { getServiceSupabase: () => mockP6Sb },
      apiRateLimit: { applyRateLimit: () => true, LIMITS: { read: {}, write: {} } },
      apiErrorHandler: { reportApiError() {} },
      pokerLeadEngine: engine,
      'pokerLeadTokens.server': tokens,
      outreachIdentity: outreachIdentityDeps,
      resendAccount: resendAccountDeps,
      'growthEventLifecycle.server': lifecycle,
      homeGameSolvers,
      'web-push': { vapidConfig: () => ({ publicKey: null }) },
      'push-endpoint': { validatePushEndpoint: () => true, validatePushKeys: () => true },
      'growthReceiptDelivery.server': await import('../src/lib/growth/growthReceiptDelivery.server.mjs'),
      serverAuth: { getServerUserWithFallback: async () => ({ user: null }) },
    };

    const clockSyncMod = await loadModule('pages/api/growth/clock-sync.js', p6Deps, createRouteContext());
    const tableScanMod = await loadModule('pages/api/growth/table-scan.js', p6Deps, createRouteContext());

    // 5a. Host sets scoped Assistant PIN ('DEAL42') while clock is RUNNING -> level_started_at is NOT rewound (#46/#47)!
    const setAsstRes = response();
    await clockSyncMod.namespace.default(
      {
        method: 'POST',
        headers: {},
        query: {},
        body: { action: 'set_assistant_pin', code: 'BL-P6TEST', hostPin: '8421', setAssistantPin: 'DEAL42' },
      },
      setAsstRes
    );
    assert.equal(setAsstRes.statusCode, 200);
    assert.equal(dbClock.level_started_at, fixedStartedAt, 'Setting Assistant PIN on running clock must NOT rewind level_started_at');
    assert.equal(JSON.stringify(setAsstRes.body).includes('assistant_pin_hash'), false);

    // 5b. Assistant PIN ('DEAL42') CAN start and end a 15-min break
    const brkRes = response();
    await clockSyncMod.namespace.default(
      {
        method: 'POST',
        headers: {},
        query: {},
        body: { action: 'start_break', code: 'BL-P6TEST', assistantPin: 'DEAL42', durationMinutes: 15 },
      },
      brkRes
    );
    assert.equal(brkRes.statusCode, 200);
    assert.equal(brkRes.body.role, 'assistant');
    assert.ok(brkRes.body.activeBreak);

    // 5c. Assistant PIN ('DEAL42') is REFUSED with 403 on host-only start_new_session_night & set_assistant_pin
    const asstRollRes = response();
    await clockSyncMod.namespace.default(
      {
        method: 'POST',
        headers: {},
        query: {},
        body: { action: 'start_new_session_night', code: 'BL-P6TEST', assistantPin: 'DEAL42' },
      },
      asstRollRes
    );
    assert.equal(asstRollRes.statusCode, 403);

    const asstPinMutateRes = response();
    await clockSyncMod.namespace.default(
      {
        method: 'POST',
        headers: {},
        query: {},
        body: { action: 'set_assistant_pin', code: 'BL-P6TEST', assistantPin: 'DEAL42', setAssistantPin: 'HACK99' },
      },
      asstPinMutateRes
    );
    assert.equal(asstPinMutateRes.statusCode, 403);

    // 5d. Primary Host PIN ('8421') rolls over to Session 2 cleanly while preserving circuit_code & qualifying_spots
    const hostRollRes = response();
    await clockSyncMod.namespace.default(
      {
        method: 'POST',
        headers: {},
        query: {},
        body: { action: 'start_new_session_night', code: 'BL-P6TEST', hostPin: '8421' },
      },
      hostRollRes
    );
    assert.equal(hostRollRes.statusCode, 200);
    assert.equal(hostRollRes.body.sessionNumber, 2);
    assert.equal(hostRollRes.body.clock.rebuy_count, 0);
    assert.equal(hostRollRes.body.clock.metadata.circuit_code, 'CIRCUIT-ATX');
    assert.equal(hostRollRes.body.clock.metadata.qualifying_spots, 9);

    // 5e. QR scan telemetry increments obs_overlay count & redacts BOTH host_pin_hash and assistant_pin_hash
    const qrTrackRes = response();
    await tableScanMod.namespace.default(
      { method: 'GET', headers: {}, query: { code: 'BL-P6TEST', track: '1', src: 'obs_overlay' } },
      qrTrackRes
    );
    assert.equal(qrTrackRes.statusCode, 200);
    const qrJson = JSON.stringify(qrTrackRes.body);
    assert.equal(qrJson.includes('host_pin_hash'), false);
    assert.equal(qrJson.includes('assistant_pin_hash'), false);
    assert.equal(qrTrackRes.body.liveClock.metadata.qr_scans_total, 1);
    assert.equal(qrTrackRes.body.liveClock.metadata.qr_scans_by_surface.obs_overlay, 1);
    assert.equal(dbClock.qr_scans_count, 1, 'First-class qr_scans_count column must sync in lockstep with __clockMeta');

    // 5f. Confirmed player passes seat -> Waitlist Wendy is atomically promoted!
    const passRes = response();
    await tableScanMod.namespace.default(
      {
        method: 'POST',
        headers: {},
        query: {},
        body: { action: 'pass_seat', code: 'BL-P6TEST', leadId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb' },
      },
      passRes
    );
    assert.equal(passRes.statusCode, 200);
    assert.equal(passRes.body.passed, true);
    assert.equal(passRes.body.promotedPlayerName, 'Waitlist Wendy');
    assert.equal(dbGuests[0].seat_status, 'declined');
    assert.equal(dbGuests[1].seat_status, 'confirmed');

    // 5g. Forensic source guards (#50-#51): live-reminders native Phase 6 enums + urgency_tier & /leagues opt-out privacy
    const liveRemindersSrc = readFileSync(join(REPO_ROOT, 'pages/api/cron/live-reminders.js'), 'utf8');
    assert.match(liveRemindersSrc, /urgency_tier:\s*urgency\.urgencyTier/);
    assert.match(liveRemindersSrc, /'creators'/);
    assert.match(liveRemindersSrc, /'twitch'/);
    assert.match(leaguesPageSrc, /explicitlyOptedOut/);
    const optOutMcpRes = await handleMcpRpc(
      {
        jsonrpc: '2.0',
        id: 602,
        method: 'tools/call',
        params: { name: 'discover_public_poker_leagues_and_circuits', arguments: {} },
      },
      {
        supabase: {
          from: () => ({
            select: () => ({
              order: () => ({
                limit: async () => ({
                  data: [
                    {
                      table_code: 'BL-PRIV01',
                      vertical: 'bar_leagues',
                      event_title: 'Private Opt-Out Bar League',
                      is_public_league: false,
                      payout_structure: [{ __clockMeta: true, is_public_league: false, league_state: 'TX' }],
                    },
                    {
                      table_code: 'BL-PUB01',
                      vertical: 'bar_leagues',
                      event_title: 'Public Austin Bar League',
                      is_public_league: true,
                      league_state: 'TX',
                      qr_scans_count: 14,
                      payout_structure: [{ __clockMeta: true, is_public_league: true, league_state: 'TX' }],
                    },
                  ],
                  error: null,
                }),
              }),
            }),
          }),
        },
      }
    );
    const optOutParsed = JSON.parse(optOutMcpRes.result.content[0].text);
    assert.equal(optOutParsed.leaguesCount, 1, 'Explicit is_public_league: false bar league must never leak into public discovery');
    assert.equal(optOutParsed.leagues[0].tableCode, 'BL-PUB01');
    assert.equal(optOutParsed.leagues[0].qrScansTotal, 14);
  }
});

test('Phase 7 End-to-End Notifications, Links, Wiring & Forensic Root-Cause Hardening (#52-#63)', async () => {
  const vm = await import('node:vm');
  const engine = await import('../src/lib/growth/pokerLeadEngine.mjs');
  const tokens = await import('../src/lib/growth/pokerLeadTokens.server.mjs');
  const lifecycle = await import('../src/lib/growth/growthEventLifecycle.server.mjs');
  const receipts = await import('../src/lib/growth/growthReceiptDelivery.server.mjs');
  const { isReferralInput } = await import('../src/lib/pendingSignupCodes.mjs');
  const { buildAdminMfaHref } = await import('../src/lib/admin/adminClientFetch.js');
  const { resolveNotificationRoute } = await import('../src/lib/notificationRoute.js');
  const { buildHtml, buildText } = await import('../src/lib/dailyDigest/render.mjs');

  // 0. Phase 7 migration explicit table access & SQL contract audit
  const p7MigrationPath = join(
    REPO_ROOT,
    'supabase/migrations/20261229192656_poker_growth_lead_engine_phase7.sql'
  );
  assert.equal(existsSync(p7MigrationPath), true, 'Phase 7 SQL migration must exist');
  const p7MigrationAudit = auditMigration(readFileSync(p7MigrationPath, 'utf8'));
  assert.deepEqual(p7MigrationAudit, [], 'Phase 7 SQL migration must pass explicit table access law');

  // 1. #52: Growth table/partner codes never trip isReferralInput or lock /auth/signup?ref=
  for (const growthCode of [
    'HG-88K9P2',
    'PC-88K9P2',
    'CH-88K9P2',
    'CP-88K9P2',
    'OP-88K9P2',
    'CV-88K9P2',
    'VN-88K9P2',
    'CC-88K9P2',
    'CM-88K9P2',
    'BL-88K9P2',
    'CR-88K9P2',
    'DEALER-88K9P2',
    'CREATOR-88K9P2',
  ]) {
    assert.equal(
      isReferralInput(growthCode),
      false,
      `${growthCode} is a growth table/partner code and must never lock /auth/signup referral validation`
    );
  }
  assert.equal(isReferralInput('1'), true);
  assert.equal(isReferralInput('12345'), true);
  assert.equal(isReferralInput('SP-56737B'), true);

  const growthLinkScanTargets = [
    'src/lib/growth/growthEventLifecycle.server.mjs',
    'src/components/growth/clients/TableScanClient.jsx',
    'src/components/growth/clients/TvSpectatorClient.jsx',
    'src/components/growth/clients/LeagueStandingsClient.jsx',
    'src/components/growth/clients/CharityEventClient.jsx',
    'src/components/growth/clients/CreatorStartClient.jsx',
    'src/components/growth/clients/EmbedHomeGameClockClient.jsx',
    'src/components/growth/clients/EmbedLeagueStandingsClient.jsx',
  ];
  for (const rel of growthLinkScanTargets) {
    const src = readFileSync(join(REPO_ROOT, rel), 'utf8');
    assert.equal(
      src.includes('/auth/signup?ref='),
      false,
      `${rel} must use /auth/signup?table= instead of /auth/signup?ref= for table codes`
    );
  }

  // 2. #53: 09:05 CT OpenClaw morning playbook schedule & 08:00-20:00 CT owner window (holding overnight)
  const openclawSrc = readFileSync(join(REPO_ROOT, 'scripts/openclaw-cron-dispatcher.py'), 'utf8');
  assert.match(openclawSrc, /growth-morning-playbook[\s\S]{0,200}hour=9,\s*minute=5/);
  assert.match(openclawSrc, /['"]\/api\/cron\/live-reminders\?mode=growth-morning-playbook['"]:\s*55/);
  assert.match(openclawSrc, /['"]\/api\/cron\/live-reminders\?mode=growth-harvester['"]:\s*55/);

  const makePlaybookSb = () => ({
    from() {
      const q = {
        select() { return q; },
        eq() { return q; },
        neq() { return q; },
        in() { return q; },
        is() { return q; },
        gte() { return q; },
        lte() { return q; },
        order() { return q; },
        limit: async () => ({ data: [], error: null }),
        maybeSingle: async () => ({ data: null, error: null }),
      };
      return q;
    },
  });

  const overnightPlaybook = await lifecycle.runMorningLeadOutreachPlaybook(makePlaybookSb(), {
    dry: false,
    referenceDate: new Date('2026-12-29T08:00:00.000Z'), // 02:00 AM America/Chicago
  });
  assert.equal(overnightPlaybook.heldQuietHours, true, '02:00 AM CT must still hold morning playbook');

  const eightAmPlaybook = await lifecycle.runMorningLeadOutreachPlaybook(makePlaybookSb(), {
    dry: false,
    referenceDate: new Date('2026-12-29T14:00:00.000Z'), // 08:00 AM America/Chicago
  });
  assert.equal(eightAmPlaybook.ok, true);
  assert.notEqual(eightAmPlaybook.heldQuietHours, true, '08:00 AM CT must not hold internal owner morning playbook');

  const nineOhFivePlaybook = await lifecycle.runMorningLeadOutreachPlaybook(makePlaybookSb(), {
    dry: false,
    referenceDate: new Date('2026-12-29T15:05:00.000Z'), // 09:05 AM America/Chicago
  });
  assert.equal(nineOhFivePlaybook.ok, true);
  assert.notEqual(nineOhFivePlaybook.heldQuietHours, true, '09:05 AM CT must execute morning playbook cleanly');

  // 3. #54: America/Chicago evening calendar guard (7:15 PM CT on Dec 29 must NOT fire recaps for tonight's Dec 29 event!)
  const queriedEventDates = [];
  const eveningLifecycleSb = {
    from(tbl) {
      const q = {
        select() { return q; },
        eq(col, val) {
          if (tbl === 'growth_captured_leads' && col === 'event_date') queriedEventDates.push(val);
          return q;
        },
        in() { return q; },
        is() { return q; },
        not() { return q; },
        gte() { return q; },
        lte() { return q; },
        lt() { return q; },
        order() { return q; },
        limit: async () => ({ data: [], error: null }),
        maybeSingle: async () => ({ data: null, error: null }),
      };
      return q;
    },
  };
  const eveningRunRes = await lifecycle.runGrowthEventLifecycle(eveningLifecycleSb, {
    dryRun: true,
    now: new Date('2026-12-30T01:15:00.000Z'), // 7:15 PM America/Chicago on 2026-12-29 (already Dec 30 in UTC!)
  });
  assert.equal(eveningRunRes.ok, true);
  assert.equal(
    queriedEventDates.includes('2026-12-28'),
    true,
    'At 7:15 PM CT on Dec 29 (01:15Z Dec 30), yesterdayIso for recaps must be 2026-12-28'
  );
  assert.equal(
    queriedEventDates.includes('2026-12-29'),
    false,
    'At 7:15 PM CT on Dec 29, tonight event_date 2026-12-29 must NEVER be queried as yesterday recap'
  );

  // 4. #55: Step-2 Charity Event Kit bypasses 5-minute RECEIPT_COOLDOWN_MS & includes direct /tv/<CODE> link
  const sentEmails = [];
  const recentStep1Iso = new Date(Date.now() - 12_000).toISOString();
  const receiptSb = {
    from() {
      const q = {
        select() { return q; },
        eq() { return q; },
        in() { return q; },
        update() { return q; },
        limit: async () => ({ data: [], error: null }),
        maybeSingle: async () => ({ data: null, error: null }),
        then: (done) => Promise.resolve({ data: [{ id: 'lead-step2-charity' }], error: null }).then(done),
      };
      return q;
    },
  };
  const prevResendKey = process.env.RESEND_API_KEY;
  process.env.RESEND_API_KEY = 're_fixture_not_a_secret';
  try {
    const step1Dup = await receipts.sendGrowthCaptureReceipt(receiptSb, {
      leadId: '11111111-1111-4111-8111-111111111111',
      vertical: 'charities',
      tableCode: 'CH-STEP2T',
      email: 'chair@austincharity.org',
      step: 1,
      existingLead: { receipt_sent_at: recentStep1Iso },
      fetchImpl: async (_url, init) => {
        sentEmails.push(JSON.parse(init.body));
        return { ok: true, status: 200, json: async () => ({ id: 'em_1' }) };
      },
    });
    assert.equal(step1Dup.skippedReason, 'cooldown_active', 'Duplicate Step-1 within 5 minutes must still honor cooldown');

    const step2CharityKit = await receipts.sendGrowthCaptureReceipt(receiptSb, {
      leadId: '11111111-1111-4111-8111-111111111111',
      vertical: 'charities',
      tableCode: 'CH-STEP2T',
      email: 'chair@austincharity.org',
      step: 2,
      charitySlug: 'austin-rotary-gala-2027',
      existingLead: { receipt_sent_at: recentStep1Iso },
      fetchImpl: async (_url, init) => {
        sentEmails.push(JSON.parse(init.body));
        return { ok: true, status: 200, json: async () => ({ id: 'em_2' }) };
      },
    });
    assert.equal(step2CharityKit.emailSent, true, 'Step-2 Charity Event Kit must bypass Step-1 cooldown');
    assert.equal(sentEmails.length, 1);
    assert.match(sentEmails[0].html, /\/charity\/austin-rotary-gala-2027/);
    assert.match(sentEmails[0].html, /\/tv\/CH-STEP2T/);
  } finally {
    if (prevResendKey === undefined) delete process.env.RESEND_API_KEY;
    else process.env.RESEND_API_KEY = prevResendKey;
  }

  // 5. #57, #58, #59, #61, #62, #63: Salted PINs, Roll-Call tokens, Synthetic filtering, 7 Alt-Keywords, Admin MFA query, Live State URLs, Geo Allowlist & Daily Digest CTA
  const saltedPin = tokens.hashHostPin('7391');
  assert.match(saltedPin, /^sha256\$[0-9a-f]{16}\$[0-9a-f]{64}$/, 'New Host PINs must use salted sha256$<salt>$<digest>');
  assert.equal(tokens.verifyHostPin('7391', saltedPin), true);
  assert.equal(tokens.verifyHostPin('0000', saltedPin), false);
  const legacyUnsalted = createHash('sha256').update('7391', 'utf8').digest('hex');
  assert.equal(tokens.verifyHostPin('7391', legacyUnsalted), true, 'Legacy unsalted PIN hashes must verify seamlessly');

  const rollCallTok = tokens.issueRollCallRsvpToken({
    leadId: '22222222-2222-4222-8222-222222222222',
    tableCode: 'HG-ROLL01',
  });
  const verifiedRoll = tokens.verifyRollCallRsvpToken(rollCallTok);
  assert.ok(verifiedRoll, 'Roll-call RSVP token must verify cleanly');
  assert.equal(verifiedRoll.leadId, '22222222-2222-4222-8222-222222222222');
  assert.equal(verifiedRoll.tableCode, 'HG-ROLL01');

  assert.equal(engine.isSyntheticOrInternalLeadContact({ email: 'probe-1@audit.smarter.poker' }), true);
  assert.equal(
    engine.isSyntheticOrInternalLeadContact({
      userId: '47965354-0e56-43ef-931c-ddaab82af765',
      ownerUserId: '47965354-0e56-43ef-931c-ddaab82af765',
    }),
    true
  );
  assert.equal(engine.isSyntheticOrInternalLeadContact({ email: 'founder@texascardhouse.com' }), false);

  for (const [kw, expectedVert] of [
    ['TIMER', 'home_games'],
    ['BLINDS', 'home_games'],
    ['WAITLIST', 'poker_clubs'],
    ['CARDHOUSE', 'poker_clubs'],
    ['ARENA', 'online_players'],
    ['CASINONIGHT', 'casino_vendors'],
    ['OFFICE', 'college_corporate'],
  ]) {
    const m = matchCommentKeyword(kw);
    assert.ok(m && m.vertical === expectedVert, `Alt-keyword ${kw} must route to ${expectedVert}`);
  }
  assert.equal(
    matchCommentKeyword('I love playing poker at home with my cousins every holiday season'),
    null,
    'Long conversational sentence containing "home" without trigger verb must not false-trigger'
  );

  assert.equal(
    buildAdminMfaHref(false, '/admin/growth-leads?tab=captured&lead=11111111-1111-4111-8111-111111111111'),
    '/auth/mfa?stepUp=1&next=%2Fadmin%2Fgrowth-leads%3Ftab%3Dcaptured%26lead%3D11111111-1111-4111-8111-111111111111'
  );
  assert.equal(
    resolveNotificationRoute({
      type: 'lead_sms_reply',
      data: { growth_lead_id: '11111111-1111-4111-8111-111111111111' },
    }),
    '/admin/growth-leads?tab=captured'
  );

  const adminClientSrc = readFileSync(
    join(REPO_ROOT, 'src/components/growth/clients/AdminGrowthLeadsClient.jsx'),
    'utf8'
  );
  assert.match(adminClientSrc, /adminFetch\(/);
  assert.equal(adminClientSrc.includes('room-${idx}'), false, 'Orphaned room links must never fabricate room-0 slugs');
  assert.equal(adminClientSrc.includes('mailto:${encodeURIComponent('), false, 'mailto recipient must never be percent-encoded');

  for (const [stCode, liveAgencyUrl] of [
    ['IL', 'https://tax.illinois.gov/questionsandanswers/answer.305.html'],
    ['NY', 'https://gaming.ny.gov/charitable-gaming'],
    ['RI', 'https://www.ri.gov/'],
    ['TX', 'https://www.texasattorneygeneral.gov/divisions/charitable-trusts'],
    ['WI', 'https://doa.wi.gov/'],
  ]) {
    const g = getStateCharityGuide(stCode);
    assert.equal(g?.agencyUrl, liveAgencyUrl, `${stCode} agency URL must point to live 200 endpoint`);
  }

  const middlewareSrc = readFileSync(join(REPO_ROOT, 'middleware.ts'), 'utf8');
  const geoBlocksJson = readFileSync(join(REPO_ROOT, 'config/geo-blocks.json'), 'utf8');
  for (const publicGrowthPrefix of ['/charity', '/leagues', '/league/', '/tv/', '/table-scan/', '/table-tent/']) {
    assert.ok(middlewareSrc.includes(publicGrowthPrefix), `middleware.ts must allowlist ${publicGrowthPrefix}`);
    assert.ok(geoBlocksJson.includes(publicGrowthPrefix), `geo-blocks.json must allowlist ${publicGrowthPrefix}`);
  }

  const digestSample = {
    report_date: '2026-12-29',
    metrics: {},
    attention: [],
    growth_lead_engine: {
      capturedToday: 4,
      step2Today: 3,
      convertedToday: 2,
      creatorPartners: 5,
      upcomingCharityReminders: [],
      readyVenueClaims: [],
    },
  };
  const digestHtml = buildHtml(digestSample);
  const digestTxt = buildText(digestSample);
  assert.match(digestHtml, /https:\/\/smarter\.poker\/admin\/growth-leads/);
  assert.match(digestTxt, /https:\/\/smarter\.poker\/admin\/growth-leads/);

  const tableScanPageSrc = readFileSync(join(REPO_ROOT, 'pages/table-scan/[code].js'), 'utf8');
  assert.match(tableScanPageSrc, /delete copy\.host_pin_hash/);
  assert.match(tableScanPageSrc, /delete copy\.assistant_pin_hash/);
  assert.match(tableScanPageSrc, /delete safeMeta\.host_pin_hash/);

  for (const funnelRel of [
    'src/components/growth/clients/HomeGameStartClient.jsx',
    'src/components/growth/clients/CharityPokerStartClient.jsx',
    'src/components/growth/clients/CasinoVendorStartClient.jsx',
  ]) {
    const fSrc = readFileSync(join(REPO_ROOT, funnelRel), 'utf8');
    assert.match(fSrc, /optedInConfirmed:\s*true/, `${funnelRel} roster importer must send optedInConfirmed: true`);
  }
  const charityStartSrc = readFileSync(
    join(REPO_ROOT, 'src/components/growth/clients/CharityPokerStartClient.jsx'),
    'utf8'
  );
  assert.match(charityStartSrc, /plan\.netCharityRaise/);
  const creatorStartSrc = readFileSync(
    join(REPO_ROOT, 'src/components/growth/clients/CreatorStartClient.jsx'),
    'utf8'
  );
  assert.match(creatorStartSrc, /inviteLinks\.whatsappUrl/);

  // 6. VM Route Verification (#56 Host Takeover Protection, #59 Unsubscribe HEAD/HTML/POST-Confirm & Owner Immunity, #61 Roll-Call &rt= Seat Release, #62 fn_growth_record_qr_scan)
  if (typeof vm.SourceTextModule === 'function') {
    const { createRouteContext, loadModule, response } = await import('./helpers/api-route-vm.mjs');
    const homeGameSolvers = await import('../src/lib/home-games/homeGameSolvers.mjs');

    const protectedTok = tokens.issueProgressiveCaptureToken('email:host@austinpoker.com', 'home_games');
    const existingHostRow = {
      id: '11111111-1111-4111-8111-111111111111',
      vertical: 'home_games',
      contact_key: 'email:host@austinpoker.com',
      email: 'host@austinpoker.com',
      table_code: 'HG-PROTEC',
      referral_code: 'REF-PROTEC',
      step_completed: 2,
      capture_token_hash: protectedTok.tokenHash,
      tool_config: { hostPinHash: saltedPin, customSetting: 'keep_me' },
    };
    const suppressionsWritten = [];
    let rpcQrCalls = 0;
    const rollGuests = [
      {
        id: '22222222-2222-4222-8222-222222222222',
        parent_table_code: 'HG-ROLL01',
        table_code: 'HG-G1',
        display_name: 'Confirmed Carl',
        contact_key: 'table:HG-ROLL01:email:carl@example.com',
        seat_status: 'confirmed',
        created_at: '2026-12-29T18:00:00.000Z',
      },
      {
        id: '33333333-3333-4333-8333-333333333333',
        parent_table_code: 'HG-ROLL01',
        table_code: 'HG-G2',
        display_name: 'Waitlist Wanda',
        contact_key: 'table:HG-ROLL01:email:wanda@example.com',
        seat_status: 'waitlist',
        created_at: '2026-12-29T18:05:00.000Z',
      },
    ];
    let capturedTriageStatus = 'new';

    const mockP7Sb = {
      auth: {
        admin: {
          getUserById: async () => ({
            data: { user: { id: '47965354-0e56-43ef-931c-ddaab82af765', email: 'owner-protected@smarter.poker' } },
          }),
        },
      },
      rpc: async (fnName, args) => {
        if (fnName === 'fn_growth_record_qr_scan') {
          rpcQrCalls += 1;
          return {
            data: {
              ok: true,
              table_code: args.p_table_code,
              qr_scans_count: 1,
              qr_scans_by_surface: { [args.p_surface || 'qr_tent']: 1 },
            },
            error: null,
          };
        }
        return { data: null, error: null };
      },
      from(tbl) {
        const st = { filters: {}, patch: null, upserted: null };
        const q = {
          select() { return q; },
          eq(c, v) { st.filters[c] = v; return q; },
          neq() { return q; },
          in(c, v) { st.filters[c] = v; return q; },
          ilike() { return q; },
          gte() { return q; },
          order() { return q; },
          update(p) {
            st.patch = p;
            if (tbl === 'growth_captured_leads' && p?.triage_status) capturedTriageStatus = p.triage_status;
            return q;
          },
          upsert(row) {
            st.upserted = row;
            if (tbl === 'growth_suppressions') suppressionsWritten.push(row);
            return q;
          },
          insert(row) {
            st.upserted = row;
            return q;
          },
          limit(n) {
            if (tbl === 'growth_captured_leads' && st.filters.parent_table_code === 'HG-ROLL01') {
              let rows = rollGuests.filter(
                (g) => !st.filters.seat_status || g.seat_status === st.filters.seat_status
              );
              return {
                maybeSingle: async () => ({ data: rows[0] ? { ...rows[0] } : null, error: null }),
                then: (done) => Promise.resolve({ data: rows.slice(0, n), error: null }).then(done),
              };
            }
            return {
              maybeSingle: async () => ({ data: null, error: null }),
              then: (done) => Promise.resolve({ data: [], error: null }).then(done),
            };
          },
          maybeSingle: async () => {
            if (tbl === 'profiles' && st.filters.id === '47965354-0e56-43ef-931c-ddaab82af765') {
              return { data: { email: 'owner-protected@smarter.poker', phone: '+13125550100' }, error: null };
            }
            if (tbl === 'growth_captured_leads') {
              if (st.filters.id) {
                if (st.filters.id === existingHostRow.id) {
                  return { data: { ...existingHostRow, triage_status: capturedTriageStatus }, error: null };
                }
                const g = rollGuests.find((x) => x.id === st.filters.id);
                if (g && st.patch) Object.assign(g, st.patch);
                return { data: g ? { ...g } : null, error: null };
              }
              if (
                st.filters.vertical === 'home_games' &&
                st.filters.contact_key === 'email:host@austinpoker.com'
              ) {
                return { data: { ...existingHostRow }, error: null };
              }
              if (st.filters.table_code === 'HG-ROLL01') {
                return {
                  data: {
                    id: '99999999-9999-4999-8999-999999999999',
                    table_code: 'HG-ROLL01',
                    vertical: 'home_games',
                    display_name: 'Roll Call Host',
                    max_seats: 1,
                    tool_config: {},
                  },
                  error: null,
                };
              }
            }
            return { data: null, error: null };
          },
          single() { return q.maybeSingle(); },
          then: (done) => {
            if (tbl === 'growth_captured_leads' && st.patch && st.filters.id) {
              const g = rollGuests.find((x) => x.id === st.filters.id);
              if (g) Object.assign(g, st.patch);
              return Promise.resolve({ data: g ? [{ ...g }] : [{ id: st.filters.id }], error: null }).then(done);
            }
            return Promise.resolve({ data: st.upserted ? [st.upserted] : [], count: 0, error: null }).then(done);
          },
        };
        return q;
      },
    };

    const p7Deps = {
      apiSupabase: { getServiceSupabase: () => mockP7Sb },
      apiRateLimit: { applyRateLimit: () => true, LIMITS: { read: {}, write: {} } },
      apiErrorHandler: { reportApiError() {} },
      pokerLeadEngine: engine,
      'pokerLeadTokens.server': tokens,
      outreachIdentity: outreachIdentityDeps,
      resendAccount: resendAccountDeps,
      'growthEventLifecycle.server': lifecycle,
      'growthReceiptDelivery.server': {
        sendGrowthCaptureReceipt: async () => ({ emailSent: false, smsSent: false }),
      },
      homeGameSolvers,
      'web-push': { vapidConfig: () => ({ publicKey: null }) },
      'push-endpoint': { validatePushEndpoint: () => true, validatePushKeys: () => true },
      serverAuth: { getServerUserWithFallback: async () => ({ user: null }) },
      firstTouch: { parseFirstTouchCookie: () => null },
      indexingService: { submitToIndexNow: async () => ({ ok: true }) },
    };

    const captureMod = await loadModule('pages/api/growth/capture.js', p7Deps, createRouteContext());
    const unsubMod = await loadModule('pages/api/growth/unsubscribe.js', p7Deps, createRouteContext());
    const scanMod = await loadModule('pages/api/growth/table-scan.js', p7Deps, createRouteContext());

    // 6a. Unauthenticated Step-1 collision on an established Step-2 host NEVER leaks captureToken or rotates hash!
    const takeoverAttemptRes = response();
    await captureMod.namespace.default(
      {
        method: 'POST',
        headers: {},
        query: {},
        body: {
          step: 1,
          vertical: 'home_games',
          email: 'host@austinpoker.com',
          elapsedMs: 3200,
        },
      },
      takeoverAttemptRes
    );
    assert.equal(takeoverAttemptRes.statusCode, 200);
    assert.equal(takeoverAttemptRes.body.existingProtectedSession, true);
    assert.equal(
      takeoverAttemptRes.body.captureToken,
      undefined,
      'Unauthenticated Step-1 collision must NEVER return a live captureToken for an established host'
    );

    // 6b. request_commander_demo without captureToken is refused with 403
    const unauthDemoRes = response();
    await captureMod.namespace.default(
      {
        method: 'POST',
        headers: {},
        query: {},
        body: {
          action: 'request_commander_demo',
          leadId: existingHostRow.id,
          preferredWindow: 'Morning',
        },
      },
      unauthDemoRes
    );
    assert.equal(unauthDemoRes.statusCode, 403);

    // 6c. unsubscribe.js HEAD returns 200 without mutating; GET invalid token returns text/html; Owner email is immune; GET suppressed triage renders POST confirmation form
    const headUnsubRes = response();
    await unsubMod.namespace.default({ method: 'HEAD', headers: {}, query: {} }, headUnsubRes);
    assert.equal(headUnsubRes.statusCode, 200);
    assert.equal(suppressionsWritten.length, 0);

    const badGetUnsubRes = response();
    await unsubMod.namespace.default(
      { method: 'GET', headers: { accept: 'text/html' }, query: { t: 'invalid.token' } },
      badGetUnsubRes
    );
    assert.equal(badGetUnsubRes.statusCode, 400);
    assert.match(String(badGetUnsubRes.headers['content-type'] || badGetUnsubRes.headers['Content-Type'] || ''), /text\/html/i);

    const ownerUnsubTok = tokens.issueGrowthUnsubscribeToken('email:owner-protected@smarter.poker');
    const ownerUnsubRes = response();
    await unsubMod.namespace.default(
      { method: 'POST', headers: {}, query: { t: ownerUnsubTok }, body: { t: ownerUnsubTok } },
      ownerUnsubRes
    );
    assert.equal(
      suppressionsWritten.length,
      0,
      'Platform owner email must NEVER be inserted into growth_suppressions'
    );

    const suppressTriageTok = tokens.issueOwnerLeadTriageToken({
      leadTable: 'captured',
      leadId: existingHostRow.id,
      action: 'suppressed',
    });
    const getSuppressTriageRes = response();
    await unsubMod.namespace.default(
      { method: 'GET', headers: { accept: 'text/html' }, query: { mode: 'owner_triage', t: suppressTriageTok } },
      getSuppressTriageRes
    );
    assert.equal(getSuppressTriageRes.statusCode, 200);
    assert.equal(
      capturedTriageStatus,
      'new',
      'Scanner GET prefetch on suppressed owner_triage link must render confirmation form without mutating triage_status'
    );
    assert.match(String(getSuppressTriageRes.rawBody || getSuppressTriageRes.body || ''), /<form[^>]+method="POST"/i);

    const postSuppressTriageRes = response();
    await unsubMod.namespace.default(
      {
        method: 'POST',
        headers: { accept: 'text/html' },
        query: { mode: 'owner_triage', t: suppressTriageTok },
        body: { mode: 'owner_triage', t: suppressTriageTok, confirm: '1' },
      },
      postSuppressTriageRes
    );
    assert.equal(postSuppressTriageRes.statusCode, 200);
    assert.equal(capturedTriageStatus, 'suppressed', 'Confirmed POST owner_triage must persist suppressed status');

    // 6d. Pre-clock QR scan invokes fn_growth_record_qr_scan RPC even when growth_live_clocks row did not exist yet (#62)
    const preClockQrRes = response();
    await scanMod.namespace.default(
      { method: 'GET', headers: {}, query: { code: 'HG-ROLL01', track: '1', src: 'qr_tent' } },
      preClockQrRes
    );
    assert.equal(preClockQrRes.statusCode, 200);
    assert.equal(rpcQrCalls, 1, 'Tracked QR scan must invoke atomic fn_growth_record_qr_scan RPC');

    // 6e. Signed 24h Roll-Call link (?rsvp=declined&rt=...) releases confirmed seat & promotes Waitlist Wanda (#61)
    const rollOutRes = response();
    await scanMod.namespace.default(
      {
        method: 'POST',
        headers: {},
        query: {},
        body: {
          action: 'rollcall_rsvp',
          code: 'HG-ROLL01',
          rsvp: 'OUT',
          rt: rollCallTok,
        },
      },
      rollOutRes
    );
    assert.equal(rollOutRes.statusCode, 200);
    assert.equal(rollGuests[0].seat_status, 'declined');
    assert.equal(rollGuests[1].seat_status, 'confirmed', 'Releasing seat via signed roll-call token must promote waitlist');
  }
});

test('Phase 8 Master Build & Forensic Hardening (#65-#71): Multi-Source Cloud Harvester + Telemetry Canary, B2B Synthesizer, >24h Whale SLA Queue, 2FA Direct Follow-Ups & Protected Timeline Keys, Universal Recurring RRULE .ics, 501(c)(3) Sponsor CSV Export, Closed-Loop ?table/?player/?ref Conversion & Claimed Standings, 4-Up Table-Tents, Rail Recovery, 88th MCP Tool, and Vercelignore Headroom', async () => {
  const engine = await import('../src/lib/growth/pokerLeadEngine.mjs');
  const lifecycle = await import('../src/lib/growth/growthEventLifecycle.server.mjs');
  const pendingGrowth = await import('../src/lib/auth/pendingSignupCodes.mjs');
  const tokens = await import('../src/lib/growth/pokerLeadTokens.server.mjs');
  const { createRouteContext, loadModule, response } = await import('./helpers/api-route-vm.mjs');
  const { handleMcpRpc, MCP_TOOLS } = await import('../src/lib/mcp/mcpServer.mjs');
  const { MCP_TOOLS_COUNT } = await import('../src/lib/mcp/mcpToolCount.mjs');
  const { validateWorkingTree } = await import('../scripts/ci/check-vercelignore-parity.mjs');

  // 1. Phase 8 Migration Lineage & Native StackExchange / HackerNews / Claimed Standings Promotion
  const p8MigPath = join(REPO_ROOT, 'supabase/migrations/20261230014607_poker_growth_lead_engine_phase8.sql');
  assert.equal(existsSync(p8MigPath), true, 'Phase 8 migration file must exist');
  const p8Sql = readFileSync(p8MigPath, 'utf8');
  assert.match(p8Sql, /'stackexchange'/);
  assert.match(p8Sql, /'hackernews'/);
  assert.match(p8Sql, /'qa_question'/);
  assert.match(p8Sql, /'venue_b2b'/);
  assert.match(p8Sql, /claimed_user_id/);
  assert.match(p8Sql, /claimed_at/);
  assert.match(p8Sql, /fn_growth_link_table_or_social_conversion/);
  const installedHist = JSON.parse(readFileSync(join(REPO_ROOT, 'supabase/history/installed-after-baseline.json'), 'utf8'));
  assert.equal(installedHist.files.some((f) => f.installedVersion === '20261230014607'), true);

  // 2. Native Platform Promotion & Agile Planning-Poker False-Positive Rejection (#1, #67)
  assert.equal(engine.toDbSocialPlatform('stackexchange'), 'stackexchange');
  assert.equal(engine.toDbSocialPlatform('hackernews'), 'hackernews');
  assert.equal(engine.toDbSocialSourceKind('qa_question'), 'qa_question');
  assert.equal(engine.toDbSocialSourceKind('venue_b2b'), 'venue_b2b');
  assert.equal(engine.isAgilePlanningPokerNoise('Show HN: Planning Poker for Scrum sprint planning and Jira story points'), true);
  assert.equal(engine.isAgilePlanningPokerNoise('Hosting a 2-table Texas Holdem home game tonight and need a TV blind timer'), false);

  const liveRemSrc = readFileSync(join(REPO_ROOT, 'pages/api/cron/live-reminders.js'), 'utf8');
  assert.match(liveRemSrc, /'stackexchange'/, 'live-reminders.js mode=growth-ingest must natively allow stackexchange (#67)');
  assert.match(liveRemSrc, /'hackernews'/, 'live-reminders.js mode=growth-ingest must natively allow hackernews (#67)');

  // 3. Multi-Source Cloud Harvester + Per-Source Telemetry & Zero-Yield Canary (#1, #20)
  const upsertedSocialRows = [];
  const loggedCronHealth = [];
  const mockHarvesterSb = {
    from(table) {
      if (table === 'growth_social_leads') {
        return {
          upsert(rows) {
            for (const row of Array.isArray(rows) ? rows : [rows]) {
              upsertedSocialRows.push({ ...row, id: 'lead-' + upsertedSocialRows.length });
            }
            return {
              select: async () => ({ data: rows, error: null }),
            };
          },
          select() {
            const chain = {
              is: () => chain,
              neq: () => chain,
              eq: () => chain,
              gte: () => chain,
              order: () => chain,
              limit: async () => ({ data: upsertedSocialRows.slice(0, 5), error: null }),
            };
            return chain;
          },
          update(changes) {
            return { eq(column, id) {
              assert.equal(column, 'id');
              const lead = upsertedSocialRows.find(row => row.id === id);
              assert.ok(lead, 'only an actual returned lead can be marked digested');
              return { select: async fields => {
                assert.equal(fields, 'id');
                Object.assign(lead, changes);
                return { data: [{ id }], error: null };
              } };
            } };
          },
        };
      }
      if (table === 'cron_health_log') {
        return {
          upsert(row) {
            loggedCronHealth.push(row);
            return {
              select: async () => ({ data: [row], error: null }),
            };
          },
        };
      }
      if (table === 'growth_captured_leads') {
        return {
          select() {
            const chain = {
              is: () => chain,
              neq: () => chain,
              gte: () => chain,
              order: () => chain,
              limit: async () => ({ data: [], error: null }),
            };
            return chain;
          },
        };
      }
      return {
        select() {
          const chain = { eq: () => chain, limit: async () => ({ data: [], error: null }) };
          return chain;
        },
      };
    },
  };

  const mockHarvesterFetch = async (url) => {
    const u = String(url);
    if (u.includes('reddit.com')) {
      return { ok: false, status: 403, text: async () => 'Forbidden', json: async () => ({}) };
    }
    if (u.includes('itunes.apple.com')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          feed: {
            entry: [
              { title: { label: 'ClubGG App' } },
              {
                id: { label: '99112233' },
                author: { name: { label: 'FrustratedClubHost' } },
                title: { label: 'ClubGG keeps lagging during our poker club tournament' },
                content: { label: 'Our 30-player Friday Holdem poker club hates laggy app disconnects and coin upsells.' },
              },
            ],
          },
        }),
      };
    }
    if (u.includes('api.stackexchange.com')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          items: [
            {
              question_id: 77401,
              title: 'Best blind structure timer for a 20-player home game poker tournament?',
              body: '<p>Running our monthly Texas Hold&#39;em home game tonight in Austin, TX and need a projector blind clock.</p>',
              tags: ['home-games', 'tournaments'],
              owner: { display_name: 'AustinFloorTD' },
            },
          ],
        }),
      };
    }
    if (u.includes('hn.algolia.com')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          hits: [
            {
              objectID: '9001',
              title: 'Planning Poker for Scrum sprint planning and Jira story points',
              story_text: 'Estimate agile tickets.',
              author: 'scrum_bot',
            },
            {
              objectID: '9002',
              title: 'Ask HN: Clean browser blind timer and RSVP waitlist for a weekly poker home game?',
              story_text: 'Hosting 18 players for Friday No-Limit Holdem poker and tired of spreadsheets.',
              author: 'hn_poker_host',
            },
          ],
        }),
      };
    }
    if (u.includes('pokernews.com') || u.includes('cardplayer.com')) {
      const xml = `<?xml version="1.0"?><rss version="2.0"><channel><item><title>Regional Charity Poker Tournament Raises Record Support</title><link>https://www.pokernews.com/news/2026/12/charity-poker-gala.htm</link><description>Nonprofit charity poker tournament director guide for 12-table fundraisers.</description></item></channel></rss>`;
      return { ok: true, status: 200, text: async () => xml };
    }
    return { ok: false, status: 404, text: async () => '', json: async () => ({}) };
  };

  const harvestRes = await lifecycle.runHourlyPublicLeadHarvesterAndDigest(mockHarvesterSb, {
    dryRun: false,
    referenceDate: new Date('2026-12-30T18:05:00.000Z'), // 12:05 PM America/Chicago (Noon scheduled digest window)
    fetchImpl: mockHarvesterFetch,
    notifyFn: async () => ({ ok: true }),
  });
  assert.equal(harvestRes.ok, true);
  assert.ok(harvestRes.emailedSocialCount > 0);
  assert.equal(upsertedSocialRows.filter(row => row.hourly_digest_included_at).length, harvestRes.emailedSocialCount);
  assert.ok(upsertedSocialRows.some((r) => r.platform === 'stackexchange' && r.source_kind === 'qa_question'));
  assert.ok(upsertedSocialRows.some((r) => r.platform === 'hackernews'));
  assert.ok(!upsertedSocialRows.some((r) => r.author_handle === 'scrum_bot'), 'Agile planning poker noise must be rejected');
  assert.ok(upsertedSocialRows.some((r) => r.source_kind === 'rss_feed'));
  assert.ok(harvestRes.sourceTelemetry?.stackexchange?.accepted >= 1);
  assert.ok(harvestRes.sourceTelemetry?.hackernews?.accepted >= 1);
  assert.equal(harvestRes.sourceTelemetry?.reddit?.status, 'blocked_403');
  assert.ok(loggedCronHealth.some((c) => c.cron_name === 'growth-lead-harvester' && c.metadata?.sourceTelemetry));

  // 4. First-Party B2B Venue & Upcoming Series Synthesizer (#9 — zero room-0 fabrication, zero private columns)
  const mockB2bSb = {
    from(table) {
      if (table === 'poker_venues') {
        return {
          select(cols) {
            assert.doesNotMatch(cols, /\b(email|claimed_by|primary_contact_id)\b/, 'B2B synthesizer must never select private venue columns');
            const chain = {
              eq: () => chain,
              limit: async () => ({
                data: [
                  { id: 101, name: 'Lone Star Card House', slug: 'lone-star-card-house', city: 'Austin', state: 'TX', poker_tables: 24, is_claimed: false, commander_enabled: false, is_active: true, is_suppressed: false },
                  { id: 102, name: 'Unlisted Slug Room', slug: null, city: 'Dallas', state: 'TX', poker_tables: 12, is_claimed: false, commander_enabled: false, is_active: true, is_suppressed: false },
                ],
                error: null,
              }),
            };
            return chain;
          },
        };
      }
      if (table === 'growth_venue_demand') {
        return {
          select() {
            const chain = {
              order: () => chain,
              limit: async () => ({
                data: [{ venue_slug: 'lone-star-card-house', venue_name: 'Lone Star Card House', city: 'Austin', state: 'TX', player_request_count: 14 }],
                error: null,
              }),
            };
            return chain;
          },
        };
      }
      if (table === 'poker_series') {
        return {
          select() {
            const chain = {
              gte: () => chain,
              lte: () => chain,
              order: () => chain,
              limit: async () => ({
                data: [{ id: 501, series_name: 'Texas Winter Poker Open', tour: 'Independent', venue_name: 'Lone Star Card House', city: 'Austin', state: 'TX', start_date: '2027-01-20', end_date: '2027-01-28', event_count: 18, is_suppressed: false }],
                error: null,
              }),
            };
            return chain;
          },
        };
      }
      return { select: () => ({ limit: async () => ({ data: [], error: null }) }) };
    },
  };
  const b2bOpps = await lifecycle.synthesizeFirstPartyB2BOpportunities(mockB2bSb, {
    limit: 10,
    referenceDate: new Date('2026-12-30T12:00:00Z'),
  });
  const b2bFlat = Array.isArray(b2bOpps)
    ? b2bOpps
    : [...(b2bOpps?.venues || []), ...(b2bOpps?.series || [])];
  assert.ok(b2bFlat.length >= 2);
  for (const opp of b2bFlat) {
    assert.doesNotMatch(String(opp.claimUrl || ''), /room-\d+/i, 'Must never fabricate room-0 venue slugs');
  }
  assert.ok(b2bFlat.some((o) => String(o.claimUrl).includes('venue=lone-star-card-house')));

  // 5. >24h Uncontacted Whale & Demo SLA Escalation Queue (#19)
  const nowMs = Date.parse('2026-12-30T15:00:00Z');
  const slaRows = lifecycle.computeWhaleSlaEscalations(
    [
      { id: 'whale-overdue', email: 'director@austinrotary.org', display_name: 'Rotary Gala TD', organization_name: 'Austin Rotary', vertical: 'charities', whale_score: 92, triage_status: 'new', created_at: '2026-12-28T10:00:00Z', tool_config: {} },
      { id: 'whale-contacted', email: 'done@club.org', whale_score: 95, triage_status: 'contacted', created_at: '2026-12-28T10:00:00Z', tool_config: {} },
      { id: 'whale-fresh', email: 'fresh@club.org', whale_score: 90, triage_status: 'new', created_at: '2026-12-30T10:00:00Z', tool_config: {} },
      { id: 'whale-probe', email: 'probe@audit.smarter.poker', whale_score: 99, triage_status: 'new', created_at: '2026-12-27T10:00:00Z', tool_config: {} },
    ],
    { nowMs }
  );
  assert.equal(slaRows.length, 1);
  assert.equal(slaRows[0].id, 'whale-overdue');
  assert.ok(slaRows[0].hoursWaiting >= 50);

  // 6. Step-2 Protected Timeline Keys (#68) & Universal Recurring RRULE .ics (#11)
  const captureSrc = readFileSync(join(REPO_ROOT, 'pages/api/growth/capture.js'), 'utf8');
  assert.match(captureSrc, /'inboundSmsReplies'/, 'capture.js PROTECTED_STEP1_TOOL_KEYS must preserve inboundSmsReplies (#68)');
  assert.match(captureSrc, /'outboundFollowups'/, 'capture.js PROTECTED_STEP1_TOOL_KEYS must preserve outboundFollowups (#68)');
  assert.match(captureSrc, /'targetRaiseDollars'/, 'capture.js PROTECTED_STEP1_TOOL_KEYS must preserve targetRaiseDollars');

  const icsMod = await loadModule(
    'pages/api/calendar/charity-event.ics.js',
    {
      apiSupabase: { getServiceSupabase: () => null },
      apiRateLimit: { applyRateLimit: () => true, LIMITS: { read: {}, write: {} } },
      apiErrorHandler: { reportApiError() {} },
      pokerLeadEngine: engine,
      'pokerLeadTokens.server': tokens,
    },
    createRouteContext()
  );
  const { buildGameNightCalendarIcs } = icsMod.namespace;

  const weeklyIcs = buildGameNightCalendarIcs({
    tableCode: 'BL-AUSTIN9',
    title: 'Thursday Taproom Poker League',
    organizationName: 'Draught House Pub',
    city: 'Austin',
    state: 'TX',
    eventDate: '2027-01-07',
    recurrence: 'weekly',
  });
  assert.match(weeklyIcs, /BEGIN:VCALENDAR/);
  assert.match(weeklyIcs, /RRULE:FREQ=WEEKLY;BYDAY=TH/);
  assert.match(weeklyIcs, /BEGIN:VALARM/);
  assert.match(weeklyIcs, /TRIGGER:-PT60M/);
  assert.match(weeklyIcs, /https:\/\/smarter\.poker\/table-scan\/BL-AUSTIN9/);

  const biweeklyIcs = buildGameNightCalendarIcs({
    tableCode: 'HG-FRIDAY2',
    title: 'Biweekly Garage Holdem',
    eventDate: '2027-01-08',
    recurrence: 'biweekly',
  });
  assert.match(biweeklyIcs, /RRULE:FREQ=WEEKLY;INTERVAL=2/);

  // 7. Host-Authenticated 501(c)(3) Charity Sponsor CSV Export (#21 — 403 unauth, legacy PIN & formula-injection guard)
  const organizerCapToken = tokens.issueProgressiveCaptureToken('lead-org-csv-1', 'charities');
  const organizerCapHash = tokens.hashProgressiveCaptureToken(organizerCapToken);
  const charityMod = await loadModule(
    'pages/api/growth/charity-event.js',
    {
      pokerLeadEngine: engine,
      'pokerLeadTokens.server': tokens,
      apiRateLimit: { LIMITS: { read: {}, write: {} }, applyRateLimit: () => true },
      apiErrorHandler: { reportApiError: () => {} },
      'growthReceiptDelivery.server': { sendGrowthCaptureReceipt: async () => ({ ok: true }) },
      apiSupabase: {
        getServiceSupabase: () => ({
          from(table) {
            if (table === 'growth_charity_events') {
              return {
                select() {
                  const chain = {
                    eq: () => chain,
                    limit: async () => ({
                      data: [
                        {
                          id: 'cev-1',
                          slug: 'austin-lions-gala-2027',
                          table_code: 'CH-CSV888',
                          organizer_lead_id: 'lead-org-csv-1',
                          organization_name: 'Austin Lions Foundation',
                          event_title: 'Lions Charity Gala',
                          suggested_buyin_dollars: 120,
                          table_sponsor_dollars: 500,
                          prize_mode: 'prize_in_kind',
                          is_public: true,
                        },
                      ],
                      error: null,
                    }),
                  };
                  return chain;
                },
              };
            }
            if (table === 'growth_captured_leads') {
              return {
                select(cols) {
                  const isChildQuery = cols.includes('assigned_table_number');
                  const chain = {
                    eq: () => chain,
                    order: () => chain,
                    limit: async () =>
                      isChildQuery
                        ? {
                            data: [
                              {
                                id: 'sp-1',
                                created_at: '2026-12-30T01:00:00Z',
                                role_type: 'sponsor',
                                display_name: '=CMD("calc")',
                                organization_name: 'Lone Star Motors',
                                email: 'sponsor@lonestarmotors.com',
                                phone_e164: '+15125550188',
                                seat_status: 'confirmed',
                                assigned_table_number: 2,
                                table_code: 'CH-SPON02',
                                tool_config: { pledgeType: 'table_sponsor', tableNumber: 2 },
                              },
                            ],
                            error: null,
                          }
                        : {
                            data: [
                              {
                                id: 'lead-org-csv-1',
                                table_code: 'CH-CSV888',
                                capture_token_hash: organizerCapHash,
                                tool_config: { hostPin: '7744' },
                              },
                            ],
                            error: null,
                          },
                  };
                  return chain;
                },
              };
            }
            return {
              select() {
                const chain = { eq: () => chain, limit: async () => ({ data: [], error: null }) };
                return chain;
              },
            };
          },
        }),
      },
    },
    createRouteContext()
  );

  const unauthCsvRes = response();
  await charityMod.namespace.default(
    { method: 'POST', headers: {}, query: {}, body: { action: 'export_sponsors_csv', slug: 'austin-lions-gala-2027' } },
    unauthCsvRes
  );
  assert.equal(unauthCsvRes.statusCode, 403, 'Unauthenticated sponsor CSV export must fail closed with 403');

  const wrongPinCsvRes = response();
  await charityMod.namespace.default(
    { method: 'POST', headers: {}, query: {}, body: { action: 'export_sponsors_csv', slug: 'austin-lions-gala-2027', hostPin: '0000' } },
    wrongPinCsvRes
  );
  assert.equal(wrongPinCsvRes.statusCode, 403, 'Wrong Host PIN sponsor CSV export must fail closed with 403');

  const legacyPinCsvRes = response();
  await charityMod.namespace.default(
    { method: 'POST', headers: {}, query: {}, body: { action: 'export_sponsors_csv', slug: 'austin-lions-gala-2027', hostPin: '7744' } },
    legacyPinCsvRes
  );
  assert.equal(legacyPinCsvRes.statusCode, 200, 'Valid Host PIN (including legacy tool_config.hostPin) must export CSV');
  const csvText = String(legacyPinCsvRes.rawBody || legacyPinCsvRes.body || '');
  assert.match(csvText, /Recorded_At,Record_Type,Display_Name/);
  assert.match(csvText, /'=CMD\(""calc""\)/, 'Formula injection cells starting with = must be neutralized with leading apostrophe');
  assert.match(csvText, /Lone Star Motors/);
  assert.match(csvText, /500/);

  // 8. Closed-Loop ?table=<CODE>&player=<name> Context, Claimed Standings Privacy (#70), and Gala TV Goal Persistence (#71)
  assert.equal(pendingGrowth.buildGrowthTableReturnHref('BL-SEASON', 'Alice Ace'), '/league/BL-SEASON?player=Alice%20Ace');
  assert.equal(pendingGrowth.buildGrowthTableReturnHref('HG-849201', ''), '/table-scan/HG-849201');

  const cutlineWithClaim = engine.computeLeaguePlayoffCutline(
    [
      {
        display_name: 'Alice Ace',
        season_points: 240,
        wins_count: 2,
        claimed_at: '2026-12-30T01:00:00Z',
        claimed_user_id: '11111111-2222-3333-4444-555555555555',
      },
      {
        display_name: 'Bob King',
        season_points: 180,
        wins_count: 1,
        claimed_at: null,
      },
    ],
    9
  );
  assert.equal(cutlineWithClaim[0].isClaimed, true);
  assert.equal('claimed_user_id' in cutlineWithClaim[0], false, 'computeLeaguePlayoffCutline must strip claimed_user_id UUIDs (#70)');
  assert.equal(cutlineWithClaim[1].isClaimed, false);

  const clockSyncSrc = readFileSync(join(REPO_ROOT, 'pages/api/growth/clock-sync.js'), 'utf8');
  assert.match(clockSyncSrc, /set_fundraising_goal/, 'clock-sync.js must guard set_fundraising_goal as host-only (#71)');
  assert.match(clockSyncSrc, /target_raise_dollars/, 'clock-sync.js must persist target_raise_dollars in clock metadata (#71)');
  assert.match(clockSyncSrc, /claimed_at/, 'clock-sync.js must select claimed_at so live refreshes preserve Verified Claimed Profile badges (#70)');

  // 9. 88th Zero-Auth MCP Tool (generate_recurring_game_night_kit) & Discovery Parity (#18)
  assert.equal(MCP_TOOLS_COUNT, 91);
  assert.equal(MCP_TOOLS.length, 91);
  const kitRpc = await handleMcpRpc({
    jsonrpc: '2.0',
    id: 801,
    method: 'tools/call',
    params: {
      name: 'generate_recurring_game_night_kit',
      arguments: {
        vertical: 'bar_leagues',
        gameTitle: 'Austin Thursday Pub League',
        expectedPlayers: 18,
        maxSeatsPerTable: 9,
        buyInDollars: 0,
        recurrence: 'weekly',
        dayOfWeek: 'Thursday',
        playerNames: ['Alice', 'Bob', 'Carlos', 'Diana', 'Evan', 'Fiona', 'Gabe', 'Hannah', 'Ian', 'Julia'],
        tableCode: 'BL-KIT888',
      },
    },
  });
  const kitPayload = JSON.parse(kitRpc.result.content[0].text);
  assert.equal(kitPayload.tableCode, 'BL-KIT888');
  assert.match(kitPayload.icsSubscriptionUrl, /\/api\/calendar\/charity-event\.ics\?code=BL-KIT888/);
  assert.match(kitPayload.printable4UpTableTentUrl, /\/table-tent\/BL-KIT888\?layout=4up/);
  assert.match(kitPayload.rainoutRescueClubArenaUrl, /\/hub\/club-arena\?rescue=1&table=BL-KIT888/);
  assert.ok(
    Array.isArray(kitPayload.blindStructurePreview?.blindLevels) &&
      kitPayload.blindStructurePreview.blindLevels.length >= 4
  );
  assert.equal(kitPayload.seatDraw.totalSeated, 10);

  // 10. UI Contracts (#4, #7, #8, #12, #13, #14) & .vercelignore Headroom (< 13,650 / 14,000, #17)
  const signupSrc = readFileSync(join(REPO_ROOT, 'pages/auth/signup.js'), 'utf8');
  assert.match(signupSrc, /data-testid="growth-table-signup-banner"/);
  assert.match(signupSrc, /data-testid="growth-table-return-cta"/);
  assert.match(signupSrc, /data-testid="club-invite-dm-btn"/, 'Must preserve PR #5206 host DM button');

  const tentSrc = readFileSync(join(REPO_ROOT, 'src/components/growth/clients/TableTentClient.jsx'), 'utf8');
  assert.match(tentSrc, /4-Up Cut Sheet/);
  assert.match(tentSrc, /Wi-Fi/);

  const scanUiSrc = readFileSync(join(REPO_ROOT, 'src/components/growth/clients/TableScanClient.jsx'), 'utf8');
  assert.match(scanUiSrc, /\/hub\/club-arena\?rescue=1&table=/);
  assert.match(scanUiSrc, /utm_medium=rail_recovery/);

  const bridgeSrc = readFileSync(join(REPO_ROOT, 'src/components/growth/GrowthContextualSeoBridge.jsx'), 'utf8');
  assert.match(bridgeSrc, /world_hub_internal/);
  assert.match(bridgeSrc, /tool_bridge/);

  const parity = validateWorkingTree(REPO_ROOT);
  assert.equal(
    parity.violations.length,
    0,
    `.vercelignore parity failed: ${JSON.stringify(parity.violations)}`
  );
  assert.ok(
    parity.includedCount > 0 && parity.includedCount < 13650,
    `Expected Vercel upload headroom < 13,650 / 14,000 files, got ${parity.includedCount}`
  );
});

test('Phase 9 Master Build & Forensic Hardening (#73-#79): Multi-Vertical News/Creator Harvesters, Competitor Standings Importer, Bidirectional Rainout Rescue, +24h Step-1 Recovery, Charity Vendor RFP, City Demand RPC, /recap/[code], /embed/local-poker-nights, VIP Pass OG, 89th MCP Tool, and 4-Mode Cron Telemetry', async () => {
  const engine = await import('../src/lib/growth/pokerLeadEngine.mjs');
  const { handleMcpRpc } = await import('../src/lib/mcp/mcpServer.mjs');
  // 1. Phase 9 Postgres migration & schema lineage parity
  const mig9Path = join(REPO_ROOT, 'supabase/migrations/20261230052657_poker_growth_lead_engine_phase9.sql');
  assert.equal(existsSync(mig9Path), true);
  const mig9Sql = readFileSync(mig9Path, 'utf8');
  assert.match(mig9Sql, /google_news/);
  assert.match(mig9Sql, /bing_news/);
  assert.match(mig9Sql, /twoplustwo/);
  assert.match(mig9Sql, /news_event/);
  assert.match(mig9Sql, /forum_thread/);
  assert.match(mig9Sql, /step1_recovery_sent_at/);
  assert.match(mig9Sql, /vendor_rfp_requested/);
  assert.match(mig9Sql, /rescue_announced_at/);
  assert.match(mig9Sql, /last_recap_at/);
  assert.match(mig9Sql, /CREATE FUNCTION public\.fn_growth_record_city_demand\(/);
  assert.match(mig9Sql, /REVOKE ALL ON FUNCTION public\.fn_growth_record_city_demand\(text, text, text, text\) FROM PUBLIC, anon, authenticated;/);

  const histRaw = readFileSync(join(REPO_ROOT, 'supabase/history/installed-after-baseline.json'), 'utf8');
  assert.match(histRaw, /20261230052657_poker_growth_lead_engine_phase9\.sql/);

  // 2. Promoted platforms/source_kinds & non-poker false-positive filtering (#1, #2, #77, #79)
  assert.equal(engine.toDbSocialPlatform('google_news'), 'google_news');
  assert.equal(engine.toDbSocialPlatform('bing_news'), 'bing_news');
  assert.equal(engine.toDbSocialPlatform('twoplustwo'), 'twoplustwo');
  assert.equal(engine.toDbSocialSourceKind('news_event'), 'news_event');
  assert.equal(engine.toDbSocialSourceKind('forum_thread'), 'forum_thread');

  assert.equal(engine.isNonPokerHarvestNoise('Scrum Sprint Planning Poker Jira Story Points'), true);
  assert.equal(engine.isNonPokerHarvestNoise("Beyonce Texas Hold 'Em Grammy Song Chart"), true);
  assert.equal(engine.isNonPokerHarvestNoise('Strip poker party game'), true);
  assert.equal(engine.isNonPokerHarvestNoise('Austin Rotary 501(c)(3) Charity Poker Tournament Gala'), false);
  assert.equal(engine.isNonPokerHarvestNoise('Tuesday Free Bar Poker League & Pub Poker Night'), false);

  // Ensure every default creator query/channel avoids unverified 503 YouTube channel_ids (#79)
  assert.equal(
    engine.NEWS_ORGANIZER_HARVEST_QUERIES.some((q) => q.defaultVertical === 'creators'),
    true
  );
  for (const ch of engine.CREATOR_YOUTUBE_HARVEST_CHANNELS) {
    assert.ok(typeof ch.feedUrl === 'string' && ch.feedUrl.startsWith('https://'), 'Default creator channel must use live-verified HTTPS feedUrl (#79)');
  }

  // Offline news & creator XML harvester verification across all 4 previously zero-yield verticals
  const mockRssFetch = async (url) => {
    const u = String(url);
    const body = u.includes('charity')
      ? `<?xml version="1.0"?><rss><channel><item><title>Dallas Rotary Charity Poker Tournament Fundraiser Announced</title><link>https://example.org/dallas-charity-gala</link><description>Annual 120-player nonprofit charity poker tournament fundraiser in Dallas TX.</description><source>Dallas News</source></item><item><title>Beyonce Texas Hold 'Em tops Grammy country song chart</title><link>https://example.org/beyonce-song</link><description>Album lyrics and Billboard chart update.</description></item></channel></rss>`
      : u.includes('bar+poker') || u.includes('bar%20poker') || u.includes('pub+poker') || u.includes('pub%20poker')
        ? `<?xml version="1.0"?><rss><channel><item><title>Columbus Tuesday Free Bar Poker League Season Kickoff</title><link>https://example.org/columbus-bar-league</link><description>Weekly pub poker night launching across 6 sports bars.</description></item></channel></rss>`
        : u.includes('college')
          ? `<?xml version="1.0"?><rss><channel><item><title>University Poker Club Hosts Fall Semester Championship</title><link>https://example.org/campus-poker</link><description>Student college poker club tournament series.</description></item></channel></rss>`
          : u.includes('casino')
            ? `<?xml version="1.0"?><rss><channel><item><title>Denver Casino Night Fundraiser &amp; Poker Table Rental Demand</title><link>https://example.org/denver-vendor</link><description>Corporate casino night fundraiser event poker table rental packages.</description></item></channel></rss>`
            : `<?xml version="1.0"?><rss><channel><item><title>Live Poker Vlog &amp; Streamer Home Game Freeroll</title><link>https://example.org/poker-vlog-stream</link><description>Poker vlogger and twitch poker community freeroll night.</description></item></channel></rss>`;
    return { ok: true, status: 200, text: async () => body };
  };
  const newsRes = await engine.harvestPublicNewsOrganizerLeads({ fetchImpl: mockRssFetch });
  assert.equal(newsRes.ok, true);
  const harvestedVerts = new Set(newsRes.leads.map((l) => l.vertical));
  assert.equal(harvestedVerts.has('charities'), true);
  assert.equal(harvestedVerts.has('bar_leagues'), true);
  assert.equal(harvestedVerts.has('college_corporate'), true);
  assert.equal(harvestedVerts.has('casino_vendors'), true);
  assert.equal(harvestedVerts.has('creators'), true);
  assert.equal(newsRes.leads.some((l) => /beyonce/i.test(l.raw_text)), false);

  const creatorRes = await engine.harvestPublicCreatorYoutubeLeads({ fetchImpl: mockRssFetch });
  assert.equal(creatorRes.ok, true);
  assert.ok(creatorRes.leads.length >= 1);
  assert.equal(creatorRes.leads[0].vertical, 'creators');

  // 3. Competitor Standings Migration Importer (#12)
  const parsedStandings = engine.parseCompetitorStandingsImport(
    [
      'Player,Points,Games,Wins,Podiums,Bounties',
      'Alice Ace,420,8,3,5,7',
      '=cmd|Bob King,315,7,1,4,2',
      'Alice Ace,400,6,2,3,1',
    ].join('\n')
  );
  assert.equal(parsedStandings.ok, true);
  assert.equal(parsedStandings.importedCount, 2);
  assert.equal(parsedStandings.rows[0].season_points, 420);
  assert.equal(parsedStandings.rows[1].display_name.startsWith('='), false, 'Must neutralize spreadsheet formula injection');

  // 4. Admin UI & Ingest Forensic Guards (#75, #76, #77, #78)
  const adminUiSrc = readFileSync(join(REPO_ROOT, 'src/components/growth/clients/AdminGrowthLeadsClient.jsx'), 'utf8');
  assert.match(adminUiSrc, /key:\s*'google_news'/, 'Admin UI must include google_news in CANONICAL_HARVESTER_SOURCES (#75)');
  assert.match(adminUiSrc, /key:\s*'bing_news'/, 'Admin UI must include bing_news in CANONICAL_HARVESTER_SOURCES (#75)');
  assert.match(adminUiSrc, /key:\s*'youtube_creators'/, 'Admin UI must include youtube_creators in CANONICAL_HARVESTER_SOURCES (#75)');
  assert.match(adminUiSrc, /entry\.metadata/, 'normalizeCronHealthPills must unwrap entry.metadata (#76)');
  assert.match(adminUiSrc, /step1RecoveryNudgesSent/, 'normalizeCronHealthPills must read step1RecoveryNudgesSent (#76)');
  assert.match(adminUiSrc, /mark_social_outreach_sent/, '1-click outreach accelerator must call mark_social_outreach_sent (#6)');
  assert.match(adminUiSrc, /unifiedB2BPipeline/, 'Admin UI must render Unified First-Party B2B & Marketplace Pipeline (#13)');

  const liveRemSrc = readFileSync(join(REPO_ROOT, 'pages/api/cron/live-reminders.js'), 'utf8');
  assert.match(liveRemSrc, /isNonPokerHarvestNoise\(rawText\)/, 'live-reminders growth-ingest must reject non-poker noise (#77)');
  assert.match(liveRemSrc, /recordGrowthCronModeTelemetry\('growth-event-reminders'/);
  assert.match(liveRemSrc, /recordGrowthCronModeTelemetry\('growth-morning-playbook'/);
  assert.match(liveRemSrc, /recordGrowthCronModeTelemetry\('growth-lead-ingest'/);

  const captureSrc = readFileSync(join(REPO_ROOT, 'pages/api/growth/capture.js'), 'utf8');
  assert.match(captureSrc, /'rfpTablesCount'/, 'PROTECTED_STEP1_TOOL_KEYS must preserve rfpTablesCount across Step 2 (#78)');
  assert.match(captureSrc, /'rfpDealersCount'/, 'PROTECTED_STEP1_TOOL_KEYS must preserve rfpDealersCount across Step 2 (#78)');
  assert.match(captureSrc, /vendor_rfp_requested/);

  // 5. Public Recap, Local Poker Nights Embed, OG VIP Pass, Organic Bridges & 89th MCP Tool (#4, #5, #8, #9, #10, #11, #16, #17, #18, #19, #20)
  const recapPageSrc = readFileSync(join(REPO_ROOT, 'pages/recap/[code].js'), 'utf8');
  assert.doesNotMatch(recapPageSrc, /\.maybeSingle\(\)/, 'pages/recap/[code].js must use .limit(1) array guard (#78)');
  assert.match(recapPageSrc, /circuit_code\.eq\.\$\{initialCode\}/, 'pages/recap/[code].js must support regional circuit recap codes (#78)');

  const localEmbedSrc = readFileSync(join(REPO_ROOT, 'pages/embed/local-poker-nights.js'), 'utf8');
  assert.match(localEmbedSrc, /isSyntheticEventToken|isSyntheticGrowthRow|isSyntheticGrowthRecord/, 'pages/embed/local-poker-nights.js must filter synthetic E2E probes (#78, #113)');
  assert.match(localEmbedSrc, /noindex, follow/);

  const podiumOgSrc = readFileSync(join(REPO_ROOT, 'pages/api/og/podium-card.js'), 'utf8');
  assert.match(podiumOgSrc, /vip_pass/);
  assert.doesNotMatch(podiumOgSrc, /#(fbbf24|f59e0b|eab308|a855f7|ec4899)/i);

  assert.equal(existsSync(join(REPO_ROOT, 'src/components/growth/UnclaimedVenueB2BClaimCard.jsx')), true);
  assert.equal(existsSync(join(REPO_ROOT, 'src/components/compare/CompareGrowthBridgeSection.jsx')), true);
  assert.equal(existsSync(join(REPO_ROOT, 'src/components/poker-series/SeriesOrganizerCrewBridge.jsx')), true);

  const embedsGallerySrc = readFileSync(join(REPO_ROOT, 'pages/tools/embeds.js'), 'utf8');
  assert.match(embedsGallerySrc, /\/embed\/local-poker-nights/);
  assert.match(embedsGallerySrc, /\/embed\/league-standings/);

  const mig89Rpc = await handleMcpRpc({
    jsonrpc: '2.0',
    id: 901,
    method: 'tools/call',
    params: {
      name: 'plan_poker_club_migration_and_local_demand',
      arguments: {
        sourcePlatform: 'pokerrrr2',
        vertical: 'bar_leagues',
        city: 'Austin',
        state: 'TX',
        playerCount: 24,
        rawStandingsSample: 'Player,Points,Wins\nAlice Ace,310,3\nBob King,245,1',
      },
    },
  });
  const mig89Payload = JSON.parse(mig89Rpc.result.content[0].text);
  assert.equal(mig89Payload.standingsPreview.length, 2);
  assert.match(mig89Payload.migrationLinks.startMigrationUrl, /\/start\/bar-league/);
  assert.match(mig89Payload.migrationLinks.clubArenaRescueUrl, /rescue=1/);
  assert.match(mig89Payload.migrationLinks.localPokerNightsEmbedUrl, /\/embed\/local-poker-nights/);

  // 6. Phase 9 Forensic CI & Build Hardening Guards (#80-#87)
  const directTokens = await import('../src/lib/growth/pokerLeadTokens.server.mjs');
  const directLifecycle = await import('../src/lib/growth/growthEventLifecycle.server.mjs');
  assert.equal(typeof directTokens.issueHostRolloverToken, 'function', 'pokerLeadTokens.server.mjs must directly export issueHostRolloverToken (#80)');
  assert.equal(typeof directTokens.verifyHostRolloverToken, 'function', 'pokerLeadTokens.server.mjs must directly export verifyHostRolloverToken (#80)');
  assert.equal(typeof directLifecycle.issueHostRolloverToken, 'function', 'growthEventLifecycle.server.mjs must re-export issueHostRolloverToken (#80)');
  assert.equal(typeof directLifecycle.verifyHostRolloverToken, 'function', 'growthEventLifecycle.server.mjs must re-export verifyHostRolloverToken (#80)');
  const rolloverTok = directTokens.issueHostRolloverToken({ tableCode: 'BL-ROLL99', leadId: 'lead-roll-99' });
  const rolloverVerified = directTokens.verifyHostRolloverToken(rolloverTok);
  assert.ok(rolloverVerified, 'verifyHostRolloverToken must return claim object for valid token');
  assert.equal(rolloverVerified.purpose, 'host_rollover');
  assert.equal(rolloverVerified.tableCode, 'BL-ROLL99');
  assert.equal(rolloverVerified.leadId, 'lead-roll-99');
  assert.equal(directTokens.verifyHostRolloverToken(`${rolloverTok}tampered`), null);

  const recapClientSrc = readFileSync(join(REPO_ROOT, 'src/components/growth/SessionRecapClient.jsx'), 'utf8');
  assert.doesNotMatch(recapClientSrc, /100%\s*free/i, 'SessionRecapClient.jsx must not use unclassified 100% Free claim (#84)');

  const venueDemandSrc = readFileSync(join(REPO_ROOT, 'pages/api/growth/venue-demand.js'), 'utf8');
  assert.doesNotMatch(venueDemandSrc, /LIMITS\.write/, 'venue-demand.js must use single named VENUE_SEARCH countedCaller budget (#85)');
  assert.match(venueDemandSrc, /countedCaller\(req,\s*VENUE_SEARCH/);

  assert.doesNotMatch(recapPageSrc, /\bfaqs\s*:/, 'pages/recap/[code].js must not pass empty inline faqs literal without FaqSection (#86)');

  const mcpServerSrc = readFileSync(join(REPO_ROOT, 'src/lib/mcp/mcpServer.mjs'), 'utf8');
  assert.match(
    mcpServerSrc,
    /\.in\('venue_key',\s*venueKeys\.slice\(0,\s*50\)\)/,
    'mcpServer.mjs plan_poker_club_migration_and_local_demand must slice venueKeys inline in .in() (#88)'
  );
});

test('Phase 10 End-to-End Forensic Root-Cause Hardening Suite (#99-#124): Entity-Before-Tag RSS Cleaning, Bing apiclick Unwrap, Geo Extraction, text[] RFP Matching, Scoped Unsubscribe Tokens, Rollover Hygiene, Client URL Sanitizers, Compare Vertical Overrides, & Embed SDK/oEmbed/Rewrite Parity', async () => {
  const engine = await import('../src/lib/growth/pokerLeadEngine.mjs');
  const directTokens = await import('../src/lib/growth/pokerLeadTokens.server.mjs');
  const directLifecycle = await import('../src/lib/growth/growthEventLifecycle.server.mjs');
  const { handleMcpRpc, MCP_TOOLS } = await import('../src/lib/mcp/mcpServer.mjs');
  const { OEMBED_CALCULATORS, OEMBED_GROWTH_WIDGETS } = await import('../pages/api/seo/oembed.js');

  // 1. Entity-before-tag XML/HTML cleaning (#99 — prevents <a href="https://news.google.com/..."> leak)
  const rawEscapedNews =
    '&lt;a href=&quot;https://news.google.com/rss/articles/CBMi123&quot;&gt;Junior League of Las Vegas invites all to charity poker tournament&lt;/a&gt;&amp;nbsp;&amp;nbsp;&lt;font color=&quot;#6f6f6f&quot;&gt;KSNV&lt;/font&gt; - Texas Hold&#8217;em';
  const cleanedNews = engine.cleanXmlOrHtmlToPlainText(rawEscapedNews);
  assert.doesNotMatch(cleanedNews, /<\s*(?:a|font)\b|href=/i, 'Must never leak decoded HTML anchor/font tags into raw_text (#99)');
  assert.doesNotMatch(cleanedNews, /&nbsp;/i, 'Must decode double-escaped &amp;nbsp; cleanly (#99)');
  assert.match(cleanedNews, /Junior League of Las Vegas/);

  // 2. Unified synthetic/QA probe detector (#99)
  assert.equal(engine.isSyntheticGrowthRecord({ slug: 'e2e-phase-8-foundation-4ntr4u-austin-a3b9', organization_name: 'E2E Phase 8 Foundation 4ntr4u' }), true);
  assert.equal(engine.isSyntheticGrowthRecord({ name: 'Home Games QA Walkthrough' }), true);
  assert.equal(engine.isSyntheticGrowthRecord({ name: 'Home Games QA Table' }), true);
  assert.equal(engine.isSyntheticGrowthRecord({ email: 'probe@audit.smarter.poker' }), true);
  assert.equal(engine.isSyntheticGrowthRecord({ slug: 'austin-rotary-charity-gala-2027', organization_name: 'Rotary Club of Austin' }), false);

  // 3. Deterministic US City & State geo extraction (#100)
  const pickGeo = (g) => ({ city: g.city, state: g.state });
  assert.deepEqual(
    {
      nv: pickGeo(engine.extractGeoFromPokerText('Junior League of Las Vegas invites all to charity poker tournament')),
      fl: pickGeo(engine.extractGeoFromPokerText('Rotary Club of Ormond Beach, Fla. to host charity poker tournament')),
      ca: pickGeo(engine.extractGeoFromPokerText('Santa Monica PAL Poker Tournament Raises $50K for Youth')),
      tx: pickGeo(engine.extractGeoFromPokerText('Girls Haven Casino Night fundraiser returns to Beaumont, Texas')),
      ambig: pickGeo(engine.extractGeoFromPokerText('Charity poker tournament raises $4,700 for Franklin County recreation projects')),
    },
    {
      nv: { city: 'Las Vegas', state: 'NV' },
      fl: { city: 'Ormond Beach', state: 'FL' },
      ca: { city: 'Santa Monica', state: 'CA' },
      tx: { city: 'Beaumont', state: 'TX' },
      ambig: { city: null, state: null },
    }
  );

  // 4. Bing apiclick.aspx URL unwrap, HTML WAF rejection, & Google News duplicate description dedupe (#100)
  const bingMockFetch = async (url) => {
    const u = String(url);
    if (u.includes('bing.com')) {
      assert.doesNotMatch(u, /\+OR\+|%20OR%20/i, 'Bing News RSS URLs must never use compound OR queries (#100)');
      return {
        ok: true,
        status: 200,
        text: async () =>
          `<?xml version="1.0"?><rss version="2.0" xmlns:News="https://www.bing.com/news"><channel><item><title>Ante4Autism Charity Poker Tournament at South Point Las Vegas</title><link>http://www.bing.com/news/apiclick.aspx?ref=FexRss&amp;tid=random-guid-999&amp;url=https%3a%2f%2fwww.pokernews.com%2fnews%2fante4autism-charity-poker.htm&amp;mkt=en-us</link><description>South Point in Las Vegas hosts annual charity poker tournament fundraiser.</description><News:Source>PokerNews</News:Source></item></channel></rss>`,
      };
    }
    return {
      ok: true,
      status: 200,
      text: async () =>
        `<?xml version="1.0"?><rss><channel><item><title>Rotary Club of Las Vegas hosts charity poker tournament - KSNV</title><link>https://news.google.com/rss/articles/CBMiTest1</link><description>&lt;a href=&quot;https://news.google.com/rss/articles/CBMiTest1&quot;&gt;Rotary Club of Las Vegas hosts charity poker tournament&lt;/a&gt;&amp;nbsp;&amp;nbsp;&lt;font color=&quot;#6f6f6f&quot;&gt;KSNV&lt;/font&gt;</description><source>KSNV</source></item></channel></rss>`,
    };
  };
  const p10News = await engine.harvestPublicNewsOrganizerLeads({ fetchImpl: bingMockFetch });
  assert.equal(p10News.ok, true);
  const bingLead = p10News.leads.find((l) => l.platform === 'bing_news');
  assert.ok(bingLead, 'Bing News non-OR query must yield parsed lead');
  assert.equal(bingLead.post_url, 'https://www.pokernews.com/news/ante4autism-charity-poker.htm', 'Must unwrap Bing apiclick.aspx url= param (#100)');
  assert.equal(bingLead.state, 'NV');
  const gLead = p10News.leads.find((l) => l.platform === 'google_news');
  assert.ok(gLead);
  assert.doesNotMatch(gLead.raw_text, /<a\b|href=/i);
  assert.equal((gLead.raw_text.match(/Rotary Club of Las Vegas/g) || []).length, 1, 'Must not stutter duplicate Google News headline+description (#100)');

  // 5. Creator non-UC channel_id URL safety & poker signal filter (#100)
  const p10Creators = await engine.harvestPublicCreatorYoutubeLeads({
    fetchImpl: async () => ({
      ok: true,
      status: 200,
      text: async () =>
        `<?xml version="1.0"?><rss><channel><item><title>Las Vegas Craps Table Minimums Survey</title><link>https://vegasadvantage.com/craps-survey/</link><description>Craps and roulette minimums on the Strip.</description></item><item><title>Poker Vlog Community Home Game &amp; PLO Streamer Night</title><link>https://rec.poker/events/plo-streamer-night/</link><description>Weekly twitch poker community home game freeroll.</description></item></channel></rss>`,
    }),
  });
  assert.equal(p10Creators.leads.some((l) => /craps/i.test(l.raw_text)), false, 'Must filter non-poker casino articles in creator harvester (#100)');
  for (const cl of p10Creators.leads) {
    assert.doesNotMatch(String(cl.author_url || ''), /youtube\.com\/channel\/(?!UC[A-Za-z0-9_-]{20,})/i, 'Must never fabricate 404 youtube.com/channel/<slug> URLs (#100)');
  }

  // 6. text[] service_area Vendor RFP matching (#101)
  assert.equal(directLifecycle.matchesServiceArea(['Las Vegas', 'Henderson'], { city: 'Las Vegas', state: 'NV' }), true);
  assert.equal(directLifecycle.matchesServiceArea(['Las Vegas', 'Henderson'], { city: 'Reno', state: 'NV' }), true);
  assert.equal(directLifecycle.matchesServiceArea(['Las Vegas', 'Henderson'], { city: 'Austin', state: 'TX' }), false, 'Las Vegas dealer must never match Austin TX RFP (#101)');
  assert.equal(directLifecycle.matchesServiceArea(['Las Vegas', 'Henderson'], { city: '', state: '' }), false, 'Null state must not match regional providers nationwide (#101)');
  assert.equal(directLifecycle.matchesServiceArea(['Nationwide'], { city: 'Austin', state: 'TX' }), true);

  // 7. Token secret SUPABASE_SECRET_KEY & demand:/sponsor: scoped unsubscribe normalization (#103)
  const tokSrc = readFileSync(join(REPO_ROOT, 'src/lib/growth/pokerLeadTokens.server.mjs'), 'utf8');
  assert.match(tokSrc, /SUPABASE_SECRET_KEY/, 'getGrowthTokenSecret must check SUPABASE_SECRET_KEY (#103)');
  const demandUnsubTok = directTokens.issueGrowthUnsubscribeToken('demand:tx:austin:email:seeker@club.org');
  assert.ok(demandUnsubTok && demandUnsubTok.includes('.'), 'demand: contact_key must issue valid HMAC unsubscribe token (#103)');
  const verifiedDemandUnsub = directTokens.verifyGrowthUnsubscribeToken(demandUnsubTok);
  assert.equal(verifiedDemandUnsub, 'email:seeker@club.org');
  const sponsorUnsubTok = directTokens.issueGrowthUnsubscribeToken('table:CH-999888:sponsor:3:email:donor@charity.org');
  assert.equal(directTokens.verifyGrowthUnsubscribeToken(sponsorUnsubTok), 'email:donor@charity.org');

  // 8. API, UI, MCP, Embed SDK, oEmbed & Next.Config Rewrite Source Locks (#104-#124)
  const captureSrc = readFileSync(join(REPO_ROOT, 'pages/api/growth/capture.js'), 'utf8');
  assert.match(captureSrc, /hashHostPin/, 'capture.js must hash hostPin rather than storing plaintext (#104)');
  assert.match(captureSrc, /charitySlug:/, 'capture.js Step 2 must return charitySlug (#104)');
  assert.doesNotMatch(captureSrc, /lead\.vertical === 'casino_vendors'\s*\|\|\s*body\.createCharityPage/, 'capture.js must not auto-create public charity pages for casino_vendors (#104)');

  const podiumSrc = readFileSync(join(REPO_ROOT, 'pages/api/og/podium-card.js'), 'utf8');
  assert.doesNotMatch(podiumSrc, /604800/, 'podium-card.js must not freeze pre-game placeholders with 7-day s-maxage=604800 (#105)');
  assert.doesNotMatch(podiumSrc, /select=[^\n`'"]*claimed_user_id/, 'podium-card.js must never select claimed_user_id (#105)');

  const tableScanUiSrc = readFileSync(join(REPO_ROOT, 'src/components/growth/clients/TableScanClient.jsx'), 'utf8');
  assert.match(tableScanUiSrc, /sanitizeClientRescueUrl/, 'TableScanClient.jsx must sanitize incoming Realtime clubArenaRescueUrl (#114)');

  const recapUiSrc = readFileSync(join(REPO_ROOT, 'src/components/growth/SessionRecapClient.jsx'), 'utf8');
  assert.match(recapUiSrc, /replaceState/, 'SessionRecapClient.jsx must scrub 14-day ht rollover token from URL bar (#114)');

  const pokerClubUiSrc = readFileSync(join(REPO_ROOT, 'src/components/growth/clients/PokerClubStartClient.jsx'), 'utf8');
  assert.match(pokerClubUiSrc, /\/club-commander\/demo/, 'PokerClubStartClient.jsx must link iPad demo CTA to /club-commander/demo (#115)');

  const placardsSrc = readFileSync(join(REPO_ROOT, 'pages/tools/mixed-game-placards.js'), 'utf8');
  assert.doesNotMatch(placardsSrc, /preset:\s*'HORSE'/, 'mixed-game-placards.js preset button must use HORSE_5 (#116)');

  const adminCrmSrc = readFileSync(join(REPO_ROOT, 'src/components/growth/clients/AdminGrowthLeadsClient.jsx'), 'utf8');
  assert.match(adminCrmSrc, /activeVendorRfps/, 'AdminGrowthLeadsClient.jsx must read activeVendorRfps (#116)');
  assert.match(adminCrmSrc, /step2Unlocked/, 'AdminGrowthLeadsClient.jsx must read step2Unlocked (#116)');
  assert.match(adminCrmSrc, /requiresMfa/, 'AdminGrowthLeadsClient.jsx must handle 403 requiresMfa (#116)');

  assert.equal(MCP_TOOLS.length, 91);
  const aliasRpc = await handleMcpRpc({
    jsonrpc: '2.0',
    id: 1001,
    method: 'tools/call',
    params: { name: 'get_public_charity_and_league_events', arguments: { state: 'TX', limit: 3 } },
  });
  assert.ok(aliasRpc?.result?.content?.[0]?.text, 'executeMcpTool must support get_public_charity_and_league_events alias (#121)');

  assert.equal(OEMBED_CALCULATORS.length, 54);
  assert.equal(OEMBED_GROWTH_WIDGETS.length, 4);
  const embedSdkSrc = readFileSync(join(REPO_ROOT, 'public/embed-sdk.js'), 'utf8');
  assert.match(embedSdkSrc, /'growth-local-poker-nights'/, 'public/embed-sdk.js must register all 4 growth widgets (#124)');
  const nextCfgSrc = readFileSync(join(REPO_ROOT, 'next.config.js'), 'utf8');
  assert.match(nextCfgSrc, /recap/, 'next.config.js must include /recap Markdown rewrites (#122)');

  // 9. Isolated VM Sandbox & Closed Import Map Guards (#126-#127)
  const callbackAuthSrc = readFileSync(join(REPO_ROOT, 'pages/auth/callback.js'), 'utf8');
  assert.match(
    callbackAuthSrc,
    /typeof readStoredGrowthPartnerCode === 'function'\s*\?\s*readStoredGrowthPartnerCode\(\)\s*:\s*null/,
    'pages/auth/callback.js section 6.5 must guard readStoredGrowthPartnerCode for isolated vm.runInNewContext slices (#126)'
  );
  const verifyOtpSrc = readFileSync(join(REPO_ROOT, 'pages/api/sms/verify-otp.js'), 'utf8');
  assert.doesNotMatch(
    verifyOtpSrc,
    /from\s+['"][^'"]*pokerLeadEngine\.mjs['"]/,
    'pages/api/sms/verify-otp.js must not add unmapped external imports that break api-route-vm loadSmsStack (#127)'
  );
  const embedsPageSrc = readFileSync(join(REPO_ROOT, 'pages/tools/embeds.js'), 'utf8');
  assert.equal(
    (embedsPageSrc.match(/style=\{\{/g) || []).length,
    2,
    'pages/tools/embeds.js must keep exactly one shared React snippet template (2 style={{ tokens) for SmarterDesign R1 law (#128)'
  );
  const venueDetailSrc = readFileSync(join(REPO_ROOT, 'pages/hub/venues/[id].js'), 'utf8');
  assert.match(
    venueDetailSrc,
    /venue\.is_claimed !== true && venueContributionAccess\?\.is_claimed !== true/,
    'pages/hub/venues/[id].js must preserve signed-out VenueOwnerClaimCard visibility contract (#129)'
  );
});

test('Phase 11 Master Build & Forensic Hardening Suite (#1-#27): Metro Shards, ProPublica 501(c)(3) Enrichment, Personalized Asset Paths, Event Clone Tokens, Warmup Club, Event Flyer OG, Meta Leadgen & CAPI, Deliverability Circuit Breaker, 90th MCP Tool, Partner Portals & Club JAQK 24/7 Live Sample Login', async () => {
  const engine = await import('../src/lib/growth/pokerLeadEngine.mjs');
  const tokens = await import('../src/lib/growth/pokerLeadTokens.server.mjs');
  const lifecycle = await import('../src/lib/growth/growthEventLifecycle.server.mjs');
  const jaqkSandbox = await import('../src/lib/growth/clubJaqkSandbox.server.mjs');
  const { buildEventFlyerModel } = await import('../pages/api/og/event-flyer.js');
  const { extractGrowthInstantFormFields } = engine;
  const { handleMcpRpc, MCP_TOOLS } = await import('../src/lib/mcp/mcpServer.mjs');
  const { MCP_TOOLS_COUNT } = await import('../src/lib/mcp/mcpToolCount.mjs');

  // 1. Phase 11 Migration Lineage (#1-#20)
  const p11MigPath = join(REPO_ROOT, 'supabase/migrations/20261230163409_poker_growth_lead_engine_phase11.sql');
  assert.equal(existsSync(p11MigPath), true, 'Phase 11 migration file must exist');
  const p11Sql = readFileSync(p11MigPath, 'utf8');
  assert.match(p11Sql, /nonprofit_ein/);
  assert.match(p11Sql, /listing_origin/);
  assert.match(p11Sql, /online_warmup_club_url/);
  assert.match(p11Sql, /roster_quarantined_at/);
  assert.match(p11Sql, /meta_capi_qualified_sent_at/);
  const installedHist = JSON.parse(readFileSync(join(REPO_ROOT, 'supabase/history/installed-after-baseline.json'), 'utf8'));
  assert.equal(installedHist.files.some((f) => f.installedVersion === '20261230163409'), true);

  // 2. 64-Market 8-Hour Metro Shard Rotation & Pre-Event Schema/State Registry Queries (#2 & #3)
  assert.equal(engine.US_POKER_METRO_ROTATION_SHARDS.length, 8);
  const allMetros = engine.US_POKER_METRO_ROTATION_SHARDS.flat();
  assert.equal(allMetros.length, 64);
  const shard0 = engine.selectHourlyMetroQueryShard(new Date('2026-12-30T08:15:00Z'));
  const shard3 = engine.selectHourlyMetroQueryShard(new Date('2026-12-30T11:15:00Z'));
  assert.equal(shard0.shardIndex, 0);
  assert.equal(shard3.shardIndex, 3);
  assert.notDeepEqual(shard0.markets.map((m) => m.city), shard3.markets.map((m) => m.city));
  assert.equal(shard0.queries.some((q) => q.sourceKind === 'event_schema'), true);
  assert.equal(shard0.queries.some((q) => q.sourceKind === 'state_registry'), true);
  assert.equal(engine.DB_ALLOWED_SOURCE_KINDS.has('event_schema'), true);
  assert.equal(engine.DB_ALLOWED_SOURCE_KINDS.has('state_registry'), true);

  // 3. Zero-Cost ProPublica 501(c)(3) Nonprofit Enrichment & Fail-Open Timeout (#4)
  const enriched501 = await engine.enrichCharityLeadWithProPublica501c3(
    'Rotary Club of Austin Hosts Annual Charity Poker Tournament',
    {
      state: 'TX',
      fetchImpl: async () => ({
        ok: true,
        json: async () => ({
          organizations: [
            {
              name: 'ROTARY CLUB OF AUSTIN FOUNDATION',
              strein: '74-6062271',
              state: 'TX',
              totrevenue: 1450000,
            },
          ],
        }),
      }),
    }
  );
  assert.equal(enriched501.matched, true);
  assert.equal(enriched501.nonprofitEin, '74-6062271');
  assert.equal(enriched501.nonprofitRevenueDollars, 1450000);
  assert.equal(enriched501.whaleScoreBoost, 14);

  const failOpen501 = await engine.enrichCharityLeadWithProPublica501c3('Austin Lions Poker Night', {
    state: 'TX',
    fetchImpl: async () => {
      throw new Error('network_timeout');
    },
  });
  assert.equal(failOpen501.matched, false);
  assert.equal(failOpen501.whaleScoreBoost, 0);

  // 4. Personalized Prebuilt Start Asset Path & Year-Round Club Arena Warmup URL (#5, #8, #12)
  const assetPath = engine.buildPersonalizedStartAssetPath({
    vertical: 'charities',
    organizationName: 'Austin Lions Foundation',
    city: 'Austin',
    state: 'TX',
    refCode: 'SP-LION99',
  });
  assert.match(assetPath, /^\/start\/charity-poker\?/);
  assert.match(assetPath, /ref=SP-LION99/);
  assert.match(assetPath, /city=Austin/);
  assert.match(assetPath, /state=TX/);
  assert.match(assetPath, /org=Austin\+Lions\+Foundation/);

  const warmupUrl = engine.buildClubArenaWarmupUrl({
    tableCode: 'bl-atx-01',
    format: 'plo4',
    players: 18,
    horses: true,
    title: 'Austin Pub League Warmup',
  });
  assert.match(warmupUrl, /^https:\/\/smarter\.poker\/hub\/club-arena\/\?/);
  assert.match(warmupUrl, /warmup=1/);
  assert.match(warmupUrl, /auto=1/);
  assert.match(warmupUrl, /table=BL-ATX-01/);
  assert.match(warmupUrl, /format=plo4/i);
  assert.match(warmupUrl, /players=18/);
  assert.match(warmupUrl, /horses=1/);

  // 5. 45-Day Pre-Anniversary Signed Event Clone Tokens (#18)
  const cloneToken = tokens.issueEventCloneToken({
    tableCode: 'CH-GALA26',
  });
  const verifiedClone = tokens.verifyEventCloneToken(cloneToken);
  assert.equal(verifiedClone?.ok, true);
  assert.equal(verifiedClone?.tableCode, 'CH-GALA26');
  const tamperedClone = tokens.verifyEventCloneToken(`${cloneToken}tamper`);
  assert.equal(tamperedClone, null);

  // 6. Event Flyer 1080x1920 Model & Meta Leadgen Instant-Form Extractor (#10 & #16)
  const flyerModel = buildEventFlyerModel(
    new URLSearchParams({
      code: 'ch-gala26',
      title: 'Annual Gala Poker Night',
      org: 'Austin Childrens Charity',
      city: 'Austin',
      state: 'tx',
      goal: '50000',
    })
  );
  assert.equal(flyerModel.code, 'CH-GALA26');
  assert.equal(flyerModel.vertical, 'charities');
  assert.match(flyerModel.locationLine, /Austin, TX/);

  const metaExtracted = extractGrowthInstantFormFields([
    { name: 'email', values: ['director@austingala.org'] },
    { name: 'full_name', values: ['Sarah Jenkins'] },
    { name: 'organization_name', values: ['Austin Gala Foundation'] },
    { name: 'city', values: ['Austin'] },
    { name: 'state', values: ['Texas'] },
    { name: 'vertical', values: ['charities'] },
  ]);
  assert.equal(metaExtracted.email, 'director@austingala.org');
  assert.equal(metaExtracted.organizationName, 'Austin Gala Foundation');
  assert.equal(metaExtracted.state, 'TX');
  assert.equal(metaExtracted.vertical, 'charities');

  // 7. Harvester Dedupe-Before-Cap, Fair-Share Ceiling, Circuit Breaker & Inbound Email Threading (#1, #17, #19)
  const lifecycleSrc = readFileSync(join(REPO_ROOT, 'src/lib/growth/growthEventLifecycle.server.mjs'), 'utf8');
  assert.match(lifecycleSrc, /freshCandidatesCount/, 'Harvester must record freshCandidatesCount after dedupe-before-cap (#1)');
  assert.match(lifecycleSrc, /app_store/, 'Harvester must enforce per-source app_store fair-share ceiling (#1)');
  assert.equal(typeof lifecycle.checkGrowthDeliverabilityCircuitBreaker, 'function');
  assert.equal(typeof lifecycle.promoteVerifiedPublicEventsFromSocialLeads, 'function');
  assert.equal(typeof lifecycle.emitGrowthQualifiedLeadCapiOnce, 'function');

  const captureSrc = readFileSync(join(REPO_ROOT, 'pages/api/growth/capture.js'), 'utf8');
  assert.match(captureSrc, /'inboundEmailReplies'/, 'capture.js PROTECTED_STEP1_TOOL_KEYS must protect inboundEmailReplies (#17)');
  assert.match(captureSrc, /'onlineWarmupClubUrl'/, 'capture.js PROTECTED_STEP1_TOOL_KEYS must protect onlineWarmupClubUrl (#12)');
  const resendWebhookSrc = readFileSync(join(REPO_ROOT, 'pages/api/webhooks/resend.js'), 'utf8');
  assert.match(resendWebhookSrc, /email\.received/, 'pages/api/webhooks/resend.js must handle email.received inbound replies (#17)');
  assert.match(resendWebhookSrc, /roster_quarantined_at/, 'pages/api/webhooks/resend.js must quarantine contacts at bounce_count >= 2 (#19)');

  // 8. 90th Zero-Auth MCP Tool (plan_charity_gala_with_nonprofit_benchmarks) & Manifest Parity (#20)
  assert.equal(MCP_TOOLS_COUNT, 91);
  assert.equal(MCP_TOOLS.length, 91);
  const galaRpc = await handleMcpRpc({
    jsonrpc: '2.0',
    id: 1101,
    method: 'tools/call',
    params: {
      name: 'plan_charity_gala_with_nonprofit_benchmarks',
      arguments: {
        organization_name: 'Austin Heart Foundation',
        state: 'TX',
        expected_players: 90,
        ticket_donation_dollars: 150,
        rebuy_donation_dollars: 50,
        table_sponsors_count: 10,
        table_sponsor_price_dollars: 500,
      },
    },
  });
  assert.ok(galaRpc?.result?.content?.[0]?.text, '90th MCP tool must return benchmark payload');
  const galaPayload = JSON.parse(galaRpc.result.content[0].text);
  assert.equal(galaPayload.state, 'TX');
  assert.ok(Number(galaPayload.galaSizingAndProjection?.projectedGrossReceiptsDollars) > 10000);
  assert.match(galaPayload.launchUrl || '', /\/start\/charity-poker/);
  assert.equal(galaPayload.clubJaqkLiveSampleFloorUrl, 'https://smarter.poker/commander/demo');

  // 9. Partner Portal, Offline TV Queue, SmarterDesign Calculator Handoffs & Club JAQK 24/7 Demo Routing (#9, #14, #15, #19, #22-#27)
  assert.equal(existsSync(join(REPO_ROOT, 'pages/partner/[code].js')), true);
  assert.equal(existsSync(join(REPO_ROOT, 'src/components/growth/ThinGeoDemandCaptureCard.jsx')), true);
  assert.equal(jaqkSandbox.CLUB_JAQK_VENUE_ID, 1996);
  assert.equal(typeof jaqkSandbox.runClubJaqk24x7FloorHeartbeatFromHub, 'function');

  const tvClientSrc = readFileSync(join(REPO_ROOT, 'src/components/growth/clients/TvSpectatorClient.jsx'), 'utf8');
  assert.match(tvClientSrc, /sp_tv_offline_queue_/, 'TvSpectatorClient.jsx must persist offline clock mutations (#19)');

  for (const [calcFile, allowedInlineStyles] of [
    ['pages/tools/home-game-kit.js', 0],
    ['pages/tools/chop-calculator.js', 0],
    ['pages/tools/icm-calculator.js', 4],
    ['pages/tools/mixed-game-placards.js', 0],
  ]) {
    const calcSrc = readFileSync(join(REPO_ROOT, calcFile), 'utf8');
    assert.equal(
      (calcSrc.match(/style=\{\{/g) || []).length,
      allowedInlineStyles,
      `${calcFile} must maintain exact SmarterDesign R1-R5 inline style budget (${allowedInlineStyles}) (#14)`
    );
    assert.match(calcSrc, /\/start\/home-game/, `${calcFile} must link calculator state into /start/home-game (#14)`);
  }

  const middlewareSrc = readFileSync(join(REPO_ROOT, 'middleware.ts'), 'utf8');
  assert.match(middlewareSrc, /\/commander\/demo/, 'middleware.ts must allowlist /commander/demo for signed-out prospects (#22)');
  assert.match(middlewareSrc, /\/club-commander\/demo/, 'middleware.ts must allowlist /club-commander/demo (#22)');
  assert.match(middlewareSrc, /\/partner\//, 'middleware.ts must allowlist /partner/ portals (#9)');
  const geoBlocks = JSON.parse(readFileSync(join(REPO_ROOT, 'config/geo-blocks.json'), 'utf8'));
  assert.equal(geoBlocks.allow_paths.includes('/commander/demo'), true);
  assert.equal(geoBlocks.allow_paths.includes('/club-commander/demo'), true);

  // 10. Schema-Contract Guard (#130): pages/charity/[slug].js hydrates online_warmup_club_url from growth_live_clocks, not growth_charity_events
  const charitySlugPageSrc = readFileSync(join(REPO_ROOT, 'pages/charity/[slug].js'), 'utf8');
  assert.doesNotMatch(
    charitySlugPageSrc,
    /from\('growth_charity_events'\)\s*\.select\([^)]*online_warmup_club_url/,
    'pages/charity/[slug].js must not select online_warmup_club_url from growth_charity_events (#130)'
  );
  assert.match(
    charitySlugPageSrc,
    /from\('growth_live_clocks'\)\s*\.select\('online_warmup_club_url'\)/,
    'pages/charity/[slug].js must hydrate online_warmup_club_url from growth_live_clocks (#130)'
  );
});

test('Phase 12: Autonomous Website Lead Scraper, Cloudflare Email Deobfuscation, Zero-Touch Auto-Outreach & Click Conversion', async () => {
  const scraper = await import('../src/lib/growth/autonomousLeadScraper.server.mjs');
  const lifecycle = await import('../src/lib/growth/growthEventLifecycle.server.mjs');
  const jaqkSandbox = await import('../src/lib/growth/clubJaqkSandbox.server.mjs');
  const engine = await import('../src/lib/growth/pokerLeadEngine.mjs');
  const tokens = await import('../src/lib/growth/pokerLeadTokens.server.mjs');
  const receipt = await import('../src/lib/growth/growthReceiptDelivery.server.mjs');

  // 1. SSRF URL guard rejects private/loopback/metadata/internal hosts and accepts public org sites
  assert.equal(scraper.isSafePublicCrawlUrl('https://austincardclub.com/contact'), true);
  assert.equal(scraper.isSafePublicCrawlUrl('http://127.0.0.1:8080/admin'), false);
  assert.equal(scraper.isSafePublicCrawlUrl('http://169.254.169.254/latest/meta-data/'), false);
  assert.equal(scraper.isSafePublicCrawlUrl('https://192.168.1.10/poker'), false);
  assert.equal(scraper.isSafePublicCrawlUrl('https://smarter.poker/commander/demo'), false);

  // 2. Cloudflare data-cfemail XOR decoder + multi-format email/phone/subpage extractor
  const plainTarget = 'poker@lonestarcardroom.com';
  const xorKey = 0x5a;
  const cfHex =
    xorKey.toString(16).padStart(2, '0') +
    [...plainTarget]
      .map((ch) => (ch.charCodeAt(0) ^ xorKey).toString(16).padStart(2, '0'))
      .join('');
  assert.equal(scraper.decodeCloudflareEmailHex(cfHex), plainTarget);

  const sampleOrgHtml = `
    <html>
      <head>
        <script type="application/ld+json">
          {"@type":"Organization","name":"Lone Star Card Room","email":"info@lonestarcardroom.com","telephone":"(512) 482-9100","address":{"addressLocality":"Austin","addressRegion":"TX"}}
        </script>
      </head>
      <body>
        <img src="banner@2x.png" />
        <a class="__cf_email__" data-cfemail="${cfHex}">[email protected]</a>
        <a href="mailto:noreply@lonestarcardroom.com">No Reply</a>
        <a href="mailto:reporter@msn.com">News</a>
        <a href="/contact-us">Contact Us</a>
      </body>
    </html>
  `;
  const extracted = scraper.extractContactsFromOrgHtml(
    sampleOrgHtml,
    'https://lonestarcardroom.com/'
  );
  assert.equal(extracted.primaryEmail, 'poker@lonestarcardroom.com');
  assert.equal(extracted.emails.includes('info@lonestarcardroom.com'), true);
  assert.equal(extracted.emails.includes('noreply@lonestarcardroom.com'), false);
  assert.equal(extracted.emails.includes('reporter@msn.com'), false);
  assert.equal(extracted.phoneE164, '+15124829100');
  assert.equal(extracted.city, 'Austin');
  assert.equal(extracted.state, 'TX');
  assert.deepEqual(extracted.contactSubpages, ['https://lonestarcardroom.com/contact-us']);

  // 3. Autonomous Unclaimed Venue + News-to-Org Crawler -> Queue + Touch-1 Auto-Outreach Dispatch
  const memTables = {
    poker_venues: [
      {
        id: 4101,
        name: 'Lone Star Card Room',
        slug: 'lone-star-card-room',
        city: 'Austin',
        state: 'TX',
        website: 'https://lonestarcardroom.com',
        email: null,
        phone: null,
        venue_type: 'poker_club',
        poker_tables: 14,
        is_active: true,
        commander_enabled: false,
        is_claimed: false,
        is_suppressed: false,
        last_outreach_crawled_at: null,
      },
    ],
    growth_social_leads: [
      {
        id: '11111111-2222-4333-8444-555555555555',
        ref_code: 'lf_charity_gala_tx',
        vertical: 'charities',
        platform: 'google_news',
        source_kind: 'news_event',
        author_handle: 'Austin Heart Gala',
        author_url: null,
        post_url: 'https://news.google.com/articles/austin-heart-poker-gala',
        raw_text: 'Annual Austin Heart Foundation Charity Poker Gala raises funds in Austin, TX.',
        city: 'Austin',
        state: 'TX',
        whale_score: 89,
        prebuilt_asset_path: '/start/charity-poker?org=Austin+Heart+Gala',
        status: 'found',
        deep_crawled_at: null,
      },
    ],
    growth_captured_leads: [],
    growth_auto_outreach_queue: [],
    growth_suppressions: [],
    newsletter_subscribers: [],
  };

  function buildMemSupabase() {
    const makeChain = (tableName) => {
      const filters = [];
      let pendingInsert = null;
      let pendingUpdate = null;
      let pendingDelete = false;
      let countHead = false;

      const applyFilters = (rows) =>
        rows.filter((r) => filters.every((fn) => fn(r)));

      const execute = () => {
        const table = memTables[tableName] || [];
        if (pendingInsert) {
          const items = Array.isArray(pendingInsert.rows) ? pendingInsert.rows : [pendingInsert.rows];
          const out = [];
          for (const item of items) {
            if (pendingInsert.conflict) {
              const keys = pendingInsert.conflict.split(',').map((k) => k.trim());
              const existing = table.find((r) => keys.every((k) => r[k] === item[k]));
              if (existing) {
                if (!pendingInsert.ignoreDuplicates) Object.assign(existing, item);
                else continue;
                out.push(existing);
                continue;
              }
            }
            const created = { id: item.id || `id_${table.length + 1}_${Math.random().toString(16).slice(2, 8)}`, ...item };
            table.push(created);
            out.push(created);
          }
          return { data: out, error: null, count: out.length };
        }
        const matched = applyFilters(table);
        if (pendingDelete) {
          for (const m of matched) {
            const idx = table.indexOf(m);
            if (idx >= 0) table.splice(idx, 1);
          }
          return { data: matched, error: null };
        }
        if (pendingUpdate) {
          for (const m of matched) Object.assign(m, pendingUpdate);
          return { data: matched, error: null };
        }
        if (countHead) {
          return { data: null, error: null, count: matched.length };
        }
        return { data: [...matched], error: null, count: matched.length };
      };

      const chain = {
        select(_cols, opts) {
          if (opts?.head) countHead = true;
          return chain;
        },
        insert(rows) {
          pendingInsert = { rows, conflict: null, ignoreDuplicates: false };
          return chain;
        },
        upsert(rows, opts = {}) {
          pendingInsert = {
            rows,
            conflict: opts.onConflict || null,
            ignoreDuplicates: Boolean(opts.ignoreDuplicates),
          };
          return chain;
        },
        update(patch) {
          pendingUpdate = patch;
          return chain;
        },
        delete() {
          pendingDelete = true;
          return chain;
        },
        eq(col, val) {
          filters.push((r) => r[col] === val);
          return chain;
        },
        neq(col, val) {
          filters.push((r) => r[col] !== val);
          return chain;
        },
        is(col, val) {
          filters.push((r) => (val === null ? r[col] == null : r[col] === val));
          return chain;
        },
        not(col, op, val) {
          if (op === 'is' && val === null) filters.push((r) => r[col] != null);
          return chain;
        },
        in(col, vals) {
          filters.push((r) => vals.includes(r[col]));
          return chain;
        },
        lte(col, val) {
          filters.push((r) => r[col] != null && String(r[col]) <= String(val));
          return chain;
        },
        gte(col, val) {
          filters.push((r) => r[col] != null && String(r[col]) >= String(val));
          return chain;
        },
        order() {
          return chain;
        },
        limit() {
          return chain;
        },
        maybeSingle() {
          const res = execute();
          return Promise.resolve({
            data: Array.isArray(res.data) ? res.data[0] || null : res.data,
            error: res.error,
          });
        },
        then(resolve, reject) {
          return Promise.resolve(execute()).then(resolve, reject);
        },
      };
      return chain;
    };
    return { from: (t) => makeChain(t) };
  }

  const sentResendPayloads = [];
  const prevResendKey = process.env.RESEND_API_KEY;
  process.env.RESEND_API_KEY = 're_test_phase12_autonomous';

  try {
    const fakeFetch = async (url, init = {}) => {
      const u = String(url);
      if (u === 'https://lonestarcardroom.com' || u === 'https://lonestarcardroom.com/') {
        return new Response(sampleOrgHtml, {
          status: 200,
          headers: { 'content-type': 'text/html; charset=utf-8' },
        });
      }
      if (u === 'https://news.google.com/articles/austin-heart-poker-gala') {
        return new Response(
          '<html><body><p>Reporter story <a href="mailto:editor@nytimes.com">Editor</a>. Register at <a href="https://austinheartgala.org/poker">Austin Heart Gala</a>.</p></body></html>',
          { status: 200, headers: { 'content-type': 'text/html' } }
        );
      }
      if (u === 'https://austinheartgala.org/poker') {
        return new Response(
          '<html><body><h1>Charity Poker Night</h1><a href="mailto:events@austinheartgala.org">Email Gala Team</a></body></html>',
          { status: 200, headers: { 'content-type': 'text/html' } }
        );
      }
      if (u.startsWith('https://www.bing.com/search')) {
        return new Response('<rss><channel></channel></rss>', {
          status: 200,
          headers: { 'content-type': 'application/rss+xml' },
        });
      }
      if (u === 'https://api.resend.com/emails') {
        const parsed = JSON.parse(String(init.body || '{}'));
        sentResendPayloads.push(parsed);
        return new Response(JSON.stringify({ id: `re_msg_${sentResendPayloads.length}` }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      return new Response('not found', { status: 404 });
    };

    const memSb = buildMemSupabase();
    const daytimeCt = new Date('2026-12-30T18:30:00.000Z'); // 12:30 PM America/Chicago

    const scrapeSummary = await scraper.runAutonomousMultiSourceLeadScraper(memSb, {
      referenceDate: daytimeCt,
      fetchImpl: fakeFetch,
    });
    assert.equal(scrapeSummary.ok, true);
    assert.equal(scrapeSummary.totalEmailsExtracted, 2);
    assert.equal(scrapeSummary.totalQueuedForOutreach, 2);
    assert.equal(memTables.poker_venues[0].email, 'poker@lonestarcardroom.com');
    assert.equal(memTables.growth_social_leads[0].extracted_email, 'events@austinheartgala.org');
    assert.equal(memTables.growth_captured_leads.length, 2);
    assert.equal(memTables.growth_auto_outreach_queue.length, 2);

    // Dispatch Touch 1 automatically during daytime hours
    const outreachRes = await lifecycle.runAutonomousLeadOutreachAndFollowups(memSb, { approval: () => true,
      referenceDate: daytimeCt,
      fetchImpl: fakeFetch,
    });
    assert.equal(outreachRes.ok, true);
    assert.equal(outreachRes.touch1SentCount, 2);
    assert.equal(sentResendPayloads.length, 2);
    assert.match(sentResendPayloads[0].html, /One-Click Unsubscribe/);
    assert.match(sentResendPayloads[0].html, /api\/growth\/capture\?outreach=ao_/);
    assert.equal(
      sentResendPayloads[0].headers['List-Unsubscribe-Post'],
      'List-Unsubscribe=One-Click'
    );
    assert.equal(memTables.growth_auto_outreach_queue[0].outreach_status, 'touch1_sent');
    assert.equal(memTables.growth_auto_outreach_queue[0].touch_count, 1);

    // Re-running immediately sends 0 duplicates (next_touch_after is +4 days)
    const immediateRepeat = await lifecycle.runAutonomousLeadOutreachAndFollowups(memSb, { approval: () => true,
      referenceDate: daytimeCt,
      fetchImpl: fakeFetch,
    });
    assert.equal(immediateRepeat.touch1SentCount, 0);
    assert.equal(immediateRepeat.touch2SentCount, 0);

    // Open-redirect protection + real tracked click promotion via capture.js VM route
    const { createRouteContext, loadModule } = await import('./helpers/api-route-vm.mjs');
    const captureMod = await loadModule(
      'pages/api/growth/capture.js',
      {
        apiSupabase: { getServiceSupabase: () => memSb },
        apiRateLimit: { applyRateLimit: () => true, LIMITS: { read: {}, write: {} } },
        apiErrorHandler: { reportApiError() {} },
        pokerLeadEngine: engine,
        'pokerLeadTokens.server': tokens,
        'growthReceiptDelivery.server': receipt,
        outreachIdentity: outreachIdentityDeps,
        resendAccount: resendAccountDeps,
        'growthEventLifecycle.server': lifecycle,
        indexingService: { submitToIndexNow: async () => ({ ok: true }) },
      },
      createRouteContext()
    );
    const captureRoute = captureMod.namespace.default;

    let redirectStatus = 0;
    let redirectHeaders = {};
    const mockRes = {
      setHeader() {},
      writeHead(code, hdrs) {
        redirectStatus = code;
        redirectHeaders = hdrs;
      },
      end() {},
      status(c) {
        redirectStatus = c;
        return this;
      },
      json() {
        return this;
      },
    };
    await captureRoute(
      {
        method: 'GET',
        headers: { 'x-forwarded-for': '203.0.113.42' },
        query: { outreach: 'invalid_token', dest: 'https://evil.example.com/phish' },
      },
      mockRes
    );
    assert.equal(redirectStatus, 302);
    assert.equal(redirectHeaders.Location, '/commander/demo');

    // Valid tracking token click promotes outreach row to 'clicked' & captured lead to 'vip_starred'
    const validToken = memTables.growth_auto_outreach_queue[0].tracking_token;
    await captureRoute(
      {
        method: 'GET',
        headers: { 'x-forwarded-for': '203.0.113.42' },
        query: { outreach: validToken, dest: '/commander/demo' },
      },
      mockRes
    );
    assert.equal(redirectStatus, 302);
    assert.ok(
      redirectHeaders.Location.startsWith('/commander/') &&
        redirectHeaders.Location.includes('demo=jaqk') &&
        redirectHeaders.Location.includes('fast=1') &&
        redirectHeaders.Location.includes(`outreach=${encodeURIComponent(validToken)}`),
      `Expected vertical-matched Club JAQK deep-link redirect carrying outreach token, received: ${redirectHeaders.Location}`
    );
    assert.equal(memTables.growth_auto_outreach_queue[0].outreach_status, 'clicked');
    assert.equal(memTables.growth_auto_outreach_queue[0].click_count, 1);
    assert.equal(Boolean(memTables.growth_auto_outreach_queue[0].first_clicked_at), true);
    assert.equal(memTables.growth_captured_leads[0].triage_status, 'vip_starred');

    // 4. Hub JAQK synthetic member/staff hygiene parity
    memTables.commander_members = [
      { id: 'cm1', venue_id: 1996, first_name: 'Test', last_name: 'Willow', email: 'test@example.com' },
      { id: 'cm2', venue_id: 1996, first_name: 'Marcus', last_name: 'Chen', email: 'marcus.chen@gmail.com' },
    ];
    memTables.commander_waitlist = [
      { id: 'cw1', venue_id: 1996, player_name: 'Test Player 09' },
    ];
    memTables.commander_tournaments = [];
    memTables.commander_staff = [
      { id: 'cs1', venue_id: 1996, display_name: 'Pat Cashier', role: 'cashier' },
    ];
    const hubPurge = await jaqkSandbox.purgeSyntheticClubJaqkRowsFromHub(memSb, 1996);
    assert.equal(hubPurge.purged, 2);
    assert.equal(memTables.commander_members.length, 1);
    assert.equal(memTables.commander_members[0].first_name, 'Marcus');
    assert.equal(memTables.commander_staff[0].display_name, 'Patrick Callahan');

    // 5. Scheduled 3x/Day Lead Digest Push Window Law (8:00 AM, 12:00 PM Noon, 5:00 PM America/Chicago ONLY — zero hourly push spam)
    assert.deepEqual(lifecycle.OWNER_LEAD_DIGEST_HOURS_CT, [8, 12, 17]);
    // Standard Time (Dec 30 = CST, UTC-6): 14:00Z = 8 AM CT, 18:00Z = 12 PM CT, 23:00Z = 5 PM CT
    assert.equal(
      lifecycle.getScheduledOwnerLeadDigestSlotCt(new Date('2026-12-30T14:10:00.000Z')).allowed,
      true
    );
    assert.equal(
      lifecycle.getScheduledOwnerLeadDigestSlotCt(new Date('2026-12-30T14:10:00.000Z')).label,
      '8 AM Morning'
    );
    assert.equal(
      lifecycle.getScheduledOwnerLeadDigestSlotCt(new Date('2026-12-30T18:10:00.000Z')).label,
      '12 PM Midday'
    );
    assert.equal(
      lifecycle.getScheduledOwnerLeadDigestSlotCt(new Date('2026-12-30T23:10:00.000Z')).label,
      '5 PM Evening'
    );
    for (const offWindowUtc of [
      '2026-12-30T13:10:00.000Z', // 7 AM CT
      '2026-12-30T15:10:00.000Z', // 9 AM CT
      '2026-12-30T16:10:00.000Z', // 10 AM CT
      '2026-12-30T17:10:00.000Z', // 11 AM CT
      '2026-12-30T19:45:00.000Z', // 1:45 PM CT
      '2026-12-30T21:10:00.000Z', // 3 PM CT
      '2026-12-31T00:10:00.000Z', // 6 PM CT
    ]) {
      assert.equal(
        lifecycle.getScheduledOwnerLeadDigestSlotCt(new Date(offWindowUtc)).allowed,
        false,
        `Must suppress owner lead push/digest at off-window time ${offWindowUtc}`
      );
    }

    // Verify off-window harvester run (1:45 PM CT) still harvests/scrapes while sending 0 push notifications
    memTables.notifications = [];
    memTables.growth_social_leads.push({
      id: '22222222-3333-4444-8555-666666666666',
      ref_code: 'lf_off_window_test',
      vertical: 'bar_leagues',
      platform: 'reddit',
      source_kind: 'post',
      author_handle: 'taproom_director_tx',
      post_url: 'https://www.reddit.com/r/poker/comments/offwin1/bar_poker_league/',
      raw_text: 'Looking for a Smart TV blind clock for our weekly bar poker league in Dallas, TX.',
      quote_problem: ['Looking for a Smart TV blind clock for our weekly bar poker league'],
      whale_score: 86,
      status: 'found',
      created_at: '2026-12-30T19:30:00.000Z',
      hourly_digest_included_at: null,
    });
    let offWindowPushCount = 0;
    const offWindowRes = await lifecycle.runHourlyPublicLeadHarvesterAndDigest(memSb, {
      referenceDate: new Date('2026-12-30T19:45:00.000Z'), // 1:45 PM CT -> NOT 8am/12pm/5pm
      fetchImpl: fakeFetch,
      notifyFn: async () => {
        offWindowPushCount += 1;
        return { ok: true };
      },
    });
    assert.equal(offWindowRes.ok, true);
    assert.equal(offWindowRes.digestSent, false);
    assert.equal(offWindowRes.bellOk, false);
    assert.equal(offWindowRes.reason, 'held_until_scheduled_digest_window');
    assert.equal(offWindowPushCount, 0);

    // At 5:00 PM CT (23:05 UTC), consolidated push fires ONCE with "5 PM Evening Lead Digest:" title
    let fivePmTitles = [];
    const fivePmRes = await lifecycle.runHourlyPublicLeadHarvesterAndDigest(memSb, {
      referenceDate: new Date('2026-12-30T23:05:00.000Z'),
      fetchImpl: fakeFetch,
      notifyFn: async (_sb, payload) => {
        fivePmTitles.push(payload?.title || _sb?.title);
        return { ok: true };
      },
    });
    assert.equal(fivePmRes.ok, true);
    assert.equal(fivePmRes.bellOk, true);
    assert.equal(fivePmTitles.length, 1);
    assert.match(fivePmTitles[0], /^5 PM Evening Lead Digest:/);

    // 6. Forensic Hardening #146-#149:
    //    #146: growth_captured_leads insert includes 64-hex SHA-256 capture_token_hash
    //    #147: non-venue social/web leads keep venue_id = null (never Number(null) === 0)
    //    #148: platform-wide/synthetic probe bounces never trip Growth circuit breaker, while real Growth bounces do
    //    #149: editorial/newsroom local-parts (editor@smdp.com) & poker media/training sites (support@pokercoaching.com) are strictly rejected
    for (const capRow of memTables.growth_captured_leads) {
      assert.match(
        String(capRow.capture_token_hash || ''),
        /^[0-9a-f]{64}$/,
        'Every auto-scraped growth_captured_leads row must carry a 64-hex SHA-256 capture_token_hash (#146)'
      );
    }
    const venueOutreachRow = memTables.growth_auto_outreach_queue.find((q) => q.venue_id === 4101);
    const socialOutreachRow = memTables.growth_auto_outreach_queue.find((q) => q.prospect_email === 'events@austinheartgala.org');
    assert.equal(venueOutreachRow?.venue_id, 4101);
    assert.equal(
      socialOutreachRow?.venue_id,
      null,
      'Non-venue outreach queue rows must store venue_id = null, never 0 (#147)'
    );

    assert.equal(engine.isSyntheticDeliverabilityProbeEmail('check_mtt_1794269183080@smarter.poker'), true);
    assert.equal(engine.isSyntheticDeliverabilityProbeEmail('e2e-p8-qcun31@audit.smarter.poker'), true);
    assert.equal(engine.isSyntheticDeliverabilityProbeEmail('academy-learner@probe.smarter.poker'), true);
    assert.equal(engine.isSyntheticDeliverabilityProbeEmail('info@lodgecc.com'), false);

    // Unrelated sitewide growth_suppressions rows do NOT trip Growth circuit breaker
    memTables.growth_suppressions.push(
      ...Array.from({ length: 25 }, (_, i) => ({
        id: `sup_site_${i}`,
        suppression_type: 'email',
        normalized_value: `oldnewsletter${i}@gmail.com`,
        reason: 'resend_bounce',
        created_at: '2026-12-30T19:00:00.000Z',
      }))
    );
    const cbHealthy = await lifecycle.checkGrowthDeliverabilityCircuitBreaker(memSb, {
      referenceDate: new Date('2026-12-30T20:15:00.000Z'),
    });
    assert.equal(cbHealthy.tripped, false, 'Unrelated sitewide suppressions must not trip Growth circuit breaker (#148)');

    assert.equal(scraper.isEligibleScrapedOutreachEmail('editor@smdp.com', { pageHost: 'smdp.com', sourceMethod: 'mailto' }), false);
    assert.equal(scraper.isEligibleScrapedOutreachEmail('editor@austindailypress.com', { pageHost: 'austindailypress.com', sourceMethod: 'mailto' }), false);
    assert.equal(scraper.isEligibleScrapedOutreachEmail('newsroom@miamiherald.com', { pageHost: 'miamiherald.com', sourceMethod: 'mailto' }), false);
    assert.equal(scraper.isEligibleScrapedOutreachEmail('support@pokercoaching.com', { pageHost: 'cardplayer.pokercoaching.com', sourceMethod: 'mailto' }), false);
    assert.equal(scraper.isEligibleScrapedOutreachEmail('info@lodgecc.com', { pageHost: 'thelodgepokerclub.com', sourceMethod: 'cfemail' }), true);
  } finally {
    if (prevResendKey === undefined) delete process.env.RESEND_API_KEY;
    else process.env.RESEND_API_KEY = prevResendKey;
  }
});

test('Phase 13 Master Suite (#1-#20 & Forensic #150-#155): Scanner-Proof Unsubscribe/Clicks, DNS MX + Null-MX, PR-Agency/Placeholder Filters, Role-Inbox Ranking + Bounce Fallback, Missing-Website Resolver, poker_series + ProPublica + Creator Pipelines, 1-Domain/24h Founder Pacer, Auto-Heal, Inbound Reply Classifier, Demo Attribution, Admin Autonomous Outreach Tab & Directory Player Flywheel', async () => {
  const scraper = await import('../src/lib/growth/autonomousLeadScraper.server.mjs');
  const lifecycle = await import('../src/lib/growth/growthEventLifecycle.server.mjs');
  const tokens = await import('../src/lib/growth/pokerLeadTokens.server.mjs');
  const engine = await import('../src/lib/growth/pokerLeadEngine.mjs');
  const receipt = await import('../src/lib/growth/growthReceiptDelivery.server.mjs');

  // 1. Placeholder & External PR/Ad Agency Domain Filter (#2)
  assert.equal(
    scraper.isEligibleScrapedOutreachEmail('info@website.com', { pageHost: 'bulletscardclub.com', sourceMethod: 'mailto' }),
    false,
    'Template placeholder info@website.com must be rejected'
  );
  assert.equal(
    scraper.isEligibleScrapedOutreachEmail('jgoldman@golin.com', { pageHost: 'hardrockcasinocincinnati.com', sourceMethod: 'mailto' }),
    false,
    'External PR agency golin.com on a casino site must be rejected'
  );
  assert.equal(
    scraper.isEligibleScrapedOutreachEmail('winstar@ldww.co', { pageHost: 'winstar.com', sourceMethod: 'mailto' }),
    false,
    'External PR agency ldww.co on a casino site must be rejected'
  );

  // 2. Pre-Send DNS MX + RFC 7505 Null-MX + NXDOMAIN Verifier (#2)
  const validMx = await scraper.verifyEmailDomainMxRecords('poker@lonestarcardroom.com', {
    dnsResolver: {
      resolveMx: async () => [{ exchange: 'mx1.lonestarcardroom.com', priority: 10 }],
      resolve4: async () => ['198.51.100.10'],
    },
  });
  assert.equal(validMx.valid, true);
  assert.equal(validMx.reason, 'mx_verified');

  const nullMx = await scraper.verifyEmailDomainMxRecords('info@parkedcardroom.com', {
    dnsResolver: {
      resolveMx: async () => [{ exchange: '.', priority: 0 }],
      resolve4: async () => ['198.51.100.11'],
    },
  });
  assert.equal(nullMx.valid, false);
  assert.equal(nullMx.reason, 'null_mx');

  const nxDomain = await scraper.verifyEmailDomainMxRecords('info@deadcardroom404.com', {
    dnsResolver: {
      resolveMx: async () => {
        const err = new Error('queryMx ENOTFOUND deadcardroom404.com');
        err.code = 'ENOTFOUND';
        throw err;
      },
      resolve4: async () => [],
    },
  });
  assert.equal(nxDomain.valid, false);
  assert.equal(nxDomain.reason, 'nxdomain');

  // 3. Role-Inbox Ranking (poker@ / info@ > marketing@) + Multi-Channel Extraction (#6, #16)
  const multiHtml = `
    <html><body>
      <a href="mailto:marketing@northernquest.com">Marketing</a>
      <a href="mailto:info@northernquest.com">General Desk</a>
      <a href="mailto:poker@northernquest.com">Poker Room</a>
      <a href="https://www.facebook.com/NorthernQuestPoker">Facebook</a>
      <a href="https://www.instagram.com/northernquestpoker/">Instagram</a>
      <form action="/contact-submit"><input name="msg" /></form>
      <a href="tel:+15092427000">(509) 242-7000</a>
    </body></html>
  `;
  const extracted = scraper.extractContactsFromOrgHtml(multiHtml, 'https://northernquest.com/contact');
  assert.equal(extracted.primaryEmail, 'poker@northernquest.com', 'poker@ must outrank info@ and marketing@');
  assert.equal(extracted.emails[1], 'info@northernquest.com', 'info@ must outrank marketing@');
  assert.equal(extracted.emails[2], 'marketing@northernquest.com');
  assert.match(String(extracted.facebookUrl || ''), /facebook\.com\/NorthernQuestPoker/);
  assert.match(String(extracted.instagramUrl || ''), /instagram\.com\/northernquestpoker/);
  assert.match(String(extracted.contactFormUrl || ''), /northernquest\.com\/contact/);
  assert.equal(extracted.phoneE164, '+15092427000');

  // 4. Scanner-Proof GET Unsubscribe Confirmation vs Instant RFC 8058 POST (#1a)
  const { createRouteContext, loadModule } = await import('./helpers/api-route-vm.mjs');
  const p13Tables = {
    growth_suppressions: [],
    growth_auto_outreach_queue: [
      {
        id: 'aaaaaaaa-bbbb-4ccc-8ddd-111111111111',
        dedupe_key: 'email:info@hon-dah.com',
        tracking_token: 'ao_1111222233334444555566667777',
        prospect_email: 'info@hon-dah.com',
        prospect_name: 'Hon-Dah Casino',
        organization_name: 'Hon-Dah Casino',
        vertical: 'poker_clubs',
        source_type: 'poker_venue_website',
        venue_id: 1855,
        city: 'Pinetop',
        state: 'AZ',
        prebuilt_asset_url: 'https://smarter.poker/start/poker-club?demo=jaqk&org=Hon-Dah+Casino',
        demo_url: 'https://smarter.poker/commander/demo',
        outreach_status: 'touch1_sent',
        touch_count: 1,
        touch1_sent_at: new Date(Date.now() - 5000).toISOString(), // 5s ago!
        click_count: 0,
        human_click_count: 0,
        scanner_prefetch_count: 0,
        demo_launched_at: null,
        demo_surfaces_explored: [],
        alternate_emails: ['poker@hon-dah.com'],
        fallback_attempted: false,
        recipient_domain: 'hon-dah.com',
        metadata: { venueSlug: 'hon-dah-casino', pokerTables: 8 },
        updated_at: new Date(Date.now() - 5000).toISOString(),
      },
    ],
    growth_captured_leads: [
      {
        id: 'cccccccc-dddd-4eee-8fff-222222222222',
        table_code: 'PC-HONDA1',
        vertical: 'poker_clubs',
        email: 'info@hon-dah.com',
        contact_key: 'email:info@hon-dah.com',
        display_name: 'Hon-Dah Casino',
        organization_name: 'Hon-Dah Casino',
        triage_status: 'contacted',
        bounce_count: 0,
        tool_config: {},
      },
    ],
    profiles: [],
    notifications: [],
    poker_venues: [
      {
        id: 5001,
        name: 'shuffle512austinCardHouse',
        slug: 'shuffle-512-austin',
        address: '512 E Riverside Dr, Suite 100',
        phone: '(512) 555-0142',
        city: 'Austin',
        state: 'TX',
        website: null,
        email: null,
        venue_type: 'poker_club',
        is_active: true,
        commander_enabled: false,
        is_claimed: false,
        is_suppressed: false,
        website_discovery_attempted_at: null,
      },
    ],
    poker_series: [
      {
        id: 701,
        series_uid: 'lonestar-winter-2027',
        series_name: 'Lone Star Winter Poker Classic',
        tour: 'Independent',
        venue_name: 'Lone Star Social Club',
        venue_id: 4101,
        city: 'Houston',
        state: 'TX',
        start_date: '2027-01-15',
        end_date: '2027-01-25',
        website: 'https://lonestarwinterclassic.com',
        source_url: null,
        is_suppressed: false,
        last_outreach_crawled_at: null,
        contact_email: null,
      },
    ],
  };

  function makeP13Sb() {
    const chain = (tableName) => {
      const filters = [];
      let pendingIns = null;
      let pendingUpd = null;
      let pendingDel = false;
      let headCount = false;
      const run = () => {
        const tbl = p13Tables[tableName] || [];
        if (pendingIns) {
          const arr = Array.isArray(pendingIns.rows) ? pendingIns.rows : [pendingIns.rows];
          const out = [];
          for (const item of arr) {
            if (pendingIns.conflict) {
              const keys = pendingIns.conflict.split(',').map((k) => k.trim());
              const found = tbl.find((r) => keys.every((k) => r[k] === item[k]));
              if (found) {
                if (!pendingIns.ignoreDuplicates) Object.assign(found, item);
                out.push(found);
                continue;
              }
            }
            const created = { id: item.id || `id_${tbl.length + 1}`, ...item };
            tbl.push(created);
            out.push(created);
          }
          return { data: out, error: null, count: out.length };
        }
        const matched = tbl.filter((r) => filters.every((f) => f(r)));
        if (pendingDel) {
          for (const m of matched) {
            const idx = tbl.indexOf(m);
            if (idx >= 0) tbl.splice(idx, 1);
          }
          return { data: matched, error: null, count: matched.length };
        }
        if (pendingUpd) {
          for (const m of matched) Object.assign(m, pendingUpd);
          return { data: matched, error: null, count: matched.length };
        }
        return { data: headCount ? null : matched, error: null, count: matched.length };
      };
      const api = {
        select(_cols, opts) {
          if (opts?.head) headCount = true;
          return api;
        },
        insert(rows) {
          pendingIns = { rows };
          return api;
        },
        upsert(rows, opts = {}) {
          pendingIns = { rows, conflict: opts.onConflict, ignoreDuplicates: opts.ignoreDuplicates };
          return api;
        },
        update(patch) {
          pendingUpd = patch;
          return api;
        },
        delete() {
          pendingDel = true;
          return api;
        },
        eq(col, val) {
          filters.push((r) => r[col] === val);
          return api;
        },
        neq(col, val) {
          filters.push((r) => r[col] !== val);
          return api;
        },
        ilike(col, pat) {
          const clean = String(pat || '').replace(/%/g, '').replace(/\\(.)/g, '$1').toLowerCase();
          filters.push((r) => String(r[col] || '').toLowerCase().includes(clean));
          return api;
        },
        is(col, val) {
          filters.push((r) => (val === null ? r[col] == null : r[col] === val));
          return api;
        },
        not(col, op, val) {
          if (op === 'is' && val === null) filters.push((r) => r[col] != null);
          return api;
        },
        in(col, vals) {
          filters.push((r) => Array.isArray(vals) && vals.includes(r[col]));
          return api;
        },
        gte(col, val) {
          filters.push((r) => r[col] != null && String(r[col]) >= String(val));
          return api;
        },
        lte(col, val) {
          filters.push((r) => r[col] != null && String(r[col]) <= String(val));
          return api;
        },
        gt(col, val) {
          filters.push((r) => Number(r[col] || 0) > Number(val));
          return api;
        },
        order() {
          return api;
        },
        limit() {
          return api;
        },
        maybeSingle() {
          const res = run();
          return Promise.resolve({ data: Array.isArray(res.data) ? res.data[0] || null : res.data, error: null });
        },
        then(resolve, reject) {
          return Promise.resolve(run()).then(resolve, reject);
        },
      };
      return api;
    };
    return { from: (t) => chain(t) };
  }

  const p13Sb = makeP13Sb();
  const unsubToken = tokens.issueGrowthUnsubscribeToken('email:info@hon-dah.com');
  const unsubMod = await loadModule(
    'pages/api/growth/unsubscribe.js',
    {
      apiSupabase: { getServiceSupabase: () => p13Sb },
      apiRateLimit: { applyRateLimit: () => true, LIMITS: { write: {} } },
      apiErrorHandler: { reportApiError() {} },
      pokerLeadEngine: engine,
      'pokerLeadTokens.server': tokens,
    },
    createRouteContext()
  );
  const unsubRoute = unsubMod.namespace.default;

  // Scanner GET /api/growth/unsubscribe?t=... renders HTML form WITHOUT unsubscribing!
  let getUnsubBody = '';
  let getUnsubStatus = 0;
  await unsubRoute(
    { method: 'GET', headers: { accept: 'text/html' }, query: { t: unsubToken } },
    {
      setHeader() {},
      status(c) {
        getUnsubStatus = c;
        return this;
      },
      send(b) {
        getUnsubBody = String(b || '');
        return this;
      },
      json(b) {
        getUnsubBody = JSON.stringify(b);
        return this;
      },
    }
  );
  assert.equal(getUnsubStatus, 200);
  assert.match(getUnsubBody, /<form[^>]+method="POST"/i, 'Scanner GET must render POST confirmation form');
  assert.equal(p13Tables.growth_suppressions.length, 0, 'Scanner GET must NOT write growth_suppressions');
  assert.equal(p13Tables.growth_auto_outreach_queue[0].outreach_status, 'touch1_sent');

  // 5. Mail-Scanner Pre-Fetch vs Verified Human Click + Demo Engagement Beacon (#1b, #5a)
  const captureMod = await loadModule(
    'pages/api/growth/capture.js',
    {
      apiSupabase: { getServiceSupabase: () => p13Sb },
      apiRateLimit: { applyRateLimit: () => true, LIMITS: { read: {}, write: {} } },
      apiErrorHandler: { reportApiError() {} },
      pokerLeadEngine: engine,
      'pokerLeadTokens.server': tokens,
      'growthReceiptDelivery.server': receipt,
      outreachIdentity: outreachIdentityDeps,
      resendAccount: resendAccountDeps,
      'growthEventLifecycle.server': lifecycle,
      indexingService: { submitToIndexNow: async () => ({ ok: true }) },
    },
    createRouteContext()
  );
  const captureRoute = captureMod.namespace.default;

  // Proofpoint scanner hit increments scanner_prefetch_count ONLY
  await captureRoute(
    {
      method: 'GET',
      headers: { 'user-agent': 'Mozilla/5.0 Proofpoint URLDefense/3.0', 'x-forwarded-for': '198.51.100.40' },
      query: { outreach: 'ao_1111222233334444555566667777', dest: '/commander/demo' },
    },
    { setHeader() {}, writeHead() {}, end() {}, status() { return this; }, json() { return this; } }
  );
  assert.equal(p13Tables.growth_auto_outreach_queue[0].scanner_prefetch_count, 1);
  assert.equal(p13Tables.growth_auto_outreach_queue[0].human_click_count, 0);
  assert.equal(p13Tables.growth_auto_outreach_queue[0].outreach_status, 'touch1_sent');

  // Real human browser click (with Accept-Language & after scanner window) promotes to 'clicked' + sets cookie
  p13Tables.growth_auto_outreach_queue[0].touch1_sent_at = '2026-12-30T18:00:00.000Z';
  const setCookies = [];
  await captureRoute(
    {
      method: 'GET',
      headers: {
        'user-agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_7) AppleWebKit/605.1.15',
        'accept-language': 'en-US,en;q=0.9',
        'x-forwarded-for': '198.51.100.41',
      },
      query: { outreach: 'ao_1111222233334444555566667777', dest: '/commander/demo' },
    },
    {
      setHeader(k, v) {
        if (String(k).toLowerCase() === 'set-cookie') setCookies.push(String(v));
      },
      writeHead() {},
      end() {},
      status() { return this; },
      json() { return this; },
    }
  );
  assert.equal(p13Tables.growth_auto_outreach_queue[0].human_click_count, 1);
  assert.equal(p13Tables.growth_auto_outreach_queue[0].outreach_status, 'clicked');
  assert.equal(setCookies.some((c) => c.includes('sp_jaqk_outreach=ao_1111222233334444555566667777')), true);

  // Prospect Demo Engagement Beacon (`record_demo_engagement`)
  let demoResPayload = null;
  await captureRoute(
    {
      method: 'POST',
      headers: { 'x-forwarded-for': '198.51.100.41' },
      body: {
        action: 'record_demo_engagement',
        outreachToken: 'ao_1111222233334444555566667777',
        surface: 'tournaments',
      },
    },
    {
      setHeader() {},
      status() { return this; },
      json(b) { demoResPayload = b; return this; },
    }
  );
  assert.equal(demoResPayload?.ok, true);
  assert.equal(demoResPayload?.isFirstDemoLaunch, true);
  assert.deepEqual([...(demoResPayload?.surfacesExplored || [])], ['tournaments']);
  assert.equal(demoResPayload?.prefill?.organizationName, 'Hon-Dah Casino');
  assert.equal(Boolean(p13Tables.growth_auto_outreach_queue[0].demo_launched_at), true);

  // 6. Unsubscribes Are Never Undone & 6-Segment Founder Email Copy (#14)
  p13Tables.growth_auto_outreach_queue.push({
    id: 'ffffffff-1111-4222-8333-444444444444',
    dedupe_key: 'email:info@falseunsubclub.com',
    tracking_token: 'ao_9999888877776666555544443333',
    prospect_email: 'info@falseunsubclub.com',
    prospect_name: 'False Unsub Club',
    organization_name: 'False Unsub Club',
    vertical: 'poker_clubs',
    source_type: 'poker_venue_website',
    outreach_status: 'unsubscribed',
    touch_count: 1,
    touch1_sent_at: '2026-12-30T20:42:16.000Z',
    first_clicked_at: '2026-12-30T20:42:34.000Z',
    updated_at: '2026-12-30T20:42:35.000Z', // 19s after send!
    click_count: 2,
    human_click_count: 0,
    scanner_prefetch_count: 0,
  });
  p13Tables.growth_suppressions.push({
    id: 'sup_false_1',
    suppression_type: 'email',
    normalized_value: 'info@falseunsubclub.com',
    reason: 'user_one_click_unsubscribe',
  });
  // An opt-out made seconds after sending is still an opt-out: nothing restores it.
  await lifecycle.runAutonomousLeadOutreachAndFollowups(p13Sb, { approval: () => true, referenceDate: new Date('2026-12-30T21:00:00Z'), fetchImpl: async () => new Response('{}', { status: 500 }) }).catch(() => null);
  const optedOut = p13Tables.growth_auto_outreach_queue.find((q) => q.id === 'ffffffff-1111-4222-8333-444444444444');
  assert.equal(optedOut.outreach_status, 'unsubscribed');
  assert.equal(p13Tables.growth_suppressions.some((s) => s.normalized_value === 'info@falseunsubclub.com'), true);
  p13Tables.growth_suppressions.length = 0;

  const seriesMail = lifecycle.buildAutonomousProspectOutreachEmail(
    {
      tracking_token: 'ao_1234567890abcdef1234567890ab',
      prospect_email: 'td@lonestarwinterclassic.com',
      organization_name: 'Lone Star Winter Poker Classic',
      vertical: 'poker_clubs',
      source_type: 'poker_series_website',
      metadata: { venueType: 'series', seriesName: 'Lone Star Winter Poker Classic' },
    },
    { touchNumber: 1, unsubUrl: 'https://smarter.poker/api/growth/unsubscribe?t=test' }
  );
  assert.match(seriesMail.html, /outreach%3Dao_1234567890abcdef1234567890ab|outreach=ao_1234567890abcdef1234567890ab/);
  assert.match(seriesMail.html, /One-Click Unsubscribe/);

  // 7. Missing-Website Venue Resolver (#3) & Upcoming Poker Series Crawler (#9)
  const fakeDiscoveryFetch = async (url) => {
    const u = String(url);
    if (u.includes('bing.com/search') && u.includes('shuffle512austinCardHouse')) {
      return new Response(
        '<rss><channel><item><title>shuffle512austinCardHouse Austin TX Poker Club</title><link>https://shuffle512austin.com/poker</link></item></channel></rss>',
        { status: 200, headers: { 'content-type': 'application/rss+xml' } }
      );
    }
    if (u.startsWith('https://shuffle512austin.com')) {
      return new Response('<html><title>shuffle512austinCardHouse Austin TX</title><body>Poker Club, 512 East Riverside Drive</body></html>', {
        status: 200,
        headers: { 'content-type': 'text/html' },
      });
    }
    if (u.startsWith('https://lonestarwinterclassic.com')) {
      return new Response('<html><body><a href="mailto:td@lonestarwinterclassic.com">Email TD</a></body></html>', {
        status: 200,
        headers: { 'content-type': 'text/html' },
      });
    }
    return new Response('not found', { status: 404 });
  };

  const resolvedWebsites = await scraper.resolveMissingPokerVenueWebsites(p13Sb, {
    fetchImpl: fakeDiscoveryFetch,
  });
  assert.equal(resolvedWebsites.resolvedCount, 1);
  assert.match(String(p13Tables.poker_venues[0].website || ''), /^https:\/\/shuffle512austin\.com/);

  const seriesCrawl = await scraper.crawlUpcomingPokerSeriesForOutreach(p13Sb, {
    fetchImpl: fakeDiscoveryFetch,
    dnsResolver: {
      resolveMx: async () => [{ exchange: 'mx.lonestarwinterclassic.com', priority: 10 }],
      resolve4: async () => ['198.51.100.25'],
    },
  });
  assert.equal(seriesCrawl.emailsExtracted, 1);
  assert.equal(seriesCrawl.queuedCount, 1);
  assert.equal(p13Tables.poker_series[0].contact_email, 'td@lonestarwinterclassic.com');

  // 8. Inbound Reply Classifier & 1-Step Alternate-Inbox Bounce Rotation (#13, #16b) & UI Contracts (#7, #10, #17b)
  const resendMod = await loadModule(
    'pages/api/webhooks/resend.js',
    {
      exactEmailPattern: { exactEmailPattern: (e) => String(e || '') },
      supabaseServerClient: { createClient: () => p13Sb },
      svixSignature: { verifySvixSignature: () => true },
      webhookReplay: { claimWebhookEventId: async () => ({ duplicate: false }) },
      campaignTelemetry: {
        applyCampaignTelemetryEvent: () => ({ errorSummary: '', opens: 0, clicks: 0 }),
        parseCampaignTelemetrySummary: () => ({}),
        parseCampaignSectionClicks: () => ({}),
      },
      utmAttribution: { classifyClickedEmailSection: () => 'cta' },
      outreachIdentity: outreachIdentityDeps,
      resendAccount: resendAccountDeps,
      'growthEventLifecycle.server': lifecycle,
      pokerLeadEngine: engine,
    },
    createRouteContext()
  );
  assert.equal(resendMod.namespace.classifyInboundGrowthReplyIntent('Re: Smarter.Poker', 'Please unsubscribe and remove me'), 'unsubscribe');
  assert.equal(resendMod.namespace.classifyInboundGrowthReplyIntent('Re: Club JAQK', 'Please do not unsubscribe us - can we schedule a demo Tuesday?'), 'walkthrough');

  // Bounce rotates Hon-Dah primary email info@hon-dah.com -> alternate poker@hon-dah.com ONCE
  await resendMod.namespace.incrementGrowthBounceAndQuarantine(
    p13Sb,
    'info@hon-dah.com',
    { type: 'email.bounced' },
    new Date().toISOString()
  );
  assert.equal(p13Tables.growth_auto_outreach_queue[0].prospect_email, 'poker@hon-dah.com');
  assert.equal(p13Tables.growth_auto_outreach_queue[0].fallback_attempted, true);
  assert.equal(p13Tables.growth_auto_outreach_queue[0].outreach_status, 'queued');

  const { readFileSync } = await import('node:fs');
  const { join } = await import('node:path');
  const adminUiSrc = readFileSync(join(process.cwd(), 'src/components/growth/clients/AdminGrowthLeadsClient.jsx'), 'utf8');
  assert.match(adminUiSrc, /'auto_outreach'/, 'AdminGrowthLeadsClient must expose auto_outreach tab (#7)');
  assert.match(adminUiSrc, /Autonomous Outreach Pipeline/, 'AdminGrowthLeadsClient must render Autonomous Outreach Pipeline label (#7)');
  const charityDirSrc = readFileSync(join(process.cwd(), 'src/components/growth/clients/CharityDirectoryClient.jsx'), 'utf8');
  const leaguesDirSrc = readFileSync(join(process.cwd(), 'src/components/growth/clients/LeaguesDirectoryClient.jsx'), 'utf8');
  assert.match(charityDirSrc, /directory-player-capture-bar/, 'CharityDirectoryClient must include player capture flywheel (#17b)');
  assert.match(leaguesDirSrc, /directory-player-capture-bar/, 'LeaguesDirectoryClient must include player capture flywheel (#17b)');
  const pokerClubStartSrc = readFileSync(join(process.cwd(), 'src/components/growth/clients/PokerClubStartClient.jsx'), 'utf8');
  assert.match(pokerClubStartSrc, /Pre-Configured From Your Club JAQK Live Sample Session/, 'PokerClubStartClient must prefill from Club JAQK demo session (#10)');
});

test('Phase 14 Master Suite (#1-#20 & Forensic #158): Tour/Series Domain Resolver, SPA JSON + PDF + Public Facebook Rescue, Off-Topic Website Self-Healer, Destination Org Name & ProPublica Semantic Guards, 50-State Timezone Pacer + Multipart Text Twin + 7d MX Cache, +24h Post-Demo Follow-Up, Referral Extractor + Smart Reply, 448-Room Multi-Channel Queue, Custom JAQK Mirror & Online Warmup Attribution', async () => {
  const { readFileSync } = await import('node:fs');
  const { join } = await import('node:path');
  const engine = await import('../src/lib/growth/pokerLeadEngine.mjs');
  const scraper = await import('../src/lib/growth/autonomousLeadScraper.server.mjs');
  const lifecycle = await import('../src/lib/growth/growthEventLifecycle.server.mjs');
  const { loadModule, createRouteContext } = await import('./helpers/api-route-vm.mjs');

  // 1. Migration 20261231001632 RLS, explicit service_role boundary, zero banned dashes & installed lineage (#16b, #18)
  const mig14Path = 'supabase/migrations/20261231001632_poker_growth_autonomous_yield_phase14.sql';
  const mig14Sql = readFileSync(join(process.cwd(), mig14Path), 'utf8');
  assert.match(mig14Sql, /CREATE TABLE IF NOT EXISTS public\.growth_mx_domain_cache/);
  assert.match(mig14Sql, /ALTER TABLE public\.growth_mx_domain_cache ENABLE ROW LEVEL SECURITY/);
  assert.match(mig14Sql, /REVOKE ALL ON TABLE public\.growth_mx_domain_cache FROM PUBLIC, anon, authenticated, service_role/);
  assert.match(mig14Sql, /GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public\.growth_mx_domain_cache TO service_role/);
  assert.doesNotMatch(mig14Sql, /[\u2013\u2014]/, 'Phase 14 SQL migration must contain zero banned en/em dashes');

  // 2. Extractor version 14, 51-entry US state + DC IANA timezone mapping & publisher name detector (#4, #15, #18)
  assert.ok(engine.CURRENT_OUTREACH_EXTRACTOR_VERSION >= 14);
  assert.ok(engine.ALLOWED_OUTREACH_SOURCE_TYPES.includes('poker_tour_registry'));
  assert.ok(engine.ALLOWED_OUTREACH_SOURCE_TYPES.includes('bar_league_network'));
  assert.ok(engine.ALLOWED_OUTREACH_SOURCE_TYPES.includes('charitable_gaming_supplier'));
  assert.ok(engine.ALLOWED_OUTREACH_SOURCE_TYPES.includes('inbound_referral'));
  assert.ok(engine.ALLOWED_OUTREACH_SOURCE_TYPES.includes('facebook_page_rescue'));
  assert.equal(Object.keys(engine.US_STATE_IANA_TIMEZONES).length, 51);
  assert.equal(engine.resolveProspectTimezoneFromState('FL'), 'America/New_York');
  assert.equal(engine.resolveProspectTimezoneFromState('TX'), 'America/Chicago');
  assert.equal(engine.resolveProspectTimezoneFromState('CO'), 'America/Denver');
  assert.equal(engine.resolveProspectTimezoneFromState('AZ'), 'America/Phoenix');
  assert.equal(engine.resolveProspectTimezoneFromState('CA'), 'America/Los_Angeles');
  assert.equal(engine.resolveProspectTimezoneFromState('AK'), 'America/Anchorage');
  assert.equal(engine.resolveProspectTimezoneFromState('HI'), 'Pacific/Honolulu');
  assert.equal(engine.isAggregatorPublisherOrgName('Yahoo'), true);
  assert.equal(engine.isAggregatorPublisherOrgName('Yahoo News'), true);
  assert.equal(engine.isAggregatorPublisherOrgName('MSN'), true);
  assert.equal(engine.isAggregatorPublisherOrgName('Lodge Poker Club'), false);

  // 3. True destination org name resolver, off-topic homepage detector (harkins.com) & ProPublica semantic guard (trumbull-mfg.com) (#3, #4, #5)
  const girlsHavenHtml = '<html><head><meta property="og:site_name" content="Girls&#39; Haven Inc." /><title>Annual Charity Poker Night | Girls&#39; Haven Inc.</title></head><body>501(c)(3) youth shelter charity poker fundraiser</body></html>';
  assert.equal(
    scraper.resolveTrueOrganizationNameFromHtml(girlsHavenHtml, 'Yahoo', 'https://girlshaveninc.org/events'),
    "Girls' Haven Inc."
  );
  const harkinsTheatreHtml = `<html><head><title>Harkins Theatres - Movies, Showtimes &amp; IMAX Tickets</title></head><body>${'Buy movie tickets, popcorn, box office showtimes and cinema loyalty perks at Harkins Theatres. '.repeat(8)}</body></html>`;
  assert.equal(
    scraper.isLikelyValidPokerVenueHomepage(harkinsTheatreHtml, 'https://www.harkins.com', '101 Poker Club'),
    false,
    'harkins.com movie theatre homepage must fail poker venue homepage validation (#3)'
  );
  const realPokerHtml = `<html><head><title>101 Poker Club Katy TX</title></head><body>${'Daily No-Limit Holdem cash games, PLO bomb pots, nightly poker tournaments and live waitlist in Katy Texas. '.repeat(6)}</body></html>`;
  assert.equal(
    scraper.isLikelyValidPokerVenueHomepage(realPokerHtml, 'https://101pokerclub.com', '101 Poker Club'),
    true
  );
  const trumbullMfgHtml = '<html><head><title>Trumbull Manufacturing - Industrial Waterworks &amp; Rotary Valves</title></head><body>Precision valve actuator manufacturing, municipal waterworks, concrete foundation hardware and industrial machining since 1922.</body></html>';
  assert.equal(
    scraper.hasNonprofitOrPokerPageSignals(trumbullMfgHtml, 'Trumbull Rotary Foundation'),
    false,
    'Industrial valve manufacturer trumbull-mfg.com must fail nonprofit/poker semantic check (#5)'
  );
  assert.equal(
    scraper.hasNonprofitOrPokerPageSignals(girlsHavenHtml, 'Girls Haven Inc.'),
    true
  );

  // 4. Deep SPA __NEXT_DATA__ \u0040 JSON decoding, PDF structure-sheet email scan & public Facebook page rescue (#2, #6)
  const spaNextDataHtml = `<html><body><div id="__next">Texas Card House</div><script id="__NEXT_DATA__" type="application/json">{"props":{"pageProps":{"contactEmail":"poker\\u0040texascardhouse.com","phone":"(512) 555-0144"}}}</script></body></html>`;
  const spaContacts = scraper.extractContactsFromOrgHtml(spaNextDataHtml, 'https://texascardhouse.com/austin', {
    organizationName: 'Texas Card House Austin',
  });
  assert.equal(spaContacts.primaryEmail, 'poker@texascardhouse.com');

  const fakePdfBuf = Buffer.from(
    '%PDF-1.4\n1 0 obj\n<< /Title (Spring Deepstack Structure) >>\nstream\nTournament Director Contact: td@roughriderpokertour.com | Ignore: fonts@adobe.com\nendstream\n%%EOF',
    'utf8'
  );
  const pdfEmails = await scraper.extractAttributableEmailsFromPdfUrl(
    'https://roughriderpokertour.com/structures/main-event.pdf',
    {
      websiteUrl: 'https://roughriderpokertour.com',
      organizationName: 'Roughrider Poker Tour',
      fetchImpl: async () => ({
        ok: true,
        status: 200,
        headers: new Map([['content-type', 'application/pdf']]),
        arrayBuffer: async () => fakePdfBuf.buffer.slice(fakePdfBuf.byteOffset, fakePdfBuf.byteOffset + fakePdfBuf.byteLength),
      }),
    }
  );
  assert.deepEqual([...pdfEmails], ['td@roughriderpokertour.com']);

  const fbRescued = await scraper.rescueVenueContactFromPublicFacebookPage(
    'https://www.facebook.com/kingscardroom',
    {
      venueWebsiteUrl: 'http://www.kingscardclub.com/',
      venueName: 'Kings Card Club',
      fetchImpl: async () => ({
        ok: true,
        status: 200,
        url: 'https://www.facebook.com/kingscardroom',
        headers: { get: () => 'text/html; charset=utf-8' },
        text: async () => '<html><body>Kings Card Club Stockton {"email":"info\\u0040kingscardclub.com","support":"noreply@facebook.com"}</body></html>',
      }),
    }
  );
  assert.equal(fbRescued?.primaryEmail || fbRescued?.email || fbRescued?.[0], 'info@kingscardclub.com');

  // 5. Local state timezone send-window pacer, multipart text twin, tournament/demand personalization & inbound referral/smart-reply (#8, #9, #12, #13, #15, #16, #17)
  // At 13:30 UTC (9:30 AM EDT / 6:30 AM PDT): FL is open in prime morning, CA is held outside local 9 AM!
  const morningEtDate = new Date('2026-07-15T13:30:00.000Z');
  const flWindow = lifecycle.isWithinProspectLocalOutreachWindow({ state: 'FL' }, morningEtDate);
  const caWindow = lifecycle.isWithinProspectLocalOutreachWindow({ state: 'CA' }, morningEtDate);
  assert.equal(flWindow.allowed, true);
  assert.equal(flWindow.isPrimeMorning, true);
  assert.equal(caWindow.allowed, false);

  const personalizedDraft = lifecycle.buildAutonomousOutreachEmail({
    organizationName: 'California Grand Casino',
    city: 'Pacheco',
    state: 'CA',
    vertical: 'poker_clubs',
    trackingToken: 'ao_0123456789abcdef0123456789ab',
     recipientEmail: 'admin@californiagrandcasino.com',
    touchNumber: 1,
    featuredTournamentLabel: '$150 Friday Deepstack $10K GTD',
    cashStakesLabel: '1/3 & 2/5 NLH',
    localPlayerDemandCount: 14,
  });
  assert.ok(typeof personalizedDraft.html === 'string' && personalizedDraft.html.length > 80);
  assert.ok(typeof personalizedDraft.text === 'string' && personalizedDraft.text.length > 80, 'Every outreach email must include a plain-text multipart twin (#16a)');
  assert.doesNotMatch(personalizedDraft.text, /<\/(?:div|p|table|html)>/i);
  assert.match(personalizedDraft.text, /California Grand Casino/);

  const postDemoDraft = lifecycle.buildAutonomousOutreachEmail({
    organizationName: 'Lodge Poker Club',
    city: 'Round Rock',
    state: 'TX',
    vertical: 'poker_clubs',
    trackingToken: 'ao_fedcba9876543210fedcba987654',
    recipientEmail: 'info@lodgecc.com',
    touchNumber: 'post_demo_followup',
    demoSurfacesExplored: ['waitlist', 'tournaments', 'cashier'],
  });
  assert.match(postDemoDraft.text, /Waitlist Desk/);
  assert.match(postDemoDraft.text, /Tournament Clock/);

  // Referral extraction & intent smart-reply drafts (#12, #17)
  const referralBody = 'Hi Dan, I only handle hotel front desk - please reach out to Mike Smith, our Poker Room Director, at msmith@oakscardclub.com instead.';
  assert.equal(
    lifecycle.extractReferredDecisionMakerEmail(referralBody, { senderEmail: 'frontdesk@oakscardclub.com' }),
    'msmith@oakscardclub.com'
  );
  assert.equal(
    lifecycle.classifyInboundGrowthReplyIntent(referralBody, 'Re: Oaks Card Club', { senderEmail: 'frontdesk@oakscardclub.com' }),
    'referral'
  );
  assert.equal(
    lifecycle.classifyInboundGrowthReplyIntent('What is the monthly pricing for a 15-table poker club?', 'Re: Club JAQK'),
    'pricing'
  );
  assert.equal(
    lifecycle.classifyInboundGrowthReplyIntent('Can we import our waitlist and player database from Bravo Poker Live?', 'Re: Club Commander'),
    'migration'
  );
  const smartDraft = lifecycle.buildSmartReplyDraftForIntent({
    intent: 'pricing',
    organizationName: 'Oaks Card Club',
    senderName: 'Mike',
  });
  assert.match(smartDraft, /Oaks Card Club/);

  // 6. Capture request_custom_jaqk_mirror, Multi-Channel CRM UI, Home-Game Seat Share Bar, Venue/Series Demo Links & Online Warmup Bars (#7, #10, #14, #19, #158)
  const p14Tables = {
    growth_auto_outreach_queue: [
      {
        id: 'q-mirror-1',
        tracking_token: 'ao_11223344556677889900aabbccdd',
        prospect_email: 'gm@austincardhouse.com',
        organization_name: 'Austin Card House',
        city: 'Austin',
        state: 'TX',
        venue_id: 2290,
        vertical: 'poker_clubs',
        captured_lead_id: 'cap-mirror-1',
        outreach_status: 'clicked',
        custom_mirror_requested_at: null,
        metadata: { isSyntheticProbe: true, pokerTables: 22 },
      },
    ],
    growth_captured_leads: [
      {
        id: 'cap-mirror-1',
        table_code: 'PC-MIRR01',
        vertical: 'poker_clubs',
        organization_name: 'Austin Card House',
        email: 'gm@austincardhouse.com',
        whale_score: 88,
        triage_status: 'new',
        tool_config: { isSyntheticProbe: true },
      },
    ],
    growth_suppressions: [],
  };
  const makeChain = (tableName) => {
    const rows = p14Tables[tableName] || [];
    let filtered = [...rows];
    let pendingPatch = null;
    const chain = {
      select: () => chain,
      eq: (col, val) => {
        filtered = filtered.filter((r) => r[col] === val);
        if (pendingPatch) {
          for (const r of filtered) Object.assign(r, pendingPatch);
        }
        return chain;
      },
      limit: () => chain,
      maybeSingle: async () => ({ data: filtered[0] || null, error: null }),
      update: (patch) => {
        pendingPatch = patch;
        return chain;
      },
      insert: (payload) => {
        const arr = Array.isArray(payload) ? payload : [payload];
        for (const item of arr) rows.push({ id: `ins-${rows.length + 1}`, ...item });
        filtered = arr;
        return chain;
      },
      then: (resolve, reject) => Promise.resolve({ data: filtered, error: null }).then(resolve, reject),
    };
    return chain;
  };
  const p14Sb = { from: (tbl) => makeChain(tbl) };

  const captureMod = await loadModule(
    'pages/api/growth/capture.js',
    {
      apiSupabase: { getServiceSupabase: () => p14Sb },
      apiRateLimit: { applyRateLimit: () => true, LIMITS: { read: {}, write: {} } },
      apiErrorHandler: { reportApiError: () => {} },
      pokerLeadEngine: engine,
      'pokerLeadTokens.server': await import('../src/lib/growth/pokerLeadTokens.server.mjs'),
      'growthReceiptDelivery.server': { sendGrowthCaptureReceipt: async () => ({ ok: true }) },
      'growthEventLifecycle.server': lifecycle,
      indexingService: { submitToIndexNow: async () => ({ ok: true }) },
    },
    createRouteContext()
  );

  let mirrorStatus = 0;
  let mirrorBody = null;
  const mockRes = {
    setHeader: () => {},
    status(code) {
      mirrorStatus = code;
      return this;
    },
    json(payload) {
      mirrorBody = payload;
      return this;
    },
  };
  await captureMod.namespace.default(
    {
      method: 'POST',
      headers: {},
      body: {
        action: 'request_custom_jaqk_mirror',
        outreachToken: 'ao_11223344556677889900aabbccdd',
        skipOwnerAlert: true,
      },
    },
    mockRes
  );
  assert.equal(mirrorStatus, 200);
  assert.equal(mirrorBody?.ok, true);
  assert.equal(mirrorBody?.mirrorRequested, true);
  assert.equal(mirrorBody?.mode, 'outreach_token');
  assert.equal(JSON.stringify(mirrorBody).includes('gm@austincardhouse.com'), false, 'Custom mirror response must redact prospect email PII');
  assert.equal(p14Tables.growth_auto_outreach_queue[0].outreach_status, 'claimed');
  assert.ok(p14Tables.growth_auto_outreach_queue[0].custom_mirror_requested_at);
  assert.equal(p14Tables.growth_captured_leads[0].triage_status, 'vip_starred');

  const adminUi14 = readFileSync(join(process.cwd(), 'src/components/growth/clients/AdminGrowthLeadsClient.jsx'), 'utf8');
  assert.match(adminUi14, /auto-outreach-multichannel-rooms/, 'Admin UI must render 448-room multi-channel sub-queue (#7)');
  assert.match(adminUi14, /Queue Referred Manager/, 'Admin UI must expose 1-click Queue Referred Manager action (#12b)');
  assert.match(adminUi14, /Smart Reply/, 'Admin UI must expose 1-click Smart Reply draft (#17b)');

  const hgStartSrc = readFileSync(join(process.cwd(), 'src/components/growth/clients/HomeGameStartClient.jsx'), 'utf8');
  assert.match(hgStartSrc, /home-game-group-share-bar/, 'HomeGameStartClient must render 1-tap group-chat seat-claim share bar (#14)');
  const tableScanPageSrc = readFileSync(join(process.cwd(), 'pages/table-scan/[code].js'), 'utf8');
  assert.match(tableScanPageSrc, /Seats Open Tonight/, 'table-scan SSR Head must emit live Seats Open Tonight OG copy (#14)');

  const venueClaimSrc = readFileSync(join(process.cwd(), 'src/components/poker-near-me/VenueOwnerClaimCard.jsx'), 'utf8');
  const seriesBridgeSrc = readFileSync(join(process.cwd(), 'src/components/poker-series/SeriesOrganizerCrewBridge.jsx'), 'utf8');
  assert.match(venueClaimSrc, /venue-try-jaqk-demo-link/, 'VenueOwnerClaimCard must link to pre-filled /commander/demo (#10b)');
  assert.match(seriesBridgeSrc, /series-try-jaqk-demo-link/, 'SeriesOrganizerCrewBridge must link to pre-filled /commander/demo (#10b)');

  const pokerSeriesPageSrc = readFileSync(join(process.cwd(), 'pages/hub/poker-series.js'), 'utf8');
  const dailyTourneysPageSrc = readFileSync(join(process.cwd(), 'pages/hub/daily-tournaments.js'), 'utf8');
  assert.match(pokerSeriesPageSrc, /series-online-warmup-capture-bar/, 'poker-series hub must include online warmup capture bar (#19)');
  assert.match(dailyTourneysPageSrc, /tournaments-online-warmup-capture-bar/, 'daily-tournaments hub must include online warmup capture bar (#19)');

  const liveRemindersSrc = readFileSync(join(process.cwd(), 'pages/api/cron/live-reminders.js'), 'utf8');
  assert.match(liveRemindersSrc, /healedWebsitesCount/, 'live-reminders must map healedWebsitesCount from scraper telemetry (#158)');
  assert.match(liveRemindersSrc, /pdfEmailsExtractedCount/, 'live-reminders must surface pdfEmailsExtractedCount telemetry (#158)');
});




test('Phase 15 Master Suite: Strict Commercial Prospect Classifier (.gov/tourism/mega-competitor block), Off-Site @domain Email Rescue, Pre-Series 14-60d Buying-Window Priority, 38s Deadline, 20-40-char outreachIdentity, Deliverability Circuit-Breaker, 3-Arm Subject Bandit, Touch-3 Breakup, +21d Dormant Host Reactivation, Referral Auto-Queue & 1-Cap Concierge Auto-Reply, Self-Serve Trial Attribution, Player Venue Demand Trigger, Room Preview OG & ROI Calculator', async () => {
  const { readFileSync } = await import('node:fs');
  const { join } = await import('node:path');
  const engine = await import('../src/lib/growth/pokerLeadEngine.mjs');
  const scraper = await import('../src/lib/growth/autonomousLeadScraper.server.mjs');
  const lifecycle = await import('../src/lib/growth/growthEventLifecycle.server.mjs');
  const identity = await import('../src/lib/growth/outreachIdentity.mjs');
  const { loadModule, createRouteContext } = await import('./helpers/api-route-vm.mjs');

  // 1. Migration 20261231034822 schema, zero banned dashes, zero poker_venues row mutations (#162 hardening)
  const mig15Path = 'supabase/migrations/20261231034822_poker_growth_handsfree_autonomy_phase15.sql';
  const mig15Sql = readFileSync(join(process.cwd(), mig15Path), 'utf8');
  assert.match(mig15Sql, /ADD COLUMN IF NOT EXISTS touch3_sent_at timestamptz/);
  assert.match(mig15Sql, /ADD COLUMN IF NOT EXISTS concierge_auto_replied_at timestamptz/);
  assert.match(mig15Sql, /ADD COLUMN IF NOT EXISTS subject_variant text/);
  assert.match(mig15Sql, /ADD COLUMN IF NOT EXISTS trial_provisioned_at timestamptz/);
  assert.match(mig15Sql, /ADD COLUMN IF NOT EXISTS domain_search_attempted_at timestamptz/);
  assert.doesNotMatch(mig15Sql, /[\u2013\u2014]/, 'Phase 15 SQL migration must contain zero banned en/em dashes');
  assert.doesNotMatch(
    mig15Sql,
    /\b(?:INSERT\s+INTO|UPDATE|DELETE\s+FROM)\s+(?:public\.)?poker_venues\b/i,
    'Phase 15 SQL migration must not mutate poker_venues rows without snapshot refresh'
  );

  // 2. Extractor v15 & Strict Commercial Prospect Classifier (catches all 7 live 02:26Z/03:26Z false positives)
  assert.equal(engine.CURRENT_OUTREACH_EXTRACTOR_VERSION, 15);
  assert.ok(engine.ALLOWED_OUTREACH_SOURCE_TYPES.includes('domain_search_rescue'));
  assert.ok(engine.ALLOWED_OUTREACH_SOURCE_TYPES.includes('player_demand_trigger'));

  for (const bad of [
    { domain: 'houstontx.gov', organizationName: 'City of Houston eGovernment Center', vertical: 'casino_vendors' },
    { domain: 'chandleraz.gov', email: 'economicdevelopment@chandleraz.gov', organizationName: 'Chandler Elks Lodge', vertical: 'charities' },
    { domain: 'houston.com', organizationName: 'Houston, Texas: Things to Do, Places to Eat & Neighborhoods', vertical: 'casino_vendors' },
    { domain: 'visitpittsburgh.com', organizationName: 'Visit Pittsburgh', vertical: 'home_games' },
    { domain: 'san.com', organizationName: 'A Farewell from Straight Arrow News', vertical: 'home_games' },
    { domain: 'sanmar.com', organizationName: 'Wholesale Apparel, Bags and Caps', vertical: 'home_games' },
    { domain: 'pokerstarslive.com', organizationName: 'PokerStars Open USA', vertical: 'poker_clubs' },
    { domain: 'ggpoker.com', organizationName: 'GGPoker World Festival', vertical: 'poker_clubs' },
  ]) {
    assert.equal(
      engine.isDisqualifiedOutreachDomainOrOrg(bad),
      true,
      `Expected non-prospect domain/org to be disqualified: ${JSON.stringify(bad)}`
    );
  }
  for (const good of [
    { domain: 'pbkennelclub.com', organizationName: 'Palm Beach Kennel Club', vertical: 'poker_clubs' },
    { domain: 'canterburypark.com', organizationName: 'Canterbury Park Card Club', vertical: 'poker_clubs' },
    { domain: 'texascardhouse.com', organizationName: 'Texas Card House Austin', vertical: 'poker_clubs' },
    { domain: 'mit.edu', organizationName: 'MIT Student Poker Club', vertical: 'college_corporate' },
  ]) {
    assert.equal(
      engine.isDisqualifiedOutreachDomainOrOrg(good),
      false,
      `Expected real poker prospect to pass classifier: ${JSON.stringify(good)}`
    );
  }
  assert.equal(engine.hasCommercialProspectPageSignals('<html><body>Texas Holdem Poker Room Cash Games & Daily Tournaments</body></html>', 'poker_clubs'), true);
  assert.equal(engine.hasCommercialProspectPageSignals('<html><body>Wholesale T-Shirts Apparel Bags And Caps</body></html>', 'home_games'), false);

  // 3. Pre-Series 14-60d Buying-Window Priority & 20-40-char outreachIdentity
  const refNow = new Date('2027-01-01T12:00:00Z');
  assert.equal(engine.scorePreEventBuyingWindowPriority('2027-01-30', refNow), 3);
  assert.equal(engine.scorePreEventBuyingWindowPriority('2027-01-05', refNow), 2);
  assert.equal(engine.scorePreEventBuyingWindowPriority('2027-04-15', refNow), 1);

  const tok32 = 'ao_11223344556677889900aabbccddeeff';
  const sender32 = identity.outreachSender(tok32, { RESEND_BULK_API_KEY: 're_test_pro' });
  assert.equal(sender32.from, 'Dan at Smarter.Poker <dan@outreach.smarter.poker>');
  assert.equal(sender32.replyTo, 'organizers+11223344556677889900aabbccddeeff@outreach.smarter.poker');
  assert.equal(
    identity.outreachTokenFromRecipients(['organizers+11223344556677889900AABBCCDDEEFF@outreach.smarter.poker']),
    tok32
  );

  // 4. Off-Site "@<domain>" Email Discovery Waterfall (#5)
  const domainRescueVenues = [
    {
      id: 9015,
      name: 'Emerald Downs Card Room',
      slug: 'emerald-downs-card-room',
      city: 'Auburn',
      state: 'WA',
      website: 'https://emeralddownscardroom.com',
      email: null,
      is_active: true,
      is_claimed: false,
      commander_enabled: false,
      is_suppressed: false,
      last_outreach_crawled_at: '2026-12-30T12:00:00Z',
      domain_search_attempted_at: null,
    },
  ];
  const domainRescueQueue = [];
  const domainRescueCaptured = [];
  const makeRescueChain = (tbl) => {
    const store =
      tbl === 'poker_venues'
        ? domainRescueVenues
        : tbl === 'growth_auto_outreach_queue'
          ? domainRescueQueue
          : tbl === 'growth_captured_leads'
            ? domainRescueCaptured
            : [];
    let rows = [...store];
    let pendingPatch = null;
    const chain = {
      select: () => chain,
      eq: (col, val) => {
        rows = rows.filter((r) => r[col] === val);
        if (pendingPatch) for (const r of rows) Object.assign(r, pendingPatch);
        return chain;
      },
      neq: (col, val) => {
        rows = rows.filter((r) => r[col] !== val);
        return chain;
      },
      is: (col, val) => {
        rows = rows.filter((r) => (val === null ? r[col] == null : r[col] === val));
        if (pendingPatch) for (const r of rows) Object.assign(r, pendingPatch);
        return chain;
      },
      not: (col, op, val) => {
        if (op === 'is' && val === null) rows = rows.filter((r) => r[col] != null);
        return chain;
      },
      in: (col, vals) => {
        rows = rows.filter((r) => Array.isArray(vals) && vals.includes(r[col]));
        return chain;
      },
      order: () => chain,
      limit: () => chain,
      maybeSingle: async () => ({ data: rows[0] || null, error: null }),
      update: (patch) => {
        pendingPatch = patch;
        return chain;
      },
      insert: (payload) => {
        const arr = (Array.isArray(payload) ? payload : [payload]).map((item, idx) => ({
          id: `res-${store.length + idx + 1}`,
          ...item,
        }));
        store.push(...arr);
        rows = arr;
        return chain;
      },
      upsert: (payload) => chain.insert(payload),
      then: (resolve, reject) => Promise.resolve({ data: rows, error: null }).then(resolve, reject),
    };
    return chain;
  };
  const rescueRes = await scraper.rescueNoEmailVenuesViaPublicDomainSearch(
    { from: makeRescueChain },
    {
      batchSize: 3,
      fetchImpl: async (url) => {
        if (String(url).includes('bing.com/search')) {
          return new Response(
            '<rss><channel><item><title>Emerald Downs Card Room Tournaments</title><link>https://emeralddownscardroom.com/tournaments</link><description>Contact our poker room floor desk at poker@emeralddownscardroom.com for daily tournament structures.</description></item></channel></rss>',
            { status: 200, headers: { 'content-type': 'application/rss+xml' } }
          );
        }
        return new Response('<html><body>Poker Room poker@emeralddownscardroom.com</body></html>', {
          status: 200,
          headers: { 'content-type': 'text/html' },
        });
      },
      dnsResolver: {
        resolveMx: async () => [{ exchange: 'mx.emeralddownscardroom.com', priority: 10 }],
        resolve4: async () => ['198.51.100.77'],
      },
    }
  );
  assert.equal(rescueRes.emailsExtracted, 1);
  assert.equal(domainRescueVenues[0].email, 'poker@emeralddownscardroom.com');
  assert.ok(domainRescueVenues[0].domain_search_attempted_at);

  // 5. Deliverability Circuit-Breaker & 3-Arm Empirical Bayes Subject Bandit (#7, #8)
  const healthyCircuit = lifecycle.evaluateOutreachDeliverabilityCircuitBreaker(
    Array.from({ length: 40 }, (_, i) => ({
      touch1_sent_at: '2026-12-30T15:00:00Z',
      outreach_status: i === 0 ? 'bounced' : 'touch1_sent', // 1/40 = 2.5% < 3%
    })),
    90
  );
  assert.equal(healthyCircuit.state, 'healthy');
  assert.equal(healthyCircuit.effectiveDailyCap, 90);

  const throttledCircuit = lifecycle.evaluateOutreachDeliverabilityCircuitBreaker(
    Array.from({ length: 25 }, (_, i) => ({
      touch1_sent_at: '2026-12-30T15:00:00Z',
      outreach_status: i < 1 ? 'bounced' : 'touch1_sent', // 1/25 = 4% -> throttled
    })),
    90
  );
  assert.equal(throttledCircuit.state, 'throttled');
  assert.equal(throttledCircuit.effectiveDailyCap, 45);

  const freshBounceIso = new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString();
  const pausedCircuit = lifecycle.evaluateOutreachDeliverabilityCircuitBreaker(
    Array.from({ length: 25 }, (_, i) => ({
      touch1_sent_at: freshBounceIso,
      updated_at: freshBounceIso,
      outreach_status: i < 2 ? 'bounced' : 'touch1_sent', // 2/25 = 8% >= 5% -> paused_high_bounce (reopened after 12h via outreachTrialCap)
    })),
    90
  );
  assert.equal(pausedCircuit.state, 'paused_high_bounce');
  assert.equal(pausedCircuit.effectiveDailyCap, 0);

  const agedBounceIso = new Date(Date.now() - 36 * 60 * 60 * 1000).toISOString();
  const reopenedCap = lifecycle.outreachTrialCap(
    Array.from({ length: 25 }, (_, i) => ({
      touch1_sent_at: agedBounceIso,
      updated_at: agedBounceIso,
      outreach_status: i < 2 ? 'bounced' : 'touch1_sent',
    })),
    Date.now()
  );
  assert.equal(reopenedCap, lifecycle.OUTREACH_TRIAL_DAILY_CAP);

  const banditHistory = [
    ...Array.from({ length: 12 }, () => ({ subject_variant: 'a', human_click_count: 0, outreach_status: 'touch1_sent' })),
    ...Array.from({ length: 12 }, (_, i) => ({ subject_variant: 'b', human_click_count: i < 8 ? 1 : 0, outreach_status: i < 8 ? 'clicked' : 'touch1_sent' })),
    ...Array.from({ length: 12 }, () => ({ subject_variant: 'c', human_click_count: 0, outreach_status: 'touch1_sent' })),
  ];
  const pickedVariants = Array.from({ length: 8 }, (_, idx) =>
    lifecycle.selectOutreachSubjectVariantBandit(banditHistory, `exploit-seed-${idx}`)
  );
  assert.ok(
    pickedVariants.filter((v) => v === 'b').length >= 5,
    `Expected winning arm 'b' to dominate exploitation picks, got ${pickedVariants.join(',')}`
  );

  // Touch-3 Breakup + Series Kickoff Date + Referral Intro + Self-Serve Trial Link in Email Builder
  const t1ReferralMail = lifecycle.buildAutonomousProspectOutreachEmail(
    {
      tracking_token: tok32,
      prospect_email: 'director@austincardhouse.com',
      organization_name: 'Austin Card House',
      vertical: 'poker_clubs',
      city: 'Austin',
      state: 'TX',
      venue_id: 2290,
      metadata: {
        referredByEmail: 'frontdesk@austincardhouse.com',
        seriesStartDate: new Date(Date.now() + 25 * 86400000).toISOString().slice(0, 10),
        pokerTables: 20,
      },
    },
    {
      touchNumber: 1,
      subjectVariant: 'b',
      unsubUrl: 'https://smarter.poker/api/growth/unsubscribe?t=test',
    }
  );
  assert.match(t1ReferralMail.html, /frontdesk@austincardhouse\.com/);
  assert.match(t1ReferralMail.html, /commander\/register\?tier=club/);
  assert.doesNotMatch(t1ReferralMail.html, /[\u2013\u2014]/);

  const t3Mail = lifecycle.buildAutonomousProspectOutreachEmail(
    {
      tracking_token: tok32,
      prospect_email: 'director@austincardhouse.com',
      organization_name: 'Austin Card House',
      vertical: 'poker_clubs',
      city: 'Austin',
      state: 'TX',
    },
    {
      touchNumber: 3,
      unsubUrl: 'https://smarter.poker/api/growth/unsubscribe?t=test',
    }
  );
  assert.ok(t3Mail.subject.length > 5 && t3Mail.text.length > 20);
  assert.doesNotMatch(t3Mail.html, /[\u2013\u2014]/);

  // 6. Closed-Loop Self-Serve Trial Attribution (`record_commander_trial_provisioned`) in capture.js
  const p15Tables = {
    growth_auto_outreach_queue: [
      {
        id: 'q-p15-trial-1',
        dedupe_key: 'email:gm@palmbeachpoker.com',
        tracking_token: tok32,
        prospect_email: 'gm@palmbeachpoker.com',
        organization_name: 'Palm Beach Poker Room',
        city: 'West Palm Beach',
        state: 'FL',
        venue_id: 3101,
        vertical: 'poker_clubs',
        captured_lead_id: 'cap-p15-trial-1',
        outreach_status: 'clicked',
        trial_provisioned_at: null,
        provisioned_venue_id: null,
        metadata: { isSyntheticProbe: true },
      },
    ],
    growth_captured_leads: [
      {
        id: 'cap-p15-trial-1',
        table_code: 'PC-TRIAL1',
        vertical: 'poker_clubs',
        organization_name: 'Palm Beach Poker Room',
        email: 'gm@palmbeachpoker.com',
        whale_score: 90,
        triage_status: 'vip_starred',
        trial_provisioned_at: null,
        provisioned_venue_id: null,
        tool_config: { isSyntheticProbe: true },
      },
    ],
    growth_suppressions: [],
  };
  const p15Sb = {
    from: (tbl) => {
      const store = p15Tables[tbl] || [];
      let filtered = [...store];
      let pendingPatch = null;
      const chain = {
        select: () => chain,
        eq: (col, val) => {
          filtered = filtered.filter((r) => r[col] === val);
          if (pendingPatch) for (const r of filtered) Object.assign(r, pendingPatch);
          return chain;
        },
        in: (col, vals) => {
          filtered = filtered.filter((r) => Array.isArray(vals) && vals.includes(r[col]));
          return chain;
        },
        limit: () => chain,
        maybeSingle: async () => ({ data: filtered[0] || null, error: null }),
        update: (patch) => {
          pendingPatch = patch;
          return chain;
        },
        insert: (payload) => {
          const arr = Array.isArray(payload) ? payload : [payload];
          store.push(...arr);
          filtered = arr;
          return chain;
        },
        then: (resolve, reject) => Promise.resolve({ data: filtered, error: null }).then(resolve, reject),
      };
      return chain;
    },
  };

  const captureMod15 = await loadModule(
    'pages/api/growth/capture.js',
    {
      apiSupabase: { getServiceSupabase: () => p15Sb },
      apiRateLimit: { applyRateLimit: () => true, LIMITS: { read: {}, write: {} } },
      apiErrorHandler: { reportApiError: () => {} },
      pokerLeadEngine: engine,
      'pokerLeadTokens.server': await import('../src/lib/growth/pokerLeadTokens.server.mjs'),
      'growthReceiptDelivery.server': { sendGrowthCaptureReceipt: async () => ({ ok: true }) },
      'growthEventLifecycle.server': lifecycle,
      indexingService: { submitToIndexNow: async () => ({ ok: true }) },
    },
    createRouteContext()
  );

  let trialStatus = 0;
  let trialBody = null;
  await captureMod15.namespace.default(
    {
      method: 'POST',
      headers: {},
      body: {
        action: 'record_commander_trial_provisioned',
        outreachToken: tok32,
        venueId: 3101,
        organizationName: 'Palm Beach Poker Room',
        tier: 'club',
        skipOwnerAlert: true,
      },
    },
    {
      setHeader: () => {},
      status(c) {
        trialStatus = c;
        return this;
      },
      json(b) {
        trialBody = b;
        return this;
      },
    }
  );
  assert.equal(trialStatus, 200);
  assert.equal(trialBody?.ok, true);
  assert.equal(trialBody?.converted, true);
  assert.equal(JSON.stringify(trialBody).includes('gm@palmbeachpoker.com'), false, 'Trial conversion response must redact prospect PII');
  assert.equal(p15Tables.growth_auto_outreach_queue[0].outreach_status, 'converted');
  assert.ok(p15Tables.growth_auto_outreach_queue[0].trial_provisioned_at);
  assert.equal(p15Tables.growth_auto_outreach_queue[0].provisioned_venue_id, 3101);
  assert.equal(p15Tables.growth_captured_leads[0].triage_status, 'converted');
  assert.equal(p15Tables.growth_captured_leads[0].whale_score, 99);

  // 7. Source Contracts Across New Phase 15 Surfaces (ROI Calculator, Room Preview OG, Venue Demand Bar, Partner Spotlight, Cohort Funnel)
  const roiPageSrc = readFileSync(join(process.cwd(), 'pages/club-commander/poker-room-roi-calculator.js'), 'utf8');
  assert.ok(roiPageSrc.split('\n').length <= 240, 'ROI calculator SSR page shell must stay <= 240 lines');
  assert.match(roiPageSrc, /FaqSection/, 'ROI calculator SSR page must render visible FaqSection');
  assert.doesNotMatch(roiPageSrc, /[\u2013\u2014]/);

  const previewOgSrc = readFileSync(join(process.cwd(), 'pages/api/og/commander-room-preview.js'), 'utf8');
  assert.match(previewOgSrc, /ImageResponse/, 'commander-room-preview must return Edge ImageResponse');
  assert.doesNotMatch(previewOgSrc, /[\u2013\u2014]/, 'commander-room-preview must carry zero em-dashes');

  const venueCard15 = readFileSync(join(process.cwd(), 'src/components/poker-near-me/VenueOwnerClaimCard.jsx'), 'utf8');
  assert.match(venueCard15, /venue-player-demand-bar/, 'VenueOwnerClaimCard must expose Trojan-horse player demand opt-in');
  assert.match(venueCard15, /venue-self-serve-trial-link/, 'VenueOwnerClaimCard must expose 1-click self-serve trial link');

  const charityDir15 = readFileSync(join(process.cwd(), 'src/components/growth/clients/CharityDirectoryClient.jsx'), 'utf8');
  assert.match(charityDir15, /verified-charity-partners-spotlight/, 'CharityDirectoryClient must render verified equipment partner spotlight');

  const adminUi15 = readFileSync(join(process.cwd(), 'src/components/growth/clients/AdminGrowthLeadsClient.jsx'), 'utf8');
  assert.match(adminUi15, /auto-outreach-cohort-funnel/, 'AdminGrowthLeadsClient must render closed-loop cohort funnel');
  assert.match(adminUi15, /auto-outreach-subject-bandit/, 'AdminGrowthLeadsClient must render subject bandit stats');
  assert.match(adminUi15, /auto-outreach-deliverability-circuit/, 'AdminGrowthLeadsClient must render deliverability circuit badge');
});

test('Phase 16 Master Suite: Migration 20261231054000, Dynamic <=44s Harvester Budget, East-Coast :14/:44 Unblock, Cross-Subdomain Outreach Cookie & Enriched Redirect, +24h Clicked-But-Unconverted Follow-Up, Upcoming poker_series Date Filter & Host-Venue Email Bridge, cardgames.io Blocklist, 501(c)(3) vs Vendor Disambiguation & ROI/CRM UI Contracts', async () => {
  // 1. Phase 16 Migration & Baseline Lineage Verification
  const p16SqlPath = join(
    process.cwd(),
    'supabase/migrations/20261231054000_poker_growth_closing_yield_phase16.sql'
  );
  const p16Sql = readFileSync(p16SqlPath, 'utf8');
  assert.match(p16Sql, /ADD COLUMN IF NOT EXISTS clicked_followup_sent_at timestamptz/);
  assert.match(p16Sql, /ADD COLUMN IF NOT EXISTS auto_enrolled_drip_at timestamptz/);
  assert.match(p16Sql, /ADD COLUMN IF NOT EXISTS last_schedule_verified_at timestamptz/);
  assert.match(p16Sql, /'cardgames\.io'/);
  const baseline16 = JSON.parse(
    readFileSync(join(process.cwd(), 'supabase/history/installed-after-baseline.json'), 'utf8')
  );
  const baselineEntries = Array.isArray(baseline16)
    ? baseline16
    : baseline16.files || baseline16.migrations || [];
  const p16Entry = baselineEntries.find(
    (m) => m.installedVersion === '20261231054000' && m.installedName === 'poker_growth_closing_yield_phase16'
  );
  assert.ok(p16Entry, 'Phase 16 migration 20261231054000 must be recorded in installed-after-baseline.json');

  // 2. Casual Browser-Game Domain Blocklist & 501(c)(3) vs Casino-Vendor Disambiguation
  const engine = await import('../src/lib/growth/pokerLeadEngine.mjs');
  for (const casualDomain of ['cardgames.io', 'solitaired.com', '247freepoker.com', 'poki.com']) {
    const check = engine.isDisqualifiedOutreachDomainOrOrg({
      domain: casualDomain,
      email: `support@${casualDomain}`,
      organizationName: 'Spades Poker House Baytown',
      vertical: 'poker_clubs',
    });
    assert.ok(check, `Casual browser-game domain ${casualDomain} must be disqualified from B2B outreach`);
  }
  assert.equal(
    engine.resolveCommercialOrCharityVertical({
      vertical: 'casino_vendors',
      organizationName: 'Girls Haven Inc.',
      text: 'Annual Charity Fundraiser Gala',
    }),
    'charities',
    '501(c)(3) shelter/foundation without rental equipment signals must disambiguate to charities'
  );
  assert.equal(
    engine.resolveCommercialOrCharityVertical({
      vertical: 'casino_vendors',
      organizationName: 'Ace Casino Party Rentals LLC',
      text: 'Full-service casino night rental and poker table rental',
    }),
    'casino_vendors',
    'Genuine casino party equipment suppliers must remain in casino_vendors'
  );

  // 3. Cross-Subdomain sp_jaqk_outreach Cookie & Enriched Redirect Destination
  const lifecycle = await import('../src/lib/growth/growthEventLifecycle.server.mjs');
  const scraper = await import('../src/lib/growth/autonomousLeadScraper.server.mjs');
  const { loadModule, createRouteContext } = await import('./helpers/api-route-vm.mjs');
  const captureMod = await loadModule(
    'pages/api/growth/capture.js',
    {
      apiSupabase: { getServiceSupabase: () => null },
      apiRateLimit: { applyRateLimit: () => true, LIMITS: { read: {}, write: {} } },
      apiErrorHandler: { reportApiError: () => {} },
      pokerLeadEngine: engine,
      'pokerLeadTokens.server': await import('../src/lib/growth/pokerLeadTokens.server.mjs'),
      'growthReceiptDelivery.server': { sendGrowthCaptureReceipt: async () => ({ ok: true }) },
      'growthEventLifecycle.server': lifecycle,
      indexingService: { submitToIndexNow: async () => ({ ok: true }) },
    },
    createRouteContext()
  );
  assert.equal(typeof captureMod.namespace.enrichOutreachRedirectDestination, 'function');
  const enrichedDemo = captureMod.namespace.enrichOutreachRedirectDestination(
    'https://smarter.poker/commander/demo',
    {
      organization_name: 'Turlock Poker Room',
      city: 'Turlock',
      state: 'CA',
      venue_id: 2450,
      metadata: { pokerTables: 7 },
    },
    'ao_aabbccddeeff001122334455'
  );
  assert.match(enrichedDemo, /outreach=ao_aabbccddeeff001122334455/);
  assert.match(enrichedDemo, /org=Turlock\+Poker\+Room/);
  assert.match(enrichedDemo, /tables=7/);
  assert.match(enrichedDemo, /venueId=2450/);

  // 4. +24h Clicked-But-Unconverted Closing Follow-Up Email & /start/charity-poker Route Contract
  const charityTouch1 = lifecycle.buildAutonomousOutreachEmail({
    organizationName: 'Girls Haven Inc.',
    city: 'Beaumont',
    state: 'TX',
    vertical: 'casino_vendors',
    trackingToken: 'ao_11223344556677889900aabb',
    touchNumber: 1,
  });
  assert.doesNotMatch(charityTouch1.html, /\/start\/charity(?:["'?&]|$)/, 'Must never emit 404 /start/charity route');

  const clickedFollowupMail = lifecycle.buildAutonomousOutreachEmail({
    organizationName: 'Turlock Poker Room',
    city: 'Turlock',
    state: 'CA',
    vertical: 'poker_clubs',
    trackingToken: 'ao_aabbccddeeff001122334455',
    touchNumber: 'clicked_followup',
    pokerTables: 7,
  });
  assert.match(clickedFollowupMail.html, /commander\/register\?[^"]*tier=club/);
  assert.match(clickedFollowupMail.html, /club-commander\/poker-room-roi-calculator/);
  assert.doesNotMatch(clickedFollowupMail.html, /[\u2013\u2014]/);
  assert.doesNotMatch(clickedFollowupMail.text, /[\u2013\u2014]/);

  // 5. Cron Source Contracts (:14/:44 Unblocked From CT Quiet-Hours & Duplicate JAQK Heartbeat Removed)
  const cronSrc = readFileSync(join(process.cwd(), 'pages/api/cron/live-reminders.js'), 'utf8');
  assert.doesNotMatch(
    cronSrc,
    /if\s*\(\s*!summary\.heldQuietHours\s*&&\s*hasOutreachRunner\s*\)/,
    'growthEventRemindersHandler must not block East-Coast 09:00 AM EST outreach behind CT summary.heldQuietHours'
  );
  assert.match(cronSrc, /clickedFollowupSentCount/);

  // 6. Upcoming poker_series Date Filter & Host-Venue Email Bridge Contract
  const scraperSrc = readFileSync(
    join(process.cwd(), 'src/lib/growth/autonomousLeadScraper.server.mjs'),
    'utf8'
  );
  assert.match(scraperSrc, /\.gte\('end_date',\s*cutoffDateYmd\)/);
  assert.match(scraperSrc, /host_venue_email/);
  assert.equal(typeof scraper.crawlUpcomingPokerSeriesForOutreach, 'function');

  // 7. Frontend Attribution, ROI Deep-Link & CRM High-Intent Clicked Priority Source Contracts
  const clubStart16 = readFileSync(
    join(process.cwd(), 'src/components/growth/clients/PokerClubStartClient.jsx'),
    'utf8'
  );
  assert.match(clubStart16, /poker-club-jaqk-demo-link/);
  assert.doesNotMatch(clubStart16, /href="\/commander\/demo"/);
  assert.doesNotMatch(clubStart16, /11\.5px/);

  const roiClient16 = readFileSync(
    join(process.cwd(), 'src/components/growth/clients/PokerRoomRoiCalculatorClient.jsx'),
    'utf8'
  );
  assert.match(roiClient16, /roi-prepared-for-badge/);
  assert.match(roiClient16, /roi-copy-share-link-btn/);
  assert.doesNotMatch(roiClient16, /[\u2013\u2014]/);

  const adminUi16 = readFileSync(
    join(process.cwd(), 'src/components/growth/clients/AdminGrowthLeadsClient.jsx'),
    'utf8'
  );
  assert.match(adminUi16, /auto-outreach-high-intent-clicked-filter/);
  assert.match(adminUi16, /auto-outreach-copy-roi-link-btn/);
});

test('Phase 17 Master Suite: Entity-Domain Precision, Scanner-Only Click Isolation, Detonation Unsubscribe Shield, SQL Priority-Tier Venues, Future-Only Series PDF, 3x/Hr Micro-Batch, Public Charity Hygiene, ROI/Owner-Proposal Attribution, Twilio B2B SMS & 91st MCP Tool', async () => {
  const scraper = await import('../src/lib/growth/autonomousLeadScraper.server.mjs');
  const lifecycle = await import('../src/lib/growth/growthEventLifecycle.server.mjs');
  const { handleMcpRpc, MCP_TOOLS } = await import('../src/lib/mcp/mcpServer.mjs');
  const { MCP_TOOLS_COUNT } = await import('../src/lib/mcp/mcpToolCount.mjs');
  const { shouldQuarantineAutomatedScannerUnsubscribe, parseB2BOrganizerSmsKeyword } = lifecycle;

  // 1. Extractor v17 & DB CHECK Constraint Source-Type Normalization Guard (#177)
  assert.equal(scraper.CURRENT_OUTREACH_EXTRACTOR_VERSION, 17);
  assert.equal(scraper.VALID_AUTO_OUTREACH_SOURCE_TYPES.length, 18);
  for (const sub of ['host_venue_email', 'series_pdf_flyer', 'bounce_domain_rescue', 'annual_gala_recap', 'unknown_sub_source']) {
    const normalized = scraper.normalizeAutoOutreachSourceType(sub);
    assert.ok(
      scraper.VALID_AUTO_OUTREACH_SOURCE_TYPES.includes(normalized),
      `normalizeAutoOutreachSourceType(${sub}) -> ${normalized} must belong to DB CHECK constraint`
    );
  }
  assert.equal(scraper.normalizeAutoOutreachSourceType('host_venue_email'), 'poker_series_website');
  assert.equal(scraper.normalizeAutoOutreachSourceType('series_pdf_flyer'), 'poker_series_website');
  assert.equal(scraper.normalizeAutoOutreachSourceType('bounce_domain_rescue'), 'domain_search_rescue');

  // 2. Entity-to-Domain Semantic Overlap Verifier & Sports Portal Blocklist (#179: Knights of Columbus vs nhl.com)
  assert.equal(
    scraper.verifyEntityMatchesDiscoveredDomain(
      'Knights of Columbus',
      'https://www.nhl.com/goldenknights/',
      'Vegas Golden Knights Official NHL'
    ),
    false
  );
  assert.equal(
    scraper.verifyEntityMatchesDiscoveredDomain(
      'Knights of Columbus',
      'https://www.kofc4422.org/charity-poker',
      'Knights of Columbus Council 4422 Poker Night'
    ),
    true
  );
  assert.equal(scraper.isEligibleScrapedOutreachEmail('eurorep@nhl.com', 'https://www.nhl.com/goldenknights/'), false);
  assert.equal(scraper.isEligibleScrapedOutreachEmail('info@espn.com', 'https://www.espn.com/poker'), false);

  // 3. Series & Venue Mail-Merge Organization Name Sanitizer (#180: '$30K' -> 'Spades Social')
  assert.equal(
    scraper.sanitizeProspectOrganizationName('$30K', 'Spades Social', 'https://www.spadessocial.com/'),
    'Spades Social'
  );
  assert.equal(
    scraper.sanitizeProspectOrganizationName('$100,000 GTD Main Event #331', '', 'https://www.spadessocial.com/'),
    'Spades Social'
  );

  // 4. Mail-Gateway Sandbox Detonation Unsubscribe Shield (#181: Hon-Dah Casino <45s scanner detonation)
  const sentIso = '2026-12-31T08:00:00.000Z';
  const baseOutreachRow = {
    touch1_sent_at: sentIso,
    human_click_count: 0,
    scanner_prefetch_count: 2,
  };
  assert.equal(
    shouldQuarantineAutomatedScannerUnsubscribe({
      method: 'POST',
      userAgent: 'Proofpoint-URLDefense/2.0',
      outreachRow: baseOutreachRow,
      hasExplicitHumanConfirm: false,
      nowMs: Date.parse('2026-12-31T08:05:00.000Z'),
    }),
    true
  );
  assert.equal(
    shouldQuarantineAutomatedScannerUnsubscribe({
      method: 'POST',
      userAgent: 'Mozilla/5.0',
      outreachRow: baseOutreachRow,
      hasExplicitHumanConfirm: false,
      nowMs: Date.parse('2026-12-31T08:00:18.000Z'),
    }),
    true
  );
  assert.equal(
    shouldQuarantineAutomatedScannerUnsubscribe({
      method: 'POST',
      userAgent: 'Mozilla/5.0',
      outreachRow: baseOutreachRow,
      hasExplicitHumanConfirm: true,
      nowMs: Date.parse('2026-12-31T08:00:18.000Z'),
    }),
    false,
    'Explicit human confirm=1 POST must NEVER be quarantined'
  );
  assert.equal(
    shouldQuarantineAutomatedScannerUnsubscribe({
      method: 'POST',
      userAgent: 'Mozilla/5.0',
      outreachRow: baseOutreachRow,
      hasExplicitHumanConfirm: false,
      nowMs: Date.parse('2026-12-31T08:10:00.000Z'),
    }),
    false,
    'Legitimate RFC 8058 user One-Click POST outside <45s detonation window must unsubscribe immediately'
  );

  // 5. Scanner-Only Click Isolation & Modeled Annual Savings in +24h Clicked Follow-Up (#181)
  const captureSrc = readFileSync(join(REPO_ROOT, 'pages/api/growth/capture.js'), 'utf8');
  assert.match(captureSrc, /record_roi_calculation/);
  assert.match(captureSrc, /send_commander_owner_proposal/);

  const roiFollowupMail = lifecycle.buildAutonomousOutreachEmail({
    organizationName: 'Turlock Poker Room',
    city: 'Turlock',
    state: 'CA',
    vertical: 'poker_clubs',
    trackingToken: 'ao_aabbccddeeff001122334455',
    touchNumber: 'clicked_followup',
    pokerTables: 14,
    metadata: { modeledAnnualSavingsDollars: 10692 },
  });
  assert.match(roiFollowupMail.html, /\$10,692\/yr/);
  assert.doesNotMatch(roiFollowupMail.html, /[\u2013\u2014]/);

  // 6. Public /charity Directory Sanitizer & Past-Recap -> Annual-Gala Classifier (#183)
  const pubOnly = lifecycle.sanitizeSeededCharityListingCandidate({
    title: 'Virginia Mercury',
    organizationName: 'Virginia Mercury',
    city: 'Baltimore',
    state: 'MD',
    sourceUrl: 'https://news.google.com/rss/articles/test',
  });
  assert.equal(pubOnly.eligibleForPublicDirectory, false);

  const pastRecap = lifecycle.sanitizeSeededCharityListingCandidate({
    title: "High rollers break Rotary's Casino Night record, raise over $415,000 for scholarships - Jackson Hole News&Guide",
    organizationName: 'Colorado Springs Charity Poker Fundraiser',
    city: 'Jackson Hole',
    state: 'WY',
    sourceUrl: 'https://www.jhnewsandguide.com/charity-poker-recap',
  });
  assert.equal(pastRecap.eligibleForPublicDirectory, false);
  assert.equal(pastRecap.isAnnualGalaRecapLead, true);

  const cleanAnte = lifecycle.sanitizeSeededCharityListingCandidate({
    title: 'Ante4Autism poker event ready with industry leaders, celebrity players.',
    organizationName: 'Furniture Today',
    city: 'SACRAMENTO',
    state: 'CA',
    sourceUrl: 'https://www.furnituretoday.com/ante4autism',
  });
  assert.equal(cleanAnte.eligibleForPublicDirectory, true);
  assert.equal(cleanAnte.city, 'Sacramento');
  assert.match(cleanAnte.organizationName, /Ante4Autism/i);

  // 7. Adaptive Warmup Daily Cap, 80/20 Bandit Winner Allocation & Twilio B2B SMS Bridge
  const healthyRows = Array.from({ length: 30 }, (_, idx) => ({
    outreach_status: idx < 4 ? 'clicked' : 'touch1_sent',
    human_click_count: idx < 4 ? 1 : 0,
    touch1_sent_at: new Date().toISOString(),
  }));
  const rampedCap = lifecycle.computeAdaptiveOutreachWarmupDailyCap(healthyRows, 90);
  assert.ok(rampedCap > 90 && rampedCap <= 125, `Expected healthy ramp > 90, got ${rampedCap}`);

  const banditStats = {
    a: { sent: 15, clicks: 0 },
    b: { sent: 15, clicks: 6 },
    c: { sent: 15, clicks: 1 },
  };
  let bWins = 0;
  for (let i = 0; i < 20; i += 1) {
    if (lifecycle.selectOutreachSubjectVariantBandit(banditStats, `seed_room_${i}`) === 'b') bWins += 1;
  }
  assert.ok(bWins >= 13, `Expected winning arm 'b' to receive ~80% allocation, got ${bWins}/20`);

  const b2bDemoSms = parseB2BOrganizerSmsKeyword('DEMO');
  assert.ok(b2bDemoSms && b2bDemoSms.vertical === 'poker_clubs');
  assert.match(b2bDemoSms.replyMessage, /commander\/demo/);
  assert.equal(parseB2BOrganizerSmsKeyword('JOIN HG-849201'), null);
  assert.equal(parseB2BOrganizerSmsKeyword('STOP'), null);

  // 8. 3x/Hr :14/:44 Micro-Batch, SQL Priority-Tier Venues, UI Source Contracts & 91st MCP Tool
  assert.equal(typeof lifecycle.runMicroBatchLeadScraper, 'function');
  assert.equal(typeof scraper.rescueBouncedOutreachViaDomainAndSocial, 'function');
  const scraperSrc17 = readFileSync(join(REPO_ROOT, 'src/lib/growth/autonomousLeadScraper.server.mjs'), 'utf8');
  assert.match(scraperSrc17, /\['poker_club',\s*'charity'\]\.slice\(0,\s*2\)/);
  assert.match(scraperSrc17, /structure_pdf_url/);
  assert.match(scraperSrc17, /host-a-league/);

  const roiUi17 = readFileSync(join(REPO_ROOT, 'src/components/growth/clients/PokerRoomRoiCalculatorClient.jsx'), 'utf8');
  assert.match(roiUi17, /roi-open-owner-proposal-btn/);
  assert.match(roiUi17, /record_roi_calculation/);

  const charityUi17 = readFileSync(join(REPO_ROOT, 'src/components/growth/clients/CharityEventClient.jsx'), 'utf8');
  assert.match(charityUi17, /charity-unclaimed-pre-rsvp-card/);

  const adminUi17 = readFileSync(join(REPO_ROOT, 'src/components/growth/clients/AdminGrowthLeadsClient.jsx'), 'utf8');
  assert.match(adminUi17, /auto-outreach-modeled-roi-badge/);
  assert.match(adminUi17, /auto-outreach-contact-packet-filter/);
  assert.match(adminUi17, /auto-outreach-copy-contact-packet-btn/);

  assert.equal(MCP_TOOLS_COUNT, 91);
  assert.equal(MCP_TOOLS.length, 91);
  const roiMcpRes = await handleMcpRpc({
    jsonrpc: '2.0',
    id: 1701,
    method: 'tools/call',
    params: {
      name: 'calculate_poker_room_software_roi_and_demo',
      arguments: {
        organizationName: 'Turlock Poker Room',
        city: 'Turlock',
        state: 'CA',
        pokerTables: 14,
        weeklyTournaments: 4,
        legacyPerTableMonthlyFee: 85,
      },
    },
  });
  const roiMcpJson = JSON.parse(roiMcpRes.result.content[0].text);
  assert.ok(roiMcpJson.projectedAnnualSavingsDollars > 0);
  assert.match(roiMcpJson.live24x7ClubJaqkSandboxUrl, /commander\/demo/);
  assert.match(roiMcpJson.interactiveRoiCalculatorUrl, /poker-room-roi-calculator/);
});

test('Phase 22 Master Suite: Vertical-Matched Club JAQK Deep-Links (#9), In-Demo Clone Hand-Raiser Bridge (#7), 1-Tap Personalized JAQK Demo Link Generator (#15) & 3+ Screen Behavioral Follow-Up + Hot Demo Visitor Pinning (#16)', async () => {
  const engine = await import('../src/lib/growth/pokerLeadEngine.mjs');
  const scraper = await import('../src/lib/growth/autonomousLeadScraper.server.mjs');
  const lifecycle = await import('../src/lib/growth/growthEventLifecycle.server.mjs');
  const tokens = await import('../src/lib/growth/pokerLeadTokens.server.mjs');
  const { createRouteContext, loadModule } = await import('./helpers/api-route-vm.mjs');

  // ── 1. Item #9: resolveVerticalClubJaqkDemoPath Vertical & Series Mapping ──
  assert.equal(typeof engine.resolveVerticalClubJaqkDemoPath, 'function');
  assert.equal(typeof scraper.resolveVerticalClubJaqkDemoPath, 'function');
  assert.equal(typeof lifecycle.resolveVerticalClubJaqkDemoPath, 'function');

  const charityPath = engine.resolveVerticalClubJaqkDemoPath('charities', {
    orgName: 'Rotary Gala 2027',
    outreachToken: 'ao_111122223333444455556666',
  });
  assert.equal(
    charityPath,
    '/commander/tournaments?demo=jaqk&fast=1&role=td&org=Rotary+Gala+2027&outreach=ao_111122223333444455556666'
  );

  const campusPath = engine.resolveVerticalClubJaqkDemoPath('college_corporate', {
    orgName: 'UT Poker Society',
  });
  assert.equal(campusPath, '/commander/tournaments?demo=jaqk&fast=1&role=td&org=UT+Poker+Society');

  const barLeaguePath = engine.resolveVerticalClubJaqkDemoPath('bar_leagues', {
    orgName: 'Austin Pub League',
    outreachToken: 'ao_aaaa22223333444455556666',
  });
  assert.equal(
    barLeaguePath,
    '/commander/leagues?demo=jaqk&fast=1&role=td&org=Austin+Pub+League&outreach=ao_aaaa22223333444455556666'
  );

  const vendorPath = engine.resolveVerticalClubJaqkDemoPath('casino_vendors', {
    orgName: 'Vegas Nights Rentals',
  });
  assert.equal(
    vendorPath,
    '/commander/table-tablets?demo=jaqk&fast=1&role=tablets&org=Vegas+Nights+Rentals'
  );

  for (const ownerVert of ['poker_clubs', 'home_games', 'creators', 'unknown_vertical']) {
    const p = engine.resolveVerticalClubJaqkDemoPath(ownerVert, {
      orgName: 'Texas Card House',
    });
    assert.equal(
      p,
      '/commander/tables?demo=jaqk&fast=1&role=owner&org=Texas+Card+House',
      `Expected /commander/tables + role=owner for ${ownerVert}`
    );
  }

  // Series source_type or series_id overrides to /commander/tournaments + role=td
  assert.equal(
    engine.resolveVerticalClubJaqkDemoPath('poker_clubs', {
      orgName: 'Mid-States Poker Tour',
      sourceType: 'poker_series_website',
    }),
    '/commander/tournaments?demo=jaqk&fast=1&role=td&org=Mid-States+Poker+Tour'
  );
  assert.equal(
    engine.resolveVerticalClubJaqkDemoPath('poker_clubs', {
      orgName: 'Heartland Classic',
      seriesId: 402,
      roleOverride: 'td',
    }),
    '/commander/tournaments?demo=jaqk&fast=1&role=td&org=Heartland+Classic'
  );

  // Touch-1 / Touch-2 emails embed vertical-matched deep link
  const barTouch1 = lifecycle.buildAutonomousProspectOutreachEmail(
    {
      organization_name: 'Lone Star Bar Poker',
      city: 'Dallas',
      state: 'TX',
      vertical: 'bar_leagues',
      tracking_token: 'ao_bbbb22223333444455556666',
      prospect_email: 'td@lonestarbarpoker.com',
    },
    { touchNumber: 1 }
  );
  assert.match(decodeURIComponent(barTouch1.liveDemoClickUrl), /\/commander\/leagues\?demo=jaqk&fast=1&role=td/);

  const clubTouch2 = lifecycle.buildAutonomousProspectOutreachEmail(
    {
      organization_name: 'Shuffle 512',
      city: 'Austin',
      state: 'TX',
      vertical: 'poker_clubs',
      tracking_token: 'ao_cccc22223333444455556666',
      prospect_email: 'info@shuffle512.com',
    },
    { touchNumber: 2 }
  );
  assert.match(decodeURIComponent(clubTouch2.liveDemoClickUrl), /\/commander\/tables\?demo=jaqk&fast=1&role=owner/);

  // ── In-memory Supabase harness for scraper + capture.js + behavioral follow-up + scheduled digest ──
  const p22Tables = {
    growth_auto_outreach_queue: [],
    growth_captured_leads: [],
    growth_suppressions: [],
    newsletter_subscribers: [],
    growth_social_leads: [],
    notifications: [],
    profiles: [{ id: '47965354-0e56-43ef-931c-ddaab82af765', email: 'dan@smarter.poker', phone: null }],
  };

  let idSeq = 1;
  const makeMemSb = () => ({
    from(table) {
      const rows = p22Tables[table] || (p22Tables[table] = []);
      const filters = [];
      let pendingOp = 'select';
      let payload = null;
      let upsertOpts = null;
      let headCountOnly = false;

      const getVal = (row, col) => {
        if (col === 'tool_config->>hourlyDigestIncludedAt') {
          return row?.tool_config?.hourlyDigestIncludedAt ?? null;
        }
        if (col === 'data->>digestSlotKey') {
          return row?.data?.digestSlotKey ?? null;
        }
        return row?.[col] ?? null;
      };

      const execute = () => {
        if (pendingOp === 'insert') {
          const items = (Array.isArray(payload) ? payload : [payload]).map((item) => ({
            id: item.id || `${table}_${idSeq++}`,
            created_at: item.created_at || new Date().toISOString(),
            ...item,
          }));
          rows.push(...items);
          return { data: items, error: null, count: items.length };
        }
        if (pendingOp === 'upsert') {
          const items = Array.isArray(payload) ? payload : [payload];
          const conflictCols = String(upsertOpts?.onConflict || 'id')
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean);
          const out = [];
          for (const item of items) {
            const existing = rows.find((r) =>
              conflictCols.every((c) => r[c] !== undefined && r[c] === item[c])
            );
            if (existing) {
              if (!upsertOpts?.ignoreDuplicates) {
                Object.assign(existing, item);
              }
              out.push(existing);
            } else {
              const created = {
                id: item.id || `${table}_${idSeq++}`,
                created_at: item.created_at || new Date().toISOString(),
                ...item,
              };
              rows.push(created);
              out.push(created);
            }
          }
          return { data: out, error: null, count: out.length };
        }
        const matched = rows.filter((r) => filters.every((fn) => fn(r)));
        if (pendingOp === 'update') {
          matched.forEach((r) => Object.assign(r, payload));
          return { data: matched.map((r) => ({ ...r })), error: null, count: matched.length };
        }
        if (headCountOnly) {
          return { data: null, error: null, count: matched.length };
        }
        return { data: matched.map((r) => ({ ...r })), error: null, count: matched.length };
      };

      const chain = {
        select(_cols, opts) {
          if (opts?.head) headCountOnly = true;
          return chain;
        },
        insert(val) {
          pendingOp = 'insert';
          payload = val;
          return chain;
        },
        upsert(val, opts) {
          pendingOp = 'upsert';
          payload = val;
          upsertOpts = opts || {};
          return chain;
        },
        update(val) {
          pendingOp = 'update';
          payload = val;
          return chain;
        },
        eq(col, val) {
          filters.push((r) => getVal(r, col) === val);
          return chain;
        },
        neq(col, val) {
          filters.push((r) => getVal(r, col) !== val);
          return chain;
        },
        is(col, val) {
          filters.push((r) => (getVal(r, col) ?? null) === val);
          return chain;
        },
        in(col, vals) {
          filters.push((r) => Array.isArray(vals) && vals.includes(getVal(r, col)));
          return chain;
        },
        gte(col, val) {
          filters.push((r) => {
            const v = getVal(r, col);
            return v != null && String(v) >= String(val);
          });
          return chain;
        },
        lte(col, val) {
          filters.push((r) => {
            const v = getVal(r, col);
            return v != null && String(v) <= String(val);
          });
          return chain;
        },
        not(col, op, val) {
          if (op === 'is') filters.push((r) => (getVal(r, col) ?? null) !== val);
          return chain;
        },
        contains() {
          return chain;
        },
        order() {
          return chain;
        },
        limit() {
          return chain;
        },
        async maybeSingle() {
          const res = execute();
          return { data: Array.isArray(res.data) ? res.data[0] || null : null, error: res.error };
        },
        then(resolve, reject) {
          return Promise.resolve().then(execute).then(resolve, reject);
        },
      };
      return chain;
    },
    rpc: async () => ({ data: false, error: null }),
  });

  const memSb = makeMemSb();

  // Verify scraper queues vertical-matched demo_url into growth_auto_outreach_queue
  const enqCharity = await scraper.upsertScrapedLeadAndEnqueueOutreach(memSb, {
    email: 'gala@austincharitypoker.org',
    websiteUrl: 'https://austincharitypoker.org/',
    sourceUrl: 'https://austincharitypoker.org/gala',
    organizationName: 'Austin Charity Poker',
    vertical: 'charities',
    sourceType: 'charity_event_website',
    city: 'Austin',
    state: 'TX',
    mxVerified: true,
    extraMetadata: { extractionMethod: 'mailto' },
  });
  assert.equal(enqCharity.queued, true);
  const queuedCharityRow = p22Tables.growth_auto_outreach_queue.find(
    (r) => r.id === enqCharity.queueId
  );
  assert.ok(queuedCharityRow);
  assert.match(
    queuedCharityRow.demo_url,
    /^https:\/\/smarter\.poker\/commander\/tournaments\?demo=jaqk&fast=1&role=td&org=Austin\+Charity\+Poker&outreach=ao_/
  );
  queuedCharityRow.touch1_sent_at = '2026-12-20T16:00:00.000Z';
  queuedCharityRow.outreach_status = 'touch1_sent';

  let whaleAlertCount = 0;
  const captureMod = await loadModule(
    'pages/api/growth/capture.js',
    {
      apiSupabase: { getServiceSupabase: () => memSb },
      apiRateLimit: { applyRateLimit: () => true, LIMITS: { read: {}, write: {} } },
      apiErrorHandler: { reportApiError() {} },
      pokerLeadEngine: engine,
      'pokerLeadTokens.server': tokens,
      'growthReceiptDelivery.server': { sendGrowthCaptureReceipt: async () => ({ ok: true }) },
      outreachIdentity: outreachIdentityDeps,
      resendAccount: resendAccountDeps,
      'growthEventLifecycle.server': {
        ...lifecycle,
        sendInstantOwnerWhaleAlert: async () => {
          whaleAlertCount += 1;
          return { ok: true };
        },
        notifyOwnerOnHighValueLead: async () => {
          whaleAlertCount += 1;
          return { ok: true };
        },
      },
      indexingService: { submitToIndexNow: async () => ({ ok: true }) },
    },
    createRouteContext()
  );
  const captureRoute = captureMod.namespace.default;

  // GET /api/growth/capture?outreach=<token> (no explicit non-default dest -> redirects to vertical-matched deep link + sets cookie)
  let getRedirectCode = 0;
  let getRedirectLocation = '';
  const clickCookies = [];
  await captureRoute(
    {
      method: 'GET',
      headers: {
        host: 'smarter.poker',
        'user-agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_7) AppleWebKit/605.1.15',
        'accept-language': 'en-US,en;q=0.9',
      },
      query: { outreach: queuedCharityRow.tracking_token, dest: '/commander/demo' },
    },
    {
      setHeader(k, v) {
        if (String(k).toLowerCase() === 'set-cookie') clickCookies.push(String(v));
      },
      writeHead(code, hdrs) {
        getRedirectCode = code;
        getRedirectLocation = hdrs.Location;
      },
      end() {},
    }
  );
  assert.equal(getRedirectCode, 302);
  assert.match(getRedirectLocation, /^\/commander\/tournaments\?demo=jaqk&fast=1&role=td/);
  assert.match(getRedirectLocation, new RegExp(`outreach=${queuedCharityRow.tracking_token}`));
  assert.equal(
    clickCookies.some((c) => c.includes(`sp_jaqk_outreach=${queuedCharityRow.tracking_token}`)),
    true
  );

  // Explicit non-default allowlisted dest override is honored
  let explicitLocation = '';
  await captureRoute(
    {
      method: 'GET',
      headers: {
        'user-agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_7)',
        'accept-language': 'en-US',
      },
      query: { outreach: queuedCharityRow.tracking_token, dest: '/start/charity-poker' },
    },
    {
      setHeader() {},
      writeHead(_code, hdrs) {
        explicitLocation = hdrs.Location;
      },
      end() {},
    }
  );
  assert.match(explicitLocation, /^\/start\/charity-poker\?/);

  // ── 2. Item #7 Hub Bridge: action === 'capture_jaqk_demo_handraiser' ──
  const invokePostCapture = async (body) => {
    let statusCode = 200;
    let jsonPayload = null;
    await captureRoute(
      {
        method: 'POST',
        headers: { 'x-forwarded-for': '198.51.100.77' },
        body,
      },
      {
        setHeader() {},
        status(c) {
          statusCode = c;
          return this;
        },
        json(p) {
          jsonPayload = p;
          return this;
        },
      }
    );
    return { statusCode, jsonPayload };
  };

  // Rejects synthetic / protected emails & missing fields
  for (const badEmail of ['demo@clubjaqk.com', 'ops@audit.smarter.poker', 'test@probe.smarter.poker']) {
    const rej = await invokePostCapture({
      action: 'capture_jaqk_demo_handraiser',
      venueName: 'Riverfront Card Club',
      contactName: 'Alex Mercer',
      email: badEmail,
    });
    assert.equal(rej.statusCode, 400, `Expected 400 for synthetic email ${badEmail}`);
    assert.equal(rej.jsonPayload.ok, false);
  }
  const missingVenue = await invokePostCapture({
    action: 'capture_jaqk_demo_handraiser',
    venueName: '',
    email: 'owner@riverfrontpoker.com',
  });
  assert.equal(missingVenue.statusCode, 400);
  const missingContact = await invokePostCapture({
    action: 'capture_jaqk_demo_handraiser',
    venueName: 'Riverfront Card Club',
  });
  assert.equal(missingContact.statusCode, 400);

  // Valid hand-raiser upserts growth_captured_leads + claims outreach row + fires ZERO off-schedule push spam
  const alertsBeforeHandraiser = whaleAlertCount;
  const handraiserQueueTok = 'ao_7777888899990000aaaabbbbcccc';
  p22Tables.growth_auto_outreach_queue.push({
    id: 'q_handraiser_1',
    tracking_token: handraiserQueueTok,
    prospect_email: 'gm@riverfrontpoker.com',
    prospect_name: 'Riverfront Card Club',
    organization_name: 'Riverfront Card Club',
    vertical: 'poker_clubs',
    source_type: 'poker_venue_website',
    website_url: 'https://riverfrontpoker.com/',
    city: 'Houston',
    state: 'TX',
    outreach_status: 'clicked',
    demo_launched_at: null,
    demo_surfaces_explored: ['/commander/tables'],
    metadata: { extractionMethod: 'mailto' },
  });

  const okHandraiser = await invokePostCapture({
    action: 'capture_jaqk_demo_handraiser',
    venueName: 'Riverfront Card Club',
    contactName: 'Jordan Vance',
    email: 'gm@riverfrontpoker.com',
    phone: '(713) 555-0148',
    city: 'Houston',
    state: 'tx',
    tableCount: 18,
    rolePersona: 'owner',
    exploredSurfaces: ['/commander/tables', '/commander/cashier', '/commander/close-day'],
    outreachToken: handraiserQueueTok,
  });
  assert.equal(okHandraiser.statusCode, 200);
  assert.equal(okHandraiser.jsonPayload.ok, true);
  assert.equal(okHandraiser.jsonPayload.outreachClaimed, true);
  assert.equal(whaleAlertCount, alertsBeforeHandraiser, 'Must NOT fire off-schedule push spam');

  const savedCloneLead = p22Tables.growth_captured_leads.find(
    (r) => r.email === 'gm@riverfrontpoker.com'
  );
  assert.ok(savedCloneLead);
  assert.equal(savedCloneLead.vertical, 'poker_clubs');
  assert.equal(savedCloneLead.organization_name, 'Riverfront Card Club');
  assert.equal(savedCloneLead.display_name, 'Jordan Vance');
  assert.equal(savedCloneLead.phone_e164, '+17135550148');
  assert.equal(savedCloneLead.city, 'Houston');
  assert.equal(savedCloneLead.state, 'TX');
  assert.equal(savedCloneLead.utm_source, 'jaqk_in_demo_clone');
  assert.equal(savedCloneLead.triage_status, 'vip_starred');
  assert.equal(savedCloneLead.whale_score, 96);
  assert.equal(savedCloneLead.table_count, 18);
  assert.match(savedCloneLead.capture_token_hash, /^[0-9a-f]{64}$/);
  assert.equal(savedCloneLead.tool_config.vip_starred, true);
  assert.equal(savedCloneLead.tool_config.tableCount, 18);
  assert.equal(savedCloneLead.tool_config.rolePersona, 'owner');
  assert.deepEqual([...savedCloneLead.tool_config.exploredSurfaces], [
    '/commander/tables',
    '/commander/cashier',
    '/commander/close-day',
  ]);
  assert.match(savedCloneLead.tool_config.adminNotes, /End-Of-Day Z-Report/);

  const updatedHandraiserQueue = p22Tables.growth_auto_outreach_queue.find(
    (r) => r.id === 'q_handraiser_1'
  );
  assert.equal(updatedHandraiserQueue.outreach_status, 'claimed');
  assert.equal(Boolean(updatedHandraiserQueue.demo_launched_at), true);
  assert.deepEqual([...updatedHandraiserQueue.demo_surfaces_explored], [
    '/commander/tables',
    '/commander/cashier',
    '/commander/close-day',
  ]);

  // Scheduled 8 AM / 12 PM / 5 PM CT Owner Digest highlights jaqk_in_demo_clone hand-raisers & includes topProspectJaqkDemoUrl (#7 + #15)
  const sentDigestEmails = [];
  const savedResendEnv = process.env.RESEND_API_KEY;
  process.env.RESEND_API_KEY = 're_test_digest_p22';
  try {
    const noonChicagoDate = new Date('2026-12-30T18:05:00.000Z'); // 12:05 PM America/Chicago
    const digestNotifications = [];
    const digestRes = await lifecycle.maybeTriggerScheduledOwnerDigestFromEvents(memSb, {
      referenceDate: noonChicagoDate,
      notifyFn: async (_sb, payload) => {
        digestNotifications.push(payload);
        return { ok: true };
      },
      fetchImpl: async (_url, init) => {
        sentDigestEmails.push(JSON.parse(init.body));
        return new Response(JSON.stringify({ id: 'msg_digest_p22' }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      },
    });
    assert.equal(digestRes.ok, true);
    assert.equal(digestRes.jaqkDemoHandraisersCount, 1);
    assert.match(
      digestRes.topProspectJaqkDemoUrl,
      /^https:\/\/smarter\.poker\/commander\/tables\?demo=jaqk&fast=1&role=owner&org=Riverfront\+Card\+Club/
    );
    assert.equal(digestNotifications.length, 1);
    assert.equal(digestNotifications[0].data.jaqkDemoHandraisersCount, 1);
    assert.equal(digestNotifications[0].data.topProspectJaqkDemoUrl, digestRes.topProspectJaqkDemoUrl);
    assert.equal(sentDigestEmails.length, 1);
    assert.match(sentDigestEmails[0].html, /\[CLUB JAQK CLONE HAND-RAISER\]/);
  } finally {
    if (savedResendEnv === undefined) delete process.env.RESEND_API_KEY;
    else process.env.RESEND_API_KEY = savedResendEnv;
  }

  // ── 3. Item #15: buildPersonalizedProspectJaqkUrl & AdminGrowthLeadsClient contracts ──
  assert.equal(
    engine.buildPersonalizedProspectJaqkUrl({
      organization_name: 'Lodge Card Club',
      vertical: 'poker_clubs',
      tracking_token: 'ao_99887766554433221100aabb',
    }),
    'https://smarter.poker/commander/tables?demo=jaqk&fast=1&role=owner&org=Lodge+Card+Club&outreach=ao_99887766554433221100aabb'
  );
  assert.equal(
    engine.buildPersonalizedProspectJaqkUrl({
      organization_name: 'Knights Gala',
      vertical: 'charities',
    }),
    'https://smarter.poker/commander/tournaments?demo=jaqk&fast=1&role=td&org=Knights+Gala'
  );

  // ── 4. Item #16: describeExploredCommanderSurfaces & 3+ Screen Behavioral Follow-Up + Suppression + Idempotency ──
  const mappedLabels = engine.describeExploredCommanderSurfaces([
    '/commander/cashier',
    '/commander/tournaments',
    '/commander/close-day',
    '/commander/waitlist',
    '/commander/tables',
    '/commander/kiosk',
    '/commander/churn-prediction',
    'cashier', // duplicate alias must deduplicate
  ]);
  assert.deepEqual(mappedLabels, [
    'Cashier Cage',
    'Live Tournament Clock',
    'End-Of-Day Z-Report',
    'Waitlist Desk',
    'Tables & Floor',
    'Player Kiosk',
    'AI Churn Prediction',
  ]);

  const hotOutreachTok = 'ao_3333444455556666777788889999';
  const hotQueueRow = {
    id: 'q_behavioral_1',
    tracking_token: hotOutreachTok,
    prospect_email: 'director@oakscardclub.com',
    prospect_name: 'Oaks Card Club',
    organization_name: 'Oaks Card Club',
    vertical: 'poker_clubs',
    source_type: 'poker_venue_website',
    website_url: 'https://oakscardclub.com/',
    city: 'Emeryville',
    state: 'CA',
    outreach_status: 'clicked',
    demo_launched_at: null,
    demo_surfaces_explored: [],
    demo_followup_sent_at: null,
    replied_at: null,
    trial_provisioned_at: null,
    metadata: { extractionMethod: 'mailto', pokerTables: 22 },
  };
  p22Tables.growth_auto_outreach_queue.push(hotQueueRow);

  // Screen 1 & Screen 2: must NOT dispatch behavioral follow-up yet
  await invokePostCapture({
    action: 'record_demo_engagement',
    outreachToken: hotOutreachTok,
    surface: '/commander/cashier',
  });
  await invokePostCapture({
    action: 'record_demo_engagement',
    outreachToken: hotOutreachTok,
    surface: '/commander/tournaments',
  });
  assert.equal(hotQueueRow.demo_surfaces_explored.length, 2);
  assert.equal(hotQueueRow.demo_followup_sent_at, null);

  // When RESEND_API_KEY is absent: 3rd screen queues for next outreach pacer tick without crashing
  const prevResend = process.env.RESEND_API_KEY;
  const prevBulkResend = process.env.RESEND_BULK_API_KEY;
  delete process.env.RESEND_API_KEY;
  delete process.env.RESEND_BULK_API_KEY;
  try {
    const queuedThird = await invokePostCapture({
      action: 'record_demo_engagement',
      outreachToken: hotOutreachTok,
      surface: '/commander/close-day',
    });
    assert.equal(queuedThird.statusCode, 200);
    assert.equal(queuedThird.jsonPayload.behavioralFollowup.queuedForPacer, true);
    assert.equal(hotQueueRow.demo_followup_sent_at, null);
  } finally {
    if (prevResend !== undefined) process.env.RESEND_API_KEY = prevResend;
    if (prevBulkResend !== undefined) process.env.RESEND_BULK_API_KEY = prevBulkResend;
  }

  // With RESEND_API_KEY present but WITHOUT owner approval (#270): holds for owner approval without stamping demo_followup_sent_at or sending mail
  const unapprovedHoldRes = await lifecycle.maybeDispatchBehavioralDemoFollowup(memSb, hotQueueRow, {
    nowIso: '2026-12-31T18:59:00.000Z',
    env: { RESEND_API_KEY: 're_test_behavioral_p22', CRON_SECRET: 'test-secret' },
    fetchImpl: async () => {
      throw new Error('Must never send behavioral follow-up without owner approval (#270)');
    },
  });
  assert.equal(unapprovedHoldRes.ok, true);
  assert.equal(unapprovedHoldRes.dispatched, false);
  assert.equal(unapprovedHoldRes.queuedForApproval, true);
  assert.equal(unapprovedHoldRes.reason, 'owner_approval_required');
  assert.equal(hotQueueRow.demo_followup_sent_at, null);
  assert.equal(hotQueueRow.last_error, 'owner_approval_required');

  // With RESEND_API_KEY + RESEND_BULK_API_KEY & explicit owner approval (#270): dispatches tailored behavioral follow-up with subaddressed Reply-To + RFC 8058 List-Unsubscribe & stamps demo_followup_sent_at ONCE
  const outreachIdentity = await import('../src/lib/growth/outreachIdentity.mjs');
  const draftedBehavioral = lifecycle.buildBehavioralDemoFollowupEmail(hotQueueRow, {
    exploredSurfaces: hotQueueRow.demo_surfaces_explored,
  });
  hotQueueRow.metadata = {
    ...hotQueueRow.metadata,
    ownerApproval: {
      recipient: hotQueueRow.prospect_email,
      touches: ['behavioral_demo_followup'],
      fingerprints: [outreachIdentity.emailFingerprint(draftedBehavioral)],
      at: '2026-12-31T18:59:30.000Z',
      words: 'Approved behavioral follow-up',
    },
  };
  const behavioralPayloads = [];
  const dispatchRes = await lifecycle.maybeDispatchBehavioralDemoFollowup(memSb, hotQueueRow, {
    nowIso: '2026-12-31T19:00:00.000Z',
    env: {
      RESEND_API_KEY: 're_test_behavioral_p22',
      RESEND_BULK_API_KEY: 're_bulk_behavioral_p23',
      CRON_SECRET: 'test-secret',
    },
    fetchImpl: async (_url, init) => {
      behavioralPayloads.push(JSON.parse(init.body));
      return new Response(JSON.stringify({ id: 'msg_behav_1' }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    },
  });
  assert.equal(dispatchRes.ok, true);
  assert.equal(dispatchRes.dispatched, true);
  assert.equal(hotQueueRow.demo_followup_sent_at, '2026-12-31T19:00:00.000Z');
  assert.equal(behavioralPayloads.length, 1);
  assert.equal(
    behavioralPayloads[0].reply_to,
    'organizers+3333444455556666777788889999@outreach.smarter.poker'
  );
  assert.equal(
    behavioralPayloads[0].headers['Reply-To'],
    'organizers+3333444455556666777788889999@outreach.smarter.poker'
  );
  assert.match(behavioralPayloads[0].headers['List-Unsubscribe'], /^<https:\/\/smarter\.poker\/api\/growth\/unsubscribe\?t=/);
  assert.equal(
    behavioralPayloads[0].headers['List-Unsubscribe-Post'],
    'List-Unsubscribe=One-Click'
  );
  assert.match(behavioralPayloads[0].text, /Cashier Cage, Live Tournament Clock, and End-Of-Day Z-Report/);
  assert.match(
    behavioralPayloads[0].text,
    /https:\/\/smarter\.poker\/commander\/register\?tier=club&org=Oaks\+Card\+Club&city=Emeryville&state=CA&tables=22&outreach=ao_3333444455556666777788889999/
  );

  // Repeat call (idempotency): NEVER sends twice once demo_followup_sent_at is stamped
  const repeatDispatch = await lifecycle.maybeDispatchBehavioralDemoFollowup(memSb, hotQueueRow, {
    nowIso: '2026-12-31T19:05:00.000Z',
    env: { RESEND_API_KEY: 're_test_behavioral_p22', CRON_SECRET: 'test-secret' },
    fetchImpl: async () => {
      throw new Error('Should never fetch twice after demo_followup_sent_at is stamped');
    },
  });
  assert.equal(repeatDispatch.dispatched, false);
  assert.equal(repeatDispatch.reason, 'already_sent');

  // Opt-out suppression check prevents behavioral follow-up & marks row unsubscribed
  p22Tables.growth_suppressions.push({
    id: 'sup_1',
    normalized_value: 'optedout@baypoker.com',
  });
  const suppressedRow = {
    id: 'q_behavioral_sup',
    tracking_token: 'ao_555566667777888899990000aaaa',
    prospect_email: 'optedout@baypoker.com',
    prospect_name: 'Bay Poker Room',
    organization_name: 'Bay Poker Room',
    vertical: 'poker_clubs',
    website_url: 'https://baypoker.com/',
    outreach_status: 'clicked',
    demo_surfaces_explored: ['/commander/cashier', '/commander/tournaments', '/commander/waitlist'],
    demo_followup_sent_at: null,
    metadata: { extractionMethod: 'mailto' },
  };
  p22Tables.growth_auto_outreach_queue.push(suppressedRow);
  const suppressedRes = await lifecycle.maybeDispatchBehavioralDemoFollowup(memSb, suppressedRow, {
    env: { RESEND_API_KEY: 're_test_behavioral_p22' },
    fetchImpl: async () => {
      throw new Error('Must never email an opted-out prospect');
    },
  });
  assert.equal(suppressedRes.dispatched, false);
  assert.equal(suppressedRes.reason, 'suppressed');
  assert.equal(suppressedRow.outreach_status, 'unsubscribed');

  // AdminGrowthLeadsClient.jsx UI contract verification (#15 + #16)
  const adminGrowthSrc = readFileSync(
    join(REPO_ROOT, 'src/components/growth/clients/AdminGrowthLeadsClient.jsx'),
    'utf8'
  );
  assert.match(adminGrowthSrc, /copy-personalized-jaqk-link-btn/);
  assert.match(adminGrowthSrc, /Copy JAQK Demo Link/);
  assert.match(adminGrowthSrc, /Copied JAQK Link/);
  assert.match(adminGrowthSrc, /filter-explored-live-demo/);
  assert.match(adminGrowthSrc, /Explored Live Demo/);
  assert.match(adminGrowthSrc, /Hot Demo Visitor \(\$\{exploredScreenCount\} Screens\)/);
});
