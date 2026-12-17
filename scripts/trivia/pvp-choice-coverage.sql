-- Read-only availability upper bound. No player IDs, choices or answer keys leave Postgres.
-- Empty exclusions maximize coverage. Removing match participants can only reduce it.
WITH candidates AS (
    SELECT unnest(c.rids) AS revision_id
      FROM public.trivia_p3_candidates_v1('pvp.standard/roster@1', '{}'::uuid[], '{}'::uuid[], now()) c
), voters AS (
    SELECT a.revision_id, count(DISTINCT s.user_id) AS independent
      FROM public.trivia_session_answers a
      JOIN public.trivia_sessions s ON s.id = a.session_id
     WHERE a.actor_type = 'human' AND s.actor_type = 'human'
       AND s.status = 'submitted' AND s.submitted_at <= now()
       AND a.answered_at <= s.submitted_at AND a.server_voided_at IS NULL
       AND a.original_index >= 0 AND a.original_index < a.option_count
     GROUP BY a.revision_id
)
SELECT count(*) AS candidates, count(*) FILTER (WHERE v.independent > 0) AS observed,
       count(*) FILTER (WHERE v.independent >= 5) AS supported,
       COALESCE(max(v.independent), 0) AS max_voters,
       (SELECT question_count FROM public.trivia_roster_profiles WHERE profile_id = 'pvp.standard/roster@1') AS roster_size
  FROM candidates c LEFT JOIN voters v USING (revision_id);
