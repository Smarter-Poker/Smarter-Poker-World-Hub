/**
 * Smarter.Poker Monthly Magazine Public Reader, Admin Studio & Monthly Publisher API (/api/news/magazine)
 *
 * Public GET:
 *   - `?list=1`                          -> Published issues list (`status = 'published'`)
 *   - `?issue=latest|<slug>|<number>`    -> Single published issue + normalized 48-page manifest
 *   - Admin/Cron with `?includeReview=1` -> Includes `accumulating`/`review` issues + `vaultSummary`
 *   - `?board=1`                         -> The Live Edition's This Week / Next Week board (public)
 *   - Cron `GET ?action=daily_refresh`   -> Twice a day: banks newly shipped Smarter.Poker features
 *                                           (featureWire) and rebuilds the month in progress as a
 *                                           private `accumulating` draft. Never publishes.
 *   - Cron `GET ?action=monthly_release` -> The 1st at 9 AM Central: harvest + compile the month just
 *                                           ended, then publish it online only if the quality gate
 *                                           passes; never emails (MAG LAW 38, amended 2026-12-21).
 *   - Cron `GET ?action=release_preflight` -> Daily in a month's last six days: runs the release's quality
 *                                           gate on the month's draft and bells the admins with what would
 *                                           hold it. Read-only on the issue: never publishes, emails or
 *                                           changes its status (src/lib/magazine/releasePreflight.mjs).
 *   - `GET ?action=monthly_draft`        -> Manual: harvest + compile into a private `review` draft and
 *                                           bell the admins. It never publishes.
 *
 * Admin / Cron POST:
 *   - `action: 'harvest'`                -> Harvests current/target `issuePeriod` vault
 *   - `action: 'compile'`                -> Compiles 48-page Card Player manifest into `review`
 *   - `action: 'publish'`                -> Publishes online, pings IndexNow, inserts Bell notifications,
 *                                           and optionally dispatches Cover-Reveal email once atomically
 *   - `action: 'monthly_draft'`          -> Harvests + compiles `previousIssuePeriod()` into a gated draft
 *   - `action: 'monthly_publish'`        -> Old name of `monthly_draft` (still drafts only, never publishes)
 *   - Publishing refuses an issue that fails the quality gate; only a signed-in admin can override it.
 *   - `action: 'pin_item'` / `'exclude_item'` -> Editorial vault item controls
 *   - `action: 'test_email'`             -> Dispatches `[TEST]` Cover-Reveal email & returns `htmlPreview`
 */
import crypto from 'node:crypto';
import { Resend } from 'resend';
import { getServerUserWithFallback } from '../../../src/lib/serverAuth.js';
import { reportApiError } from '../../../src/lib/apiErrorHandler.js';
import { resendApiKey, resendFrom } from '../../../src/lib/email/resendAccount.mjs';
import { sendEmail as sendSingleDigestEmail } from '../../../src/lib/dailyDigest/delivery.mjs';
import {
    makeUnsubscribeToken,
    normalizeExplicitTestEmail,
    verifyOperatorTestSignature,
} from '../../../src/lib/promoCampaigns/dispatch.mjs';
import { resolveWeeklyWireRecipients } from '../../../src/lib/newsletter/weeklyWireEngine.mjs';
import { mergeFinalCampaignErrorSummary } from '../../../src/lib/newsletter/campaignTelemetry.mjs';
import { submitToIndexNow } from '../../../src/lib/seo/indexingService.mjs';
import {
    magazineIssueLabel,
    MAGAZINE_POSTAL_ADDRESS,
    MAGAZINE_SITE_URL,
    currentIssuePeriod,
    isValidIssuePeriod,
    normalizeIssueManifest,
    previousIssuePeriod,
    stripMagazineDashes,
} from '../../../src/lib/magazine/magazineSchema.mjs';
import { harvestMonthlyMagazineVault } from '../../../src/lib/magazine/vaultHarvester.mjs';
import {
    buildMagazineManifestFromVault,
    compileMonthlyMagazineIssue,
} from '../../../src/lib/magazine/magazineCompiler.mjs';
import { renderMonthlyMagazineCoverEmail } from '../../../src/lib/magazine/magazineEmailRenderer.mjs';
import { auditMagazineManifest } from '../../../src/lib/magazine/magazineQualityGate.mjs';
import { DAILY_JOB, RELEASE_JOB, dailyRefreshFailure, monthlyReleaseFailure, recordMagazineRun, writerRefusal } from '../../../src/lib/magazine/magazineWatchdog.mjs';
import { PREFLIGHT_JOB, runReleasePreflight } from '../../../src/lib/magazine/releasePreflight.mjs';
import { featureWireSinceDay, runFeatureWire, takeBackupWriterUses } from '../../../src/lib/magazine/featureWire.mjs';
import { printableVaultItems, runOwnWordsDesk } from '../../../src/lib/magazine/ownWords.mjs';
import { runStrategyDesk } from '../../../src/lib/magazine/strategyDesk.mjs';
import { loadWeekBoard } from '../../../src/lib/magazine/magazineWeekBoard.mjs';
import { READER_FAVORITES_JOB, READER_FAVORITES_META_KEY, fetchFirstPartyReaderStats, fetchReaderFavoriteStats } from '../../../src/lib/magazine/readerFavorites.mjs';
import {
    dryRunMagazineReleasePush,
    isMagazineMemberProfile,
    planMagazineReleasePush,
    releasePushText,
} from '../../../src/lib/magazine/magazineReleasePush.mjs';
import { RELEASE_NOTES } from '../../../src/lib/magazine/releaseNotesRegistry.mjs';
import { keepStillGrantedPlayerStories } from '../../../src/lib/magazine/playerStoryServer.mjs';
import { resolveIssueStories, storyPath, withFrozenStorySlugs } from '../../../src/lib/magazine/magazineStoryPages.mjs';
import { authorizedAlert } from '../../../src/lib/operationalAlerts.mjs';
import { refuseIfDecoy } from '../../../src/lib/security/decoyCredentials.mjs';

export const config = { maxDuration: 300 };

const ADMIN_ROLES = ['admin', 'superadmin', 'god'];
const DEFAULT_MAGAZINE_FROM = 'Smarter.Poker Magazine <news@smarter.poker>';
const SEND_BATCH_SIZE = 100;
const MAX_MAGAZINE_RECIPIENTS = 5000;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SYNTHETIC_USERNAME_RE = /^(?:deleted-|crest_cert_|postdeploy|reels_qa|trivia_canary|codex-)/i;

const ISSUE_SUMMARY_COLUMNS =
    'id, issue_number, volume_number, issue_period, slug, title, cover_headline, cover_subheadline, editor_note, cover_image_url, status, page_count, published_at, email_campaign_id, updated_at';

let _supabase = null;
async function getSupabase(req = null) {
    if (req?._supabase) return req._supabase;
    if (req?._supabaseClient) return req._supabaseClient;
    if (!_supabase) {
        const { createClient } = await import('../../../src/lib/supabaseServerClient.js');
        _supabase = createClient();
    }
    return _supabase;
}

const _fallbackRateMap = new Map();
async function checkMagazineRateLimit(req, res, mode = 'read') {
    if (typeof req?._rateLimitFn === 'function') {
        return req._rateLimitFn(req, res, mode);
    }
    try {
        const { applyRateLimit, LIMITS } = await import('../../../src/lib/apiRateLimit.js');
        return applyRateLimit(req, res, mode === 'write' ? LIMITS.write : LIMITS.read);
    } catch (err) {
        if (err?.code !== 'ERR_MODULE_NOT_FOUND') throw err;
        const ip = String(req?.headers?.['x-real-ip'] || req?.socket?.remoteAddress || 'local');
        const key = `mag:${mode}:${ip}`;
        const now = Date.now();
        const max = mode === 'write' ? 30 : 120;
        const entry = _fallbackRateMap.get(key);
        if (!entry || now > entry.resetAt) {
            _fallbackRateMap.set(key, { count: 1, resetAt: now + 60_000 });
            return true;
        }
        entry.count += 1;
        if (entry.count > max) {
            res.status(429).json({ success: false, error: 'Too Many Requests' });
            return false;
        }
        return true;
    }
}

const safeQ = (v) => (Array.isArray(v) ? String(v[0]) : v == null ? '' : String(v));

export function isAllowedOperatorMagazineAction(body = {}) {
    const action = String(body?.action || '').trim();
    if (
        action === 'test_email' ||
        action === 'test' ||
        action === 'compile' ||
        action === 'harvest'
    ) {
        return true;
    }
    if (
        action === 'publish' &&
        body?.sendEmail === false &&
        String(body?.confirmSend || '').trim() === 'PUBLISH_MAGAZINE_ONLINE'
    ) {
        return true;
    }
    return false;
}

function verifyRawOperatorHmacEnvelope(req, testEmail = '') {
    const tsHeader = String(req?.headers?.['x-operator-timestamp'] || '').trim();
    const sigHeader = String(req?.headers?.['x-operator-signature'] || '').trim().toLowerCase();
    if (!tsHeader || !sigHeader) return false;

    const bodyAction = String(req?.body?.action || '').trim();
    const confirmSend = String(req?.body?.confirmSend || '').trim();
    const cleanTestEmail = String(testEmail || '').trim().toLowerCase();

    if (
        (bodyAction === 'test_email' || bodyAction === 'test' || bodyAction === 'compile') &&
        verifyOperatorTestSignature({
            action: bodyAction === 'compile' ? 'preview' : 'test',
            testEmail: cleanTestEmail,
            testPhone: '',
            timestampHeader: tsHeader,
            signatureHeader: sigHeader,
        })
    ) {
        return true;
    }

    const secret = String(process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
    if (!secret || !/^\d{10,13}$/.test(tsHeader) || !/^[0-9a-f]{64}$/.test(sigHeader)) return false;
    const tsSec = tsHeader.length > 10 ? Math.floor(Number(tsHeader) / 1000) : Number(tsHeader);
    const nowSec = Math.floor(Date.now() / 1000);
    if (!Number.isFinite(tsSec) || Math.abs(nowSec - tsSec) > 90) return false;

    const candidates = [
        `${tsHeader}:${bodyAction}:${cleanTestEmail}:`,
        ...(confirmSend ? [`${tsHeader}:${bodyAction}:${cleanTestEmail}::${confirmSend}`] : []),
    ];

    const actualBuf = Buffer.from(sigHeader, 'hex');
    for (const msg of candidates) {
        const expected = crypto.createHmac('sha256', secret).update(msg).digest('hex');
        const expectedBuf = Buffer.from(expected, 'hex');
        if (actualBuf.length === expectedBuf.length && crypto.timingSafeEqual(actualBuf, expectedBuf)) {
            return true;
        }
    }

    return false;
}

export function verifyMagazineTestHmac(req, testEmail = '') {
    if (!isAllowedOperatorMagazineAction(req?.body)) {
        return false;
    }
    return verifyRawOperatorHmacEnvelope(req, testEmail);
}

async function authorizeAdminOrCron(req, sbClient = null) {
    const cronSecret = (process.env.CRON_SECRET || '').trim();
    if (authorizedAlert(req, cronSecret)) {
        return { kind: 'cron', userId: null };
    }
    const adminKey = (process.env.ADMIN_API_KEY || '').trim();
    if (authorizedAlert(req, adminKey, 'x-admin-key')) {
        return { kind: 'operator', userId: null };
    }

    if (req.method === 'POST' && req.body && typeof req.body === 'object') {
        if (verifyMagazineTestHmac(req, req.body.testEmail || '')) {
            return { kind: 'operator_test', userId: null };
        }
        if (verifyRawOperatorHmacEnvelope(req, req.body.testEmail || '')) {
            return { kind: 'operator_test', userId: null };
        }
    }

    const sb = sbClient || (await getSupabase(req));
    try {
        const authRes = await getServerUserWithFallback(req, sb);
        const user = authRes?.user ?? authRes;
        if (!user?.id) return null;
        const { data: profRows, error } = await sb
            .from('profiles')
            .select('role, is_admin')
            .eq('id', user.id)
            .limit(1);
        const profile = Array.isArray(profRows) ? profRows[0] : null;
        if (error || !profile || (!profile.is_admin && !ADMIN_ROLES.includes(profile.role))) {
            return null;
        }
        return { kind: 'admin', userId: user.id };
    } catch {
        return null;
    }
}

async function loadVaultSummary(sb, period) {
    const summary = {
        issuePeriod: period,
        totalItems: 0,
        vaultedImagesCount: 0,
        countsBySection: {},
        topCandidates: [],
    };
    try {
        const { data: rows } = await sb
            .from('magazine_vault_items')
            .select('id, section, headline, vaulted_image_url, editorial_score, is_pinned, is_excluded')
            .eq('issue_period', period)
            .order('is_pinned', { ascending: false })
            .order('editorial_score', { ascending: false })
            .limit(500);

        const list = Array.isArray(rows) ? rows : [];
        summary.totalItems = list.length;
        for (const r of list) {
            const sec = String(r.section || 'news_brief');
            summary.countsBySection[sec] = (summary.countsBySection[sec] || 0) + 1;
            if (r.vaulted_image_url && !String(r.vaulted_image_url).includes('fallback=1')) {
                summary.vaultedImagesCount += 1;
            }
        }
        summary.topCandidates = list.slice(0, 12);
    } catch {
        /* graceful fallback */
    }
    return summary;
}

async function sendResendBatch(resend, messages, idempotencyKey = '') {
    const attempt = async (payload, opts) => {
        const result = opts ? await resend.batch.send(payload, opts) : await resend.batch.send(payload);
        if (result?.error) throw new Error(result.error.message || 'Resend batch error');
        return result;
    };
    try {
        await attempt(messages, idempotencyKey ? { idempotencyKey } : undefined);
        return { sent: messages.length, failed: 0, error: null };
    } catch {
        try {
            await attempt(
                messages.map(({ headers, tags, ...rest }) => rest),
                idempotencyKey ? { idempotencyKey: `${idempotencyKey}-plain` } : undefined
            );
            return { sent: messages.length, failed: 0, error: null };
        } catch (retryErr) {
            return {
                sent: 0,
                failed: messages.length,
                error: retryErr?.message || String(retryErr),
            };
        }
    }
}

async function dispatchCoverRevealBroadcast(sb, { issue, manifest, siteUrl, createdBy = null }) {
    if (issue?.email_campaign_id) {
        return {
            alreadyEmailed: true,
            emailCampaignId: issue.email_campaign_id,
            sent: 0,
            failed: 0,
        };
    }

    const apiKey = resendApiKey();
    if (!apiKey) {
        return {
            alreadyEmailed: false,
            skippedNoApiKey: true,
            emailCampaignId: null,
            sent: 0,
            failed: 0,
        };
    }

    const from = resendFrom(process.env.NEWS_DIGEST_FROM || DEFAULT_MAGAZINE_FROM);
    const audienceRes = await resolveWeeklyWireRecipients(sb, { audienceMode: 'opted_in_all' });
    const recipients = (audienceRes?.recipients || []).slice(0, MAX_MAGAZINE_RECIPIENTS);

    if (recipients.length === 0) {
        return {
            alreadyEmailed: false,
            emailCampaignId: null,
            sent: 0,
            failed: 0,
        };
    }

    const sampleRendered = renderMonthlyMagazineCoverEmail({
        issue,
        manifest,
        siteUrl,
        postalAddress: MAGAZINE_POSTAL_ADDRESS,
    });

    const auditSubject = `[PROMO MAGAZINE] ${sampleRendered.subject}`.slice(0, 200);
    const { data: campRows, error: campErr } = await sb
        .from('newsletter_campaigns')
        .insert({
            subject: auditSubject,
            status: 'sending',
            lookback_days: 30,
            article_limit: 1,
            article_ids: [],
            recipient_count: recipients.length,
            started_at: new Date().toISOString(),
            created_by: createdBy || null,
        })
        .select('id')
        .limit(1);

    if (campErr) throw campErr;
    const campaignId = Array.isArray(campRows) ? campRows[0]?.id : campRows?.id;
    if (!campaignId) throw new Error('Unable to create magazine email audit campaign');

    // Atomic compare-and-swap on `email_campaign_id IS NULL` so concurrent retries cannot double-send
    if (issue?.id) {
        const claimTimestamp = new Date().toISOString();
        const { data: claimedRows, error: claimErr } = await sb
            .from('magazine_issues')
            .update({ email_campaign_id: campaignId, updated_at: claimTimestamp })
            .eq('id', issue.id)
            .is('email_campaign_id', null)
            .select('id');

        if (claimErr) throw claimErr;
        const claimed = Array.isArray(claimedRows) ? claimedRows[0] : claimedRows;
        if (!claimed?.id) {
            await sb
                .from('newsletter_campaigns')
                .update({
                    status: 'cancelled',
                    error_summary: 'Superseded by concurrent Cover-Reveal email claim',
                    completed_at: claimTimestamp,
                    updated_at: claimTimestamp,
                })
                .eq('id', campaignId);
            return {
                alreadyEmailed: true,
                emailCampaignId: null,
                sent: 0,
                failed: 0,
            };
        }
    }

    const resend = new Resend(apiKey);
    let sent = 0;
    let failed = 0;
    const errors = [];
    let batchIdx = 0;

    for (let i = 0; i < recipients.length; i += SEND_BATCH_SIZE) {
        const chunk = recipients.slice(i, i + SEND_BATCH_SIZE);
        const messages = chunk.map((recipient) => {
            const unsubToken = makeUnsubscribeToken(recipient.email);
            const unsubscribeUrl = `${siteUrl}/api/news/subscribe?unsubscribe=${encodeURIComponent(unsubToken)}`;
            const preferencesUrl = `${siteUrl}/hub/email-preferences?token=${encodeURIComponent(unsubToken)}`;
            const rendered = renderMonthlyMagazineCoverEmail({
                issue,
                manifest,
                siteUrl,
                postalAddress: MAGAZINE_POSTAL_ADDRESS,
                unsubscribeUrl,
                preferencesUrl,
            });
            return {
                from,
                to: [recipient.email],
                subject: rendered.subject,
                html: rendered.html,
                text: rendered.text,
                headers: {
                    'List-Unsubscribe': `<${unsubscribeUrl}>`,
                    'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
                },
                tags: [{ name: 'campaign_id', value: String(campaignId) }],
            };
        });

        const resBatch = await sendResendBatch(resend, messages, `mag-${campaignId}-b-${batchIdx}`);
        batchIdx += 1;
        sent += resBatch.sent;
        failed += resBatch.failed;
        if (resBatch.error && errors.length < 5) errors.push(resBatch.error);
    }

    let existingSummary = null;
    try {
        const { data: latestCamp } = await sb
            .from('newsletter_campaigns')
            .select('error_summary')
            .eq('id', campaignId)
            .limit(1);
        existingSummary = Array.isArray(latestCamp) ? latestCamp[0]?.error_summary : null;
    } catch {
        /* ignore */
    }

    const finalNow = new Date().toISOString();
    const finalStatus = failed === 0 ? 'sent' : sent > 0 ? 'partial' : 'failed';
    await sb
        .from('newsletter_campaigns')
        .update({
            status: finalStatus,
            sent_count: sent,
            failed_count: failed,
            error_summary: mergeFinalCampaignErrorSummary(existingSummary, errors),
            completed_at: finalNow,
            updated_at: finalNow,
        })
        .eq('id', campaignId);

    // If 0 emails were delivered and failures occurred, release email_campaign_id so retry can succeed
    if (sent === 0 && failed > 0 && issue?.id) {
        await sb
            .from('magazine_issues')
            .update({ email_campaign_id: null, updated_at: finalNow })
            .eq('id', issue.id)
            .eq('email_campaign_id', campaignId);
        return {
            alreadyEmailed: false,
            emailCampaignId: null,
            sent,
            failed,
            errors,
        };
    }

    return {
        alreadyEmailed: false,
        emailCampaignId: campaignId,
        sent,
        failed,
        errors,
    };
}

/** Thrown when an issue fails the quality gate at publish time; carries the report. */
export class MagazineQualityGateError extends Error {
    constructor(report) {
        const first = report?.blocking?.[0]?.message || 'The issue failed the quality gate.';
        super(`Magazine Issue Failed The Quality Gate: ${first}`);
        this.name = 'MagazineQualityGateError';
        this.report = report;
    }
}

async function loadIssueVaultItems(sb, period) {
    try {
        const { data } = await sb.from('magazine_vault_items').select('*').eq('issue_period', period).limit(1000);
        return Array.isArray(data) ? data : [];
    } catch {
        return [];
    }
}

/** An override is honoured only from a signed-in administrator who typed the confirmation. */
export function isQualityGateOverride(auth, body = {}) {
    return (
        auth?.kind === 'admin' &&
        Boolean(auth?.userId) &&
        body?.overrideQualityGate === true &&
        String(body?.confirmOverride || '').trim() === 'PUBLISH_DESPITE_QUALITY_GATE'
    );
}

/**
 * Bells every administrator that a new issue draft is waiting for its final
 * check. In-app only (`_push: 'none'`), never members, never email.
 */
async function notifyAdminsDraftReady(sb, { issue, manifest, qualityGate }) {
    try {
        const { data: admins } = await sb
            .from('profiles')
            .select('id, role, is_admin')
            // in-list: bounded 3 admin role constants
            .in('role', ADMIN_ROLES.slice(0, 3))
            .limit(50);
        const { data: flagged } = await sb.from('profiles').select('id').eq('is_admin', true).limit(50);
        const ids = [...new Set([...(admins || []), ...(flagged || [])].map((p) => p?.id).filter(Boolean).map(String))];
        if (!ids.length) return 0;
        const blockingCount = Array.isArray(qualityGate?.blocking) ? qualityGate.blocking.length : 0;
        const label = manifest?.periodLabel || issue?.issue_period || 'This Month';
        const message = qualityGate?.passed
            ? `The ${label} draft passed every layout and fact check and is ready for your final look.`
            : `The ${label} draft needs ${blockingCount} fix${blockingCount === 1 ? '' : 'es'} before it can publish.`;
        await sb.from('notifications').insert(
            ids.map((uid) => ({
                user_id: uid,
                type: 'monthly_magazine_draft_ready',
                title: stripMagazineDashes(`Magazine Draft Ready: ${label}`),
                message: stripMagazineDashes(message),
                action_url: '/admin/newsletter',
                link: '/admin/newsletter',
                data: {
                    kind: 'monthly_magazine_draft',
                    issuePeriod: issue?.issue_period || manifest?.issuePeriod || '',
                    passed: Boolean(qualityGate?.passed),
                    blocking: blockingCount,
                    url: '/admin/newsletter',
                    link: '/admin/newsletter',
                    action_url: '/admin/newsletter',
                    _push: 'none',
                },
                read: false,
                is_read: false,
            }))
        );
        return ids.length;
    } catch {
        return 0;
    }
}

/**
 * The monthly autopilot: harvest the month, compile a private `review` draft,
 * run the quality gate and tell the admins. It never publishes.
 */
async function draftMonthlyIssue(sb, { issuePeriod, siteUrl }, deps = {}) {
    await (deps.harvestMonthlyMagazineVault || harvestMonthlyMagazineVault)(sb, {
        issuePeriod,
        externalBudgetMs: 18_000,
    });
    // The month's last stories arrive after its last daily refresh (which on
    // the 1st already works on the new month), so the release retells and
    // writes up this month's pieces itself before it compiles. Without this a
    // story from the last evening would print in its outlet's words and the
    // quality gate would hold the whole issue.
    const desks = await runIssueDesks(sb, issuePeriod, deps);
    const compiled = await (deps.compileMonthlyMagazineIssue || compileMonthlyMagazineIssue)(sb, {
        issuePeriod,
        siteUrl,
    });
    const qualityGate = compiled.qualityGate || compiled.manifest?.meta?.qualityGate || null;
    const isNewDraft =
        !compiled.editorialLocked && !compiled.blockedByQualityGate && compiled.issue?.status !== 'published';
    const notifiedAdmins = isNewDraft
        ? await (deps.notifyAdminsDraftReady || notifyAdminsDraftReady)(sb, { issue: compiled.issue, manifest: compiled.manifest, qualityGate })
        : 0;
    return { ...compiled, qualityGate, notifiedAdmins, desks };
}

/** Own-words retellings, then Strategy Lab write-ups, for one issue month. Never throws. */
async function runIssueDesks(sb, issuePeriod, deps = {}) {
    const out = { ownWords: null, strategy: null };
    try {
        out.ownWords = await (deps.runOwnWordsDesk || runOwnWordsDesk)(sb, { period: issuePeriod, limit: 96 });
    } catch (err) {
        out.ownWords = { period: issuePeriod, errors: [`desk: ${String(err?.message || err).slice(0, 160)}`] };
    }
    try {
        out.strategy = await (deps.runStrategyDesk || runStrategyDesk)(sb, { period: issuePeriod });
    } catch (err) {
        out.strategy = { period: issuePeriod, errors: [`desk: ${String(err?.message || err).slice(0, 160)}`] };
    }
    return out;
}

/**
 * The 1st-of-month release (Dan, 2026-12-21: "ON THE 1ST OF EVERY MONTH, IS
 * PRINT READY TO BE RELEASED ONLINE"). Harvests and compiles the month just
 * ended, then publishes it online by itself when, and only when, the quality
 * gate passes. A draft that fails stays private and the admins are belled with
 * its fix count. The scheduler can never override the gate, never emails
 * subscribers (the cover email stays an administrator's press) and never
 * regenerates an issue an editor finished by hand.
 */
/**
 * The daily refresh. Step 1 banks new release notes (featureWire). Step 2
 * rebuilds the current month as an `accumulating` draft, so the admins'
 * preview of the issue in progress is never more than half a day old. A month
 * already in review, published or finished by hand is left alone.
 */
/**
 * Reads the reader-favorites numbers and stores them in their own run row
 * (READER_FAVORITES_JOB). Stores nothing when the read fails, so the last good
 * numbers stay. Never throws; answers a short summary for the run's reply.
 */
export async function refreshReaderFavorites(sb, { now = new Date() } = {}, deps = {}) {
    const startedMs = Date.now();
    let stats = null;
    try {
        // Our own counts first: they need no analytics key (magazineReaderCounts.mjs).
        // PostHog is the fallback, used only when our own read fails.
        stats = await (deps.fetchFirstPartyReaderStats || fetchFirstPartyReaderStats)(sb, { now });
        if (!stats) stats = await (deps.fetchReaderFavoriteStats || fetchReaderFavoriteStats)({ now });
    } catch {
        stats = null;
    }
    if (!stats) return { refreshed: false };
    const stored = await (deps.recordMagazineRun || recordMagazineRun)(sb, READER_FAVORITES_JOB, {
        startedMs,
        meta: { [READER_FAVORITES_META_KEY]: stats },
    });
    return { refreshed: Boolean(stored), totalClicks: stats.totalClicks, totalViews: stats.totalViews, features: Object.keys(stats.clicksByFeature || {}).length };
}

/** The daily job's stored run notes (cron_health_log.metadata), or {}. Never throws. */
async function readDailyRunMeta(sb) {
    try {
        const { data } = await sb.from('cron_health_log').select('metadata').eq('cron_name', DAILY_JOB).maybeSingle();
        return data?.metadata && typeof data.metadata === 'object' ? data.metadata : {};
    } catch {
        return {};
    }
}

export async function runDailyMagazineRefresh(sb, { siteUrl, now = new Date() } = {}, deps = {}) {
    const wire = deps.runFeatureWire || runFeatureWire;
    const compile = deps.compileMonthlyMagazineIssue || compileMonthlyMagazineIssue;
    // Catch-up: after a failed stretch the wire reaches back to the last run
    // that read GitHub cleanly (up to a week), so missed features still bank.
    const readMeta = deps.readDailyRunMeta || readDailyRunMeta;
    const meta = await readMeta(sb);
    const sinceDay = featureWireSinceDay({ lastCleanAt: meta?.feature_wire_ok_at || meta?.writer_down_since || meta?.last_success_at || '', now });
    const featureWire = await wire(sb, { now, sinceDay, registry: RELEASE_NOTES, siteUrl });
    const period = currentIssuePeriod();
    // Step 2: retell this month's outlet stories in our own words before the
    // rebuild, so the draft prints our writing, never theirs.
    const desk = deps.runOwnWordsDesk || runOwnWordsDesk;
    let ownWords;
    try {
        ownWords = await desk(sb, { period, limit: 48, startWithinMs: 50_000 });
    } catch (err) {
        ownWords = { period, errors: [`desk: ${String(err?.message || err).slice(0, 160)}`] };
    }
    // Step 3: write this month's Strategy Lab explanations in our own words,
    // from the spots' own figures only, before the rebuild prints them.
    const strategyDesk = deps.runStrategyDesk || runStrategyDesk;
    let strategy;
    try {
        strategy = await strategyDesk(sb, { period });
    } catch (err) {
        strategy = { period, errors: [`desk: ${String(err?.message || err).slice(0, 160)}`] };
    }
    let liveDraft = { issuePeriod: period, rebuilt: false, reason: '' };
    try {
        const { data } = await sb.from('magazine_issues').select('id, status').eq('issue_period', period).limit(1);
        const existing = Array.isArray(data) ? data[0] : null;
        if (existing && existing.status !== 'accumulating') {
            liveDraft.reason = `left alone: ${existing.status}`;
        } else {
            const compiled = await compile(sb, { issuePeriod: period, siteUrl, status: 'accumulating' });
            liveDraft = {
                issuePeriod: period,
                rebuilt: !compiled.editorialLocked,
                status: compiled.issue?.status || null,
                qualityGatePassed: Boolean(compiled.qualityGate?.passed),
                reason: compiled.editorialLocked ? 'left alone: finished by hand' : '',
            };
        }
    } catch (err) {
        liveDraft.reason = `rebuild failed: ${String(err?.message || err).slice(0, 160)}`;
    }
    return { featureWire, ownWords, strategy, liveDraft };
}

export async function releaseMonthlyIssue(sb, { issuePeriod, siteUrl }, deps = {}) {
    const draft = deps.draftMonthlyIssue || draftMonthlyIssue;
    const publish = deps.publishCompiledIssue || publishCompiledIssue;
    const drafted = await draft(sb, { issuePeriod, siteUrl }, deps);
    const alreadyPublished = drafted.issue?.status === 'published';
    const passed = Boolean(drafted.qualityGate?.passed);
    if (alreadyPublished || drafted.editorialLocked || drafted.blockedByQualityGate || !passed) {
        return { ...drafted, published: alreadyPublished, released: false };
    }
    try {
        const out = await publish(sb, { issuePeriod, sendEmail: false, siteUrl, createdBy: null, overrideQualityGate: false });
        return { ...drafted, issue: out.issue || drafted.issue, published: out.issue?.status === 'published', released: true };
    } catch (err) {
        if (err instanceof MagazineQualityGateError) {
            return { ...drafted, qualityGate: err.report || drafted.qualityGate, published: false, released: false };
        }
        throw err;
    }
}

async function publishCompiledIssue(sb, { issuePeriod, sendEmail = false, siteUrl, createdBy = null, overrideQualityGate = false }, deps = {}) {
    let existingRows = [];
    try {
        const { data } = await sb
            .from('magazine_issues')
            .select('*')
            .eq('issue_period', issuePeriod)
            .limit(2);
        existingRows = Array.isArray(data) ? data : [];
    } catch {
        existingRows = [];
    }

    let issue = existingRows[0] || null;
    const wasAlreadyPublished = issue?.status === 'published';
    let manifest;

    if (!issue || !issue.manifest_json) {
        // Nothing compiled yet: compile a private draft first, then gate it.
        const compiled = await compileMonthlyMagazineIssue(sb, {
            issuePeriod,
            siteUrl,
        });
        issue = compiled.issue;
        manifest = compiled.manifest;
    } else {
        manifest = normalizeIssueManifest(issue.manifest_json, issue);
    }

    // A player story goes out only while its permission still stands: a story
    // withdrawn since the compile is taken out of what is published.
    const beforeStories = manifest.playerStories?.length || 0;
    const beforeReaderHand = Boolean(manifest.readerHand);
    manifest = await keepStillGrantedPlayerStories(sb, manifest);
    const printChanged =
        (manifest.playerStories?.length || 0) !== beforeStories || Boolean(manifest.readerHand) !== beforeReaderHand;
    if (wasAlreadyPublished && issue?.id && printChanged) {
        await sb
            .from('magazine_issues')
            .update({ manifest_json: manifest, pdf_url: null, pdf_storage_path: null, updated_at: new Date().toISOString() })
            .eq('id', issue.id);
    }

    // The quality gate (MAG LAW 38): an issue goes public only when it passes,
    // checked again here against what will actually print. An issue that is
    // already live is a refresh and is not re-gated.
    if (!wasAlreadyPublished) {
        const vaultItems = await loadIssueVaultItems(sb, issuePeriod);
        const report = auditMagazineManifest(manifest, { vaultItems, now: new Date() });
        const nextMeta = {
            ...(manifest.meta || {}),
            qualityGate: { ...report, repairs: manifest.meta?.qualityGate?.repairs || [] },
            ...(overrideQualityGate && !report.passed
                ? { qualityGateOverride: { by: createdBy, at: new Date().toISOString(), blocking: report.blocking.length } }
                : {}),
        };
        manifest = { ...manifest, meta: nextMeta };
        if (issue?.id) {
            await sb
                .from('magazine_issues')
                .update({ manifest_json: manifest, updated_at: new Date().toISOString() })
                .eq('id', issue.id);
        }
        if (!report.passed && !overrideQualityGate) {
            throw new MagazineQualityGateError(report);
        }
    }

    const nowIso = new Date().toISOString();
    const publishedAt = issue?.published_at || nowIso;
    // Going public freezes every story's address (magazineStoryPages.mjs): a refresh of a live
    // issue keeps the slugs it has been serving, read from the manifest that was live.
    manifest = withFrozenStorySlugs(manifest, wasAlreadyPublished ? issue?.manifest_json || null : null);

    if (issue?.id) {
        const { data: updatedRows, error: pubErr } = await sb
            .from('magazine_issues')
            .update({
                status: 'published',
                published_at: publishedAt,
                manifest_json: manifest,
                updated_at: nowIso,
            })
            .eq('id', issue.id)
            .select('*')
            .limit(2);
        if (pubErr) throw pubErr;
        if (Array.isArray(updatedRows) && updatedRows[0]) {
            issue = updatedRows[0];
        } else {
            issue = { ...issue, status: 'published', published_at: publishedAt, updated_at: nowIso };
        }
    }

    const slug = String(issue?.slug || manifest.slug || issuePeriod);
    const issueRoute = `/hub/magazine/${encodeURIComponent(slug)}`;

    try {
        const newsstandUrl = new URL('/hub/magazine', siteUrl);
        const publishedIssueUrl = new URL(issueRoute, siteUrl);
        const storyUrls = resolveIssueStories(manifest).map((story) => new URL(storyPath(slug, story.slug), siteUrl).href);
        await submitToIndexNow([newsstandUrl.href, publishedIssueUrl.href, ...storyUrls]);
    } catch {
        /* non-blocking SEO ping */
    }

    // Insert Bell notifications once on initial publication with `_push: 'none'` (in-app bell only, zero mobile push spam)
    if (!wasAlreadyPublished) {
        try {
            let profQuery = sb.from('profiles').select('id, username, is_horse');
            if (typeof profQuery.not === 'function') {
                profQuery = profQuery.not('last_active', 'is', null);
            }
            const { data: profRows } = await profQuery
                .order('last_active', { ascending: false, nullsFirst: false })
                .limit(1200);
            const memberIds = (profRows || [])
                .filter((p) => isMagazineMemberProfile(p) && !SYNTHETIC_USERNAME_RE.test(String(p.username || '')))
                .map((p) => String(p.id))
                .slice(0, 1000);

            // Release-day phone alert (magazineReleasePush.mjs). NOT APPROVED TO
            // SEND: Dan has not approved the first real alert, and the switch
            // MAGAZINE_RELEASE_PUSH is OFF unless exactly "on", so this returns an
            // empty set and every row below stays in-app only (_push: 'none').
            let releasePushIds = new Set();
            try {
                const plan = await (deps.planMagazineReleasePush || planMagazineReleasePush)(sb, { issuePeriod, slug, members: memberIds });
                if (plan?.pushUserIds instanceof Set) releasePushIds = plan.pushUserIds;
            } catch {
                releasePushIds = new Set();
            }
            const releaseText = releasePushText({ issuePeriod, slug });

            for (let i = 0; i < memberIds.length; i += 200) {
                const chunk = memberIds.slice(i, i + 200);
                await sb.from('notifications').insert(
                    chunk.map((uid) => {
                        const pushed = releasePushIds.has(uid);
                        return {
                            user_id: uid,
                            type: 'monthly_magazine_published',
                            title: pushed ? releaseText.title : stripMagazineDashes(`Smarter.Poker Magazine ${magazineIssueLabel(manifest)} Is Live`),
                            message: pushed ? releaseText.body : stripMagazineDashes(manifest.coverHeadline),
                            action_url: issueRoute,
                            link: issueRoute,
                            data: {
                                kind: 'monthly_magazine',
                                issueNumber: manifest.issueNumber,
                                issuePeriod,
                                slug,
                                url: issueRoute,
                                link: issueRoute,
                                action_url: issueRoute,
                                // Claimed once for this issue: no _push, so the database
                                // mirror queues the push behind the dispatcher's gate.
                                ...(pushed ? { release_push_period: issuePeriod } : { _push: 'none' }),
                            },
                            read: false,
                            is_read: false,
                        };
                    })
                );
            }
        } catch {
            /* non-blocking bell notification */
        }
    }

    let emailOutcome = null;
    if (sendEmail) {
        emailOutcome = await dispatchCoverRevealBroadcast(sb, {
            issue,
            manifest,
            siteUrl,
            createdBy,
        });
        if (emailOutcome?.emailCampaignId) {
            issue = { ...issue, email_campaign_id: emailOutcome.emailCampaignId };
        }
    }

    const previewEmail = renderMonthlyMagazineCoverEmail({
        issue,
        manifest,
        siteUrl,
    });

    return {
        issue,
        manifest,
        emailOutcome,
        htmlPreview: previewEmail.html,
    };
}

export default async function handler(req, res) {
  // A planted decoy credential gets the normal 401 and is recorded (src/lib/security/decoyCredentials.mjs).
  if (await refuseIfDecoy(req, res, '/api/news/magazine')) return;
    if (!['GET', 'POST'].includes(req.method)) {
        res.setHeader('Allow', 'GET, POST');
        return res.status(405).json({ success: false, error: 'Method Not Allowed' });
    }

    const queryAction = safeQ(req.query?.action).trim();
    const isActionGet = req.method === 'GET' && Boolean(queryAction);

    if (!(await checkMagazineRateLimit(req, res, req.method === 'POST' || isActionGet ? 'write' : 'read'))) {
        return;
    }

    const sb = await getSupabase(req);
    const siteUrl = String(process.env.NEXT_PUBLIC_SITE_URL || MAGAZINE_SITE_URL).replace(/\/+$/, '');

    try {
        // ── 1. Public / Admin GET (unless GET carries a cron action like `?action=monthly_draft`) ──
        if (req.method === 'GET' && !isActionGet) {
            const wantsReview = ['1', 'true', 'yes'].includes(safeQ(req.query?.includeReview).toLowerCase());
            const auth = wantsReview ? await authorizeAdminOrCron(req, sb) : null;
            if (wantsReview && !auth) {
                return res.status(401).json({ success: false, error: 'Administrator Access Required For Review Issues' });
            }

            const rawQueryPeriod = safeQ(req.query?.issuePeriod).trim();
            if (rawQueryPeriod && !isValidIssuePeriod(rawQueryPeriod)) {
                return res.status(400).json({ success: false, error: 'Invalid Issue Period Format. Expected YYYY-MM.' });
            }

            res.setHeader(
                'Cache-Control',
                wantsReview ? 'private, no-store' : 'public, s-maxage=120, stale-while-revalidate=300'
            );

            // The Live Edition's This Week / Next Week board, rebuilt from the vault on every read.
            if (!wantsReview && ['1', 'true', 'yes'].includes(safeQ(req.query?.board).toLowerCase())) {
                res.setHeader('Cache-Control', 'public, s-maxage=300, stale-while-revalidate=900');
                const board = await loadWeekBoard(sb, { now: new Date() });
                return res.status(200).json({ success: true, board });
            }

            const wantsList = ['1', 'true', 'yes'].includes(safeQ(req.query?.list).toLowerCase());
            const targetIssue = safeQ(req.query?.issue).trim();
            const allowedStatuses = wantsReview ? ['published', 'review', 'accumulating'] : ['published'];

            if (wantsList && !targetIssue) {
                const { data: rows, error } = await sb
                    .from('magazine_issues')
                    .select(ISSUE_SUMMARY_COLUMNS)
                    // in-list: bounded 1 to 3 magazine issue status constants
                    .in('status', allowedStatuses.slice(0, 3))
                    .order('issue_number', { ascending: false })
                    .limit(48);

                if (error) throw error;
                const vaultSummary = wantsReview
                    ? await loadVaultSummary(sb, rawQueryPeriod || currentIssuePeriod())
                    : undefined;

                return res.status(200).json({
                    success: true,
                    issues: Array.isArray(rows) ? rows : [],
                    ...(vaultSummary ? { vaultSummary } : {}),
                });
            }

            let issueQuery = sb
                .from('magazine_issues')
                .select('*')
                // in-list: bounded 1 to 3 magazine issue status constants
                .in('status', allowedStatuses.slice(0, 3));

            const selector = targetIssue || 'latest';
            if (selector === 'latest') {
                issueQuery = issueQuery.order('issue_number', { ascending: false }).limit(1);
            } else if (/^\d+$/.test(selector)) {
                const parsedIssueNum = Number(selector);
                if (!Number.isSafeInteger(parsedIssueNum) || parsedIssueNum < 1 || parsedIssueNum > 100000) {
                    return res.status(404).json({ success: false, error: 'Magazine Issue Not Found' });
                }
                issueQuery = issueQuery.eq('issue_number', parsedIssueNum).limit(1);
            } else if (isValidIssuePeriod(selector)) {
                issueQuery = issueQuery.eq('issue_period', selector).limit(1);
            } else {
                issueQuery = issueQuery.eq('slug', selector.toLowerCase()).limit(1);
            }

            const { data: foundRows, error: findErr } = await issueQuery;
            if (findErr) throw findErr;
            const row = Array.isArray(foundRows) ? foundRows[0] : null;
            if (!row) {
                return res.status(404).json({ success: false, error: 'Magazine Issue Not Found' });
            }

            const manifest = await keepStillGrantedPlayerStories(sb, normalizeIssueManifest(row.manifest_json || {}, row));
            const vaultSummary = wantsReview ? await loadVaultSummary(sb, manifest.issuePeriod) : undefined;

            return res.status(200).json({
                success: true,
                issue: { ...row, manifest_json: manifest },
                manifest,
                ...(vaultSummary ? { vaultSummary } : {}),
            });
        }

        // ── 2. Authorized Admin / Cron Actions (`POST` or `GET ?action=monthly_draft`) ──
        res.setHeader('Cache-Control', 'private, no-store');
        const auth = await authorizeAdminOrCron(req, sb);
        if (!auth) {
            return res.status(401).json({ success: false, error: 'Unauthorized' });
        }

        const body = req.method === 'POST' && req.body && typeof req.body === 'object' ? req.body : {};
        const action = String(body.action || queryAction || '').trim();
        const rawPeriod = String(body.issuePeriod || safeQ(req.query?.issuePeriod) || '').trim();

        if (auth.kind === 'operator_test' && !isAllowedOperatorMagazineAction({ ...body, action })) {
            return res.status(403).json({
                success: false,
                error: 'Operator Test Signature Restricted To Approved Non-Broadcast Magazine Actions',
            });
        }

        if (rawPeriod && !isValidIssuePeriod(rawPeriod)) {
            return res.status(400).json({
                success: false,
                error: 'Invalid Issue Period Format. Expected YYYY-MM.',
            });
        }

        if (action === 'harvest') {
            const period = rawPeriod || currentIssuePeriod();
            const harvestRes = await harvestMonthlyMagazineVault(sb, {
                issuePeriod: period,
                externalBudgetMs: 20_000,
            });
            const vaultSummary = await loadVaultSummary(sb, period);
            return res.status(200).json({
                success: true,
                action: 'harvest',
                issuePeriod: harvestRes.issuePeriod,
                harvestedCount: harvestRes.harvestedCount,
                countsBySection: harvestRes.countsBySection,
                vaultSummary,
            });
        }

        if (action === 'pin_item' || action === 'exclude_item') {
            const targetId = String(body.itemId || body.vaultItemId || body.id || '').trim();
            if (!targetId || !UUID_RE.test(targetId)) {
                return res.status(400).json({ success: false, error: 'Valid Vault Item UUID Is Required' });
            }
            const { data: existingRows, error: readErr } = await sb
                .from('magazine_vault_items')
                .select('id, issue_period, is_pinned, is_excluded')
                .eq('id', targetId)
                .limit(1);
            if (readErr) throw readErr;
            const current = Array.isArray(existingRows) ? existingRows[0] : null;
            if (!current) {
                return res.status(404).json({ success: false, error: 'Vault Item Not Found' });
            }

            const nowStamp = new Date().toISOString();
            if (action === 'pin_item') {
                const nextPinned = typeof body.pinned === 'boolean' ? body.pinned : !current.is_pinned;
                if (nextPinned && current.issue_period) {
                    await sb
                        .from('magazine_vault_items')
                        .update({ is_pinned: false, updated_at: nowStamp })
                        .eq('issue_period', current.issue_period)
                        .neq('id', targetId);
                }
                const { data: updated, error: updErr } = await sb
                    .from('magazine_vault_items')
                    .update({
                        is_pinned: nextPinned,
                        ...(nextPinned ? { is_excluded: false } : {}),
                        updated_at: nowStamp,
                    })
                    .eq('id', targetId)
                    .select('*')
                    .limit(1);
                if (updErr) throw updErr;
                return res.status(200).json({
                    success: true,
                    item: Array.isArray(updated) ? updated[0] : null,
                });
            }

            const nextExcluded = typeof body.excluded === 'boolean' ? body.excluded : !current.is_excluded;
            const { data: updated, error: updErr } = await sb
                .from('magazine_vault_items')
                .update({
                    is_excluded: nextExcluded,
                    ...(nextExcluded ? { is_pinned: false } : {}),
                    updated_at: nowStamp,
                })
                .eq('id', targetId)
                .select('*')
                .limit(1);
            if (updErr) throw updErr;
            return res.status(200).json({
                success: true,
                item: Array.isArray(updated) ? updated[0] : null,
            });
        }

        if (action === 'compile') {
            const period = rawPeriod || currentIssuePeriod();
            if (body.harvestFirst === true) {
                await harvestMonthlyMagazineVault(sb, {
                    issuePeriod: period,
                    externalBudgetMs: 18_000,
                });
            }
            if (body.pinnedVaultItemId) {
                const pinId = String(body.pinnedVaultItemId).trim();
                if (!UUID_RE.test(pinId)) {
                    return res.status(400).json({ success: false, error: 'Valid Pinned Vault Item UUID Is Required' });
                }
                const pinStamp = new Date().toISOString();
                await sb
                    .from('magazine_vault_items')
                    .update({ is_pinned: false, updated_at: pinStamp })
                    .eq('issue_period', period);
                await sb
                    .from('magazine_vault_items')
                    .update({ is_pinned: true, is_excluded: false, updated_at: pinStamp })
                    .eq('id', pinId)
                    .eq('issue_period', period);
            }

            const compiled = await compileMonthlyMagazineIssue(sb, {
                issuePeriod: period,
                coverHeadline: body.coverHeadline || '',
                coverSubheadline: body.coverSubheadline || '',
                editorNote: body.editorNote || '',
                pinnedVaultItemId: body.pinnedVaultItemId || '',
                // Only an admin compile can override an editorial lock, and only on purpose.
                force: body.force === true,
                siteUrl,
            });
            const emailPreview = renderMonthlyMagazineCoverEmail({
                issue: compiled.issue,
                manifest: compiled.manifest,
                siteUrl,
            });
            const vaultSummary = await loadVaultSummary(sb, period);

            return res.status(200).json({
                success: true,
                action: 'compile',
                issue: compiled.issue,
                manifest: compiled.manifest,
                qualityGate: compiled.qualityGate || compiled.manifest?.meta?.qualityGate || null,
                htmlPreview: emailPreview.html,
                subjectPreview: emailPreview.subject,
                vaultSummary,
            });
        }

        if (action === 'publish') {
            const period = rawPeriod || currentIssuePeriod();
            const sendEmail = body.sendEmail === true;
            let published;
            try {
                published = await publishCompiledIssue(sb, {
                    issuePeriod: period,
                    sendEmail,
                    siteUrl,
                    createdBy: auth.userId,
                    overrideQualityGate: isQualityGateOverride(auth, body),
                });
            } catch (gateErr) {
                if (gateErr instanceof MagazineQualityGateError) {
                    return res.status(409).json({
                        success: false,
                        action: 'publish',
                        error: gateErr.message,
                        qualityGate: gateErr.report,
                    });
                }
                throw gateErr;
            }
            return res.status(200).json({
                success: true,
                action: 'publish',
                issue: published.issue,
                manifest: published.manifest,
                emailOutcome: published.emailOutcome,
                emailCampaignId: published.issue?.email_campaign_id || null,
                htmlPreview: published.htmlPreview,
                qualityGate: published.manifest?.meta?.qualityGate || null,
            });
        }

        // Release-day phone alert, DRY RUN ONLY: who would get the alert for an
        // issue and its exact words. Reads only; never claims, never writes a
        // notification, never pushes, whatever the switch says. Administrator
        // or scheduler only (an operator test signature is refused above).
        if (action === 'release_push_dry_run') {
            if (auth.kind !== 'cron' && auth.kind !== 'admin') {
                return res.status(403).json({ success: false, error: 'Scheduler Or Administrator Only' });
            }
            const period = rawPeriod || currentIssuePeriod();
            let profQuery = sb.from('profiles').select('id, username, is_horse');
            if (typeof profQuery.not === 'function') profQuery = profQuery.not('last_active', 'is', null);
            const { data: profRows } = await profQuery.order('last_active', { ascending: false, nullsFirst: false }).limit(1200);
            const members = (profRows || [])
                .filter((p) => isMagazineMemberProfile(p) && !SYNTHETIC_USERNAME_RE.test(String(p.username || '')))
                .slice(0, 1000);
            const dry = await dryRunMagazineReleasePush(sb, { issuePeriod: period, slug: period, members });
            return res.status(200).json({ success: !dry.error, action: 'release_push_dry_run', ...dry, members: members.length });
        }

        // The daily refresh (twice a day): banks the Smarter.Poker features
        // shipped since the last look, then rebuilds this month's in-progress
        // issue as a private `accumulating` draft. It never publishes.
        if (action === 'daily_refresh') {
            if (auth.kind !== 'cron' && auth.kind !== 'admin') {
                return res.status(403).json({ success: false, error: 'Scheduler Or Administrator Only' });
            }
            // Every run is recorded, and a run that did not do its work answers
            // 500, so the missed-update alert (magazineWatchdog) and the
            // dispatcher both see it. A thrown error is recorded the same way.
            const startedMs = Date.now();
            // Reader favorites (2026-12-23): twice a day, read which features
            // readers try (aggregate counts only) and keep them in their own run
            // row, before the rebuild so the draft uses them. Pages read that
            // row and never the analytics provider. A failed read keeps the
            // previous numbers until they age out (readerFavorites.mjs).
            const readerFavorites = await refreshReaderFavorites(sb);
            let refreshed;
            try {
                refreshed = await runDailyMagazineRefresh(sb, { siteUrl });
            } catch (err) {
                await recordMagazineRun(sb, DAILY_JOB, { failure: `threw: ${String(err?.message || err).slice(0, 400)}`, startedMs });
                throw err;
            }
            const failure = dailyRefreshFailure(refreshed);
            const writerError = writerRefusal(refreshed);
            const wireClean = Array.isArray(refreshed?.featureWire?.errors) && refreshed.featureWire.errors.length === 0;
            // The backup writer's work this run: the main account still refuses
            // while the write-ups keep coming, and the record says so.
            const backup = takeBackupWriterUses();
            const writerBackup = backup.uses > 0 ? { uses: backup.uses, main_writer_problem: backup.reason, at: new Date().toISOString() } : null;
            await recordMagazineRun(sb, DAILY_JOB, { failure, writerError, startedMs, meta: { ...(wireClean ? { feature_wire_ok_at: new Date().toISOString() } : {}), writer_backup: writerBackup } });
            return res.status(failure ? 500 : 200).json({ success: !failure, action: 'daily_refresh', ...refreshed, readerFavorites, failure: failure || null, writerWaiting: writerError || null, published: false });
        }

        // The scheduled 1st-of-month release: publishes online only when the
        // quality gate passes, never emails (MAG LAW 38, amended 2026-12-21).
        if (action === 'monthly_release') {
            if (auth.kind !== 'cron' && auth.kind !== 'admin') {
                return res.status(403).json({ success: false, error: 'Scheduler Or Administrator Only' });
            }
            const period = rawPeriod || previousIssuePeriod();
            const startedMs = Date.now();
            let released;
            try {
                released = await releaseMonthlyIssue(sb, { issuePeriod: period, siteUrl });
            } catch (err) {
                await recordMagazineRun(sb, RELEASE_JOB, { failure: `threw: ${String(err?.message || err).slice(0, 400)}`, startedMs });
                throw err;
            }
            // A held issue is an answer, not a crash (200), but it is recorded
            // as a failed release so the owner is paged until it is online.
            await recordMagazineRun(sb, RELEASE_JOB, { failure: monthlyReleaseFailure(released), startedMs });
            return res.status(200).json({
                success: true,
                action: 'monthly_release',
                issuePeriod: period,
                status: released.issue?.status || null,
                editorialLocked: Boolean(released.editorialLocked),
                blockedByQualityGate: Boolean(released.blockedByQualityGate),
                qualityGate: released.qualityGate,
                notifiedAdmins: released.notifiedAdmins,
                published: Boolean(released.published),
                released: Boolean(released.released),
            });
        }

        // The release early warning (Dan, 2026-12-23): in a month's last six
        // days, once a day, the release's own quality gate runs on the month's
        // draft and the admins are belled with what would hold it, while there
        // is time to fix it. Read-only on the issue: it never compiles,
        // publishes, emails or changes the issue's status. A failing draft is
        // an answer (200); only a check that could not run answers 500.
        if (action === 'release_preflight') {
            if (auth.kind !== 'cron' && auth.kind !== 'admin') {
                return res.status(403).json({ success: false, error: 'Scheduler Or Administrator Only' });
            }
            const startedMs = Date.now();
            let checked;
            try {
                checked = await runReleasePreflight(sb, { adminRoles: ADMIN_ROLES });
            } catch (err) {
                await recordMagazineRun(sb, PREFLIGHT_JOB, { failure: `threw: ${String(err?.message || err).slice(0, 400)}`, startedMs });
                throw err;
            }
            return res.status(200).json({ success: true, action: 'release_preflight', ...checked, published: false });
        }

        // The monthly autopilot drafts only. `monthly_publish` is its old name,
        // kept so a scheduler still on the old URL drafts instead of publishing.
        if (action === 'monthly_draft' || action === 'monthly_publish') {
            const period = rawPeriod || previousIssuePeriod();
            const drafted = await draftMonthlyIssue(sb, { issuePeriod: period, siteUrl });
            return res.status(200).json({
                success: true,
                action: 'monthly_draft',
                issuePeriod: period,
                status: drafted.issue?.status || null,
                editorialLocked: Boolean(drafted.editorialLocked),
                blockedByQualityGate: Boolean(drafted.blockedByQualityGate),
                qualityGate: drafted.qualityGate,
                notifiedAdmins: drafted.notifiedAdmins,
                published: false,
            });
        }

        if (action === 'test_email' || action === 'test') {
            const period = rawPeriod || currentIssuePeriod();
            const rawTargetEmail = String(body.testEmail || safeQ(req.query?.testEmail) || '').trim();
            const targetEmail = rawTargetEmail ? normalizeExplicitTestEmail(rawTargetEmail) : null;
            if (rawTargetEmail && !targetEmail) {
                return res.status(400).json({ success: false, error: 'Enter A Valid Test Email Address' });
            }

            let issueRow = null;
            let manifest = null;
            try {
                const { data: issueRows } = await sb
                    .from('magazine_issues')
                    .select('*')
                    .eq('issue_period', period)
                    .limit(1);
                issueRow = Array.isArray(issueRows) ? issueRows[0] : null;
            } catch {
                issueRow = null;
            }

            if (issueRow?.manifest_json) {
                manifest = normalizeIssueManifest(issueRow.manifest_json, issueRow);
            } else {
                let vaultItems = [];
                try {
                    const { data } = await sb
                        .from('magazine_vault_items')
                        .select('*')
                        .eq('issue_period', period)
                        .limit(500);
                    vaultItems = Array.isArray(data) ? data : [];
                } catch {
                    vaultItems = [];
                }
                manifest = buildMagazineManifestFromVault({
                    issueNumber: Number(issueRow?.issue_number || 1),
                    volumeNumber: Number(issueRow?.volume_number || 1),
                    issuePeriod: period,
                    vaultItems: printableVaultItems(vaultItems),
                    overrides: {
                        coverHeadline: body.coverHeadline || '',
                        coverSubheadline: body.coverSubheadline || '',
                        editorNote: body.editorNote || '',
                        siteUrl,
                    },
                });
            }

            const unsubToken = targetEmail ? makeUnsubscribeToken(targetEmail) : 'preview';
            const unsubscribeUrl = `${siteUrl}/api/news/subscribe?unsubscribe=${encodeURIComponent(unsubToken)}`;
            const preferencesUrl = `${siteUrl}/hub/email-preferences?token=${encodeURIComponent(unsubToken)}`;

            const rendered = renderMonthlyMagazineCoverEmail({
                issue: issueRow || { issue_period: period },
                manifest,
                siteUrl,
                postalAddress: MAGAZINE_POSTAL_ADDRESS,
                unsubscribeUrl,
                preferencesUrl,
            });
            const testSubject = `[TEST] ${rendered.subject}`.slice(0, 198);

            if (!targetEmail) {
                return res.status(200).json({
                    success: true,
                    testOnly: true,
                    previewOnly: true,
                    subject: testSubject,
                    htmlPreview: rendered.html,
                    textPreview: rendered.text,
                });
            }

            if (!resendApiKey()) {
                return res.status(503).json({
                    success: false,
                    error: 'Email Provider Is Not Configured',
                    htmlPreview: rendered.html,
                });
            }

            const sendRes = await sendSingleDigestEmail({
                to: [targetEmail],
                from: resendFrom(process.env.NEWS_DIGEST_FROM || DEFAULT_MAGAZINE_FROM),
                subject: testSubject,
                html: rendered.html,
                text: rendered.text,
                headers: {
                    'List-Unsubscribe': `<${unsubscribeUrl}>`,
                    'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
                },
            });

            if (!sendRes?.ok) {
                return res.status(502).json({
                    success: false,
                    error: sendRes?.error || 'Unable To Send Test Cover-Reveal Email',
                    htmlPreview: rendered.html,
                });
            }

            return res.status(200).json({
                success: true,
                testOnly: true,
                targetEmail,
                from: resendFrom(process.env.NEWS_DIGEST_FROM || DEFAULT_MAGAZINE_FROM),
                subject: testSubject,
                htmlPreview: rendered.html,
                textPreview: rendered.text,
            });
        }

        return res.status(400).json({
            success: false,
            error: 'Unsupported Action. Expected harvest, compile, publish, monthly_draft, pin_item, exclude_item, Or test_email.',
        });
    } catch (error) {
        try {
            reportApiError(error, req);
        } catch {
            /* ignore */
        }
        return res.status(500).json({
            success: false,
            error: 'Magazine API Operation Failed',
        });
    }
}
