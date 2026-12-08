export function labBestKey(labKey, userId) {
  // Existing unscoped records belong to the shared device.
  return userId ? labKey + ':learner:' + encodeURIComponent(userId) : labKey;
}

export function placementDraftKey(userId, questions) {
  if (!userId || !questions.length) return null;
  const versions = questions.map(q => q.versionId || [q.id, q.prompt, ...q.options.map(o => o.id + o.label)].join('|'));
  return 'sp_academy_placement_v2:' + encodeURIComponent(userId) + ':' + JSON.stringify(versions);
}

export function recoverPlacement(raw, questions) {
  if (!raw || !questions.length) return null;
  try {
    const saved = JSON.parse(raw);
    const answers = {};
    for (const q of questions) {
      if (q.options.some(o => o.id === saved.answers?.[q.id])) answers[q.id] = saved.answers[q.id];
    }
    const firstOpen = questions.findIndex(q => !answers[q.id]);
    const last = firstOpen === -1 ? questions.length - 1 : firstOpen;
    const index = Math.max(0, Math.min(Number.isInteger(saved.index) ? saved.index : 0, last));
    return Object.keys(answers).length || index ? { answers, index } : null;
  } catch {
    return null;
  }
}
