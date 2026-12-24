/**
 * Server side of the permission-based player stories (Dan, 2026-12-22).
 * Reads Club Arena results with the service role and hands them to the pure
 * pickers in playerStories.mjs. It never writes: request rows are created only
 * by /api/news/magazine-player-stories after an admin confirms one request.
 *
 * A read that fails throws. "The read failed" is never reported as "nobody
 * qualified", and the print hook leaves every player story out on failure.
 */
import { isValidIssuePeriod } from './magazineSchema.mjs';
import {
    buildPlayerStoryRequestDraft,
    pickClubChampion,
    pickHandOfMonthPlayer,
    selectPrintablePlayerStories,
} from './playerStories.mjs';
import { keepStillPickedReaderHand } from './readerHandServer.mjs';

/**
 * The issue month as a UTC window, the same window vaultHarvester's
 * computeIssuePeriodBounds harvests (kept local so this module stays light;
 * the law test pins the two together).
 */
export function issueMonthWindow(period) {
    const [y, m] = String(period).split('-').map(Number);
    return {
        startIso: new Date(Date.UTC(y, m - 1, 1)).toISOString(),
        endIso: new Date(Date.UTC(y, m, 1)).toISOString(),
    };
}

const PAGE = 1000;
const MAX_PAGES = 30;
const ID_BATCH = 100;

function idBatches(ids) {
    const list = [...new Set((ids || []).filter(Boolean).map(String))];
    const out = [];
    for (let i = 0; i < list.length; i += ID_BATCH) out.push(list.slice(i, i + ID_BATCH));
    return out;
}

async function readPaged(buildQuery, label) {
    const rows = [];
    for (let page = 0; page < MAX_PAGES; page += 1) {
        const from = page * PAGE;
        const { data, error } = await buildQuery().range(from, from + PAGE - 1);
        if (error) throw new Error(`${label} read failed: ${error.message}`);
        const chunk = Array.isArray(data) ? data : [];
        rows.push(...chunk);
        if (chunk.length < PAGE) return rows;
    }
    throw new Error(`${label} read exceeded ${MAX_PAGES * PAGE} rows`);
}

async function readProfiles(client, ids) {
    const profiles = new Map();
    for (const batch of idBatches(ids)) {
        const { data, error } = await client
            .from('profiles')
            .select('id, username, display_name, is_horse, is_admin, role')
            .in('id', batch);
        if (error) throw new Error(`profiles read failed: ${error.message}`);
        for (const p of data || []) profiles.set(String(p.id), p);
    }
    return profiles;
}

/** Accounts that cannot give permission. Never returned to a caller. */
async function readSimulatedIds(client, ids) {
    const out = new Set();
    for (const batch of idBatches(ids)) {
        const { data, error } = await client.from('ca_horse_fleet_register').select('horse_id').in('horse_id', batch);
        if (error) throw new Error(`fleet register read failed: ${error.message}`);
        for (const r of data || []) out.add(String(r.horse_id));
    }
    return out;
}

/** Cashes in completed Club Arena MTTs that ended inside the issue month. */
export async function readMonthlyTournamentCashes(client, period) {
    const bounds = issueMonthWindow(period);
    const tournaments = await readPaged(
        () =>
            client
                .from('tournaments')
                .select('id, ended_at')
                .eq('tournament_type', 'MTT')
                .eq('status', 'COMPLETED')
                .gte('ended_at', bounds.startIso)
                .lt('ended_at', bounds.endIso)
                .order('ended_at', { ascending: true }),
        'tournaments'
    );
    const endedAt = new Map(tournaments.map((t) => [String(t.id), t.ended_at]));
    const results = [];
    for (const batch of idBatches(tournaments.map((t) => t.id))) {
        const rows = await readPaged(
            () =>
                client
                    .from('tournament_players')
                    .select('user_id, tournament_id, position, prize, club_id, username')
                    .in('tournament_id', batch)
                    .gt('prize', 0)
                    .order('id', { ascending: true }),
            'tournament_players'
        );
        for (const r of rows) results.push({ ...r, ended_at: endedAt.get(String(r.tournament_id)) || null });
    }
    return results;
}

async function readMonthlySharedHands(client, period) {
    const bounds = issueMonthWindow(period);
    return readPaged(
        () =>
            client
                .from('ca_shared_hands')
                .select('token, sender_id, preview, created_at, revoked_at, view_count')
                .gte('created_at', bounds.startIso)
                .lt('created_at', bounds.endIso)
                .is('revoked_at', null)
                .order('created_at', { ascending: true }),
        'ca_shared_hands'
    );
}

/**
 * The drafted permission requests for one issue period: at most one Club
 * Champion and one Hand Of The Month player. Each carries the notification
 * words, the story the player is asked about, and the confirm token an admin
 * must echo back. Nothing is written and nothing is sent.
 */
export async function loadPlayerStoryDrafts(client, period, { clubId = null } = {}) {
    if (!isValidIssuePeriod(period)) throw new Error('A valid issue period (YYYY-MM) is required');
    const [results, sharedRows] = await Promise.all([
        readMonthlyTournamentCashes(client, period),
        readMonthlySharedHands(client, period),
    ]);
    const ids = [...results.map((r) => r.user_id), ...sharedRows.map((r) => r.sender_id)];
    const [profiles, simulatedIds] = await Promise.all([readProfiles(client, ids), readSimulatedIds(client, ids)]);

    const candidates = [
        pickClubChampion(results, { profiles, simulatedIds, clubId }),
        pickHandOfMonthPlayer(sharedRows, { profiles, simulatedIds }),
    ].filter(Boolean);
    return candidates.map((c) => buildPlayerStoryRequestDraft(c, period)).filter(Boolean);
}

/** Existing consent rows for a period, keyed `${kind}:${userId}`. */
export async function readConsentStatuses(client, period) {
    const { data, error } = await client
        .from('magazine_story_consents')
        .select('id, story_kind, user_id, status, requested_at, answered_at')
        .eq('issue_period', period)
        .limit(50);
    if (error) throw new Error(`magazine_story_consents read failed: ${error.message}`);
    const map = new Map();
    for (const r of data || []) map.set(`${r.story_kind}:${r.user_id}`, r);
    return map;
}

/**
 * THE PRINT HOOK. The player stories the compiler may print for `period`:
 * granted rows only, built from the facts the player agreed to. On any read
 * failure it returns none, so a failure can only ever leave a story out.
 */
export async function loadPrintablePlayerStories(client, period) {
    if (!client || typeof client.from !== 'function' || !isValidIssuePeriod(period)) return [];
    try {
        const { data, error } = await client
            .from('magazine_story_consents')
            .select('id, issue_period, story_kind, user_id, status, story_facts, answered_at')
            .eq('issue_period', period)
            .eq('status', 'granted')
            .limit(20);
        if (error) {
            console.warn('[magazine] player story consents unreadable, printing none:', error.message);
            return [];
        }
        return selectPrintablePlayerStories(data || [], period);
    } catch (err) {
        console.warn('[magazine] player story consents unreadable, printing none:', err?.message || err);
        return [];
    }
}

/**
 * THE READ-TIME CHECK. A player can withdraw after the issue was compiled, so
 * every server path that hands a stored manifest to a reader, the print proof,
 * the PDF or the publish step runs it through this first: a story whose
 * consent row is no longer granted for the issue's own month is removed. A
 * failed read removes every story (a failure can only leave a story out).
 * Returns the same manifest object when nothing had to change.
 */
export async function keepStillGrantedPlayerStories(client, manifest) {
    // The same read-time check covers the Reader Hand Of The Month: a hand an
    // admin unpicked or declined since the compile is taken out too.
    return keepStillPickedReaderHand(client, await keepOnlyGrantedStories(client, manifest));
}

async function keepOnlyGrantedStories(client, manifest) {
    const stories = Array.isArray(manifest?.playerStories) ? manifest.playerStories : [];
    if (!stories.length) return manifest;
    const strip = (kept) => ({
        ...manifest,
        playerStories: kept,
        meta: { ...(manifest.meta || {}), playerStoryCount: kept.length },
    });
    const ids = [...new Set(stories.map((s) => String(s?.consentId || '')).filter(Boolean))];
    if (!client || typeof client.from !== 'function' || !ids.length) return strip([]);
    try {
        const { data, error } = await client
            .from('magazine_story_consents')
            .select('id, issue_period, story_kind, status')
            // in-list: bounded, one consent per story kind (two kinds)
            .in('id', ids)
            .eq('status', 'granted')
            .limit(20);
        if (error) {
            console.warn('[magazine] player story consents unreadable, printing none:', error.message);
            return strip([]);
        }
        const granted = new Map(
            (data || [])
                .filter((r) => r && r.status === 'granted' && r.issue_period === manifest.issuePeriod)
                .map((r) => [String(r.id), String(r.story_kind)])
        );
        const kept = stories.filter((s) => granted.get(String(s?.consentId || '')) === s?.kind);
        return kept.length === stories.length ? manifest : strip(kept);
    } catch (err) {
        console.warn('[magazine] player story consents unreadable, printing none:', err?.message || err);
        return strip([]);
    }
}
