# Trivia question audit, 2026-11-29

Owner direction (Dan, 2026-11-29): every trivia question and answer must be verified, true,
accurate and correct, must make sense, and must never hint at the answer in the question.

Every question that was live on 2026-11-29 (6,673, the whole of
`trivia_eligible_questions_serving_v1`) was reviewed once by a first-pass reviewer, and every
question that first pass would keep or correct (2,153) was checked again by an independent
second-pass reviewer who answered it cold before reading the key.

- `retire.json` - 4,637 questions taken out of play (quarantined; reversible), each with a
  reason code and a one-sentence factual reason. `second_pass_failed` marks the 117 that the
  first pass would have kept or corrected but the second pass rejected.
- `fix.json` - 1,155 questions corrected in place (question, options, marked answer,
  explanation). The previous text stays in `trivia_question_revisions`.
- `keep.json` - 881 questions confirmed unchanged.

The installing migration fetches these files at a pinned commit and refuses to run unless each
file's SHA-256 matches the value written in the migration.
