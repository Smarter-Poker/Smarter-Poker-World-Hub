/**
 * Weekly Hand Breakdown retention mail.
 *
 * Signed-up users are opted in until they unsubscribe. A missing
 * email_preferences row means opted in. weekly_hand_sends records one row
 * per user per ISO week so a retry cannot send the same week twice.
 *
 * Delivery reuses the existing Resend account helper (Pro key when
 * RESEND_BULK_API_KEY is set, otherwise RESEND_API_KEY). With neither key
 * set, the run returns without sending.
 */
import crypto from 'crypto';
import weeklyHandContent from './weeklyHandContent.json' with { type: 'json' };
import { resendApiKey } from '../email/resendAccount.mjs';

const POSTAL_ADDRESS = 'PO Box 1905, 9624 Cicero Ave, Oak Lawn, IL 60453';
const TRAIN_URL = 'https://smarter.poker';
const PURPOSE = 'whb:';
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const BATCH_SIZE = 25;
const SEND_CONCURRENCY = 5;
const DEFAULT_LIMIT = 500;
const DEFAULT_BUDGET_MS = 240000;

export function loadWeeklyHandContent() {
    const issues = weeklyHandContent.issues;
    if (!Array.isArray(issues) || issues.length !== 4) {
        throw new Error('weekly hand content must contain 4 issues');
    }
    return issues;
}

export function escapeHtml(value) {
    return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

export function publicBase(env = process.env) {
    const raw = typeof env.DIGEST_PUBLIC_BASE_URL === 'string' && env.DIGEST_PUBLIC_BASE_URL.trim()
        ? env.DIGEST_PUBLIC_BASE_URL.trim()
        : 'https://smarter.poker';
    return raw.replace(/\/+$/, '');
}

export function unsubscribeSecret(env = process.env) {
    const dedicated = typeof env.NEWSLETTER_UNSUBSCRIBE_SECRET === 'string' ? env.NEWSLETTER_UNSUBSCRIBE_SECRET.trim() : '';
    if (dedicated) return dedicated;
    return typeof env.CRON_SECRET === 'string' ? env.CRON_SECRET.trim() : '';
}

function b64url(buf) {
    return Buffer.from(buf).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

export function safeEqual(a, b) {
    const left = Buffer.from(String(a));
    const right = Buffer.from(String(b));
    if (left.length !== right.length || left.length === 0) return false;
    return crypto.timingSafeEqual(left, right);
}

/** ISO week of a UTC instant. Stable for the send log key. */
export function isoWeekParts(input) {
    const src = input instanceof Date ? input : new Date(input);
    const d = new Date(Date.UTC(src.getUTCFullYear(), src.getUTCMonth(), src.getUTCDate()));
    const day = d.getUTCDay() || 7;
    d.setUTCDate(d.getUTCDate() + 4 - day);
    const isoYear = d.getUTCFullYear();
    const yearStart = new Date(Date.UTC(isoYear, 0, 1));
    const week = Math.ceil((((d - yearStart) / 86400000) + 1) / 7);
    return { isoYear, week };
}

export function weekKeyFromDate(input) {
    const { isoYear, week } = isoWeekParts(input);
    return `${isoYear}-W${String(week).padStart(2, '0')}`;
}

export function issueForDate(input, issues = loadWeeklyHandContent()) {
    const { week } = isoWeekParts(input);
    const index = (Math.max(week, 1) - 1) % issues.length;
    return issues[index];
}

export function makeWeeklyHandToken(userId, env = process.env) {
    const secret = unsubscribeSecret(env);
    const id = String(userId || '').trim().toLowerCase();
    if (!secret || !UUID_RE.test(id)) return null;
    const payload = b64url(Buffer.from(`${PURPOSE}${id}`, 'utf8'));
    const sig = b64url(crypto.createHmac('sha256', secret).update(`weekly-hand.${payload}`).digest());
    return `${payload}.${sig}`;
}

export function verifyWeeklyHandToken(token, env = process.env) {
    const secret = unsubscribeSecret(env);
    if (!secret || typeof token !== 'string') return null;
    const dot = token.lastIndexOf('.');
    if (dot <= 0) return null;
    const payload = token.slice(0, dot);
    const sig = token.slice(dot + 1);
    if (sig.length !== 43) return null;
    const expected = b64url(crypto.createHmac('sha256', secret).update(`weekly-hand.${payload}`).digest());
    if (!safeEqual(sig, expected)) return null;
    let decoded;
    try {
        decoded = Buffer.from(payload.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8');
    } catch {
        return null;
    }
    if (!decoded.startsWith(PURPOSE)) return null;
    const id = decoded.slice(PURPOSE.length).trim().toLowerCase();
    return UUID_RE.test(id) ? id : null;
}

export function unsubscribeUrl(userId, env = process.env) {
    const token = makeWeeklyHandToken(userId, env);
    if (!token) return null;
    return `${publicBase(env)}/api/retention/unsubscribe?t=${encodeURIComponent(token)}`;
}

export function buildWeeklyHandEmail(issue, { unsubscribeHref, trainUrl = TRAIN_URL } = {}) {
    const headline = String(issue?.headline || '').trim();
    const breakdown = String(issue?.breakdown || '').trim();
    const tip = String(issue?.tip || '').trim();
    const href = String(unsubscribeHref || '').trim();
    const subject = `Weekly Hand Breakdown: ${headline}`;
    const text = [
        'Smarter.Poker',
        '',
        subject,
        '',
        'The Hand',
        breakdown,
        '',
        'Quick Tip',
        tip,
        '',
        `Train Free: ${trainUrl}`,
        '',
        href ? `Unsubscribe: ${href}` : '',
        '',
        'Play-money chips are for practice.',
        POSTAL_ADDRESS,
    ].filter((line) => line !== '').join('\n');

    const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(subject)}</title>
</head>
<body style="margin:0;padding:0;background:#07111f;color:#f2f7ff;">
<div style="display:none;max-height:0;overflow:hidden;color:#07111f;">One hand. One tip. Then train.</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#07111f;margin:0;padding:24px 12px;">
<tr><td align="center">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="width:100%;max-width:600px;background:#0c1830;border:1px solid #8ea4bc;border-radius:16px;">
<tr><td style="padding:28px 28px 8px 28px;font-family:Inter,Segoe UI,Arial,sans-serif;">
<p style="margin:0;font-size:13px;letter-spacing:0.08em;color:#bdd0e2;">Smarter.Poker</p>
<h1 style="margin:12px 0 0 0;font-size:28px;line-height:1.25;font-weight:700;color:#f2f7ff;">${escapeHtml(headline)}</h1>
</td></tr>
<tr><td style="padding:8px 28px 0 28px;font-family:Inter,Segoe UI,Arial,sans-serif;">
<h2 style="margin:16px 0 8px 0;font-size:16px;font-weight:700;color:#bdd0e2;">The Hand</h2>
<p style="margin:0;font-size:16px;line-height:1.55;color:#d5e2ef;">${escapeHtml(breakdown)}</p>
<h2 style="margin:22px 0 8px 0;font-size:16px;font-weight:700;color:#bdd0e2;">Quick Tip</h2>
<p style="margin:0;font-size:16px;line-height:1.55;color:#d5e2ef;">${escapeHtml(tip)}</p>
</td></tr>
<tr><td style="padding:24px 28px 8px 28px;" align="left">
<a href="${escapeHtml(trainUrl)}" style="display:inline-block;background:#087cfa;color:#f2f7ff;text-decoration:none;font-family:Inter,Segoe UI,Arial,sans-serif;font-size:16px;font-weight:700;padding:14px 22px;border-radius:10px;">Train Free</a>
</td></tr>
<tr><td style="padding:8px 28px 28px 28px;font-family:Inter,Segoe UI,Arial,sans-serif;">
<p style="margin:16px 0 0 0;font-size:13px;line-height:1.5;color:#9fbacc;">Play-money chips are for practice.</p>
<p style="margin:8px 0 0 0;font-size:13px;line-height:1.5;color:#9fbacc;">${href ? `<a href="${escapeHtml(href)}" style="color:#86daff;text-decoration:underline;">Unsubscribe</a>` : 'Unsubscribe'}</p>
<p style="margin:8px 0 0 0;font-size:12px;line-height:1.5;color:#9fbacc;">${escapeHtml(POSTAL_ADDRESS)}</p>
</td></tr>
</table>
</td></tr>
</table>
</body>
</html>`;

    return { subject, html, text, trainUrl };
}

function asIdSet(ids) {
    const set = new Set();
    const source = ids instanceof Set ? ids : (ids || []);
    for (const id of source) {
        const normalized = String(id || '').trim().toLowerCase();
        if (normalized) set.add(normalized);
    }
    return set;
}

export function selectRecipients(users, optedOutIds, sentIds) {
    const optedOut = asIdSet(optedOutIds);
    const sent = asIdSet(sentIds);
    const seen = new Set();
    const out = [];
    for (const user of users || []) {
        const id = String(user?.id || '').trim().toLowerCase();
        const email = String(user?.email || '').trim();
        if (!UUID_RE.test(id) || !EMAIL_RE.test(email)) continue;
        if (seen.has(id) || optedOut.has(id) || sent.has(id)) continue;
        seen.add(id);
        out.push({ id, email });
    }
    return out;
}

async function eachPage(fetchPage) {
    const rows = [];
    let from = 0;
    const size = 1000;
    for (;;) {
        const { data, error } = await fetchPage(from, from + size - 1);
        if (error) throw error;
        const batch = data || [];
        rows.push(...batch);
        if (batch.length < size) return rows;
        from += size;
        if (from > 200000) return rows;
    }
}

export function createWeeklyHandStore(sb) {
    if (!sb) throw new Error('supabase client missing');
    return {
        async listUsers() {
            const users = [];
            let page = 1;
            for (;;) {
                const { data, error } = await sb.auth.admin.listUsers({ page, perPage: 1000 });
                if (error) throw error;
                const batch = data?.users || [];
                for (const user of batch) {
                    if (user?.id && user?.email) users.push({ id: user.id, email: user.email });
                }
                if (batch.length < 1000) return users;
                page += 1;
                if (page > 100) return users;
            }
        },
        async listOptedOut() {
            const rows = await eachPage((from, to) => sb
                .from('email_preferences')
                .select('user_id')
                .eq('weekly_hand_breakdown', false)
                .range(from, to));
            return rows.map((row) => row.user_id).filter(Boolean);
        },
        async listSent(weekKey) {
            const rows = await eachPage((from, to) => sb
                .from('weekly_hand_sends')
                .select('user_id')
                .eq('week_key', weekKey)
                .eq('status', 'sent')
                .range(from, to));
            return rows.map((row) => row.user_id).filter(Boolean);
        },
        async claimSend({ userId, weekKey, slug }) {
            const { data, error } = await sb
                .from('weekly_hand_sends')
                .insert({
                    user_id: userId,
                    week_key: weekKey,
                    content_slug: slug,
                    status: 'pending',
                })
                .select('id')
                .maybeSingle();
            if (!error && data?.id) return { claimed: true, id: data.id };
            if (error && error.code !== '23505') throw error;
            const existing = await sb
                .from('weekly_hand_sends')
                .select('id, status, created_at')
                .eq('user_id', userId)
                .eq('week_key', weekKey)
                .maybeSingle();
            if (existing.error) throw existing.error;
            const row = existing.data;
            if (!row || row.status === 'sent') return { claimed: false, reason: 'duplicate' };
            const ageMs = Date.now() - Date.parse(row.created_at || 0);
            if (row.status === 'pending' && ageMs > 15 * 60 * 1000) {
                return { claimed: true, id: row.id, reclaimed: true };
            }
            return { claimed: false, reason: 'duplicate' };
        },
        async markSent(id, resendId) {
            const { error } = await sb
                .from('weekly_hand_sends')
                .update({
                    status: 'sent',
                    resend_id: resendId || null,
                    sent_at: new Date().toISOString(),
                })
                .eq('id', id);
            if (error) throw error;
        },
        async releaseClaim(id) {
            const { error } = await sb.from('weekly_hand_sends').delete().eq('id', id);
            if (error) throw error;
        },
        async unsubscribe(userId) {
            const now = new Date().toISOString();
            const { error } = await sb.from('email_preferences').upsert({
                user_id: userId,
                weekly_hand_breakdown: false,
                unsubscribed_at: now,
                updated_at: now,
            }, { onConflict: 'user_id' });
            if (error) throw error;
        },
    };
}

async function runPool(items, concurrency, worker) {
    const results = new Array(items.length);
    let cursor = 0;
    const lanes = Math.max(1, Math.min(concurrency, items.length));
    async function lane() {
        for (;;) {
            const index = cursor;
            cursor += 1;
            if (index >= items.length) return;
            results[index] = await worker(items[index]);
        }
    }
    await Promise.all(Array.from({ length: lanes }, () => lane()));
    return results;
}

export async function runWeeklyHandBreakdown({
    env = process.env,
    now = new Date(),
    store = null,
    sendEmail = null,
    dryRun = false,
    limit = DEFAULT_LIMIT,
    budgetMs = DEFAULT_BUDGET_MS,
    issues = null,
} = {}) {
    const weekKey = weekKeyFromDate(now);
    const issue = issueForDate(now, issues || loadWeeklyHandContent());
    const base = {
        ok: true,
        weekKey,
        slug: issue.slug,
        sent: 0,
        skipped: 0,
        failed: 0,
        candidates: 0,
        has_more: false,
        inert: false,
        dry_run: false,
    };
    if (!resendApiKey(env)) return { ...base, inert: true, reason: 'resend_not_configured' };
    if (!unsubscribeSecret(env)) return { ...base, inert: true, reason: 'unsubscribe_secret_missing' };
    if (!store) return { ...base, ok: false, status: 503, error: 'supabase_not_configured' };

    const [users, optedOut, sent] = await Promise.all([
        store.listUsers(),
        store.listOptedOut(),
        store.listSent(weekKey),
    ]);
    const recipients = selectRecipients(users, optedOut, sent);
    base.candidates = recipients.length;
    if (dryRun) return { ...base, dry_run: true };
    if (typeof sendEmail !== 'function') return { ...base, ok: false, status: 500, error: 'sender_missing' };

    const capped = recipients.slice(0, limit);
    if (recipients.length > capped.length) base.has_more = true;
    const started = Date.now();

    for (let offset = 0; offset < capped.length; offset += BATCH_SIZE) {
        if (Date.now() - started > budgetMs) {
            base.has_more = true;
            break;
        }
        const slice = capped.slice(offset, offset + BATCH_SIZE);
        await runPool(slice, SEND_CONCURRENCY, async (user) => {
            const link = unsubscribeUrl(user.id, env);
            if (!link) {
                base.skipped += 1;
                return;
            }
            let claim;
            try {
                claim = await store.claimSend({ userId: user.id, weekKey, slug: issue.slug });
            } catch {
                base.failed += 1;
                return;
            }
            if (!claim?.claimed) {
                base.skipped += 1;
                return;
            }
            const message = buildWeeklyHandEmail(issue, { unsubscribeHref: link });
            let result;
            try {
                result = await sendEmail({
                    to: user.email,
                    subject: message.subject,
                    html: message.html,
                    text: message.text,
                    headers: {
                        'List-Unsubscribe': `<${link}>`,
                        'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
                    },
                    idempotencyKey: `weekly-hand/${weekKey}/${user.id}`,
                });
            } catch (err) {
                result = { ok: false, error: String(err?.message || err).slice(0, 200) };
            }
            if (result?.ok) {
                try {
                    await store.markSent(claim.id, result.id || null);
                    base.sent += 1;
                } catch {
                    base.failed += 1;
                }
                return;
            }
            try {
                await store.releaseClaim(claim.id);
            } catch { /* the next pass can still see the pending row */ }
            base.failed += 1;
        });
    }
    return base;
}

function readToken(req) {
    const queryToken = req?.query?.t;
    if (typeof queryToken === 'string' && queryToken.trim()) return queryToken.trim();
    return '';
}

export function renderUnsubscribePage({ ok }) {
    const heading = ok ? 'You Are Unsubscribed' : 'This Unsubscribe Link Is Not Valid';
    const body = ok
        ? 'The Weekly Hand Breakdown will stop. Your account is unchanged, and play-money chips are untouched.'
        : 'Open the unsubscribe link from the latest Weekly Hand Breakdown email and try again.';
    return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>${heading}</title>
</head>
<body style="margin:0;background:#07111f;color:#f2f7ff;font-family:Inter,Segoe UI,Arial,sans-serif;">
<main style="max-width:560px;margin:48px auto;padding:28px;background:#0c1830;border:1px solid #8ea4bc;border-radius:16px;">
<p style="margin:0;color:#bdd0e2;font-size:13px;">Smarter.Poker</p>
<h1 style="margin:12px 0;font-size:28px;line-height:1.25;color:#f2f7ff;">${heading}</h1>
<p style="margin:0;font-size:16px;line-height:1.5;color:#d5e2ef;">${body}</p>
<p style="margin:24px 0 0 0;"><a href="${TRAIN_URL}" style="display:inline-block;background:#087cfa;color:#f2f7ff;text-decoration:none;font-weight:700;padding:14px 22px;border-radius:10px;">Train Free</a></p>
</main>
</body>
</html>`;
}

export async function handleUnsubscribe(req, res, deps = {}) {
    const method = req?.method || 'GET';
    if (method !== 'GET' && method !== 'POST') {
        res.setHeader('Allow', 'GET, POST');
        return res.status(405).json({ ok: false, error: 'method_not_allowed' });
    }
    const env = deps.env || process.env;
    const userId = verifyWeeklyHandToken(readToken(req), env);
    res.setHeader('Cache-Control', 'no-store');
    if (!userId) {
        if (method === 'POST') return res.status(400).json({ ok: false, error: 'invalid_token' });
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        return res.status(400).send(renderUnsubscribePage({ ok: false }));
    }
    const store = deps.store || null;
    if (!store) return res.status(503).json({ ok: false, error: 'supabase_not_configured' });
    try {
        await store.unsubscribe(userId);
    } catch {
        return res.status(500).json({ ok: false, error: 'unsubscribe_failed' });
    }
    if (method === 'POST') return res.status(200).json({ ok: true, unsubscribed: true });
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    return res.status(200).send(renderUnsubscribePage({ ok: true }));
}

export function cronAuthorized(req, env = process.env) {
    const secret = typeof env.CRON_SECRET === 'string' ? env.CRON_SECRET.trim() : '';
    if (!secret) return false;
    const header = req?.headers?.authorization || req?.headers?.Authorization || '';
    const bearer = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
    return safeEqual(bearer, secret);
}

export async function handleWeeklyHandCron(req, res, deps = {}) {
    const method = req?.method || 'GET';
    if (method !== 'GET' && method !== 'POST') {
        res.setHeader('Allow', 'GET, POST');
        return res.status(405).json({ ok: false, error: 'method_not_allowed' });
    }
    const env = deps.env || process.env;
    if (!cronAuthorized(req, env)) return res.status(401).json({ ok: false, error: 'unauthorized' });
    res.setHeader('Cache-Control', 'no-store');
    try {
        const query = req.query || {};
        const dryRun = query.dryRun === '1' || query.dryRun === 'true';
        const result = await runWeeklyHandBreakdown({
            env,
            now: deps.now,
            store: deps.store || null,
            sendEmail: deps.sendEmail,
            dryRun,
            limit: deps.limit,
            budgetMs: deps.budgetMs,
        });
        const status = result.ok === false ? (result.status || 500) : 200;
        return res.status(status).json(result);
    } catch {
        return res.status(500).json({ ok: false, error: 'weekly_hand_failed' });
    }
}
