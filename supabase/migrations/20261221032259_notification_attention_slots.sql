-- Tier 2 | Codex | private optional notification slots.
-- Bounded by account and category. No gameplay tables are altered.
BEGIN;
SET LOCAL lock_timeout='2s';
DO $pre$ BEGIN
 IF to_regclass('public.notification_attention_slots') IS NOT NULL THEN RAISE EXCEPTION 'Slots exist'; END IF;
END $pre$;
CREATE TABLE public.notification_attention_slots (
 user_id uuid NOT NULL, topic text NOT NULL, outbox_id uuid NOT NULL, reserved_at timestamptz NOT NULL,
 PRIMARY KEY(user_id,topic)
);
ALTER TABLE public.notification_attention_slots ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.notification_attention_slots FROM PUBLIC, anon, authenticated, service_role;

DO $post$ BEGIN
 IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid='public.notification_attention_slots'::regclass)
   OR has_table_privilege('authenticated','public.notification_attention_slots','SELECT,INSERT')
   OR has_table_privilege('anon','public.notification_attention_slots','SELECT,INSERT')
 THEN RAISE EXCEPTION 'Unsafe slot permissions'; END IF;
END $post$;
COMMIT;
-- ROLLBACK as a separate migration after withdrawing dependent functions.
-- BEGIN;
-- ALTER TABLE public.notification_attention_slots RENAME TO retired_notification_attention_slots;
-- COMMIT;
