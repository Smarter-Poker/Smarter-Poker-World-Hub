/**
 * Owner End-of-Day Signup Summary Notification
 * ============================================================================
 * Owner policy (2026-12-28):
 *   - Do NOT send real-time push notifications for general Smarter.Poker
 *     signups (only KINGS CLUB joins send real-time push alerts).
 *   - Send ONE notification at the end of the day (11:00 PM Central, with
 *     idempotent catch-up through 12:59 AM Central) showing:
 *       1. Total real-human Smarter.Poker signups for the day
 *       2. How many joined KINGS CLUB vs. did NOT join KINGS CLUB
 *       3. Every player who signed up for Smarter.Poker that day and did NOT
 *          join KINGS CLUB
 *
 * Delivered once per America/Chicago calendar day via:
 *   - `notify()` (in-app bell + Web Push to OWNER_USER_ID)
 *   - One clean Resend summary email (via `sendEmail` / Pro Resend helper)
 *
 * Rides the existing `/api/cron/daily-digest` Vercel cron schedule
 * (`0,20,40 0-5,12-23 * * *` UTC) so zero new Vercel crons are required.
 * Never throws.
 */

import { OWNER_USER_ID, isRealHumanSignup } from './ownerNewUserAlert.mjs';
import { chicagoDayUnixRange, sendEmail as defaultSendEmail } from '../dailyDigest/delivery.mjs';

export const KINGS_CLUB_ID = 'a41434bb-8d0c-400a-8f0d-e8b3d65afed4';
export const EOD_SUMMARY_HOUR_CT = 23;
export const EOD_SUMMARY_KIND = 'owner_eod_signup_summary';

const DISPOSABLE_EMAIL_DOMAINS = new Set([
  'guerrillamailblock.com',
  'guerrillamail.com',
  'mailinator.com',
  'tempmail.com',
  '10minutemail.com',
  'mail.tm',
]);

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function previousIsoDate(isoDate) {
  const d = new Date(`${isoDate}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

function formatDayLabel(isoDate) {
  const d = new Date(`${isoDate}T12:00:00Z`);
  if (Number.isNaN(d.getTime())) return isoDate;
  return new Intl.DateTimeFormat('en-US', {
    timeZone: 'UTC',
    month: 'short',
    day: 'numeric',
  }).format(d);
}

function formatTimeCt(isoTimestamp) {
  if (!isoTimestamp) return '';
  const d = new Date(isoTimestamp);
  if (Number.isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Chicago',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  }).format(d);
}

/**
 * Determines whether the end-of-day signup summary should run for the given
 * Central clock reading, and which YYYY-MM-DD Central day it should summarize.
 *
 * - Manual `?day=YYYY-MM-DD` always runs for that exact day.
 * - Automated runs fire during the 11:00 PM Central hour (`hour === 23`) for
 *   today (`date`), and allow catch-up during the 12:00 AM Central hour
 *   (`hour === 0`) for yesterday (`previousIsoDate(date)`) if the 11 PM hour
 *   was missed.
 */
export function resolveOwnerEodSignupTarget({ date, hour, manualDay = null } = {}) {
  if (manualDay) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(manualDay)) {
      return { run: false, day: null, reason: `invalid manual day (${manualDay})` };
    }
    return { run: true, day: manualDay, reason: 'manual' };
  }
  if (!Number.isInteger(hour) || hour < 0 || hour > 23) {
    return { run: false, day: null, reason: `invalid Central hour (${hour})` };
  }
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return { run: false, day: null, reason: `invalid Central date (${date})` };
  }
  if (hour === EOD_SUMMARY_HOUR_CT) {
    return { run: true, day: date, reason: 'eod_window_23_ct' };
  }
  if (hour === 0) {
    return { run: true, day: previousIsoDate(date), reason: 'eod_catchup_00_ct' };
  }
  return { run: false, day: null, reason: `outside end-of-day window (hour ${hour} CT)` };
}

function isNonDisposableRealHuman(authUser, profile) {
  if (!authUser || authUser.is_anonymous === true) return false;
  if (authUser.id === OWNER_USER_ID || profile?.id === OWNER_USER_ID) return false;
  if (!isRealHumanSignup(authUser, profile)) return false;

  const email = String(authUser.email || profile?.email || '').trim().toLowerCase();
  if (email.includes('@')) {
    const domain = email.split('@').pop() || '';
    if (DISPOSABLE_EMAIL_DOMAINS.has(domain)) return false;
  }
  const username = String(profile?.username || '').trim().toLowerCase();
  if (/^(deleted-|shopqa|reels_qa|trivia_canary|codex-)/.test(username)) return false;
  return true;
}

function isActiveKingsMembership(row) {
  if (!row || row.club_id !== KINGS_CLUB_ID) return false;
  if (row.departed_at) return false;
  if (row.is_active === false) return false;
  const status = String(row.status || 'active').trim().toLowerCase();
  if (status && !['active', 'approved', 'automatic'].includes(status)) return false;
  return true;
}

/**
 * Loads the day's real-human Smarter.Poker signups and partitions them by
 * whether they joined KINGS CLUB.
 */
export async function loadOwnerEodSignupSummary(supabase, day) {
  const range = chicagoDayUnixRange(day);
  if (!range) {
    return { ok: false, error: `Invalid Central day: ${day}` };
  }
  const startIso = new Date(range.start * 1000).toISOString();
  const endIso = new Date(range.end * 1000).toISOString();

  const { data: profileRows, error: profErr } = await supabase
    .from('profiles')
    .select('id, username, full_name, email, phone, is_horse, created_at')
    .gte('created_at', startIso)
    .lt('created_at', endIso)
    .order('created_at', { ascending: false })
    .limit(500);

  if (profErr) {
    return { ok: false, error: `profiles query failed: ${profErr.message}` };
  }

  const candidates = (Array.isArray(profileRows) ? profileRows : []).filter(
    (p) => p && p.id && p.id !== OWNER_USER_ID && p.is_horse !== true
  );

  // Hydrate auth.users records in bounded concurrent batches so we apply the
  // exact same real-human / non-anonymous / OAuth provider checks.
  const humans = [];
  const BATCH = 10;
  for (let i = 0; i < candidates.length; i += BATCH) {
    const slice = candidates.slice(i, i + BATCH);
    const hydrated = await Promise.all(
      slice.map(async (profile) => {
        try {
          if (typeof supabase?.auth?.admin?.getUserById === 'function') {
            const { data, error } = await supabase.auth.admin.getUserById(profile.id);
            if (!error && data?.user) return { profile, authUser: data.user };
          }
        } catch {
          /* fall back to profile-only shape */
        }
        return {
          profile,
          authUser: {
            id: profile.id,
            email: profile.email || '',
            app_metadata: {},
            user_metadata: { username: profile.username, full_name: profile.full_name },
          },
        };
      })
    );

    for (const { profile, authUser } of hydrated) {
      if (!isNonDisposableRealHuman(authUser, profile)) continue;
      const provider = String(
        authUser?.app_metadata?.provider || authUser?.raw_app_meta_data?.provider || 'email'
      )
        .trim()
        .toLowerCase() || 'email';
      const username = String(
        profile.username ||
          authUser?.user_metadata?.username ||
          authUser?.user_metadata?.poker_alias ||
          profile.full_name ||
          'New Player'
      ).trim();
      humans.push({
        id: profile.id,
        username,
        fullName: String(profile.full_name || authUser?.user_metadata?.full_name || '').trim(),
        email: String(authUser.email || profile.email || '').trim(),
        provider,
        createdAt: profile.created_at,
        signedUpCt: formatTimeCt(profile.created_at),
      });
    }
  }

  const kingsUserIds = new Set();
  if (humans.length > 0) {
    const humanIds = humans.map((h) => h.id);
    for (let i = 0; i < humanIds.length; i += 100) {
      const { data: memberships, error: memErr } = await supabase
        .from('club_members')
        .select('user_id, club_id, status, is_active, departed_at')
        .eq('club_id', KINGS_CLUB_ID)
        .in('user_id', humanIds.slice(i, i + 100));

      if (memErr) {
        return { ok: false, error: `club_members query failed: ${memErr.message}` };
      }
      for (const row of Array.isArray(memberships) ? memberships : []) {
        if (isActiveKingsMembership(row)) {
          kingsUserIds.add(row.user_id);
        }
      }
    }
  }

  const kingsClubUsers = humans.filter((h) => kingsUserIds.has(h.id));
  const nonKingsClubUsers = humans.filter((h) => !kingsUserIds.has(h.id));

  let growthLeadsConvertedCount = 0;
  try {
    const { data: convertedRows, error: convErr } = await supabase
      .from('growth_captured_leads')
      .select('id, converted_user_id')
      .gte('converted_at', startIso)
      .lt('converted_at', endIso)
      .limit(500);
    if (!convErr && Array.isArray(convertedRows)) {
      growthLeadsConvertedCount = convertedRows.filter((r) => Boolean(r?.converted_user_id)).length;
    }
  } catch {
    growthLeadsConvertedCount = 0;
  }

  return {
    ok: true,
    day,
    dayLabel: formatDayLabel(day),
    totalSignups: humans.length,
    kingsClubCount: kingsClubUsers.length,
    nonKingsClubCount: nonKingsClubUsers.length,
    growthLeadsConvertedCount,
    kingsClubUsers,
    nonKingsClubUsers,
  };
}

/**
 * Formats the single end-of-day notification title/body (respecting notify.js
 * 120-char title and 500-char body limits) and the matching HTML/text email.
 */
export function buildOwnerEodSignupPayload(summary) {
  const {
    day,
    dayLabel,
    totalSignups,
    kingsClubCount,
    nonKingsClubCount,
    growthLeadsConvertedCount = 0,
    nonKingsClubUsers = [],
  } = summary;
  const title = `Daily Signups (${dayLabel}): ${totalSignups} Total · ${kingsClubCount} Kings Club · ${nonKingsClubCount} No Kings Club`.slice(
    0,
    120
  );

  const growthConvertedNote = Number(growthLeadsConvertedCount) > 0
    ? ` (${Number(growthLeadsConvertedCount)} via Growth Tools)`
    : '';

  let body;
  if (totalSignups === 0) {
    body = `No new Smarter.Poker signups on ${dayLabel}${growthConvertedNote}.`.slice(0, 500);
  } else if (nonKingsClubCount === 0) {
    body = `All ${totalSignups} Smarter.Poker signups on ${dayLabel}${growthConvertedNote} joined KINGS CLUB.`.slice(0, 500);
  } else {
    const prefix = `Totals: ${totalSignups} Smarter.Poker${growthConvertedNote}, ${kingsClubCount} Kings Club, ${nonKingsClubCount} did not join Kings Club. Not in Kings Club: `;
    const names = nonKingsClubUsers.map((u) => u.username || u.fullName || u.email || u.id);
    const maxLen = 500;
    let built = prefix;
    let included = 0;
    for (let i = 0; i < names.length; i++) {
      const sep = included === 0 ? '' : ', ';
      const remaining = names.length - (i + 1);
      const suffix = remaining > 0 ? ` (+${remaining} more)` : '';
      const candidate = `${built}${sep}${names[i]}`;
      if (candidate.length + suffix.length <= maxLen) {
        built = candidate;
        included += 1;
      } else {
        const left = names.length - included;
        built = `${built}${included > 0 ? ' ' : ''}(+${left} more)`.slice(0, maxLen);
        break;
      }
    }
    body = built.slice(0, maxLen);
  }

  const rowsHtml =
    nonKingsClubUsers.length === 0
      ? `<p style="margin:8px 0;">Every real signup on ${escapeHtml(dayLabel)} joined KINGS CLUB.</p>`
      : [
          `<table style="border-collapse:collapse;width:100%;font-size:13px;margin-top:8px;">`,
          `<thead><tr>`,
          `<th style="text-align:left;padding:6px;border-bottom:1px solid #ddd;">Username</th>`,
          `<th style="text-align:left;padding:6px;border-bottom:1px solid #ddd;">Name</th>`,
          `<th style="text-align:left;padding:6px;border-bottom:1px solid #ddd;">Email</th>`,
          `<th style="text-align:left;padding:6px;border-bottom:1px solid #ddd;">Auth</th>`,
          `<th style="text-align:left;padding:6px;border-bottom:1px solid #ddd;">Time (CT)</th>`,
          `</tr></thead><tbody>`,
          ...nonKingsClubUsers.map(
            (u) =>
              `<tr>` +
              `<td style="padding:6px;border-bottom:1px solid #eee;">${escapeHtml(u.username)}</td>` +
              `<td style="padding:6px;border-bottom:1px solid #eee;">${escapeHtml(u.fullName || '-')}</td>` +
              `<td style="padding:6px;border-bottom:1px solid #eee;">${escapeHtml(u.email || '-')}</td>` +
              `<td style="padding:6px;border-bottom:1px solid #eee;">${escapeHtml(u.provider)}</td>` +
              `<td style="padding:6px;border-bottom:1px solid #eee;">${escapeHtml(u.signedUpCt || '-')}</td>` +
              `</tr>`
          ),
          `</tbody></table>`,
        ].join('');

  const html = [
    `<h2 style="margin:0 0 12px;">Smarter.Poker End-of-Day Signup Summary (${escapeHtml(dayLabel)})</h2>`,
    `<ul style="margin:0 0 12px;padding-left:20px;">`,
    `<li><strong>Total Smarter.Poker Signups:</strong> ${totalSignups}</li>`,
    `<li><strong>Joined KINGS CLUB:</strong> ${kingsClubCount}</li>`,
    `<li><strong>Did NOT Join KINGS CLUB:</strong> ${nonKingsClubCount}</li>`,
    ...(growthLeadsConvertedCount > 0
      ? [`<li><strong>Growth Tool &amp; QR Funnel Conversions:</strong> ${growthLeadsConvertedCount}</li>`]
      : []),
    `</ul>`,
    `<h3 style="margin:12px 0 6px;">Players Who Signed Up For Smarter.Poker But Did Not Join KINGS CLUB (${nonKingsClubCount})</h3>`,
    rowsHtml,
    `<p style="margin-top:16px;"><a href="https://smarter.poker/admin/signup-health#latest-signups">Open Signup Health Dashboard</a></p>`,
  ].join('');

  const textLines = [
    `Smarter.Poker End-of-Day Signup Summary (${dayLabel})`,
    `Total Smarter.Poker Signups: ${totalSignups}`,
    `Joined KINGS CLUB: ${kingsClubCount}`,
    `Did NOT Join KINGS CLUB: ${nonKingsClubCount}`,
    ...(growthLeadsConvertedCount > 0
      ? [`Growth Tool & QR Funnel Conversions: ${growthLeadsConvertedCount}`]
      : []),
    '',
    nonKingsClubUsers.length === 0
      ? 'All signups joined KINGS CLUB.'
      : [
          'Players who did not join KINGS CLUB:',
          ...nonKingsClubUsers.map(
            (u) => `- ${u.username}${u.fullName ? ` (${u.fullName})` : ''}${u.email ? ` <${u.email}>` : ''} [${u.provider}${u.signedUpCt ? `, ${u.signedUpCt} CT` : ''}]`
          ),
        ].join('\n'),
    '',
    'https://smarter.poker/admin/signup-health#latest-signups',
  ];

  return {
    title,
    body,
    subject: title,
    html,
    text: textLines.join('\n'),
    tag: `owner-eod-signup-summary-${day}`,
  };
}

async function hasExistingEodSummary(supabase, day) {
  try {
    const { data, error } = await supabase
      .from('notifications')
      .select('id')
      .eq('user_id', OWNER_USER_ID)
      .eq('type', 'system')
      .contains('data', { kind: EOD_SUMMARY_KIND, day })
      .limit(1);
    return !error && Array.isArray(data) && data.length > 0;
  } catch {
    return false;
  }
}

/**
 * Runs the idempotent end-of-day signup summary for `day` (YYYY-MM-DD Central).
 */
export async function runOwnerEndOfDaySignupSummary(
  supabase,
  { day, force = false, dry = false, notifyFn = null, sendEmail = null } = {}
) {
  if (!supabase || !day) {
    return { ok: false, error: 'missing_args' };
  }

  if (!dry && !force && (await hasExistingEodSummary(supabase, day))) {
    return { ok: true, skipped: true, reason: 'already_sent', day };
  }

  const summary = await loadOwnerEodSignupSummary(supabase, day);
  if (!summary.ok) return summary;

  const payload = buildOwnerEodSignupPayload(summary);
  if (dry) {
    return {
      ok: true,
      dry: true,
      day,
      summary,
      notification: { title: payload.title, body: payload.body, tag: payload.tag },
    };
  }

  let notifyOk = false;
  let pushSent = false;
  try {
    const deliver = notifyFn || (await import('../notify.js')).notify;
    if (typeof deliver === 'function') {
      const res = await deliver(supabase, {
        userId: OWNER_USER_ID,
        type: 'system',
        title: payload.title,
        body: payload.body,
        url: '/admin/signup-health#latest-signups',
        withPush: true,
        tag: payload.tag,
        data: {
          kind: EOD_SUMMARY_KIND,
          day,
          totalSignups: summary.totalSignups,
          kingsClubCount: summary.kingsClubCount,
          nonKingsClubCount: summary.nonKingsClubCount,
          growthLeadsConvertedCount: summary.growthLeadsConvertedCount || 0,
          nonKingsClubUsers: summary.nonKingsClubUsers.map((u) => ({
            id: u.id,
            username: u.username,
            fullName: u.fullName,
            email: u.email,
            provider: u.provider,
            signedUpCt: u.signedUpCt,
          })),
        },
      });
      notifyOk = Boolean(res?.ok);
      pushSent = Boolean(res?.push?.sent);
    }
  } catch {
    /* non-blocking */
  }

  // Owner policy (2026-12-28): do NOT send a second standalone daily email.
  // The morning Smarter.Poker Daily Digest (`pages/api/cron/daily-digest.js`)
  // carries the independent/non-KINGS-CLUB signup breakdown in the single daily
  // summary email. This 11 PM job still delivers the in-app bell + push summary.
  const emailOk = false;

  return {
    ok: notifyOk || pushSent,
    day,
    notifyOk,
    pushSent,
    emailOk,
    totalSignups: summary.totalSignups,
    kingsClubCount: summary.kingsClubCount,
    nonKingsClubCount: summary.nonKingsClubCount,
    growthLeadsConvertedCount: summary.growthLeadsConvertedCount || 0,
  };
}
