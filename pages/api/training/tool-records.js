import { getServerUserWithFallback } from '../../../src/lib/serverAuth';
import { createClient } from '../../../src/lib/supabaseServerClient';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { TOOL_RECORDS_SAVE } from '../../../src/lib/requestPace/pacedRouteBudget.mjs';
import { withTiming, withTrainingQueryTimeout } from '../../../src/utils/trainingApiUtils';
import { verifyTrainingDuelToken } from '../../../src/lib/training/gradingReceipt.mjs';

let _supabase = null;
function getSupabase() {
  if (!_supabase) {
    _supabase = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL,
      process.env.SUPABASE_SERVICE_ROLE_KEY
    );
  }
  return _supabase;
}

const SAFE_ID = /^[a-z0-9][a-z0-9_-]{0,79}$/i;
const SAFE_KEY = /^[a-z0-9][a-z0-9_.:-]{0,159}$/i;

function validObject(value) {
  return value && typeof value === 'object' && !Array.isArray(value);
}

export default async function handler(req, res) {
  withTiming(res);
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('Vary', 'Authorization');

  if (!['GET', 'POST', 'DELETE'].includes(req.method)) {
    res.setHeader('Allow', 'GET, POST, DELETE');
    return res.status(405).json({ success: false, error: 'Method not allowed' });
  }

  const limitGroup = req.method === 'GET' ? LIMITS.read : TOOL_RECORDS_SAVE.limit;
  const readToolScope = req.method === 'GET'
    ? (req.query?.toolId || req.query?.toolKey || req.query?.tool_id || '')
    : '';
  const writeToolScope = req.method !== 'GET'
    ? (req.body?.toolId || req.body?.toolKey || req.body?.tool_id || req.query?.toolId || req.query?.toolKey || req.query?.tool_id || '')
    : '';
  const scopedLimit = req.method === 'GET'
    ? (typeof readToolScope === 'string' && SAFE_ID.test(readToolScope)
        ? { ...limitGroup, scope: `tool-records:read:${readToolScope.toLowerCase()}` }
        : limitGroup)
    : (typeof writeToolScope === 'string' && SAFE_ID.test(writeToolScope)
        ? { ...limitGroup, scope: `tool-records:${writeToolScope.toLowerCase()}` }
        : limitGroup);
  if (!applyRateLimit(req, res, scopedLimit)) return;

  const token = req.headers.authorization?.replace('Bearer ', '');
  if (!token) return res.status(401).json({ success: false, error: 'Auth required' });

  try {
    const { user, error: authError, status: authStatus } = await getServerUserWithFallback(req, getSupabase());
    if (authStatus === 503) {
      return res.status(503).json({ success: false, error: 'Authentication service is temporarily unavailable' });
    }
    if (authError || !user) return res.status(401).json({ success: false, error: 'Invalid token' });

    if (req.method === 'GET') {
      const toolId = String(req.query.toolId || req.query.toolKey || req.query.tool_id || '');
      const recordType = (req.query.recordType || req.query.record_type)
        ? String(req.query.recordType || req.query.record_type)
        : '';
      const duelToken = typeof req.query.duelToken === 'string' ? req.query.duelToken.trim() : '';
      const limit = Math.min(100, Math.max(1, Number.parseInt(req.query.limit, 10) || 50));
      if (!SAFE_ID.test(toolId) || (recordType && !SAFE_ID.test(recordType))) {
        return res.status(400).json({ success: false, error: 'Invalid tool or record type' });
      }

      if (toolId === 'async-duel' && duelToken) {
        const duelPayload = verifyTrainingDuelToken(duelToken);
        if (!duelPayload) {
          return res.status(400).json({
            success: false,
            error: 'Invalid or expired duel challenge token.',
            code: 'TRAINING_DUEL_TOKEN_INVALID',
          });
        }
        const escapedDuelId = String(duelPayload.duelId || '').replace(/[\\%_]/g, (ch) => `\\${ch}`);
        const { data: duelRows, error: duelErr } = await withTrainingQueryTimeout(
          getSupabase()
            .from('training_tool_records')
            .select('id, user_id, record_key, data, created_at, updated_at')
            .eq('tool_id', 'async-duel')
            .like('record_key', `${escapedDuelId}:%`)
            .order('created_at', { ascending: true })
            .limit(20),
          6_500,
          'TRAINING_TOOL_RECORDS_TIMEOUT',
        );
        if (duelErr) throw duelErr;

        const exactDuelPrefix = `${duelPayload.duelId}:`;
        const participants = (Array.isArray(duelRows) ? duelRows : []).filter(
          (r) => typeof r?.record_key === 'string' && r.record_key.startsWith(exactDuelPrefix)
        );
        const allParticipantAttemptIds = Array.from(
          new Set(
            [
              duelPayload.challengerAttemptId,
              ...participants.map((r) => r?.data?.attemptId),
            ]
              .map((x) => String(x || '').trim())
              .filter(Boolean)
          )
        );

        let answerRows = [];
        if (allParticipantAttemptIds.length > 0) {
          const { data: answers, error: ansErr } = await getSupabase()
            .from('training_answers')
            .select('attempt_id, user_id, question_id, hand_ordinal, answer_id, is_correct, ev_loss, ev_loss_measured, classification, selected_frequency, optimal_frequency, solver_verified')
            .in('attempt_id', allParticipantAttemptIds.slice(0, 10))
            .order('hand_ordinal', { ascending: true })
            .limit(200);
          if (ansErr) throw ansErr;
          answerRows = Array.isArray(answers) ? answers : [];
        }

        const countAnswersForAttempt = (attId, participantUserId) =>
          attId && participantUserId
            ? answerRows.filter(
                (row) =>
                  String(row.attempt_id) === String(attId) &&
                  String(row.user_id) === String(participantUserId)
              ).length
            : 0;

        const challengerUserId = String(duelPayload.challengerId || duelPayload.challengerUserId || '');
        const challengerCandidates = participants.filter(
          (r) =>
            String(r?.data?.role || '') !== 'opponent' &&
            ((challengerUserId && String(r?.user_id || '') === challengerUserId) ||
              String(r?.data?.role || '') === 'challenger' ||
              String(r?.data?.attemptId || '') === String(duelPayload.challengerAttemptId || ''))
        );
        // Prefer the challenger attempt that actually has recorded answers owned by that participant
        const challengerRecord =
          challengerCandidates.find((r) => countAnswersForAttempt(r?.data?.attemptId, r?.user_id) > 0) ||
          challengerCandidates[0] ||
          participants.find((r) => String(r?.data?.role || '') !== 'opponent') ||
          participants[0] ||
          null;

        const effectiveChallengerUserId = String(challengerRecord?.user_id || challengerUserId || '');
        const challengerAttemptId = String(
          challengerRecord?.data?.attemptId || duelPayload.challengerAttemptId || ''
        );

        const opponentCandidates = participants.filter(
          (r) =>
            r?.data?.attemptId &&
            String(r.data.attemptId) !== challengerAttemptId &&
            (String(r?.data?.role || '') === 'opponent' ||
              (String(r.data.attemptId) !== String(duelPayload.challengerAttemptId || '') &&
                effectiveChallengerUserId &&
                String(r?.user_id || '') !== effectiveChallengerUserId))
        );
        const opponentRecord =
          opponentCandidates.find(
            (r) =>
              effectiveChallengerUserId &&
              String(r?.user_id || '') !== effectiveChallengerUserId &&
              countAnswersForAttempt(r?.data?.attemptId, r?.user_id) > 0
          ) ||
          opponentCandidates.find(
            (r) =>
              String(r?.data?.role || '') === 'opponent' &&
              countAnswersForAttempt(r?.data?.attemptId, r?.user_id) > 0
          ) ||
          opponentCandidates.find((r) => countAnswersForAttempt(r?.data?.attemptId, r?.user_id) > 0) ||
          opponentCandidates.find(
            (r) => effectiveChallengerUserId && String(r?.user_id || '') !== effectiveChallengerUserId
          ) ||
          opponentCandidates.find((r) => String(r?.data?.role || '') === 'opponent') ||
          opponentCandidates[0] ||
          null;

        const effectiveOpponentUserId = String(opponentRecord?.user_id || '');
        const opponentAttemptId = String(opponentRecord?.data?.attemptId || '');

        const requiredHands = Math.max(
          1,
          Number(duelPayload.targetHands || (Array.isArray(duelPayload.questionIds) && duelPayload.questionIds.length) || 10)
        );
        const lockedQuestionSet = new Set(
          (Array.isArray(duelPayload.questionIds) ? duelPayload.questionIds : []).map(String)
        );

        const measuredEvLossFor = (r) =>
          r.solver_verified === true &&
          r.ev_loss_measured === true &&
          r.ev_loss !== null &&
          r.ev_loss !== undefined &&
          Number.isFinite(Number(r.ev_loss))
            ? Math.max(0, Number(r.ev_loss))
            : null;

        const buildPlayerSummary = (attemptId, participantUserId, fallbackName, roleLabel) => {
          const rowsForAttempt =
            attemptId && participantUserId
              ? answerRows.filter(
                  (row) =>
                    String(row.attempt_id) === String(attemptId) &&
                    String(row.user_id) === String(participantUserId)
                )
              : [];
          const byQuestion = new Map();
          for (const row of rowsForAttempt) {
            const qId = String(row.question_id || '');
            if (lockedQuestionSet.size > 0 && qId && !lockedQuestionSet.has(qId)) {
              continue;
            }
            const key = String(row.question_id || row.hand_ordinal);
            if (!byQuestion.has(key)) byQuestion.set(key, row);
          }
          const uniqueAnswers = Array.from(byQuestion.values()).slice(0, requiredHands);
          const handsAnswered = uniqueAnswers.length;
          const correctCount = uniqueAnswers.filter((r) => Boolean(r.is_correct)).length;
          const totalEvLoss = Number(
            uniqueAnswers.reduce((sum, r) => sum + (measuredEvLossFor(r) ?? 0), 0).toFixed(2)
          );
          const accuracyPct = handsAnswered > 0
            ? Math.round((correctCount / handsAnswered) * 100)
            : 0;
          const isSelfParticipant = Boolean(participantUserId && String(participantUserId) === String(user.id));
          return {
            role: roleLabel,
            name: fallbackName,
            attemptId: isSelfParticipant ? (attemptId || null) : null,
            handsAnswered,
            correctCount,
            accuracyPct,
            totalEvLoss,
            avgEvLoss: handsAnswered > 0 ? Number((totalEvLoss / handsAnswered).toFixed(2)) : 0,
            grades: uniqueAnswers.map((r) => {
              const evLossVal = measuredEvLossFor(r);
              return {
                questionId: r.question_id,
                handOrdinal: r.hand_ordinal,
                answerId: r.answer_id,
                isCorrect: Boolean(r.is_correct),
                evLoss: evLossVal ?? 0,
                evLossMeasured: evLossVal !== null,
                classification: r.classification || (r.is_correct ? 'best' : 'mistake'),
                solverVerified: Boolean(r.solver_verified),
              };
            }),
          };
        };

        const challengerSummary = buildPlayerSummary(
          challengerAttemptId,
          effectiveChallengerUserId,
          challengerRecord?.data?.participantName || duelPayload.challengerName || 'Challenger',
          'Challenger'
        );
        const opponentSummary = buildPlayerSummary(
          opponentAttemptId,
          effectiveOpponentUserId,
          opponentRecord?.data?.participantName || (opponentAttemptId ? 'Opponent' : 'Awaiting Opponent'),
          'Opponent'
        );

        let status = 'awaiting_opponent';
        let winner = null;
        if (challengerSummary.handsAnswered >= requiredHands && opponentSummary.handsAnswered >= requiredHands) {
          status = 'completed';
          if (challengerSummary.accuracyPct > opponentSummary.accuracyPct) {
            winner = 'Challenger';
          } else if (opponentSummary.accuracyPct > challengerSummary.accuracyPct) {
            winner = 'Opponent';
          } else if (challengerSummary.totalEvLoss < opponentSummary.totalEvLoss) {
            winner = 'Challenger';
          } else if (opponentSummary.totalEvLoss < challengerSummary.totalEvLoss) {
            winner = 'Opponent';
          } else {
            winner = 'Tie';
          }
        } else if (challengerSummary.handsAnswered > 0 || opponentSummary.handsAnswered > 0 || opponentAttemptId) {
          status = 'in_progress';
        }

        const sanitizedRecords = participants.map((r) => {
          const isSelf = String(r.user_id) === String(user.id);
          const role = String(
            r?.data?.role || (String(r.user_id) === effectiveChallengerUserId ? 'challenger' : 'opponent')
          );
          const participantName = typeof r?.data?.participantName === 'string'
            ? r.data.participantName.slice(0, 80)
            : (role === 'challenger' ? 'Challenger' : 'Opponent');
          return {
            id: r.id,
            role,
            participantName,
            isSelf,
            created_at: r.created_at,
            updated_at: r.updated_at,
            ...(isSelf ? { record_key: r.record_key, data: r.data } : {}),
          };
        });

        return res.status(200).json({
          success: true,
          duelScoreboard: {
            duelId: duelPayload.duelId,
            gameId: duelPayload.gameId,
            level: duelPayload.level,
            variant: duelPayload.variant || 'nlh',
            targetHands: requiredHands,
            questionIds: duelPayload.questionIds,
            status,
            winner,
            challenger: challengerSummary,
            opponent: opponentSummary,
          },
          records: sanitizedRecords,
          data: sanitizedRecords,
        });
      }

      let query = getSupabase()
        .from('training_tool_records')
        .select('id, tool_id, record_type, record_key, data, created_at, updated_at')
        .eq('user_id', user.id)
        .eq('tool_id', toolId)
        .order('updated_at', { ascending: false })
        .limit(limit);
      if (recordType) query = query.eq('record_type', recordType);
      const { data, error } = await query;
      if (error) throw error;
      const records = (data || []).map((row) => ({
        ...row,
        payload: row?.data ?? null,
      }));
      return res.status(200).json({ success: true, records, data: records });
    }

    if (req.method === 'POST') {
      const toolId = String(req.body?.toolId || req.body?.toolKey || req.body?.tool_id || '');
      if (toolId === 'academy-study-notes' && req.body?.expectedUserId && req.body.expectedUserId !== user.id) {
        return res.status(409).json({ success: false, error: 'The study account changed before this save.' });
      }
      const recordType = String(req.body?.recordType || req.body?.record_type || 'state');
      const rawData = validObject(req.body?.data)
        ? req.body.data
        : validObject(req.body?.payload)
          ? req.body.payload
          : null;
      const data = rawData
        ? {
            ...rawData,
            ...(req.body?.title ? { title: String(req.body.title).slice(0, 200) } : {}),
            ...(req.body?.summary ? { summary: String(req.body.summary).slice(0, 500) } : {}),
          }
        : null;
      let defaultRecordKey = `${recordType}_${Date.now()}`;
      if (toolId === 'async-duel' && typeof rawData?.duelToken === 'string') {
        const parsedDuel = verifyTrainingDuelToken(rawData.duelToken.trim());
        if (parsedDuel?.duelId) {
          defaultRecordKey = `${parsedDuel.duelId}:${user.id}`;
        }
      }
      const recordKey = String(req.body?.recordKey || req.body?.record_key || defaultRecordKey);
      if (!SAFE_ID.test(toolId) || !SAFE_ID.test(recordType) || !SAFE_KEY.test(recordKey)) {
        return res.status(400).json({ success: false, error: 'Invalid tool record identifiers' });
      }
      if (!validObject(data)) {
        return res.status(400).json({ success: false, error: 'data must be an object' });
      }
      if (JSON.stringify(data).length > 65536) {
        return res.status(413).json({ success: false, error: 'Tool record is too large' });
      }

      if (toolId === 'academy-study-notes' && recordKey === 'reader-position') {
        if (req.body?.expectedUserId !== user.id) {
          return res.status(409).json({ success: false, error: 'The reading account changed before this save.' });
        }
        const visit = data.lastVisited;
        const routeIds = [visit?.phaseId, visit?.courseId, visit?.lessonId];
        if (visit?.tab !== 'lesson' || !routeIds.every(id => typeof id === 'string' && SAFE_ID.test(id)) ||
            !Number.isSafeInteger(visit.readerPage) || visit.readerPage < 1 || !Number.isSafeInteger(visit.visitedAt) ||
            visit.visitedAt <= 0 || !Number.isFinite(new Date(visit.visitedAt).getTime())) {
          return res.status(400).json({ success: false, error: 'Invalid lesson bookmark.' });
        }
        const updatedAt = new Date(visit.visitedAt).toISOString();
        const bookmark = { data: { lastVisited: visit }, updated_at: updatedAt };
        const client = getSupabase();
        if (typeof client.rpc === 'function') {
          const { error: rpcErr } = await client.rpc('fn_upsert_academy_reader_position', {
            p_user_id: user.id,
            p_data: { lastVisited: visit },
            p_updated_at: updatedAt,
          });
          if (rpcErr) throw rpcErr;
          return res.status(200).json({ success: true });
        }
        const table = client.from('training_tool_records');
        const row = { user_id: user.id, tool_id: toolId, record_key: recordKey, record_type: recordKey, ...bookmark };
        const inserted = await table.upsert(row, {
          onConflict: 'user_id,tool_id,record_key', ignoreDuplicates: true,
        }).select('id');
        if (inserted.error) throw inserted.error;
        if (!inserted.data?.length) {
          // Check freshness in the database write itself; tabs can deliver their keepalives out of order.
          const updated = await table.update(bookmark).eq('user_id', user.id).eq('tool_id', toolId)
            .eq('record_key', recordKey).lt('updated_at', updatedAt);
          if (updated.error) throw updated.error;
        }
        return res.status(200).json({ success: true });
      }

      if (toolId === 'async-duel' && data?.attemptId !== undefined && data?.attemptId !== null && String(data.attemptId).trim() !== '') {
        const suppliedAttemptId = String(data.attemptId).trim();
        const { data: ownedAttempt, error: attemptErr } = await getSupabase()
          .from('training_attempts')
          .select('id, user_id')
          .eq('id', suppliedAttemptId)
          .eq('user_id', user.id)
          .maybeSingle();
        if (attemptErr) {
          return res.status(503).json({ success: false, error: 'Unable to verify duel attempt ownership' });
        }
        if (!ownedAttempt) {
          return res.status(403).json({
            success: false,
            error: 'Attempt does not belong to the authenticated player',
            code: 'DUEL_ATTEMPT_OWNERSHIP_MISMATCH',
          });
        }
      }

      const now = new Date().toISOString();
      const { data: saved, error } = await getSupabase()
        .from('training_tool_records')
        .upsert({
          user_id: user.id,
          tool_id: toolId,
          record_type: recordType,
          record_key: recordKey,
          data,
          updated_at: now,
        }, { onConflict: 'user_id,tool_id,record_key' })
        .select('id, tool_id, record_type, record_key, data, created_at, updated_at')
        .maybeSingle();
      if (error) throw error;
      if (!saved) throw new Error('Tool record write returned no row');
      return res.status(200).json({
        success: true,
        record: { ...saved, payload: saved.data },
      });
    }

    if (req.method === 'DELETE') {
      const toolId = String(
        req.body?.toolId || req.body?.toolKey || req.body?.tool_id
        || req.query?.toolId || req.query?.toolKey || req.query?.tool_id
        || ''
      );
      const recordKey = String(
        req.body?.recordKey || req.body?.record_key
        || req.query?.recordKey || req.query?.record_key
        || ''
      );
      if (!SAFE_ID.test(toolId) || !SAFE_KEY.test(recordKey)) {
        return res.status(400).json({ success: false, error: 'Invalid tool record identifiers' });
      }
      const { error } = await getSupabase()
        .from('training_tool_records')
        .delete()
        .eq('user_id', user.id)
        .eq('tool_id', toolId)
        .eq('record_key', recordKey);
      if (error) throw error;
      return res.status(200).json({ success: true });
    }

    res.setHeader('Allow', 'GET, POST, DELETE');
    return res.status(405).json({ success: false, error: 'Method not allowed' });
  } catch (error) {
    if (error?.code === 'TRAINING_TOOL_RECORDS_TIMEOUT') {
      return res.status(503).json({
        success: false,
        code: 'TRAINING_TOOL_RECORDS_TIMEOUT',
        error: 'Training tool records lookup timed out. Please retry shortly.',
      });
    }
    console.warn('[TrainingToolRecords]', error?.message || error);
    return res.status(500).json({ success: false, error: 'Training tool record request failed' });
  }
}
