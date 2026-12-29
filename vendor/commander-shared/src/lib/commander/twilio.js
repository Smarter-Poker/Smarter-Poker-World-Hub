/**
 * Twilio SMS Integration
 * Reference: IMPLEMENTATION_PHASES.md - Phase 1
 * SMS notifications for waitlist, tournaments, and announcements
 *
 * SETUP REQUIRED (Antigravity):
 * 1. Create Twilio account at https://www.twilio.com
 * 2. Get Account SID and Auth Token
 * 3. Buy a phone number
 * 4. Add to environment variables:
 *    - TWILIO_ACCOUNT_SID
 *    - TWILIO_AUTH_TOKEN
 *    - TWILIO_PHONE_NUMBER
 */

let twilioClient = null;

const MAX_TWILIO_SMS_BODY = 1550;
const US_TOLL_FREE_RE = /^\+1(800|833|844|855|866|877|888)\d{7}$/;
const PERMANENT_TWILIO_ERROR_CODES = new Set([21211, 21408, 21610, 21612, 21614, 30003, 30004, 30005, 30006]);
const SUPPRESSIBLE_TWILIO_ERROR_CODES = new Set([21211, 21610, 21614, 30004, 30005, 30006]);

function isUsTollFreeNumber(e164) {
  return US_TOLL_FREE_RE.test(String(e164 || '').trim());
}

function truncateSmsBody(body, maxLen = MAX_TWILIO_SMS_BODY) {
  const text = String(body ?? '')
    .replace(/[\u2018\u2019\u201A\u201B\u2032]/g, "'")
    .replace(/[\u201C\u201D\u201E\u201F\u2033]/g, '"')
    .replace(/[\u2013\u2014\u2212]/g, '-')
    .replace(/\u2026/g, '...')
    .replace(/[\u00A0\u2007\u202F]/g, ' ');
  if (text.length <= maxLen) return text;
  return `${text.slice(0, maxLen - 3)}...`;
}

// Initialize Twilio client
async function getClient() {
  if (twilioClient) return twilioClient;

  const sid = (process.env.TWILIO_ACCOUNT_SID || '').trim();
  const token = (process.env.TWILIO_AUTH_TOKEN || '').trim();
  if (!sid || !token) {
    console.warn('Twilio credentials not configured - SMS disabled');
    return null;
  }

  try {
    const twilio = await import('twilio');
    twilioClient = twilio.default(sid, token);
    return twilioClient;
  } catch (err) {
    console.warn('Failed to initialize Twilio:', err.message);
    return null;
  }
}

/**
 * Twilio delivery-receipt callback URL so permanent carrier refusals
 * (30004, 30005, 30006, 21211, 21610, 21614) always trigger DB suppression
 * and registry scrubbing via /api/webhooks/twilio/sms-status.
 */
export function smsStatusCallbackUrl() {
  if (process.env.TWILIO_STATUS_CALLBACK_URL) {
    return process.env.TWILIO_STATUS_CALLBACK_URL;
  }
  const base = (process.env.NEXT_PUBLIC_SITE_URL || 'https://smarter.poker').replace(/\/+$/, '');
  return `${base}/api/webhooks/twilio/sms-status`;
}

/**
 * Checks public.fn_sms_number_is_suppressed(p_phone) against
 * smarter_private.sms_suppressed_numbers before dialing Twilio.
 * Fails open only when DB credentials are unavailable or unreachable.
 */
export async function isSmsNumberSuppressed(phone, options = {}) {
  const formattedPhone = formatPhoneNumber(phone);
  if (!formattedPhone) return false;

  if (options.sb && typeof options.sb.rpc === 'function') {
    try {
      const { data, error } = await options.sb.rpc('fn_sms_number_is_suppressed', {
        p_phone: formattedPhone,
      });
      if (!error) return data === true;
    } catch {
      return false;
    }
    return false;
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const fetchImpl = options.fetchImpl || globalThis.fetch;
  if (!supabaseUrl || !serviceKey || typeof fetchImpl !== 'function') {
    return false;
  }

  try {
    const res = await fetchImpl(
      `${supabaseUrl.replace(/\/+$/, '')}/rest/v1/rpc/fn_sms_number_is_suppressed`,
      {
        method: 'POST',
        headers: {
          apikey: serviceKey,
          Authorization: `Bearer ${serviceKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ p_phone: formattedPhone }),
        signal: typeof AbortSignal?.timeout === 'function' ? AbortSignal.timeout(5000) : undefined,
      },
    );
    if (!res.ok) return false;
    const data = await res.json();
    return data === true;
  } catch {
    return false;
  }
}

/**
 * Best-effort record of a synchronous Twilio permanent recipient rejection
 * (21211, 21610, 21614, 30004, 30005, 30006) into sms_delivery_receipts so
 * trg_sms_receipt_suppresses_refused_number suppresses the number immediately.
 */
async function recordSyncRejectionReceipt(formattedPhone, code, message, options = {}) {
  const numCode = Number(code);
  if (!Number.isFinite(numCode) || !SUPPRESSIBLE_TWILIO_ERROR_CODES.has(numCode)) return;

  const sid = `sync-reject-${numCode}-${Date.now()}-${Math.random().toString(16).slice(2, 10)}`;
  const row = {
    sid,
    to_number: String(formattedPhone).slice(0, 32),
    status: 'failed',
    error_code: numCode,
    error_message: String(message || '').slice(0, 300) || null,
    updated_at: new Date().toISOString(),
  };

  if (options.sb && typeof options.sb.from === 'function') {
    try {
      await options.sb.from('sms_delivery_receipts').upsert(row, { onConflict: 'sid' });
    } catch {
      // best-effort
    }
    return;
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const fetchImpl = options.fetchImpl || globalThis.fetch;
  if (!supabaseUrl || !serviceKey || typeof fetchImpl !== 'function') return;

  try {
    await fetchImpl(
      `${supabaseUrl.replace(/\/+$/, '')}/rest/v1/sms_delivery_receipts?on_conflict=sid`,
      {
        method: 'POST',
        headers: {
          apikey: serviceKey,
          Authorization: `Bearer ${serviceKey}`,
          'Content-Type': 'application/json',
          Prefer: 'resolution=merge-duplicates',
        },
        body: JSON.stringify(row),
        signal: typeof AbortSignal?.timeout === 'function' ? AbortSignal.timeout(5000) : undefined,
      },
    );
  } catch {
    // best-effort
  }
}

/**
 * Send an SMS message
 */
export async function sendSMS(to, body, options = {}) {
  const formattedPhone = formatPhoneNumber(to);
  if (!formattedPhone) {
    return {
      success: false,
      permanent: true,
      code: 'INVALID_PHONE',
      reason: 'permanent: invalid or fictional phone number',
    };
  }

  const fromNumber = String(options.from || process.env.TWILIO_PHONE_NUMBER || '').trim();
  if (fromNumber && isUsTollFreeNumber(fromNumber) && !formattedPhone.startsWith('+1')) {
    return {
      success: false,
      permanent: true,
      code: 'TOLL_FREE_UNSUPPORTED_REGION',
      reason: 'permanent: US toll-free sender cannot text non-NANP destination',
    };
  }

  const suppressed = typeof options.isSuppressed === 'function'
    ? await options.isSuppressed(formattedPhone)
    : await isSmsNumberSuppressed(formattedPhone, options);
  if (suppressed) {
    return {
      success: false,
      suppressed: true,
      permanent: true,
      reason: 'Recipient number is permanently carrier-suppressed',
    };
  }

  const client = options.client || (await getClient());
  if (!client) {
    console.debug('[SMS MOCK]', to, body);
    return { success: false, reason: 'Twilio not configured' };
  }

  try {
    const message = await client.messages.create({
      body: truncateSmsBody(body),
      from: fromNumber,
      to: formattedPhone,
      statusCallback: options.statusCallback || smsStatusCallbackUrl(),
    });

    return {
      success: true,
      messageId: message.sid,
      status: message.status
    };
  } catch (err) {
    const code = Number.isFinite(Number(err?.code)) ? Number(err.code) : null;
    const permanent = code !== null && PERMANENT_TWILIO_ERROR_CODES.has(code);
    if (code !== null && SUPPRESSIBLE_TWILIO_ERROR_CODES.has(code)) {
      await recordSyncRejectionReceipt(formattedPhone, code, err?.message, options);
    }
    console.warn('SMS send error:', err?.message || err);
    return {
      success: false,
      code,
      permanent,
      reason: err?.message || String(err),
    };
  }
}

/**
 * Format phone number to E.164 format, rejecting fictional NANP 555 test
 * numbers, invalid NPA/NXX prefixes, trunk-zero numbers, and all-same-digit junk.
 */
export function formatPhoneNumber(phone) {
  if (!phone) return null;

  // Remove all non-numeric characters
  const digits = String(phone).replace(/\D/g, '');
  if (!digits) return null;
  if (digits.startsWith('0')) return null;
  if (digits.length < 10 || digits.length > 15) return null;
  if (/^(\d)\1+$/.test(digits)) return null;

  let normalized;
  if (digits.length === 10) {
    normalized = `+1${digits}`;
  } else if (digits.length === 11 && digits.startsWith('1')) {
    normalized = `+${digits}`;
  } else {
    normalized = `+${digits}`;
  }

  if (normalized.startsWith('+1')) {
    if (normalized.length !== 12) return null;
    const npa = normalized.slice(2, 5);
    const nxx = normalized.slice(5, 8);
    if (npa[0] < '2' || nxx[0] < '2') return null;
    if (npa === '555') return null;
    if (/^(\d)\1{9}$/.test(normalized.slice(2))) return null;
  }

  return normalized;
}

// ==================
// Notification Templates
// ==================

/**
 * Send seat ready notification
 */
export async function sendSeatNotification(phone, venueName, game, options = {}) {
  const message = `Your ${game} Seat Is Open At ${venueName}! Please check in within ${options.timeout || 5} minutes or you may lose your spot.`;
  return sendSMS(phone, message);
}

/**
 * Send waitlist position update
 */
export async function sendWaitlistUpdate(phone, venueName, position, estimatedWait) {
  const message = `${venueName} Update: You are now #${position} on the waitlist. Estimated wait: ${estimatedWait} minutes.`;
  return sendSMS(phone, message);
}

/**
 * Send tournament registration confirmation
 */
export async function sendTournamentConfirmation(phone, tournamentName, venueName, startTime) {
  const message = `You're registered for ${tournamentName} at ${venueName}! Tournament starts at ${startTime}. Good luck!`;
  return sendSMS(phone, message);
}

/**
 * Send tournament starting reminder
 */
export async function sendTournamentReminder(phone, tournamentName, venueName, minutesUntil) {
  const message = `Reminder: ${tournamentName} at ${venueName} starts in ${minutesUntil} minutes. Please arrive on time!`;
  return sendSMS(phone, message);
}

/**
 * Send home game invitation
 */
export async function sendHomeGameInvite(phone, hostName, gameName, date, joinCode) {
  const message = `${hostName} invited you to ${gameName} on ${date}! Join with code: ${joinCode}. RSVP at smarter.poker`;
  return sendSMS(phone, message);
}

/**
 * Send home game reminder
 */
export async function sendHomeGameReminder(phone, gameName, date, location) {
  const message = `Reminder: ${gameName} is tomorrow at ${date}. Location will be shared when you arrive. See you there!`;
  return sendSMS(phone, message);
}

/**
 * Send comp balance notification
 */
export async function sendCompNotification(phone, venueName, compAmount, newBalance) {
  const message = `${venueName}: You earned $${compAmount.toFixed(2)} in comps! New balance: $${newBalance.toFixed(2)}. Ask staff to redeem.`;
  return sendSMS(phone, message);
}

/**
 * Send promotion winner notification
 */
export async function sendPromotionWinner(phone, venueName, promotionName, prizeAmount) {
  const message = `Congratulations! You won ${promotionName} at ${venueName}! Prize: $${prizeAmount}. See staff to claim.`;
  return sendSMS(phone, message);
}

/**
 * Send general announcement
 */
export async function sendAnnouncement(phone, venueName, message) {
  const fullMessage = `${venueName}: ${message}`;
  return sendSMS(phone, fullMessage.substring(0, 160)); // SMS limit
}

// ==================
// Bulk Sending
// ==================

/**
 * Send SMS to multiple recipients
 */
export async function sendBulkSMS(recipients, body, options = {}) {
  const results = {
    sent: 0,
    failed: 0,
    errors: []
  };

  // Rate limit: 1 per second by default
  const delayMs = options.delayMs || 1000;

  for (const phone of recipients) {
    const result = await sendSMS(phone, body);

    if (result.success) {
      results.sent++;
    } else {
      results.failed++;
      results.errors.push({ phone, reason: result.reason });
    }

    // Rate limiting
    if (delayMs > 0) {
      await new Promise(resolve => setTimeout(resolve, delayMs));
    }
  }

  return results;
}

/**
 * Send waitlist notification to all players for a game
 */
export async function notifyWaitlistForGame(venueId, gameType, stakes, message) {
  // This would be called from the API to notify all waitlist players
  // Implementation depends on database access
  console.debug('Notify waitlist:', { venueId, gameType, stakes, message });
  return { success: true, notified: 0 };
}

// Export config check for API use
export function isTwilioConfigured() {
  return !!(process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN && process.env.TWILIO_PHONE_NUMBER);
}
