/**
 * Feature Wire: the automatic "New On Smarter.Poker" desk (Dan, 2026-12-21:
 * "UPGRADES AND ADD ON'S ANYWHERE ON SMARTER.POKER, NEW FEATURES, WRITE UPS
 * ABOUT FEATURES ... 100% AUTOMATICALLY CREATED AND UPDATED").
 *
 * Twice a day the magazine's daily refresh reads the pull requests merged
 * since the last look in every Smarter.Poker repository, asks the writer to
 * keep only the changes a player would notice, and banks each one in the
 * month's vault as a release note with its own feature write-up:
 *
 *   magazine_vault_items
 *     section      'platform_highlight'
 *     source_type  'release_note'
 *     source_id    'rn-<repo>-<lowest PR number>'
 *     headline     Title Case title, under 60 characters
 *     deck         20 to 40 word summary (what a player can now do)
 *     body_text    the feature write-up, 60 to 220 words
 *     metadata_json { kind, area, path, shippedOn, prs: [{ repo, number }] }
 *
 * The magazine's "New On Smarter.Poker" pages, the live edition and its This
 * Week board read these rows beside the hand-kept RELEASE_NOTES registry.
 *
 * Every note is checked here before it is banked, so the writer can never put
 * a dash, a currency sign, an emoji, a made-up pull request or an outside link
 * into the magazine. A note that fails any check is dropped, never repaired by
 * guesswork. Nothing here publishes, emails or posts anywhere.
 */
import { stripMagazineDashes } from './magazineSchema.mjs';

export const RELEASE_NOTE_SOURCE_TYPE = 'release_note';
export const RELEASE_NOTE_SECTION = 'platform_highlight';

/** The repositories that ship what players see on smarter.poker. */
export const FEATURE_WIRE_REPOS = Object.freeze([
    Object.freeze({ owner: 'Smarter-Poker', repo: 'Smarter-Poker-World-Hub', key: 'smarter-poker-world-hub' }),
    // Club Arena moved to the Smarter-Software-PIQ organisation. GitHub's search
    // does not follow a moved repository (it answers 422), so the run also
    // resolves each name first (resolveRepository) and heals a future move.
    Object.freeze({ owner: 'Smarter-Software-PIQ', repo: 'Smarter-Poker-Club-Arena', key: 'smarter-poker-club-arena' }),
]);

export const RELEASE_NOTE_AREAS = Object.freeze([
    'World Hub',
    'Club Arena',
    'Club Commander',
    'Training',
    'Poker Academy',
    'Tools',
    'Social',
    'Messenger',
    'Poker Near Me',
    'Diamond Store',
    'VIP',
    'Trivia',
    'Magazine',
    'Smarter.Poker',
]);

/**
 * Where a player finds each area. A note's path must be one of these or a
 * player page its own pull requests changed (2026-12-22 write-up check).
 */
export const AREA_HOME_ROUTES = Object.freeze({
    'World Hub': '/hub',
    'Club Arena': '/hub/club-arena',
    'Club Commander': '/hub/commander',
    Training: '/hub/training',
    'Poker Academy': '/hub/poker-academy',
    Tools: '/hub/poker-tools',
    Social: '/hub/social-media',
    Messenger: '/hub/messenger',
    'Poker Near Me': '/hub/poker-near-me/lobby',
    'Diamond Store': '/hub/diamond-store',
    VIP: '/hub/vip-membership',
    Trivia: '/hub/trivia',
    Magazine: '/hub/magazine',
    'Smarter.Poker': '/hub',
});

// Player-route checks live in a browser-safe module (magazinePlayerRoutes.mjs).
export { isInternalPath } from './magazinePlayerRoutes.mjs';
import { isInternalPath } from './magazinePlayerRoutes.mjs';

const NON_UI_FILE_RE = /(?:^|\/)(?:__tests__|tests?|e2e|docs|scripts|supabase|migrations|\.github|api|server)\/|\.(?:test|spec)\.[a-z]+$|\.(?:md|sql|ya?ml|lock|py|sh|txt)$/i;
const INTERNAL_FILE_RE = /(?:^|\/)(?:admin|horses?|godmode|god-mode|reliability|ops|internal)(?:\/|\.|-)/i;
const UI_FILE_RE = /\.(?:jsx?|tsx?|mjs|css|scss|vue|svelte|html)$/i;

/**
 * What a pull request changed that a player could see: whether it touched any
 * player-facing interface file, and the player pages (World Hub routes) it
 * changed. A change to tests, docs, APIs, jobs, admin or simulated-player
 * screens touches nothing a player sees. Pure.
 */
export function playerSurfaces(files = [], repoKey = '') {
    const routes = new Set();
    let touchesUi = false;
    const worldHub = /world-hub/i.test(str(repoKey));
    for (const raw of Array.isArray(files) ? files : []) {
        const f = str(raw);
        if (!f || NON_UI_FILE_RE.test(f) || INTERNAL_FILE_RE.test(f) || !UI_FILE_RE.test(f)) continue;
        if (worldHub) {
            const page = /^pages\/(.+)\.(?:jsx?|tsx?)$/.exec(f);
            if (page && !/^_|(?:^|\/)_/.test(page[1])) {
                touchesUi = true;
                const route = `/${page[1]}`.replace(/\/index$/, '') || '/';
                if (!route.includes('[') && !isInternalPath(route)) routes.add(route);
                continue;
            }
            if (/^(?:src\/(?:components|styles|pages|features)|styles|public\/images)\//.test(f)) touchesUi = true;
        } else if (/^src\//.test(f) || /^(?:app|components|pages|public)\//.test(f)) {
            touchesUi = true;
        }
    }
    return { touchesUi, routes: [...routes] };
}

/** The files one pull request changed, or null when GitHub could not say. */
export async function fetchPullRequestFiles({ owner, repo, number, token = '', fetchImpl = fetch, errors = null } = {}) {
    try {
        const res = await fetchImpl(`https://api.github.com/repos/${owner}/${repo}/pulls/${Number(number)}/files?per_page=100`, {
            headers: {
                Accept: 'application/vnd.github+json',
                'X-GitHub-Api-Version': '2022-11-28',
                'User-Agent': 'smarter-poker-magazine-feature-wire',
                ...(token ? { Authorization: `Bearer ${token}` } : {}),
            },
            signal: AbortSignal.timeout(12_000),
        });
        if (isGithubRateLimited(res)) return RATE_LIMITED;
        if (!res || !res.ok) throw new Error(`http ${res?.status || 'no answer'}`);
        const json = await res.json();
        return (Array.isArray(json) ? json : []).map((f) => str(f?.filename)).filter(Boolean);
    } catch (err) {
        if (Array.isArray(errors)) errors.push(`github ${owner}/${repo}#${number} files: ${str(err?.message || err)}`.slice(0, 160));
        return null;
    }
}

/** Returned by fetchPullRequestFiles when GitHub says to slow down. */
export const RATE_LIMITED = Object.freeze({ rateLimited: true });

/**
 * True when GitHub refused for its rate limit (429, or 403 with no requests
 * left). The wire reads without a token, so a busy day can use up the hourly
 * allowance; the pull requests not read wait for the next run instead of
 * failing this one.
 */
export function isGithubRateLimited(res) {
    if (!res) return false;
    if (res.status === 429) return true;
    if (res.status !== 403) return false;
    const remaining = typeof res.headers?.get === 'function' ? res.headers.get('x-ratelimit-remaining') : null;
    return remaining === '0';
}

/**
 * The first day the wire reads from. Normally two days back; after a failed
 * stretch it reaches back to the day before the last run that read every
 * repository cleanly, up to `maxDays`, so a missed run's features are caught
 * up by the next good one. A feature already banked is never written twice.
 */
export function featureWireSinceDay({ lastCleanAt = '', now = new Date(), minDays = 2, maxDays = 7 } = {}) {
    const nowMs = now instanceof Date ? now.getTime() : Date.parse(now);
    const day = (ms) => new Date(ms).toISOString().slice(0, 10);
    const floorMs = nowMs - maxDays * 86_400_000;
    const normalMs = nowMs - minDays * 86_400_000;
    const cleanMs = Date.parse(str(lastCleanAt));
    if (!Number.isFinite(cleanMs)) return day(normalMs);
    const fromClean = cleanMs - 86_400_000;
    return day(Math.max(floorMs, Math.min(normalMs, fromClean)));
}

/**
 * True when the page answers on the live site (2xx, or a redirect such as a
 * sign-in step). A missing (404) or broken page is not announced.
 */
export async function routeIsLive(url, { fetchImpl = fetch } = {}) {
    try {
        const res = await fetchImpl(url, {
            method: 'GET',
            redirect: 'manual',
            headers: { 'User-Agent': 'smarter-poker-magazine-feature-wire' },
            signal: AbortSignal.timeout(12_000),
        });
        const status = Number(res?.status || 0);
        return status >= 200 && status < 400;
    } catch {
        return false;
    }
}

/** Writer model: the same model the site's translate route already uses. */
export const FEATURE_WIRE_MODEL = 'claude-haiku-4-5-20251001';

/**
 * Used only when the main writer turns work away. On the first live runs
 * (2026-12-24) grok-4.7 ran every desk out of time, and this model with no
 * reasoning step kept to the time and not to the lengths asked for. A short
 * step on one or two pieces a call does both.
 */
export const BACKUP_WRITER_MODEL = 'grok-4.3';

const MAX_PRS_PER_RUN = 80;
const MAX_BODY_CHARS = 700;

/** Titles that never describe something a player sees. */
const NON_PLAYER_TITLE_RE =
    /^\s*(?:revert\b|fix\b|hotfix\b|chore|ci|build|test|tests|docs?|refactor|deps?|bump|lint|style|security|infra|ops|audit|migration|monitoring|alerts?|wip)\b|^\s*\w+\((?:ops|ci|tests?|security|infra|rate-limits|funnel|acquisition|email|probes?|signup-health|admin|horses?|alerts?|deps?)[,)]|\b(?:law test|ci gate|workflow|dependabot|lockfile|readme|changelog|runbook|checkpoint|handoff|service role|rls\b|rate limit|rate-limits|cron|dispatcher|sentinel|tripwire|canary|probe|telemetry|horses?\b|stable admin|root cause|hardening)\b/i;

/** Accounts whose pull requests are dependency bumps, never features. */
const DEPENDENCY_BOT_RE = /^(?:dependabot|renovate)(?:\[bot\])?$/i;

const str = (v) => (v == null ? '' : String(v));
const EMOJI_RE = /[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/u;
const PATH_RE = /^\/[a-z0-9][a-z0-9\-/[\]_.]*$/i;

function wordCount(text) {
    return str(text).trim().split(/\s+/).filter(Boolean).length;
}

/** UTC calendar day (YYYY-MM-DD) of an ISO time, or ''. */
export function utcDay(iso) {
    const m = /^(\d{4}-\d{2}-\d{2})/.exec(str(iso));
    return m ? m[1] : '';
}

export function prKey(repoKey, number) {
    return `${str(repoKey).toLowerCase()}#${Number(number) || 0}`;
}

/**
 * Keeps only merged pull requests that could be player-facing: merged, not a
 * dependency bump, not a fix or revert and not obviously internal by title.
 */
export function prefilterPullRequests(prs = []) {
    return (Array.isArray(prs) ? prs : []).filter((pr) => {
        if (!pr || !pr.number || !pr.mergedAt) return false;
        if (DEPENDENCY_BOT_RE.test(str(pr.author))) return false;
        if (NON_PLAYER_TITLE_RE.test(str(pr.title))) return false;
        return true;
    });
}

/**
 * The repository's current owner and name. GitHub answers a moved repository's
 * old address with a redirect, which fetch follows, so `full_name` is where it
 * lives now. Search does not follow moves (it answers 422), which is how the
 * first scheduled run lost Club Arena on 2026-12-22. Any failure keeps the
 * configured name, so this can only ever help.
 */
export async function resolveRepository({ owner, repo, token = '', fetchImpl = fetch } = {}) {
    try {
        const res = await fetchImpl(`https://api.github.com/repos/${owner}/${repo}`, {
            headers: {
                Accept: 'application/vnd.github+json',
                'X-GitHub-Api-Version': '2022-11-28',
                'User-Agent': 'smarter-poker-magazine-feature-wire',
                ...(token ? { Authorization: `Bearer ${token}` } : {}),
            },
            signal: AbortSignal.timeout(12_000),
        });
        if (!res || !res.ok) return { owner, repo, moved: false };
        const json = await res.json();
        const [o, r] = str(json?.full_name).split('/');
        if (!o || !r || !/^[A-Za-z0-9_.-]+$/.test(o) || !/^[A-Za-z0-9_.-]+$/.test(r)) return { owner, repo, moved: false };
        const moved = o.toLowerCase() !== str(owner).toLowerCase() || r.toLowerCase() !== str(repo).toLowerCase();
        return { owner: o, repo: r, moved };
    } catch {
        return { owner, repo, moved: false };
    }
}

/**
 * Reads the pull requests merged on or after `sinceDay` (YYYY-MM-DD) in one
 * repository through GitHub's search API. Returns [] on any failure.
 */
export async function fetchMergedPullRequests({ owner, repo, key, sinceDay, token = '', fetchImpl = fetch, maxPages = 3, errors = null } = {}) {
    // A GitHub failure is reported in `errors` (the run's summary), never
    // swallowed: a broken token used to read as "nothing shipped" for ever.
    const fail = (why) => { if (Array.isArray(errors)) errors.push(`github ${owner}/${repo}: ${why}`.slice(0, 160)); };
    if (!owner || !repo || !/^\d{4}-\d{2}-\d{2}$/.test(str(sinceDay)) || typeof fetchImpl !== 'function') return [];
    const out = [];
    for (let page = 1; page <= maxPages; page += 1) {
        const q = encodeURIComponent(`repo:${owner}/${repo} is:pr is:merged merged:>=${sinceDay}`);
        const url = `https://api.github.com/search/issues?q=${q}&sort=updated&order=desc&per_page=100&page=${page}`;
        let res;
        try {
            res = await fetchImpl(url, {
                headers: {
                    Accept: 'application/vnd.github+json',
                    'X-GitHub-Api-Version': '2022-11-28',
                    'User-Agent': 'smarter-poker-magazine-feature-wire',
                    ...(token ? { Authorization: `Bearer ${token}` } : {}),
                },
                signal: AbortSignal.timeout(12_000),
            });
        } catch (err) {
            fail(String(err?.message || err || 'request failed'));
            break;
        }
        if (!res || !res.ok) {
            fail(res?.status === 422 ? 'http 422 (GitHub cannot search it: moved, renamed or private)' : `http ${res?.status || 'no answer'}`);
            break;
        }
        let json;
        try {
            json = await res.json();
        } catch {
            fail('unreadable answer');
            break;
        }
        const items = Array.isArray(json?.items) ? json.items : [];
        for (const it of items) {
            const mergedAt = it?.pull_request?.merged_at || '';
            if (!mergedAt) continue;
            out.push({
                repo: key,
                number: Number(it.number) || 0,
                title: str(it.title).slice(0, 300),
                body: str(it.body).replace(/<!--[\s\S]*?-->/g, '').slice(0, MAX_BODY_CHARS),
                mergedAt,
                author: str(it?.user?.login),
                labels: (Array.isArray(it.labels) ? it.labels : []).map((l) => str(l?.name)).filter(Boolean),
            });
        }
        if (items.length < 100) break;
    }
    return out;
}

export function buildFeatureWirePrompt(prs = []) {
    const system = [
        'You are the product desk of Smarter.Poker Magazine. You turn merged pull requests into release notes for poker players.',
        'Keep ONLY changes a player would notice and care about: new features, pages, modes and tools, or meaningful improvements to existing ones.',
        'Leave out security hardening, refactors, CI, tests, migrations, internal admin and operations tooling, monitoring, restorative bug fixes, financial operations, simulated players, and anything naming a specific player.',
        'Write only what a player sees and does. Never say how it works behind the scenes: no servers, caches, routes, search engine tags, databases, providers, limits checks, fraud or abuse checks, staff tools or reports. A change that is only that is left out.',
        'Several pull requests that ship one feature become ONE note citing all of them.',
        'Write for readers, in plain English and in your own words, never pasted PR text. Describe only what the pull request text says shipped. Never invent numbers, prices, dates or features.',
        'Rules for every note: title in Title Case under 60 characters; summary of 20 to 40 words saying what a player can now do; writeup of 60 to 180 words, a short feature article explaining what it is, where to find it and why it helps a player;',
        'no em dashes, no en dashes, no hyphens used as dashes, no emoji, no currency symbols (Club Arena uses Chips), no links.',
        `area is exactly one of: ${RELEASE_NOTE_AREAS.join(', ')}.`,
        'path is the in-app route where a player finds it: one of the player pages listed with its pull requests ("pages"), or the home route of its area (' + Object.entries(AREA_HOME_ROUTES).map(([a, r]) => `${a} ${r}`).join(', ') + '). Never an admin, operator or test page. If you cannot tell where a player finds it, leave the note out.',
        'Answer with JSON only, no prose: {"notes":[{"title":"","summary":"","writeup":"","area":"","path":"","prs":[{"repo":"","number":0}]}]}. Return {"notes":[]} when nothing qualifies.',
    ].join(' ');
    const lines = prs.map((pr) =>
        JSON.stringify({
            repo: pr.repo,
            number: pr.number,
            merged: utcDay(pr.mergedAt),
            title: pr.title,
            labels: pr.labels,
            pages: Array.isArray(pr.routes) ? pr.routes : [],
            body: pr.body,
        })
    );
    return { system, user: `Merged pull requests, one per line:\n${lines.join('\n')}` };
}

/** Parses the writer's answer into a raw notes array, or []. */
export function parseWriterJson(text) {
    const raw = str(text).trim();
    const start = raw.indexOf('{');
    const end = raw.lastIndexOf('}');
    if (start < 0 || end <= start) return [];
    try {
        const json = JSON.parse(raw.slice(start, end + 1));
        return Array.isArray(json?.notes) ? json.notes : [];
    } catch {
        return [];
    }
}

function hasForbiddenMarks(text) {
    const t = str(text);
    return /[\u2012-\u2015\u2212]/.test(t) || /\s-\s/.test(t) || /--/.test(t) || /\$/.test(t) || EMOJI_RE.test(t) || /https?:\/\//i.test(t);
}

/**
 * Words for how a feature is built or run, not for what a player does. On
 * 2026-12-25 banked notes told readers of a phone check that "caches the
 * verdict per SHA-256 phone hash" and lets lookup errors through, of JSON-LD,
 * and of a staff funnel: none of it helps a player, and some helps an abuser.
 */
const BEHIND_THE_SCENES = /\b(?:sha-?\d+|hash(?:e[sd])?|json(?:-ld)?|open graph|meta descriptions?|canonical|sitemaps?|structured data|cach(?:e|es|ed|ing)|fails? open|twilio|voip|lookup|apis?|endpoints?|slugs?|cron|database|migrations?|config(?:uration)?|funnel|escrow|staff|admins?|retry|retries|servers?|https?|pull requests?|fraud|guardrails?)\b|[a-z]_[a-z]/i;

/** The first behind-the-scenes word in a note, or ''. Pure. */
export function behindTheScenes(note) {
    return str([note?.title, note?.summary, note?.writeup].map(str).join('\n').match(BEHIND_THE_SCENES)?.[0]);
}

/**
 * Checks one writer note against the release note rules. Returns the clean
 * note, or null when any rule fails. `allowed` maps prKey -> pull request.
 */
export function validateReleaseNote(note, allowed) {
    if (!note || typeof note !== 'object' || !(allowed instanceof Map)) return null;
    const title = stripMagazineDashes(str(note.title)).replace(/\s+/g, ' ').trim();
    const summary = stripMagazineDashes(str(note.summary)).replace(/\s+/g, ' ').trim();
    const writeup = stripMagazineDashes(str(note.writeup)).replace(/[ \t]+/g, ' ').trim();
    const area = str(note.area).trim();
    const path = str(note.path).trim();
    if (title.length < 8 || title.length > 60) return null;
    if (!/^[A-Z0-9]/.test(title)) return null;
    const sw = wordCount(summary);
    if (sw < 18 || sw > 44) return null;
    const ww = wordCount(writeup);
    if (ww < 50 || ww > 230) return null;
    if (!RELEASE_NOTE_AREAS.includes(area)) return null;
    if (!PATH_RE.test(path) || path.length > 120 || path.includes('//')) return null;
    if ([note.title, note.summary, note.writeup].some(hasForbiddenMarks)) return null;
    if (behindTheScenes(note)) return null;
    const prs = [];
    const seen = new Set();
    for (const p of Array.isArray(note.prs) ? note.prs : []) {
        const k = prKey(p?.repo, p?.number);
        if (!allowed.has(k) || seen.has(k)) return null;
        seen.add(k);
        prs.push({ repo: allowed.get(k).repo, number: allowed.get(k).number });
    }
    if (!prs.length) return null;
    const shippedOn = prs
        .map((p) => utcDay(allowed.get(prKey(p.repo, p.number)).mergedAt))
        .sort()
        .pop();
    if (!shippedOn) return null;
    const lowest = prs.slice().sort((a, b) => a.number - b.number)[0];
    return {
        id: `rn-${lowest.repo}-${lowest.number}`,
        title,
        summary,
        writeup,
        area,
        path,
        shippedOn,
        prs,
    };
}

/** A banked vault row for one validated note. */
export function releaseNoteVaultRow(note, siteUrl = 'https://smarter.poker') {
    const origin = str(siteUrl).replace(/\/+$/, '') || 'https://smarter.poker';
    return {
        issue_period: note.shippedOn.slice(0, 7),
        section: RELEASE_NOTE_SECTION,
        source_type: RELEASE_NOTE_SOURCE_TYPE,
        source_id: note.id,
        headline: note.title,
        deck: note.summary,
        body_text: note.writeup,
        canonical_url: `${origin}${note.path}`,
        editorial_score: 88,
        is_pinned: false,
        is_excluded: false,
        metadata_json: {
            kind: RELEASE_NOTE_SOURCE_TYPE,
            area: note.area,
            path: note.path,
            shippedOn: note.shippedOn,
            prs: note.prs,
            byline: 'Smarter.Poker Product Desk',
            writer: 'feature_wire',
        },
    };
}

/**
 * Turns banked release-note vault rows back into RELEASE_NOTES-shaped
 * entries ({ id, shippedOn, area, title, summary, path, prs, writeup }).
 */
export function releaseNotesFromVault(vaultItems = []) {
    return (Array.isArray(vaultItems) ? vaultItems : [])
        .filter((it) => it && it.source_type === RELEASE_NOTE_SOURCE_TYPE && !it.is_excluded)
        .map((it) => {
            const m = it.metadata_json && typeof it.metadata_json === 'object' ? it.metadata_json : {};
            return {
                id: str(it.source_id),
                shippedOn: str(m.shippedOn),
                area: str(m.area) || 'Smarter.Poker',
                title: str(it.headline),
                summary: str(it.deck),
                writeup: str(it.body_text),
                path: str(m.path) || '/hub',
                prs: Array.isArray(m.prs) ? m.prs : [],
            };
        })
        // A note banked before this rule, that explains the machinery, never prints.
        .filter((n) => n.id && n.shippedOn && n.title && n.prs.length > 0 && !behindTheScenes(n));
}

/**
 * Merges the hand-kept registry with the banked notes. A banked note that
 * cites a pull request the registry already cites is dropped, so a feature
 * never prints twice.
 */
export function mergeReleaseNotes(registry = [], banked = []) {
    const cited = new Set();
    for (const n of registry || []) for (const p of n?.prs || []) cited.add(prKey(p.repo, p.number));
    const out = [...(registry || [])];
    for (const n of banked || []) {
        if ((n.prs || []).some((p) => cited.has(prKey(p.repo, p.number)))) continue;
        for (const p of n.prs) cited.add(prKey(p.repo, p.number));
        out.push(n);
    }
    return out;
}

/**
 * Why the writer refused, in words the run record can show: the status plus
 * the provider's own error type and message (for example a spend limit or a
 * retired model). The first run on 2026-12-22 recorded only "answered 400",
 * which could not say whether the cause was ours or the account's. The text is
 * trimmed and never carries the request or the key.
 */
export async function writerFailureText(res) {
    const status = res ? res.status : 0;
    let detail = '';
    try {
        const body = res && typeof res.text === 'function' ? await res.text() : '';
        let json = null;
        try { json = JSON.parse(body); } catch { json = null; }
        const type = str(json?.error?.type);
        const message = str(json?.error?.message || (json ? '' : body));
        detail = [type, message].filter(Boolean).join(': ').replace(/(?:sk|xai)-[A-Za-z0-9_-]+/g, '[key]').replace(/\s+/g, ' ').trim().slice(0, 140);
    } catch {
        detail = '';
    }
    return `feature wire writer answered ${status}${detail ? ` (${detail})` : ''}`;
}

/** The backup writer's key: an account the site already uses (xAI). */
export function backupWriterKey(env = process.env) {
    return str(env?.XAI_API_KEY).trim();
}

/** A desk may run when either writer has a key. Pure. */
export function hasWriterKey(apiKey, env = process.env) {
    return Boolean(str(apiKey).trim() || backupWriterKey(env));
}

// Work the backup carried in this run, so the run's record says the main
// account still refuses while the magazine keeps getting its write-ups.
let backupUses = { uses: 0, reason: '' };
function noteBackupWriterUse(reason) {
    backupUses = { uses: backupUses.uses + 1, reason: str(reason).replace(/(?:sk|xai)-[A-Za-z0-9_-]+/g, '[key]').slice(0, 200) };
}
/** Returns the backup writer's work since the last call, and starts the count again. */
export function takeBackupWriterUses() {
    const out = backupUses;
    backupUses = { uses: 0, reason: '' };
    return out;
}

/**
 * One writer for every magazine desk. When the main writer turns the work away
 * (no credit, a refused key, an overload), the backup writer gets the same
 * rules and the same text, and its answer passes the same checks. Until
 * 2026-12-24 one empty account stopped every write-up for two days. A timeout
 * is not retried here, so a slow provider cannot use up the run's time.
 */
export async function callWriter({ system, user, apiKey, fetchImpl, backupKey = backupWriterKey() }) {
    // No main key at all: the backup carries the work instead of every desk stopping.
    if (!str(apiKey).trim() && backupKey) {
        const text = await callBackupWriter({ system, user, apiKey: backupKey, fetchImpl });
        noteBackupWriterUse('main writer key missing');
        return text;
    }
    try {
        return await callMainWriter({ system, user, apiKey, fetchImpl });
    } catch (err) {
        if (!backupKey || !/writer answered \d/.test(str(err?.message))) throw err;
        try {
            const text = await callBackupWriter({ system, user, apiKey: backupKey, fetchImpl });
            console.warn('[featureWire] backup writer used:', err.message);
            noteBackupWriterUse(err.message);
            return text;
        } catch (backupErr) {
            // The main writer's reason comes first: it names what to fix.
            throw new Error(`${err.message}; backup: ${str(backupErr?.message || backupErr).slice(0, 80)}`);
        }
    }
}

/** The second provider, an account the site already uses. */
async function callBackupWriter({ system, user, apiKey, fetchImpl }) {
    const res = await fetchImpl('https://api.x.ai/v1/chat/completions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
        signal: AbortSignal.timeout(60_000),
        body: JSON.stringify({
            model: BACKUP_WRITER_MODEL,
            max_tokens: 8000,
            temperature: 0.2,
            reasoning_effort: 'low',
            messages: [{ role: 'system', content: system }, { role: 'user', content: user }],
        }),
    });
    if (!res || !res.ok) throw new Error(await writerFailureText(res));
    const text = str((await res.json())?.choices?.[0]?.message?.content);
    if (!text) throw new Error('feature wire writer returned no text');
    return text;
}

async function callMainWriter({ system, user, apiKey, fetchImpl }) {
    const res = await fetchImpl('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-api-key': apiKey, 'anthropic-version': '2023-06-01' },
        signal: AbortSignal.timeout(60_000),
        body: JSON.stringify({
            model: FEATURE_WIRE_MODEL,
            max_tokens: 6000,
            temperature: 0.2,
            system,
            messages: [{ role: 'user', content: user }],
        }),
    });
    if (!res || !res.ok) {
        throw new Error(await writerFailureText(res));
    }
    const json = await res.json();
    return (json?.content || [])
        .filter((b) => b?.type === 'text')
        .map((b) => b.text)
        .join('');
}

/**
 * The daily run. Reads merged pull requests since `sinceDay` (default: two
 * days ago), skips any already cited by the registry or a banked note, writes
 * and validates the notes and banks them. Returns a summary; never throws for
 * a provider failure (it reports it instead).
 */
export async function runFeatureWire(
    sb,
    {
        now = new Date(),
        sinceDay = '',
        registry = [],
        repos = FEATURE_WIRE_REPOS,
        token = process.env.GH_PAT || process.env.GH_TOKEN || process.env.GITHUB_TOKEN || '',
        apiKey = process.env.ANTHROPIC_API_KEY || '',
        siteUrl = 'https://smarter.poker',
        fetchImpl = fetch,
        upsert = null,
        liveCheck = null,
    } = {}
) {
    let since = /^\d{4}-\d{2}-\d{2}$/.test(sinceDay)
        ? sinceDay
        : new Date(now.getTime() - 2 * 86_400_000).toISOString().slice(0, 10);
    const summary = { since, fetched: 0, candidates: 0, unseen: 0, deferred: 0, written: 0, banked: 0, dropped: 0, offPage: 0, notLive: 0, moved: [], errors: [] };

    // What is told already. A banked note that explains the machinery never
    // prints, so its feature is told again: the look back reaches it, for as
    // long as the week the wire ever looks back.
    const cited = new Set();
    for (const n of registry || []) for (const p of n?.prs || []) cited.add(prKey(p.repo, p.number));
    try {
        const periods = [...new Set([since.slice(0, 7), now.toISOString().slice(0, 7)])];
        const { data } = await sb
            .from('magazine_vault_items')
            .select('source_id, headline, deck, body_text, metadata_json')
            .eq('source_type', RELEASE_NOTE_SOURCE_TYPE)
            // in-list: at most two issue periods
            .in('issue_period', periods.slice(0, 2))
            .limit(500);
        const weekAgo = new Date(now.getTime() - 7 * 86_400_000).toISOString().slice(0, 10);
        for (const row of data || []) {
            const shipped = str(row?.metadata_json?.shippedOn);
            if (shipped >= weekAgo && behindTheScenes({ title: row?.headline, summary: row?.deck, writeup: row?.body_text })) {
                if (shipped < since) since = shipped;
                continue;
            }
            for (const p of row?.metadata_json?.prs || []) cited.add(prKey(p.repo, p.number));
        }
    } catch (err) {
        summary.errors.push(`read banked notes: ${str(err?.message || err).slice(0, 160)}`);
    }
    summary.since = since;

    const fetched = [];
    const liveRepos = [];
    for (const r of repos) {
        const where = await resolveRepository({ owner: r.owner, repo: r.repo, token, fetchImpl });
        if (where.moved) summary.moved.push(`${r.owner}/${r.repo} is now ${where.owner}/${where.repo}`);
        const live = { ...r, owner: where.owner, repo: where.repo };
        liveRepos.push(live);
        const prs = await fetchMergedPullRequests({ ...live, sinceDay: since, token, fetchImpl, errors: summary.errors });
        fetched.push(...prs);
    }
    summary.fetched = fetched.length;

    const candidates = prefilterPullRequests(fetched)
        .filter((pr) => !cited.has(prKey(pr.repo, pr.number)))
        .slice(0, MAX_PRS_PER_RUN);
    summary.candidates = candidates.length;
    if (!candidates.length) return summary;

    // The write-up check, part 1 (2026-12-22): a pull request reaches the
    // writer only when it changed something a player can see, read from its
    // own changed files. The player pages it changed go with it, so the
    // writer names a real page instead of guessing. A pull request whose files
    // GitHub could not list waits for the next run.
    const repoByKey = new Map(liveRepos.map((r) => [r.key, r]));
    const visible = [];
    for (const pr of candidates) {
        const r = repoByKey.get(pr.repo);
        const files = r ? await fetchPullRequestFiles({ owner: r.owner, repo: r.repo, number: pr.number, token, fetchImpl, errors: summary.errors }) : null;
        if (files === RATE_LIMITED) {
            summary.deferred = candidates.length - candidates.indexOf(pr);
            break;
        }
        if (files === null) continue;
        const surfaces = playerSurfaces(files, pr.repo);
        if (!surfaces.touchesUi) {
            summary.unseen += 1;
            continue;
        }
        visible.push({ ...pr, routes: surfaces.routes });
    }
    if (summary.deferred && !visible.length && summary.unseen === 0) {
        // Not one pull request could be checked: that is a failure, not a wait.
        summary.errors.push(`github rate limit: none of ${summary.candidates} pull requests could be checked this run`);
    }
    if (!visible.length) return summary;
    if (!hasWriterKey(apiKey)) {
        summary.errors.push('writer key missing');
        return summary;
    }

    let raw = [];
    try {
        const { system, user } = buildFeatureWirePrompt(visible);
        raw = parseWriterJson(await callWriter({ system, user, apiKey, fetchImpl }));
    } catch (err) {
        summary.errors.push(str(err?.message || err).slice(0, 240));
        return summary;
    }
    summary.written = raw.length;

    const allowed = new Map(visible.map((pr) => [prKey(pr.repo, pr.number), pr]));
    const notes = [];
    const used = new Set();
    for (const n of raw) {
        const clean = validateReleaseNote(n, allowed);
        if (!clean || clean.prs.some((p) => used.has(prKey(p.repo, p.number)))) {
            summary.dropped += 1;
            continue;
        }
        // Part 2: the page a note sends players to is the home of its area or a
        // player page its own pull requests changed, never a staff page.
        const routes = new Set([AREA_HOME_ROUTES[clean.area], ...clean.prs.flatMap((p) => allowed.get(prKey(p.repo, p.number))?.routes || [])]);
        if (isInternalPath(clean.path) || !routes.has(clean.path)) {
            summary.offPage += 1;
            summary.dropped += 1;
            continue;
        }
        for (const p of clean.prs) used.add(prKey(p.repo, p.number));
        notes.push(clean);
    }
    if (!notes.length) return summary;

    // Part 3: the page answers on the live site today. A note for a page that
    // is missing or broken is held back and tried again on the next run.
    const origin = str(siteUrl).replace(/\/+$/, '') || 'https://smarter.poker';
    const isLive = liveCheck || ((url) => routeIsLive(url, { fetchImpl }));
    const liveNotes = [];
    for (const n of notes) {
        if (await isLive(`${origin}${n.path}`)) liveNotes.push(n);
        else {
            summary.notLive += 1;
            summary.dropped += 1;
        }
    }
    notes.length = 0;
    notes.push(...liveNotes);
    if (!notes.length) return summary;

    const rows = notes.map((n) => releaseNoteVaultRow(n, siteUrl));
    try {
        const write = upsert || (await import('./vaultHarvester.mjs')).upsertVaultItemsResilient;
        const out = await write(sb, rows);
        summary.banked = Number(out?.upsertedCount || 0);
    } catch (err) {
        summary.errors.push(`bank notes: ${str(err?.message || err).slice(0, 160)}`);
    }
    return summary;
}
