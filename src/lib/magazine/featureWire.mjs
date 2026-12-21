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
    Object.freeze({ owner: 'Smarter-Poker', repo: 'Smarter-Poker-Club-Arena', key: 'smarter-poker-club-arena' }),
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

/** Writer model: the same model the site's translate route already uses. */
export const FEATURE_WIRE_MODEL = 'claude-haiku-4-5-20251001';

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
 * Reads the pull requests merged on or after `sinceDay` (YYYY-MM-DD) in one
 * repository through GitHub's search API. Returns [] on any failure.
 */
export async function fetchMergedPullRequests({ owner, repo, key, sinceDay, token = '', fetchImpl = fetch, maxPages = 3 } = {}) {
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
        } catch {
            break;
        }
        if (!res || !res.ok) break;
        let json;
        try {
            json = await res.json();
        } catch {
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
        'Several pull requests that ship one feature become ONE note citing all of them.',
        'Write for readers, in plain English and in your own words, never pasted PR text. Describe only what the pull request text says shipped. Never invent numbers, prices, dates or features.',
        'Rules for every note: title in Title Case under 60 characters; summary of 20 to 40 words saying what a player can now do; writeup of 60 to 180 words, a short feature article explaining what it is, where to find it and why it helps a player;',
        'no em dashes, no en dashes, no hyphens used as dashes, no emoji, no currency symbols (Club Arena uses Chips), no links.',
        `area is exactly one of: ${RELEASE_NOTE_AREAS.join(', ')}.`,
        'path is the relative in-app route where a player finds it, starting with a slash, for example /hub/club-arena or /hub/training. Use /hub when unsure.',
        'Answer with JSON only, no prose: {"notes":[{"title":"","summary":"","writeup":"","area":"","path":"","prs":[{"repo":"","number":0}]}]}. Return {"notes":[]} when nothing qualifies.',
    ].join(' ');
    const lines = prs.map((pr) =>
        JSON.stringify({
            repo: pr.repo,
            number: pr.number,
            merged: utcDay(pr.mergedAt),
            title: pr.title,
            labels: pr.labels,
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
        .filter((n) => n.id && n.shippedOn && n.title && n.prs.length > 0);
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

async function callWriter({ system, user, apiKey, fetchImpl }) {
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
        const status = res ? res.status : 0;
        throw new Error(`feature wire writer answered ${status}`);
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
    } = {}
) {
    const since = /^\d{4}-\d{2}-\d{2}$/.test(sinceDay)
        ? sinceDay
        : new Date(now.getTime() - 2 * 86_400_000).toISOString().slice(0, 10);
    const summary = { since, fetched: 0, candidates: 0, written: 0, banked: 0, dropped: 0, errors: [] };

    const fetched = [];
    for (const r of repos) {
        const prs = await fetchMergedPullRequests({ ...r, sinceDay: since, token, fetchImpl });
        fetched.push(...prs);
    }
    summary.fetched = fetched.length;

    const cited = new Set();
    for (const n of registry || []) for (const p of n?.prs || []) cited.add(prKey(p.repo, p.number));
    try {
        const periods = [...new Set([since.slice(0, 7), now.toISOString().slice(0, 7)])];
        const { data } = await sb
            .from('magazine_vault_items')
            .select('source_id, metadata_json')
            .eq('source_type', RELEASE_NOTE_SOURCE_TYPE)
            // in-list: at most two issue periods
            .in('issue_period', periods.slice(0, 2))
            .limit(500);
        for (const row of data || []) for (const p of row?.metadata_json?.prs || []) cited.add(prKey(p.repo, p.number));
    } catch (err) {
        summary.errors.push(`read banked notes: ${str(err?.message || err).slice(0, 160)}`);
    }

    const candidates = prefilterPullRequests(fetched)
        .filter((pr) => !cited.has(prKey(pr.repo, pr.number)))
        .slice(0, MAX_PRS_PER_RUN);
    summary.candidates = candidates.length;
    if (!candidates.length) return summary;
    if (!apiKey) {
        summary.errors.push('writer key missing');
        return summary;
    }

    let raw = [];
    try {
        const { system, user } = buildFeatureWirePrompt(candidates);
        raw = parseWriterJson(await callWriter({ system, user, apiKey, fetchImpl }));
    } catch (err) {
        summary.errors.push(str(err?.message || err).slice(0, 160));
        return summary;
    }
    summary.written = raw.length;

    const allowed = new Map(candidates.map((pr) => [prKey(pr.repo, pr.number), pr]));
    const notes = [];
    const used = new Set();
    for (const n of raw) {
        const clean = validateReleaseNote(n, allowed);
        if (!clean || clean.prs.some((p) => used.has(prKey(p.repo, p.number)))) {
            summary.dropped += 1;
            continue;
        }
        for (const p of clean.prs) used.add(prKey(p.repo, p.number));
        notes.push(clean);
    }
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
