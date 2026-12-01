# Trivia question bank rebuild, 2026-11-29

Owner direction (Dan, 2026-11-29): "YOU NEED TO REPLACE THE 4,520 FROM PLAY AND CREATE NEW
ONES. QUESTIONS SHOULD NEVER REPEAT FOR AT LEAST 60 DAYS."

- `math.json` - 2,674 questions whose answers are calculated by
  `src/lib/trivia/verifiedMathQuestions.mjs` (hand reading, showdowns, river outs, exact turn
  equity, combos with blockers, pot odds / MDF / bluff theory, pot and SPR arithmetic,
  Malmuth-Harville ICM, M-ratio, stack and average-stack arithmetic). Rebuild with
  `node scripts/trivia/build-verified-math-bank.mjs`; `__tests__/trivia-verified-math-questions.test.mjs`
  re-solves every one with an independent implementation and proves this file equals a fresh build.
- `sourced.json` - 2,627 questions written from pages fetched on 2026-11-29 (Wikipedia, the
  2026 Poker TDA rules, PokerNews; each keeps its `source_url`) and passed by a second,
  independent reviewer who answered cold and confirmed against the source.

Installed by `trivia_question_bank_verified_math` and `trivia_question_bank_sourced_verified`,
which fetch these files at pinned commits on the `wip/trivia-question-audit-2026-11-29` branch
and refuse to run unless the SHA-256 matches. The files here are byte-identical; keep that
branch so the pinned URLs stay reachable.
