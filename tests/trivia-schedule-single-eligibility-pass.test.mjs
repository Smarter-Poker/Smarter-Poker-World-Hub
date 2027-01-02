import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const MIGRATION_PATH = resolve(
  process.cwd(),
  'supabase/migrations/20270102142000_trivia_schedule_checks_viewer_eligibility_once.sql'
);

test('trivia_tournament_schedule_v1 and trivia_tournament_instance_dto evaluate user eligibility once per call', () => {
  const sql = readFileSync(MIGRATION_PATH, 'utf8');

  // Preimage guards pin both functions before replacement.
  assert.match(sql, /trivia_tournament_instance_dto\(uuid, uuid\)'::regprocedure\)\)\s+IS DISTINCT FROM 'd6f6b557149537b49d8cd2b0d3a9e72a'/);
  assert.match(sql, /trivia_tournament_schedule_v1\(uuid, integer\)'::regprocedure\)\)\s+IS DISTINCT FROM 'b0be515724fe06320ae15412f5124ae2'/);

  const dtoStart = sql.indexOf('CREATE OR REPLACE FUNCTION public.trivia_tournament_instance_dto(');
  const schedStart = sql.indexOf('CREATE OR REPLACE FUNCTION public.trivia_tournament_schedule_v1(');
  assert.ok(dtoStart > 0 && schedStart > dtoStart, 'both functions must be defined in migration');

  const dtoBody = sql.slice(dtoStart, schedStart);
  const schedBody = sql.slice(schedStart);

  // Each function invokes trivia_nightly_first_entry_free_eligible_v1 and
  // trivia_nightly_seat_ticket_available_v1 at most once instead of repeating per field/row.
  assert.equal(
    (dtoBody.match(/trivia_nightly_first_entry_free_eligible_v1\(/g) || []).length,
    1,
    'trivia_tournament_instance_dto must evaluate first_entry_free_eligible_v1 once'
  );
  assert.equal(
    (dtoBody.match(/trivia_nightly_seat_ticket_available_v1\(/g) || []).length,
    1,
    'trivia_tournament_instance_dto must evaluate seat_ticket_available_v1 once'
  );
  assert.equal(
    (schedBody.match(/trivia_nightly_first_entry_free_eligible_v1\(/g) || []).length,
    1,
    'trivia_tournament_schedule_v1 must evaluate first_entry_free_eligible_v1 once per schedule load'
  );
  assert.equal(
    (schedBody.match(/trivia_nightly_seat_ticket_available_v1\(/g) || []).length,
    1,
    'trivia_tournament_schedule_v1 must evaluate seat_ticket_available_v1 once per schedule load'
  );
  assert.match(
    schedBody,
    /WITH\s+viewer_elig\s+AS\s+MATERIALIZED/i,
    'trivia_tournament_schedule_v1 must materialize viewer eligibility once'
  );
  assert.doesNotMatch(
    schedBody,
    /trivia_tournament_instance_dto\(/,
    'trivia_tournament_schedule_v1 must not loop-call trivia_tournament_instance_dto per row'
  );
});
