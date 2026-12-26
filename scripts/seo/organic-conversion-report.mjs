#!/usr/bin/env node
/**
 * Organic Search To Signup & KINGS CLUB Conversion Report (Phase 73)
 *
 * Read-only CLI that summarizes real consumer-email signups and KINGS CLUB
 * joins grouped by acquisition_landing_path, acquisition_utm_source,
 * unlock_key, and seo_source over a configurable trailing window.
 *
 * Usage:
 *   node scripts/seo/organic-conversion-report.mjs --dry-run
 *   node scripts/seo/organic-conversion-report.mjs --days 28
 *   node scripts/seo/organic-conversion-report.mjs --days 14 --json
 *
 * Security:
 *   - Strictly read-only (SELECT only via Supabase REST when not in --dry-run).
 *   - Reads NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY from env only.
 *   - Never prints, logs, or echoes credential values.
 */

const KINGS_CLUB_ID = 'a41434bb-8d0c-400a-8f0d-e8b3d65afed4';

const CONSUMER_EMAIL_DOMAINS = new Set([
  'gmail.com',
  'googlemail.com',
  'yahoo.com',
  'ymail.com',
  'hotmail.com',
  'outlook.com',
  'live.com',
  'msn.com',
  'icloud.com',
  'me.com',
  'mac.com',
  'aol.com',
  'proton.me',
  'protonmail.com',
  'comcast.net',
  'att.net',
  'verizon.net',
  'sbcglobal.net',
]);

const INTERNAL_TEST_PATTERNS = [
  /^test[-_.]/i,
  /\+test/i,
  /^e2e[-_.]/i,
  /^smoke[-_.]/i,
  /^horse[-_.]/i,
  /@smarter\.poker$/i,
  /@example\.com$/i,
];

export function isConsumerEmail(email) {
  const clean = String(email || '').trim().toLowerCase();
  if (!clean.includes('@')) return false;
  if (INTERNAL_TEST_PATTERNS.some((rx) => rx.test(clean))) return false;
  const domain = clean.split('@')[1] || '';
  return CONSUMER_EMAIL_DOMAINS.has(domain);
}

export function normalizeLandingPath(rawPath) {
  const raw = String(rawPath || '').trim();
  if (!raw) return '(unattributed)';
  const withoutOrigin = raw.replace(/^https?:\/\/[^/]+/i, '');
  const cleanPath = withoutOrigin.split('?')[0].split('#')[0] || '/';
  return cleanPath.startsWith('/') ? cleanPath : `/${cleanPath}`;
}

export function aggregateOrganicConversions(profiles = [], kingsClubUserIds = new Set()) {
  const byLandingPath = new Map();
  const byUtmSource = new Map();
  const byUnlockKey = new Map();
  const bySeoSource = new Map();

  let totalRealSignups = 0;
  let clubInviteSignups = 0;
  let organicOrDirectSignups = 0;
  let kingsClubTotalJoined = 0;
  let kingsClubOrganicJoined = 0;

  const bump = (map, key, joinedKings) => {
    const k = String(key || '').trim() || '(none)';
    const prev = map.get(k) || { signups: 0, kingsClubJoins: 0 };
    prev.signups += 1;
    if (joinedKings) prev.kingsClubJoins += 1;
    map.set(k, prev);
  };

  for (const row of profiles) {
    if (!isConsumerEmail(row?.email)) continue;
    totalRealSignups += 1;

    const joinedKings = kingsClubUserIds.has(row.id);
    if (joinedKings) kingsClubTotalJoined += 1;

    const landing = normalizeLandingPath(row?.acquisition_landing_path);
    const hasClubInvite = Boolean(row?.club_invite_code) || landing.startsWith('/i/');
    if (hasClubInvite) {
      clubInviteSignups += 1;
      continue;
    }

    organicOrDirectSignups += 1;
    if (joinedKings) kingsClubOrganicJoined += 1;

    bump(byLandingPath, landing, joinedKings);
    bump(byUtmSource, row?.acquisition_utm_source || '(direct)', joinedKings);
    bump(byUnlockKey, row?.unlock_key || '(none)', joinedKings);
    bump(bySeoSource, row?.seo_source || '(none)', joinedKings);
  }

  const toSortedArray = (map) =>
    Array.from(map.entries())
      .map(([key, stats]) => ({
        key,
        signups: stats.signups,
        kingsClubJoins: stats.kingsClubJoins,
        kingsClubRatePct: stats.signups > 0 ? Number(((stats.kingsClubJoins / stats.signups) * 100).toFixed(1)) : 0,
      }))
      .sort((a, b) => b.signups - a.signups || a.key.localeCompare(b.key));

  return {
    kingsClubId: KINGS_CLUB_ID,
    summary: {
      totalRealSignups,
      clubInviteSignups,
      organicOrDirectSignups,
      kingsClubTotalJoined,
      kingsClubOrganicJoined,
      organicToKingsClubRatePct:
        organicOrDirectSignups > 0
          ? Number(((kingsClubOrganicJoined / organicOrDirectSignups) * 100).toFixed(1))
          : 0,
    },
    byLandingPath: toSortedArray(byLandingPath),
    byUtmSource: toSortedArray(byUtmSource),
    byUnlockKey: toSortedArray(byUnlockKey),
    bySeoSource: toSortedArray(bySeoSource),
  };
}

function buildDryRunFixtures() {
  const profiles = [
    {
      id: 'u1',
      email: 'alice.player@gmail.com',
      acquisition_landing_path: '/daily-tournaments?utm_source=google',
      acquisition_utm_source: 'google',
      unlock_key: 'schedule-alert',
      seo_source: 'daily-tournaments',
      club_invite_code: null,
    },
    {
      id: 'u2',
      email: 'bob.grinder@yahoo.com',
      acquisition_landing_path: '/poker-rooms',
      acquisition_utm_source: 'google',
      unlock_key: 'geo-near-you',
      seo_source: 'poker-rooms',
      club_invite_code: null,
    },
    {
      id: 'u3',
      email: 'carol.mtt@icloud.com',
      acquisition_landing_path: '/tools/icm-calculator',
      acquisition_utm_source: 'bing',
      unlock_key: 'exit-intent',
      seo_source: 'icm-calculator',
      club_invite_code: null,
    },
    {
      id: 'u4',
      email: 'dave.club@gmail.com',
      acquisition_landing_path: '/i/KINGS',
      acquisition_utm_source: 'invite',
      unlock_key: null,
      seo_source: null,
      club_invite_code: 'KINGS',
    },
    {
      id: 'u5',
      email: 'test-smoke-bot@gmail.com',
      acquisition_landing_path: '/daily-tournaments',
      acquisition_utm_source: 'google',
      unlock_key: null,
      seo_source: null,
      club_invite_code: null,
    },
  ];
  const kingsMembers = new Set(['u1', 'u4']);
  return { profiles, kingsMembers };
}

async function fetchLiveReportData(days) {
  const baseUrl = String(process.env.NEXT_PUBLIC_SUPABASE_URL || '').replace(/\/+$/, '');
  const serviceKey = String(process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  if (!baseUrl || !serviceKey) {
    throw new Error('Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in environment.');
  }

  const sinceMs = Date.now() - days * 24 * 60 * 60 * 1000;
  const headers = {
    apikey: serviceKey,
    Authorization: `Bearer ${serviceKey}`,
    Accept: 'application/json',
  };

  // Attribution fields live on auth.users.user_metadata (not public.profiles columns).
  const profiles = [];
  const perPage = 1000;
  for (let page = 1; page <= 25; page += 1) {
    const authUrl = `${baseUrl}/auth/v1/admin/users?page=${page}&per_page=${perPage}`;
    const authRes = await fetch(authUrl, { headers });
    if (!authRes.ok) {
      throw new Error(`Supabase auth admin users query failed with HTTP ${authRes.status}`);
    }
    const payload = await authRes.json();
    const users = Array.isArray(payload?.users) ? payload.users : [];
    for (const u of users) {
      const createdMs = Date.parse(u?.created_at || '');
      if (!Number.isFinite(createdMs) || createdMs < sinceMs) continue;
      const meta = u?.user_metadata || {};
      profiles.push({
        id: u.id,
        email: u.email,
        created_at: u.created_at,
        acquisition_landing_path: meta.acquisition_landing_path || null,
        acquisition_utm_source: meta.acquisition_utm_source || null,
        unlock_key: meta.unlock_key || null,
        seo_source: meta.seo_source || null,
        club_invite_code: meta.club_invite_code || null,
      });
    }
    if (users.length < perPage) break;
  }

  const membersUrl =
    `${baseUrl}/rest/v1/club_members` +
    `?select=user_id&club_id=eq.${encodeURIComponent(KINGS_CLUB_ID)}&limit=10000`;
  const membersRes = await fetch(membersUrl, { headers });
  if (!membersRes.ok) {
    throw new Error(`Supabase club_members query failed with HTTP ${membersRes.status}`);
  }
  const members = await membersRes.json();
  const kingsMembers = new Set((Array.isArray(members) ? members : []).map((m) => m.user_id));

  return { profiles, kingsMembers };
}

function parseArgs(argv) {
  const args = { dryRun: false, json: false, days: 28 };
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token === '--dry-run') args.dryRun = true;
    else if (token === '--json') args.json = true;
    else if (token === '--days' && argv[i + 1]) {
      const parsed = Number.parseInt(argv[i + 1], 10);
      if (Number.isFinite(parsed) && parsed > 0 && parsed <= 365) args.days = parsed;
      i += 1;
    }
  }
  return args;
}

function printHumanReport(report, { dryRun, days }) {
  console.log(`\n=== Smarter.Poker Organic Conversion Report (${dryRun ? 'DRY-RUN' : `Last ${days} Days`}) ===`);
  console.log(`Real Consumer Signups:          ${report.summary.totalRealSignups}`);
  console.log(`Club Invite Signups:            ${report.summary.clubInviteSignups}`);
  console.log(`Organic / Direct Signups:       ${report.summary.organicOrDirectSignups}`);
  console.log(`KINGS CLUB Joins (All Real):    ${report.summary.kingsClubTotalJoined}`);
  console.log(`KINGS CLUB Joins (Organic):     ${report.summary.kingsClubOrganicJoined} (${report.summary.organicToKingsClubRatePct}%)`);

  const printSection = (title, rows) => {
    console.log(`\n-- ${title} --`);
    if (!rows.length) {
      console.log('  (none)');
      return;
    }
    for (const row of rows.slice(0, 20)) {
      console.log(`  ${row.key.padEnd(42)} signups=${row.signups}  kings=${row.kingsClubJoins} (${row.kingsClubRatePct}%)`);
    }
  };

  printSection('By Acquisition Landing Path', report.byLandingPath);
  printSection('By UTM Source', report.byUtmSource);
  printSection('By Unlock Key', report.byUnlockKey);
  printSection('By SEO Source', report.bySeoSource);
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const { profiles, kingsMembers } = args.dryRun
    ? buildDryRunFixtures()
    : await fetchLiveReportData(args.days);

  const report = aggregateOrganicConversions(profiles, kingsMembers);
  if (args.json) {
    console.log(JSON.stringify({ mode: args.dryRun ? 'dry-run' : 'live', days: args.days, ...report }, null, 2));
  } else {
    printHumanReport(report, args);
  }
}

const isMain = process.argv[1] && import.meta.url === `file://${process.argv[1]}`;
if (isMain) {
  main().catch((err) => {
    console.error(`[organic-conversion-report] ${err?.message || err}`);
    process.exit(1);
  });
}
