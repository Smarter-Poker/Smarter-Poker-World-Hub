/**
 * Meta Lead Ads (`Smarter Poker Lead Alerts`, App 3097921623904863) webhook
 * signature verification, lead field parsing, CRM lead_id intake persistence,
 * and instant abandoned-lead recovery email builder.
 *
 * Strictly server-only (uses node:crypto). Fail-closed on missing or invalid
 * X-Hub-Signature-256 HMAC-SHA256 signatures.
 */
import { createHmac, timingSafeEqual } from 'node:crypto';
import { META_GRAPH_API_VERSION, hashEmailForCrm } from './conversionsApi.mjs';

const LEADGEN_ID_RE = /^[0-9]{5,32}$/;

export function verifyMetaHubSignature256(rawBody, signatureHeader, appSecret) {
  if (typeof appSecret !== 'string' || !appSecret.trim()) {
    return { ok: false, reason: 'missing_secret' };
  }
  if (typeof signatureHeader !== 'string' || !signatureHeader.startsWith('sha256=')) {
    return { ok: false, reason: 'missing_signature' };
  }
  const providedHex = signatureHeader.slice('sha256='.length).trim().toLowerCase();
  if (!/^[a-f0-9]{64}$/.test(providedHex)) {
    return { ok: false, reason: 'malformed_signature' };
  }
  const bodyBuf = Buffer.isBuffer(rawBody) ? rawBody : Buffer.from(String(rawBody || ''), 'utf8');
  const expectedHex = createHmac('sha256', appSecret.trim()).update(bodyBuf).digest('hex');
  const a = Buffer.from(providedHex, 'hex');
  const b = Buffer.from(expectedHex, 'hex');
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    return { ok: false, reason: 'signature_mismatch' };
  }
  return { ok: true };
}

export function verifyMetaWebhookChallenge(query, verifyToken) {
  if (typeof verifyToken !== 'string' || !verifyToken.trim()) {
    return { ok: false, status: 503, error: 'Webhook verification token not configured.' };
  }
  const mode = Array.isArray(query?.['hub.mode']) ? query['hub.mode'][0] : query?.['hub.mode'];
  const token = Array.isArray(query?.['hub.verify_token'])
    ? query['hub.verify_token'][0]
    : query?.['hub.verify_token'];
  const challenge = Array.isArray(query?.['hub.challenge'])
    ? query['hub.challenge'][0]
    : query?.['hub.challenge'];
  if (mode !== 'subscribe' || typeof token !== 'string' || typeof challenge !== 'string' || !challenge) {
    return { ok: false, status: 400, error: 'Invalid webhook verification challenge.' };
  }
  const a = Buffer.from(token, 'utf8');
  const b = Buffer.from(verifyToken.trim(), 'utf8');
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    return { ok: false, status: 403, error: 'Invalid verification token.' };
  }
  return { ok: true, status: 200, challenge };
}

export function extractLeadgenEvents(payload) {
  if (!payload || typeof payload !== 'object' || !Array.isArray(payload.entry)) return [];
  const events = [];
  for (const entry of payload.entry) {
    if (!entry || !Array.isArray(entry.changes)) continue;
    for (const change of entry.changes) {
      if (!change || change.field !== 'leadgen' || !change.value) continue;
      const val = change.value;
      const leadgenId = String(val.leadgen_id || '').trim();
      if (!LEADGEN_ID_RE.test(leadgenId)) continue;
      events.push({
        leadgenId,
        pageId: val.page_id ? String(val.page_id).trim().slice(0, 64) : null,
        formId: val.form_id ? String(val.form_id).trim().slice(0, 64) : null,
        adId: val.ad_id ? String(val.ad_id).trim().slice(0, 64) : null,
        adName: val.ad_name ? String(val.ad_name).trim().slice(0, 160) : null,
        adgroupId: val.adgroup_id ? String(val.adgroup_id).trim().slice(0, 64) : null,
        fieldData: Array.isArray(val.field_data) ? val.field_data : null,
      });
    }
  }
  return events;
}

export function parseLeadFieldData(fieldData) {
  if (!Array.isArray(fieldData)) return { email: '', firstName: '', lastName: '', fullName: '', phone: '' };
  let email = '';
  let firstName = '';
  let lastName = '';
  let fullName = '';
  let phone = '';
  for (const field of fieldData) {
    if (!field || typeof field.name !== 'string') continue;
    const key = field.name.trim().toLowerCase();
    const rawVal = Array.isArray(field.values) ? String(field.values[0] || '').trim() : '';
    if (!rawVal) continue;
    if (key === 'email' || key === 'work_email') email = rawVal;
    else if (key === 'first_name') firstName = rawVal.slice(0, 64);
    else if (key === 'last_name') lastName = rawVal.slice(0, 64);
    else if (key === 'full_name') fullName = rawVal.slice(0, 120);
    else if (key === 'phone_number' || key === 'phone' || key === 'mobile_phone' || key === 'work_phone_number') {
      phone = rawVal.slice(0, 32);
    }
  }
  if (fullName) {
    const parts = fullName.split(/\s+/).filter(Boolean);
    if (!firstName && parts.length > 0) firstName = parts[0];
    if (!lastName && parts.length > 1) lastName = parts.slice(1).join(' ');
  }
  return {
    email,
    firstName: firstName.slice(0, 64),
    lastName: lastName.slice(0, 64),
    fullName: fullName.slice(0, 120),
    phone: phone.slice(0, 32),
  };
}

export async function fetchLeadDetailsFromGraph(leadgenId, accessToken, fetchImpl = globalThis.fetch) {
  if (!LEADGEN_ID_RE.test(String(leadgenId || '')) || !accessToken) return null;
  const url = `https://graph.facebook.com/${META_GRAPH_API_VERSION}/${encodeURIComponent(leadgenId)}?fields=field_data,ad_id,ad_name,adgroup_id,form_id&access_token=${encodeURIComponent(accessToken)}`;
  try {
    const res = await fetchImpl(url, { method: 'GET', signal: AbortSignal.timeout(8000) });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

const INVITE_CODE_RE = /^[A-Z0-9]{4,16}$/;

function cleanLeadName(value) {
  return typeof value === 'string'
    ? value.replace(/[^\p{L}\p{M}' .-]/gu, '').trim().slice(0, 60)
    : '';
}

function cleanLeadPhone(value) {
  if (typeof value !== 'string') return '';
  const digits = value.replace(/\D/g, '');
  if (digits.length === 10) return digits;
  if (digits.length === 11 && digits.startsWith('1')) return digits.slice(1);
  return digits.length >= 7 && digits.length <= 15 ? digits : '';
}

function escapeHtml(value) {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function buildLeadRecoverySignupUrl({
  leadgenId,
  email,
  firstName,
  lastName,
  phone,
  inviteCode = '',
  campaign = 'facebook_lead_ad',
}) {
  const params = new URLSearchParams();
  params.set('utm_source', 'facebook');
  params.set('utm_medium', 'lead_ad');
  if (campaign) params.set('utm_campaign', String(campaign).slice(0, 80));
  if (leadgenId && LEADGEN_ID_RE.test(String(leadgenId))) {
    params.set('lead_id', String(leadgenId));
  }
  if (typeof email === 'string' && email.trim()) {
    params.set('email', email.trim());
  }
  // Route A prefill (src/lib/signupPrefill.mjs): prefill name/phone so the lead finishes in one tap.
  const cleanFirst = cleanLeadName(firstName);
  const cleanLast = cleanLeadName(lastName);
  const cleanPh = cleanLeadPhone(phone);
  if (cleanFirst) params.set('fn', cleanFirst);
  if (cleanLast) params.set('ln', cleanLast);
  if (cleanPh) params.set('phone', cleanPh);
  const normalizedCode = typeof inviteCode === 'string' ? inviteCode.trim().toUpperCase() : '';
  if (normalizedCode && INVITE_CODE_RE.test(normalizedCode)) {
    return `https://smarter.poker/i/${encodeURIComponent(normalizedCode)}?${params.toString()}`;
  }
  return `https://smarter.poker/auth/signup?${params.toString()}`;
}

export function buildLeadRecoveryEmail({
  firstName,
  lastName = '',
  email,
  phone = '',
  leadgenId,
  inviteCode = '',
  clubName = '',
  hostName = '',
  signupUrlOverride = '',
  offerType = '',
}) {
  const greetingName = firstName ? firstName.replace(/[<>&"']/g, '').trim() : '';
  const cleanClub = typeof clubName === 'string' ? clubName.replace(/[<>&"']/g, '').trim() : '';
  const cleanHost = typeof hostName === 'string' ? hostName.replace(/[<>&"']/g, '').trim() : '';
  const normalizedCode = typeof inviteCode === 'string' ? inviteCode.trim().toUpperCase() : '';
  const isClubInvite = Boolean(normalizedCode && INVITE_CODE_RE.test(normalizedCode));
  const cleanOffer = offerType === 'chips25' || offerType === 'ticket35' ? offerType : '';
  const signupUrl =
    typeof signupUrlOverride === 'string' && signupUrlOverride.startsWith('https://smarter.poker/')
      ? signupUrlOverride
      : buildLeadRecoverySignupUrl({
          leadgenId,
          email,
          firstName: greetingName,
          lastName,
          phone,
          inviteCode: isClubInvite ? normalizedCode : '',
        });
  const clubLabel = cleanClub || 'Kings Club';
  const hostLabel = cleanHost || 'Dan (KingFish)';

  const subject = cleanOffer === 'chips25'
    ? (greetingName
      ? `${greetingName}, Claim Your 25 Free Bankroll Builder Chips In ${clubLabel}`
      : `Claim Your 25 Free Bankroll Builder Chips In ${clubLabel}`)
    : cleanOffer === 'ticket35'
      ? (greetingName
        ? `${greetingName}, Claim Your 35 Free ${clubLabel} Tournament Ticket`
        : `Claim Your 35 Free ${clubLabel} Tournament Ticket`)
      : isClubInvite
        ? (greetingName
          ? `${greetingName}, Finish Your Smarter.Poker Account For Your ${clubLabel} Ticket`
          : `Finish Your Smarter.Poker Account For Your ${clubLabel} Ticket`)
        : (greetingName
          ? `${greetingName}, Finish Setting Up Your Free Smarter.Poker Account`
          : 'Finish Setting Up Your Free Smarter.Poker Account');

  const text = cleanOffer === 'chips25'
    ? [
      greetingName ? `Hi ${greetingName},` : 'Hi there,',
      '',
      `Your host ${hostLabel} reserved your 25 Free Bankroll Builder Chips in ${clubLabel} on Smarter.Poker.`,
      'Finish your free account in one tap and verify your phone + email so your 25 free chips drop into your wallet automatically:',
      '',
      signupUrl,
      '',
      'Free to play social poker, no real-money gambling.',
      'Smarter.Poker',
    ].join('\n')
    : cleanOffer === 'ticket35'
      ? [
        greetingName ? `Hi ${greetingName},` : 'Hi there,',
        '',
        `Your host ${hostLabel} reserved your 35 Free Tournament Ticket in ${clubLabel} on Smarter.Poker (valid for 30 days).`,
        'Finish your free account in one tap and verify your phone + email so your 35 free tournament ticket drops into your Cashier automatically:',
        '',
        signupUrl,
        '',
        'Free to play social poker, no real-money gambling.',
        'Smarter.Poker',
      ].join('\n')
      : isClubInvite
        ? [
          greetingName ? `Hi ${greetingName},` : 'Hi there,',
          '',
          `Your host ${hostLabel} saved your invite to ${clubLabel} on Smarter.Poker.`,
          'Finish creating your free account in one tap so we can send your tournament ticket right to your new username:',
          '',
          signupUrl,
          '',
          'Free to play social poker, no real-money gambling.',
          'Smarter.Poker',
        ].join('\n')
        : [
          greetingName ? `Hi ${greetingName},` : 'Hi there,',
          '',
          'Thanks for signing up on Facebook for Smarter.Poker.',
          'Finish creating your free account in one tap to unlock GTO training drills, private poker clubs, live venue discovery, and bankroll tools:',
          '',
          signupUrl,
          '',
          'Free to play, no real-money gambling.',
          'Smarter.Poker',
        ].join('\n');

  const headline = cleanOffer === 'chips25'
    ? `25 Free Bankroll Builder Chips In ${escapeHtml(clubLabel)}`
    : cleanOffer === 'ticket35'
      ? `35 Free Tournament Ticket In ${escapeHtml(clubLabel)}`
      : isClubInvite
        ? `Join ${escapeHtml(clubLabel)} On Smarter.Poker`
        : 'Welcome To Smarter.Poker';
  const bodyCopy = cleanOffer === 'chips25'
    ? `${greetingName ? `Hi ${escapeHtml(greetingName)}, ` : ''}your host ${escapeHtml(hostLabel)} reserved your <strong>25 Free Bankroll Builder Chips</strong> in ${escapeHtml(clubLabel)}. Finish your free account in one tap and verify your phone + email to auto-drop your 25 free chips.`
    : cleanOffer === 'ticket35'
      ? `${greetingName ? `Hi ${escapeHtml(greetingName)}, ` : ''}your host ${escapeHtml(hostLabel)} reserved your <strong>35 Free Tournament Ticket</strong> (valid 30 days) in ${escapeHtml(clubLabel)}. Finish your free account in one tap and verify your phone + email to auto-drop your ticket into your Cashier.`
      : isClubInvite
        ? `${greetingName ? `Hi ${escapeHtml(greetingName)}, ` : ''}your host ${escapeHtml(hostLabel)} saved your spot in ${escapeHtml(clubLabel)} on Smarter.Poker. Finish your free account in one tap so we can send your tournament ticket right to your new username.`
        : `${greetingName ? `Hi ${escapeHtml(greetingName)}, ` : ''}Thanks for requesting your free Smarter.Poker account on Facebook. Finish in one tap to start GTO training drills, private poker clubs, live poker room discovery, and bankroll tracking.`;
  const html = `
    <div style="font-family:Inter,Arial,sans-serif;background:#0a1628;color:#ffffff;padding:32px 24px;border-radius:12px;max-width:560px;margin:0 auto;">
      <h1 style="font-size:22px;margin:0 0 12px;color:#00D4FF;">${headline}</h1>
      <p style="font-size:15px;line-height:1.6;color:#d8e6f5;margin:0 0 18px;">
        ${bodyCopy}
      </p>
      <p style="margin:24px 0;">
        <a href="${escapeHtml(signupUrl)}" style="display:inline-block;background:#00D4FF;color:#071222;font-weight:700;text-decoration:none;padding:14px 24px;border-radius:8px;font-size:15px;">
          Create My Free Account
        </a>
      </p>
      <p style="font-size:12px;color:#8aa2bf;margin:20px 0 0;">
        Free to play, no real-money gambling. If you did not request this, you can safely ignore this email.
      </p>
    </div>
  `.trim();
  return {
    subject,
    text,
    html,
    signupUrl,
    emailSha256: hashEmailForCrm(email),
    idempotencyKey: `meta-lead-welcome-${leadgenId}`,
  };
}

export function buildLeadFollowupEmail({
  day = 1,
  firstName = '',
  lastName = '',
  email = '',
  phone = '',
  leadgenId = '',
  inviteCode = '',
  clubName = '',
  hostName = '',
  signupUrlOverride = '',
  offerType = '',
}) {
  const safeDay = day === 3 ? 3 : 1;
  const greetingName = firstName ? firstName.replace(/[<>&"']/g, '').trim() : '';
  const cleanClub = typeof clubName === 'string' ? clubName.replace(/[<>&"']/g, '').trim() : '';
  const cleanHost = typeof hostName === 'string' ? hostName.replace(/[<>&"']/g, '').trim() : '';
  const normalizedCode = typeof inviteCode === 'string' ? inviteCode.trim().toUpperCase() : '';
  const isClubInvite = Boolean(normalizedCode && INVITE_CODE_RE.test(normalizedCode));
  const cleanOffer = offerType === 'chips25' || offerType === 'ticket35' ? offerType : '';
  const clubLabel = cleanClub || 'Kings Club';
  const hostLabel = cleanHost || 'Dan (KingFish)';
  const signupUrl =
    typeof signupUrlOverride === 'string' && signupUrlOverride.startsWith('https://smarter.poker/')
      ? signupUrlOverride
      : buildLeadRecoverySignupUrl({
          leadgenId,
          email,
          firstName: greetingName,
          lastName,
          phone,
          inviteCode: isClubInvite ? normalizedCode : '',
          campaign: isClubInvite ? `kings_club_followup_d${safeDay}` : `facebook_lead_followup_d${safeDay}`,
        });

  const subject = safeDay === 1
    ? (cleanOffer === 'chips25'
      ? `${greetingName ? `${greetingName}, ` : ''}Your 25 Free Bankroll Builder Chips In ${clubLabel} Are Waiting`
      : cleanOffer === 'ticket35'
        ? `${greetingName ? `${greetingName}, ` : ''}Your 35 Free ${clubLabel} Tournament Ticket Is Still Waiting`
        : isClubInvite
          ? `${greetingName ? `${greetingName}, ` : ''}Your ${clubLabel} Seat Is Still Waiting`
          : `${greetingName ? `${greetingName}, ` : ''}Finish Your Free Smarter.Poker Account In 15 Seconds`)
    : (cleanOffer === 'chips25'
      ? `Last Call For Your 25 Free Bankroll Builder Chips In ${clubLabel}`
      : cleanOffer === 'ticket35'
        ? `Last Call For Your 35 Free ${clubLabel} Tournament Ticket`
        : isClubInvite
          ? `Last Call For Your ${clubLabel} Tournament Ticket On Smarter.Poker`
          : `Still Want Your Free Smarter.Poker Account?`);

  const intro = safeDay === 1
    ? (cleanOffer === 'chips25'
      ? `Quick follow-up from ${hostLabel}: your 25 Free Bankroll Builder Chips in ${clubLabel} are still reserved. Tap below with Google or Facebook, verify your phone & email, and your 25 free chips drop right in automatically.`
      : cleanOffer === 'ticket35'
        ? `Quick follow-up from ${hostLabel}: your 35 Free Tournament Ticket (valid 30 days) in ${clubLabel} is still reserved. Tap below with Google or Facebook, verify your phone & email, and your ticket drops into your Cashier automatically.`
        : isClubInvite
          ? `Quick follow-up from ${hostLabel}: your invite to ${clubLabel} on Smarter.Poker is still active. Tap below with Google or Facebook and your account is ready in 15 seconds.`
          : 'Quick reminder: your free Smarter.Poker account setup takes 15 seconds with Google or Facebook. Tap below to pick up where you left off.')
    : (cleanOffer === 'chips25'
      ? `Final reminder from ${hostLabel}: we still have your 25 Free Bankroll Builder Chips reserved in ${clubLabel}. Finish your free account and verify your phone & email below so they drop straight into your wallet.`
      : cleanOffer === 'ticket35'
        ? `Final reminder from ${hostLabel}: we still have your 35 Free Tournament Ticket (valid 30 days) reserved in ${clubLabel}. Finish your free account and verify your phone & email below so it drops right into your Cashier.`
        : isClubInvite
          ? `Final reminder from ${hostLabel}: we still have your ${clubLabel} tournament ticket reserved on Smarter.Poker. Finish your free account below so we can send your ticket before the next event.`
          : 'Final reminder: your free Smarter.Poker account link is still open whenever you want to jump into GTO training and private clubs.');

  const text = [
    greetingName ? `Hi ${greetingName},` : 'Hi there,',
    '',
    intro,
    '',
    signupUrl,
    '',
    'Free to play social poker, no real-money gambling.',
    'Smarter.Poker',
  ].join('\n');

  const html = `
    <div style="font-family:Inter,Arial,sans-serif;background:#0a1628;color:#ffffff;padding:32px 24px;border-radius:12px;max-width:560px;margin:0 auto;">
      <h1 style="font-size:21px;margin:0 0 12px;color:#00D4FF;">${escapeHtml(subject)}</h1>
      <p style="font-size:15px;line-height:1.6;color:#d8e6f5;margin:0 0 18px;">
        ${greetingName ? `Hi ${escapeHtml(greetingName)}, ` : ''}${escapeHtml(intro)}
      </p>
      <p style="margin:24px 0;">
        <a href="${escapeHtml(signupUrl)}" style="display:inline-block;background:#00D4FF;color:#071222;font-weight:700;text-decoration:none;padding:14px 24px;border-radius:8px;font-size:15px;">
          Create My Free Account
        </a>
      </p>
      <p style="font-size:12px;color:#8aa2bf;margin:20px 0 0;">
        Free to play, no real-money gambling. Already signed up? You can safely ignore this reminder.
      </p>
    </div>
  `.trim();

  return {
    day: safeDay,
    subject,
    text,
    html,
    signupUrl,
    emailSha256: hashEmailForCrm(email),
    idempotencyKey: `meta-lead-followup-d${safeDay}-${leadgenId}`,
  };
}
