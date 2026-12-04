// Course labs can be reused by different courses and may emit an interim score.
export function courseLabRun(result, { courseId, phaseId, labId, mode }) {
  if (!result || !Number.isInteger(result.totalCount) || result.totalCount < 1
    || !Number.isInteger(result.correctCount) || result.correctCount < 0
    || result.correctCount > result.totalCount) return null;

  return {
    labId: result.labId || labId,
    mode: result.mode || mode || 'course_lab',
    tier: result.tier ?? null,
    totalCount: result.totalCount,
    correctCount: result.correctCount,
    accuracyPct: Math.round(100 * result.correctCount / result.totalCount),
    bestStreak: result.bestStreak ?? 0,
    durationSec: result.durationSec ?? 0,
    metadata: {
      ...result.metadata, courseId, phaseId, courseLabId: labId,
      source: 'course_player', completed: result.completed !== false,
    },
  };
}

export function addCompletedCourseLabs(byCourse, rows) {
  for (const row of rows) {
    const metadata = row.metadata;
    if (metadata?.source !== 'course_player' || metadata.completed === false) continue;
    const courseId = metadata.courseId;
    const labId = metadata.courseLabId || row.lab_id;
    if (typeof courseId !== 'string' || !/^course-[1-5]-[1-4]$/.test(courseId) || !labId) continue;
    const labs = byCourse[courseId] ||= [];
    if (!labs.includes(labId)) labs.push(labId);
  }
}
