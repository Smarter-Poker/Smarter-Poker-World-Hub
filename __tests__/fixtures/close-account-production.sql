-- The tables and functions a Facebook data deletion touches, as production has
-- them on 2026-12-25. Functions are exact (pg_get_functiondef); tables carry
-- their columns, defaults and keys. Triggers, policies and foreign keys are left
-- out: the same cases ran once against the whole production schema with all of
-- its triggers (docs/changelog/2026-12-25-a-facebook-deletion-is-proven-end-to-end.md).
CREATE ROLE anon NOLOGIN; CREATE ROLE authenticated NOLOGIN; CREATE ROLE service_role NOLOGIN BYPASSRLS;
CREATE SCHEMA auth;
SET check_function_bodies = off;

CREATE TABLE auth.users (
  "instance_id" uuid,
  "id" uuid,
  "aud" character varying(255),
  "role" character varying(255),
  "email" character varying(255),
  "encrypted_password" character varying(255),
  "email_confirmed_at" timestamp with time zone,
  "invited_at" timestamp with time zone,
  "confirmation_token" character varying(255),
  "confirmation_sent_at" timestamp with time zone,
  "recovery_token" character varying(255),
  "recovery_sent_at" timestamp with time zone,
  "email_change_token_new" character varying(255),
  "email_change" character varying(255),
  "email_change_sent_at" timestamp with time zone,
  "last_sign_in_at" timestamp with time zone,
  "raw_app_meta_data" jsonb,
  "raw_user_meta_data" jsonb,
  "is_super_admin" boolean,
  "created_at" timestamp with time zone,
  "updated_at" timestamp with time zone,
  "phone" text DEFAULT NULL::character varying,
  "phone_confirmed_at" timestamp with time zone,
  "phone_change" text DEFAULT ''::character varying,
  "phone_change_token" character varying(255) DEFAULT ''::character varying,
  "phone_change_sent_at" timestamp with time zone,
  "email_change_token_current" character varying(255) DEFAULT ''::character varying,
  "email_change_confirm_status" smallint DEFAULT 0,
  "banned_until" timestamp with time zone,
  "reauthentication_token" character varying(255) DEFAULT ''::character varying,
  "reauthentication_sent_at" timestamp with time zone,
  "is_sso_user" boolean DEFAULT false,
  "deleted_at" timestamp with time zone,
  "is_anonymous" boolean DEFAULT false,
  UNIQUE (phone),
  PRIMARY KEY (id)
);
CREATE TABLE auth.identities (
  "provider_id" text,
  "user_id" uuid,
  "identity_data" jsonb,
  "provider" text,
  "last_sign_in_at" timestamp with time zone,
  "created_at" timestamp with time zone,
  "updated_at" timestamp with time zone,
  "id" uuid DEFAULT gen_random_uuid(),
  PRIMARY KEY (id),
  UNIQUE (provider_id, provider)
);
CREATE TABLE public.account_sign_in_devices (
  "id" uuid DEFAULT gen_random_uuid(),
  "user_id" uuid,
  "device_key" text,
  "device_label" text,
  "first_seen_at" timestamp with time zone DEFAULT now(),
  "last_seen_at" timestamp with time zone DEFAULT now(),
  "last_sign_in_at" timestamp with time zone,
  "last_session_id" uuid,
  "sign_in_count" integer DEFAULT 0,
  "notice_status" text DEFAULT 'none'::text,
  "notice_at" timestamp with time zone
);
CREATE TABLE public.accounting_invoice_deliveries (
  "invoice_id" uuid,
  "recipient_id" uuid,
  "message_id" uuid,
  "notification_id" uuid,
  "delivered_at" timestamp with time zone DEFAULT now(),
  "delivery_mode" text DEFAULT 'immediate'::text,
  UNIQUE (message_id),
  UNIQUE (notification_id),
  PRIMARY KEY (invoice_id, recipient_id)
);
CREATE TABLE public.agent_commission_settlements (
  "id" uuid DEFAULT gen_random_uuid(),
  "club_id" uuid,
  "user_id" uuid,
  "union_id" uuid,
  "period_start" timestamp with time zone,
  "period_end" timestamp with time zone,
  "amount" numeric,
  "rows_count" integer DEFAULT 0,
  "paid_at" timestamp with time zone DEFAULT now(),
  "settlement_ref" text,
  UNIQUE (club_id, user_id, period_start, period_end),
  PRIMARY KEY (id)
);
CREATE TABLE public.agent_commissions (
  "id" uuid DEFAULT gen_random_uuid(),
  "club_id" uuid,
  "user_id" uuid,
  "amount" numeric DEFAULT 0,
  "commission_rate" numeric DEFAULT 0.1,
  "source_type" text DEFAULT 'rake'::text,
  "source_id" uuid,
  "notes" text,
  "created_at" timestamp with time zone DEFAULT now(),
  "settled_at" timestamp with time zone,
  PRIMARY KEY (id)
);
CREATE TABLE public.agents (
  "id" uuid DEFAULT gen_random_uuid(),
  "user_id" uuid,
  "club_id" uuid,
  "membership_id" uuid,
  "role" text,
  "status" text DEFAULT 'active'::text,
  "parent_agent_id" uuid,
  "commission_rate" numeric(5,4),
  "player_rakeback_rate" numeric(5,4),
  "credit_limit" numeric(15,2) DEFAULT 0,
  "credit_used" numeric(15,2) DEFAULT 0,
  "is_prepaid" boolean DEFAULT true,
  "business_balance" numeric(15,2) DEFAULT 0,
  "player_balance" numeric(15,2) DEFAULT 0,
  "promo_balance" numeric(15,2) DEFAULT 0,
  "total_players" integer DEFAULT 0,
  "active_player_count" integer DEFAULT 0,
  "sub_agent_count" integer DEFAULT 0,
  "weekly_rake_generated" numeric(15,2) DEFAULT 0,
  "lifetime_earnings" numeric(15,2) DEFAULT 0,
  "joined_at" timestamp with time zone DEFAULT now(),
  "last_active_at" timestamp with time zone,
  "created_at" timestamp with time zone DEFAULT now(),
  "updated_at" timestamp with time zone DEFAULT now(),
  "auto_rakeback_enabled" boolean DEFAULT true,
  "rakeback_percentage" numeric(5,4) DEFAULT 0.0000,
  "agent_wallet_balance" numeric(18,2) DEFAULT 0,
  "player_wallet_balance" numeric(18,4) DEFAULT 0,
  "promo_wallet_balance" numeric(18,2) DEFAULT 0,
  "lifetime_rake_generated" numeric(18,4) DEFAULT 0,
  "credit_control_revision" bigint DEFAULT 0,
  UNIQUE (club_id, user_id),
  PRIMARY KEY (id)
);
CREATE TABLE public.audit_trail (
  "id" uuid DEFAULT gen_random_uuid(),
  "actor_id" uuid,
  "actor_role" text,
  "action" text,
  "target_type" text,
  "target_id" uuid,
  "club_id" uuid,
  "agent_id" uuid,
  "amount" numeric(20,4),
  "currency" text DEFAULT 'CHIPS'::text,
  "before_state" jsonb,
  "after_state" jsonb,
  "reason" text,
  "ip_address" inet,
  "user_agent" text,
  "request_id" text,
  "created_at" timestamp with time zone DEFAULT now(),
  PRIMARY KEY (id)
);
CREATE TABLE public.cashout_requests (
  "id" uuid DEFAULT gen_random_uuid(),
  "club_id" uuid,
  "player_id" uuid,
  "agent_id" uuid,
  "amount" numeric(15,2),
  "status" text DEFAULT 'pending'::text,
  "player_note" text,
  "agent_note" text,
  "created_at" timestamp with time zone DEFAULT now(),
  "updated_at" timestamp with time zone DEFAULT now(),
  "acknowledged_at" timestamp with time zone,
  "completed_at" timestamp with time zone,
  "cancelled_at" timestamp with time zone,
  PRIMARY KEY (id)
);
CREATE TABLE public.chip_escrow (
  "id" uuid DEFAULT gen_random_uuid(),
  "cashout_request_id" uuid,
  "player_id" uuid,
  "amount" numeric(15,2),
  "locked_at" timestamp with time zone DEFAULT now(),
  "released_at" timestamp with time zone,
  "release_type" text,
  "club_id" uuid,
  "table_id" uuid,
  UNIQUE (cashout_request_id),
  PRIMARY KEY (id)
);
CREATE TABLE public.chip_escrow_holds (
  "id" uuid DEFAULT gen_random_uuid(),
  "wallet_id" uuid,
  "user_id" uuid,
  "club_id" uuid,
  "hold_type" text,
  "related_id" uuid,
  "amount" numeric(20,4),
  "currency" text DEFAULT 'CHIPS'::text,
  "status" text DEFAULT 'held'::text,
  "expires_at" timestamp with time zone,
  "released_at" timestamp with time zone,
  "released_reason" text,
  "created_at" timestamp with time zone DEFAULT now(),
  "updated_at" timestamp with time zone DEFAULT now(),
  PRIMARY KEY (id)
);
CREATE TABLE public.chip_requests (
  "id" uuid DEFAULT gen_random_uuid(),
  "club_id" uuid,
  "requester_id" uuid,
  "approver_id" uuid,
  "amount" numeric,
  "note" text,
  "status" text DEFAULT 'pending'::text,
  "responded_by" uuid,
  "responded_at" timestamp with time zone,
  "created_at" timestamp with time zone DEFAULT now(),
  "op_id" uuid,
  PRIMARY KEY (id)
);
CREATE TABLE public.club_members (
  "club_id" uuid,
  "user_id" uuid,
  "role" text DEFAULT 'player'::text,
  "agent_id" uuid,
  "joined_at" timestamp with time zone DEFAULT now(),
  "parent_agent_id" uuid,
  "invited_by" uuid,
  "notes" text,
  "last_active_at" timestamp with time zone,
  "created_at" timestamp with time zone DEFAULT now(),
  "updated_at" timestamp with time zone DEFAULT now(),
  "is_bot" boolean DEFAULT false,
  "status" text DEFAULT 'active'::text,
  "chip_balance" numeric(20,2) DEFAULT 0,
  "diamonds" integer DEFAULT 0,
  "is_active" boolean DEFAULT true,
  "orange_ball_status" text DEFAULT 'inactive'::text,
  "rank_level" integer DEFAULT 1,
  "credit_limit" numeric(15,2) DEFAULT 0,
  "credit_used" numeric(15,2) DEFAULT 0,
  "nickname" text,
  "last_active" timestamp with time zone DEFAULT now(),
  "tier" text DEFAULT 'bronze'::text,
  "trust_score" integer DEFAULT 50,
  "sessions_played" integer DEFAULT 0,
  "promo_balance" numeric(14,2) DEFAULT 0,
  "chips_won" bigint DEFAULT 0,
  "chips_lost" bigint DEFAULT 0,
  "commission_rate" numeric(5,2) DEFAULT 0,
  "rakeback_rate" numeric(5,2) DEFAULT 0,
  "hands_played" integer DEFAULT 0,
  "total_rake_paid" bigint DEFAULT 0,
  "biggest_pot" bigint DEFAULT 0,
  "locked_chips" integer DEFAULT 0,
  "player_rakeback_pct" numeric(5,4) DEFAULT 0.0000,
  "held_chips" numeric DEFAULT 0,
  "display_name" text,
  "is_prepaid" boolean DEFAULT true,
  "promo_received_total" numeric(14,2) DEFAULT 0,
  "promo_wagered" numeric(14,2) DEFAULT 0,
  "promo_playthrough_required" numeric(14,2) DEFAULT 0,
  "missions_completed" integer DEFAULT 0,
  "membership_lifecycle_status" text DEFAULT 'active'::text,
  "departed_at" timestamp with time zone,
  "departed_by" uuid,
  "departure_reason" text,
  "player_rakeback_explicit" boolean DEFAULT false,
  PRIMARY KEY (club_id, user_id)
);
CREATE TABLE public.clubs (
  "id" uuid,
  "name" text,
  "description" text,
  "owner_id" uuid,
  "created_at" timestamp with time zone DEFAULT now(),
  "is_union" boolean DEFAULT false,
  "club_id" integer,
  "avatar_url" text,
  "is_public" boolean DEFAULT true,
  "requires_approval" boolean DEFAULT false,
  "gps_restricted" boolean DEFAULT false,
  "settings" jsonb DEFAULT '{"rake_cap": 15, "max_buy_in_bb": 200, "min_buy_in_bb": 40, "allow_straddle": true, "time_bank_seconds": 30, "allow_run_it_twice": true, "default_rake_percent": 5}'::jsonb,
  "updated_at" timestamp with time zone DEFAULT now(),
  "union_id" uuid,
  "color_theme" text DEFAULT 'royal-blue'::text,
  "slug" text,
  "chip_treasury" numeric(18,2) DEFAULT 100000,
  "total_rake" numeric(18,2) DEFAULT 0,
  "online_count" integer DEFAULT 0,
  "game_types" text[] DEFAULT ARRAY['NLH'::text],
  "member_count" integer DEFAULT 0,
  "table_count" integer DEFAULT 0,
  "promo_balance" numeric(14,2) DEFAULT 0,
  "code" text,
  "rake_percent" numeric(5,2) DEFAULT 5.0,
  "rake_cap_bb" numeric(8,2) DEFAULT 3.0,
  "max_tables" integer DEFAULT 20,
  "max_members" integer DEFAULT 500,
  "status" text DEFAULT 'active'::text,
  "hands_played" bigint DEFAULT 0,
  "logo_url" text,
  "banner_url" text,
  "game_variants" text[] DEFAULT ARRAY['nlh'::text],
  "settlement_locked" boolean DEFAULT false,
  "settlement_locked_until" timestamp with time zone,
  "auto_settlement_enabled" boolean DEFAULT true,
  "auto_settlement_day" text DEFAULT 'monday'::text,
  "auto_settlement_hour" integer DEFAULT 10,
  "club_commission_rate" numeric(5,4) DEFAULT 0.9000,
  "insurance_balance" numeric(14,2) DEFAULT 0,
  "bbj_enabled" boolean,
  "player_level" integer DEFAULT 1,
  "hierarchy_level" integer DEFAULT 1,
  "level" integer DEFAULT 1,
  "player_threshold_current" integer DEFAULT 0,
  "player_threshold_next" integer DEFAULT 30,
  "hierarchy_units" numeric(10,2) DEFAULT 0,
  "hierarchy_units_rounded_up" integer DEFAULT 0,
  "hierarchy_threshold_current" integer DEFAULT 0,
  "hierarchy_threshold_next" integer DEFAULT 2,
  "tags" text[] DEFAULT '{}'::text[],
  "average_rating" numeric(3,2) DEFAULT 0,
  "game_type" text DEFAULT 'Texas Holdem'::text,
  "settlement_lock_until" timestamp with time zone,
  "card_image_url" text,
  "active_players" integer DEFAULT 0,
  "default_rake_percent" numeric(5,2) DEFAULT '-1'::integer,
  "rake_cap" numeric(18,4) DEFAULT '-1'::integer,
  "min_buyin_bb" integer DEFAULT 20,
  "max_buyin_bb" integer DEFAULT 200,
  "allow_straddle" boolean DEFAULT true,
  "allow_run_it_twice" boolean DEFAULT true,
  "allow_rabbit_hunt" boolean DEFAULT false,
  "logo" text,
  "is_private" boolean DEFAULT false,
  "min_buy_in" numeric(18,4) DEFAULT 0,
  "max_buy_in" numeric(18,4) DEFAULT 0,
  "default_game_type" text DEFAULT 'NLHE'::text,
  "allow_insurance" boolean DEFAULT false,
  "auto_approve_agents" boolean DEFAULT false,
  "auto_settlement" boolean DEFAULT false,
  "active_tables" integer DEFAULT 0,
  "admin_count" integer DEFAULT 0,
  "super_agent_count" integer DEFAULT 0,
  "agent_count" integer DEFAULT 0,
  "chip_pool" numeric(18,2) DEFAULT 0,
  "bbj_rake_enabled" boolean DEFAULT true,
  "spins_enabled" boolean DEFAULT false,
  "spins_preseed_amount" integer DEFAULT 0,
  "spins_wallet_funding" text DEFAULT 'PROMO'::text,
  "ticker_enabled" boolean DEFAULT true,
  "guarantee_treasury_floor" numeric DEFAULT 0,
  "guarantee_enforcement_enabled" boolean DEFAULT true,
  "tagline" text,
  "opening_checklist_started_at" timestamp with time zone,
  "lobby_message" text,
  "lobby_message_updated_at" timestamp with time zone,
  "message_revision" bigint DEFAULT 1,
  "lifecycle_status" text DEFAULT 'active'::text,
  "retired_at" timestamp with time zone,
  "retired_by" uuid,
  "retirement_reason" text,
  "asset" text DEFAULT 'chips'::text,
  "is_platform" boolean DEFAULT false,
  "hit_run_enabled" boolean DEFAULT true,
  "hit_run_hands" integer DEFAULT 10,
  UNIQUE (club_id),
  PRIMARY KEY (id)
);
CREATE TABLE public.friend_requests (
  "id" uuid DEFAULT gen_random_uuid(),
  "sender_id" uuid,
  "recipient_id" uuid,
  "status" text DEFAULT 'pending'::text,
  "created_at" timestamp with time zone DEFAULT now(),
  "updated_at" timestamp with time zone DEFAULT now(),
  PRIMARY KEY (id)
);
CREATE TABLE public.friendships (
  "id" uuid DEFAULT gen_random_uuid(),
  "user_id" uuid,
  "friend_id" uuid,
  "status" text DEFAULT 'pending'::text,
  "created_at" timestamp with time zone DEFAULT now(),
  PRIMARY KEY (id),
  UNIQUE (user_id, friend_id)
);
CREATE TABLE public.gdpr_deletion_requests (
  "id" uuid DEFAULT gen_random_uuid(),
  "user_id" uuid,
  "requested_by" uuid,
  "reason" text,
  "status" text DEFAULT 'pending'::text,
  "anonymized_at" timestamp with time zone,
  "completed_at" timestamp with time zone,
  "error_detail" text,
  "summary" jsonb DEFAULT '{}'::jsonb,
  "created_at" timestamp with time zone DEFAULT now(),
  PRIMARY KEY (id),
  CHECK ((status = ANY (ARRAY['pending'::text, 'anonymized'::text, 'completed'::text, 'failed'::text, 'cancelled'::text])))
);
CREATE TABLE public.hand_audit_decisions (
  "id" uuid DEFAULT gen_random_uuid(),
  "user_id" uuid,
  "hand_external_id" text,
  "decision_key" text,
  "question_id" text,
  "game_id" text,
  "street" text,
  "hero_position" text,
  "villain_position" text,
  "spot_type" text,
  "hero_hand" text,
  "board_cards" jsonb DEFAULT '[]'::jsonb,
  "player_action" text,
  "solver_action" text,
  "selected_frequency" numeric(6,2),
  "optimal_frequency" numeric(6,2),
  "classification" text,
  "ev_loss" numeric,
  "ev_loss_measured" boolean DEFAULT false,
  "solver_verified" boolean DEFAULT false,
  "solver_source" text,
  "match_tier" integer,
  "audited_at" timestamp with time zone DEFAULT now(),
  "created_at" timestamp with time zone DEFAULT now(),
  "updated_at" timestamp with time zone DEFAULT now(),
  "stack_depth_bb" numeric(6,1),
  "evidence_scope" text,
  PRIMARY KEY (id),
  UNIQUE (user_id, hand_external_id, decision_key)
);
CREATE TABLE public.leak_drill_answers (
  "id" uuid DEFAULT gen_random_uuid(),
  "batch_id" uuid,
  "user_id" uuid,
  "leak_id" text,
  "question_id" text,
  "selected_answer" text,
  "correct_answer" text,
  "correct" boolean,
  "timed_out" boolean DEFAULT false,
  "explanation" text,
  "solver_source" text,
  "classification" text,
  "answered_at" timestamp with time zone DEFAULT now(),
  UNIQUE (user_id, batch_id, question_id),
  PRIMARY KEY (id)
);
CREATE TABLE public.leak_drill_attempts (
  "id" uuid DEFAULT gen_random_uuid(),
  "batch_id" uuid,
  "user_id" uuid,
  "leak_id" text,
  "review_id" text,
  "source_table" text DEFAULT 'user_leaks'::text,
  "attempt_number" integer,
  "total_questions" smallint,
  "correct_answers" smallint,
  "accuracy" numeric(5,4),
  "passed" boolean,
  "first_attempt" boolean,
  "remediation_mastered" boolean,
  "server_verified" boolean DEFAULT true,
  "evidence" jsonb DEFAULT '[]'::jsonb,
  "completed_at" timestamp with time zone DEFAULT now(),
  "created_at" timestamp with time zone DEFAULT now(),
  UNIQUE (batch_id),
  UNIQUE (user_id, leak_id, attempt_number),
  PRIMARY KEY (id),
  UNIQUE (user_id, leak_id, review_id)
);
CREATE TABLE public.leak_drill_sessions (
  "batch_id" uuid,
  "user_id" uuid,
  "leak_id" text,
  "question_ids" jsonb,
  "attempt_number" integer,
  "started_at" timestamp with time zone DEFAULT now(),
  "completed_at" timestamp with time zone,
  UNIQUE (user_id, leak_id, attempt_number),
  PRIMARY KEY (batch_id)
);
CREATE TABLE public.leak_hand_examples (
  "id" uuid DEFAULT gen_random_uuid(),
  "leak_id" uuid,
  "hand_history_id" uuid,
  "hand_data" jsonb,
  "situation_class" text,
  "ev_loss" numeric(8,2),
  "created_at" timestamp with time zone DEFAULT now(),
  PRIMARY KEY (id)
);
CREATE TABLE public.leak_review_operations (
  "id" uuid DEFAULT gen_random_uuid(),
  "user_id" uuid,
  "leak_id" text,
  "review_id" text,
  "created_at" timestamp with time zone DEFAULT now(),
  PRIMARY KEY (id),
  UNIQUE (user_id, leak_id, review_id)
);
CREATE TABLE public.leak_review_state (
  "id" uuid DEFAULT gen_random_uuid(),
  "user_id" uuid,
  "leak_id" text,
  "ease" numeric(4,2) DEFAULT 2.5,
  "interval_days" integer DEFAULT 0,
  "due_at" timestamp with time zone DEFAULT now(),
  "reps" integer DEFAULT 0,
  "lapses" integer DEFAULT 0,
  "strong_streak" integer DEFAULT 0,
  "retired" boolean DEFAULT false,
  "last_score" numeric(4,3),
  "history" jsonb DEFAULT '[]'::jsonb,
  "last_outcome" jsonb DEFAULT '{}'::jsonb,
  "schema_version" integer DEFAULT 1,
  "created_at" timestamp with time zone DEFAULT now(),
  "updated_at" timestamp with time zone DEFAULT now(),
  "remediation_baseline_at" timestamp with time zone,
  PRIMARY KEY (id)
);
CREATE TABLE public.meta_compliance_callbacks (
  "confirmation_code" text,
  "callback_type" text,
  "fb_user_id" text,
  "matched_user_id" uuid,
  "status" text,
  "detail" jsonb DEFAULT '{}'::jsonb,
  "created_at" timestamp with time zone DEFAULT now(),
  "completed_at" timestamp with time zone,
  CHECK ((callback_type = ANY (ARRAY['data_deletion'::text, 'deauthorize'::text]))),
  PRIMARY KEY (confirmation_code),
  CHECK ((status = ANY (ARRAY['received'::text, 'queued'::text, 'completed'::text, 'no_account_found'::text, 'revoked'::text, 'failed'::text])))
);
CREATE TABLE public.notifications (
  "id" uuid DEFAULT gen_random_uuid(),
  "user_id" uuid,
  "type" text,
  "title" text,
  "message" text,
  "data" jsonb DEFAULT '{}'::jsonb,
  "read" boolean DEFAULT false,
  "created_at" timestamp with time zone DEFAULT now(),
  "updated_at" timestamp with time zone DEFAULT now(),
  "is_read" boolean DEFAULT false,
  "action_url" text,
  "metadata" jsonb DEFAULT '{}'::jsonb,
  "actor_id" uuid,
  "link" text,
  "read_at" timestamp with time zone,
  PRIMARY KEY (id)
);
CREATE TABLE public.operational_alert_events (
  "id" bigint GENERATED BY DEFAULT AS IDENTITY,
  "source" text,
  "event_key" text,
  "alertname" text,
  "status" text,
  "severity" text,
  "payload" jsonb,
  "received_at" timestamp with time zone DEFAULT clock_timestamp(),
  "last_received_at" timestamp with time zone DEFAULT clock_timestamp(),
  "delivery_count" bigint DEFAULT 1,
  "investigation_status" text DEFAULT 'new'::text,
  "investigation" jsonb DEFAULT '{}'::jsonb,
  "investigation_touched_at" timestamp with time zone,
  CHECK (((length(alertname) >= 1) AND (length(alertname) <= 240))),
  CHECK (((length(event_key) >= 1) AND (length(event_key) <= 512))),
  CHECK ((investigation_status = ANY (ARRAY['new'::text, 'investigating'::text, 'blocked'::text, 'verified_fixed'::text, 'historical'::text, 'test'::text, 'informational'::text]))) NOT VALID,
  CHECK (((source <> 'owner-accounting-notifications'::text) OR (NOT ((payload ->> 'target_task_id'::text) IS DISTINCT FROM '01a09b86-5ba8-7290-8657-1041f13dd3ca'::text)) OR ((((id)::text || ':'::text) || md5((payload)::text)) = ANY ('{176726:cc113f38e40a93b8520864eca62e7e3e,227426:b11b3ba5d70fbb126240a3c16283b4bb,231885:c44c78e803cea2d4d603cf96d3583059,232673:c560e82c8f12be3422223ce514d21f05,232709:1bb6ac47e6d8b5f496139c51a6de25d5,233193:c30c48c046eefb23ad1c09b992027db3,238605:8429b853e0f05c64cc1b1025171b9345,239780:df146a7e9f1866ee05749a2c5020e922,241236:5faa9933836e53fb09a5704957d7c22f,243476:f8f6666ce0b8025c69c2d562d6060131,244412:6dc9e61c414b63fd895945d5cf08ee5f,244441:9ce6c8c1c64ed8211f172f0ec3f5ad02,244705:49321089308da0be3bd9f6953241554c,248809:d1ce978c90eea826e6a73a779a80db44,249845:12a5baaf73df3d64a955e3aad453f5f4}'::text[])))),
  CHECK (((jsonb_typeof(payload) = 'object'::text) AND (octet_length((payload)::text) <= 262144))),
  PRIMARY KEY (id),
  CHECK (((length(severity) >= 1) AND (length(severity) <= 40))),
  CHECK (((length(source) >= 1) AND (length(source) <= 120))),
  UNIQUE (source, event_key),
  CHECK ((status = ANY (ARRAY['firing'::text, 'resolved'::text, 'info'::text])))
);
CREATE TABLE public.pa_coach_feedback (
  "id" uuid DEFAULT gen_random_uuid(),
  "user_id" uuid,
  "leak_id" text,
  "decision_key" text,
  "feedback_type" text,
  "note" text,
  "status" text DEFAULT 'open'::text,
  "created_at" timestamp with time zone DEFAULT now(),
  "updated_at" timestamp with time zone DEFAULT now(),
  PRIMARY KEY (id)
);
CREATE TABLE public.pa_coaching_goals (
  "id" uuid DEFAULT gen_random_uuid(),
  "user_id" uuid,
  "leak_id" text,
  "title" text,
  "metric" text,
  "target_value" numeric,
  "current_value" numeric,
  "status" text DEFAULT 'active'::text,
  "due_at" timestamp with time zone,
  "created_at" timestamp with time zone DEFAULT now(),
  "updated_at" timestamp with time zone DEFAULT now(),
  PRIMARY KEY (id)
);
CREATE TABLE public.pa_coaching_preferences (
  "user_id" uuid,
  "saved_view" text DEFAULT 'coach'::text,
  "analysis_depth" text DEFAULT 'guided'::text,
  "panel_layout" jsonb DEFAULT '{}'::jsonb,
  "updated_at" timestamp with time zone DEFAULT now(),
  "retention_days" integer,
  "last_retention_run_at" timestamp with time zone,
  "weekly_digest_opt_in" boolean DEFAULT false,
  PRIMARY KEY (user_id)
);
CREATE TABLE public.pa_data_lifecycle_receipts (
  "id" uuid DEFAULT gen_random_uuid(),
  "user_id" uuid,
  "action" text,
  "scope" text,
  "item_counts" jsonb DEFAULT '{}'::jsonb,
  "receipt_fingerprint" text,
  "created_at" timestamp with time zone DEFAULT now(),
  PRIMARY KEY (id)
);
CREATE TABLE public.pa_leak_audit_jobs (
  "id" uuid DEFAULT gen_random_uuid(),
  "user_id" uuid,
  "status" text DEFAULT 'queued'::text,
  "stage" text DEFAULT 'queued'::text,
  "audit_cursor" text,
  "progress" jsonb DEFAULT '{}'::jsonb,
  "result" jsonb,
  "reconciliation" jsonb,
  "engine_version" text DEFAULT 'pa-leak-audit-v2'::text,
  "attempt_count" integer DEFAULT 0,
  "worker_token" uuid,
  "lease_expires_at" timestamp with time zone,
  "error_code" text,
  "error_message" text,
  "queued_at" timestamp with time zone DEFAULT now(),
  "started_at" timestamp with time zone,
  "heartbeat_at" timestamp with time zone,
  "completed_at" timestamp with time zone,
  "created_at" timestamp with time zone DEFAULT now(),
  "updated_at" timestamp with time zone DEFAULT now(),
  PRIMARY KEY (id)
);
CREATE TABLE public.profiles (
  "id" uuid,
  "full_name" text,
  "display_name" text,
  "first_name" text,
  "last_name" text,
  "username" text,
  "email" text,
  "phone" text,
  "bio" text,
  "city" text,
  "state" text,
  "alias" text,
  "avatar_url" text DEFAULT '/avatars/table/free_ninja@2x.webp'::text,
  "role" text DEFAULT 'user'::text,
  "status" text DEFAULT 'active'::text,
  "is_vip" boolean DEFAULT false,
  "is_horse" boolean DEFAULT false,
  "is_admin" boolean DEFAULT false,
  "is_online" boolean DEFAULT false,
  "player_number" text,
  "diamonds" bigint DEFAULT 0,
  "diamond_balance" bigint DEFAULT 0,
  "diamond_multiplier" numeric(3,2) DEFAULT 1.00,
  "level" integer DEFAULT 1,
  "tier" text DEFAULT 'Newcomer'::text,
  "skill_tier" text DEFAULT 'Newcomer'::text,
  "login_streak" integer DEFAULT 0,
  "streak_days" integer DEFAULT 0,
  "settings" jsonb DEFAULT '{}'::jsonb,
  "preferences" jsonb DEFAULT '{}'::jsonb,
  "social_page_id" uuid,
  "favorite_venue" uuid,
  "home_poker_club" uuid,
  "referred_by" uuid,
  "friends_count" integer DEFAULT 0,
  "hendon_total_cashes" integer DEFAULT 0,
  "hendon_total_earnings" numeric DEFAULT 0,
  "email_verified" boolean DEFAULT false,
  "phone_verified" boolean DEFAULT false,
  "onboarding_complete" boolean DEFAULT false,
  "last_login" timestamp with time zone DEFAULT now(),
  "last_login_date" date DEFAULT CURRENT_DATE,
  "last_seen" timestamp with time zone DEFAULT now(),
  "created_at" timestamp with time zone DEFAULT now(),
  "updated_at" timestamp with time zone DEFAULT now(),
  "training_view_mode" text DEFAULT 'grid'::text,
  "last_trivia_date" date,
  "trivia_streak" integer DEFAULT 0,
  "trivia_high_score" integer DEFAULT 0,
  "total_hands_played" integer DEFAULT 0,
  "notification_token" text,
  "referral_code" text,
  "horse_status" character varying DEFAULT 'available'::character varying,
  "horse_profile" jsonb DEFAULT '{}'::jsonb,
  "sounds_enabled" boolean DEFAULT true,
  "vibrations_enabled" boolean DEFAULT true,
  "show_stack_bb" boolean DEFAULT false,
  "birth_year" integer,
  "favorite_hand_type" text DEFAULT 'holdem'::text,
  "card_back_preference" text DEFAULT 'white'::text,
  "country" text,
  "website" text,
  "twitter" text,
  "instagram" text,
  "hendon_url" text,
  "favorite_game" text,
  "favorite_hand" text,
  "home_casino" text,
  "cover_photo_url" text,
  "favorite_hand_plo" text,
  "app_settings" jsonb DEFAULT '{}'::jsonb,
  "display_name_preference" text DEFAULT 'full_name'::text,
  "cover_photo_position" text DEFAULT '50% 50%'::text,
  "tiktok" text,
  "telegram" text,
  "birthday" date,
  "hendon_biggest_cash" numeric,
  "use_real_name" boolean DEFAULT false,
  "streak_count" integer DEFAULT 0,
  "access_tier" text DEFAULT 'Full_Access'::text,
  "vip_tier" text,
  "vip_expires_at" timestamp with time zone,
  "last_active" timestamp with time zone DEFAULT now(),
  "poker_near_me_preferences" jsonb DEFAULT '{"geofenceAlerts": true, "locationEnabled": true, "showNewcomerFriendly": true}'::jsonb,
  "can_review" boolean DEFAULT true,
  "deleted_reviews_count" integer DEFAULT 0,
  "kyc_status" text DEFAULT 'NONE'::text,
  "kyc_provider" text,
  "kyc_inquiry_id" text,
  "kyc_completed_at" timestamp with time zone,
  "kyc_rejection_reason" text,
  "age_verified" boolean DEFAULT false,
  "age_verified_at" timestamp with time zone,
  "jurisdiction_country" text,
  "mfa_required" boolean DEFAULT false,
  "hub_preferences" jsonb DEFAULT '{}'::jsonb,
  "friend_preferences" jsonb DEFAULT '{}'::jsonb,
  "store_preferences" jsonb DEFAULT '{}'::jsonb,
  "messenger_preferences" jsonb DEFAULT '{}'::jsonb,
  "reels_preferences" jsonb DEFAULT '{}'::jsonb,
  "over_18_attested_at" timestamp with time zone,
  "jurisdiction_region" text,
  "jurisdiction_acknowledged_at" timestamp with time zone,
  "home_games_onboarded_at" timestamp with time zone,
  "social_profile_completed" boolean DEFAULT false,
  "is_farming_flagged" boolean DEFAULT false,
  "stripe_customer_id" text,
  "club_arena_tos_accepted_at" timestamp with time zone,
  "bankroll_preferences" jsonb,
  "memory_games_preferences" jsonb,
  "news_preferences" jsonb,
  "video_library_preferences" jsonb,
  "memory_elo" integer,
  "arena_avatar_url" text,
  "equipped_frame" text,
  "equipped_aura" text,
  "use_avatar_as_profile_pic" boolean DEFAULT false,
  "status_text" text,
  "player_tags" text[] DEFAULT '{}'::text[],
  "vip_lifetime_card_purchase_id" uuid,
  "lifetime_vip_since" timestamp with time zone,
  "trivia_preferences" jsonb DEFAULT '{}'::jsonb,
  "trivia_preferences_revision" bigint DEFAULT 0,
  "vip_gift_id" uuid,
  "club_arena_tos_revision" text,
  PRIMARY KEY (id)
);
CREATE TABLE public.push_outbox (
  "id" uuid DEFAULT gen_random_uuid(),
  "recipient_user_id" uuid,
  "title" text,
  "body" text,
  "url" text,
  "icon_url" text,
  "badge_url" text,
  "tag" text,
  "status" text DEFAULT 'pending'::text,
  "attempts" integer DEFAULT 0,
  "failure_reason" text,
  "related_entity_id" uuid,
  "event" text,
  "created_at" timestamp with time zone DEFAULT now(),
  "sent_at" timestamp with time zone,
  "claimed_at" timestamp with time zone,
  "image_url" text,
  "accounting_notification_id" uuid,
  "next_attempt_at" timestamp with time zone,
  PRIMARY KEY (id)
);
CREATE TABLE public.push_subscriptions (
  "id" uuid DEFAULT gen_random_uuid(),
  "user_id" uuid,
  "endpoint" text,
  "p256dh" text,
  "auth" text,
  "user_agent" text,
  "device_label" text,
  "is_active" boolean DEFAULT true,
  "failure_count" integer DEFAULT 0,
  "last_failure_reason" text,
  "last_used_at" timestamp with time zone,
  "last_receipt_at" timestamp with time zone,
  "created_at" timestamp with time zone DEFAULT now(),
  "updated_at" timestamp with time zone DEFAULT now(),
  "device_id" text,
  "transport" text DEFAULT 'webpush'::text,
  "platform" text,
  "rotation_revision" bigint DEFAULT 1,
  PRIMARY KEY (id),
  UNIQUE (user_id, endpoint)
);
CREATE TABLE public.rakeback_period_payouts (
  "id" uuid DEFAULT gen_random_uuid(),
  "rakeback_period_id" uuid,
  "club_id" uuid,
  "user_id" uuid,
  "user_rake_contribution" numeric(20,4),
  "rakeback_pct" numeric(5,2),
  "payout_amount" numeric(20,4),
  "currency" text DEFAULT 'CHIPS'::text,
  "wallet_transaction_id" uuid,
  "status" text DEFAULT 'paid'::text,
  "paid_at" timestamp with time zone,
  "failure_reason" text,
  "created_at" timestamp with time zone DEFAULT now(),
  PRIMARY KEY (id),
  UNIQUE (rakeback_period_id, user_id)
);
CREATE TABLE public.sandbox_analytics (
  "id" uuid DEFAULT gen_random_uuid(),
  "user_id" uuid,
  "position" text DEFAULT 'BTN'::text,
  "street" text DEFAULT 'preflop'::text,
  "game_type" text DEFAULT 'cash'::text,
  "action_taken" text,
  "is_correct" boolean,
  "hand_strength" text,
  "created_at" timestamp with time zone DEFAULT now(),
  PRIMARY KEY (id)
);
CREATE TABLE public.sandbox_bookmarks (
  "id" uuid DEFAULT gen_random_uuid(),
  "user_id" uuid,
  "label" text,
  "hero_hand" text,
  "hero_position" text,
  "hero_stack" numeric,
  "game_type" text,
  "board_flop" text,
  "board_turn" text,
  "board_river" text,
  "villains" jsonb DEFAULT '[]'::jsonb,
  "action_history" jsonb DEFAULT '[]'::jsonb,
  "pot_size_bb" numeric,
  "created_at" timestamp with time zone DEFAULT now(),
  "updated_at" timestamp with time zone DEFAULT now(),
  PRIMARY KEY (id)
);
CREATE TABLE public.sandbox_coach_results (
  "id" uuid DEFAULT gen_random_uuid(),
  "user_id" uuid,
  "session_id" uuid,
  "hero_hand" text,
  "hero_position" text,
  "street" text,
  "board" text,
  "user_pick" text,
  "gto_action" text,
  "is_correct" boolean,
  "ev_delta" numeric(8,4),
  "created_at" timestamp with time zone DEFAULT now(),
  "ev_delta_estimated" boolean DEFAULT false,
  PRIMARY KEY (id)
);
CREATE TABLE public.sandbox_equity_history (
  "id" uuid DEFAULT gen_random_uuid(),
  "user_id" uuid,
  "session_id" uuid,
  "hero_hand" text,
  "villain_range" text,
  "street" text,
  "equity_pct" numeric(6,3),
  "ev_hero" numeric(8,4),
  "board_cards" text,
  "created_at" timestamp with time zone DEFAULT now(),
  PRIMARY KEY (id)
);
CREATE TABLE public.sandbox_quiz_results (
  "id" uuid DEFAULT gen_random_uuid(),
  "user_id" uuid,
  "scenario_hash" text,
  "user_action" text,
  "correct_action" text,
  "is_correct" boolean DEFAULT false,
  "created_at" timestamp with time zone DEFAULT now(),
  PRIMARY KEY (id)
);
CREATE TABLE public.sandbox_results (
  "id" uuid,
  "session_id" uuid,
  "primary_action" character varying(50),
  "primary_frequency" numeric(5,2),
  "primary_ev" numeric(8,4),
  "alternative_actions" jsonb,
  "data_source" character varying(30),
  "confidence" character varying(20),
  "sensitivity_flags" text[],
  "why_not_check" text,
  "truth_seal" jsonb,
  "created_at" timestamp with time zone DEFAULT now(),
  "ev_loss_bb" numeric,
  "full_analysis" jsonb,
  PRIMARY KEY (id)
);
CREATE TABLE public.sandbox_saved_hands (
  "id" uuid DEFAULT gen_random_uuid(),
  "user_id" uuid,
  "folder_name" text,
  "tags" text[] DEFAULT '{}'::text[],
  "state_json" jsonb,
  "created_at" timestamp with time zone DEFAULT now(),
  PRIMARY KEY (id)
);
CREATE TABLE public.sandbox_sessions (
  "id" uuid,
  "user_id" uuid,
  "hero_hand" character varying(10),
  "hero_position" character varying(10),
  "hero_stack_bb" integer,
  "game_type" character varying(20),
  "num_opponents" integer,
  "board_flop" character varying(10),
  "board_turn" character varying(5),
  "board_river" character varying(5),
  "villain_config" jsonb,
  "bet_sizing_preset" character varying(20),
  "pot_size_bb" numeric(8,2),
  "created_at" timestamp with time zone DEFAULT now(),
  "action_history" jsonb,
  PRIMARY KEY (id)
);
CREATE TABLE public.sandbox_shared_scenarios (
  "id" text,
  "creator_id" uuid,
  "state_json" jsonb,
  "views" integer DEFAULT 0,
  "created_at" timestamp with time zone DEFAULT now(),
  PRIMARY KEY (id)
);
CREATE TABLE public.sandbox_templates (
  "id" uuid DEFAULT gen_random_uuid(),
  "user_id" uuid,
  "name" text,
  "scenario_json" jsonb DEFAULT '{}'::jsonb,
  "created_at" timestamp with time zone DEFAULT now(),
  PRIMARY KEY (id)
);
CREATE TABLE public.solution_bookmarks (
  "id" uuid DEFAULT gen_random_uuid(),
  "user_id" uuid,
  "spot_id" text,
  "scenario_hash" text,
  "notes" text,
  "created_at" timestamp with time zone DEFAULT now(),
  PRIMARY KEY (id)
);
CREATE TABLE public.table_seats (
  "id" uuid,
  "table_id" uuid,
  "seat_number" integer,
  "user_id" uuid,
  "player_id" integer,
  "member_id" uuid,
  "stack" numeric(15,2) DEFAULT 0,
  "is_sitting_out" boolean DEFAULT false,
  "is_away" boolean DEFAULT false,
  "joined_at" timestamp with time zone DEFAULT now(),
  "horse_id" uuid,
  "scheduled_leave_hands" integer,
  "left_at" timestamp with time zone,
  "status" text DEFAULT 'active'::text,
  "leave_pending" boolean DEFAULT false,
  "auto_rebuy" boolean DEFAULT false,
  "time_bank_remaining" integer DEFAULT 30,
  "time_bank_uses_remaining" integer DEFAULT 4,
  "club_id" uuid,
  "sit_out_at" timestamp with time zone,
  "entry_hold" text,
  "entry_post_agreed" boolean DEFAULT false,
  "occupancy_id" uuid DEFAULT gen_random_uuid(),
  "active_game_scope" text,
  "active_parent_key" text,
  "terminal_closed_at" timestamp with time zone,
  UNIQUE (user_id, active_game_scope) DEFERRABLE INITIALLY DEFERRED,
  PRIMARY KEY (id),
  UNIQUE (table_id, seat_number)
);
CREATE TABLE public.tournament_players (
  "id" uuid DEFAULT gen_random_uuid(),
  "tournament_id" uuid,
  "user_id" uuid,
  "username" text,
  "chips" integer DEFAULT 0,
  "status" text DEFAULT 'registered'::text,
  "position" integer,
  "prize" numeric(15,2) DEFAULT 0,
  "rebuys" integer DEFAULT 0,
  "add_on" boolean DEFAULT false,
  "registered_at" timestamp with time zone DEFAULT now(),
  "eliminated_at" timestamp with time zone,
  "bounties_collected" integer DEFAULT 0,
  "bounty_winnings" numeric(15,2) DEFAULT 0,
  "mystery_bounty_value" numeric(15,2) DEFAULT 0,
  "current_bounty" numeric DEFAULT 0,
  "table_id" uuid,
  "seat_number" integer,
  "chip_count" numeric DEFAULT 0,
  "club_id" uuid,
  "is_satellite_qualifier" boolean DEFAULT false,
  "rebuy_prompt_until" timestamp with time zone,
  "push_15m_sent" boolean DEFAULT false,
  "push_2m_sent" boolean DEFAULT false,
  "source_satellite_id" uuid,
  "elimination_sequence" bigint,
  "terminal_closed_at" timestamp with time zone,
  PRIMARY KEY (id),
  UNIQUE (tournament_id, user_id)
);
CREATE TABLE public.tournament_tickets (
  "id" uuid DEFAULT gen_random_uuid(),
  "club_id" uuid,
  "issued_by" uuid,
  "holder_id" uuid,
  "value" numeric,
  "note" text,
  "status" text DEFAULT 'issued'::text,
  "redeemed_at" timestamp with time zone,
  "cancelled_at" timestamp with time zone,
  "created_at" timestamp with time zone DEFAULT now(),
  "redemption_mode" text DEFAULT 'wallet_chips'::text,
  "source_tournament_id" uuid,
  "source_satellite_id" uuid,
  "source_refund_entitlement_id" uuid,
  "source_satellite_award_place" integer,
  "entry_prize" numeric(15,2),
  "entry_bounty" numeric(15,2),
  "entry_fee" numeric(15,2),
  PRIMARY KEY (id)
);
CREATE TABLE public.tournaments (
  "id" uuid DEFAULT gen_random_uuid(),
  "name" text,
  "description" text,
  "game_type" text DEFAULT 'NLH'::text,
  "variant" text,
  "buy_in_amount" numeric(15,2),
  "buy_in_fee" numeric(15,2),
  "guaranteed_prize" numeric(15,2) DEFAULT 0,
  "start_time" timestamp with time zone,
  "status" text DEFAULT 'ANNOUNCED'::text,
  "current_players" integer DEFAULT 0,
  "max_players" integer,
  "late_reg_mins" integer DEFAULT 60,
  "starting_chips" integer DEFAULT 10000,
  "blind_structure" text DEFAULT 'Standard'::text,
  "payout_structure" text DEFAULT 'Standard'::text,
  "created_at" timestamp with time zone DEFAULT now(),
  "updated_at" timestamp with time zone DEFAULT now(),
  "club_id" uuid,
  "started_at" timestamp with time zone,
  "ended_at" timestamp with time zone,
  "current_level" integer DEFAULT 0,
  "prize_pool" numeric(18,2) DEFAULT 0,
  "is_rebuy" boolean DEFAULT false,
  "add_on_available" boolean DEFAULT false,
  "rebuy_cost" numeric(15,2) DEFAULT 0,
  "rebuy_chips" integer DEFAULT 0,
  "rebuy_levels" integer DEFAULT 4,
  "addon_cost" numeric(15,2) DEFAULT 0,
  "addon_chips" integer DEFAULT 0,
  "min_players" integer DEFAULT 3,
  "tournament_type" text DEFAULT 'MTT'::text,
  "is_bounty" boolean DEFAULT false,
  "bounty_amount" numeric(15,2) DEFAULT 0,
  "is_pko" boolean DEFAULT false,
  "is_mystery_bounty" boolean DEFAULT false,
  "mystery_bounty_min" numeric(15,2) DEFAULT 0,
  "mystery_bounty_max" numeric(15,2) DEFAULT 0,
  "is_xmtt" boolean DEFAULT false,
  "union_id" uuid,
  "is_multi_day" boolean DEFAULT false,
  "parent_tournament_id" uuid,
  "flight_number" integer,
  "day_number" integer DEFAULT 1,
  "total_days" integer DEFAULT 1,
  "flight_end_chips_snapshot" jsonb,
  "survivors_advance_to" uuid,
  "is_pinned" boolean DEFAULT false,
  "spin_multiplier" numeric DEFAULT 0,
  "is_premium_spin" boolean DEFAULT false,
  "prize_pool_finalized" boolean DEFAULT false,
  "is_turbo" boolean DEFAULT false,
  "blind_speed" text DEFAULT 'standard'::text,
  "spin_type" text DEFAULT 'standard'::text,
  "total_rake" numeric(18,2) DEFAULT 0,
  "late_reg_levels" integer DEFAULT 0,
  "addon_levels" integer DEFAULT 1,
  "is_reentry" boolean DEFAULT false,
  "satellite_target" uuid,
  "max_rebuys" integer DEFAULT 0,
  "max_reentries" integer DEFAULT 0,
  "level_started_at" timestamp with time zone,
  "addon_period_triggered" boolean DEFAULT false,
  "satellite_target_id" uuid,
  "final_table_triggered" boolean DEFAULT false,
  "bounty_pool" numeric(18,2) DEFAULT 0,
  "bounty_pool_paid" numeric DEFAULT 0,
  "on_break" boolean DEFAULT false,
  "break_started_at" timestamp with time zone,
  "break_ends_at" timestamp with time zone,
  "is_private" boolean DEFAULT false,
  "spin_locked_tiers" jsonb,
  "short_description" text,
  "is_vip_only" boolean DEFAULT false,
  "ban_chat" boolean,
  "all_in_or_fold" boolean DEFAULT false,
  "label_as_new" boolean DEFAULT false,
  "hide_club_name" boolean DEFAULT false,
  "action_time_seconds" integer DEFAULT 15,
  "table_size" integer DEFAULT 9,
  "accelerated_mtt" boolean DEFAULT false,
  "addon_break_minutes" integer DEFAULT 1,
  "big_blind_ante" boolean DEFAULT false,
  "authorized_to_register" boolean DEFAULT false,
  "early_bird_enabled" boolean DEFAULT false,
  "early_bird_chips" integer DEFAULT 0,
  "bubble_protection" boolean DEFAULT false,
  "final_table_deal_enabled" boolean DEFAULT false,
  "restart_every_minutes" integer,
  "synchronized_breaks" boolean DEFAULT true,
  "satellite_seats" integer,
  "schedule_id" uuid,
  "mystery_bounty_activation" text DEFAULT 'at_the_money'::text,
  "mystery_bounty_activation_value" numeric,
  "mystery_bounty_profile" text DEFAULT 'classic'::text,
  "mystery_bounty_top_percent" numeric DEFAULT 20,
  "mystery_bounty_regular_pool_percent" numeric DEFAULT 50,
  "mystery_bounty_pool_percent" numeric DEFAULT 50,
  "mystery_bounty_stage" text DEFAULT 'pending'::text,
  "mystery_bounty_activated_at" timestamp with time zone,
  "mystery_bounty_activated_players" integer,
  "mystery_bounty_pool_cents" bigint,
  "allow_rabbit_hunt" boolean DEFAULT true,
  "spin_reveal_lag_ms" integer,
  "addon_period_started_at" timestamp with time zone,
  "addon_period_ends_at" timestamp with time zone,
  "payout_percent" smallint DEFAULT 10,
  "free_buy" boolean DEFAULT false,
  "addon_from_start" boolean DEFAULT false,
  "spin_reveal_at" timestamp with time zone,
  "mystery_bounty_activation_generation" bigint DEFAULT 0,
  "entry_contract_locked" boolean DEFAULT false,
  "blind_level_state" jsonb,
  "payout_math_version" smallint DEFAULT 1,
  "payout_unit_cents" integer DEFAULT 1,
  "format_contract" text,
  "restart_source_id" uuid,
  "payout_depth_percent" numeric(5,2),
  "mtt_artwork" jsonb DEFAULT '{}'::jsonb,
  PRIMARY KEY (id)
);
CREATE TABLE public.unions (
  "id" uuid DEFAULT gen_random_uuid(),
  "name" text,
  "description" text,
  "owner_id" uuid,
  "avatar_url" text,
  "is_public" boolean DEFAULT true,
  "member_count" integer DEFAULT 0,
  "club_count" integer DEFAULT 0,
  "total_rake" numeric(15,2) DEFAULT 0,
  "settings" jsonb DEFAULT '{"shared_player_pool": true, "revenue_share_percent": 10, "cross_club_tournaments": true}'::jsonb,
  "created_at" timestamp with time zone DEFAULT now(),
  "updated_at" timestamp with time zone DEFAULT now(),
  "union_code" integer,
  "main_bbj_balance" numeric(14,2) DEFAULT 0,
  "backup_bbj_balance" numeric(14,2) DEFAULT 0,
  "promo_fund_balance" numeric(14,2) DEFAULT 0,
  "code" text,
  "insurance_balance" numeric(14,2) DEFAULT 0,
  "chip_balance" numeric(20,4) DEFAULT 0,
  "rake_wallet" numeric(20,4) DEFAULT 0,
  "bbj_wallet" numeric(20,4) DEFAULT 0,
  "promo_wallet" numeric(20,4) DEFAULT 0,
  "auto_settlement" boolean DEFAULT false,
  "level" integer DEFAULT 1,
  "player_level" integer DEFAULT 1,
  "hierarchy_level" integer DEFAULT 1,
  "total_players" integer DEFAULT 0,
  "total_admins" integer DEFAULT 0,
  "total_super_agents" integer DEFAULT 0,
  "total_agents" integer DEFAULT 0,
  "hierarchy_units" numeric(10,2) DEFAULT 0,
  "hierarchy_units_rounded_up" integer DEFAULT 0,
  "player_threshold_current" integer DEFAULT 30,
  "player_threshold_next" integer DEFAULT 34,
  "hierarchy_threshold_current" integer DEFAULT 2,
  "hierarchy_threshold_next" integer DEFAULT 2,
  "promo_funded_from_bbj" numeric DEFAULT 0,
  "promo_funded_from_bank" numeric DEFAULT 0,
  "slug" text,
  UNIQUE (code),
  PRIMARY KEY (id)
);
CREATE TABLE public.user_albums (
  "id" uuid DEFAULT gen_random_uuid(),
  "user_id" uuid,
  "name" text,
  "description" text,
  "cover_media_id" uuid,
  "is_system" boolean DEFAULT false,
  "created_at" timestamp with time zone DEFAULT now(),
  "updated_at" timestamp with time zone DEFAULT now(),
  PRIMARY KEY (id)
);
CREATE TABLE public.user_assistant_stats (
  "user_id" uuid,
  "total_sessions_reviewed" integer DEFAULT 0,
  "total_hands_analyzed" integer DEFAULT 0,
  "active_leaks_count" integer DEFAULT 0,
  "sandbox_sessions_count" integer DEFAULT 0,
  "last_sandbox_at" timestamp with time zone,
  "updated_at" timestamp with time zone DEFAULT now(),
  "resolved_leaks_count" integer DEFAULT 0,
  "last_audited_hand_at" timestamp with time zone,
  "last_audited_hand_id" uuid,
  "last_audited_matcher_version" text,
  PRIMARY KEY (user_id)
);
CREATE TABLE public.user_avatars (
  "id" uuid,
  "user_id" uuid,
  "avatar_type" text,
  "preset_avatar_id" text,
  "custom_image_url" text,
  "custom_prompt" text,
  "generation_timestamp" timestamp without time zone,
  "is_active" boolean DEFAULT true,
  "created_at" timestamp without time zone DEFAULT now(),
  "updated_at" timestamp without time zone DEFAULT now(),
  "equipped_frame" text,
  "equipped_aura" text,
  PRIMARY KEY (id),
  UNIQUE (user_id)
);
CREATE TABLE public.user_leaks (
  "id" uuid DEFAULT gen_random_uuid(),
  "user_id" uuid,
  "leak_category" text,
  "leak_name" text,
  "error_rate" numeric(5,4) DEFAULT 1.0,
  "confidence" numeric(5,4) DEFAULT 0.25,
  "total_samples" integer DEFAULT 1,
  "mistake_count" integer DEFAULT 1,
  "detected_at" timestamp with time zone DEFAULT now(),
  "clinic_id" text,
  "is_active" boolean DEFAULT true,
  "created_at" timestamp with time zone DEFAULT now(),
  "updated_at" timestamp with time zone DEFAULT now(),
  "leak_type" text,
  "situation_class" text,
  "status" text DEFAULT 'emerging'::text,
  "avg_ev_loss_bb" numeric(5,4),
  "occurrence_count" integer DEFAULT 0,
  "optimal_frequency" numeric(5,2),
  "current_frequency" numeric(5,2),
  "first_detected_at" timestamp with time zone,
  "last_detected_at" timestamp with time zone,
  "trend_data" jsonb DEFAULT '[]'::jsonb,
  "explanation" text,
  "why_leaking_ev" text,
  "recommended_drill" text,
  "source_system" text DEFAULT 'live'::text,
  "resolved_at" timestamp with time zone,
  "suggested_fix" text,
  "notes" text,
  "remediation_completed_at" timestamp with time zone,
  "ev_loss_measured" boolean DEFAULT false,
  "detector_managed" boolean DEFAULT false,
  "resolution_source" text,
  PRIMARY KEY (id),
  UNIQUE (user_id, leak_type)
);
CREATE TABLE public.user_media (
  "id" uuid DEFAULT gen_random_uuid(),
  "user_id" uuid,
  "media_type" text,
  "storage_path" text,
  "public_url" text,
  "thumbnail_url" text,
  "filename" text,
  "file_size" integer,
  "mime_type" text,
  "width" integer,
  "height" integer,
  "duration_seconds" integer,
  "is_profile_picture" boolean DEFAULT false,
  "is_current_profile_picture" boolean DEFAULT false,
  "is_cover_photo" boolean DEFAULT false,
  "is_current_cover_photo" boolean DEFAULT false,
  "is_default" boolean DEFAULT false,
  "album_id" uuid,
  "caption" text,
  "created_at" timestamp with time zone DEFAULT now(),
  "updated_at" timestamp with time zone DEFAULT now(),
  PRIMARY KEY (id)
);
CREATE TABLE public.user_mfa_factors (
  "id" uuid DEFAULT gen_random_uuid(),
  "user_id" uuid,
  "secret" text,
  "enabled" boolean DEFAULT false,
  "backup_codes" text[] DEFAULT ARRAY[]::text[],
  "disabled_at" timestamp with time zone,
  "created_at" timestamp with time zone DEFAULT now(),
  "updated_at" timestamp with time zone DEFAULT now(),
  "proof_epoch" integer DEFAULT 0,
  PRIMARY KEY (id),
  UNIQUE (user_id)
);
CREATE TABLE public.user_notification_preferences (
  "user_id" uuid,
  "tournament_reminders" boolean DEFAULT true,
  "social_mentions" boolean DEFAULT true,
  "friend_activity" boolean DEFAULT false,
  "venue_alerts" boolean DEFAULT true,
  "created_at" timestamp with time zone DEFAULT timezone('utc'::text, now()),
  "updated_at" timestamp with time zone DEFAULT timezone('utc'::text, now()),
  "tracked_tours" text[] DEFAULT '{}'::text[],
  "home_game_rsvp_confirmations" boolean DEFAULT true,
  "home_game_reminders" boolean DEFAULT true,
  "home_game_announcements" boolean DEFAULT true,
  "home_game_host_requests" boolean DEFAULT true,
  "home_game_new_game_posted" boolean DEFAULT true,
  "home_game_cancellations" boolean DEFAULT true,
  "home_game_review_prompts" boolean DEFAULT false,
  "home_game_post_likes" boolean DEFAULT true,
  "home_game_post_comments" boolean DEFAULT true,
  "live_notifications" boolean DEFAULT true,
  "messenger_alerts" boolean DEFAULT true,
  "daily_challenges" boolean DEFAULT true,
  "diamond_rewards" boolean DEFAULT true,
  "club_updates" boolean DEFAULT true,
  "daily_mission_reminders" boolean DEFAULT false,
  PRIMARY KEY (user_id)
);
CREATE TABLE public.user_sessions (
  "id" uuid DEFAULT gen_random_uuid(),
  "user_id" uuid,
  "device_name" text,
  "ip_address" inet,
  "user_agent" text,
  "last_active" timestamp with time zone DEFAULT now(),
  "created_at" timestamp with time zone DEFAULT now(),
  PRIMARY KEY (id),
  UNIQUE (user_id, device_name, ip_address)
);
CREATE TABLE public.user_training_leaks (
  "id" uuid DEFAULT gen_random_uuid(),
  "user_id" uuid,
  "leak_type" text,
  "leak_name" text,
  "description" text,
  "count" integer DEFAULT 1,
  "detected_at" timestamp with time zone DEFAULT now(),
  "fixed_at" timestamp with time zone,
  "recommended_drill" text,
  "metadata" jsonb DEFAULT '{}'::jsonb,
  "jarvis_notified" boolean DEFAULT false,
  "created_at" timestamp with time zone DEFAULT now(),
  "updated_at" timestamp with time zone DEFAULT now(),
  "source_system" text DEFAULT 'training_arena'::text,
  PRIMARY KEY (id)
);
CREATE TABLE public.users (
  "id" uuid,
  "username" text,
  "email" text,
  "avatar_url" text,
  "created_at" timestamp with time zone DEFAULT now(),
  "updated_at" timestamp with time zone DEFAULT now(),
  UNIQUE (email),
  PRIMARY KEY (id),
  UNIQUE (username)
);
CREATE TABLE public.vip_subscriptions (
  "id" uuid DEFAULT gen_random_uuid(),
  "user_id" uuid,
  "stripe_subscription_id" text,
  "stripe_customer_id" text,
  "plan" text DEFAULT 'vip-monthly'::text,
  "status" text DEFAULT 'active'::text,
  "current_period_start" timestamp with time zone,
  "current_period_end" timestamp with time zone,
  "cancel_at_period_end" boolean DEFAULT false,
  "created_at" timestamp with time zone DEFAULT now(),
  "updated_at" timestamp with time zone DEFAULT now(),
  "tier" text DEFAULT 'monthly'::text,
  "canceled_at" timestamp with time zone,
  "price_usd" numeric(10,2) DEFAULT 0,
  "cancel_reason" text,
  "cancel_reason_text" text,
  PRIMARY KEY (id),
  UNIQUE (stripe_subscription_id),
  UNIQUE (user_id)
);
CREATE TABLE public.wallets (
  "id" uuid DEFAULT gen_random_uuid(),
  "user_id" uuid,
  "wallet_type" text,
  "balance" numeric(15,2) DEFAULT 0,
  "locked_balance" numeric(15,2) DEFAULT 0,
  "updated_at" timestamp with time zone DEFAULT now(),
  "created_at" timestamp with time zone DEFAULT now(),
  PRIMARY KEY (id),
  UNIQUE (user_id, wallet_type)
);

CREATE OR REPLACE FUNCTION public.fn_find_user_by_oauth_provider_id(p_provider text, p_provider_id text)
 RETURNS uuid
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public', 'auth'
AS $function$
    SELECT i.user_id
    FROM auth.identities i
    WHERE i.provider = p_provider
      AND (
          i.provider_id = p_provider_id
          OR i.identity_data ->> 'sub' = p_provider_id
          OR i.identity_data ->> 'provider_id' = p_provider_id
      )
    ORDER BY i.created_at ASC
    LIMIT 1;
$function$;

CREATE OR REPLACE FUNCTION public.fn_close_account(p_user_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
 SET lock_timeout TO '5s'
AS $function$
DECLARE
  v_status text;
  v_club uuid;
  v_precheck jsonb;
  v_tombstone text;
  v_departed integer := 0;
  v_n integer;
  v_deleted jsonb := '{}'::jsonb;
  v_request_id uuid;
BEGIN
  IF p_user_id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'no_user');
  END IF;

  SELECT p.status INTO v_status FROM public.profiles p WHERE p.id = p_user_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'profile_not_found');
  END IF;
  IF v_status = 'deleted' THEN
    SELECT g.id INTO v_request_id
      FROM public.gdpr_deletion_requests g
     WHERE g.user_id = p_user_id AND g.status = 'anonymized'
     ORDER BY g.created_at DESC
     LIMIT 1;
    RETURN jsonb_build_object('ok', true, 'already_closed', true, 'request_id', v_request_id);
  END IF;

  -- Serialise with every cashier writer the way the club's departure path
  -- does: the hierarchy lock of each club (in one order), then the rows.
  FOR v_club IN
    SELECT DISTINCT cm.club_id FROM public.club_members cm
     WHERE cm.user_id = p_user_id
     ORDER BY cm.club_id
  LOOP
    PERFORM pg_advisory_xact_lock(hashtextextended('cashier-hierarchy:' || v_club::text, 0));
  END LOOP;
  PERFORM 1 FROM public.club_members cm
   WHERE cm.user_id = p_user_id
   ORDER BY cm.club_id
   FOR UPDATE;

  -- Money and authority first: the player settles, then closes.
  IF EXISTS (SELECT 1 FROM public.table_seats ts
              WHERE ts.user_id = p_user_id AND ts.left_at IS NULL) THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'seated');
  END IF;
  IF EXISTS (SELECT 1 FROM public.tournament_players tp
               JOIN public.tournaments tr ON tr.id = tp.tournament_id
              WHERE tp.user_id = p_user_id
                AND tp.status IN ('registered', 'playing')
                AND tr.status NOT IN ('COMPLETED', 'CANCELLED')) THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'tournament_entry');
  END IF;
  IF EXISTS (SELECT 1 FROM public.cashout_requests cr
              WHERE (cr.player_id = p_user_id OR cr.agent_id = p_user_id)
                AND (cr.status IN ('pending', 'cancelling', 'completing')
                  OR (cr.status = 'approved' AND cr.completed_at IS NULL))) THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'pending_cashout');
  END IF;
  IF EXISTS (SELECT 1 FROM public.chip_escrow ce
              WHERE ce.player_id = p_user_id AND ce.released_at IS NULL)
     OR EXISTS (SELECT 1 FROM public.chip_escrow_holds h
                 WHERE h.user_id = p_user_id AND h.status = 'held') THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'escrow');
  END IF;
  IF EXISTS (SELECT 1 FROM public.chip_requests r
              WHERE (r.requester_id = p_user_id OR r.approver_id = p_user_id)
                AND r.status = 'pending') THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'chip_request');
  END IF;
  IF EXISTS (SELECT 1 FROM public.club_members cm
              WHERE cm.user_id = p_user_id
                AND abs(COALESCE(cm.chip_balance, 0)) + abs(COALESCE(cm.held_chips, 0))
                  + abs(COALESCE(cm.locked_chips, 0)) + abs(COALESCE(cm.promo_balance, 0))
                  + abs(COALESCE(cm.credit_used, 0)) + abs(COALESCE(cm.diamonds, 0)) <> 0) THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'club_chips');
  END IF;
  IF EXISTS (SELECT 1 FROM public.wallets w
              WHERE w.user_id = p_user_id
                AND (COALESCE(w.balance, 0) <> 0 OR COALESCE(w.locked_balance, 0) <> 0)) THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'wallet_balance');
  END IF;
  IF EXISTS (SELECT 1 FROM public.tournament_tickets t
              WHERE t.holder_id = p_user_id AND t.status = 'issued') THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'open_ticket');
  END IF;
  IF EXISTS (SELECT 1 FROM public.agents a WHERE a.user_id = p_user_id) THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'club_agent');
  END IF;
  IF EXISTS (SELECT 1 FROM public.club_members cm
              WHERE cm.user_id <> p_user_id
                AND cm.membership_lifecycle_status = 'active'
                AND (cm.agent_id = p_user_id OR cm.parent_agent_id = p_user_id)) THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'downline');
  END IF;
  IF EXISTS (SELECT 1 FROM public.clubs c
              WHERE c.owner_id = p_user_id AND c.lifecycle_status = 'active') THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'club_owner');
  END IF;
  IF EXISTS (SELECT 1 FROM public.club_members cm
               JOIN public.clubs c ON c.id = cm.club_id
              WHERE cm.user_id = p_user_id
                AND cm.membership_lifecycle_status = 'active'
                AND c.lifecycle_status = 'active'
                AND cm.role IN ('owner', 'club_owner', 'co_owner', 'admin', 'club_admin')) THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'club_staff');
  END IF;
  IF EXISTS (SELECT 1 FROM public.unions u WHERE u.owner_id = p_user_id) THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'union_owner');
  END IF;
  v_precheck := public.fn_ca_gdpr_financial_precheck(p_user_id);
  IF NOT COALESCE((v_precheck ->> 'clear')::boolean, false) THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'financial',
                              'blockers', v_precheck -> 'blockers');
  END IF;

  -- Leave every club the way the club's departure path does. The row stays.
  INSERT INTO public.audit_trail(
    actor_id, actor_role, action, target_type, target_id, club_id,
    before_state, after_state, reason
  )
  SELECT p_user_id, 'player', 'depart_club_member', 'membership', cm.user_id, cm.club_id,
         jsonb_build_object('user_id', cm.user_id, 'role', cm.role,
                            'status', cm.status::text,
                            'membership_lifecycle_status', cm.membership_lifecycle_status),
         jsonb_build_object('departed', true, 'is_active', false,
                            'membership_lifecycle_status', 'departed',
                            'user_id', cm.user_id),
         'Account Closed'
    FROM public.club_members cm
    JOIN public.clubs c ON c.id = cm.club_id
   WHERE cm.user_id = p_user_id
     AND cm.membership_lifecycle_status = 'active'
     AND c.lifecycle_status = 'active';

  PERFORM set_config('app.club_membership_lifecycle_write', 'depart', true);
  UPDATE public.club_members cm
     SET status = CASE WHEN c.asset = 'diamonds' THEN cm.status ELSE 'suspended' END,
         is_active = false,
         membership_lifecycle_status = 'departed',
         departed_at = clock_timestamp(),
         departed_by = p_user_id,
         departure_reason = 'Account Closed',
         display_name = NULL,
         updated_at = clock_timestamp()
    FROM public.clubs c
   WHERE c.id = cm.club_id
     AND cm.user_id = p_user_id
     AND cm.membership_lifecycle_status = 'active'
     AND c.lifecycle_status = 'active';
  GET DIAGNOSTICS v_departed = ROW_COUNT;
  -- A membership that had already ended keeps its history, not the name.
  UPDATE public.club_members cm
     SET display_name = NULL, updated_at = clock_timestamp()
    FROM public.clubs c
   WHERE c.id = cm.club_id
     AND cm.user_id = p_user_id
     AND cm.display_name IS NOT NULL
     AND c.lifecycle_status = 'active';
  PERFORM set_config('app.club_membership_lifecycle_write', '', true);

  -- The personal, non-financial rows go.
  DELETE FROM public.friendships f WHERE f.user_id = p_user_id OR f.friend_id = p_user_id;
  GET DIAGNOSTICS v_n = ROW_COUNT; v_deleted := v_deleted || jsonb_build_object('friendships', v_n);
  DELETE FROM public.friend_requests fr WHERE fr.sender_id = p_user_id OR fr.recipient_id = p_user_id;
  GET DIAGNOSTICS v_n = ROW_COUNT; v_deleted := v_deleted || jsonb_build_object('friend_requests', v_n);
  DELETE FROM public.user_sessions s WHERE s.user_id = p_user_id;
  GET DIAGNOSTICS v_n = ROW_COUNT; v_deleted := v_deleted || jsonb_build_object('user_sessions', v_n);
  DELETE FROM public.user_mfa_factors m WHERE m.user_id = p_user_id;
  GET DIAGNOSTICS v_n = ROW_COUNT; v_deleted := v_deleted || jsonb_build_object('user_mfa_factors', v_n);
  DELETE FROM public.account_sign_in_devices sd WHERE sd.user_id = p_user_id;
  GET DIAGNOSTICS v_n = ROW_COUNT; v_deleted := v_deleted || jsonb_build_object('account_sign_in_devices', v_n);
  DELETE FROM public.push_subscriptions ps WHERE ps.user_id = p_user_id;
  GET DIAGNOSTICS v_n = ROW_COUNT; v_deleted := v_deleted || jsonb_build_object('push_subscriptions', v_n);
  DELETE FROM public.user_notification_preferences np WHERE np.user_id = p_user_id;
  GET DIAGNOSTICS v_n = ROW_COUNT; v_deleted := v_deleted || jsonb_build_object('user_notification_preferences', v_n);
  DELETE FROM public.notifications n
   WHERE n.user_id = p_user_id
     AND NOT EXISTS (SELECT 1 FROM public.accounting_invoice_deliveries d
                      WHERE d.notification_id = n.id)
     AND NOT EXISTS (SELECT 1 FROM public.push_outbox o
                      WHERE o.accounting_notification_id = n.id);
  GET DIAGNOSTICS v_n = ROW_COUNT; v_deleted := v_deleted || jsonb_build_object('notifications', v_n);

  -- Their pictures go with them: the avatar record (a custom avatar's image
  -- link and the words that described them) and the profile editor's media
  -- library with its albums. The World Hub removes the files themselves
  -- through the Storage API once this has answered ok.
  DELETE FROM public.user_avatars ua WHERE ua.user_id = p_user_id;
  GET DIAGNOSTICS v_n = ROW_COUNT; v_deleted := v_deleted || jsonb_build_object('user_avatars', v_n);
  DELETE FROM public.user_media um WHERE um.user_id = p_user_id;
  GET DIAGNOSTICS v_n = ROW_COUNT; v_deleted := v_deleted || jsonb_build_object('user_media', v_n);
  DELETE FROM public.user_albums al WHERE al.user_id = p_user_id;
  GET DIAGNOSTICS v_n = ROW_COUNT; v_deleted := v_deleted || jsonb_build_object('user_albums', v_n);

  -- The person leaves the profile; the id stays for the journals.
  v_tombstone := 'deleted-' || left(replace(p_user_id::text, '-', ''), 12);
  UPDATE public.profiles SET
    username = v_tombstone,
    full_name = NULL, display_name = NULL, first_name = NULL, last_name = NULL,
    alias = NULL, status_text = NULL, bio = NULL,
    email = NULL, phone = NULL,
    city = NULL, state = NULL, country = NULL,
    home_casino = NULL, favorite_venue = NULL, home_poker_club = NULL,
    avatar_url = NULL, cover_photo_url = NULL, arena_avatar_url = NULL,
    website = NULL, twitter = NULL, instagram = NULL, tiktok = NULL,
    telegram = NULL, hendon_url = NULL,
    favorite_game = NULL, favorite_hand = NULL, favorite_hand_plo = NULL,
    favorite_hand_type = NULL,
    birthday = NULL, birth_year = NULL,
    notification_token = NULL, referral_code = NULL, player_tags = '{}',
    settings = '{}'::jsonb, preferences = '{}'::jsonb, app_settings = '{}'::jsonb,
    hub_preferences = '{}'::jsonb, friend_preferences = '{}'::jsonb,
    store_preferences = '{}'::jsonb, messenger_preferences = '{}'::jsonb,
    reels_preferences = '{}'::jsonb, poker_near_me_preferences = '{}'::jsonb,
    bankroll_preferences = '{}'::jsonb,
    memory_games_preferences = '{}'::jsonb, news_preferences = '{}'::jsonb,
    video_library_preferences = '{}'::jsonb,
    is_online = false, status = 'deleted', updated_at = now()
   WHERE id = p_user_id;

  UPDATE public.users SET
    username = v_tombstone, email = NULL, avatar_url = NULL, updated_at = now()
   WHERE id = p_user_id;

  INSERT INTO public.gdpr_deletion_requests (
    user_id, requested_by, reason, status, anonymized_at, summary
  ) VALUES (
    p_user_id, p_user_id, 'Closed by its owner (fn_close_account)', 'anonymized', now(),
    jsonb_build_object('user_id', p_user_id, 'departed_memberships', v_departed,
                       'deleted', v_deleted)
  )
  RETURNING id INTO v_request_id;

  RETURN jsonb_build_object('ok', true, 'already_closed', false,
                            'request_id', v_request_id,
                            'departed_memberships', v_departed);
END;
$function$;

CREATE OR REPLACE FUNCTION public.fn_ca_gdpr_financial_precheck(p_user_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_blockers jsonb := '[]'::jsonb;
BEGIN
  IF p_user_id IS NULL THEN
    RETURN jsonb_build_object('clear', false, 'blockers', jsonb_build_array('missing user id'));
  END IF;

  SELECT COALESCE(jsonb_agg(b), '[]'::jsonb) INTO v_blockers FROM (
    SELECT 'club ' || cm.club_id || ': chip balance ' || cm.chip_balance AS b
      FROM public.club_members cm
     WHERE cm.user_id = p_user_id AND round(COALESCE(cm.chip_balance,0),2) <> 0
    UNION ALL
    SELECT 'club ' || cm.club_id || ': promo balance ' || cm.promo_balance
      FROM public.club_members cm
     WHERE cm.user_id = p_user_id AND round(COALESCE(cm.promo_balance,0),2) <> 0
    UNION ALL
    SELECT 'seated at table ' || ts.table_id || ' with stack ' || ts.stack
      FROM public.table_seats ts
     WHERE ts.user_id = p_user_id AND COALESCE(ts.stack,0) > 0
    UNION ALL
    SELECT 'pending rakeback payout ' || p.id
      FROM public.rakeback_period_payouts p
     WHERE p.user_id = p_user_id AND p.status NOT IN ('paid','cancelled','failed')
    UNION ALL
    SELECT 'outstanding tournament ticket ' || t.id || ' (value ' || t.value || ')'
      FROM public.tournament_tickets t
     WHERE t.holder_id = p_user_id AND t.status NOT IN ('redeemed','cancelled')
    UNION ALL
    SELECT 'agent record in club ' || a.club_id || ' holds balances or credit (credit_used ' || COALESCE(a.credit_used,0) || ')'
      FROM public.agents a
     WHERE a.user_id = p_user_id
       AND (round(COALESCE(a.agent_wallet_balance,0) + COALESCE(a.player_wallet_balance,0)
                + COALESCE(a.promo_wallet_balance,0),2) <> 0
            OR round(COALESCE(a.credit_used,0),2) <> 0)
    UNION ALL
    SELECT 'club ' || ac.club_id || ': unclaimed commission '
           || trim(to_char(SUM(ac.amount), 'FM999,999,999,990.00'))
           || ' chips, claimable but not yet claimed'
      FROM public.agent_commissions ac
     WHERE ac.user_id = p_user_id AND ac.settled_at IS NULL AND NOT public.fn_agent_commission_paid_by_period(ac.club_id, ac.user_id, ac.created_at)
     GROUP BY ac.club_id
    HAVING round(SUM(ac.amount), 2) <> 0
  ) s;

  RETURN jsonb_build_object('clear', jsonb_array_length(v_blockers) = 0,
                            'blockers', v_blockers, 'checked_at', now());
END;
$function$;

CREATE OR REPLACE FUNCTION public.fn_agent_commission_paid_by_period(p_club_id uuid, p_user_id uuid, p_created_at timestamp with time zone)
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT EXISTS (SELECT 1 FROM public.agent_commission_settlements s
                  WHERE s.club_id = p_club_id AND s.user_id = p_user_id
                    AND p_created_at >= s.period_start AND p_created_at < s.period_end);
$function$;

CREATE OR REPLACE FUNCTION public.purge_personal_assistant_data(p_user_id uuid, p_scope text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_counts jsonb := '{}'::jsonb;
  v_count integer := 0;
  v_leak_ids uuid[] := '{}'::uuid[];
  v_session_ids uuid[] := '{}'::uuid[];
  v_receipt_id uuid;
  v_fingerprint text;
BEGIN
  IF p_user_id IS NULL OR p_scope NOT IN ('coaching', 'analysis', 'sandbox', 'all') THEN
    RAISE EXCEPTION 'invalid personal assistant purge request';
  END IF;

  IF p_scope IN ('coaching', 'all') THEN
    DELETE FROM public.pa_coach_feedback WHERE user_id = p_user_id;
    GET DIAGNOSTICS v_count = ROW_COUNT;
    v_counts := v_counts || jsonb_build_object('coach_feedback', v_count);
    DELETE FROM public.pa_coaching_goals WHERE user_id = p_user_id;
    GET DIAGNOSTICS v_count = ROW_COUNT;
    v_counts := v_counts || jsonb_build_object('coaching_goals', v_count);
    DELETE FROM public.pa_coaching_preferences WHERE user_id = p_user_id;
    GET DIAGNOSTICS v_count = ROW_COUNT;
    v_counts := v_counts || jsonb_build_object('preferences', v_count);
  END IF;

  IF p_scope IN ('analysis', 'all') THEN
    SELECT coalesce(array_agg(id), '{}'::uuid[]) INTO v_leak_ids
    FROM public.user_leaks WHERE user_id = p_user_id;

    DELETE FROM public.leak_hand_examples WHERE leak_id = ANY(v_leak_ids);
    GET DIAGNOSTICS v_count = ROW_COUNT;
    v_counts := v_counts || jsonb_build_object('hand_examples', v_count);
    DELETE FROM public.leak_drill_answers WHERE user_id = p_user_id;
    GET DIAGNOSTICS v_count = ROW_COUNT;
    v_counts := v_counts || jsonb_build_object('drill_answers', v_count);
    DELETE FROM public.leak_drill_attempts WHERE user_id = p_user_id;
    GET DIAGNOSTICS v_count = ROW_COUNT;
    v_counts := v_counts || jsonb_build_object('drill_attempts', v_count);
    DELETE FROM public.leak_drill_sessions WHERE user_id = p_user_id;
    GET DIAGNOSTICS v_count = ROW_COUNT;
    v_counts := v_counts || jsonb_build_object('drill_sessions', v_count);
    DELETE FROM public.leak_review_operations WHERE user_id = p_user_id;
    GET DIAGNOSTICS v_count = ROW_COUNT;
    v_counts := v_counts || jsonb_build_object('review_operations', v_count);
    DELETE FROM public.leak_review_state WHERE user_id = p_user_id;
    GET DIAGNOSTICS v_count = ROW_COUNT;
    v_counts := v_counts || jsonb_build_object('review_states', v_count);
    DELETE FROM public.hand_audit_decisions WHERE user_id = p_user_id;
    GET DIAGNOSTICS v_count = ROW_COUNT;
    v_counts := v_counts || jsonb_build_object('audit_decisions', v_count);
    DELETE FROM public.pa_leak_audit_jobs WHERE user_id = p_user_id;
    GET DIAGNOSTICS v_count = ROW_COUNT;
    v_counts := v_counts || jsonb_build_object('audit_jobs', v_count);
    DELETE FROM public.user_training_leaks WHERE user_id = p_user_id;
    GET DIAGNOSTICS v_count = ROW_COUNT;
    v_counts := v_counts || jsonb_build_object('training_leaks', v_count);
    DELETE FROM public.user_leaks WHERE user_id = p_user_id;
    GET DIAGNOSTICS v_count = ROW_COUNT;
    v_counts := v_counts || jsonb_build_object('leaks', v_count);
    DELETE FROM public.user_assistant_stats WHERE user_id = p_user_id;
    GET DIAGNOSTICS v_count = ROW_COUNT;
    v_counts := v_counts || jsonb_build_object('assistant_stats', v_count);
  END IF;

  IF p_scope IN ('sandbox', 'all') THEN
    SELECT coalesce(array_agg(id), '{}'::uuid[]) INTO v_session_ids
    FROM public.sandbox_sessions WHERE user_id = p_user_id;
    DELETE FROM public.sandbox_coach_results WHERE user_id = p_user_id;
    GET DIAGNOSTICS v_count = ROW_COUNT;
    v_counts := v_counts || jsonb_build_object('sandbox_coach_results', v_count);
    DELETE FROM public.sandbox_equity_history WHERE user_id = p_user_id;
    GET DIAGNOSTICS v_count = ROW_COUNT;
    v_counts := v_counts || jsonb_build_object('sandbox_equity_history', v_count);
    DELETE FROM public.sandbox_results WHERE session_id = ANY(v_session_ids);
    GET DIAGNOSTICS v_count = ROW_COUNT;
    v_counts := v_counts || jsonb_build_object('sandbox_results', v_count);
    DELETE FROM public.sandbox_sessions WHERE user_id = p_user_id;
    GET DIAGNOSTICS v_count = ROW_COUNT;
    v_counts := v_counts || jsonb_build_object('sandbox_sessions', v_count);
    DELETE FROM public.sandbox_saved_hands WHERE user_id = p_user_id;
    GET DIAGNOSTICS v_count = ROW_COUNT;
    v_counts := v_counts || jsonb_build_object('saved_hands', v_count);
    DELETE FROM public.sandbox_analytics WHERE user_id = p_user_id;
    GET DIAGNOSTICS v_count = ROW_COUNT;
    v_counts := v_counts || jsonb_build_object('sandbox_analytics', v_count);
    DELETE FROM public.sandbox_quiz_results WHERE user_id = p_user_id;
    GET DIAGNOSTICS v_count = ROW_COUNT;
    v_counts := v_counts || jsonb_build_object('sandbox_quiz_results', v_count);
    DELETE FROM public.sandbox_bookmarks WHERE user_id = p_user_id;
    GET DIAGNOSTICS v_count = ROW_COUNT;
    v_counts := v_counts || jsonb_build_object('sandbox_bookmarks', v_count);
    DELETE FROM public.sandbox_templates WHERE user_id = p_user_id;
    GET DIAGNOSTICS v_count = ROW_COUNT;
    v_counts := v_counts || jsonb_build_object('sandbox_templates', v_count);
    DELETE FROM public.sandbox_shared_scenarios WHERE creator_id = p_user_id;
    GET DIAGNOSTICS v_count = ROW_COUNT;
    v_counts := v_counts || jsonb_build_object('sandbox_shared_scenarios', v_count);
    DELETE FROM public.solution_bookmarks WHERE user_id = p_user_id;
    GET DIAGNOSTICS v_count = ROW_COUNT;
    v_counts := v_counts || jsonb_build_object('solution_bookmarks', v_count);
  END IF;

  v_fingerprint := md5(p_user_id::text || ':delete:' || p_scope || ':' || v_counts::text || ':' || clock_timestamp()::text || ':' || gen_random_uuid()::text);
  INSERT INTO public.pa_data_lifecycle_receipts (user_id, action, scope, item_counts, receipt_fingerprint)
  VALUES (p_user_id, 'delete', p_scope, v_counts, v_fingerprint)
  RETURNING id INTO v_receipt_id;

  RETURN jsonb_build_object(
    'receipt_id', v_receipt_id,
    'fingerprint', v_fingerprint,
    'receipt_fingerprint', v_fingerprint,
    'counts', v_counts
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.fn_mark_gdpr_completed(p_request_id uuid)
 RETURNS boolean
 LANGUAGE sql
 SET search_path TO 'public', 'pg_temp'
AS $function$
  UPDATE public.gdpr_deletion_requests
    SET status = 'completed', completed_at = now()
  WHERE id = p_request_id AND status = 'anonymized'
  RETURNING true;
$function$;

CREATE OR REPLACE FUNCTION public.fn_record_operational_alert(p_source text, p_event_key text, p_alertname text, p_status text, p_severity text, p_payload jsonb)
 RETURNS bigint
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  v_id bigint;
BEGIN
  -- A repeat firing delivery on an already-firing row bumps the receipt without
  -- rewriting first-seen evidence (only stamping target_task_id if previously
  -- absent). When the row transitions across episodes (resolved -> firing or
  -- firing -> resolved) or a :resolved twin row receives updated resolution
  -- linkage (resolves_event_ids / resolves / resolved_at / summary), the row
  -- updates its status and resolution linkage so downstream triggers close
  -- newer firing episodes and reopen recurring episodes cleanly.
  INSERT INTO public.operational_alert_events (
    source, event_key, alertname, status, severity, payload, investigation_status
  )
  VALUES (
    p_source,
    p_event_key,
    p_alertname,
    p_status,
    p_severity,
    p_payload,
    CASE WHEN p_status = 'info' AND p_severity = 'info' THEN 'informational' ELSE 'new' END
  )
  ON CONFLICT (source, event_key) DO UPDATE
  SET last_received_at = clock_timestamp(),
      delivery_count = operational_alert_events.delivery_count + 1,
      status = EXCLUDED.status,
      severity = CASE
        WHEN operational_alert_events.status = 'firing' AND EXCLUDED.status = 'firing'
          THEN operational_alert_events.severity
        ELSE EXCLUDED.severity
      END,
      alertname = CASE
        WHEN operational_alert_events.status = 'firing' AND EXCLUDED.status = 'firing'
          THEN operational_alert_events.alertname
        ELSE EXCLUDED.alertname
      END,
      investigation_status = CASE
        WHEN operational_alert_events.status = 'resolved' AND EXCLUDED.status = 'firing'
          THEN 'new'
        ELSE operational_alert_events.investigation_status
      END,
      payload = CASE
        -- Repeat firing on an active firing row: preserve original evidence; only stamp missing target_task_id.
        WHEN operational_alert_events.status = 'firing' AND EXCLUDED.status = 'firing' THEN
          CASE
            WHEN jsonb_typeof(operational_alert_events.payload) = 'object'
             AND NOT (operational_alert_events.payload ? 'target_task_id')
             AND jsonb_typeof(EXCLUDED.payload -> 'target_task_id') = 'string'
              THEN operational_alert_events.payload
                   || jsonb_build_object('target_task_id', EXCLUDED.payload -> 'target_task_id')
            ELSE operational_alert_events.payload
          END
        -- New firing episode reopening a previously resolved key: install new episode evidence, keep existing target_task_id fallback.
        WHEN operational_alert_events.status = 'resolved' AND EXCLUDED.status = 'firing' THEN
          CASE
            WHEN jsonb_typeof(EXCLUDED.payload) = 'object'
             AND NOT (EXCLUDED.payload ? 'target_task_id')
             AND jsonb_typeof(operational_alert_events.payload -> 'target_task_id') = 'string'
              THEN EXCLUDED.payload
                   || jsonb_build_object('target_task_id', operational_alert_events.payload -> 'target_task_id')
            ELSE EXCLUDED.payload
          END
        -- Resolution delivery (firing -> resolved or repeat :resolved twin): refresh resolution linkage while preserving existing destination.
        WHEN EXCLUDED.status = 'resolved'
         AND jsonb_typeof(operational_alert_events.payload) = 'object'
         AND jsonb_typeof(EXCLUDED.payload) = 'object' THEN
          (operational_alert_events.payload - 'resolves_event_ids' - 'resolves' - 'resolved_at' - 'summary')
          || (EXCLUDED.payload - 'target_task_id')
          || CASE
               WHEN operational_alert_events.payload ? 'target_task_id'
                 THEN jsonb_build_object('target_task_id', operational_alert_events.payload -> 'target_task_id')
               WHEN jsonb_typeof(EXCLUDED.payload -> 'target_task_id') = 'string'
                 THEN jsonb_build_object('target_task_id', EXCLUDED.payload -> 'target_task_id')
               ELSE '{}'::jsonb
             END
        ELSE operational_alert_events.payload
      END
  RETURNING id INTO v_id;

  RETURN v_id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.fn_record_operational_alerts(p_events jsonb)
 RETURNS bigint[]
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE v_event jsonb; v_ids bigint[] := '{}';
BEGIN
  IF jsonb_typeof(p_events) IS DISTINCT FROM 'array'
     OR jsonb_array_length(p_events) NOT BETWEEN 1 AND 200 THEN
    RAISE EXCEPTION 'expected 1 to 200 alert events';
  END IF;
  FOR v_event IN SELECT value FROM jsonb_array_elements(p_events) LOOP
    v_ids := array_append(v_ids, public.fn_record_operational_alert(
      v_event->>'source',v_event->>'event_key',v_event->>'alertname',
      v_event->>'status',v_event->>'severity',v_event->'payload'));
  END LOOP;
  RETURN v_ids;
END;
$function$;

GRANT USAGE ON SCHEMA public TO service_role;
GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;
GRANT USAGE ON ALL SEQUENCES IN SCHEMA public TO service_role;
