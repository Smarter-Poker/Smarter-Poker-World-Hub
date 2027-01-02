/**
 * POST /api/webhooks/resend - Resend bounce & spam-complaint suppression webhook
 *
 * Protects Smarter.Poker sender reputation by immediately marking bounced and
 * complained recipient addresses inactive in newsletter_subscribers (and
 * disabling marketing_enabled in notification_preferences when matched).
 *
 * Auth: Svix HMAC-SHA256 signature verification against RESEND_WEBHOOK_SECRET.
 * Fails closed so unauthenticated callers can never suppress real player emails.
 */
import { exactEmailPattern } from '../../../src/lib/security/exactEmailPattern.mjs';
import { createClient } from '../../../src/lib/supabaseServerClient';
import { verifySvixSignature } from '../../../src/lib/email/svixSignature.mjs';
import { claimWebhookEventId } from '../../../src/lib/security/webhookReplay.mjs';
import {
    applyCampaignTelemetryEvent,
    parseCampaignTelemetrySummary,
    parseCampaignSectionClicks,
} from '../../../src/lib/newsletter/campaignTelemetry.mjs';
import { recordClickedLink } from '../../../src/lib/promoCampaigns/noticeVisits.mjs';
import { classifyClickedEmailSection } from '../../../src/lib/newsletter/utmAttribution.mjs';
import {
    buildGrowthUnsubscribeUrl,
    buildSmartReplyDraftForIntent,
    buildTrackedOutreachClickUrl,
    CANONICAL_POSTAL_ADDRESS,
    classifyAndDraftMultiTurnCloserReply,
    classifyInboundGrowthReplyIntent,
    extractReferredDecisionMakerEmail,
    isAttributableOutreachEmail,
    isEligibleScrapedOutreachEmail,
    notifyOwnerOnInboundGrowthReply,
    readColdOutreachOptOut,
    recordUnifiedGrowthSuppression,
    sendTransactionalEmail,
    upsertScrapedLeadAndEnqueueOutreach,
    verifyEmailDomainMxRecords,
} from '../../../src/lib/growth/growthEventLifecycle.server.mjs';
import { AUTO_REPLIES_APPROVED, outreachSender, outreachTokenFromRecipients, recordReplyProbe } from '../../../src/lib/growth/outreachIdentity.mjs';
import { resendApiKey } from '../../../src/lib/email/resendAccount.mjs';
import { isSyntheticDeliverabilityProbeEmail } from '../../../src/lib/growth/pokerLeadEngine.mjs';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function extractResendCampaignId(tagsOrEvent) {
    if (!tagsOrEvent) return null;
    const rawTags = tagsOrEvent?.data?.tags ?? tagsOrEvent?.tags ?? tagsOrEvent;
    if (!rawTags) return null;
    if (Array.isArray(rawTags)) {
        for (const item of rawTags) {
            const name = String(item?.name || '').trim().toLowerCase();
            if (name === 'campaign_id' || name === 'campaignid') {
                const val = String(item?.value || '').trim();
                return UUID_RE.test(val) ? val.toLowerCase() : null;
            }
        }
        return null;
    }
    if (typeof rawTags === 'object') {
        const val = String(rawTags.campaign_id ?? rawTags.campaignId ?? '').trim();
        return UUID_RE.test(val) ? val.toLowerCase() : null;
    }
    return null;
}

export {
    verifySvixSignature,
    parseCampaignTelemetrySummary,
    parseCampaignSectionClicks,
    applyCampaignTelemetryEvent,
    classifyClickedEmailSection,
    classifyClickedEmailSection as classifyClickedSection,
    classifyInboundGrowthReplyIntent,
    classifyAndDraftMultiTurnCloserReply,
    extractReferredDecisionMakerEmail,
    buildSmartReplyDraftForIntent,
    recordUnifiedGrowthSuppression,
};

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MAX_RESEND_WEBHOOK_BYTES = 512 * 1024;
const OWNER_USER_ID = '47965354-0e56-43ef-931c-ddaab82af765';

async function readRawBody(req) {
    if (typeof req.body === 'string') {
        if (Buffer.byteLength(req.body, 'utf8') > MAX_RESEND_WEBHOOK_BYTES) {
            const err = new Error('Webhook payload too large');
            err.code = 'PAYLOAD_TOO_LARGE';
            throw err;
        }
        return req.body;
    }
    if (Buffer.isBuffer(req.body)) {
        if (req.body.length > MAX_RESEND_WEBHOOK_BYTES) {
            const err = new Error('Webhook payload too large');
            err.code = 'PAYLOAD_TOO_LARGE';
            throw err;
        }
        return req.body.toString('utf8');
    }
    const chunks = [];
    let bytes = 0;
    for await (const chunk of req) {
        const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk));
        bytes += buf.length;
        if (bytes > MAX_RESEND_WEBHOOK_BYTES) {
            const err = new Error('Webhook payload too large');
            err.code = 'PAYLOAD_TOO_LARGE';
            throw err;
        }
        chunks.push(buf);
    }
    return Buffer.concat(chunks, bytes).toString('utf8');
}

export const config = {
    api: {
        bodyParser: false,
    },
};

const ENGAGEMENT_STAMPABLE_SOURCES = new Set(['owner_list_20261118', 'admin_import']);

/**
 * Cold-lead sunset shield: a real open or click proves the address is alive, so
 * stamp `engaged:YYYY-MM-DD` on active imported/unlabelled subscriber rows. Never
 * overwrites `pref:*`, `snooze:*`, unsubscribe or bounce/complaint sources.
 */
export function isEngagementStampableSource(source) {
    const raw = String(source || '').trim();
    if (!raw) return true;
    return ENGAGEMENT_STAMPABLE_SOURCES.has(raw) || raw.startsWith('engaged:');
}

export async function stampSubscriberEngagement(sb, recipientEmail, { now = new Date() } = {}) {
    const email = String(recipientEmail || '').trim().toLowerCase();
    if (!email || email.length > 254 || !EMAIL_RE.test(email)) return 0;
    const stamp = `engaged:${now.toISOString().slice(0, 10)}`;
    let stamped = 0;
    try {
        const { data: rows } = await sb
            .from('newsletter_subscribers')
            .select('id, source, is_active')
            .ilike('email', exactEmailPattern(email))
            .limit(20);
        for (const row of Array.isArray(rows) ? rows : []) {
            if (!row?.id || row.is_active === false) continue;
            if (!isEngagementStampableSource(row.source)) continue;
            if (String(row.source || '').trim() === stamp) continue;
            // silent-write-ok: chains .select('id') on PostgREST builders while supporting Promise-returning eq() test doubles
            const eqChain = sb.from('newsletter_subscribers').update({ source: stamp }).eq('id', row.id);
            const { data: stampedRows, error: stampErr } =
                typeof eqChain?.select === 'function' ? await eqChain.select('id') : await eqChain;
            if (!stampErr) {
                void stampedRows;
                stamped += 1;
            }
        }
    } catch (err) {
        console.error('[resend-webhook-engagement]', String(err?.message || err));
    }
    return stamped;
}

const SUPPRESS_EVENTS = new Set(['email.bounced', 'email.complained']);
const TELEMETRY_EVENTS = new Set(['email.opened', 'email.clicked']);
const TRACKABLE_CAMPAIGN_STATUSES = new Set(['sending', 'sent', 'partial']);

export default async function handler(req, res) {
    res.setHeader('Cache-Control', 'private, no-store');
    if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

    const secret = (process.env.RESEND_WEBHOOK_SECRET || '').trim();
    if (!secret) return res.status(503).json({ error: 'RESEND_WEBHOOK_SECRET not configured' });

    let rawBody = '';
    try {
        rawBody = await readRawBody(req);
    } catch (err) {
        if (err?.code === 'PAYLOAD_TOO_LARGE') {
            return res.status(413).json({ error: 'Webhook payload too large' });
        }
        return res.status(400).json({ error: 'Unable to read request body' });
    }

    if (!verifySvixSignature(rawBody, req.headers, secret)) {
        return res.status(401).json({ error: 'Invalid webhook signature' });
    }

    let event;
    try {
        event = JSON.parse(rawBody);
    } catch {
        return res.status(400).json({ error: 'Invalid JSON payload' });
    }

    // Durable svix-id replay deduplication (covers the full 5-minute Svix skew window and beyond)
    const svixId = String(req.headers?.['svix-id'] || '').trim();
    if (svixId) {
        try {
            const claim = await claimWebhookEventId(createClient(), {
                provider: 'resend',
                eventId: svixId,
                ttlSeconds: 900,
            });
            if (claim.duplicate) {
                return res.status(200).json({ ok: true, duplicate: true });
            }
        } catch {
            /* best-effort if database client is unavailable in isolated tests */
        }
    }

    const type = String(event?.type || '');
    const looksLikeDirectInboundPayload =
        !type &&
        Boolean((event?.data?.from || event?.from) && (event?.data?.to || event?.to || event?.data?.recipients));
    if (type === 'email.received' || type === 'inbound.email' || looksLikeDirectInboundPayload) {
        try {
            const normalizedInboundEvent =
                event?.data && typeof event.data === 'object' ? event : { type: type || 'email.received', data: event };
            const inbound = await withInboundBody(normalizedInboundEvent);
            const probe = await recordReplyProbe(createClient(), inbound);
            if (probe) return res.status(200).json({ ok: true, type: type || 'email.received', ...probe });
            const inboundSummary = await handleInboundGrowthEmailReply(
                createClient(),
                inbound,
                new Date().toISOString()
            );
            return res.status(200).json({ ok: true, type: type || 'email.received', ...inboundSummary });
        } catch (err) {
            console.error('[resend-webhook-inbound]', String(err?.message || err));
            return res.status(200).json({ ok: true, ignored: true, reason: 'inbound_error', type: type || 'email.received' });
        }
    }
    if (type === 'email.delivered') {
        const nowDeliveredIso = new Date().toISOString();
        const deliveredMsgId = String(event?.data?.email_id || event?.data?.id || '').trim();
        const rawDeliveredTo = event?.data?.to;
        const deliveredRecipients = (
            Array.isArray(rawDeliveredTo) ? rawDeliveredTo : rawDeliveredTo ? [rawDeliveredTo] : []
        )
            .map((addr) => extractCleanEmailAddress(addr) || String(addr || '').trim().toLowerCase())
            .filter((addr) => addr.length <= 254 && EMAIL_RE.test(addr))
            .slice(0, 5);
        try {
            const sb = createClient();
            if (sb && typeof sb.from === 'function') {
                if (deliveredMsgId) {
                    const { data: qByMsg } = await Promise.resolve(
                        sb
                            .from('growth_auto_outreach_queue')
                            .select('id, metadata')
                            .eq('resend_message_id', deliveredMsgId)
                            .limit(3)
                    ).catch(() => ({ data: [] }));
                    for (const qRow of Array.isArray(qByMsg) ? qByMsg : []) {
                        if (!qRow?.id) continue;
                        const prevMeta =
                            qRow.metadata && typeof qRow.metadata === 'object' && !Array.isArray(qRow.metadata)
                                ? qRow.metadata
                                : {};
                        await Promise.resolve(
                            sb
                                .from('growth_auto_outreach_queue')
                                .update({
                                    metadata: { ...prevMeta, last_delivered_at: nowDeliveredIso },
                                    updated_at: nowDeliveredIso,
                                })
                                .eq('id', qRow.id)
                                .select('id')
                        ).catch(() => null);
                    }
                } else if (deliveredRecipients[0]) {
                    const { data: qByEmail } = await Promise.resolve(
                        sb
                            .from('growth_auto_outreach_queue')
                            .select('id, metadata')
                            .ilike('prospect_email', exactEmailPattern(deliveredRecipients[0]))
                            .limit(3)
                    ).catch(() => ({ data: [] }));
                    for (const qRow of Array.isArray(qByEmail) ? qByEmail : []) {
                        if (!qRow?.id) continue;
                        const prevMeta =
                            qRow.metadata && typeof qRow.metadata === 'object' && !Array.isArray(qRow.metadata)
                                ? qRow.metadata
                                : {};
                        await Promise.resolve(
                            sb
                                .from('growth_auto_outreach_queue')
                                .update({
                                    metadata: { ...prevMeta, last_delivered_at: nowDeliveredIso },
                                    updated_at: nowDeliveredIso,
                                })
                                .eq('id', qRow.id)
                                .select('id')
                        ).catch(() => null);
                    }
                }
            }
        } catch {
            /* non-blocking delivery telemetry */
        }
        return res.status(200).json({ ok: true, tracked: true, type });
    }
    if (TELEMETRY_EVENTS.has(type)) {
        const rawEngagedTo = event?.data?.to;
        const engagedRecipients = (Array.isArray(rawEngagedTo) ? rawEngagedTo : rawEngagedTo ? [rawEngagedTo] : [])
            .map((addr) => extractCleanEmailAddress(addr))
            .filter((addr) => addr.length > 0 && addr.length <= 254 && EMAIL_RE.test(addr))
            .slice(0, 5);
        let engagementStamped = 0;
        for (const recipientEmail of engagedRecipients) {
            try {
                engagementStamped += await stampSubscriberEngagement(createClient(), recipientEmail);
            } catch {
                /* engagement stamp is best-effort and never blocks telemetry */
            }
        }
        const campaignId = extractResendCampaignId(event?.data?.tags ?? event?.tags);
        if (!campaignId) {
            // A promotional notice has no campaign: its link carries its own code.
            if (type === 'email.clicked') {
                try {
                    if (await recordClickedLink(createClient(), event?.data?.click?.link || event?.data?.link)) {
                        return res.status(200).json({ ok: true, tracked: true, type, notice: true, engagementStamped });
                    }
                } catch (err) {
                    console.error('[resend-webhook-notice]', String(err?.message || err));
                }
            }
            return res.status(200).json({ ok: true, ignored: true, reason: 'missing_campaign_id', type, engagementStamped });
        }
        try {
            const sb = createClient();
            const { data: campaigns, error: readErr } = await sb
                .from('newsletter_campaigns')
                .select('id, status, error_summary')
                .eq('id', campaignId)
                .not('subject', 'ilike', '[SPOT-VOTE]%')
                .not('subject', 'ilike', '[PROMO DRAFT]%')
                .limit(1);

            const campaign = Array.isArray(campaigns) && campaigns.length > 0 ? campaigns[0] : null;

            if (readErr || !campaign || !TRACKABLE_CAMPAIGN_STATUSES.has(String(campaign.status || ''))) {
                return res.status(200).json({
                    ok: true,
                    ignored: true,
                    reason: campaign ? 'untrackable_status' : 'not_found',
                    type,
                    engagementStamped,
                });
            }

            const clickedUrl = String(
                event?.data?.click?.link ||
                event?.data?.link ||
                event?.click?.link ||
                event?.data?.click?.url ||
                event?.data?.url ||
                event?.url ||
                ''
            ).trim();
            const updated = applyCampaignTelemetryEvent(campaign.error_summary, type, { clickedUrl });
            const { data: campUpd, error: campUpdErr } = await sb
                .from('newsletter_campaigns')
                .update({
                    error_summary: updated.errorSummary,
                    updated_at: new Date().toISOString(),
                })
                .eq('id', campaign.id)
                .select('id');
            if (campUpdErr) void campUpd;

            return res.status(200).json({
                ok: true,
                tracked: true,
                type,
                campaignId,
                opens: updated.opens,
                clicks: updated.clicks,
                sections: parseCampaignSectionClicks(updated.errorSummary),
                engagementStamped,
            });
        } catch (err) {
            console.error('[resend-webhook-telemetry]', String(err?.message || err));
            return res.status(200).json({ ok: true, ignored: true, reason: 'telemetry_update_error', type, engagementStamped });
        }
    }

    if (!SUPPRESS_EVENTS.has(type)) {
        return res.status(200).json({ ok: true, ignored: true, type });
    }

    const rawTo = event?.data?.to;
    const recipients = (Array.isArray(rawTo) ? rawTo : rawTo ? [rawTo] : [])
        .map((addr) => extractCleanEmailAddress(addr))
        .filter((addr) => addr.length > 0 && addr.length <= 254 && EMAIL_RE.test(addr));

    const nowIso = new Date().toISOString();
    const source = type === 'email.complained' ? 'resend_complaint' : 'resend_bounce';
    let suppressed = 0;

    try {
        const sb = createClient();
        for (const email of recipients) {
            const { data: existingRows } = await sb
                .from('newsletter_subscribers')
                .select('id')
                .ilike('email', exactEmailPattern(email))
                .limit(20);

            if (Array.isArray(existingRows) && existingRows.length > 0) {
                for (const row of existingRows) {
                    const { data: subUpd, error: subUpdErr } = await sb
                        .from('newsletter_subscribers')
                        .update({ is_active: false, unsubscribed_at: nowIso, source })
                        .eq('id', row.id)
                        .select('id');
                    if (subUpdErr) void subUpd;
                }
            } else {
                const { data: subIns, error: subInsErr } = await sb
                    .from('newsletter_subscribers')
                    .insert({ email, is_active: false, unsubscribed_at: nowIso, source })
                    .select('id');
                if (subInsErr) void subIns;
            }
            suppressed += 1;

            // Mirror bounce/complaint to smarter_private.lead_contacts so Mac Lead
            // Watcher immediately stops sending follow-ups to dead addresses.
            if (typeof sb.rpc === 'function') {
                try {
                    await sb.rpc('fn_record_lead_bounce', { p_email: email });
                } catch { /* non-blocking lead bounce suppression */ }
            }

            const { data: matchedProfiles } = await sb
                .from('profiles')
                .select('id')
                .ilike('email', exactEmailPattern(email))
                .limit(20);

            const ownerAlertEmails = [
                process.env.OWNER_ALERT_EMAIL,
                process.env.ALERT_EMAIL_TO,
            ]
                .map((v) => String(v || '').trim().toLowerCase())
                .filter(Boolean);
            const isOwnerAlertEmail =
                ownerAlertEmails.includes(email) ||
                (Array.isArray(matchedProfiles) && matchedProfiles.some((p) => p?.id === OWNER_USER_ID));

            // Mirror bounce/complaint to public.growth_suppressions so the Growth
            // Lead Engine immediately stops contacting bounced or complained addresses
            // (strictly exempting owner alert email addresses and synthetic CI/E2E probes).
            if (!isOwnerAlertEmail && !isSyntheticDeliverabilityProbeEmail(email)) {
                try {
                    const { data: growthSupRows, error: growthSupErr } = await sb
                        .from('growth_suppressions')
                        .upsert(
                            {
                                suppression_type: 'email',
                                normalized_value: email,
                                reason: source,
                            },
                            { onConflict: 'suppression_type,normalized_value' }
                        )
                        .select('id');
                    if (growthSupErr) void growthSupRows;
                } catch { /* non-blocking growth suppression mirror */ }

                if (type === 'email.complained' && typeof recordUnifiedGrowthSuppression === 'function') {
                    await recordUnifiedGrowthSuppression(sb, {
                        email,
                        channel: 'resend_complaint',
                        reason: source,
                        nowIso,
                    }).catch(() => null);
                } else if (typeof recordUnifiedGrowthSuppression === 'function') {
                    await recordUnifiedGrowthSuppression(sb, {
                        email,
                        channel: 'resend_bounce',
                        reason: source,
                        isBounce: true,
                        nowIso,
                    }).catch(() => null);
                }

                await incrementGrowthBounceAndQuarantine(sb, email, event, nowIso);

                // A dead address is not the room's contact. Cleared, the room is read
                // again for a live one. What an owner typed on a claimed room is his.
                if (type === 'email.bounced' && !/transient/i.test(String(event?.data?.bounce?.type || ''))) {
                    const { error: venueErr } = await sb
                        .from('poker_venues')
                        .update({ email: null, outreach_email_source: null, last_outreach_crawled_at: null })
                        .ilike('email', exactEmailPattern(email))
                        .eq('is_claimed', false)
                        .select('id');
                    if (venueErr) console.error('[resend-webhook] dead venue email not cleared:', venueErr.code || venueErr.message);
                }
            }

            for (const profile of matchedProfiles || []) {
                if (!profile?.id || profile.id === OWNER_USER_ID) continue;
                const { data: prefRows, error: prefErr } = await sb
                    .from('notification_preferences')
                    .upsert(
                        { user_id: profile.id, marketing_enabled: false, updated_at: nowIso },
                        { onConflict: 'user_id' }
                    )
                    .select('user_id');
                if (prefErr) void prefRows;
                try {
                    const bounceDetail = String(
                        event?.data?.bounce?.message
                        || event?.data?.bounce?.type
                        || (type === 'email.complained' ? 'spam_complaint' : 'email_bounced')
                    ).trim().slice(0, 180);
                    const { data: offerUpd, error: offerErr } = await sb
                        .from('club_invite_promo_offers')
                        .update({ email_bounce_reason: bounceDetail, updated_at: nowIso })
                        .eq('user_id', profile.id)
                        .in('status', ['pending', 'manual_review'])
                        .select('id');
                    if (offerErr) void offerUpd;
                } catch { /* non-blocking offer bounce stamp */ }
            }
        }
    } catch (err) {
        console.error('[resend-webhook]', String(err?.message || err));
        return res.status(500).json({ error: 'Failed to record suppression' });
    }

    return res.status(200).json({ ok: true, suppressed, type });
}

// Resend announces a received email without its text. Read the text, or a
// "please remove me" in the body would be taken for interest.
export async function withInboundBody(event, { fetchImpl = globalThis.fetch, env = process.env } = {}) {
    const data = event?.data;
    if (!data || typeof data !== 'object' || data.text || data.html) return event;
    const id = String(data.email_id || data.id || '');
    const key = resendApiKey(env);
    if (!UUID_RE.test(id) && !/^[0-9a-f-]{36}$/i.test(id)) return event;
    try {
        const response = await fetchImpl('https://api.resend.com/emails/receiving/' + id, {
            headers: { Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(8000),
        });
        const body = response.ok ? await response.json() : null;
        if (body?.text || body?.html) return { ...event, data: { ...data, text: body.text || '', html: body.html || '' } };
    } catch {
        /* handled below: the reply still stops follow-ups and reaches the owner */
    }
    return { ...event, data: { ...data, bodyUnavailable: true } };
}

// Only what the person wrote. Our own footer, quoted back, says "Unsubscribe".
function withoutQuotedText(text) {
    return String(text || '').split(/\r?\n(?=\s*(?:>|On .{4,200}wrote:|-{2,}\s*Original Message|From: ))/i)[0];
}

function extractCleanEmailAddress(rawAddr) {
    const unwrapped =
        rawAddr && typeof rawAddr === 'object'
            ? rawAddr.email ?? rawAddr.address ?? ''
            : rawAddr;
    const raw = String(unwrapped || '').trim();
    if (!raw) return '';
    const angle = /<([^<>@\s]+@[^<>@\s]+\.[^<>@\s]+)>/.exec(raw);
    const candidate = (angle ? angle[1] : raw).trim().toLowerCase();
    return candidate.length <= 254 && EMAIL_RE.test(candidate) ? candidate : '';
}

function extractReplyPlusTableCode(toField) {
    const list = Array.isArray(toField) ? toField : toField ? [toField] : [];
    for (const item of list) {
        const clean = extractCleanEmailAddress(item) || String(item || '').trim().toLowerCase();
        const m = /(?:^|<|\s)reply\+([a-z0-9-]{4,24})@/i.exec(clean);
        if (m && m[1]) {
            return m[1].toUpperCase();
        }
    }
    return null;
}

function cleanInboundBodyText(eventData, maxLen = 4000) {
    const rawText = String(
        withoutQuotedText(eventData?.text) ||
        eventData?.body ||
        eventData?.snippet ||
        eventData?.html ||
        ''
    );
    return rawText
        .replace(/<style[\s\S]*?<\/style>/gi, ' ')
        .replace(/<script[\s\S]*?<\/script>/gi, ' ')
        .replace(/<[^>]+>/g, ' ')
        .replace(/[ \t]+/g, ' ')
        .trim()
        .slice(0, maxLen);
}

function cleanInboundSnippet(eventData) {
    return cleanInboundBodyText(eventData, 2000).replace(/\s+/g, ' ').trim().slice(0, 500);
}

const CONCIERGE_AUTO_REPLY_INTENTS = new Set([
    'walkthrough',
    'pricing',
    'pricing_roi',
    'migration',
    'competitor_bravo_pokeratlas',
    'small_room_or_charity_budget',
    'hardware_ipad_tv_compatibility',
    'call_or_enterprise_request',
    'trial_ready',
    'charity_gala',
]);
const CONCIERGE_POSTAL_FOOTER = `Smarter.Poker, ${CANONICAL_POSTAL_ADDRESS}`;

function escapeConciergeHtml(raw) {
    return String(raw ?? '')
        .replace(/[\u2013\u2014]/g, '-')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

const WRONG_CONTACT_BODY_RE =
    /\b(?:wrong\s+(?:person|contact|department|email|desk)|no\s+longer\s+(?:with|at|works)|left\s+the\s+(?:company|club|room|casino)|not\s+in\s+charge|i\s+(?:do\s+not|don'?t)\s+handle\s+(?:poker|the\s+poker\s+room|operations)|retired\s+from)\b/i;

const BOOKING_REQUEST_BODY_RE =
    /\b(?:book\s+(?:a\s+)?(?:call|demo|time|meeting|setup)|schedule\s+(?:a\s+)?(?:call|demo|walkthrough|meeting|zoom)|hop\s+on\s+a\s+call|set\s+up\s+a\s+(?:call|time|meeting|demo)|15[- ]?min(?:ute)?\s+call|10[- ]?min(?:ute)?\s+call|let'?s\s+(?:talk|schedule|connect|do\s+a\s+call)|what\s+time\s+works|free\s+(?:this|next)\s+(?:week|monday|tuesday|wednesday|thursday|friday))\b/i;

const HUMAN_REPLY_ALERT_CATEGORIES = new Set(['interested', 'booking_request', 'question']);
const OWNER_REPLY_ALERT_DEDUP_WINDOW_MS = 24 * 60 * 60 * 1000;

export function normalizeInboundOutreachReplyCategory(
    baseIntent = '',
    closerIntent = '',
    bodyText = '',
    subjectText = '',
    { referredEmail = null } = {}
) {
    const base = String(baseIntent || '').trim().toLowerCase();
    const eff = String(closerIntent || base).trim().toLowerCase();
    const combined = `${String(bodyText || '')}\n${String(subjectText || '')}`.trim();

    if (base === 'unsubscribe' || eff === 'unsubscribe') return 'unsubscribe';
    if (base === 'auto_reply' || eff === 'auto_reply' || eff === 'out_of_office') {
        return 'out_of_office';
    }
    if (
        base === 'referral' ||
        eff === 'referral' ||
        eff === 'wrong_contact' ||
        Boolean(referredEmail) ||
        WRONG_CONTACT_BODY_RE.test(combined)
    ) {
        return 'wrong_contact';
    }
    if (
        base === 'walkthrough' ||
        eff === 'walkthrough' ||
        eff === 'call_or_enterprise_request' ||
        eff === 'booking_request' ||
        BOOKING_REQUEST_BODY_RE.test(combined)
    ) {
        return 'booking_request';
    }
    if (
        [
            'pricing',
            'pricing_roi',
            'migration',
            'competitor_bravo_pokeratlas',
            'small_room_or_charity_budget',
            'hardware_ipad_tv_compatibility',
            'charity_gala',
            'question',
        ].includes(eff) ||
        ['pricing', 'migration', 'charity_gala', 'question'].includes(base) ||
        /\?/.test(String(bodyText || ''))
    ) {
        return 'question';
    }
    return 'interested';
}

function extractInboundReplyMessageIds(data) {
    if (!data || typeof data !== 'object') return [];
    const candidates = [];
    const pushRaw = (val) => {
        if (!val) return;
        if (Array.isArray(val)) {
            val.forEach(pushRaw);
            return;
        }
        const str = String(val).trim();
        if (!str) return;
        for (const token of str.split(/\s+/)) {
            const stripped = token.replace(/^<|>$/g, '').trim();
            if (!stripped) continue;
            candidates.push(stripped);
            const localUuid = stripped.split('@')[0];
            if (localUuid && UUID_RE.test(localUuid)) {
                candidates.push(localUuid.toLowerCase());
            }
        }
    };
    pushRaw(data.in_reply_to || data.inReplyTo);
    pushRaw(data.references);
    if (data.headers && typeof data.headers === 'object') {
        pushRaw(
            data.headers['in-reply-to'] ||
                data.headers['In-Reply-To'] ||
                data.headers.references ||
                data.headers.References
        );
    }
    return [...new Set(candidates)].slice(0, 8);
}

function buildConciergeSelfServeUrl(primaryQ, orgLabel) {
    const params = new URLSearchParams({ tier: 'club' });
    const cleanOrg = String(orgLabel || '').trim();
    if (cleanOrg) params.set('org', cleanOrg.slice(0, 80));
    if (primaryQ?.city) params.set('city', String(primaryQ.city).trim().slice(0, 50));
    if (primaryQ?.state) params.set('state', String(primaryQ.state).trim().slice(0, 16));
    if (primaryQ?.venue_id) params.set('venueId', String(primaryQ.venue_id));
    if (primaryQ?.tracking_token) params.set('outreach', String(primaryQ.tracking_token));
    return `https://smarter.poker/commander/register?${params.toString()}`;
}

export async function handleInboundGrowthEmailReply(
    sb,
    event,
    nowIso = new Date().toISOString(),
    {
        fetchImpl = globalThis.fetch,
        verifyMxImpl = null,
        env = process.env,
    } = {}
) {
    if (!sb || typeof sb.from !== 'function') {
        return { matched: false, reason: 'db_unavailable' };
    }
    const data = event?.data && typeof event.data === 'object' ? event.data : event || {};
    const fromEmail = extractCleanEmailAddress(data.from || data.sender || '');
    const tableCodeFromTo = extractReplyPlusTableCode(data.to || data.recipients);
    const outreachToken = outreachTokenFromRecipients(data.to || data.recipients);
    const subject = String(data.subject || '(No Subject)').trim().slice(0, 180);
    const unread = 'The text of this reply could not be read. Open it in the Resend receiving log.';
    const fullBodyText = data.bodyUnavailable ? unread : cleanInboundBodyText(data, 4000);
    const snippet = data.bodyUnavailable ? unread : cleanInboundSnippet(data);

    if (!fromEmail && !tableCodeFromTo && !outreachToken) {
        return { matched: false, reason: 'missing_sender_and_table_code' };
    }

    const replyIntent = classifyInboundGrowthReplyIntent(fullBodyText || snippet, subject, {
        senderEmail: fromEmail,
    });
    const referredEmail = extractReferredDecisionMakerEmail(`${fullBodyText}\n${subject}`, {
        senderEmail: fromEmail,
    });

    let matchedLead = null;
    if (tableCodeFromTo) {
        const { data: byCodeRows } = await sb
            .from('growth_captured_leads')
            .select('id, table_code, vertical, role_type, display_name, organization_name, email, phone_e164, city, state, whale_score, converted_user_id, triage_status, tool_config')
            .eq('table_code', tableCodeFromTo)
            .is('parent_table_code', null)
            .limit(1);
        if (Array.isArray(byCodeRows) && byCodeRows[0]) {
            matchedLead = byCodeRows[0];
        }
    }

    if (!matchedLead && fromEmail) {
        const { data: byEmailRows } = await sb
            .from('growth_captured_leads')
            .select('id, table_code, parent_table_code, vertical, role_type, display_name, organization_name, email, phone_e164, city, state, whale_score, converted_user_id, triage_status, tool_config')
            .ilike('email', exactEmailPattern(fromEmail))
            .order('created_at', { ascending: false })
            .limit(5);
        if (Array.isArray(byEmailRows) && byEmailRows.length > 0) {
            matchedLead =
                byEmailRows.find((r) => !r.parent_table_code) || byEmailRows[0];
        }
    }

    const queueColsP15 =
        'id, captured_lead_id, social_lead_id, prospect_email, prospect_phone, venue_id, website_url, organization_name, vertical, city, state, concierge_auto_replied_at, tracking_token, prebuilt_asset_url, demo_url, metadata';
    const queueColsFallback =
        'id, captured_lead_id, social_lead_id, prospect_email, venue_id, website_url, organization_name, vertical, city, state, tracking_token';
    const selectQueueRows = async (applyFilter) => {
        try {
            const primary = await applyFilter(
                sb.from('growth_auto_outreach_queue').select(queueColsP15)
            );
            if (!primary?.error) return primary?.data;
            const fallback = await applyFilter(
                sb.from('growth_auto_outreach_queue').select(queueColsFallback)
            );
            return fallback?.data;
        } catch {
            return [];
        }
    };

    let matchedQueueRows = [];
    // The reply address names the conversation, whoever at the business answers it.
    if (outreachToken) {
        const tokenRows = await selectQueueRows((q) =>
            q.eq('tracking_token', outreachToken).limit(1)
        );
        matchedQueueRows = Array.isArray(tokenRows) ? tokenRows.filter((r) => r?.id) : [];
    }
    if (matchedQueueRows.length === 0) {
        const replyMsgIds = extractInboundReplyMessageIds(data);
        for (const msgId of replyMsgIds) {
            const byMsgRows = await selectQueueRows((q) =>
                q.eq('resend_message_id', msgId).limit(2)
            );
            const foundByMsg = Array.isArray(byMsgRows) ? byMsgRows.filter((r) => r?.id) : [];
            if (foundByMsg.length > 0) {
                matchedQueueRows = foundByMsg;
                break;
            }
        }
    }
    if (fromEmail && matchedQueueRows.length === 0) {
        try {
            const qRows = await selectQueueRows((q) =>
                q.ilike('prospect_email', exactEmailPattern(fromEmail)).limit(5)
            );
            matchedQueueRows = Array.isArray(qRows) ? qRows.filter((r) => r?.id) : [];
        } catch {
            /* non-blocking outreach queue lookup */
        }
    }
    if (!matchedLead && matchedQueueRows.length > 0) {
        for (const qRow of matchedQueueRows) {
            if (!matchedLead && qRow.captured_lead_id) {
                try {
                    const { data: capByQueue } = await sb
                        .from('growth_captured_leads')
                        .select('id, table_code, parent_table_code, vertical, role_type, display_name, organization_name, email, phone_e164, city, state, whale_score, converted_user_id, triage_status, tool_config')
                        .eq('id', qRow.captured_lead_id)
                        .limit(1);
                    if (Array.isArray(capByQueue) && capByQueue[0]) {
                        matchedLead = capByQueue[0];
                    }
                } catch {
                    /* non-blocking captured lead lookup */
                }
            }
        }
    }

    const ownerAlertEmails = [env?.OWNER_ALERT_EMAIL, env?.ALERT_EMAIL_TO]
        .map((v) => String(v || '').trim().toLowerCase())
        .filter(Boolean);
    const isProtectedOwner =
        (fromEmail && ownerAlertEmails.includes(fromEmail)) ||
        String(matchedLead?.converted_user_id || '') === OWNER_USER_ID;

    // Phase 13 #13 + Phase 18 #6b: Plain-English Opt-Out Reply Classifier -> Unified Cross-Channel Suppression
    if (replyIntent === 'unsubscribe') {
        if (!isProtectedOwner && typeof recordUnifiedGrowthSuppression === 'function') {
            await recordUnifiedGrowthSuppression(sb, {
                email: fromEmail || null,
                phoneE164:
                    matchedLead?.phone_e164 || matchedQueueRows[0]?.prospect_phone || null,
                channel: 'inbound_email_reply',
                reason: 'email_reply_optout',
                nowIso,
                env,
            }).catch(() => null);
        }
        if (fromEmail && !isProtectedOwner && !isSyntheticDeliverabilityProbeEmail(fromEmail)) {
            await Promise.resolve(
                sb
                    .from('growth_suppressions')
                    .upsert(
                        {
                            suppression_type: 'email',
                            normalized_value: fromEmail,
                            reason: 'email_reply_optout',
                        },
                        { onConflict: 'suppression_type,normalized_value' }
                    )
                    .select('id')
            ).catch(() => null);
        }

        if (matchedQueueRows.length > 0) {
            for (const qRow of matchedQueueRows) {
                // "Take us off your list" from any colleague covers the address we wrote to.
                const written = String(qRow.prospect_email || '').trim().toLowerCase();
                if (!isProtectedOwner && EMAIL_RE.test(written) && written !== fromEmail) {
                    await Promise.resolve(
                        sb
                            .from('growth_suppressions')
                            .upsert(
                                { suppression_type: 'email', normalized_value: written, reason: 'email_reply_optout' },
                                { onConflict: 'suppression_type,normalized_value' }
                            )
                            .select('id')
                    ).catch(() => null);
                }
                await Promise.resolve(
                    sb
                        .from('growth_auto_outreach_queue')
                        .update({
                            outreach_status: 'unsubscribed',
                            reply_intent: 'unsubscribe',
                            next_touch_after: null,
                            updated_at: nowIso,
                        })
                        .eq('id', qRow.id)
                        .select('id')
                ).catch(() => null);
            }
        } else if (fromEmail) {
            await Promise.resolve(
                sb
                    .from('growth_auto_outreach_queue')
                    .update({
                        outreach_status: 'unsubscribed',
                        next_touch_after: null,
                        updated_at: nowIso,
                    })
                    .ilike('prospect_email', exactEmailPattern(fromEmail))
                    .select('id')
            ).catch(() => null);
        }

        if (matchedLead?.id && !isProtectedOwner) {
            const existingTc =
                matchedLead.tool_config &&
                typeof matchedLead.tool_config === 'object' &&
                !Array.isArray(matchedLead.tool_config)
                    ? matchedLead.tool_config
                    : {};
            const prevReplies = Array.isArray(existingTc.inboundEmailReplies)
                ? existingTc.inboundEmailReplies.filter((r) => r && typeof r === 'object')
                : [];
            const nextReplies = [
                ...prevReplies,
                {
                    from: fromEmail || String(data.from || '').trim().slice(0, 160),
                    subject,
                    snippet,
                    intent: 'unsubscribe',
                    receivedAt: nowIso,
                },
            ].slice(-25);
            const nextTc = {
                ...existingTc,
                triageStatus: 'suppressed',
                lastReplyIntent: 'unsubscribe',
                inboundEmailReplies: nextReplies,
            };
            await Promise.resolve(
                sb
                    .from('growth_captured_leads')
                    .update({
                        triage_status: 'suppressed',
                        tool_config: nextTc,
                        updated_at: nowIso,
                    })
                    .eq('id', matchedLead.id)
                    .select('id')
                    .limit(1)
            ).catch(() => null);
        }

        return {
            matched: true,
            intent: 'unsubscribe',
            autoUnsubscribed: true,
            ownerAlerted: false,
        };
    }

    // Out-of-Office / Vacation Auto-Responder: immediately halt pending sequence touches without paging Dan
    if (replyIntent === 'auto_reply') {
        for (const qRow of matchedQueueRows) {
            if (!qRow?.id) continue;
            await Promise.resolve(
                sb
                    .from('growth_auto_outreach_queue')
                    .update({
                        outreach_status: 'replied',
                        replied_at: nowIso,
                        reply_intent: 'out_of_office',
                        next_touch_after: null,
                        updated_at: nowIso,
                    })
                    .eq('id', qRow.id)
                    .select('id')
            ).catch(() => null);
        }
        if (matchedLead?.id) {
            const existingTc =
                matchedLead.tool_config &&
                typeof matchedLead.tool_config === 'object' &&
                !Array.isArray(matchedLead.tool_config)
                    ? matchedLead.tool_config
                    : {};
            const prevReplies = Array.isArray(existingTc.inboundEmailReplies)
                ? existingTc.inboundEmailReplies.filter((r) => r && typeof r === 'object')
                : [];
            const nextReplies = [
                ...prevReplies,
                {
                    from: fromEmail || String(data.from || '').trim().slice(0, 160),
                    subject,
                    snippet,
                    intent: 'out_of_office',
                    receivedAt: nowIso,
                },
            ].slice(-25);
            await Promise.resolve(
                sb
                    .from('growth_captured_leads')
                    .update({
                        tool_config: {
                            ...existingTc,
                            lastReplyIntent: 'out_of_office',
                            inboundEmailReplies: nextReplies,
                        },
                        updated_at: nowIso,
                    })
                    .eq('id', matchedLead.id)
                    .select('id')
                    .limit(1)
            ).catch(() => null);
        }
        return {
            matched: Boolean(matchedLead?.id || matchedQueueRows.length > 0),
            intent: 'out_of_office',
            replyIntent: 'out_of_office',
            baseIntent: 'auto_reply',
            autoUnsubscribed: false,
            ownerAlerted: false,
        };
    }

    const primaryQ = matchedQueueRows[0] || null;
    const resolvedOrgName =
        matchedLead?.organization_name ||
        primaryQ?.organization_name ||
        matchedLead?.display_name ||
        '';
    const existingHistory = Array.isArray(primaryQ?.metadata?.conversation_history)
        ? primaryQ.metadata.conversation_history
        : Array.isArray(matchedLead?.tool_config?.conversationHistory)
            ? matchedLead.tool_config.conversationHistory
            : [];
    const closerOutcome =
        typeof classifyAndDraftMultiTurnCloserReply === 'function'
            ? classifyAndDraftMultiTurnCloserReply({
                  text: fullBodyText || snippet,
                  subject,
                  channel: 'email',
                  organizationName: resolvedOrgName,
                  senderName: matchedLead?.display_name || '',
                  referredEmail,
                  existingHistory,
                  metadata: primaryQ?.metadata || {},
                  row: primaryQ,
                  nowIso,
              })
            : null;
    const effectiveIntent = closerOutcome?.intent || replyIntent;
    const canonicalReplyCategory = normalizeInboundOutreachReplyCategory(
        replyIntent,
        effectiveIntent,
        fullBodyText || snippet,
        subject,
        { referredEmail }
    );
    const shouldAlertOwnerForHumanReply = HUMAN_REPLY_ALERT_CATEGORIES.has(canonicalReplyCategory);
    const nowMsForDedup = Number.isFinite(Date.parse(nowIso)) ? Date.parse(nowIso) : Date.now();
    const priorReplyAlertIso =
        primaryQ?.metadata?.owner_reply_alerted_at ||
        matchedLead?.tool_config?.owner_reply_alerted_at ||
        null;
    const priorReplyAlertMs = priorReplyAlertIso ? Date.parse(String(priorReplyAlertIso)) : NaN;
    const isWithin24hReplyAlertCooldown =
        Number.isFinite(priorReplyAlertMs) &&
        nowMsForDedup - priorReplyAlertMs >= 0 &&
        nowMsForDedup - priorReplyAlertMs < OWNER_REPLY_ALERT_DEDUP_WINDOW_MS;

    const smartReplyDraft =
        closerOutcome?.replyDraft ||
        buildSmartReplyDraftForIntent({
            intent: replyIntent,
            organizationName: resolvedOrgName,
            senderName: matchedLead?.display_name || '',
            referredEmail,
        });
    const conversationHistory = closerOutcome?.conversationHistory || existingHistory;
    const priorAssistantTurns = existingHistory.filter((t) => t?.role === 'assistant').length;

    // Immediately halt pending follow-up touches (`next_touch_after = null`, `outreach_status = 'replied'`)
    // and stamp `owner_reply_alerted_at` when eligible for a 24h-deduped human-reply owner alert.
    for (const qRow of matchedQueueRows) {
        if (!qRow?.id) continue;
        const prevQMeta =
            qRow.metadata && typeof qRow.metadata === 'object' && !Array.isArray(qRow.metadata)
                ? qRow.metadata
                : {};
        const nextQMeta = {
            ...prevQMeta,
            ...(Array.isArray(conversationHistory) && conversationHistory.length > 0
                ? { conversation_history: conversationHistory }
                : {}),
            last_closer_intent: effectiveIntent,
            canonical_reply_intent: canonicalReplyCategory,
            ...(shouldAlertOwnerForHumanReply && !isWithin24hReplyAlertCooldown
                ? { owner_reply_alerted_at: nowIso }
                : {}),
        };
        qRow.metadata = nextQMeta;
        await Promise.resolve(
            sb
                .from('growth_auto_outreach_queue')
                .update({
                    outreach_status: 'replied',
                    replied_at: nowIso,
                    reply_intent: canonicalReplyCategory,
                    smart_reply_draft: smartReplyDraft || null,
                    ...(referredEmail ? { referred_email: referredEmail } : {}),
                    next_touch_after: null,
                    metadata: nextQMeta,
                    updated_at: nowIso,
                })
                .eq('id', qRow.id)
                .select('id')
        ).catch(() => null);
    }

    // Phase 15 #7a: Hands-Free Same-Domain Referral Auto-Queueing
    let autoQueuedReferral = false;
    if (
        referredEmail &&
        EMAIL_RE.test(referredEmail) &&
        referredEmail !== fromEmail &&
        (replyIntent === 'referral' || Boolean(referredEmail)) &&
        !isProtectedOwner &&
        !isSyntheticDeliverabilityProbeEmail(referredEmail) &&
        typeof isAttributableOutreachEmail === 'function' &&
        typeof readColdOutreachOptOut === 'function' &&
        typeof upsertScrapedLeadAndEnqueueOutreach === 'function'
    ) {
        const senderDomain = fromEmail ? fromEmail.split('@')[1] || '' : '';
        const refWebsiteUrl =
            primaryQ?.website_url ||
            (senderDomain && !/^(?:gmail|googlemail|yahoo|ymail|hotmail|outlook|live|msn|icloud|me|mac|aol|proton|protonmail)\./i.test(senderDomain)
                ? `https://${senderDomain}`
                : '');
        const refOrgName =
            primaryQ?.organization_name || matchedLead?.organization_name || resolvedOrgName;
        if (
            refWebsiteUrl &&
            isAttributableOutreachEmail(referredEmail, {
                websiteUrl: refWebsiteUrl,
                organizationName: refOrgName,
                sourceMethod: 'inbound_referral',
            })
        ) {
            const mxChecker =
                typeof verifyMxImpl === 'function'
                    ? verifyMxImpl
                    : typeof verifyEmailDomainMxRecords === 'function'
                        ? verifyEmailDomainMxRecords
                        : null;
            const mxRes = mxChecker
                ? await Promise.resolve(
                      mxChecker(referredEmail, { adm: sb, fetchImpl })
                  ).catch(() => ({ valid: false }))
                : { valid: true };
            if (mxRes && mxRes.valid === true) {
                const refOptOut = await readColdOutreachOptOut(sb, referredEmail, null);
                if (refOptOut === false) {
                    const referralMeta = {
                        extractionMethod: 'inbound_referral',
                        referredByEmail: fromEmail,
                        autoQueuedReferral: true,
                    };
                    const enqRes = await upsertScrapedLeadAndEnqueueOutreach(sb, {
                        email: referredEmail,
                        prospectName: refOrgName || 'Organizer',
                        organizationName: refOrgName || 'Organizer',
                        vertical: primaryQ?.vertical || matchedLead?.vertical || 'poker_clubs',
                        sourceType: 'inbound_referral',
                        websiteUrl: refWebsiteUrl,
                        venueId: primaryQ?.venue_id || null,
                        city: primaryQ?.city || matchedLead?.city || null,
                        state: primaryQ?.state || matchedLead?.state || null,
                        whaleScore: Math.max(85, Number(matchedLead?.whale_score || 85)),
                        metadata: referralMeta,
                        extraMetadata: referralMeta,
                        nowIso,
                    }).catch(() => null);
                    autoQueuedReferral = Boolean(enqRes?.queued);
                }
            }
        }
    }

    // Phase 15 #7b + Phase 18 #6a: Stateful Multi-Turn AI Closer Auto-Responder (up to 3 turns per thread)
    let conciergeAutoReplied = false;
    const canMultiTurnReply =
        matchedQueueRows.length > 0 &&
        (matchedQueueRows.every((r) => !r.concierge_auto_replied_at) ||
            priorAssistantTurns < 3);
    if (
        AUTO_REPLIES_APPROVED === true &&
        (CONCIERGE_AUTO_REPLY_INTENTS.has(effectiveIntent) ||
            CONCIERGE_AUTO_REPLY_INTENTS.has(replyIntent)) &&
        !data.bodyUnavailable &&
        !isProtectedOwner &&
        fromEmail &&
        EMAIL_RE.test(fromEmail) &&
        !isSyntheticDeliverabilityProbeEmail(fromEmail) &&
        canMultiTurnReply &&
        typeof readColdOutreachOptOut === 'function' &&
        typeof sendTransactionalEmail === 'function'
    ) {
        const senderOptOut = await readColdOutreachOptOut(sb, fromEmail, null);
        if (senderOptOut === false && primaryQ?.id) {
            const isFirstTurn = !primaryQ.concierge_auto_replied_at;
            const claimQuery = sb
                .from('growth_auto_outreach_queue')
                .update({
                    concierge_auto_replied_at: nowIso,
                    updated_at: nowIso,
                })
                .eq('id', primaryQ.id);
            const scopedClaim =
                isFirstTurn && typeof claimQuery?.is === 'function'
                    ? claimQuery.is('concierge_auto_replied_at', null)
                    : claimQuery;
            const { data: claimedConcierge, error: claimConciergeErr } = await Promise.resolve(
                scopedClaim.select('id')
            ).catch((e) => ({ data: null, error: e }));

            if (!claimConciergeErr && Array.isArray(claimedConcierge) && claimedConcierge.length > 0) {
                const token = String(primaryQ.tracking_token || outreachToken || '').trim();
                const demoDest =
                    primaryQ.demo_url ||
                    primaryQ.prebuilt_asset_url ||
                    'https://smarter.poker/commander/demo';
                const trackedDemoUrl =
                    token && typeof buildTrackedOutreachClickUrl === 'function'
                        ? buildTrackedOutreachClickUrl(token, demoDest)
                        : demoDest;
                const selfServeTrialUrl = buildConciergeSelfServeUrl(primaryQ, resolvedOrgName);
                const unsubUrl =
                    typeof buildGrowthUnsubscribeUrl === 'function'
                        ? buildGrowthUnsubscribeUrl(`email:${fromEmail}`, `email:${fromEmail}`)
                        : 'https://smarter.poker/api/growth/unsubscribe';
                const replySubject = /^re:/i.test(subject) ? subject : `Re: ${subject}`;
                const cleanDraft = String(smartReplyDraft || '').replace(/[\u2013\u2014]/g, '-').trim();
                const draftParagraphsHtml = cleanDraft
                    .split(/\r?\n\r?\n/)
                    .filter(Boolean)
                    .map(
                        (para) =>
                            `<p style="margin:0 0 14px;white-space:pre-line;">${escapeConciergeHtml(para)}</p>`
                    )
                    .join('');
                const conciergeHtml = [
                    '<div style="color:#111827;background:#ffffff;font-family:-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,Helvetica,Arial,sans-serif;font-size:15px;line-height:1.6;max-width:580px;margin:0 auto;padding:16px 12px;">',
                    draftParagraphsHtml,
                    `<p style="margin:0 0 10px;"><strong>Live 24/7 Club JAQK Floor Sample:</strong> <a href="${escapeConciergeHtml(trackedDemoUrl)}" style="color:#1d4ed8;font-weight:700;text-decoration:underline;">Open Interactive Floor Demo</a></p>`,
                    `<p style="margin:0 0 16px;"><strong>Self-Serve Club Trial Setup:</strong> <a href="${escapeConciergeHtml(selfServeTrialUrl)}" style="color:#1d4ed8;text-decoration:underline;">Configure Your Room Directly</a></p>`,
                    '<p style="font-size:12px;line-height:1.5;color:#6b7280;border-top:1px solid #e5e7eb;padding-top:12px;margin:18px 0 0;">',
                    `Direct reply to ${escapeConciergeHtml(fromEmail)}. <a href="${escapeConciergeHtml(unsubUrl)}" style="color:#4b5563;">One-Click Unsubscribe</a><br>${escapeConciergeHtml(CONCIERGE_POSTAL_FOOTER)}`,
                    '</p>',
                    '</div>',
                ].join('');
                const conciergeText = [
                    cleanDraft,
                    '',
                    `Live 24/7 Club JAQK Floor Sample: ${trackedDemoUrl}`,
                    `Self-Serve Club Trial Setup: ${selfServeTrialUrl}`,
                    '',
                    `One-Click Unsubscribe: ${unsubUrl}`,
                    CONCIERGE_POSTAL_FOOTER,
                ].join('\n');

                const senderFields =
                    typeof outreachSender === 'function'
                        ? outreachSender(token, env)
                        : { replyTo: 'organizers@smarter.poker' };
                const mailRes = await sendTransactionalEmail({
                    to: fromEmail,
                    subject: replySubject,
                    html: conciergeHtml,
                    text: conciergeText,
                    idempotencyKey:
                        priorAssistantTurns === 0
                            ? `growth-concierge-autoreply-${primaryQ.id}`
                            : `growth-concierge-autoreply-${primaryQ.id}-t${priorAssistantTurns + 1}`,
                    ...senderFields,
                    headers: {
                        'List-Unsubscribe': `<${unsubUrl}>`,
                        'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
                    },
                    fetchImpl,
                    env,
                });

                if (mailRes?.ok) {
                    conciergeAutoReplied = true;
                    primaryQ.concierge_auto_replied_at = nowIso;
                } else {
                    await Promise.resolve(
                        sb
                            .from('growth_auto_outreach_queue')
                            .update({
                                concierge_auto_replied_at: null,
                                updated_at: nowIso,
                            })
                            .eq('id', primaryQ.id)
                            .select('id')
                    ).catch(() => null);
                }
            }
        }
    }

    if (!matchedLead?.id) {
        // An invited venue has no captured lead yet. Genuine human replies still reach Dan (max 1x per 24h per prospect).
        let alerted = false;
        if (
            matchedQueueRows.length > 0 &&
            shouldAlertOwnerForHumanReply &&
            !isWithin24hReplyAlertCooldown
        ) {
            const direct = await notifyOwnerOnInboundGrowthReply(
                sb,
                null,
                {
                    from: fromEmail,
                    subject,
                    text: fullBodyText,
                    snippet,
                    intent: replyIntent,
                    canonicalIntent: canonicalReplyCategory,
                    referredEmail,
                    smartReplyDraft,
                    organizationName: resolvedOrgName,
                    receivedAt: nowIso,
                },
                { queueRows: matchedQueueRows, nowIso, skipReferralEnqueue: true }
            ).catch(() => null);
            alerted = Boolean(direct?.alerted);
        }
        return {
            matched: matchedQueueRows.length > 0,
            intent: canonicalReplyCategory,
            replyIntent: canonicalReplyCategory,
            closerIntent: effectiveIntent,
            baseIntent: replyIntent,
            referredEmail: referredEmail || null,
            smartReplyDraft,
            conversationHistory,
            requiresImmediateOwnerAlert: Boolean(
                shouldAlertOwnerForHumanReply && !isWithin24hReplyAlertCooldown
            ),
            ownerAlertDeduped24h: Boolean(
                shouldAlertOwnerForHumanReply && isWithin24hReplyAlertCooldown
            ),
            autoQueuedReferral,
            conciergeAutoReplied,
            ownerAlerted: alerted,
            reason: 'lead_not_found',
        };
    }

    const existingTc =
        matchedLead.tool_config &&
        typeof matchedLead.tool_config === 'object' &&
        !Array.isArray(matchedLead.tool_config)
            ? matchedLead.tool_config
            : {};
    const prevReplies = Array.isArray(existingTc.inboundEmailReplies)
        ? existingTc.inboundEmailReplies.filter((r) => r && typeof r === 'object')
        : [];
    const replyEntry = {
        from: fromEmail || String(data.from || '').trim().slice(0, 160),
        subject,
        text: fullBodyText,
        snippet,
        intent: replyIntent,
        canonicalIntent: canonicalReplyCategory,
        ...(referredEmail ? { referredEmail } : {}),
        ...(smartReplyDraft ? { smartReplyDraft } : {}),
        ...(autoQueuedReferral ? { autoQueuedReferral: true } : {}),
        ...(conciergeAutoReplied ? { conciergeAutoReplied: true } : {}),
        receivedAt: nowIso,
    };
    const nextReplies = [...prevReplies, replyEntry].slice(-25);
    const nextTriageStatus =
        matchedLead.triage_status === 'converted' ? 'converted' : 'vip_starred';
    const nextTc = {
        ...existingTc,
        triageStatus: nextTriageStatus,
        lastReplyIntent: canonicalReplyCategory,
        ...(shouldAlertOwnerForHumanReply && !isWithin24hReplyAlertCooldown
            ? { owner_reply_alerted_at: nowIso }
            : {}),
        ...(smartReplyDraft ? { smartReplyDraft } : {}),
        ...(referredEmail ? { referredManagerEmail: referredEmail } : {}),
        ...(conciergeAutoReplied ? { conciergeAutoRepliedAt: nowIso } : {}),
        ...(Array.isArray(conversationHistory) && conversationHistory.length > 0
            ? { conversationHistory }
            : {}),
        inboundEmailReplies: nextReplies,
    };

    const { data: updRows, error: updErr } = await sb
        .from('growth_captured_leads')
        .update({
            triage_status: nextTriageStatus,
            tool_config: nextTc,
            updated_at: nowIso,
        })
        .eq('id', matchedLead.id)
        .select('id')
        .limit(1);
    if (updErr) void updRows;

    const alertRes =
        shouldAlertOwnerForHumanReply && !isWithin24hReplyAlertCooldown
            ? await notifyOwnerOnInboundGrowthReply(
                  sb,
                  { ...matchedLead, triage_status: nextTriageStatus, tool_config: nextTc },
                  replyEntry,
                  { queueRows: matchedQueueRows, nowIso, skipReferralEnqueue: true }
              ).catch(() => ({ alerted: false }))
            : { alerted: false };

    return {
        matched: true,
        intent: canonicalReplyCategory,
        replyIntent: canonicalReplyCategory,
        closerIntent: effectiveIntent,
        baseIntent: replyIntent,
        referredEmail: referredEmail || null,
        smartReplyDraft,
        conversationHistory,
        requiresImmediateOwnerAlert: Boolean(
            shouldAlertOwnerForHumanReply && !isWithin24hReplyAlertCooldown
        ),
        ownerAlertDeduped24h: Boolean(
            shouldAlertOwnerForHumanReply && isWithin24hReplyAlertCooldown
        ),
        autoQueuedReferral,
        conciergeAutoReplied,
        leadId: matchedLead.id,
        tableCode: matchedLead.table_code || null,
        triageStatus: nextTriageStatus,
        repliesCount: nextReplies.length,
        ownerAlerted: Boolean(alertRes?.alerted),
    };
}

function extractGrowthTagValue(tagsOrEvent, targetName) {
    const rawTags = tagsOrEvent?.data?.tags ?? tagsOrEvent?.tags ?? null;
    if (!rawTags) return null;
    const lowerTarget = String(targetName || '').toLowerCase();
    if (Array.isArray(rawTags)) {
        for (const t of rawTags) {
            if (String(t?.name || '').trim().toLowerCase() === lowerTarget) {
                return String(t?.value || '').trim() || null;
            }
        }
        return null;
    }
    if (typeof rawTags === 'object') {
        const val = rawTags[targetName] ?? rawTags[lowerTarget];
        return val ? String(val).trim() : null;
    }
    return null;
}

export async function incrementGrowthBounceAndQuarantine(
    sb,
    email,
    event,
    nowIso,
    { verifyMxImpl = null, fetchImpl = globalThis.fetch } = {}
) {
    if (!sb || typeof sb.from !== 'function') return;
    try {
        const cleanEmail = String(email || '').trim().toLowerCase();
        const isComplaint = String(event?.type || '') === 'email.complained';
        const isTransientBounce =
            !isComplaint && /transient/i.test(String(event?.data?.bounce?.type || ''));
        const eventMsgId = String(event?.data?.email_id || event?.data?.id || '').trim();

        if (cleanEmail || eventMsgId) {
            let qRows = [];
            if (cleanEmail) {
                let qRes = await Promise.resolve(
                    sb
                        .from('growth_auto_outreach_queue')
                        .select('id, prospect_email, alternate_emails, fallback_attempted, metadata, website_url, organization_name')
                        .ilike('prospect_email', exactEmailPattern(cleanEmail))
                        .limit(10)
                ).catch(() => null);
                if (!qRes || qRes.error) {
                    qRes = await Promise.resolve(
                        sb
                            .from('growth_auto_outreach_queue')
                            .select('id, prospect_email, alternate_emails, fallback_attempted')
                            .ilike('prospect_email', exactEmailPattern(cleanEmail))
                            .limit(10)
                    ).catch(() => ({ data: [] }));
                }
                qRows = Array.isArray(qRes?.data) ? qRes.data.filter((r) => r?.id) : [];
            }
            if (qRows.length === 0 && eventMsgId) {
                const byMsg = await Promise.resolve(
                    sb
                        .from('growth_auto_outreach_queue')
                        .select('id, prospect_email, alternate_emails, fallback_attempted, metadata, website_url, organization_name')
                        .eq('resend_message_id', eventMsgId)
                        .limit(5)
                ).catch(() => ({ data: [] }));
                qRows = Array.isArray(byMsg?.data) ? byMsg.data.filter((r) => r?.id) : [];
            }

            const mxChecker =
                typeof verifyMxImpl === 'function'
                    ? verifyMxImpl
                    : typeof verifyEmailDomainMxRecords === 'function'
                        ? verifyEmailDomainMxRecords
                        : null;

            if (qRows.length > 0) {
                for (const qRow of qRows) {
                    const prevMeta =
                        qRow.metadata && typeof qRow.metadata === 'object' && !Array.isArray(qRow.metadata)
                            ? qRow.metadata
                            : {};
                    const deadPrimary = cleanEmail || String(qRow.prospect_email || '').trim().toLowerCase();

                    // Spam complaint: immediately mark unsubscribed, cancel future touches, never rotate alternates
                    if (isComplaint) {
                        await Promise.resolve(
                            sb
                                .from('growth_auto_outreach_queue')
                                .update({
                                    outreach_status: 'unsubscribed',
                                    next_touch_after: null,
                                    last_error: 'email.complained',
                                    metadata: {
                                        ...prevMeta,
                                        complained_email: deadPrimary || null,
                                        complained_at: nowIso,
                                    },
                                    updated_at: nowIso,
                                })
                                .eq('id', qRow.id)
                                .select('id')
                        ).catch(() => null);
                        continue;
                    }

                    let rotatedToAlternate = false;
                    if (
                        !isTransientBounce &&
                        !qRow.fallback_attempted &&
                        Array.isArray(qRow.alternate_emails) &&
                        qRow.alternate_emails.length > 0
                    ) {
                        const candidates = qRow.alternate_emails
                            .map((e) => String(e || '').trim().toLowerCase())
                            .filter((e) => {
                                if (!e || e.length > 254 || !EMAIL_RE.test(e) || e === deadPrimary) {
                                    return false;
                                }
                                if (typeof isEligibleScrapedOutreachEmail === 'function') {
                                    return isEligibleScrapedOutreachEmail(e, { sourceMethod: 'mailto' });
                                }
                                return true;
                            })
                            .slice(0, 10);

                        let chosenAlt = null;
                        for (const cand of candidates) {
                            const { data: supHit } = await Promise.resolve(
                                sb
                                    .from('growth_suppressions')
                                    .select('id')
                                    .eq('suppression_type', 'email')
                                    .eq('normalized_value', cand)
                                    .limit(1)
                            ).catch(() => ({ data: [] }));
                            if (Array.isArray(supHit) && supHit.length > 0) continue;

                            if (mxChecker) {
                                const mxRes = await Promise.resolve(
                                    mxChecker(cand, { adm: sb, fetchImpl })
                                ).catch(() => ({ valid: false }));
                                if (!mxRes || mxRes.valid === false) continue;
                            }

                            chosenAlt = cand;
                            break;
                        }

                        if (chosenAlt) {
                            const { data: existingDedupe } = await Promise.resolve(
                                sb
                                    .from('growth_auto_outreach_queue')
                                    .select('id')
                                    .eq('dedupe_key', `email:${chosenAlt}`)
                                    .limit(1)
                            ).catch(() => ({ data: [] }));
                            const dedupeCollision =
                                Array.isArray(existingDedupe) &&
                                existingDedupe.some((r) => r?.id && r.id !== qRow.id);

                            if (!dedupeCollision) {
                                const remainingAlts = qRow.alternate_emails.filter(
                                    (e) => String(e || '').trim().toLowerCase() !== chosenAlt
                                );
                                const altDomain = chosenAlt.split('@')[1] || null;
                                const strippedPrevMeta = Object.fromEntries(
                                    Object.entries(prevMeta).filter(
                                        ([k]) => !k.startsWith('owner') && k !== 'letter'
                                    )
                                );
                                const nextMeta = {
                                    ...strippedPrevMeta,
                                    bounced_primary_email: deadPrimary || null,
                                    bounced_at: nowIso,
                                };
                                const { error: rotErr } = await Promise.resolve(
                                    sb
                                        .from('growth_auto_outreach_queue')
                                        .update({
                                            prospect_email: chosenAlt,
                                            dedupe_key: `email:${chosenAlt}`,
                                            ...(altDomain ? { recipient_domain: altDomain } : {}),
                                            alternate_emails: remainingAlts,
                                            fallback_attempted: true,
                                            outreach_status: 'queued',
                                            touch_count: 0,
                                            touch1_sent_at: null,
                                            next_touch_after: null,
                                            last_error: 'primary_bounced_rotated_to_alternate',
                                            metadata: nextMeta,
                                            updated_at: nowIso,
                                        })
                                        .eq('id', qRow.id)
                                        .select('id')
                                ).catch((err) => ({ error: err }));
                                if (!rotErr) {
                                    rotatedToAlternate = true;
                                }
                            }
                        }
                    }

                    if (!rotatedToAlternate) {
                        await Promise.resolve(
                            sb
                                .from('growth_auto_outreach_queue')
                                .update({
                                    outreach_status: 'bounced',
                                    next_touch_after: null,
                                    last_error: String(event?.type || 'resend_bounce').slice(0, 80),
                                    metadata: {
                                        ...prevMeta,
                                        bounced_primary_email: deadPrimary || null,
                                        bounced_at: nowIso,
                                    },
                                    updated_at: nowIso,
                                })
                                .eq('id', qRow.id)
                                .select('id')
                        ).catch(() => null);
                    }
                }
            } else if (cleanEmail) {
                await Promise.resolve(
                    sb
                        .from('growth_auto_outreach_queue')
                        .update({
                            outreach_status: isComplaint ? 'unsubscribed' : 'bounced',
                            next_touch_after: null,
                            last_error: String(event?.type || 'resend_bounce').slice(0, 80),
                            updated_at: nowIso,
                        })
                        .ilike('prospect_email', exactEmailPattern(cleanEmail))
                        .select('id')
                ).catch(() => null);
            }
        }
        const taggedLeadId = extractGrowthTagValue(event, 'lead_id');
        const matchedById = new Map();

        if (taggedLeadId && UUID_RE.test(taggedLeadId)) {
            const { data: idRows } = await sb
                .from('growth_captured_leads')
                .select('id, table_code, parent_table_code, contact_key, bounce_count, roster_quarantined_at')
                .eq('id', taggedLeadId)
                .limit(1);
            for (const r of Array.isArray(idRows) ? idRows : []) {
                if (r?.id) matchedById.set(r.id, r);
            }
        }

        const { data: emailRows } = await sb
            .from('growth_captured_leads')
            .select('id, table_code, parent_table_code, contact_key, bounce_count, roster_quarantined_at')
            .ilike('email', exactEmailPattern(email))
            .limit(20);
        for (const r of Array.isArray(emailRows) ? emailRows : []) {
            if (r?.id && !matchedById.has(r.id)) matchedById.set(r.id, r);
        }

        const parentTableCodesToIncrement = new Set();
        for (const row of matchedById.values()) {
            const nextBounces = Math.max(0, Number(row.bounce_count || 0)) + 1;
            const shouldQuarantine = nextBounces >= 2;
            const patch = {
                bounce_count: nextBounces,
                ...(shouldQuarantine && !row.roster_quarantined_at
                    ? { roster_quarantined_at: nowIso }
                    : {}),
                updated_at: nowIso,
            };
            const { data: upd, error: updErr } = await sb
                .from('growth_captured_leads')
                .update(patch)
                .eq('id', row.id)
                .select('id')
                .limit(1);
            if (updErr) void upd;

            if (row.parent_table_code) {
                parentTableCodesToIncrement.add(String(row.parent_table_code).trim().toUpperCase());
            } else {
                const tablePrefixMatch = /^table:([A-Z0-9-]{4,24}):/i.exec(String(row.contact_key || ''));
                if (tablePrefixMatch && tablePrefixMatch[1]) {
                    parentTableCodesToIncrement.add(tablePrefixMatch[1].toUpperCase());
                }
            }
        }

        for (const parentCode of parentTableCodesToIncrement) {
            const { data: hostRows } = await sb
                .from('growth_captured_leads')
                .select('id, bounce_count, roster_quarantined_at')
                .eq('table_code', parentCode)
                .is('parent_table_code', null)
                .limit(1);
            const hostRow = Array.isArray(hostRows) ? hostRows[0] || null : null;
            if (hostRow?.id && !matchedById.has(hostRow.id)) {
                const nextHostBounces = Math.max(0, Number(hostRow.bounce_count || 0)) + 1;
                const hostPatch = {
                    bounce_count: nextHostBounces,
                    ...(nextHostBounces >= 2 && !hostRow.roster_quarantined_at
                        ? { roster_quarantined_at: nowIso }
                        : {}),
                    updated_at: nowIso,
                };
                const { data: hUpd, error: hErr } = await sb
                    .from('growth_captured_leads')
                    .update(hostPatch)
                    .eq('id', hostRow.id)
                    .select('id')
                    .limit(1);
                if (hErr) void hUpd;
            }
        }
    } catch {
        /* non-blocking growth bounce counter & table roster quarantine */
    }
}
