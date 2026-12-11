const isOfficial = row => row && (
  (row.assessment_type === 'course_quiz' && /^course-[1-5]-[1-4]$/.test(row.target_id)) ||
  (row.assessment_type === 'phase_exam' && /^phase-[1-5]$/.test(row.target_id)) ||
  (row.assessment_type === 'capstone' && row.target_id === 'capstone')
);

export function collectAssessmentResults(records, row) {
  if (!isOfficial(row) || !(row.total_count > 0) || !Number.isInteger(row.correct_count)) return;
  const result = { correct: row.correct_count, total: row.total_count, date: row.graded_at, id: row.id };
  const current = records[row.target_id] ||= { first: result, best: result };
  if (result.date < current.first.date || result.date === current.first.date && result.id < current.first.id) {
    current.first = result;
  }
  if (result.correct * current.best.total > current.best.correct * result.total) current.best = result;
}

export function summarizeAssessments(records) {
  const values = Object.values(records);
  const sum = which => values.reduce((s, record) => ({
    correct: s.correct + record[which].correct,
    total: s.total + record[which].total,
  }), { correct: 0, total: 0 });
  return { assessments: values.length, first: sum('first'), best: sum('best') };
}

export function assessmentScoreLabel(counts) {
  return counts?.total > 0 ? counts.correct + '/' + counts.total + ' (' +
    Math.round(100 * counts.correct / counts.total) + '%)' : 'Not Yet Assessed';
}
