// One reissued initial decision. The original attempt and the graded
// history remain untouched. Reuse the nonce and exact choice on retries.
export function skillReplay(miss, request, sessionId) {
  let question;
  let submission;
  let result;
  let complete;
  const invalid = () => { throw new Error('Unverified practice response'); };
  async function post(endpoint, payload) {
    const response = await request('/api/training/' + endpoint, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!response.ok) invalid();
    const data = await response.json();
    if (data?.success !== true) invalid();
    return data;
  }

  async function start() {
    const { gameId, level, parentAttemptId, id } = miss;
    const data = await post('reissue-questions', {
      gameId, level, sessionKind: 'replay', parentAttemptId, questionIds: [id], sessionId,
    });
    const q = data.questions?.[0];
    const signed = q?._gradingContext;
    if (data.gameId !== gameId || data.sessionKind !== 'replay' || data.sessionId !== sessionId
      || data.level !== level || data.targetHands !== 1 || data.questions?.length !== 1 || q?.id !== id
      || signed?.sessionId !== sessionId || signed.sessionKind !== 'replay' || signed.practiceOnly !== true
      || signed.attemptId !== data.attemptId || !signed.attemptId || signed.attemptId === parentAttemptId
      || !signed.receipt || !signed.snapshotKey || !signed.submissionId || signed.handOrdinal !== 1
      || signed.decisionOrdinal !== 1 || signed.sessionTargetHands !== 1 || signed.countsTowardCompletion !== true
      || !/^[a-f0-9]{64}$/i.test(q.policyChecksum) || typeof q.question !== 'string' || !q.question.trim()
      || !Array.isArray(q.options) || q.options.length < 2 || new Set(q.options.map(o => o.id)).size !== q.options.length
      || !q.options.every(o => typeof o.id === 'string' && o.id && typeof o.text === 'string' && o.text.trim())) invalid();
    question = q;
    return q;
  }
  async function answer(selectedAnswer) {
    if (!question || !question.options.some(o => o.id === selectedAnswer)
      || (submission && submission.selectedAnswer !== selectedAnswer)) invalid();
    const signed = question._gradingContext;
    const { submissionId, sessionId, attemptId, snapshotKey, handOrdinal,
      decisionOrdinal, countsTowardCompletion, practiceOnly } = signed;
    const identity = { submissionId, sessionId, attemptId, snapshotKey, handOrdinal,
      decisionOrdinal, countsTowardCompletion, practiceOnly };
    if (!submission) submission = {
      ...identity, gameId: miss.gameId, questionId: question.id, policyChecksum: question.policyChecksum,
      sessionKind: 'replay', sessionTargetHands: 1, gradingReceipt: signed.receipt, selectedAnswer,
      gradingMode: signed.difficultyMode,
    };
    if (!result) {
      const grade = await post('record-question', submission);
      if (!Object.entries(identity).every(([key, value]) => grade[key] === value)
        || typeof grade.evidence?.isCorrect !== 'boolean' || !grade.feedback) invalid();
      result = { correct: grade.evidence.isCorrect, explanation: grade.feedback.explanation,
        ptReview: typeof grade.feedback.ptReview === 'string' ? grade.feedback.ptReview : null };
    }
    if (!complete) {
      const saved = await post('save-progress', { attemptId });
      if (saved.attemptId !== attemptId || saved.practiceOnly !== true || saved.diamondsEarned !== 0) invalid();
      complete = true;
    }
    const projected = await post('save-session', { attemptId });
    if (projected.attemptId !== attemptId) invalid();
    return result;
  }
  return { start, answer };
}
