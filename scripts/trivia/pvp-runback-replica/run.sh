#!/usr/bin/env bash
# Disposable PostgreSQL 17 instance. Always use a new local socket, never an
# inherited DSN. Reuse the cutover gate's existing Mac mmap bootstrap.
set -Eeuo pipefail
cd "$(dirname "$0")/../../.."
suite=scripts/trivia/pvp-runback-replica
migration=supabase/migrations/20261217015000_trivia_pvp_runbacks.sql
parent="${PVP_RUNBACK_TMP_PARENT:-${RUNNER_TEMP:-}}"
[[ -d "$parent" && "$parent" = /* ]] || { echo 'Set PVP_RUNBACK_TMP_PARENT to a scratch directory' >&2; exit 2; }
if [[ "$(uname -s)" == Darwin && "$parent" != /Volumes/SmarterWork/agent-work/* ]]; then
    echo 'Use external scratch for PG17' >&2; exit 2
fi
bin="${PVP_RUNBACK_POSTGRES_BIN:-}"
for candidate in /usr/lib/postgresql/17/bin /opt/homebrew/opt/postgresql@17/bin /usr/local/opt/postgresql@17/bin; do
    if [[ -z "$bin" && -x "$candidate/postgres" ]]; then bin="$candidate"; fi
done
[[ -n "$bin" && "$("$bin/postgres" --version)" == *" 17."* ]] || { echo 'PostgreSQL 17 required' >&2; exit 2; }
work="$(mktemp -d "$parent/rv.XXXXXX")"
started=0
cleanup() {
    rc=$?
    trap - EXIT
    if ((started)); then "$bin/pg_ctl" -D "$work/data" -m immediate -w stop >/dev/null; fi
    if [[ "$(uname -s)" == Darwin ]]; then
        python3 "$HOME/Library/Application Support/SmarterPoker/guarded-delete.py" "$work"
    elif [[ "$work" == "$parent"/rv.?????? ]]; then
        rm -rf -- "$work"
    fi
    exit "$rc"
}
trap cleanup EXIT
trap 'exit 1' INT TERM
unset PGHOSTADDR PGSERVICE
export P12_REAL_POSTGRES="$bin/postgres"
cp "$bin/initdb" "$work/initdb"
cp scripts/trivia/p12-cutover-replica-tests/postgres-mmap-wrapper.sh "$work/postgres"
chmod 700 "$work"/{initdb,postgres}
"$work/initdb" -L "$("$bin/pg_config" --sharedir)" --no-sync -D "$work/data" -U postgres --auth=trust \
    -c shared_memory_type=mmap -c dynamic_shared_memory_type=mmap >/dev/null
"$bin/pg_ctl" -D "$work/data" -o "-F -k $work -p 54896 -c listen_addresses=''" -l "$work/log" -w start >/dev/null || { cat "$work/log" >&2; exit 1; }
started=1
"$bin/createdb" -U postgres -h "$work" -p 54896 pvp_series
db=("$bin/psql" -XqAt -U postgres -d pvp_series -h "$work" -p 54896 -v ON_ERROR_STOP=1)
node "$suite/extract.mjs" >"$work/predecessors.sql"
"${db[@]}" -f "$suite/fixture.sql" -f "$suite/abandoned-fixture.sql" -f "$suite/tournament-fixture.sql" -f "$suite/summoned-fixture.sql" -f "$work/predecessors.sql" -f supabase/migrations/20261217014900_trivia_pvp_runback_storage.sql -f "$migration" \
    -f supabase/migrations/20261217020406_trivia_pvp_blind_solver.sql \
    -f supabase/migrations/20261217020411_trivia_pvp_blind_planner.sql -f supabase/migrations/20261217031200_trivia_runback_transaction_budget.sql -f "$suite/assertions.sql"
# Abandoned matches: the installed answer and sweep functions, real driver and settlement.
abandoned="${PVP_ABANDONED_MIGRATION-supabase/migrations/20261217224048_trivia_pvp_abandoned_match_settles_on_the_answers.sql}"
[[ -z "$abandoned" ]] || "${db[@]}" -f "$abandoned"
"${db[@]}" -f "$suite/abandoned.sql"
# A seat summoned while its player was away: the installed edit on the shipped settlement.
summoned="${PVP_SUMMONED_MIGRATION-supabase/migrations/20261217231732_trivia_pvp_summoned_seat_no_contest.sql}"
[[ -z "$summoned" ]] || sed -e '/^DO \$pre\$/,/^\$pre\$;/d' -e '/^DO \$post\$/,/^\$post\$;/d' "$summoned" | "${db[@]}"
"${db[@]}" -f "$suite/summoned.sql"
# Tournament horse timing: the installed migration on the shipped driver, resolve and grading.
timing="${PVP_TIMING_MIGRATION-supabase/migrations/20261217230747_trivia_tournament_horse_answers_on_their_plan.sql}"
# The replica's base bodies are the repository's; production identity is pinned by the
# pre-flight and post-check, so the summoned-seat migration skips both here.
[[ -z "$timing" ]] || sed '/^DO \$pre\$/,/^\$pre\$;/d' "$timing" | "${db[@]}"
# Resolution never drives (ledger 187), on top of the timing migration.
resolve_fix="${PVP_RESOLVE_FIX_MIGRATION-supabase/migrations/20261218030340_trivia_tournament_resolve_never_drives.sql}"
[[ -z "$resolve_fix" ]] || sed -e '/^DO \$pre\$/,/^\$pre\$;/d' -e '/^DO \$post\$/,/^\$post\$;/d' "$resolve_fix" | "${db[@]}"
# The scheduler tick at production size (ledger 192): shipped tick, then the fix.
tick_fix="${PVP_TICK_MIGRATION-$(ls supabase/migrations/*_trivia_tournament_tick_always_commits.sql)}"
[[ -z "$tick_fix" ]] || sed -e '/^DO \$pre\$/,/^\$pre\$;/d' "$tick_fix" | "${db[@]}"
"${db[@]}" -f "$suite/tournament.sql"
"${db[@]}" -f "$suite/tournament-tick.sql"
# The scheduled job watch and the silent-field alarm (ledgers 198 and 199), in a
# database of their own: the repository's health body, then both migrations.
"$bin/createdb" -U postgres -h "$work" -p 54896 job_watch
watch=("$bin/psql" -XqAt -U postgres -d job_watch -h "$work" -p 54896 -v ON_ERROR_STOP=1)
"${watch[@]}" -f "$suite/job-watch-fixture.sql"
node "$suite/job-watch-extract.mjs" | "${watch[@]}"
"${watch[@]}" -f "$(ls supabase/migrations/*_scheduled_job_watch.sql)"
sed -e '/^DO \$pre\$/,/^\$pre\$;/d' "$(ls supabase/migrations/*_trivia_health_sees_horses_not_answering.sql)" | "${watch[@]}"
# The scheduler's own pacing function, then health that waits for it.
sed -n '/^CREATE FUNCTION public.trivia_tournament_horse_due_offset_sec(/,/^\$function\$;/p' "$(ls supabase/migrations/*_trivia_tournament_horse_pacing_and_round_skill.sql)" | "${watch[@]}"
due_time="${PVP_DUE_TIME_MIGRATION-$(ls supabase/migrations/*_trivia_silent_horse_alarm_waits_for_each_due_time.sql)}"
[[ -z "$due_time" ]] || sed -e '/^DO \$pre\$/,/^\$pre\$;/d' "$due_time" | "${watch[@]}"
"${watch[@]}" -f "$suite/job-watch.sql"
# A friend challenge can target a horse (ledger 187): the shipped friend-challenge
# functions, then the migration, then the parity and acceptance qualification.
# The replica's base bodies are the repository's; production identity is pinned
# by the migration's pre-flight and post-check, so both are skipped here.
"${db[@]}" -f "$suite/friend-horse-fixture.sql"
node "$suite/friend-horse-extract.mjs" >"$work/friend-horse-predecessors.sql"
"${db[@]}" -f "$work/friend-horse-predecessors.sql"
friend_horse="${PVP_FRIEND_HORSE_MIGRATION-$(ls supabase/migrations/*_trivia_friend_challenge_horse_answers.sql supabase/migrations/*_trivia_friend_challenges_reach_horses.sql supabase/migrations/*_trivia_friend_challenge_horse_acceptance_is_announced.sql supabase/migrations/*_trivia_friend_challenge_horse_answers_service_role_revoked.sql)}"
for f in $friend_horse; do
    sed -e '/^DO \$pre\$/,/^\$pre\$;/d' -e '/^DO \$post\$/,/^\$post\$;/d' "$f" | "${db[@]}"
done
"${db[@]}" -f "$suite/friend-horse.sql"
# A horse answers a rematch the way a person does (ledger 193): the table, then
# the runback edit on the repository's body, then the qualification.
runback_horse="${PVP_RUNBACK_HORSE_MIGRATION-$(ls supabase/migrations/*_trivia_pvp_runback_horse_answers.sql supabase/migrations/*_trivia_pvp_runback_horse_answers_like_a_person.sql)}"
for f in $runback_horse; do
    sed -e '/^DO \$pre\$/,/^\$pre\$;/d' -e '/^DO \$post\$/,/^\$post\$;/d' "$f" | "${db[@]}"
done
"${db[@]}" -f "$suite/runback-horse.sql"
# Two real connections accept the same invite at once. Both receive the
# same bound match, exactly two distinct holds and zero open public tickets.
clients=()
for i in 1 2; do
    "${db[@]}" -c "SET request.jwt.claim.role='service_role'; SELECT run(2,key_for(16),'confirm')#>>'{runback,matchId}'" >"$work/id$i" &
    clients+=("$!")
done
for pid in "${clients[@]}"; do wait "$pid"; done
cmp "$work/id1" "$work/id2"
"${db[@]}" -c "SELECT assert_ok((SELECT count(*)=2 AND count(DISTINCT uid)=2 FROM holds
    WHERE mid=(SELECT match_id FROM trivia_pvp_runbacks WHERE source_match_id=key_for(16)))
    AND NOT EXISTS (SELECT 1 FROM trivia_pvp_queue WHERE status='waiting'),'concurrent confirmation');"
# Exercise the documented reversal on the local replica, retaining receipts.
"${db[@]}" -c "SELECT settle(r.match_id,0) FROM trivia_pvp_runbacks r WHERE r.match_id IS NOT NULL
    AND NOT EXISTS (SELECT 1 FROM trivia_pvp_settlement_decisions d WHERE d.match_id=r.match_id);"
sed -n '/^-- BEGIN;$/,/^-- COMMIT;$/s/^-- //p' "$migration" >"$work/rollback.sql"
"${db[@]}" -f "$work/rollback.sql" -c "SELECT assert_ok(
    to_regclass('public.trivia_pvp_runbacks_retained') IS NOT NULL
    AND md5(pg_get_functiondef('public.trivia_session_submit_v3(uuid,uuid,uuid)'::regprocedure))='8273efb5f22b1c91c8ab035d868f07fd'
    AND md5(pg_get_functiondef('public.trivia_pvp__dto(uuid,timestamptz,boolean)'::regprocedure))='6c466a0f8db583d0fbb802af2adb13e7',
    'rollback retained evidence and restored base routines');"
echo 'PG17 PvP runback and blind planner qualification passed'
