/**
 * POST /api/internal/commander-email - the email relay for Club Commander.
 *
 * Why a relay: Commander (its own Vercel project) never held an email key, so
 * its player notifications, schedule broadcast, onboarding welcome and owner
 * reports quietly sent nothing. This project already holds the platform's
 * Resend account. Copying that key onto a second project is how secrets drift
 * (2026-08-31: 85 jobs, a day), so Commander hands the message here with a
 * relay ticket signed by SUPABASE_JWT_SECRET - the one secret both projects
 * hold by construction - and this route sends it. The ticket covers the
 * purpose and a digest of the body (src/lib/relayTicket.js), so a captured
 * ticket cannot send a different message and a probe ticket cannot send mail.
 *
 * Body: { payload: '<json string>' } where the JSON is
 *   { to: string[], subject, html, text?, fromName? }
 * Limits: 20 recipients, 200 character subject, 200 KB of HTML.
 * Answers { ok: true, id } or { ok: false, error } - never a provider secret.
 */
import { verifyRelayTicket, RELAY_PURPOSE_EMAIL } from '../../../src/lib/relayTicket.js';
import { sendEmail } from '../../../src/lib/dailyDigest/delivery.mjs';

export const config = { maxDuration: 30, api: { bodyParser: { sizeLimit: '400kb' } } };

const EMAIL_RE = /^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/;
const MAX_RECIPIENTS = 20;
const MAX_HTML = 200 * 1024;

export function parseRelayMessage(payload) {
    let msg;
    try { msg = JSON.parse(payload); } catch { return { error: 'Bad Payload' }; }
    if (!msg || typeof msg !== 'object') return { error: 'Bad Payload' };
    const to = (Array.isArray(msg.to) ? msg.to : [msg.to]).map((v) => String(v || '').trim()).filter((v) => EMAIL_RE.test(v));
    if (!to.length) return { error: 'No Valid Recipient' };
    if (to.length > MAX_RECIPIENTS) return { error: 'Too Many Recipients' };
    const subject = String(msg.subject || '').replace(/[\r\n]+/g, ' ').trim().slice(0, 200);
    const html = String(msg.html || '');
    if (!subject || !html) return { error: 'Subject And Body Required' };
    if (html.length > MAX_HTML) return { error: 'Body Too Large' };
    const fromName = String(msg.fromName || 'Club Commander').replace(/[<>"\r\n]/g, '').trim().slice(0, 60) || 'Club Commander';
    const text = msg.text ? String(msg.text).slice(0, MAX_HTML) : undefined;
    return { message: { to, subject, html, text, from: `${fromName} <commander@smarter.poker>` } };
}

export default async function handler(req, res) {
    res.setHeader('Cache-Control', 'no-store');
    if (req.method !== 'POST') {
        res.setHeader('Allow', 'POST');
        return res.status(405).json({ ok: false, error: 'Method not allowed' });
    }
    const secret = process.env.SUPABASE_JWT_SECRET;
    if (!secret) return res.status(503).json({ ok: false, error: 'Relay secret is not configured' });

    const payload = typeof req.body?.payload === 'string' ? req.body.payload : '';
    const ticket = verifyRelayTicket(req.headers['x-relay-ticket'], secret, RELAY_PURPOSE_EMAIL, payload);
    if (!payload || !ticket.ok) return res.status(401).json({ ok: false, error: 'Unauthorized' });

    const parsed = parseRelayMessage(payload);
    if (parsed.error) return res.status(400).json({ ok: false, error: parsed.error });

    const sent = await sendEmail(parsed.message);
    if (sent.ok) return res.status(200).json({ ok: true, id: sent.id });
    console.warn('[commander-email] send failed:', String(sent.error || '').slice(0, 300));
    return res.status(502).json({ ok: false, error: 'Email Provider Refused The Message' });
}
