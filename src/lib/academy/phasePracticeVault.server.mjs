/**
 * END-OF-PHASE PRACTICE SESSION -> MISTAKE VAULT (server only)
 * ===========================================================================
 * The Mistake Vault (public.academy_review_queue) holds graded questions, and
 * the Beginner Leak Radar is computed from those rows (concept_tag,
 * review_lesson_id, miss_count). A practice-table mistake is not a question,
 * so each missed lesson enters the vault as that lesson's own course quiz
 * question: the warm-up then re-asks exactly what the lesson teaches, and the
 * leak radar links the same lesson.
 *
 * Nothing is trusted from the client except which action was chosen on which
 * street of which scripted hand. The server re-grades the session from the
 * pack (gradePhasePracticeSession). Writes are idempotent: a lesson card that
 * is already active in the vault is left alone, so a replayed request cannot
 * inflate a miss count; only a card the learner had mastered is reopened.
 * No Diamonds, streaks or badges are touched: practice is client-played.
 * ===========================================================================
 */

import { COURSE_QUIZ_BANKS } from '../../content/academy/questionBank.server.js';
import { nextLeitnerState } from './academyEngine.server.js';
import { gradePhasePracticeSession } from './phasePracticeReview.mjs';
import { isPhasePracticePackId } from '../../components/training/academy/labs/phasePracticePacks.js';

const VAULT_QUESTION_BY_LESSON = (() => {
  const map = new Map();
  for (const [courseId, questions] of Object.entries(COURSE_QUIZ_BANKS)) {
    for (const question of questions) {
      if (question.reviewLessonId && !map.has(question.reviewLessonId)) {
        map.set(question.reviewLessonId, {
          questionId: question.id,
          targetId: courseId,
          conceptTag: question.conceptTag || 'fundamentals',
          lessonId: question.reviewLessonId,
        });
      }
    }
  }
  return map;
})();

/** The course quiz question that stands for a lesson in the Mistake Vault, or null. */
export function vaultQuestionForLesson(lessonId) {
  return VAULT_QUESTION_BY_LESSON.get(lessonId) || null;
}

/**
 * Rows to upsert for the missed lessons of a graded session.
 * existingRows: the learner's current vault rows for the candidate questions.
 */
export function planPracticeVaultWrites({ userId, grading, existingRows = [], now = new Date() }) {
  const existing = new Map((existingRows || []).map((row) => [row.question_id, row]));
  const nowIso = now.toISOString();
  const upserts = [];
  const added = [];
  const alreadyQueued = [];
  for (const miss of grading?.mistakesByLesson || []) {
    const vaultQuestion = vaultQuestionForLesson(miss.lessonId);
    if (!vaultQuestion) continue;
    const row = existing.get(vaultQuestion.questionId);
    if (row && !row.mastered_at) {
      alreadyQueued.push({ lessonId: miss.lessonId, questionId: vaultQuestion.questionId });
      continue;
    }
    const next = nextLeitnerState(row || null, false, now);
    upserts.push({
      user_id: userId,
      question_id: vaultQuestion.questionId,
      target_id: row?.target_id || vaultQuestion.targetId,
      concept_tag: vaultQuestion.conceptTag,
      review_lesson_id: vaultQuestion.lessonId,
      leitner_box: next.leitner_box,
      miss_count: next.miss_count,
      next_review_at: next.next_review_at,
      mastered_at: next.mastered_at,
      updated_at: nowIso,
    });
    added.push({ lessonId: miss.lessonId, questionId: vaultQuestion.questionId });
  }
  return { upserts, added, alreadyQueued };
}

/**
 * POST /api/training/academy/practice-session
 * Body: { session: 'phase-1' .. 'phase-4', decisions: [{ handId, street, action }] }
 * deps: { supabase, getUser(req, supabase), rateLimit(req, res), reportError, now }
 */
export function createPhasePracticeSessionHandler(deps = {}) {
  return async function handler(req, res) {
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('Vary', 'Authorization');
    if (req.method !== 'POST') {
      res.setHeader('Allow', 'POST');
      return res.status(405).json({ success: false, error: 'Method not allowed' });
    }
    if (deps.rateLimit && !deps.rateLimit(req, res)) return undefined;

    const token = String(req.headers?.authorization || '').replace(/^Bearer\s+/i, '');
    if (!token) return res.status(401).json({ success: false, error: 'Authentication required' });

    let supabase;
    let user;
    try {
      supabase = typeof deps.supabase === 'function' ? deps.supabase() : deps.supabase;
      const resolved = await deps.getUser(req, supabase);
      user = resolved?.user;
      if (resolved?.error || !user?.id) {
        return res.status(401).json({ success: false, error: 'Invalid token' });
      }
    } catch {
      return res.status(401).json({ success: false, error: 'Invalid token' });
    }

    const body = req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : {};
    const packId = typeof body.session === 'string' ? body.session : '';
    if (!isPhasePracticePackId(packId)) {
      return res.status(400).json({ success: false, error: 'Unknown practice session' });
    }
    const grading = gradePhasePracticeSession(packId, body.decisions);
    if (grading.totalCount === 0) {
      return res.status(400).json({ success: false, error: 'No practice decisions to review' });
    }

    const now = deps.now ? new Date(deps.now) : new Date();
    const candidateIds = grading.mistakesByLesson
      .map((miss) => vaultQuestionForLesson(miss.lessonId)?.questionId)
      .filter(Boolean);

    let vault = { status: 'saved', added: [], alreadyQueued: [] };
    if (candidateIds.length > 0) {
      try {
        const { data: existingRows, error: readError } = await supabase
          .from('academy_review_queue')
          .select('question_id, target_id, leitner_box, miss_count, next_review_at, mastered_at')
          .eq('user_id', user.id)
          // in-list: bounded one question per missed lesson of a single phase (a phase has 20 lessons)
          .in('question_id', candidateIds);
        if (readError) throw readError;
        const plan = planPracticeVaultWrites({ userId: user.id, grading, existingRows, now });
        if (plan.upserts.length > 0) {
          const { error: writeError } = await supabase
            .from('academy_review_queue')
            .upsert(plan.upserts, { onConflict: 'user_id,question_id' });
          if (writeError) throw writeError;
        }
        vault = { status: 'saved', added: plan.added, alreadyQueued: plan.alreadyQueued };
      } catch (error) {
        try {
          deps.reportError?.(error, req);
        } catch {
          // Reporting must never block the learner's review.
        }
        vault = { status: 'failed', added: [], alreadyQueued: [] };
      }
    }

    return res.status(200).json({ success: true, grading, vault });
  };
}
