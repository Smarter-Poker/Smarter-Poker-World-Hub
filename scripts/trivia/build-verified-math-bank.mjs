#!/usr/bin/env node
// Writes supabase/data/trivia-question-bank-2026-11-29/math.json from the deterministic
// generator. __tests__/trivia-verified-math-questions.test.mjs proves every answer and that
// the shipped file equals a fresh build.
import { writeFileSync } from 'node:fs';
import { buildVerifiedMathBank } from '../../src/lib/trivia/verifiedMathQuestions.mjs';

const bank = buildVerifiedMathBank().map((q) => ({
    category: q.category, subcategory: q.subcategory, difficulty: q.difficulty, question: q.question,
    options: q.options, correct_index: q.correct_index, explanation: q.explanation,
    source: 'verified-math/1', verify: q.verify,
}));
const out = new URL('../../supabase/data/trivia-question-bank-2026-11-29/math.json', import.meta.url);
writeFileSync(out, JSON.stringify(bank));
console.log(`wrote ${bank.length} questions`);
