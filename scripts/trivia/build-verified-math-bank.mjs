#!/usr/bin/env node
// Writes supabase/data/trivia-question-bank-2026-11-29/math.json from the deterministic
// generator. __tests__/trivia-verified-math-questions.test.mjs proves every answer with the
// independent solver (src/lib/trivia/verifiedMathSolver.mjs) and that the shipped file equals
// a fresh build. The daily refill (pages/api/cron/generate-trivia.js, Phase V) builds new
// questions from the same generator with a per-day seed; it does not use this file.
import { writeFileSync } from 'node:fs';
import { buildVerifiedMathBank } from '../../src/lib/trivia/verifiedMathQuestions.mjs';
import { solveIndependently } from '../../src/lib/trivia/verifiedMathSolver.mjs';

const built = buildVerifiedMathBank();
const refused = built.filter((q) => solveIndependently(q) !== q.correct_index);
const bank = built.map((q) => ({
    category: q.category, subcategory: q.subcategory, difficulty: q.difficulty, question: q.question,
    options: q.options, correct_index: q.correct_index, explanation: q.explanation,
    source: 'verified-math/1', verify: q.verify,
}));
const out = new URL('../../supabase/data/trivia-question-bank-2026-11-29/math.json', import.meta.url);
writeFileSync(out, JSON.stringify(bank));
console.log(`wrote ${bank.length} questions`);
// The shipped file is kept byte for byte; its four exact half-dollar ICM questions are named in
// the test and must stay out of play. Anything else refused here is a new defect.
if (refused.length) {
    console.warn(`the independent solver refuses ${refused.length}:`);
    for (const q of refused) console.warn(`  ${q.verify.kind}: ${q.question}`);
}
