import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';

import {
  ALLOWED_VERTICALS,
  VERTICAL_CONFIG,
  buildPrebuiltAssetPath,
  calculateCharityPlan,
  calculateHomeGamePlan,
  detectEventMonthAndAnniversary,
  draftLeadMessages,
  extractSocialCommentEvents,
  generateRefCode,
  generateTableCode,
  matchCommentKeyword,
  normalizeHandle,
  normalizePhoneE164,
  sanitizeHttpUrl,
  scoreSocialLead,
  slugifyCharityEvent,
  validateAndNormalizeContact,
  verifyVerbatimQuotes,
} from '../src/lib/growth/pokerLeadEngine.mjs';
import {
  hashProgressiveCaptureToken,
  issueProgressiveCaptureToken,
} from '../src/lib/growth/pokerLeadTokens.server.mjs';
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
  for (const rel of ['src/lib/growth/pokerLeadEngine.mjs', 'src/lib/growth/qrSvg.mjs']) {
    const src = readFileSync(join(REPO_ROOT, rel), 'utf8');
    assert.equal(/\bnode:crypto\b|\bfrom\s+['"]crypto['"]/.test(src), false, `${rel} must not import node:crypto`);
    assert.equal(/process\.env\./.test(src), false, `${rel} must not read server process.env secrets`);
  }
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
