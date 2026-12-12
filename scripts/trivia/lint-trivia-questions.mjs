#!/usr/bin/env node
/**
 * Pre-Publish Trivia Question Quality Linter CLI.
 *
 * Usage:
 *   node scripts/trivia/lint-trivia-questions.mjs --source=public-quizzes
 *   node scripts/trivia/lint-trivia-questions.mjs --file=path/to/questions.json
 *   node scripts/trivia/lint-trivia-questions.mjs --file=path/to/questions.json --check-poker-truth
 *   node scripts/trivia/lint-trivia-questions.mjs --source=public-quizzes --strict-warnings
 */
import { readFileSync } from 'node:fs';
import { listPublicQuizTopics } from '../../src/lib/trivia/publicQuizTopics.mjs';
import { lintTriviaQuestionBatch } from '../../src/lib/trivia/questionQualityLinter.mjs';

const args = process.argv.slice(2);
const fileArg = args.find((a) => a.startsWith('--file='));
const sourceArg = args.find((a) => a.startsWith('--source='));
const strictWarnings = args.includes('--strict-warnings');
const checkPokerTruth = args.includes('--check-poker-truth') || args.includes('--strict-truth');

let questions = [];
let label = 'public-quizzes';

if (fileArg) {
    const filePath = fileArg.slice('--file='.length);
    const parsed = JSON.parse(readFileSync(filePath, 'utf8'));
    questions = Array.isArray(parsed) ? parsed : (Array.isArray(parsed?.questions) ? parsed.questions : []);
    label = filePath;
} else {
    const topics = listPublicQuizTopics();
    for (const t of topics) {
        for (const q of t.questions || []) {
            questions.push({ ...q, topic: t.slug });
        }
    }
    label = sourceArg ? sourceArg.slice('--source='.length) : 'public-quizzes';
}

const report = lintTriviaQuestionBatch(
    questions,
    [],
    checkPokerTruth ? { checkPokerTruth: true } : {},
);
console.log(JSON.stringify({
    source: label,
    checkPokerTruth,
    total: report.total,
    validCount: report.validCount,
    errorCount: report.errorCount,
    warningCount: report.warningCount,
    pokerTruthIssueCount: report.pokerTruthIssueCount,
    intraBatchDuplicateCount: report.intraBatchDuplicateCount,
    slotCounts: report.slotCounts,
    longestCorrectRate: report.longestCorrectRate,
    batchWarnings: report.batchWarnings,
    failedItems: report.results.filter((r) => !r.valid).slice(0, 20),
    pokerTruthItems: report.results.filter((r) => r.pokerTruthDefects.length > 0).slice(0, 20),
}, null, 2));

if (report.errorCount > 0 || (strictWarnings && (report.warningCount > 0 || report.batchWarnings.length > 0))) {
    process.exit(1);
}
