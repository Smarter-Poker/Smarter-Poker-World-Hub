-- Wave U: Eliminate full sequential scans on public.training_events (1,552 seq_scans, 0 idx_scans)
-- and public.training_question_reports (778 seq_scans, 0 idx_scans) for GET /api/training/ops-funnel.

CREATE INDEX IF NOT EXISTS idx_training_events_type_created
  ON public.training_events (event_type, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_training_events_user_type_created
  ON public.training_events (user_id, event_type, created_at DESC)
  WHERE user_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_training_question_reports_created
  ON public.training_question_reports (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_training_question_reports_user_created
  ON public.training_question_reports (user_id, created_at DESC)
  WHERE user_id IS NOT NULL;
