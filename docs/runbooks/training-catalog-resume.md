# Resume a Training results sweep

Each signed-in Production certificate run uploads `training-phase6-public.json`. A published row represents one game at one viewport. The collector checks deployment identity on both sides of the game and saves the row immediately. An interrupted run can supply completed rows.

Check out the protected revision that the next run will target. Download and unzip the relevant Actions artifacts into separate directories. Give the planner the public JSON paths in chronological order, oldest first. Use the same `verification`, `expected_sha` and `deployment_url` values that the **Training Phase 6 Public Certificate** workflow expects.

```sh
node scripts/ci/training-catalog-resume.mjs \
  --verification results-mobile \
  --expected_sha "$(git rev-parse HEAD)" \
  --deployment_url "$TRAINING_DEPLOYMENT_URL" \
  run-41/training-phase6-public.json run-42/training-phase6-public.json
```

Use the immutable Hub Vanguard production URL for `TRAINING_DEPLOYMENT_URL`. Run again with `results-desktop` for desktop. For each viewport, copy the output’s `workflow_inputs` values into the existing workflow. When all games are covered, `workflow_inputs` is null. Skip that dispatch because sending an empty `game_ids` starts the entire catalog.

The planner credits a passing 20-decision receipt with a complete Diamond verdict for the selected viewport. When the original run enabled recovery, the row must also show both reload and catalog-return checks. A later failure or incomplete row for the same game on the target makes the game due again. Preserve the original artifacts for the per-game record. Use receipts from the same verification period. If live question data or configuration changed after a receipt on the same deployment, omit the pre-change artifact and rerun its games.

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
