# 2026-11-28 Business Hub guide review: one record file per sealed page

`docs/business-hub-guide-review.json` held every sealed input's sha256 as adjacent lines of one `inputs` object. Any PR that edited one of the seventeen sealed inputs (Terms, Official Rules, About, the landing catalogue, the guide and journey modules, Commander, Bankroll and its seven section components, Training, Poker Near Me lobby) had to edit that same file, so unrelated hub PRs conflicted on it almost hourly; one PR on 2026-11-28 re-conflicted four times.

Root fix: the seal is now one file per input, so two teams editing two different pages write two different files and cannot conflict.

- `docs/business-hub-guide-review/<path with / replaced by __>.json` holds `{ input, sha256, reviewedAt, guideVersion }`. All seventeen records were migrated byte-exact from the old file on origin/main at 0478a379 (each hash re-verified against the file), keeping `reviewedAt` 2026-11-27 and `guideVersion` 2026-11-11.1. The old JSON is deleted.
- The record directory is the sealed list, so sealing a new page is a new file, not an edit to a shared list. `scripts/business-hub-guide-review.mjs` holds `REQUIRED_INPUTS` (the nine pages the test already required, which may never lose their record) and the pure verifier. `--check` verifies every record; `--refresh <path>` writes one record (today's date, current `GUIDE_VERSION`) and is the explicit acknowledgement that the guide's claims were reviewed against that input.
- The review guarantee is unchanged: `__tests__/business-hub-guide.test.mjs` ("changed authoritative inputs require explicit content review") still fails with the same "changed. Review guide/agent claims ..." message for any input whose current hash differs from its committed record. It now also fails on a missing required record, an orphan record (input file gone), a misfiled record, a malformed record, or a return of the shared file.
- New tests prove a changed input without a refreshed record fails and a refreshed one passes, and that every input's record is its own file mentioning no other input.
- `docs/business-hub-guide.md` describes the new procedure. The test stays wired in `.husky/pre-push` and build-safety-gate CHECK 8 unchanged.

Procedure: after changing a sealed page, review the guide claims against it (docs/business-hub-guide.md checklist), then run `node scripts/business-hub-guide-review.mjs --refresh <path>` and commit that one record file.
