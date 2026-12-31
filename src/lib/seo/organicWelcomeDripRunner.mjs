/**
 * New player emails: Day 0, 1, 3, 7, 21 and 25, and saved series event reminders
 * ==============================================================================
 * Rides inside the existing hourly `/api/cron/signup-welcome-back` job
 * (CLAUDE.md section 11 forbids adding a net-new cron route).
 *
 * Until 2026-12-25 this read only the newest 100 accounts, a few hours of
 * sign-ups, and took "phone verified" from `user_metadata`, where nothing ever
 * writes it. So Day 1 all but stopped, Day 3 to Day 25 never went to anyone, and
 * verified players were asked to verify. Now it pages back through every account
 * young enough for a step, and the profile says who is verified.
 *
 * Each player gets only the step that is due now, by the age of their welcome:
 *   not verified   Day 1 (20h to 96h), then Day 3 (68h to 168h)
 *   verified       Day 7 (6d to 14d), Day 21 (20d to 24d), Day 25 VIP (24d to 29d)
 * A step whose time has passed is never sent late, and `maxTotal` bounds one run,
 * so an outage never ends in a burst. The hour, the one message a day and the
 * player's own choices belong to the gate (promoCampaigns/promoLimit.mjs).
 *
 * Saved series event reminders are asked for and go to any player. Accounts too
 * old for a step are read once a day, which the 24 hour lead allows.
 *
 * Every step is stamped on `user_metadata`. Never throws; always returns
 * `{ sent, day1Sent, day3Sent, day7Sent, day21Sent, day25VipSent, remindersSent, reminderPushesSent, skipped, held, blocked, errors, tracks }`.
 */

import {
  buildDay1ActivationNudgeEmail,
  buildDay3VipUrgencyEmail,
  buildHabitDigestEmail,
  buildOrganicWelcomeEmail,
  buildSeriesEventReminderEmail,
  buildVipTrialGraduationEmail,
  resolveOrganicActivationTrack,
} from './organicWelcomeDrip.mjs';

export const ORGANIC_DRIP_FROM = 'Smarter.Poker <noreply@smarter.poker>';
export const ORGANIC_DRIP_UNSUBSCRIBE_URL = 'https://smarter.poker/hub/email-preferences';

const BASIC_EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function extractMetadata(user) {
  if (user && typeof user.user_metadata === 'object' && user.user_metadata !== null) {
    return user.user_metadata;
  }
  if (user && typeof user.raw_user_meta_data === 'object' && user.raw_user_meta_data !== null) {
    return user.raw_user_meta_data;
  }
  return {};
}

function isPhoneVerified(meta) {
  return meta?.phone_verified === true || String(meta?.phone_verified || '').toLowerCase() === 'true';
}

function isSyntheticOrInvalidEmail(email, meta) {
  if (meta?.signup_probe === true || String(meta?.signup_probe || '').toLowerCase() === 'true') {
    return true;
  }
  if (typeof email !== 'string') return true;
  const trimmed = email.trim();
  if (!trimmed || !BASIC_EMAIL_RE.test(trimmed)) return true;
  const lower = trimmed.toLowerCase();
  if (lower.endsWith('@example.invalid')) return true;
  return false;
}

function extractFirstName(meta) {
  if (!meta || typeof meta !== 'object') return '';
  if (typeof meta.first_name === 'string' && meta.first_name.trim()) {
    return meta.first_name.trim();
  }
  if (typeof meta.full_name === 'string' && meta.full_name.trim()) {
    return meta.full_name.trim().split(/\s+/)[0];
  }
  if (typeof meta.name === 'string' && meta.name.trim()) {
    return meta.name.trim().split(/\s+/)[0];
  }
  if (typeof meta.username === 'string' && meta.username.trim()) {
    return meta.username.trim();
  }
  return '';
}

function buildSpotKey(spot, index) {
  const direct =
    (typeof spot?.id === 'string' && spot.id.trim()) ||
    (typeof spot?.key === 'string' && spot.key.trim()) ||
    '';
  const raw =
    direct ||
    [spot?.path, spot?.label, spot?.eventDate || spot?.startDate]
      .filter((v) => typeof v === 'string' && v.trim())
      .join('-') ||
    `spot-${index}`;
  const slug = raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
  return slug || `spot-${index}`;
}

const HOUR_MS = 3_600_000;
const AUTH_PAGE = 1000;
const MAX_AUTH_PAGES = 40;

const count = (value, fallback) => Math.max(0, Math.floor(Number(value ?? fallback) || 0));
const hours = (value, fallback) => (Number.isFinite(Number(value)) ? Math.max(0, Number(value)) : fallback) * HOUR_MS;

/**
 * The one step due at this age, or null. The latest step that has begun is the
 * only candidate, so a missed or finished one is never replaced by an older one. Pure.
 */
export function dueStep(steps, { ageMs, verified, meta }) {
  const begun = steps.filter((step) => step.verified === verified && ageMs >= step.minMs);
  const latest = begun[begun.length - 1];
  return latest && ageMs <= latest.maxMs && !meta[latest.stamp] ? latest : null;
}

/** Accounts newest first, back to `sinceMs`, or all of them. */
async function listAccounts(sb, { sinceMs, all }) {
  const users = [];
  for (let page = 1; page <= MAX_AUTH_PAGES; page += 1) {
    const { data, error } = await sb.auth.admin.listUsers({ page, perPage: AUTH_PAGE });
    if (error) throw new Error(String(error.message || error));
    const found = Array.isArray(data?.users) ? data.users : [];
    users.push(...found);
    if (found.length < AUTH_PAGE) break;
    const newest = Date.parse(found[0].created_at || '');
    const oldest = Date.parse(found[found.length - 1].created_at || '');
    if (!all && newest >= oldest && oldest < sinceMs) break;
  }
  return users;
}

/** Who has verified a phone, and who is already VIP, from the profile. */
async function readPlayers(sb, ids) {
  const verified = new Set();
  const members = new Set();
  for (let start = 0; start < ids.length; start += 100) {
    const { data, error } = await sb.from('profiles').select('id, phone_verified, is_vip').in('id', ids.slice(start, start + 100));
    if (error) throw new Error(`profiles: ${error.message}`);
    for (const row of data || []) {
      if (row.phone_verified === true) verified.add(row.id);
      if (row.is_vip === true) members.add(row.id);
    }
  }
  return { verified, members };
}

/**
 * @param {object} sb - Supabase service-role client with `auth.admin`
 * @param {object} [options]
 * @param {Function} options.sendEmail - Email transport returning `{ ok, id?, error?, held?, blocked? }`
 * @param {Function|null} [options.sendPush=null] - Optional non-blocking Web Push mirror for event reminders
 * @param {number} [options.maxTotal=50] - Most emails one run sends across every step
 * @param {boolean} [options.scanAll] - Read every account; by default once a day, in the 16:00 UTC run
 * The `max*Sends` options cap one step; the `*Hours` options are the ages in the file header.
 */
export async function runOrganicWelcomeDrip(
  sb,
  {
    sendEmail,
    sendPush = null,
    maxTotal = 50,
    maxSends = 20,
    maxDay1Sends = 20,
    maxDay3Sends = 20,
    maxDay7Sends = 20,
    maxDay21Sends = 20,
    maxDay25VipSends = 20,
    maxReminderSends = 20,
    windowHours = 48,
    day1MinHours = 20,
    day1MaxHours = 96,
    day3MinHours = 68,
    day3MaxHours = 168,
    day7MinHours = 144,
    day7MaxHours = 336,
    day21MinHours = 480,
    day21MaxHours = 576,
    day25VipMinHours = 576,
    day25VipMaxHours = 696,
    reminderLeadHours = 24,
    now = Date.now(),
    scanAll = null,
    siteUrl = 'https://smarter.poker',
    from = ORGANIC_DRIP_FROM,
    deadline = null,
    log = () => {},
  } = {},
) {
  const summary = {
    sent: 0,
    day1Sent: 0,
    day3Sent: 0,
    day7Sent: 0,
    day21Sent: 0,
    day25VipSent: 0,
    remindersSent: 0,
    reminderPushesSent: 0,
    skipped: 0,
    held: 0,
    blocked: 0,
    errors: [],
    tracks: {},
  };

  if (!sb?.auth?.admin || typeof sb.auth.admin.listUsers !== 'function') {
    summary.errors.push('supabase auth.admin.listUsers unavailable');
    return summary;
  }
  if (typeof sendEmail !== 'function') {
    summary.errors.push('sendEmail transport unavailable');
    return summary;
  }

  const nowMs = Number.isFinite(Number(now)) ? Number(now) : Date.now();
  const cutoffMs = nowMs - Math.max(1, Number(windowHours) || 48) * HOUR_MS;
  const safeMaxReminderSends = count(maxReminderSends, 20);
  const reminderHorizonMs = nowMs + hours(reminderLeadHours, 24);
  const habit = (phase) => (c) => buildHabitDigestEmail({ phase, track: c.track, firstName: c.firstName, savedSpotCount: c.savedSpotCount, siteUrl });

  const day0 = {
    name: '', log: 'sent', counter: 'sent', cap: count(maxSends, 20), stamp: 'organic_welcome_sent_at', message: 'organic-welcome-day0-',
    build: (c) => buildOrganicWelcomeEmail({ track: c.resolvedTrack, firstName: c.firstName, landingPath: c.landingPath, siteUrl }),
  };
  // In order of age within each group: dueStep takes the last one that has begun.
  const steps = [
    { name: 'day1 ', log: 'day1 sent', verified: false, counter: 'day1Sent', cap: count(maxDay1Sends, 20), stamp: 'organic_day1_sent_at', message: 'organic-welcome-day1-',
      minMs: hours(day1MinHours, 20), maxMs: hours(day1MaxHours, 96), build: (c) => buildDay1ActivationNudgeEmail({ track: c.track, firstName: c.firstName, siteUrl }) },
    { name: 'day3 ', log: 'day3 sent', verified: false, counter: 'day3Sent', cap: count(maxDay3Sends, 20), stamp: 'organic_day3_sent_at', message: 'organic-welcome-day3-',
      minMs: hours(day3MinHours, 68), maxMs: hours(day3MaxHours, 168), build: (c) => buildDay3VipUrgencyEmail({ track: c.track, firstName: c.firstName, siteUrl }) },
    { name: 'day7 ', log: 'day7 sent', verified: true, counter: 'day7Sent', cap: count(maxDay7Sends, 20), stamp: 'organic_day7_sent_at', message: 'organic-habit-day7-',
      minMs: hours(day7MinHours, 144), maxMs: hours(day7MaxHours, 336), build: habit('day7') },
    { name: 'day21 ', log: 'day21 sent', verified: true, counter: 'day21Sent', cap: count(maxDay21Sends, 20), stamp: 'organic_day21_sent_at', message: 'organic-habit-day21-',
      minMs: hours(day21MinHours, 480), maxMs: hours(day21MaxHours, 576), build: habit('day21') },
    { name: 'day25 vip ', log: 'day25-vip sent', verified: true, counter: 'day25VipSent', cap: count(maxDay25VipSends, 20), stamp: 'organic_day25_vip_sent_at', message: 'organic-vip-day25-',
      minMs: hours(day25VipMinHours, 576), maxMs: hours(day25VipMaxHours, 696), build: (c) => buildVipTrialGraduationEmail({ firstName: c.firstName, savedSpotCount: c.savedSpotCount, siteUrl }) },
  ];
  const vipStep = steps[steps.length - 1];
  const stepsSent = () => summary.sent + steps.reduce((total, step) => total + summary[step.counter], 0);

  let users = [];
  let verified = new Set();
  let members = new Set();
  try {
    users = await listAccounts(sb, {
      // The welcome follows the sign-up by up to `windowHours`.
      sinceMs: Math.min(cutoffMs, nowMs - Math.max(...steps.map((step) => step.maxMs))) - (nowMs - cutoffMs),
      all: scanAll ?? new Date(nowMs).getUTCHours() === 16,
    });
    const organic = users.filter((user) => {
      const meta = extractMetadata(user);
      return user?.id && !isSyntheticOrInvalidEmail(user.email, meta) && (meta.acquisition_landing_path || meta.unlock_key);
    });
    if (typeof sb.from === 'function') ({ verified, members } = await readPlayers(sb, organic.map((user) => user.id)));
  } catch (err) {
    // Without the list, or without knowing who is verified, nobody is written to.
    summary.errors.push(`listUsers: ${String(err?.message || err).slice(0, 160)}`);
    return summary;
  }

  const sentAtIso = new Date(nowMs).toISOString();
  const unsubscribeHeaders = { 'List-Unsubscribe': `<${ORGANIC_DRIP_UNSUBSCRIBE_URL}>` };

  for (const user of users) {
    if (typeof deadline === 'number' && Date.now() >= deadline) {
      summary.skipped += 1;
      continue;
    }

    const initialMeta = extractMetadata(user);
    if (isSyntheticOrInvalidEmail(user?.email, initialMeta)) {
      summary.skipped += 1;
      continue;
    }

    let currentMeta = initialMeta;
    let userHandled = false;
    let hadError = false;

    const userId = String(user?.id || 'unknown');
    const firstName = extractFirstName(currentMeta);
    const text = (value) => (typeof value === 'string' ? value.trim() : '');
    const landingPath = text(currentMeta.acquisition_landing_path);
    const unlockKey = text(currentMeta.unlock_key);

    let step = null;
    if (landingPath || unlockKey) {
      // VIP is not sold to a player who has it.
      const offered = members.has(user.id) ? steps.filter((s) => s !== vipStep) : steps;
      const isVerified = verified.has(user.id) || isPhoneVerified(currentMeta);
      const createdMs = Date.parse(user?.created_at || '');
      const welcomedMs = Date.parse(currentMeta.organic_welcome_sent_at || '');
      if (Number.isFinite(welcomedMs)) {
        step = dueStep(offered, { ageMs: nowMs - welcomedMs, verified: isVerified, meta: currentMeta });
      } else if (Number.isFinite(createdMs) && createdMs >= cutoffMs) {
        step = day0;
      } else if (Number.isFinite(createdMs) && offered.includes(vipStep)) {
        // Never welcomed, but the free month they were given is ending.
        step = dueStep([vipStep], { ageMs: nowMs - createdMs, verified: isVerified, meta: currentMeta });
      }
    }

    if (step && summary[step.counter] < step.cap && stepsSent() < maxTotal) {
      const resolvedTrack = resolveOrganicActivationTrack({ unlockKey, landingPath });
      const track = text(currentMeta.organic_welcome_track) || resolvedTrack;
      const savedSpotCount = Array.isArray(currentMeta.sp_saved_spots_v1) ? currentMeta.sp_saved_spots_v1.length : 0;
      const msg = step.build({ track, resolvedTrack, firstName, landingPath, savedSpotCount });
      const finalTrack = step === day0 ? resolvedTrack : msg.track || track;

      let result;
      try {
        result = await sendEmail({
          to: [user.email.trim()],
          subject: msg.subject,
          html: msg.html,
          text: msg.text,
          idempotencyKey: `${step.message}${userId}`,
          from,
          headers: unsubscribeHeaders,
        });
      } catch (err) {
        result = { ok: false, error: String(err?.message || err) };
      }

      if (result?.held) summary.held += 1;
      else if (result?.blocked) summary.blocked += 1;
      else if (!result || result.ok === false) {
        summary.errors.push(`${step.name}send ${userId}: ${String(result?.error || 'send failed').slice(0, 160)}`);
        hadError = true;
      } else {
        currentMeta = { ...currentMeta, [step.stamp]: sentAtIso, ...(step === day0 ? { organic_welcome_track: resolvedTrack } : {}) };
        if (typeof sb.auth.admin.updateUserById === 'function' && user?.id) {
          try {
            const { error } = (await sb.auth.admin.updateUserById(user.id, { user_metadata: currentMeta })) || {};
            if (error) summary.errors.push(`${step.name}stamp ${userId}: ${String(error.message || error).slice(0, 160)}`);
          } catch (err) {
            summary.errors.push(`${step.name}stamp ${userId}: ${String(err?.message || err).slice(0, 160)}`);
          }
        }
        summary[step.counter] += 1;
        summary.tracks[finalTrack] = (summary.tracks[finalTrack] || 0) + 1;
        userHandled = true;
        log(`[organic-welcome-drip] ${step.log} user=${userId} track=${finalTrack}`);
      }
    }

    // Phase D: Real saved series event reminders for ANY non-synthetic user
    // (even verified users or users who already completed Day-0/Day-1/Day-3).
    if (Array.isArray(currentMeta.sp_saved_spots_v1) && currentMeta.sp_saved_spots_v1.length > 0) {
      let spots = currentMeta.sp_saved_spots_v1;
      for (let i = 0; i < spots.length; i += 1) {
        if (typeof deadline === 'number' && Date.now() >= deadline) break;
        if (summary.remindersSent >= safeMaxReminderSends) break;

        const spot = spots[i];
        if (!spot || typeof spot !== 'object') continue;
        if (spot.kind !== 'series-reminder') continue;
        if (spot.reminded_at) continue;

        const rawEventDate = spot.eventDate || spot.startDate || '';
        const eventMs = Date.parse(rawEventDate);
        if (!Number.isFinite(eventMs) || eventMs < nowMs || eventMs > reminderHorizonMs) {
          continue;
        }

        const spotKey = buildSpotKey(spot, i);
        const reminderMsg = buildSeriesEventReminderEmail({
          spot,
          firstName,
          siteUrl,
        });

        let reminderSendRes;
        let reminderSendOk = false;
        try {
          reminderSendRes = await sendEmail({
            to: [user.email.trim()],
            subject: reminderMsg.subject,
            html: reminderMsg.html,
            text: reminderMsg.text,
            idempotencyKey: `series-event-reminder-${userId}-${spotKey}`,
            from,
            headers: unsubscribeHeaders,
          });
          if (reminderSendRes?.held) {
            summary.held += 1;
          } else if (reminderSendRes?.blocked) {
            summary.blocked += 1;
          } else if (!reminderSendRes || reminderSendRes.ok === false) {
            summary.errors.push(`reminder send ${userId}: ${String(reminderSendRes?.error || 'send failed').slice(0, 160)}`);
            hadError = true;
          } else {
            reminderSendOk = true;
          }
        } catch (err) {
          summary.errors.push(`reminder send ${userId}: ${String(err?.message || err).slice(0, 160)}`);
          hadError = true;
        }

        if (reminderSendOk) {
          const nextSpots = spots.map((entry, idx) =>
            idx === i ? { ...entry, reminded_at: sentAtIso } : entry,
          );
          const nextMeta = {
            ...currentMeta,
            sp_saved_spots_v1: nextSpots,
          };
          if (typeof sb.auth.admin.updateUserById === 'function' && user?.id) {
            try {
              const updateRes = await sb.auth.admin.updateUserById(user.id, {
                user_metadata: nextMeta,
              });
              if (updateRes?.error) {
                summary.errors.push(`reminder stamp ${userId}: ${String(updateRes.error.message || updateRes.error).slice(0, 160)}`);
              }
            } catch (err) {
              summary.errors.push(`reminder stamp ${userId}: ${String(err?.message || err).slice(0, 160)}`);
            }
          }
          spots = nextSpots;
          currentMeta = nextMeta;
          summary.remindersSent += 1;
          userHandled = true;
          log(`[organic-welcome-drip] series-reminder sent user=${userId} spot=${spotKey}`);

          // Phase D Web Push Mirror: strictly isolated non-blocking best-effort mirror
          // so a push failure NEVER fails email delivery or prevents stamping reminded_at.
          if (typeof sendPush === 'function') {
            try {
              const pushRes = await sendPush({
                userId,
                title: reminderMsg.subject,
                body: reminderMsg.previewText || reminderMsg.subject,
                url: reminderMsg.ctaUrl,
                spotId: spotKey,
              });
              const pushSucceeded =
                pushRes === undefined ||
                pushRes === true ||
                (typeof pushRes === 'object' &&
                  pushRes !== null &&
                  pushRes.ok !== false &&
                  pushRes.sent !== false &&
                  pushRes.skipped !== true);
              if (pushSucceeded) {
                summary.reminderPushesSent += 1;
                log(`[organic-welcome-drip] series-reminder push sent user=${userId} spot=${spotKey}`);
              } else if (
                pushRes &&
                typeof pushRes === 'object' &&
                pushRes.skipped !== true &&
                pushRes.error
              ) {
                summary.errors.push(`reminder push ${userId}: ${String(pushRes.error).slice(0, 160)}`);
              }
            } catch (err) {
              summary.errors.push(`reminder push ${userId}: ${String(err?.message || err).slice(0, 160)}`);
            }
          }
        }
      }
    }

    if (!userHandled && !hadError) {
      summary.skipped += 1;
    }
  }

  return summary;
}
