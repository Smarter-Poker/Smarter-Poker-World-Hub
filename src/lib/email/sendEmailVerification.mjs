/**
 * Sends the "verify your email" link (Dan, 2026-12-02). One email per account
 * per hour at most: the Resend idempotency key is the account and the hour.
 */
import { sendTransactionalEmail, isDeliverableAddress } from './transactionalEmail.mjs';
import { signEmailVerifyToken } from './emailVerifyToken.mjs';
import { normalizeKingsClubAdOffer } from '../acquisition/kingsClubAdOffers.mjs';

const SITE = 'https://smarter.poker';

export function buildEmailVerifyUrl(token, siteUrl = SITE) {
    return `${String(siteUrl || SITE).replace(/\/+$/, '')}/api/email/verify?t=${encodeURIComponent(token)}`;
}

export async function sendEmailVerification({ userId, email, adOffer = null, nowMs = Date.now(), send = sendTransactionalEmail, secret } = {}) {
    if (!isDeliverableAddress(email)) return { ok: false, error: 'invalid_recipient' };
    const token = signEmailVerifyToken({ userId, email, nowMs, secret });
    if (!token) return { ok: false, error: 'token_unconfigured' };
    const url = buildEmailVerifyUrl(token);
    const offerKey = normalizeKingsClubAdOffer(adOffer);
    const subject = offerKey === 'chips25'
        ? 'Verify Your Email To Unlock Your 25 Free KINGS CLUB Chips'
        : offerKey === 'ticket35'
            ? 'Verify Your Email To Unlock Your 35 KINGS CLUB Tournament Ticket'
            : 'Verify Your Email To Finish Setting Up Your Smarter.Poker Account';
    const headline = offerKey === 'chips25'
        ? 'Unlock Your 25 Free Chips'
        : offerKey === 'ticket35'
            ? 'Unlock Your 35 Tournament Ticket'
            : 'Verify Your Email';
    const bodyLead = offerKey === 'chips25'
        ? 'Your phone is verified! Tap below to verify your email address and automatically drop 25 Free Bankroll Builder Chips into your KINGS CLUB wallet.'
        : offerKey === 'ticket35'
            ? 'Your phone is verified! Tap below to verify your email address and automatically drop your 35 Free Tournament Ticket into your KINGS CLUB Cashier (valid for 30 days).'
            : 'Verify your email address to finish setting up your Smarter.Poker account. Your 500 free Diamonds come from verifying your phone number, not this email.';
    const ctaText = offerKey === 'chips25'
        ? 'Verify Email & Claim 25 Free Chips'
        : offerKey === 'ticket35'
            ? 'Verify Email & Claim 35 Ticket'
            : 'Verify My Email';
    const text = [
        'Welcome to Smarter.Poker.',
        '',
        bodyLead,
        '',
        `Verify your email: ${url}`,
        '',
        'This link works for 72 hours. If you did not create a Smarter.Poker account, you can ignore this email.',
    ].join('\n');
    const html = `<!DOCTYPE html><html><body style="margin:0;padding:24px;background:#0b0f17;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;color:#e8eef7;">
<div style="max-width:520px;margin:0 auto;background:#121a26;border:1px solid #223047;border-radius:12px;padding:28px;">
<h1 style="margin:0 0 12px;font-size:22px;color:#ffffff;">${headline}</h1>
<p style="margin:0 0 16px;font-size:15px;line-height:1.5;">${bodyLead}</p>
<p style="margin:0 0 20px;"><a href="${url}" style="display:inline-block;background:#2f7df6;color:#ffffff;text-decoration:none;font-weight:600;padding:12px 22px;border-radius:8px;">${ctaText}</a></p>
<p style="margin:0;font-size:12px;line-height:1.5;color:#8fa3bf;">This link works for 72 hours. If you did not create a Smarter.Poker account, you can ignore this email.</p>
</div></body></html>`;
    const hour = Math.floor(nowMs / 3600000);
    return send({ to: email, subject, html, text, idempotencyKey: `email-verify:${String(userId).toLowerCase()}:${hour}` });
}
