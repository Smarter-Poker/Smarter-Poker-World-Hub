// @ts-nocheck
/**
 * TOKE SELECTORS — Dealer Income & Expense Tracking (Multi-Day v2)
 * ═══════════════════════════════════════════════════════════════════
 * CRUD for toke_gigs, toke_gig_days, toke_downs, toke_expenses.
 * Each gig now contains multiple "days". Downs and expenses belong
 * to a specific day (via day_id). The event stays active across all
 * days until the user explicitly clicks "Complete Event".
 * ═══════════════════════════════════════════════════════════════════
 */

import { supabase } from '../supabase';

// ─── Retry Utility — imported from shared module ────────
import { withRetry } from './retryUtils';
import { localDay } from './localDates.mjs';
import { fetchAllRows } from './ledgerReport.mjs';
import { idBatches } from '../inBatches.mjs';
import {
    computeTotalHours as paidHours,
    decorateGigDay,
    gigReportStats,
    isDealingDown,
} from './tokeReport.mjs';

// ─── Direct Fetch Helpers (bypass Supabase client AbortError) ────────
function getPostgrestConfig() {
    const url = (process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim();
    const anonKey = (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '').trim();
    let accessToken = anonKey;
    try {
        const authRaw = typeof window !== 'undefined' ? localStorage.getItem('smarter-poker-auth') : null;
        if (authRaw) {
            const parsed = JSON.parse(authRaw);
            const token = parsed?.access_token || parsed?.session?.access_token || parsed?.currentSession?.access_token;
            if (token) accessToken = token;
        }
    } catch (_) { console.warn('[App] Handled exception:', _?.message || _); }
    return { url, anonKey, accessToken };
}

function postgrestHeaders(anonKey: string, accessToken: string) {
    return {
        'apikey': anonKey,
        'Authorization': `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
    };
}

async function postgrestGet<T>(path: string): Promise<T> {
    const { url, anonKey, accessToken } = getPostgrestConfig();
    const res = await fetch(`${url}${path}`, {
        headers: postgrestHeaders(anonKey, accessToken),
    });
    if (!res.ok) {
        const text = await res.text().catch(() => 'Unknown error');
        throw new Error(`PostgREST GET failed (${res.status}): ${text}`);
    }
    return res.json();
}

// PostgREST answers at most 1,000 rows per request. A dealer deals thirty or
// more downs a shift, so the career read of every down (one request for all
// events) stopped about a month in: the totals on Events, Venues, the Vault and
// the Toke Dashboard covered whichever 1,000 downs came back, and the event
// id list grew in the URL with every event worked. Reads are now 100 events
// per request and a page at a time.
const PAGE = 1000;

async function postgrestGetAll<T>(path: string): Promise<T[]> {
    const rows: T[] = [];
    for (let offset = 0; ; offset += PAGE) {
        const page = await postgrestGet<T[]>(`${path}&limit=${PAGE}&offset=${offset}`);
        rows.push(...(page || []));
        if (!page || page.length < PAGE) return rows;
    }
}

async function postgrestRowsForGigs<T>(table: string, gigIds: string[]): Promise<T[]> {
    const rows: T[] = [];
    for (const batch of idBatches(gigIds)) {
        const idList = batch.map(id => `"${encodeURIComponent(String(id))}"`).join(',');
        rows.push(...await postgrestGetAll<T>(`/rest/v1/${table}?gig_id=in.(${idList})&select=*&order=id.asc`));
    }
    return rows;
}

async function rowsForGigs(table: string, columns: string, gigIds: string[]): Promise<any[]> {
    const rows: any[] = [];
    for (const batch of idBatches(gigIds)) {
        rows.push(...await fetchAllRows(() => supabase
            .from(table)
            .select(columns)
            .in('gig_id', batch)
            .order('id', { ascending: true })));
    }
    return rows;
}

/** Every row a query returns, as { data, error } like a single query. */
async function readAll(makeQuery: () => any): Promise<{ data: any[] | null; error: any }> {
    try {
        return { data: await fetchAllRows(makeQuery), error: null };
    } catch (error) {
        return { data: null, error };
    }
}

// ─── Types ──────────────────────────────────────────────────────────

export interface TokeGig {
    id: string;
    user_id: string;
    venue_name: string;
    venue_address?: string | null;
    location_id?: string | null;
    venue_type?: string | null;
    poker_venue_id?: string | null;
    latitude?: number | null;
    longitude?: number | null;
    start_date: string;
    end_date?: string | null;
    hourly_rate: number;
    mileage?: number | null;
    status: string;
    notes?: string | null;
    created_at: string;
    updated_at: string;
    // Computed
    totalTokes?: number;
    totalDowns?: number;
    totalHoursWorked?: number;
    totalExpenses?: number;
    days?: TokeGigDay[];
    // Analytics convenience — attached by fetchGigs for client-side analytics
    downs?: TokeDown[];
    expenses?: TokeExpense[];
}

export interface TokeGigDay {
    id: string;
    gig_id: string;
    user_id: string;
    day_number: number;        // 1, 2, 3 …
    date: string;              // YYYY-MM-DD
    started_at: string;
    ended_at?: string | null;  // null = day is still open
    notes?: string | null;
    created_at: string;
    // Computed
    downs?: TokeDown[];
    expenses?: TokeExpense[];
    totalTokes?: number;
    totalDowns?: number;
    totalHoursWorked?: number;
    totalExpenses?: number;
}

export interface TokeDown {
    id: string;
    gig_id: string;
    day_id: string;            // FK → toke_gig_days.id
    user_id: string;
    down_type: string;
    game_type?: string | null;
    tournament_name?: string | null;
    table_number?: string | null;
    tournament_buyin?: number | null;  // optional buy-in amount for tournament downs
    cash_stakes?: string | null;       // e.g. '1/3', '2/5', '5/10'
    cash_variant?: string | null;      // e.g. 'Holdem', 'PLO', 'Mixed'
    started_at: string;
    ended_at?: string | null;
    toke_amount: number;
    is_double_down: boolean;
    down_multiplier: number;
    notes?: string | null;
    created_at: string;
}

export interface TokeExpense {
    id: string;
    user_id: string;
    gig_id: string;
    day_id: string;            // FK → toke_gig_days.id
    category: string;
    amount: number;
    description?: string | null;
    receipt_url?: string | null;
    created_at: string;
}

// ─── Helper: compute total hours from a list of downs ───────────────

function computeTotalHours(downs: TokeDown[]): number {
    return paidHours(downs);
}

const sumTokes = (downs: TokeDown[]) =>
    Math.round(downs.filter(isDealingDown).reduce((s, d) => s + (Number(d.toke_amount) || 0), 0) * 100) / 100;
const sumAmounts = (rows: { amount: number }[]) =>
    Math.round(rows.reduce((s, e) => s + (Number(e.amount) || 0), 0) * 100) / 100;

// ─── Helper: decorate a day with computed fields ─────────────────────

function decorateDay(day: TokeGigDay, downs: TokeDown[], expenses: TokeExpense[]): TokeGigDay {
    return decorateGigDay(day, downs, expenses);
}

// ─── GIG CRUD ────────────────────────────────────────────────────────

/**
 * Fetch all non-deleted gigs for a user (most recent first)
 */
export async function fetchGigs(userId: string): Promise<TokeGig[]> {
    return withRetry(async () => {
        // Direct PostgREST fetch (immune to AbortError from Supabase client)
        const gigs = await postgrestGetAll<any>(
            `/rest/v1/toke_gigs?user_id=eq.${userId}&status=neq.deleted&order=start_date.desc,id.desc`
        );

        if (!gigs || gigs.length === 0) return [];

        const gigIds = gigs.map(g => g.id);

        // Downs and expenses of every event, 100 events per request, paged
        const [allDownsRaw, allExpsRaw] = await Promise.all([
            postgrestRowsForGigs<any>('toke_downs', gigIds),
            postgrestRowsForGigs<any>('toke_expenses', gigIds),
        ]);

        const downsByGig = new Map<string, TokeDown[]>();
        const expsByGig = new Map<string, TokeExpense[]>();
        for (const d of (allDownsRaw || []) as TokeDown[]) {
            if (!downsByGig.has(d.gig_id)) downsByGig.set(d.gig_id, []);
            downsByGig.get(d.gig_id)!.push(d);
        }
        for (const e of (allExpsRaw || []) as TokeExpense[]) {
            if (!expsByGig.has(e.gig_id)) expsByGig.set(e.gig_id, []);
            expsByGig.get(e.gig_id)!.push(e);
        }

        return gigs.map(gig => {
            const allDowns = downsByGig.get(gig.id) || [];
            const allExps = expsByGig.get(gig.id) || [];
            return {
                ...gig,
                totalTokes: sumTokes(allDowns),
                totalDowns: allDowns.filter(isDealingDown).length,
                totalHoursWorked: computeTotalHours(allDowns),
                totalExpenses: sumAmounts(allExps),
                downs: allDowns,
                expenses: allExps,
            };
        });
    });
}

/**
 * Get the active gig with its full day/down/expense tree
 */
export async function getActiveGig(userId: string): Promise<TokeGig | null> {
    return withRetry(async () => {
        // Direct PostgREST fetch — immune to AbortError
        const gigs = await postgrestGet<any[]>(
            `/rest/v1/toke_gigs?user_id=eq.${userId}&status=eq.active&limit=1`
        );

        if (!gigs || gigs.length === 0) return null;
        const data = gigs[0];

        // Load days, downs, and expenses in parallel
        const [daysRaw, downs, expenses] = await Promise.all([
            postgrestGetAll<any>(
                `/rest/v1/toke_gig_days?gig_id=eq.${data.id}&order=day_number.asc,id.asc`
            ),
            postgrestGetAll<any>(
                `/rest/v1/toke_downs?gig_id=eq.${data.id}&order=started_at.asc,id.asc`
            ),
            postgrestGetAll<any>(
                `/rest/v1/toke_expenses?gig_id=eq.${data.id}&order=created_at.desc,id.asc`
            ),
        ]);

        const allDowns = (downs || []) as TokeDown[];
        const allExpenses = (expenses || []) as TokeExpense[];

        // Decorate each day
        const days: TokeGigDay[] = (daysRaw || []).map(day =>
            decorateDay(day as TokeGigDay, allDowns, allExpenses)
        );

        return {
            ...data,
            days,
            totalTokes: sumTokes(allDowns),
            totalDowns: allDowns.filter(isDealingDown).length,
            totalHoursWorked: computeTotalHours(allDowns),
            totalExpenses: sumAmounts(allExpenses),
        };
    });
}

/**
 * Create a new gig AND auto-create Day 1
 */
export async function createGig(userId: string, gig: Partial<TokeGig>): Promise<TokeGig> {
    // ═══════════════════════════════════════════════════════════════
    // BYPASS THE SUPABASE JS CLIENT — it can have a corrupted internal
    // AbortController after auth refresh, causing ALL requests to hang.
    // We use direct fetch() to the PostgREST API instead.
    // ═══════════════════════════════════════════════════════════════

    const supabaseUrl = (process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim();
    const supabaseAnonKey = (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '').trim();

    // Get the user's JWT from localStorage
    let accessToken = supabaseAnonKey; // fallback to anon key
    try {
        const authRaw = localStorage.getItem('smarter-poker-auth');
        if (authRaw) {
            const parsed = JSON.parse(authRaw);
            const token = parsed?.access_token || parsed?.currentSession?.access_token || parsed?.session?.access_token;
            if (token) accessToken = token;
        }
    } catch (_) { console.warn('[App] Handled exception:', _?.message || _); }

    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    const safeLocationId = gig.location_id && uuidRegex.test(gig.location_id) ? gig.location_id : null;
    const safePokerVenueId = gig.poker_venue_id && uuidRegex.test(String(gig.poker_venue_id)) ? gig.poker_venue_id : null;

    // Fast active-gig check via direct fetch (3s timeout)
    try {
        const checkCtrl = new AbortController();
        const checkTimeout = setTimeout(() => checkCtrl.abort(), 3000);
        const checkRes = await fetch(
            `${supabaseUrl}/rest/v1/toke_gigs?user_id=eq.${userId}&status=eq.active&select=id&limit=1`,
            {
                headers: {
                    'apikey': supabaseAnonKey,
                    'Authorization': `Bearer ${accessToken}`,
                },
                signal: checkCtrl.signal,
            }
        );
        clearTimeout(checkTimeout);
        if (checkRes.ok) {
            const rows = await checkRes.json();
            if (rows && rows.length > 0) {
                throw new Error('You already have an active event. Complete or delete it first.');
            }
        }
    } catch (checkErr: any) {
        if (checkErr?.message?.includes('already have an active')) throw checkErr;
        console.warn('[createGig] Active check skipped:', checkErr?.message);
    }

    // Direct insert via PostgREST with 8s timeout
    const insertBody = {
        user_id: userId,
        venue_name: gig.venue_name,
        venue_address: gig.venue_address || null,
        location_id: safeLocationId,
        venue_type: gig.venue_type || 'casino',
        poker_venue_id: safePokerVenueId,
        latitude: gig.latitude || null,
        longitude: gig.longitude || null,
        start_date: gig.start_date || localDay(),
        hourly_rate: gig.hourly_rate || 0,
        notes: gig.notes || null,
        status: 'active',
    };

    const insertCtrl = new AbortController();
    const insertTimeout = setTimeout(() => insertCtrl.abort(), 8000);

    const insertRes = await fetch(`${supabaseUrl}/rest/v1/toke_gigs`, {
        method: 'POST',
        headers: {
            'apikey': supabaseAnonKey,
            'Authorization': `Bearer ${accessToken}`,
            'Content-Type': 'application/json',
            'Prefer': 'return=representation',
        },
        body: JSON.stringify(insertBody),
        signal: insertCtrl.signal,
    });
    clearTimeout(insertTimeout);

    if (!insertRes.ok) {
        const errText = await insertRes.text().catch(() => 'Unknown error');
        throw new Error(`Insert failed (${insertRes.status}): ${errText}`);
    }

    const rows = await insertRes.json();
    const row = Array.isArray(rows) ? rows[0] : rows;
    if (!row?.id) throw new Error('Insert returned no data');

    // Auto-create Day 1 (non-fatal, uses regular client which is fine for background ops)
    try { await createDay(userId, row.id, 1); } catch (dayErr) {
        console.warn('[createGig] Day 1 creation failed (non-fatal):', dayErr);
    }
    return row;
}

/**
 * Update editable gig fields
 */
export async function updateGig(userId: string, gigId: string, updates: Partial<TokeGig>): Promise<TokeGig> {
    const { data, error } = await supabase
        .from('toke_gigs')
        .update({
            venue_name: updates.venue_name,
            venue_address: updates.venue_address,
            hourly_rate: updates.hourly_rate,
            notes: updates.notes,
            updated_at: new Date().toISOString(),
        })
        .eq('user_id', userId)
        .eq('id', gigId)
        .select()
        .maybeSingle();

    if (error || !data) throw error || new Error('Failed to update gig');
    return data;
}

/**
 * Complete an entire event — closes any open day + sets status to completed
 */
export async function completeGig(userId: string, gigId: string, mileage = 0): Promise<TokeGig> {
    // Auto-close any open downs
    const { data: openDowns, error: openDownsError } = await supabase
        .from('toke_downs')
        .select('id')
        .eq('user_id', userId)
        .eq('gig_id', gigId)
        .is('ended_at', null);
    if (openDownsError) throw openDownsError;

    if (openDowns?.length) {
        const now = new Date().toISOString();
        for (const d of openDowns) {
            const { error: downCloseErr } = await supabase
                .from('toke_downs')
                .update({ ended_at: now })
                .eq('user_id', userId)
                .eq('id', d.id);
            if (downCloseErr) throw downCloseErr;
        }
    }

    // Auto-close any open days
    const { data: openDays, error: openDaysError } = await supabase
        .from('toke_gig_days')
        .select('id')
        .eq('user_id', userId)
        .eq('gig_id', gigId)
        .is('ended_at', null);
    if (openDaysError) throw openDaysError;

    if (openDays?.length) {
        const now = new Date().toISOString();
        for (const d of openDays) {
            const { error: dayCloseErr } = await supabase
                .from('toke_gig_days')
                .update({ ended_at: now })
                .eq('user_id', userId)
                .eq('id', d.id);
            if (dayCloseErr) throw dayCloseErr;
        }
    }

    const { data, error } = await supabase
        .from('toke_gigs')
        .update({
            status: 'completed',
            end_date: localDay(),
            mileage: mileage || 0,
            updated_at: new Date().toISOString(),
        })
        .eq('user_id', userId)
        .eq('id', gigId)
        .select()
        .maybeSingle();

    if (error || !data) throw error || new Error('Failed to complete gig');
    return data;
}

/**
 * Soft-delete a gig
 */
export async function deleteGig(userId: string, gigId: string): Promise<void> {
    const { error } = await supabase
        .from('toke_gigs')
        .update({ status: 'deleted', updated_at: new Date().toISOString() })
        .eq('user_id', userId)
        .eq('id', gigId);

    if (error) throw error;
}

// ─── DAY CRUD ────────────────────────────────────────────────────────

/**
 * Create a new day for a gig (uses direct fetch to avoid AbortError)
 */
export async function createDay(userId: string, gigId: string, dayNumber: number): Promise<TokeGigDay> {
    const { url: supabaseUrl, anonKey: supabaseAnonKey, accessToken } = getPostgrestConfig();

    const body = {
        gig_id: gigId,
        user_id: userId,
        day_number: dayNumber,
        date: localDay(),
        started_at: new Date().toISOString(),
    };

    const ctrl = new AbortController();
    const timeout = setTimeout(() => ctrl.abort(), 6000);

    let res: Response;
    try {
        res = await fetch(`${supabaseUrl}/rest/v1/toke_gig_days`, {
            method: 'POST',
            headers: {
                'apikey': supabaseAnonKey,
                'Authorization': `Bearer ${accessToken}`,
                'Content-Type': 'application/json',
                'Prefer': 'return=representation',
            },
            body: JSON.stringify(body),
            signal: ctrl.signal,
        });
    } finally {
        clearTimeout(timeout);
    }

    if (!res.ok) {
        const errText = await res.text().catch(() => 'Unknown error');
        throw new Error(`Day insert failed (${res.status}): ${errText}`);
    }

    const rows = await res.json();
    return Array.isArray(rows) ? rows[0] : rows;
}

/**
 * Close out the current day (set ended_at)
 */
export async function closeDay(dayId: string, userId?: string): Promise<TokeGigDay> {
    // Auto-close any open downs belonging to this day
    let openQuery = supabase
        .from('toke_downs')
        .select('id')
        .eq('day_id', dayId)
        .is('ended_at', null);
    if (userId) openQuery = openQuery.eq('user_id', userId);
    const { data: openDowns, error: openDownsError } = await openQuery;
    if (openDownsError) throw openDownsError;

    if (openDowns?.length) {
        const now = new Date().toISOString();
        for (const d of openDowns) {
            const { data: closedDown, error: downCloseErr } = await (userId
                ? supabase.from('toke_downs').update({ ended_at: now }).eq('id', d.id).eq('user_id', userId).select('id')
                : supabase.from('toke_downs').update({ ended_at: now }).eq('id', d.id).select('id'));
            if (downCloseErr) throw downCloseErr;
            if (!closedDown || closedDown.length === 0) console.warn('[Toke] Open down already closed:', d.id);
        }
    }

    const { data, error } = await (userId
        ? supabase.from('toke_gig_days').update({ ended_at: new Date().toISOString() }).eq('id', dayId).eq('user_id', userId).select().maybeSingle()
        : supabase.from('toke_gig_days').update({ ended_at: new Date().toISOString() }).eq('id', dayId).select().maybeSingle());

    if (error || !data) throw error || new Error('Failed to end day');
    return data;
}

// ─── DOWN CRUD ───────────────────────────────────────────────────────

/**
 * Create a down inside a specific day
 */
export async function createDown(
    userId: string,
    gigId: string,
    dayId: string,
    down: Partial<TokeDown>
): Promise<TokeDown> {
    // End any open down for this day
    const { data: openDowns, error: openDownsError } = await supabase
        .from('toke_downs')
        .select('id')
        .eq('user_id', userId)
        .eq('day_id', dayId)
        .is('ended_at', null);
    if (openDownsError) throw openDownsError;

    if (openDowns?.length) {
        const now = new Date().toISOString();
        for (const d of openDowns) {
            const { error: downCloseErr } = await supabase
                .from('toke_downs')
                .update({ ended_at: now })
                .eq('user_id', userId)
                .eq('id', d.id);
            if (downCloseErr) throw downCloseErr;
        }
    }

    const { data, error } = await supabase
        .from('toke_downs')
        .insert({
            gig_id: gigId,
            day_id: dayId,
            user_id: userId,
            down_type: down.down_type || 'cash',
            game_type: down.game_type || null,
            tournament_name: down.tournament_name || null,
            table_number: down.table_number || null,
            tournament_buyin: down.tournament_buyin || null,
            cash_stakes: down.cash_stakes || null,
            cash_variant: down.cash_variant || null,
            started_at: new Date().toISOString(),
            toke_amount: down.toke_amount || 0,
            is_double_down: down.is_double_down || false,
            down_multiplier: down.down_multiplier || 1.0,
            notes: down.notes || null,
        })
        .select()
        .maybeSingle();

    if (error || !data) throw error || new Error('Failed to create down');
    return data;
}

/**
 * End a currently-open down
 */
export async function endDown(downId: string, tokeAmount?: number, userId?: string): Promise<TokeDown> {
    const updates: Record<string, unknown> = { ended_at: new Date().toISOString() };
    if (tokeAmount !== undefined) updates.toke_amount = tokeAmount;

    const { data, error } = await (userId
        ? supabase.from('toke_downs').update(updates).eq('id', downId).eq('user_id', userId).select().maybeSingle()
        : supabase.from('toke_downs').update(updates).eq('id', downId).select().maybeSingle());

    if (error || !data) throw error || new Error('Failed to end down');
    return data;
}

/**
 * Double-down — clone the last down into the same day
 */
export async function createDoubleDown(
    userId: string,
    gigId: string,
    dayId: string,
    lastDown: TokeDown
): Promise<TokeDown> {
    return createDown(userId, gigId, dayId, {
        down_type: lastDown.down_type,
        game_type: lastDown.game_type,
        tournament_name: lastDown.tournament_name,
        table_number: lastDown.table_number,
        tournament_buyin: lastDown.tournament_buyin || null, // preserve buy-in for analysis continuity
        cash_stakes: lastDown.cash_stakes || null,
        cash_variant: lastDown.cash_variant || null,
        is_double_down: true,
    });
}

export async function deleteDown(downId: string, userId?: string): Promise<void> {
    const { data, error } = await (userId
        ? supabase.from('toke_downs').delete().eq('id', downId).eq('user_id', userId).select('id')
        : supabase.from('toke_downs').delete().eq('id', downId).select('id'));
    if (error) throw error;
    if (!data || data.length === 0) throw new Error('Down Not Found');
}

export async function updateDownToke(downId: string, tokeAmount: number, userId?: string): Promise<TokeDown> {
    const { data, error } = await (userId
        ? supabase.from('toke_downs').update({ toke_amount: tokeAmount }).eq('id', downId).eq('user_id', userId).select().maybeSingle()
        : supabase.from('toke_downs').update({ toke_amount: tokeAmount }).eq('id', downId).select().maybeSingle());
    if (error || !data) throw error || new Error('Failed to update down toke');
    return data;
}

export async function updateDownMultiplier(downId: string, multiplier: number, userId?: string): Promise<TokeDown> {
    const { data, error } = await (userId
        ? supabase.from('toke_downs').update({ down_multiplier: multiplier }).eq('id', downId).eq('user_id', userId).select().maybeSingle()
        : supabase.from('toke_downs').update({ down_multiplier: multiplier }).eq('id', downId).select().maybeSingle());
    if (error || !data) throw error || new Error('Failed to update down multiplier');
    return data;
}

// ─── EXPENSE CRUD ────────────────────────────────────────────────────

export async function createExpense(
    userId: string,
    gigId: string,
    dayId: string,
    expense: Partial<TokeExpense>
): Promise<TokeExpense> {
    const { data, error } = await supabase
        .from('toke_expenses')
        .insert({
            user_id: userId,
            gig_id: gigId,
            day_id: dayId,
            category: expense.category || 'other',
            amount: expense.amount || 0,
            description: expense.description || null,
            receipt_url: expense.receipt_url || null,
        })
        .select()
        .maybeSingle();
    if (error || !data) throw error || new Error('Failed to create expense');
    return data;
}

export async function deleteExpense(expenseId: string, userId?: string): Promise<void> {
    const { data, error } = await (userId
        ? supabase.from('toke_expenses').delete().eq('id', expenseId).eq('user_id', userId).select('id')
        : supabase.from('toke_expenses').delete().eq('id', expenseId).select('id'));
    if (error) throw error;
    if (!data || data.length === 0) throw new Error('Expense Not Found');
}

// ─── GIG REPORT ──────────────────────────────────────────────────────

export async function getGigReport(userId: string, gigId: string) {
    const { data: gig, error: gigError } = await supabase
        .from('toke_gigs')
        .select('*')
        .eq('user_id', userId)
        .eq('id', gigId)
        .maybeSingle();

    if (gigError) throw gigError;

    if (!gig) throw new Error('This Event Could Not Be Found.');

    const [
        { data: daysRaw, error: dayError },
        { data: downsRaw, error: downError },
        { data: expensesRaw, error: expenseError },
    ] = await Promise.all([
        readAll(() => supabase.from('toke_gig_days').select('*').eq('gig_id', gigId).order('day_number', { ascending: true }).order('id', { ascending: true })),
        readAll(() => supabase.from('toke_downs').select('*').eq('gig_id', gigId).order('started_at', { ascending: true }).order('id', { ascending: true })),
        readAll(() => supabase.from('toke_expenses').select('*').eq('gig_id', gigId).order('created_at', { ascending: false }).order('id', { ascending: true })),
    ]);
    // A failed read used to report the event as $0 with no downs.
    if (dayError || downError || expenseError) throw dayError || downError || expenseError;

    const allDowns = (downsRaw || []) as TokeDown[];
    const allExpenses = (expensesRaw || []) as TokeExpense[];

    // Decorate each day with its own stats
    const days: TokeGigDay[] = (daysRaw || []).map(day =>
        decorateDay(day as TokeGigDay, allDowns, allExpenses)
    );

    return {
        gig,
        days,
        downs: allDowns,
        expenses: allExpenses,
        stats: gigReportStats({ gig, days, downs: allDowns, expenses: allExpenses }),
    };
}

// ─── LEGACY COMPAT — mileage field on completeGig ────────────────────
// (kept for the existing completeGig call signature in TokeTracker.jsx)
export { completeGig as completeGigWithMileage };

// ─── ANALYTICS ───────────────────────────────────────────────────────

export interface TokeAnalytics {
    careerTokes: number;
    totalEvents: number;
    totalHours: number;
    totalExpenses: number;
    tokesPerHour: number;
    avgTokePerDown: number;
    avgHoursPerEvent: number;
    bestEvent: { venueName: string; tokes: number; date: string } | null;
    // Per-event line chart data (chronological)
    eventTrend: { date: string; tokes: number; hours: number; venue: string; cumulative: number }[];
    // Down-type distribution (all-time)
    downTypes: { cash: number; tournament: number; brush: number; break: number };
    // Monthly toke totals — last 12 calendar months
    monthlyTrend: { month: string; tokes: number; events: number }[];
}

/**
 * Career-level analytics for the Toke Dashboard.
 * Uses the already-efficient bulk gig data to avoid extra queries.
 */
export async function getTokeAnalytics(userId: string, startDate?: string, endDate?: string): Promise<TokeAnalytics> {
    return withRetry(async () => {
        // Fetch all non-deleted gigs
        const gigs = await fetchAllRows(() => {
            let query = supabase
                .from('toke_gigs')
                .select('id, venue_name, start_date, end_date, hourly_rate, status')
                .eq('user_id', userId)
                .eq('status', 'completed');
            if (startDate) query = query.gte('start_date', startDate);
            if (endDate) query = query.lte('start_date', endDate);
            return query.order('start_date', { ascending: true }).order('id', { ascending: true });
        });
        if (!gigs || gigs.length === 0) {
            return {
                careerTokes: 0, totalEvents: 0, totalHours: 0, totalExpenses: 0, tokesPerHour: 0,
                avgTokePerDown: 0, avgHoursPerEvent: 0, bestEvent: null,
                eventTrend: [], downTypes: { cash: 0, tournament: 0, brush: 0, break: 0 },
                monthlyTrend: [],
            };
        }

        const gigIds = gigs.map(g => g.id);

        // Downs and expenses of every event, 100 events per request, paged
        const [downsRaw, expsRaw] = await Promise.all([
            rowsForGigs('toke_downs', '*', gigIds),
            rowsForGigs('toke_expenses', 'id, gig_id, amount', gigIds),
        ]);

        const allDowns = (downsRaw || []) as TokeDown[];
        const allExps = (expsRaw || []) as { gig_id: string; amount: number }[];

        // Group by gig
        const downsByGig = new Map<string, TokeDown[]>();
        const expsByGig = new Map<string, number>();
        for (const d of allDowns) {
            if (!downsByGig.has(d.gig_id)) downsByGig.set(d.gig_id, []);
            downsByGig.get(d.gig_id)!.push(d);
        }
        for (const e of allExps) {
            // Summed in cents; numeric amounts can arrive as strings.
            expsByGig.set(e.gig_id, (expsByGig.get(e.gig_id) || 0) + Math.round((Number(e.amount) || 0) * 100));
        }

        // Career-level tallies (accumulated in integer cents to prevent float drift)
        let careerTokesCents = 0;
        let totalHours = 0;
        let totalExpensesCents = 0;
        let totalDealingDowns = 0;
        const downTypes = { cash: 0, tournament: 0, brush: 0, break: 0 };
        let bestEvent: TokeAnalytics['bestEvent'] = null;
        let cumulativeCents = 0;
        const eventTrend: TokeAnalytics['eventTrend'] = [];
        const monthlyMap = new Map<string, { tokesCents: number; events: number }>();

        const completedGigs = gigs.filter(g => g.status === 'completed');

        for (const gig of completedGigs) {
            const gigDowns = downsByGig.get(gig.id) || [];
            const gigDealing = gigDowns.filter(isDealingDown);
            const gigTokes = sumTokes(gigDowns);
            const gigTokesCents = Math.round(gigTokes * 100);
            const gigHours = computeTotalHours(gigDowns);
            const gigExpensesCents = expsByGig.get(gig.id) || 0;

            careerTokesCents += gigTokesCents;
            totalHours += gigHours;
            totalExpensesCents += gigExpensesCents;
            totalDealingDowns += gigDealing.length;

            for (const d of gigDowns) {
                if (d.down_type === 'cash') downTypes.cash++;
                else if (d.down_type === 'tournament') downTypes.tournament++;
                else if (d.down_type === 'brush') downTypes.brush++;
                else if (d.down_type === 'break') downTypes.break++;
            }

            if (!bestEvent || gigTokes > bestEvent.tokes) {
                bestEvent = { venueName: gig.venue_name, tokes: gigTokes, date: gig.start_date || '' };
            }

            cumulativeCents += gigTokesCents;
            eventTrend.push({
                date: gig.start_date || '',
                tokes: gigTokes,
                hours: Math.round(gigHours * 10) / 10,
                venue: gig.venue_name,
                cumulative: cumulativeCents / 100,
            });

            // Monthly bucket (YYYY-MM)
            const monthKey = typeof gig.start_date === 'string' && gig.start_date.length >= 7
                ? gig.start_date.slice(0, 7)
                : '';
            if (monthKey) {
                const existing = monthlyMap.get(monthKey) || { tokesCents: 0, events: 0 };
                monthlyMap.set(monthKey, {
                    tokesCents: existing.tokesCents + gigTokesCents,
                    events: existing.events + 1,
                });
            }
        }

        // Build calendar months covering the requested window (or last 12 months when unbounded)
        const monthlyTrend: TokeAnalytics['monthlyTrend'] = [];
        const now = new Date();
        const parseYm = (s?: string) => {
            if (!s || !/^\d{4}-\d{2}/.test(s)) return null;
            return { y: Number(s.slice(0, 4)), m: Number(s.slice(5, 7)) - 1 };
        };
        const endYm = parseYm(endDate) || { y: now.getFullYear(), m: now.getMonth() };
        const startYm = parseYm(startDate) || { y: endYm.y, m: endYm.m - 11 };
        const firstMonth = new Date(startYm.y, startYm.m, 1);
        const lastMonth = new Date(endYm.y, endYm.m, 1);
        for (
            let cursor = new Date(firstMonth.getFullYear(), firstMonth.getMonth(), 1), safety = 0;
            cursor <= lastMonth && safety < 120;
            cursor.setMonth(cursor.getMonth() + 1), safety++
        ) {
            const key = `${cursor.getFullYear()}-${String(cursor.getMonth() + 1).padStart(2, '0')}`;
            const label = cursor.toLocaleDateString('en-US', { month: 'short', year: '2-digit' });
            const val = monthlyMap.get(key) || { tokesCents: 0, events: 0 };
            monthlyTrend.push({ month: label, tokes: val.tokesCents / 100, events: val.events });
        }

        const careerTokes = careerTokesCents / 100;
        return {
            careerTokes,
            totalEvents: completedGigs.length,
            tokesPerHour: totalHours > 0 ? Math.round((careerTokes / totalHours) * 100) / 100 : 0,
            totalHours: Math.round(totalHours * 10) / 10,
            totalExpenses: totalExpensesCents / 100,
            avgTokePerDown: totalDealingDowns > 0 ? Math.round((careerTokes / totalDealingDowns) * 100) / 100 : 0,
            avgHoursPerEvent: completedGigs.length > 0 ? Math.round((totalHours / completedGigs.length) * 10) / 10 : 0,
            bestEvent,
            eventTrend,
            downTypes,
            monthlyTrend,
        };
    });
}
