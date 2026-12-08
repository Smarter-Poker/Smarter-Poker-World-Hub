import test from 'node:test';
import assert from 'node:assert/strict';
import { labBestKey, placementDraftKey, recoverPlacement } from '../src/lib/academy/learnerPractice.mjs';
import { collectAssessmentResults, summarizeAssessments, assessmentScoreLabel } from '../src/lib/academy/assessmentSummary.mjs';
import { buildCoachingDossierMarkdown } from '../src/lib/academy/academyPrefs.js';

test('practice separates accounts, restores only valid options and honors a changed question set', () => {
  const qs = [1, 2].map(i => ({ id: 'q' + i, versionId: 'v' + i, options: [{ id: 'a' }, { id: 'b' }] }));
  assert.equal(new Set(['first','second',null].map(u => labBestKey('record', u))).size, 3);
  assert.equal(labBestKey('record', null), 'record');
  assert.notEqual(placementDraftKey('a', qs), placementDraftKey('b', qs));
  assert.notEqual(placementDraftKey('a', qs), placementDraftKey('a', qs.toReversed()));
  assert.deepEqual(recoverPlacement(JSON.stringify({ index: 50, answers: {q1:'a',q2:'stale'} }), qs),
    { answers: {q1:'a'}, index: 1 });
  assert.equal(recoverPlacement('invalid', qs), null);
});

test('coach separates first submissions from best scores and includes the last of 40 notes and bookmarks', () => {
  const records = {};
  const quiz = { assessment_type:'course_quiz', target_id:'course-1-1', total_count:10 };
  for (const [date, correct] of [['2026-12-03',9],['2026-12-01',0],['2026-12-04',7]]) {
    collectAssessmentResults(records, {...quiz, graded_at:date, correct_count:correct});
  }
  collectAssessmentResults(records, {...quiz, assessment_type:'course_testout', graded_at:'2025-12-01', correct_count:10});
  const summary = summarizeAssessments(records);
  assert.equal(assessmentScoreLabel(summary.first), '0/10 (0%)');
  assert.equal(assessmentScoreLabel(summary.best), '9/10 (90%)');
  assert.equal(assessmentScoreLabel(summarizeAssessments({}).best), 'Not Yet Assessed');
  const report = buildCoachingDossierMarkdown({
    progress: {summary:{overallCompletionPct:15},assessedMastery:summary},
    notes:Array.from({length:40}, (_, i) => ({text:'My Note '+i})),
    bookmarks:Array.from({length:40}, (_, i) => ({title:'Bookmark '+i})),
  });
  for (const expected of ['My Note 39','Bookmark 39','Reading Completion: 15%', 'First Official Submissions: 0/10','Best Official Submissions: 9/10']) assert.ok(report.includes(expected));
});
