/**
 * Sends the "verify your email" link (Dan, 2026-12-02) + optional 6-digit code
 * (Dan, 2026-12-20) so mobile In-App Browser players can verify in-place without
 * losing their session. Primary-inbox-friendly transactional copy (no spammy caps).
 */
import { sendTransactionalEmail, isDeliverableAddress } from './transactionalEmail.mjs';
import { signEmailVerifyToken } from './emailVerifyToken.mjs';
import { normalizeKingsClubAdOffer } from '../acquisition/kingsClubAdOffers.mjs';

const SITE = 'https://smarter.poker';

export function buildEmailVerifyUrl(token, siteUrl = SITE) {
    return `${String(siteUrl || SITE).replace(/\/+$/, '')}/api/email/verify?t=${encodeURIComponent(token)}`;
}

export async function sendEmailVerification({
    userId,
    email,
    adOffer = null,
    emailCode = null,
    bypassHourlyDedupe = false,
    nowMs = Date.now(),
    send = sendTransactionalEmail,
    secret,
} = {}) {
    if (!isDeliverableAddress(email)) return { ok: false, error: 'invalid_recipient' };
    const token = signEmailVerifyToken({ userId, email, nowMs, secret });
    if (!token) return { ok: false, error: 'token_unconfigured' };
    const url = buildEmailVerifyUrl(token);
    const offerKey = normalizeKingsClubAdOffer(adOffer);
    const cleanCode = typeof emailCode === 'string' && /^\d{6}$/.test(emailCode.trim())
        ? emailCode.trim()
        : '';

    const subject = offerKey === 'chips25'
        ? (cleanCode ? `${cleanCode} Is Your Code To Unlock Your 25 KINGS CLUB Chips` : 'Verify Your Email To Unlock Your 25 Free KINGS CLUB Chips')
        : offerKey === 'ticket35'
            ? (cleanCode ? `${cleanCode} Is Your Code For Your 35 KINGS CLUB Tournament Ticket` : 'Verify Your Email To Unlock Your 35 KINGS CLUB Tournament Ticket')
            : 'Verify Your Email To Finish Setting Up Your Smarter.Poker Account';

    const headline = offerKey === 'chips25'
        ? 'Unlock Your 25 Free Chips'
        : offerKey === 'ticket35'
            ? 'Unlock Your 35 Tournament Ticket'
            : 'Verify Your Email';

    const bodyLead = offerKey === 'chips25'
        ? 'Your phone is verified. Confirm your email address below and your 25 Free Bankroll Builder Chips will be added to your KINGS CLUB wallet automatically.'
        : offerKey === 'ticket35'
            ? 'Your phone is verified. Confirm your email address below and your 35 Free Tournament Ticket will be added to your KINGS CLUB Cashier automatically (valid for 30 days).'
            : 'Verify your email address to finish setting up your Smarter.Poker account. Your 500 free Diamonds come from verifying your phone number, not this email.';

    const ctaText = offerKey === 'chips25'
        ? 'Verify Email & Claim 25 Free Chips'
        : offerKey === 'ticket35'
            ? 'Verify Email & Claim 35 Ticket'
            : 'Verify My Email';

    const codeBlockText = cleanCode
        ? `\nYour 6-digit verification code: ${cleanCode}\n(Enter this code directly on Smarter.Poker, or tap the link below.)\n`
        : '';

    const codeBlockHtml = cleanCode
        ? `<div style="margin:0 0 18px;padding:14px 16px;background:#0b1322;border:1px solid #38bdf8;border-radius:10px;text-align:center;">
<div style="font-size:12px;color:#93c5fd;margin-bottom:6px;letter-spacing:0.06em;text-transform:uppercase;">Your 6-Digit Verification Code</div>
<div style="font-size:30px;font-weight:800;letter-spacing:0.22em;color:#ffffff;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;">${cleanCode}</div>
<div style="font-size:12px;color:#94a3b8;margin-top:6px;">Enter this code on Smarter.Poker, or tap the button below.</div>
</div>`
        : '';

    const text = [
        ...(cleanCode ? [`Your Smarter.Poker code is: ${cleanCode}`, ''] : []),
        'Welcome to Smarter.Poker.',
        '',
        bodyLead,
        codeBlockText,
        `Verify your email: ${url}`,
        '',
        'This link works for 72 hours. If you did not create a Smarter.Poker account, you can ignore this email.',
    ].join('\n');

    const html = `<!DOCTYPE html><html><body style="margin:0;padding:24px;background:#0b0f17;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;color:#e8eef7;">
${cleanCode ? `<div style="display:none;max-height:0;overflow:hidden;opacity:0;font-size:1px;line-height:1px;">Your Smarter.Poker code is: ${cleanCode}</div>` : ''}
<div style="max-width:520px;margin:0 auto;background:#121a26;border:1px solid #223047;border-radius:12px;padding:28px;">
<h1 style="margin:0 0 12px;font-size:22px;color:#ffffff;">${headline}</h1>
<p style="margin:0 0 16px;font-size:15px;line-height:1.5;">${bodyLead}</p>
${codeBlockHtml}
<p style="margin:0 0 20px;"><a href="${url}" style="display:inline-block;background:#2f7df6;color:#ffffff;text-decoration:none;font-weight:600;padding:12px 22px;border-radius:8px;">${ctaText}</a></p>
<p style="margin:0;font-size:12px;line-height:1.5;color:#8fa3bf;">This link works for 72 hours. If you did not create a Smarter.Poker account, you can ignore this email.</p>
</div></body></html>`;

    const hour = Math.floor(nowMs / 3600000);
    const idempotencyKey = bypassHourlyDedupe
        ? `email-verify-resend:${String(userId).toLowerCase()}:${Math.floor(nowMs / 60000)}`
        : `email-verify:${String(userId).toLowerCase()}:${hour}`;
    return send({ to: email, subject, html, text, idempotencyKey });
}
