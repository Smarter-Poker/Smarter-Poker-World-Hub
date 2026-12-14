-- Read-only evidence triage for existing SOLVER_EXACT training cache rows.
-- Run against the intended project with read-only access before scheduling solves.
-- Counts are preliminary screens, NOT editorial approvals or live certifications.
-- A metadata checksum match does not recompute the artifact's checksum.
-- The first-node fields are intentionally narrow probes; recovery must inspect
-- the original, matching decision node and complete evidence, not assume node 0.
-- Does not change rows, approvals, player history, or solver jobs.
with candidates as materialized (
  select game_id, question_id,
    case when jsonb_typeof(question_data->'options')='array' then jsonb_array_length(question_data->'options') end as choices,
    question_data#>'{solverPolicy,key,stackVector}' as stacks,
    question_data#>'{solverPolicy,key,blinds}' as blinds,
    question_data#>'{solverPolicy,key,publicActionHistory}' as history,
    question_data#>>'{solverPolicy,sourceArtifact,artifactId}' as artifact_id,
    question_data#>>'{solverPolicy,sourceArtifact,sourceArtifactChecksum}' as expected_checksum
  from public.training_question_cache
  where source_classification='SOLVER_EXACT' and quality_status='active'
), evidence as (
  select c.*, s.id as matched_id,
    (s.quality_status='validated' and s.source_artifact_checksum=c.expected_checksum) as matching_validated_metadata,
    jsonb_typeof(s.strategy_matrix_v2#>'{nodes,0,line_proof,table_start}')='object' as first_node_table_start_present,
    jsonb_typeof(s.strategy_matrix_v2#>'{nodes,0,line_proof,icm_source_snapshot}')='object' as first_node_icm_snapshot_present,
    case when jsonb_typeof(c.stacks)='array' then
      (select count(*)>=2 and count(distinct e->>'stackChips')=count(*) from jsonb_array_elements(c.stacks) e)
      else false end as distinct_stack_values
  from candidates c
  left join public.solved_spots_gold s on s.id=case
    when c.artifact_id ~ '^[a-fA-F0-9]{8}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{12}$'
    then c.artifact_id::uuid end
), flags as (
  select *,
    choices=4 and distinct_stack_values and history->>'complete'='true' and blinds->>'complete'='true' as structural_screen,
    matching_validated_metadata and first_node_table_start_present as source_screen
  from evidence
)
select game_id, count(*) as active_solver_exact,
  count(*) filter(where choices=2) as two_choices,
  count(*) filter(where choices=3) as three_choices,
  count(*) filter(where choices=4) as four_choices,
  count(*) filter(where choices is null or choices not in (2,3,4)) as other_choices,
  count(*) filter(where matched_id is not null) as source_exists,
  count(*) filter(where matching_validated_metadata) as source_metadata_matches,
  count(*) filter(where source_screen) as source_table_start_screen,
  count(*) filter(where matching_validated_metadata and first_node_icm_snapshot_present) as source_icm_snapshot_screen,
  count(*) filter(where distinct_stack_values) as distinct_stack_values,
  count(*) filter(where structural_screen) as current_structural_screen,
  count(*) filter(where structural_screen and source_screen) as combined_preliminary_screen
from flags
group by game_id order by game_id;
