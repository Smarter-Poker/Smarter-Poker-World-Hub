import { createClient } from '../../../src/lib/supabaseServerClient';
import { serviceRoleKeyOrNull } from '../../../src/lib/server/serviceRoleKey.js';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { reportApiError } from '../../../src/lib/apiErrorHandler';
import { getServerUserWithFallback } from '../../../src/lib/serverAuth';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const VALID_ACTIONS = new Set(['create', 'join', 'leave', 'cancel', 'start', 'submit', 'complete']);
const VALID_GET_VIEWS = new Set(['questions', 'results']);
const VALID_QUESTION_COUNTS = new Set([10, 20]);
const VALID_ENTRY_FEES = new Set([0, 10, 25, 50]);
const VALID_RECURRENCES = new Set(['once', 'one_time', 'weekly', 'biweekly', 'monthly']);

let cachedServiceClient = null;
function serviceClient() {
    if (!cachedServiceClient) {
        const url = (process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim();
        const key = serviceRoleKeyOrNull('api/trivia/club-nights');
        if (!url || !key) throw new Error('club nights server configuration unavailable');
        cachedServiceClient = createClient(url, key, {
            auth: { persistSession: false, autoRefreshToken: false },
        });
    }
    return cachedServiceClient;
}

function normalizeRecurrence(raw) {
    if (raw === undefined || raw === null || raw === '') return 'once';
    if (typeof raw !== 'string') return null;
    const clean = raw.trim().toLowerCase();
    if (!VALID_RECURRENCES.has(clean)) return null;
    return clean === 'one_time' ? 'once' : clean;
}

function inferRecurrenceFromTitle(title, explicitRecurrence = null) {
    if (explicitRecurrence && explicitRecurrence !== 'once') return explicitRecurrence;
    const text = String(title || '');
    if (/\bbiweekly\b/i.test(text)) return 'biweekly';
    if (/\bmonthly\b/i.test(text)) return 'monthly';
    if (/\bweekly\b/i.test(text)) return 'weekly';
    return 'once';
}

function encodeRecurrenceInTitle(title, recurrence) {
    if (recurrence === 'once') return title;
    const tagMap = {
        weekly: { re: /\bweekly\b/i, suffix: ' (Weekly)' },
        biweekly: { re: /\bbiweekly\b/i, suffix: ' (Biweekly)' },
        monthly: { re: /\bmonthly\b/i, suffix: ' (Monthly)' },
    };
    const cfg = tagMap[recurrence];
    if (!cfg || cfg.re.test(title)) return title;
    const maxBase = 80 - cfg.suffix.length;
    return `${title.slice(0, maxBase).trimEnd()}${cfg.suffix}`;
}

function mapDomainErrorStatus(code) {
    switch (code) {
        case 'authentication_required':
            return 401;
        case 'club_host_forbidden':
        case 'club_membership_required':
        case 'not_registered_for_tournament':
            return 403;
        case 'club_not_found':
        case 'club_tournament_not_found':
            return 404;
        case 'club_active_limit_reached':
        case 'tournament_full':
        case 'tournament_not_in_registration':
        case 'registration_closed':
        case 'cannot_cancel_started_tournament':
        case 'minimum_entrants_required':
        case 'tournament_not_live':
        case 'insufficient_eligible_questions':
        case 'tournament_questions_missing':
            return 409;
        // Malformed or out-of-policy requests the trivia_club_tournament_*
        // functions refuse. These are the only codes that are the caller's fault.
        case 'invalid_action':
        case 'invalid_answers':
        case 'invalid_club_id':
        case 'invalid_club_tournament_id':
        case 'invalid_entry_fee':
        case 'invalid_max_players':
        case 'invalid_question_count':
        case 'invalid_recurrence':
        case 'invalid_scheduled_start_at':
        case 'invalid_title':
        case 'invalid_view':
        case 'paid_club_escrow_not_enabled':
        case 'scheduled_start_must_be_future':
        case 'scheduled_start_too_far':
            return 400;
        // Anything else (invite_code_generation_failed, a *_failed fallback
        // when the function returned no code, a code added tomorrow) is a
        // server-side failure. Reporting it as 400 told the browser the request
        // was malformed and hid the fault from server error monitoring.
        default:
            return 500;
    }
}

function sanitizeAnswerFreeQuestions(data, resolvedIdsByPosition = null) {
    const questions = Array.isArray(data?.questions)
        ? data.questions.map((q) => {
            const position = Number(q?.position || 0);
            const rawId = q?.questionId ?? q?.question_id ?? q?.id ?? resolvedIdsByPosition?.get(position) ?? null;
            const questionId = typeof rawId === 'string' && UUID_RE.test(rawId.trim())
                ? rawId.trim().toLowerCase()
                : null;
            return {
                id: questionId,
                questionId,
                position,
                questionText: typeof q?.questionText === 'string' ? q.questionText : '',
                options: Array.isArray(q?.options) ? q.options : [],
                category: typeof q?.category === 'string' ? q.category : 'general',
            };
        })
        : [];
    return {
        success: true,
        clubTournamentId: data.clubTournamentId,
        title: data.title,
        status: data.status,
        questionCount: Number(data.questionCount || questions.length),
        alreadySubmitted: Boolean(data.alreadySubmitted),
        questions,
    };
}

async function resolveMissingClubQuestionIds(client, rawQuestions) {
    const resolved = new Map();
    if (!client || typeof client.from !== 'function' || !Array.isArray(rawQuestions)) {
        return resolved;
    }
    const missing = rawQuestions.filter((q) => {
        const existing = q?.questionId ?? q?.question_id ?? q?.id ?? null;
        return !(typeof existing === 'string' && UUID_RE.test(existing.trim()))
            && typeof q?.questionText === 'string'
            && q.questionText.trim().length > 0;
    });
    if (missing.length === 0) return resolved;

    const lookups = await Promise.all(
        missing.map((q) => Promise.resolve(
            client
                .from('trivia_questions')
                .select('id')
                .eq('question', q.questionText)
                .limit(1)
                .maybeSingle(),
        ).catch(() => ({ data: null, error: null }))),
    );
    for (let i = 0; i < missing.length; i += 1) {
        const foundId = lookups[i]?.data?.id;
        if (typeof foundId === 'string' && UUID_RE.test(foundId.trim())) {
            resolved.set(Number(missing[i]?.position || 0), foundId.trim().toLowerCase());
        }
    }
    return resolved;
}

export default async function handler(req, res) {
    res.setHeader('Cache-Control', 'private, no-store, max-age=0');
    res.setHeader('Allow', 'GET, POST');

    if (req.method !== 'GET' && req.method !== 'POST') {
        return res.status(405).json({ success: false, error: 'method_not_allowed' });
    }
    if (!applyRateLimit(req, res, req.method === 'GET' ? LIMITS.read : LIMITS.write)) return undefined;

    let client;
    try {
        client = serviceClient();
    } catch (error) {
        try { reportApiError(error, { route: 'trivia/club-nights', operation: 'service_client' }); } catch (_) {}
        return res.status(503).json({ success: false, error: 'server_configuration_unavailable' });
    }

    let userId = null;
    try {
        const { user, error: authError } = await getServerUserWithFallback(req, client);
        if (authError || !user?.id) {
            return res.status(401).json({ success: false, error: 'authentication_required' });
        }
        userId = user.id;

        if (req.method === 'GET') {
            const rawTournamentId = typeof req.query?.tournamentId === 'string' ? req.query.tournamentId.trim() : '';
            const rawView = typeof req.query?.view === 'string' ? req.query.view.trim().toLowerCase() : '';

            if (rawTournamentId || rawView) {
                if (!UUID_RE.test(rawTournamentId)) {
                    return res.status(400).json({ success: false, error: 'invalid_club_tournament_id' });
                }
                if (!VALID_GET_VIEWS.has(rawView)) {
                    return res.status(400).json({ success: false, error: 'invalid_view' });
                }

                if (rawView === 'questions') {
                    const { data, error } = await client.rpc('trivia_club_tournament_questions_v1', {
                        p_user_id: user.id,
                        p_club_tournament_id: rawTournamentId,
                    });
                    if (error) {
                        try { reportApiError(error, { route: 'trivia/club-nights', operation: 'questions', userId: user.id, clubTournamentId: rawTournamentId }); } catch (_) {}
                        return res.status(500).json({ success: false, error: 'club_night_questions_failed' });
                    }
                    if (!data || data.success !== true) {
                        const code = data?.error || 'club_night_questions_failed';
                        return res.status(mapDomainErrorStatus(code)).json({ success: false, error: code });
                    }
                    const resolvedIds = await resolveMissingClubQuestionIds(client, data.questions);
                    return res.status(200).json(sanitizeAnswerFreeQuestions(data, resolvedIds));
                }

                const { data, error } = await client.rpc('trivia_club_tournament_results_v1', {
                    p_user_id: user.id,
                    p_club_tournament_id: rawTournamentId,
                });
                if (error) {
                    try { reportApiError(error, { route: 'trivia/club-nights', operation: 'results', userId: user.id, clubTournamentId: rawTournamentId }); } catch (_) {}
                    return res.status(500).json({ success: false, error: 'club_night_results_failed' });
                }
                if (!data || data.success !== true) {
                    const code = data?.error || 'club_night_results_failed';
                    return res.status(mapDomainErrorStatus(code)).json({ success: false, error: code });
                }
                if (data.status !== 'settled') {
                    return res.status(200).json({ ...data, champion: null, review: null });
                }
                const items = Array.isArray(data.items)
                ? data.items.map((item) => ({
                    ...item,
                    recurrence: inferRecurrenceFromTitle(item?.title, item?.recurrence || null),
                }))
                : data.items;
            return res.status(200).json({
                ...data,
                ...(Array.isArray(items) ? { items } : {}),
            });
            }

            const limitRaw = Number(req.query?.limit);
            const limit = Number.isFinite(limitRaw)
                ? Math.min(Math.max(Math.trunc(limitRaw), 1), 50)
                : 20;

            const { data, error } = await client.rpc('trivia_club_tournament_list_v1', {
                p_user_id: user.id,
                p_limit: limit,
            });
            if (error) {
                try { reportApiError(error, { route: 'trivia/club-nights', operation: 'list', userId: user.id }); } catch (_) {}
                return res.status(500).json({ success: false, error: 'club_nights_list_failed' });
            }
            if (!data || data.success !== true) {
                const code = data?.error || 'club_nights_list_failed';
                return res.status(mapDomainErrorStatus(code)).json({ success: false, error: code });
            }
            const items = Array.isArray(data.items)
                ? data.items.map((item) => ({
                    ...item,
                    recurrence: inferRecurrenceFromTitle(item?.title, item?.recurrence || null),
                }))
                : data.items;
            return res.status(200).json({
                ...data,
                ...(Array.isArray(items) ? { items } : {}),
            });
        }

        const body = req.body && typeof req.body === 'object' ? req.body : {};
        const action = typeof body.action === 'string' ? body.action.trim().toLowerCase() : '';
        if (!VALID_ACTIONS.has(action)) {
            return res.status(400).json({ success: false, error: 'invalid_action' });
        }

        if (action === 'create') {
            const clubId = typeof body.clubId === 'string' ? body.clubId.trim() : '';
            if (!UUID_RE.test(clubId)) {
                return res.status(400).json({ success: false, error: 'invalid_club_id' });
            }

            const title = typeof body.title === 'string' ? body.title.trim() : '';
            if (title.length < 3 || title.length > 80) {
                return res.status(400).json({ success: false, error: 'invalid_title' });
            }

            const rawEntryFee = body.entryFee === undefined || body.entryFee === null || body.entryFee === ''
                ? 0
                : Number(body.entryFee);
            if (!Number.isInteger(rawEntryFee) || !VALID_ENTRY_FEES.has(rawEntryFee)) {
                return res.status(400).json({ success: false, error: 'invalid_entry_fee' });
            }
            if (rawEntryFee !== 0) {
                return res.status(400).json({
                    success: false,
                    error: 'paid_club_escrow_not_enabled',
                    message: 'Private Club Trivia Nights V1 Supports Free-Roll Bragging-Rights Events Only (0 Diamonds).',
                });
            }

            const rawMaxPlayers = body.maxPlayers === undefined || body.maxPlayers === null || body.maxPlayers === ''
                ? 64
                : Number(body.maxPlayers);
            if (!Number.isInteger(rawMaxPlayers) || rawMaxPlayers < 4 || rawMaxPlayers > 256) {
                return res.status(400).json({ success: false, error: 'invalid_max_players' });
            }

            const rawQuestionCount = body.questionCount === undefined || body.questionCount === null || body.questionCount === ''
                ? 10
                : Number(body.questionCount);
            if (!Number.isInteger(rawQuestionCount) || !VALID_QUESTION_COUNTS.has(rawQuestionCount)) {
                return res.status(400).json({ success: false, error: 'invalid_question_count' });
            }

            const rawStart = typeof body.scheduledStartAt === 'string' ? body.scheduledStartAt.trim() : '';
            const startMs = Date.parse(rawStart);
            if (!rawStart || !Number.isFinite(startMs)) {
                return res.status(400).json({ success: false, error: 'invalid_scheduled_start_at' });
            }
            const nowMs = Date.now();
            if (startMs <= nowMs + 2 * 60 * 1000) {
                return res.status(400).json({ success: false, error: 'scheduled_start_must_be_future' });
            }
            if (startMs > nowMs + 30 * 24 * 60 * 60 * 1000) {
                return res.status(400).json({ success: false, error: 'scheduled_start_too_far' });
            }

            const recurrence = normalizeRecurrence(body.recurrence);
            if (!recurrence) {
                return res.status(400).json({ success: false, error: 'invalid_recurrence' });
            }
            const persistedTitle = encodeRecurrenceInTitle(title, recurrence);

            const { data, error } = await client.rpc('trivia_club_tournament_create_v1', {
                p_host_user_id: user.id,
                p_club_id: clubId,
                p_title: persistedTitle,
                p_scheduled_start_at: new Date(startMs).toISOString(),
                p_entry_fee: 0,
                p_max_players: rawMaxPlayers,
                p_question_count: rawQuestionCount,
            });
            if (error) {
                try { reportApiError(error, { route: 'trivia/club-nights', operation: 'create', userId: user.id, clubId }); } catch (_) {}
                return res.status(500).json({ success: false, error: 'club_night_create_failed' });
            }
            if (!data || data.success !== true) {
                const code = data?.error || 'club_night_create_failed';
                return res.status(mapDomainErrorStatus(code)).json({
                    success: false,
                    error: code,
                    ...(data?.message ? { message: data.message } : {}),
                });
            }
            return res.status(201).json({
                ...data,
                recurrence,
                ...(data.tournament && typeof data.tournament === 'object'
                    ? { tournament: { ...data.tournament, recurrence } }
                    : {}),
            });
        }

        const clubTournamentId = typeof body.clubTournamentId === 'string' ? body.clubTournamentId.trim() : '';
        if (!UUID_RE.test(clubTournamentId)) {
            return res.status(400).json({ success: false, error: 'invalid_club_tournament_id' });
        }

        if (action === 'join' || action === 'leave') {
            const { data, error } = await client.rpc('trivia_club_tournament_join_v1', {
                p_user_id: user.id,
                p_club_tournament_id: clubTournamentId,
                p_action: action,
            });
            if (error) {
                try { reportApiError(error, { route: 'trivia/club-nights', operation: action, userId: user.id, clubTournamentId }); } catch (_) {}
                return res.status(500).json({ success: false, error: 'club_night_join_failed' });
            }
            if (!data || data.success !== true) {
                const code = data?.error || 'club_night_join_failed';
                return res.status(mapDomainErrorStatus(code)).json({ success: false, error: code });
            }
            const items = Array.isArray(data.items)
                ? data.items.map((item) => ({
                    ...item,
                    recurrence: inferRecurrenceFromTitle(item?.title, item?.recurrence || null),
                }))
                : data.items;
            return res.status(200).json({
                ...data,
                ...(Array.isArray(items) ? { items } : {}),
            });
        }

        if (action === 'start') {
            const { data, error } = await client.rpc('trivia_club_tournament_start_v1', {
                p_host_user_id: user.id,
                p_club_tournament_id: clubTournamentId,
            });
            if (error) {
                try { reportApiError(error, { route: 'trivia/club-nights', operation: 'start', userId: user.id, clubTournamentId }); } catch (_) {}
                return res.status(500).json({ success: false, error: 'club_night_start_failed' });
            }
            if (!data || data.success !== true) {
                const code = data?.error || 'club_night_start_failed';
                return res.status(mapDomainErrorStatus(code)).json({
                    success: false,
                    error: code,
                    ...(Number.isFinite(data?.entrantCount) ? { entrantCount: data.entrantCount } : {}),
                    ...(Number.isFinite(data?.minimumEntrants) ? { minimumEntrants: data.minimumEntrants } : {}),
                });
            }
            const items = Array.isArray(data.items)
                ? data.items.map((item) => ({
                    ...item,
                    recurrence: inferRecurrenceFromTitle(item?.title, item?.recurrence || null),
                }))
                : data.items;
            return res.status(200).json({
                ...data,
                ...(Array.isArray(items) ? { items } : {}),
            });
        }

        if (action === 'submit') {
            if (!Array.isArray(body.answers) || body.answers.length === 0 || body.answers.length > 20) {
                return res.status(400).json({ success: false, error: 'invalid_answers' });
            }
            const normalizedAnswers = [];
            for (const entry of body.answers) {
                if (entry === null || entry === undefined) {
                    normalizedAnswers.push(-1);
                } else if (Number.isInteger(entry) && entry >= -1 && entry <= 7) {
                    normalizedAnswers.push(entry);
                } else {
                    return res.status(400).json({ success: false, error: 'invalid_answers' });
                }
            }

            // Server SQL computes authoritative elapsed wall time from questions_fetched_at;
            // client-supplied elapsedMs is never trusted.
            const { data, error } = await client.rpc('trivia_club_tournament_submit_v1', {
                p_user_id: user.id,
                p_club_tournament_id: clubTournamentId,
                p_answers: normalizedAnswers,
                p_elapsed_ms: 0,
            });
            if (error) {
                try { reportApiError(error, { route: 'trivia/club-nights', operation: 'submit', userId: user.id, clubTournamentId }); } catch (_) {}
                return res.status(500).json({ success: false, error: 'club_night_submit_failed' });
            }
            if (!data || data.success !== true) {
                const code = data?.error || 'club_night_submit_failed';
                return res.status(mapDomainErrorStatus(code)).json({ success: false, error: code });
            }
            const items = Array.isArray(data.items)
                ? data.items.map((item) => ({
                    ...item,
                    recurrence: inferRecurrenceFromTitle(item?.title, item?.recurrence || null),
                }))
                : data.items;
            return res.status(200).json({
                ...data,
                ...(Array.isArray(items) ? { items } : {}),
            });
        }

        if (action === 'complete') {
            const { data, error } = await client.rpc('trivia_club_tournament_complete_v1', {
                p_host_user_id: user.id,
                p_club_tournament_id: clubTournamentId,
            });
            if (error) {
                try { reportApiError(error, { route: 'trivia/club-nights', operation: 'complete', userId: user.id, clubTournamentId }); } catch (_) {}
                return res.status(500).json({ success: false, error: 'club_night_complete_failed' });
            }
            if (!data || data.success !== true) {
                const code = data?.error || 'club_night_complete_failed';
                return res.status(mapDomainErrorStatus(code)).json({ success: false, error: code });
            }
            const items = Array.isArray(data.items)
                ? data.items.map((item) => ({
                    ...item,
                    recurrence: inferRecurrenceFromTitle(item?.title, item?.recurrence || null),
                }))
                : data.items;
            return res.status(200).json({
                ...data,
                ...(Array.isArray(items) ? { items } : {}),
            });
        }

        const { data, error } = await client.rpc('trivia_club_tournament_cancel_v1', {
            p_host_user_id: user.id,
            p_club_tournament_id: clubTournamentId,
        });
        if (error) {
            try { reportApiError(error, { route: 'trivia/club-nights', operation: 'cancel', userId: user.id, clubTournamentId }); } catch (_) {}
            return res.status(500).json({ success: false, error: 'club_night_cancel_failed' });
        }
        if (!data || data.success !== true) {
            const code = data?.error || 'club_night_cancel_failed';
            return res.status(mapDomainErrorStatus(code)).json({ success: false, error: code });
        }
        return res.status(200).json(data);
    } catch (error) {
        try { reportApiError(error, { route: 'trivia/club-nights', userId }); } catch (_) {}
        if (!res.headersSent) {
            return res.status(500).json({ success: false, error: 'internal_error' });
        }
        return undefined;
    }
}
