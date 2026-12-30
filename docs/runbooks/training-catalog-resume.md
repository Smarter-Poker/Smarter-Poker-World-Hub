# Resume a Training results sweep

## Verify one production deployment across releases

For a complete scored run while other Hub releases continue, choose **Run workflow** on protected main in **Training Phase 6 Public Certificate**. Select `production-catalog`, leave game IDs empty and recovery unchecked, and supply the full current main SHA and the immutable HTTPS deployment URL reported by the healthy production site.

The planner checks the public site twice and binds the full ten-job matrix to its deployment ID, URL and SHA. The browser opens that production deployment directly, using the same designated Training account, serial pacing and signed results checks. Public artifacts identify the admission site in `admittedOn` and the tested host in `verifiedOrigin`. Later main releases can move the public alias. The evidence applies only to the admitted build.

For each width, require 107 direct results on that deployment, both recovery games and the practice replay. Keep interrupted results separate and check the prior run before requesting missing coverage. Never use earlier-build credits for a single-revision claim. The existing push and individual follow-up modes still verify the public alias during gameplay.

## Request a complete release certificate

Change the `request` identifier in `.github/training-release-verification.json` in the pull request being released. Keep `suite` set to `full-catalog`. The protected squash commit must introduce the file or change its request identifier relative to its first parent. Formatting edits leave the previous request in place. The certificate waits up to 17 minutes for the public site to serve the protected commit.

The designated test account runs one job at a time. At both widths it first checks hand-19 recovery and the return to the filtered catalog for Preflop Blueprint and Ladder Jump. It also checks interrupted missed-hand practice. The remaining games run in groups of up to 35 per viewport. Each group uploads its own public evidence, including completed games if the group stops early. A failed group leaves the workflow red while independent groups can still finish. Use the planner below with the downloaded results to recover missing games. Use the existing **Run workflow** form for an individual follow-up.

Wait until any previous queued certificate has started before merging a request. The release series and manual certificates use the same GitHub Actions concurrency group and the same designated account.

## Resume missing games

Each signed-in Production certificate run uploads `training-phase6-public.json`. A published row represents one game at one viewport. The collector checks deployment identity on both sides of the game and saves the row immediately. An interrupted run can supply completed rows. The collection step has a 100-minute ceiling inside the 120-minute job so there is time to upload its last saved rows.

Check out the protected revision that the next run will target. Download and unzip the relevant Actions artifacts into separate directories. Give the planner the public JSON paths in chronological order, oldest first. Use the same `verification`, `expected_sha` and `deployment_url` values that the **Training Phase 6 Public Certificate** workflow expects.

```sh
node scripts/ci/training-catalog-resume.mjs \
  --verification results-mobile \
  --expected_sha "$(git rev-parse HEAD)" \
  --deployment_url "$TRAINING_DEPLOYMENT_URL" \
  run-41/training-phase6-public.json run-42/training-phase6-public.json
```

Use the immutable Hub Vanguard production URL for `TRAINING_DEPLOYMENT_URL`. Run again with `results-desktop` for desktop. For each viewport, copy the output’s `workflow_inputs` values into the existing workflow. When all games are covered, `workflow_inputs` is null. Skip that dispatch because sending an empty `game_ids` starts the entire catalog.

The planner credits a completed 20-hand campaign with a complete Diamond verdict for the selected viewport. The current collector checks each opening decision and subsequent street in order and compares the hand count with the saved result. Older receipts report decisions alone and qualify at exactly 20. When the original run enabled recovery, the row must also show both reload and catalog-return checks. A later failure or incomplete row for the same game on the target makes the game due again. Preserve the original artifacts for the per-game record. Use receipts from the same verification period. If live question data or configuration changed after a receipt on the same deployment, omit the pre-change artifact and rerun its games.

## Carry selected receipts across releases

The default plan schedules every game whose only receipts belong to an earlier revision or deployment. To carry selected paths, add `--review review.json` for each reviewed source deployment. List only the game IDs whose gameplay inputs you verified equivalent. Check the source diff for catalog, shell, execution, grading, recovery, rewards, and verifier changes. Separately check the production database migrations, question data, feature flags and runtime configuration against deployment or audit records. Leave affected or uncertain games out. A new browser assertion needs fresh coverage wherever the old runner did not exercise it.

A review is a JSON object with these fields. The value for `from` and `to` is an object containing `sha` (full Git SHA) and `url` (immutable deployment URL).

| Field | Value |
| --- | --- |
| `from` | The deployment recorded in the earlier artifact. |
| `to` | The deployment the workflow will check. |
| `game_ids` | An array of catalog game IDs covered by the review. |
| `source_evidence` | The World Hub GitHub comparison URL ending in `/compare/FROM_SHA...TO_SHA`. For redeployment of the same SHA use `/commit/TO_SHA`. |
| `runtime_evidence` | An HTTPS link to the separate record of the runtime, database and content review. |

The plan reports counts for direct and reviewed earlier evidence separately. Keep the review with the artifacts. The hosted workflow verifies that protected main and the serving production deployment still match the inputs when the next signed-in run starts.

## Verify missed-hand practice

Select `replay-mobile` or `replay-desktop` in **Training Phase 6 Public Certificate** with the protected main SHA and its serving deployment URL. Leave game IDs empty and the recovery checkbox cleared. Each mode starts a 20-hand Preflop Blueprint campaign, opens Practice Missed Hands, and uses the answers revealed after grading the original decisions. It checks that the practice attempt survives a reload, earns zero Diamonds on a perfect replay, and reopens its own saved Results without offering Next Level. The public artifact records hand counts and the outcome. The answer choices, user session and attempt identifiers stay out of that artifact.
