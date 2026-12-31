-- Production's own definitions, read 2026-12-30, for home-game-host-loop-postgres.test.mjs:
-- the relations this file's functions touch, and the bodies the migration replaces.
-- Do not edit by hand. PostGIS is stood in for by the few names those bodies use.
SET check_function_bodies = off;
CREATE ROLE anon NOLOGIN; CREATE ROLE authenticated NOLOGIN; CREATE ROLE service_role NOLOGIN BYPASSRLS;
CREATE SCHEMA auth; CREATE SCHEMA extensions; CREATE SCHEMA smarter_private;
GRANT USAGE ON SCHEMA auth, public, extensions, smarter_private TO anon, authenticated, service_role;
CREATE TABLE auth.users(id uuid PRIMARY KEY, email text, raw_app_meta_data jsonb);
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.role', true), '') $$;
CREATE DOMAIN extensions.geometry AS point; CREATE DOMAIN extensions.geography AS point;
CREATE FUNCTION extensions.st_makepoint(float8, float8) RETURNS point LANGUAGE sql IMMUTABLE AS 'SELECT point($1,$2)';
CREATE FUNCTION extensions.st_setsrid(point, int) RETURNS point LANGUAGE sql IMMUTABLE AS 'SELECT $1';
CREATE FUNCTION extensions.st_distance(point, point) RETURNS float8 LANGUAGE sql IMMUTABLE AS 'SELECT ($1 <-> $2) * 111000';
CREATE FUNCTION extensions.st_dwithin(point, point, numeric) RETURNS boolean LANGUAGE sql IMMUTABLE AS 'SELECT ($1 <-> $2) * 111000 <= $3';
CREATE FUNCTION public.similarity(text, text) RETURNS real LANGUAGE sql IMMUTABLE AS 'SELECT 0.5::real';
CREATE FUNCTION public.fn_ca_listed_player(uuid) RETURNS boolean LANGUAGE sql AS 'SELECT true';
CREATE FUNCTION public.fn_hg_caller_display_name(uuid) RETURNS text LANGUAGE sql AS $$ SELECT 'Player' $$;
CREATE FUNCTION public.fn_home_caller_is_group_staff(uuid) RETURNS boolean LANGUAGE sql SECURITY DEFINER AS $$ SELECT EXISTS (SELECT 1 FROM public.commander_home_groups WHERE id = $1 AND owner_id = auth.uid()) $$;
CREATE FUNCTION smarter_private.hg_host_verified(uuid) RETURNS boolean LANGUAGE sql AS 'SELECT true';
CREATE FUNCTION smarter_private.hg_command(uuid, text, jsonb) RETURNS jsonb LANGUAGE sql AS 'SELECT NULL::jsonb';
CREATE TABLE public.ca_cert_accounts(user_id uuid, active boolean);
CREATE FUNCTION public.fn_emit_home_notification(p_user_id uuid, p_type text, p_title text, p_message text, p_link text, p_data jsonb, p_pref_column text DEFAULT NULL) RETURNS void LANGUAGE sql AS 'SELECT NULL::void';

CREATE TABLE public.blocked_users(id uuid DEFAULT gen_random_uuid() NOT NULL, blocker_id uuid NOT NULL, blocked_id uuid NOT NULL, created_at timestamp with time zone DEFAULT now(), UNIQUE (blocker_id, blocked_id), PRIMARY KEY (id));
CREATE TABLE public.commander_home_audit_log(id uuid DEFAULT gen_random_uuid() NOT NULL, group_id uuid, actor_id uuid, target_type text NOT NULL, target_id uuid, action text NOT NULL, metadata jsonb DEFAULT '{}'::jsonb, created_at timestamp with time zone DEFAULT now() NOT NULL, PRIMARY KEY (id));
CREATE TABLE public.commander_home_content_reports(id uuid DEFAULT gen_random_uuid() NOT NULL, reporter_id uuid NOT NULL, reported_type text NOT NULL, reported_id uuid NOT NULL, reason_category text NOT NULL, reason_text text, status text DEFAULT 'pending'::text NOT NULL, reviewed_by uuid, reviewed_at timestamp with time zone, moderator_note text, created_at timestamp with time zone DEFAULT now() NOT NULL, content_author_id uuid, content_hidden_at timestamp with time zone, action_taken text, PRIMARY KEY (id));
CREATE UNIQUE INDEX uq_home_reports_pending_per_target ON public.commander_home_content_reports USING btree (reporter_id, reported_type, reported_id) WHERE (status = 'pending'::text);
CREATE TABLE public.commander_home_game_reviews(id uuid DEFAULT gen_random_uuid() NOT NULL, game_id uuid NOT NULL, reviewer_id uuid NOT NULL, rating integer NOT NULL, review_text text, created_at timestamp with time zone DEFAULT now() NOT NULL, updated_at timestamp with time zone DEFAULT now() NOT NULL, is_edited boolean DEFAULT false NOT NULL, is_hidden boolean DEFAULT false NOT NULL, hidden_at timestamp with time zone, hidden_by uuid, hidden_reason text, game_quality integer, host_rating integer, location_rating integer, UNIQUE (game_id, reviewer_id), PRIMARY KEY (id));
CREATE TABLE public.commander_home_game_tables(id uuid DEFAULT gen_random_uuid() NOT NULL, game_id uuid NOT NULL, table_number integer NOT NULL, name text, game_type text DEFAULT 'NLH'::text NOT NULL, stakes text, format text DEFAULT 'cash'::text NOT NULL, buyin_min integer, buyin_max integer, max_seats integer DEFAULT 9 NOT NULL, status text DEFAULT 'open_for_rsvp'::text NOT NULL, is_default boolean DEFAULT false NOT NULL, started_at timestamp with time zone, ended_at timestamp with time zone, created_by uuid, created_at timestamp with time zone DEFAULT now() NOT NULL, updated_at timestamp with time zone DEFAULT now() NOT NULL, UNIQUE (game_id, table_number), PRIMARY KEY (id));
CREATE UNIQUE INDEX commander_home_game_tables_one_default_per_game ON public.commander_home_game_tables USING btree (game_id) WHERE (is_default = true);
CREATE TABLE public.commander_home_games(id uuid DEFAULT gen_random_uuid() NOT NULL, group_id uuid NOT NULL, host_id uuid, title text, description text, game_type text DEFAULT 'nlhe'::text NOT NULL, stakes text, buyin_min integer, buyin_max integer, scheduled_date date NOT NULL, start_time time without time zone NOT NULL, end_time time without time zone, address text, address_visible_to text DEFAULT 'rsvp'::text, location_notes text, max_players integer DEFAULT 9, min_players integer DEFAULT 4, rsvp_yes integer DEFAULT 0, rsvp_maybe integer DEFAULT 0, rsvp_no integer DEFAULT 0, waitlist_count integer DEFAULT 0, status text DEFAULT 'scheduled'::text NOT NULL, allow_guests boolean DEFAULT false, guest_limit integer DEFAULT 1, food_drinks text, special_rules text, settings jsonb DEFAULT '{}'::jsonb, created_at timestamp with time zone DEFAULT now() NOT NULL, updated_at timestamp with time zone DEFAULT now(), schedule_days text[] DEFAULT '{}'::text[], social_page_id uuid, approximate_lat double precision, approximate_lng double precision, neighborhood text, format text DEFAULT 'cash'::text NOT NULL, cover_photo_url text, cancelled_at timestamp with time zone, cancelled_by uuid, cancellation_reason text, rsvp_closes_at timestamp with time zone, rsvps_closed boolean DEFAULT false, notes_for_attendees text, timezone text, starting_stack integer, structure text, PRIMARY KEY (id));
CREATE UNIQUE INDEX uq_commander_home_games_one_active_per_group_per_date ON public.commander_home_games USING btree (group_id, scheduled_date) WHERE (status IS DISTINCT FROM 'cancelled'::text);
CREATE TABLE public.commander_home_group_follows(id uuid DEFAULT gen_random_uuid() NOT NULL, group_id uuid NOT NULL, user_id uuid NOT NULL, created_at timestamp with time zone DEFAULT now() NOT NULL, notify_new_games boolean DEFAULT true NOT NULL, notify_announcements boolean DEFAULT false NOT NULL, UNIQUE (group_id, user_id), PRIMARY KEY (id));
CREATE TABLE public.commander_home_groups(id uuid DEFAULT gen_random_uuid() NOT NULL, name text NOT NULL, description text, owner_id uuid, club_code text, invite_code text, qr_code_url text, is_private boolean DEFAULT true, requires_approval boolean DEFAULT true, city text, state text, zip_code text, latitude numeric(10,8), longitude numeric(11,8), default_game_type text DEFAULT 'nlhe'::text, default_stakes text, typical_buyin_min integer, typical_buyin_max integer, max_players integer DEFAULT 9, typical_day text, typical_time time without time zone, frequency text, member_count integer DEFAULT 1, games_hosted integer DEFAULT 0, settings jsonb DEFAULT '{}'::jsonb, is_active boolean DEFAULT true, created_at timestamp with time zone DEFAULT now() NOT NULL, updated_at timestamp with time zone DEFAULT now(), cover_photo_url text, profile_photo_url text, tagline text, last_activity_at timestamp with time zone DEFAULT now() NOT NULL, inactivity_warning_sent_at timestamp with time zone, inactivity_hidden_sent_at timestamp with time zone, visibility_override_until timestamp with time zone, tags text[] DEFAULT '{}'::text[], share_click_count integer DEFAULT 0 NOT NULL, view_count integer DEFAULT 0 NOT NULL, promoted_to_club_id uuid, promotion_requested_at timestamp with time zone, promotion_approved_at timestamp with time zone, messenger_conversation_id uuid, search_vector tsvector, auto_generate_games boolean DEFAULT false, auto_generate_weeks_ahead integer DEFAULT 4, auto_ban_after_flakes integer, is_21_plus boolean DEFAULT false, is_charity boolean DEFAULT false, charity_beneficiary text, smoking_policy text, quality_score numeric, vitality_score numeric, vitality_refreshed_at timestamp with time zone, timezone text DEFAULT 'America/Chicago'::text NOT NULL, vouch_count integer DEFAULT 0 NOT NULL, contact_phone text, website_url text, location_geog extensions.geography, UNIQUE (club_code), UNIQUE (invite_code), PRIMARY KEY (id));
CREATE TABLE public.commander_home_invite_tokens(id uuid DEFAULT gen_random_uuid() NOT NULL, group_id uuid NOT NULL, created_by uuid NOT NULL, token text NOT NULL, max_uses integer, use_count integer DEFAULT 0 NOT NULL, click_count integer DEFAULT 0 NOT NULL, expires_at timestamp with time zone, is_active boolean DEFAULT true NOT NULL, label text, created_at timestamp with time zone DEFAULT now() NOT NULL, last_used_at timestamp with time zone, UNIQUE (token), PRIMARY KEY (id));
CREATE SEQUENCE IF NOT EXISTS commander_home_join_attempts_id_seq;
CREATE TABLE public.commander_home_join_attempts(id bigint DEFAULT nextval('commander_home_join_attempts_id_seq'::regclass) NOT NULL, user_id uuid NOT NULL, group_id uuid, succeeded boolean NOT NULL, attempted_at timestamp with time zone DEFAULT now() NOT NULL, PRIMARY KEY (id));
CREATE TABLE public.commander_home_local_requests(id uuid DEFAULT gen_random_uuid() NOT NULL, user_id uuid NOT NULL, city text NOT NULL, state text NOT NULL, game_type text DEFAULT 'NLH'::text NOT NULL, stakes text DEFAULT 'Friendly'::text NOT NULL, preferred_day text DEFAULT 'Friday'::text NOT NULL, notes text DEFAULT ''::text NOT NULL, status text DEFAULT 'open'::text NOT NULL, created_at timestamp with time zone DEFAULT now() NOT NULL, PRIMARY KEY (id));
CREATE TABLE public.commander_home_members(id uuid DEFAULT gen_random_uuid() NOT NULL, group_id uuid NOT NULL, user_id uuid, role text DEFAULT 'member'::text NOT NULL, status text DEFAULT 'pending'::text NOT NULL, games_attended integer DEFAULT 0, games_hosted integer DEFAULT 0, last_attended timestamp with time zone, can_host boolean DEFAULT false, notifications_enabled boolean DEFAULT true, notify_announcements boolean DEFAULT true, notify_new_games boolean DEFAULT true, notify_game_reminders boolean DEFAULT true, notify_rsvp_updates boolean DEFAULT true, invited_by uuid, joined_at timestamp with time zone, created_at timestamp with time zone DEFAULT now() NOT NULL, pending_nudge_sent_at timestamp with time zone, last_read_posts_at timestamp with time zone, is_regular boolean DEFAULT false, flake_strikes integer DEFAULT 0 NOT NULL, host_private_note text, probation_until timestamp with time zone, display_name text, phone text, added_by_user_id uuid, is_roster_only boolean DEFAULT false NOT NULL, last_strike_at timestamp with time zone, banned_at timestamp with time zone, banned_by uuid, ban_reason text, PRIMARY KEY (id));
CREATE UNIQUE INDEX uq_commander_home_members_one_owner_per_group ON public.commander_home_members USING btree (group_id) WHERE (role = 'owner'::text);
CREATE UNIQUE INDEX commander_home_members_group_user_unique_active ON public.commander_home_members USING btree (group_id, user_id) WHERE (user_id IS NOT NULL);
CREATE TABLE public.commander_home_posts(id uuid DEFAULT gen_random_uuid() NOT NULL, group_id uuid NOT NULL, author_id uuid NOT NULL, content text NOT NULL, post_type text DEFAULT 'announcement'::text, image_urls text[], video_url text, likes_count integer DEFAULT 0, comments_count integer DEFAULT 0, is_pinned boolean DEFAULT false, is_published boolean DEFAULT true, visible_to text DEFAULT 'members'::text, created_at timestamp with time zone DEFAULT now() NOT NULL, updated_at timestamp with time zone DEFAULT now(), data jsonb DEFAULT '{}'::jsonb NOT NULL, is_edited boolean DEFAULT false NOT NULL, is_hidden boolean DEFAULT false NOT NULL, hidden_at timestamp with time zone, hidden_by uuid, hidden_reason text, PRIMARY KEY (id));
CREATE TABLE public.commander_home_rsvps(id uuid DEFAULT gen_random_uuid() NOT NULL, game_id uuid NOT NULL, user_id uuid NOT NULL, response text NOT NULL, bringing_guests integer DEFAULT 0, guest_names text[], message text, is_confirmed boolean DEFAULT false, seat_number integer, responded_at timestamp with time zone DEFAULT now(), updated_at timestamp with time zone DEFAULT now(), checked_in_at timestamp with time zone, checked_in_by uuid, flaked boolean DEFAULT false, final_result_note text, reminder_6h_sent_at timestamp with time zone, reminder_1h_sent_at timestamp with time zone, review_prompt_sent_at timestamp with time zone, rsvp_reason text, UNIQUE (game_id, user_id), PRIMARY KEY (id));
CREATE TABLE public.commander_home_seat_reservations(id uuid DEFAULT gen_random_uuid() NOT NULL, table_id uuid NOT NULL, seat_number integer NOT NULL, user_id uuid, member_id uuid, guest_name text, is_guest boolean DEFAULT false NOT NULL, claimed_by_user_id uuid NOT NULL, status text DEFAULT 'reserved'::text NOT NULL, claimed_at timestamp with time zone DEFAULT now() NOT NULL, seated_at timestamp with time zone, released_at timestamp with time zone, note text, created_at timestamp with time zone DEFAULT now() NOT NULL, updated_at timestamp with time zone DEFAULT now() NOT NULL, seat_event_id uuid NOT NULL, show_to_followers boolean DEFAULT false NOT NULL, late_until timestamp with time zone, arrival_at timestamp with time zone, PRIMARY KEY (id));
CREATE UNIQUE INDEX commander_home_seat_reservations_one_guest_per_user_per_table ON public.commander_home_seat_reservations USING btree (table_id, claimed_by_user_id) WHERE ((is_guest = true) AND (status = ANY (ARRAY['reserved'::text, 'seated'::text])));
CREATE UNIQUE INDEX hg_one_roster_seat_per_event ON public.commander_home_seat_reservations USING btree (seat_event_id, member_id) WHERE ((member_id IS NOT NULL) AND (user_id IS NULL) AND (status = ANY (ARRAY['reserved'::text, 'seated'::text])));
CREATE UNIQUE INDEX home_seat_one_person_per_event ON public.commander_home_seat_reservations USING btree (seat_event_id, user_id) WHERE ((status = ANY (ARRAY['reserved'::text, 'seated'::text])) AND (NOT is_guest) AND (user_id IS NOT NULL));
CREATE UNIQUE INDEX commander_home_seat_reservations_user_table_active ON public.commander_home_seat_reservations USING btree (table_id, user_id) WHERE ((status = ANY (ARRAY['reserved'::text, 'seated'::text])) AND (user_id IS NOT NULL) AND (is_guest = false));
CREATE UNIQUE INDEX commander_home_seat_reservations_seat_lock ON public.commander_home_seat_reservations USING btree (table_id, seat_number) WHERE (status = ANY (ARRAY['reserved'::text, 'seated'::text]));
CREATE TABLE public.commander_home_seats(id uuid DEFAULT gen_random_uuid() NOT NULL, game_id uuid NOT NULL, seat_number integer NOT NULL, user_id uuid, player_name text, status text DEFAULT 'empty'::text NOT NULL, seated_at timestamp with time zone, away_since timestamp with time zone, note text, updated_at timestamp with time zone DEFAULT now() NOT NULL, created_at timestamp with time zone DEFAULT now() NOT NULL, table_id uuid, reservation_id uuid, PRIMARY KEY (id));
CREATE UNIQUE INDEX commander_home_seats_legacy_one_user_per_game ON public.commander_home_seats USING btree (game_id, user_id) WHERE ((user_id IS NOT NULL) AND (table_id IS NULL));
CREATE UNIQUE INDEX commander_home_seats_legacy_one_seat_per_game ON public.commander_home_seats USING btree (game_id, seat_number) WHERE (table_id IS NULL);
CREATE UNIQUE INDEX commander_home_seats_one_user_per_table ON public.commander_home_seats USING btree (table_id, user_id) WHERE ((user_id IS NOT NULL) AND (table_id IS NOT NULL));
CREATE UNIQUE INDEX commander_home_seats_one_seat_per_table ON public.commander_home_seats USING btree (table_id, seat_number) WHERE (table_id IS NOT NULL);
CREATE TABLE public.friendships(id uuid DEFAULT gen_random_uuid() NOT NULL, user_id uuid NOT NULL, friend_id uuid NOT NULL, status text DEFAULT 'pending'::text, created_at timestamp with time zone DEFAULT now(), UNIQUE (user_id, friend_id), PRIMARY KEY (id));
CREATE TABLE public.hg_alert_settings(group_id uuid NOT NULL, user_id uuid NOT NULL, host boolean NOT NULL, muted text[] DEFAULT '{}'::text[] NOT NULL, frequency text NOT NULL, quiet_start time without time zone, quiet_end time without time zone, zone text NOT NULL, PRIMARY KEY (group_id, user_id, host));
CREATE TABLE public.hg_exchange(id uuid DEFAULT gen_random_uuid() NOT NULL, game_id uuid NOT NULL, initiator uuid NOT NULL, recipient uuid NOT NULL, old_table uuid NOT NULL, new_table uuid NOT NULL, old_seat integer NOT NULL, new_seat integer NOT NULL, created_at timestamp with time zone DEFAULT now() NOT NULL, state text DEFAULT 'pending'::text NOT NULL, PRIMARY KEY (id));
CREATE TABLE public.hg_game_seat_rules(game_id uuid NOT NULL, offer_minutes integer DEFAULT 10 NOT NULL, arrival_minutes integer, paused boolean DEFAULT false NOT NULL, allocation text DEFAULT 'fifo'::text NOT NULL, transfers boolean DEFAULT true NOT NULL, rolling boolean DEFAULT false NOT NULL, layouts jsonb DEFAULT '{}'::jsonb NOT NULL, PRIMARY KEY (game_id));
CREATE TABLE public.hg_host_library(group_id uuid NOT NULL, house text DEFAULT ''::text NOT NULL, welcome text DEFAULT ''::text NOT NULL, templates jsonb DEFAULT '{}'::jsonb NOT NULL, venues jsonb DEFAULT '{}'::jsonb NOT NULL, updated_at timestamp with time zone DEFAULT now() NOT NULL, PRIMARY KEY (group_id));
CREATE TABLE public.hg_invitations(id uuid DEFAULT gen_random_uuid() NOT NULL, group_id uuid NOT NULL, creator uuid NOT NULL, digest bytea NOT NULL, expires_at timestamp with time zone NOT NULL, revoked boolean DEFAULT false NOT NULL, created_at timestamp with time zone DEFAULT now() NOT NULL, redeemed boolean DEFAULT false NOT NULL, recipient_id uuid, UNIQUE (digest), PRIMARY KEY (id));
CREATE TABLE public.hg_plans(game_id uuid NOT NULL, location_name text, address text, directions text, audience text NOT NULL, hours integer NOT NULL, allowed uuid[] DEFAULT '{}'::uuid[] NOT NULL, helper uuid, updated_at timestamp with time zone DEFAULT now() NOT NULL, PRIMARY KEY (game_id));
CREATE TABLE public.hg_private_attendance(member_id uuid NOT NULL, game_id uuid NOT NULL, withdrew_at timestamp with time zone, deadline timestamp with time zone, review text, changed_by uuid, reviewed_at timestamp with time zone, PRIMARY KEY (member_id, game_id));
CREATE TABLE public.hg_seat_preferences(group_id uuid NOT NULL, user_id uuid NOT NULL, preferred integer, near_friends boolean DEFAULT false NOT NULL, accessible boolean DEFAULT false NOT NULL, PRIMARY KEY (group_id, user_id));
CREATE TABLE public.hg_seat_queue(id uuid DEFAULT gen_random_uuid() NOT NULL, game_id uuid NOT NULL, user_id uuid NOT NULL, joined_at timestamp with time zone DEFAULT clock_timestamp() NOT NULL, state text DEFAULT 'waiting'::text NOT NULL, offer_id uuid, offered_until timestamp with time zone, table_id uuid, seat_number integer, approved_at timestamp with time zone, ready_at timestamp with time zone, UNIQUE (game_id, user_id), PRIMARY KEY (id));
CREATE UNIQUE INDEX hg_only_offer ON public.hg_seat_queue USING btree (table_id, seat_number) WHERE (state = 'offered'::text);
CREATE TABLE public.hg_second_table(game_id uuid NOT NULL, user_id uuid NOT NULL, PRIMARY KEY (game_id, user_id));
CREATE TABLE public.hg_ticket(reservation uuid NOT NULL, admission xid8, eta timestamp with time zone, away_since timestamp with time zone, relief timestamp with time zone, confirm_by timestamp with time zone, confirmed timestamp with time zone, requested timestamp with time zone, access_request boolean DEFAULT false NOT NULL, PRIMARY KEY (reservation));
CREATE TABLE public.notification_preferences(id uuid DEFAULT gen_random_uuid() NOT NULL, user_id uuid, push_enabled boolean DEFAULT true, email_enabled boolean DEFAULT true, sms_enabled boolean DEFAULT false, marketing_enabled boolean DEFAULT false, tournament_alerts boolean DEFAULT true, social_alerts boolean DEFAULT true, training_alerts boolean DEFAULT true, preferences jsonb DEFAULT '{}'::jsonb, created_at timestamp with time zone DEFAULT now(), updated_at timestamp with time zone DEFAULT now(), mute_all boolean DEFAULT false NOT NULL, browser_push boolean DEFAULT false NOT NULL, push_type_prefs jsonb DEFAULT '{}'::jsonb NOT NULL, quiet_hours_start smallint, quiet_hours_end smallint, quiet_hours_tz text, daily_push_cap integer DEFAULT 0 NOT NULL, UNIQUE (user_id), PRIMARY KEY (id));
CREATE TABLE public.notifications(id uuid DEFAULT gen_random_uuid() NOT NULL, user_id uuid NOT NULL, type text NOT NULL, title text NOT NULL, message text, data jsonb DEFAULT '{}'::jsonb, read boolean DEFAULT false, created_at timestamp with time zone DEFAULT now(), updated_at timestamp with time zone DEFAULT now(), is_read boolean DEFAULT false, action_url text, metadata jsonb DEFAULT '{}'::jsonb, actor_id uuid, link text, read_at timestamp with time zone, PRIMARY KEY (id));
CREATE UNIQUE INDEX notifications_daily_mission_cycle_unique ON public.notifications USING btree (user_id, ((data ->> 'cycle_date'::text))) WHERE ((type = 'daily_challenge'::text) AND ((data ->> 'source'::text) = 'club_arena_daily_missions'::text));
CREATE UNIQUE INDEX notifications_pa_leak_audit_job_unique ON public.notifications USING btree (((data ->> 'paAuditJobId'::text))) WHERE ((type = 'personal_assistant_audit_complete'::text) AND (data ? 'paAuditJobId'::text));
CREATE UNIQUE INDEX notifications_task_paid_once ON public.notifications USING btree (user_id, ((data ->> 'task_paid_key'::text))) WHERE ((type = 'diamond_received'::text) AND (data ? 'task_paid_key'::text));
CREATE UNIQUE INDEX idx_notif_dedup_group_friend ON public.notifications USING btree (user_id, type, ((data ->> 'group_id'::text)), ((data ->> 'friend_id'::text))) WHERE (type = 'home_group_friend_joined'::text);
CREATE UNIQUE INDEX idx_notif_dedup_friend_request ON public.notifications USING btree (user_id, type, ((data ->> 'sender_id'::text))) WHERE (type = 'friend_request'::text);
CREATE TABLE public.social_page_followers(id uuid DEFAULT gen_random_uuid() NOT NULL, page_id uuid, user_id uuid, role text DEFAULT 'follower'::text, notifications_enabled boolean DEFAULT true, created_at timestamp with time zone DEFAULT now(), status text DEFAULT 'approved'::text NOT NULL, updated_at timestamp with time zone DEFAULT now(), UNIQUE (page_id, user_id), PRIMARY KEY (id));
CREATE TABLE public.social_pages(id uuid DEFAULT gen_random_uuid() NOT NULL, owner_id uuid, page_type text NOT NULL, name text NOT NULL, slug text, description text, avatar_url text, cover_url text, category text DEFAULT 'general'::text, website text, contact_email text, phone text, location_city text, location_state text, location_country text DEFAULT 'US'::text, linked_venue_id text, linked_entity_type text, linked_entity_id text, follower_count integer DEFAULT 0, post_count integer DEFAULT 0, member_count integer DEFAULT 0, is_verified boolean DEFAULT false, is_public boolean DEFAULT true, allow_member_posts boolean DEFAULT true, require_post_approval boolean DEFAULT false, metadata jsonb DEFAULT '{}'::jsonb, created_at timestamp with time zone DEFAULT now(), updated_at timestamp with time zone DEFAULT now(), view_count integer DEFAULT 0, avg_rating numeric(3,2) DEFAULT 0, UNIQUE (slug), PRIMARY KEY (id));
CREATE TABLE public.clubs(id uuid, name text, description text, owner_id uuid, created_at timestamp with time zone, is_union boolean, club_id integer, avatar_url text, is_public boolean, requires_approval boolean, gps_restricted boolean, settings jsonb, updated_at timestamp with time zone, union_id uuid, color_theme text, slug text, chip_treasury numeric(18,2), total_rake numeric(18,2), online_count integer, game_types text[], member_count integer, table_count integer, promo_balance numeric(14,2), code text, rake_percent numeric(5,2), rake_cap_bb numeric(8,2), max_tables integer, max_members integer, status text, hands_played bigint, logo_url text, banner_url text, game_variants text[], settlement_locked boolean, settlement_locked_until timestamp with time zone, auto_settlement_enabled boolean, auto_settlement_day text, auto_settlement_hour integer, club_commission_rate numeric(5,4), insurance_balance numeric(14,2), bbj_enabled boolean, player_level integer, hierarchy_level integer, level integer, player_threshold_current integer, player_threshold_next integer, hierarchy_units numeric(10,2), hierarchy_units_rounded_up integer, hierarchy_threshold_current integer, hierarchy_threshold_next integer, tags text[], average_rating numeric(3,2), game_type text, settlement_lock_until timestamp with time zone, card_image_url text, active_players integer, default_rake_percent numeric(5,2), rake_cap numeric(18,4), min_buyin_bb integer, max_buyin_bb integer, allow_straddle boolean, allow_run_it_twice boolean, allow_rabbit_hunt boolean, logo text, is_private boolean, min_buy_in numeric(18,4), max_buy_in numeric(18,4), default_game_type text, allow_insurance boolean, auto_approve_agents boolean, auto_settlement boolean, active_tables integer, admin_count integer, super_agent_count integer, agent_count integer, chip_pool numeric(18,2), bbj_rake_enabled boolean, spins_enabled boolean, spins_preseed_amount integer, spins_wallet_funding text, ticker_enabled boolean, guarantee_treasury_floor numeric, guarantee_enforcement_enabled boolean, tagline text, opening_checklist_started_at timestamp with time zone, lobby_message text, lobby_message_updated_at timestamp with time zone, message_revision bigint, lifecycle_status text, retired_at timestamp with time zone, retired_by uuid, retirement_reason text, asset text, is_platform boolean, hit_run_enabled boolean, hit_run_hands integer);
CREATE TABLE public.poker_venues(id integer, name text, venue_type text, city text, state text, phone text, website text, games_offered text[], stakes_cash text[], poker_tables integer, trust_score real, is_featured boolean, lat numeric(10,8), lng numeric(11,8), address text, country character varying(2), hours_weekday character varying(50), hours_weekend character varying(50), is_active boolean, email text, tournament_schedule jsonb, last_verified_at timestamp with time zone, latitude numeric(10,8), longitude numeric(11,8), pokeratlas_url text, pokeratlas_slug text, scrape_url text, scrape_source text, last_scraped timestamp with time zone, scrape_status text, captain_enabled boolean, captain_tier text, captain_activated_at timestamp with time zone, commission_type text, accepts_home_games boolean, auto_text_enabled boolean, waitlist_settings jsonb, tournament_settings jsonb, staff_pin_required boolean, primary_contact_id uuid, cover_photo_url text, profile_photo_url text, tagline text, about text, follower_count integer, social_links jsonb, slug text, has_tournaments boolean, poker_atlas_url text, hours text, last_scraped_at timestamp with time zone, commander_enabled boolean, commander_tier text, commander_activated_at timestamp with time zone, source text, is_claimed boolean, claimed_by uuid, claimed_at timestamp with time zone, social_hub_page_id text, social_hub_page_url text, registration_completed_at timestamp with time zone, onboarding_step integer, data_quality text, scrape_html_hash text, scrape_timestamp timestamp with time zone, scrape_confidence text, scrape_batch_id uuid, logo_url text, schedule_scrape_url text, schedule_last_scraped_at timestamp with time zone, is_suppressed boolean, home_group_id uuid, commander_home_table_id uuid, search_vector tsvector, timezone text, zip text, source_priority integer, location_integrity_revision timestamp with time zone, canonical_venue_id integer, retired_at timestamp with time zone, retired_by uuid, retired_reason text, is_sandbox boolean, last_outreach_crawled_at timestamp with time zone, outreach_email_source text, contact_form_url text, website_discovery_attempted_at timestamp with time zone, outreach_extractor_version integer, website_health_status text);
CREATE TABLE public.profiles(id uuid, full_name text, display_name text, first_name text, last_name text, username text, email text, phone text, bio text, city text, state text, alias text, avatar_url text, role text, status text, is_vip boolean, is_horse boolean, is_admin boolean, is_online boolean, player_number text, diamonds bigint, diamond_balance bigint, diamond_multiplier numeric(3,2), level integer, tier text, skill_tier text, login_streak integer, streak_days integer, settings jsonb, preferences jsonb, social_page_id uuid, favorite_venue uuid, home_poker_club uuid, referred_by uuid, friends_count integer, hendon_total_cashes integer, hendon_total_earnings numeric, email_verified boolean, phone_verified boolean, onboarding_complete boolean, last_login timestamp with time zone, last_login_date date, last_seen timestamp with time zone, created_at timestamp with time zone, updated_at timestamp with time zone, training_view_mode text, last_trivia_date date, trivia_streak integer, trivia_high_score integer, total_hands_played integer, notification_token text, referral_code text, horse_status character varying, horse_profile jsonb, sounds_enabled boolean, vibrations_enabled boolean, show_stack_bb boolean, birth_year integer, favorite_hand_type text, card_back_preference text, country text, website text, twitter text, instagram text, hendon_url text, favorite_game text, favorite_hand text, home_casino text, cover_photo_url text, favorite_hand_plo text, app_settings jsonb, display_name_preference text, cover_photo_position text, tiktok text, telegram text, birthday date, hendon_biggest_cash numeric, use_real_name boolean, streak_count integer, access_tier text, vip_tier text, vip_expires_at timestamp with time zone, last_active timestamp with time zone, poker_near_me_preferences jsonb, can_review boolean, deleted_reviews_count integer, kyc_status text, kyc_provider text, kyc_inquiry_id text, kyc_completed_at timestamp with time zone, kyc_rejection_reason text, age_verified boolean, age_verified_at timestamp with time zone, jurisdiction_country text, mfa_required boolean, hub_preferences jsonb, friend_preferences jsonb, store_preferences jsonb, messenger_preferences jsonb, reels_preferences jsonb, over_18_attested_at timestamp with time zone, jurisdiction_region text, jurisdiction_acknowledged_at timestamp with time zone, home_games_onboarded_at timestamp with time zone, social_profile_completed boolean, is_farming_flagged boolean, stripe_customer_id text, club_arena_tos_accepted_at timestamp with time zone, bankroll_preferences jsonb, memory_games_preferences jsonb, news_preferences jsonb, video_library_preferences jsonb, memory_elo integer, arena_avatar_url text, equipped_frame text, equipped_aura text, use_avatar_as_profile_pic boolean, status_text text, player_tags text[], vip_lifetime_card_purchase_id uuid, lifetime_vip_since timestamp with time zone, trivia_preferences jsonb, trivia_preferences_revision bigint, vip_gift_id uuid, club_arena_tos_revision text);
CREATE TABLE public.venue_daily_tournaments(id uuid, venue_id integer, venue_name text, day_of_week text, start_time text, tournament_name text, buy_in integer, rebuy_addon text, starting_stack integer, blind_levels text, guaranteed integer, game_type text, format text, source_url text, last_scraped timestamp with time zone, is_active boolean, created_at timestamp with time zone, updated_at timestamp with time zone, data_quality text, scrape_html_hash text, scrape_timestamp timestamp with time zone, scrape_confidence text, scrape_batch_id uuid, event_date date, late_registration text, notes text, max_entries integer, level_duration_minutes integer, bounty_amount integer, satellite_to text, min_players_to_run integer, registration_opens text, online_registration_url text, structure_sheet_url text, number_of_levels integer, payout_levels text, age_requirement integer, timezone text, is_special_event boolean, series_name text, series_event_number text, scrape_completeness_score integer, best_scrape_url text, scrape_fail_count integer, flags jsonb, human_verified boolean, is_recurring boolean, parent_tournament_id uuid, is_suppressed boolean, scrape_source text, pnm_verified_morning_evidence boolean, pnm_reader_static_servable boolean);
CREATE VIEW public.mv_home_groups_trending AS SELECT id AS group_id, name, city, state, is_private, profile_photo_url, tags, location_geog,
 coalesce(member_count,0) AS member_count, 0::bigint AS recent_rsvps_30d, 1::numeric AS trending_score, last_activity_at
 FROM public.commander_home_groups WHERE is_active AND NOT is_private;
ALTER TABLE public.commander_home_groups ENABLE ROW LEVEL SECURITY;
CREATE POLICY read_public ON public.commander_home_groups FOR SELECT USING (NOT is_private OR owner_id = auth.uid());
GRANT SELECT ON ALL TABLES IN SCHEMA public TO authenticated, service_role;
GRANT INSERT, UPDATE ON public.commander_home_members, public.commander_home_rsvps TO authenticated;
GRANT SELECT (id,name,owner_id,is_private,city,state,default_game_type,default_stakes,member_count,games_hosted,is_active,created_at,profile_photo_url,tagline,last_activity_at,visibility_override_until,tags,search_vector,quality_score,vitality_score) ON public.commander_home_groups TO anon;

CREATE OR REPLACE FUNCTION public.fn_hg_enforce_rsvp_membership_state()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
 SET row_security TO 'off'
AS $function$
DECLARE
  v_group_id uuid;
  v_owner_id uuid;
  v_host_id uuid;
  v_membership_status text;
BEGIN
  SELECT g.group_id, h.owner_id, g.host_id
    INTO v_group_id, v_owner_id, v_host_id
    FROM public.commander_home_games g
    JOIN public.commander_home_groups h ON h.id = g.group_id
   WHERE g.id = NEW.game_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'RSVP_GAME_NOT_FOUND' USING ERRCODE = '23503';
  END IF;

  -- Anyone may clear their own stale RSVP; no ineligible user may retain or
  -- create an active yes/maybe/waitlist RSVP.
  IF NEW.response = 'no' THEN
    RETURN NEW;
  END IF;

  IF NEW.user_id = v_owner_id OR NEW.user_id = v_host_id THEN
    RETURN NEW;
  END IF;

  SELECT status INTO v_membership_status
    FROM public.commander_home_members
   WHERE group_id = v_group_id
     AND user_id = NEW.user_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'RSVP_MEMBERSHIP_REQUIRED' USING ERRCODE = '42501';
  END IF;
  IF v_membership_status = 'banned' THEN
    RAISE EXCEPTION 'RSVP_MEMBERSHIP_BANNED' USING ERRCODE = '42501';
  END IF;
  IF v_membership_status = 'declined' THEN
    RAISE EXCEPTION 'RSVP_MEMBERSHIP_DECLINED' USING ERRCODE = '42501';
  END IF;
  IF v_membership_status NOT IN ('approved', 'pending') THEN
    RAISE EXCEPTION 'RSVP_MEMBERSHIP_INVALID' USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$function$;
REVOKE ALL ON FUNCTION public.fn_hg_enforce_rsvp_membership_state() FROM PUBLIC;
CREATE OR REPLACE FUNCTION public.fn_home_game_recap_prompt()
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE
    v_sent int := 0;
    v_attendee RECORD;
    v_slug text;
BEGIN
    FOR v_attendee IN
        SELECT r.id AS rsvp_id, r.user_id, r.game_id,
               g.title, g.scheduled_date, g.group_id
          FROM commander_home_rsvps r
          JOIN commander_home_games g ON g.id = r.game_id
         WHERE r.checked_in_at IS NOT NULL
           AND r.review_prompt_sent_at IS NULL
           AND g.status = 'completed'
           AND g.updated_at < NOW() - INTERVAL '12 hours'
           AND g.updated_at > NOW() - INTERVAL '7 days'  -- don't backfill ancient games
           AND NOT EXISTS (
               SELECT 1 FROM commander_home_game_reviews rv
                WHERE rv.game_id = r.game_id AND rv.reviewer_id = r.user_id)
    LOOP
        SELECT sp.slug INTO v_slug FROM social_pages sp
         WHERE sp.linked_entity_type = 'home_group' AND sp.linked_entity_id = v_attendee.group_id::text LIMIT 1;

        PERFORM public.fn_emit_home_notification(
            v_attendee.user_id, 'home_game_review_prompt',
            'How was ' || COALESCE(v_attendee.title, 'the game') || '?',
            'Leave a quick review for the host.',
            '/hub/commander/home-games/' || v_attendee.group_id::text || '?review=' || v_attendee.game_id::text,
            jsonb_build_object('game_id', v_attendee.game_id),
            'home_game_review_prompts'
        );

        UPDATE commander_home_rsvps 
           SET review_prompt_sent_at = NOW()
         WHERE id = v_attendee.rsvp_id;

        v_sent := v_sent + 1;
    END LOOP;

    RETURN jsonb_build_object('success', true, 'prompts_sent', v_sent, 'run_at', NOW());
END;
$function$;
REVOKE ALL ON FUNCTION public.fn_home_game_recap_prompt() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.fn_home_game_recap_prompt() TO service_role;
CREATE OR REPLACE FUNCTION public.fn_home_group_stale_sweep(p_warning_days integer DEFAULT 35, p_hide_days integer DEFAULT 45)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE
    v_warned int := 0;
    v_hidden int := 0;
    v_group  RECORD;
    v_slug   text;
BEGIN
    -- WARNINGS: groups 35-45 days stale, owner not yet notified this cycle
    FOR v_group IN
        SELECT g.* FROM commander_home_groups g
         WHERE g.is_active = true
           AND g.last_activity_at IS NOT NULL
           AND g.last_activity_at < NOW() - (p_warning_days || ' days')::interval
           AND g.last_activity_at > NOW() - (p_hide_days || ' days')::interval
           AND (g.visibility_override_until IS NULL OR g.visibility_override_until < NOW())
           AND (g.inactivity_warning_sent_at IS NULL 
                OR g.inactivity_warning_sent_at < g.last_activity_at)
    LOOP
        SELECT sp.slug INTO v_slug FROM social_pages sp
         WHERE sp.linked_entity_type = 'home_group' AND sp.linked_entity_id = v_group.id::text LIMIT 1;

        PERFORM public.fn_emit_home_notification(
            v_group.owner_id, 'home_group_stale_warning',
            v_group.name || ' will be hidden soon',
            'No recent activity in ' || p_warning_days || '+ days. Post something to stay visible.',
            '/hub/home-games/' || COALESCE(v_slug, v_group.id::text) || '/host',
            jsonb_build_object(
                'group_id', v_group.id, 
                'days_until_hidden', p_hide_days - EXTRACT(day FROM (NOW() - v_group.last_activity_at))::int
            ),
            NULL
        );

        UPDATE commander_home_groups 
           SET inactivity_warning_sent_at = NOW()
         WHERE id = v_group.id;

        v_warned := v_warned + 1;
    END LOOP;

    -- HIDDEN NOTICES: groups now >= 45d stale, owner not yet notified
    FOR v_group IN
        SELECT g.* FROM commander_home_groups g
         WHERE g.is_active = true
           AND g.last_activity_at IS NOT NULL
           AND g.last_activity_at < NOW() - (p_hide_days || ' days')::interval
           AND (g.visibility_override_until IS NULL OR g.visibility_override_until < NOW())
           AND (g.inactivity_hidden_sent_at IS NULL 
                OR g.inactivity_hidden_sent_at < g.last_activity_at)
    LOOP
        SELECT sp.slug INTO v_slug FROM social_pages sp
         WHERE sp.linked_entity_type = 'home_group' AND sp.linked_entity_id = v_group.id::text LIMIT 1;

        PERFORM public.fn_emit_home_notification(
            v_group.owner_id, 'home_group_hidden',
            v_group.name || ' is now hidden from discovery',
            'Your group was inactive for ' || p_hide_days || '+ days. Revive anytime to reappear.',
            '/hub/home-games/' || COALESCE(v_slug, v_group.id::text) || '/host',
            jsonb_build_object('group_id', v_group.id, 'action', 'revive'),
            NULL
        );

        UPDATE commander_home_groups 
           SET inactivity_hidden_sent_at = NOW()
         WHERE id = v_group.id;

        v_hidden := v_hidden + 1;
    END LOOP;

    RETURN jsonb_build_object(
        'success', true,
        'warnings_sent', v_warned,
        'hidden_notices_sent', v_hidden,
        'run_at', NOW()
    );
END;
$function$;
REVOKE ALL ON FUNCTION public.fn_home_group_stale_sweep(integer,integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.fn_home_group_stale_sweep(integer,integer) TO service_role;
CREATE OR REPLACE FUNCTION public.fn_list_user_public_home_groups(p_target_user_id uuid, p_limit integer DEFAULT 20)
 RETURNS TABLE(group_id uuid, group_name text, group_slug text, relationship text, city text, member_count integer, profile_photo_url text, created_at timestamp with time zone)
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  p_limit := GREATEST(1, LEAST(COALESCE(p_limit, 20), 100));

  RETURN QUERY
  SELECT t.u_group_id, t.u_group_name, t.u_group_slug, t.u_relationship,
         t.u_city, t.u_member_count, t.u_profile_photo_url, t.u_created_at
  FROM (
    SELECT g.id                        AS u_group_id,
           g.name::text                AS u_group_name,
           sp.slug::text               AS u_group_slug,
           'owner'::text               AS u_relationship,
           g.city::text                AS u_city,
           g.member_count              AS u_member_count,
           g.profile_photo_url::text   AS u_profile_photo_url,
           g.created_at                AS u_created_at
      FROM public.commander_home_groups g
      LEFT JOIN public.social_pages sp
        ON sp.linked_entity_type='home_group' AND sp.linked_entity_id = g.id::text
     WHERE g.owner_id = p_target_user_id
       AND g.is_private = false
       AND COALESCE(g.is_active, true) = true
    UNION
    SELECT g.id, g.name::text, sp.slug::text, m.role::text,
           g.city::text, g.member_count, g.profile_photo_url::text, g.created_at
      FROM public.commander_home_members m
      JOIN public.commander_home_groups g ON g.id = m.group_id
      LEFT JOIN public.social_pages sp
        ON sp.linked_entity_type='home_group' AND sp.linked_entity_id = g.id::text
     WHERE m.user_id = p_target_user_id
       AND m.status = 'approved'
       AND m.role IN ('admin','co_host')
       AND g.owner_id <> p_target_user_id
       AND g.is_private = false
       AND COALESCE(g.is_active, true) = true
  ) t
  ORDER BY
    CASE t.u_relationship WHEN 'owner' THEN 0 WHEN 'admin' THEN 1 ELSE 2 END,
    t.u_created_at DESC
  LIMIT p_limit;
END;
$function$;
REVOKE ALL ON FUNCTION public.fn_list_user_public_home_groups(uuid,integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.fn_list_user_public_home_groups(uuid,integer) TO anon, authenticated, service_role;
CREATE OR REPLACE FUNCTION public.get_daily_tournaments_unified(p_target_date date, p_state text DEFAULT NULL::text, p_city text DEFAULT NULL::text, p_include_home_games boolean DEFAULT true, p_inactivity_days integer DEFAULT 45, p_limit integer DEFAULT 500)
 RETURNS TABLE(source text, tournament_id text, venue_id text, venue_name text, venue_slug text, venue_type text, venue_city text, venue_state text, venue_lat numeric, venue_lng numeric, tournament_name text, event_date date, start_time text, buy_in integer, rebuy_addon text, starting_stack integer, blind_levels text, level_duration_min integer, guaranteed integer, game_type text, format text, late_registration text, notes text, max_entries integer, is_special_event boolean, series_name text, source_url text, is_active boolean, is_private boolean, rsvp_yes_count integer, max_players integer, host_id uuid, home_group_id uuid, requires_rsvp boolean)
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public', 'extensions'
AS $function$
DECLARE
    v_day_of_week  text;
BEGIN
    -- Map target date to day-of-week text
    v_day_of_week := lower(to_char(p_target_date, 'FMDay'));  -- 'monday','tuesday',...

    RETURN QUERY
    -- ═══════════════════════════════════════════════════════════════════
    -- Branch 1: Venue tournaments
    -- Pull from venue_daily_tournaments + recurring day-of-week matches
    -- ═══════════════════════════════════════════════════════════════════
    SELECT 
        'venue'::text AS source,
        t.id::text AS tournament_id,
        COALESCE(pv.id::text, t.venue_id::text) AS venue_id,
        COALESCE(pv.name, t.venue_name) AS venue_name,
        pv.slug AS venue_slug,
        COALESCE(pv.venue_type, 'poker_room') AS venue_type,
        pv.city AS venue_city,
        pv.state AS venue_state,
        COALESCE(pv.lat, pv.latitude) AS venue_lat,
        COALESCE(pv.lng, pv.longitude) AS venue_lng,
        t.tournament_name,
        COALESCE(t.event_date, p_target_date) AS event_date,
        t.start_time,
        t.buy_in,
        t.rebuy_addon,
        t.starting_stack,
        t.blind_levels,
        t.level_duration_minutes,
        t.guaranteed,
        t.game_type,
        t.format,
        t.late_registration,
        t.notes,
        t.max_entries,
        COALESCE(t.is_special_event, false),
        t.series_name,
        t.source_url,
        COALESCE(t.is_active, true),
        -- Home-game-only extras default to NULL/0 for venues
        NULL::boolean AS is_private,
        NULL::integer AS rsvp_yes_count,
        NULL::integer AS max_players,
        NULL::uuid    AS host_id,
        NULL::uuid    AS home_group_id,
        false         AS requires_rsvp
      FROM venue_daily_tournaments t
      LEFT JOIN poker_venues pv ON pv.id = t.venue_id
     WHERE COALESCE(t.is_active, true) = true
       AND COALESCE(t.is_suppressed, false) = false
       AND (
           -- Recurring weekly match: day_of_week matches target date
           (t.is_recurring = true AND lower(t.day_of_week) = v_day_of_week
            AND (t.event_date IS NULL OR t.event_date <= p_target_date))
           OR
           -- Specific event_date match (one-off event)
           (t.event_date = p_target_date)
       )
       AND (p_state IS NULL OR pv.state = p_state)
       AND (p_city IS NULL OR pv.city ILIKE p_city)

    UNION ALL

    -- ═══════════════════════════════════════════════════════════════════
    -- Branch 2: Home-game tournaments (public groups only)
    -- ═══════════════════════════════════════════════════════════════════
    SELECT 
        'home_game'::text AS source,
        g.id::text AS tournament_id,
        grp.id::text AS venue_id,
        grp.name AS venue_name,
        sp.slug AS venue_slug,
        'home_game'::text AS venue_type,
        grp.city AS venue_city,
        grp.state AS venue_state,
        NULL::numeric AS venue_lat,
        NULL::numeric AS venue_lng,
        COALESCE(g.title, grp.name || ' Home Tournament') AS tournament_name,
        g.scheduled_date AS event_date,
        CASE WHEN g.start_time IS NOT NULL 
             THEN to_char(g.start_time, 'HH24:MI')
             ELSE NULL END AS start_time,
        (g.buyin_min)::integer AS buy_in,
        NULL::text AS rebuy_addon,
        NULL::integer AS starting_stack,
        NULL::text AS blind_levels,
        NULL::integer AS level_duration_min,
        NULL::integer AS guaranteed,
        g.game_type,
        g.format,
        NULL::text AS late_registration,
        g.description AS notes,
        g.max_players AS max_entries,
        false AS is_special_event,
        NULL::text AS series_name,
        ('/hub/home-games/' || COALESCE(sp.slug, grp.id::text) || '/games/' || g.id::text)::text AS source_url,
        true AS is_active,
        -- Home-game extras
        grp.is_private,
        COALESCE(g.rsvp_yes, 0) AS rsvp_yes_count,
        g.max_players,
        g.host_id,
        grp.id AS home_group_id,
        true AS requires_rsvp
      FROM commander_home_games g
      JOIN commander_home_groups grp ON grp.id = g.group_id
      LEFT JOIN social_pages sp ON sp.linked_entity_type='home_group' AND sp.linked_entity_id = grp.id::text
     WHERE p_include_home_games = true
       AND g.scheduled_date = p_target_date
       AND g.status IN ('scheduled','confirmed','in_progress')
       AND g.format = 'tournament'
       AND grp.is_active = true
       AND grp.is_private = false  -- only public home groups show in daily feed
       AND grp.profile_photo_url IS NOT NULL  -- Phase 17 logo enforcement
       AND grp.last_activity_at > NOW() - (p_inactivity_days || ' days')::interval
       AND (p_state IS NULL OR grp.state = p_state)
       AND (p_city IS NULL OR grp.city ILIKE p_city)

     ORDER BY start_time NULLS LAST, tournament_name
     LIMIT GREATEST(1, LEAST(p_limit, 1000));
END;
$function$;
REVOKE ALL ON FUNCTION public.get_daily_tournaments_unified(date,text,text,boolean,integer,integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_daily_tournaments_unified(date,text,text,boolean,integer,integer) TO anon, authenticated, service_role;
CREATE OR REPLACE FUNCTION public.get_friends_home_activity(p_caller_user_id uuid, p_limit integer DEFAULT 20)
 RETURNS TABLE(friend_id uuid, friend_name text, friend_avatar text, group_id uuid, group_name text, group_slug text, group_photo text, joined_at timestamp with time zone, role text, is_host boolean)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
    IF auth.uid() IS NULL OR (auth.uid() <> p_caller_user_id) THEN RAISE EXCEPTION 'UNAUTHORIZED'; END IF;

    RETURN QUERY
    WITH friends AS (
      SELECT DISTINCT CASE WHEN f.user_id = p_caller_user_id THEN f.friend_id ELSE f.user_id END AS fid
        FROM friendships f
       WHERE (f.user_id = p_caller_user_id OR f.friend_id = p_caller_user_id)
         AND f.status = 'accepted'
    )
    SELECT 
      m.user_id,
      COALESCE(p.display_name, p.username, 'Friend'),
      p.avatar_url,
      g.id, g.name, sp.slug, g.profile_photo_url,
      COALESCE(m.joined_at, m.created_at),
      m.role,
      g.owner_id = m.user_id AS is_host
    FROM commander_home_members m
    JOIN friends f ON f.fid = m.user_id
    JOIN commander_home_groups g ON g.id = m.group_id
    LEFT JOIN profiles p ON p.id = m.user_id
    LEFT JOIN social_pages sp ON sp.linked_entity_type='home_group' AND sp.linked_entity_id = g.id::text
    WHERE m.status = 'approved' AND public.fn_ca_listed_player(m.user_id)
      AND NOT g.is_private  -- don't leak private group memberships
      AND g.profile_photo_url IS NOT NULL
    ORDER BY COALESCE(m.joined_at, m.created_at) DESC
    LIMIT GREATEST(1, LEAST(p_limit, 100));
END;
$function$;
REVOKE ALL ON FUNCTION public.get_friends_home_activity(uuid,integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_friends_home_activity(uuid,integer) TO service_role;
CREATE OR REPLACE FUNCTION public.get_home_game_tournaments_for_date(p_target_date date, p_state text DEFAULT NULL::text, p_inactivity_days integer DEFAULT 45)
 RETURNS TABLE(tournament_id uuid, title text, description text, scheduled_date date, start_time time without time zone, game_type text, stakes text, buyin_min integer, buyin_max integer, status text, rsvp_yes integer, max_players integer, group_id uuid, group_name text, city text, state text, latitude numeric, longitude numeric, profile_photo_url text, last_activity_at timestamp with time zone, visibility_override_until timestamp with time zone, slug text)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
    SELECT
        hg.id                           AS tournament_id,
        hg.title,
        hg.description,
        hg.scheduled_date,
        hg.start_time,
        hg.game_type,
        hg.stakes,
        hg.buyin_min,
        hg.buyin_max,
        hg.status,
        hg.rsvp_yes,
        hg.max_players,
        g.id                            AS group_id,
        g.name                          AS group_name,
        g.city,
        g.state,
        NULL::numeric AS latitude,
        NULL::numeric AS longitude,
        g.profile_photo_url,
        g.last_activity_at,
        g.visibility_override_until,
        sp.slug
    FROM commander_home_games hg
    INNER JOIN commander_home_groups g
            ON g.id = hg.group_id
    LEFT  JOIN social_pages sp
            ON sp.linked_entity_type = 'home_group'
           AND sp.linked_entity_id   = g.id::text
    WHERE hg.format         = 'tournament'
      AND hg.status         IN ('scheduled', 'in_progress')
      AND hg.scheduled_date = p_target_date
      AND g.is_private      = false
      AND g.is_active       = true
      AND (
            g.last_activity_at          >= NOW() - (p_inactivity_days || ' days')::interval
         OR g.created_at                >= NOW() - (p_inactivity_days || ' days')::interval
         OR (g.visibility_override_until IS NOT NULL AND g.visibility_override_until > NOW())
      )
      AND (p_state IS NULL OR UPPER(g.state) = UPPER(p_state))
    ORDER BY hg.start_time ASC, hg.title ASC;
$function$;
REVOKE ALL ON FUNCTION public.get_home_game_tournaments_for_date(date,text,integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_home_game_tournaments_for_date(date,text,integer) TO anon, authenticated, service_role;
CREATE OR REPLACE FUNCTION public.get_home_group_public_detail(p_slug_or_id text, p_viewer_id uuid DEFAULT NULL::uuid, p_inactivity_days integer DEFAULT 45)
 RETURNS TABLE(group_id uuid, slug text, name text, tagline text, description text, profile_photo_url text, cover_photo_url text, city text, state text, default_game_type text, default_stakes text, typical_buyin_min integer, typical_buyin_max integer, max_players integer, typical_day text, typical_time time without time zone, frequency text, is_private boolean, is_active boolean, is_visible boolean, visibility_reason text, last_activity_at timestamp with time zone, member_count integer, games_hosted integer, upcoming_games_count integer, viewer_membership_role text, viewer_is_member boolean, upcoming_games jsonb, recent_reviews jsonb, created_at timestamp with time zone)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
    v_group_id     uuid;
    v_is_member    boolean;
    v_member_role  text;
    v_is_visible   boolean;
    v_reason       text;
BEGIN
    IF p_viewer_id IS NOT NULL AND COALESCE(auth.role(), '') <> 'service_role' THEN
      IF auth.uid() IS NULL OR p_viewer_id <> auth.uid() THEN
        RAISE EXCEPTION 'UNAUTHORIZED: p_viewer_id must match authenticated user'
          USING ERRCODE = '42501';
      END IF;
    END IF;

    BEGIN
        v_group_id := p_slug_or_id::uuid;
    EXCEPTION WHEN invalid_text_representation THEN
        SELECT g.id INTO v_group_id
          FROM commander_home_groups g
          JOIN social_pages sp
            ON sp.linked_entity_type = 'home_group'
           AND sp.linked_entity_id = g.id::text
         WHERE sp.slug = p_slug_or_id
         LIMIT 1;
    END;

    IF v_group_id IS NULL THEN RETURN; END IF;

    IF p_viewer_id IS NOT NULL THEN
        SELECT
            CASE WHEN g.owner_id = p_viewer_id THEN 'owner' ELSE m.role END
          INTO v_member_role
          FROM commander_home_groups g
          LEFT JOIN commander_home_members m
            ON m.group_id = g.id AND m.user_id = p_viewer_id AND m.status = 'approved'
         WHERE g.id = v_group_id;
        v_is_member := (v_member_role IS NOT NULL);
    ELSE
        v_member_role := NULL;
        v_is_member := false;
    END IF;

    SELECT
        CASE
          WHEN g.is_private AND NOT v_is_member THEN false
          WHEN NOT g.is_active THEN false
          WHEN g.visibility_override_until IS NOT NULL
               AND g.visibility_override_until > NOW() THEN true
          WHEN g.last_activity_at IS NULL THEN false
          WHEN g.last_activity_at < NOW() - (p_inactivity_days || ' days')::interval THEN false
          ELSE true
        END,
        CASE
          WHEN g.is_private AND NOT v_is_member THEN 'private'
          WHEN NOT g.is_active THEN 'inactive'
          WHEN g.visibility_override_until IS NOT NULL
               AND g.visibility_override_until > NOW() THEN 'public'
          WHEN g.last_activity_at IS NULL THEN 'no_activity'
          WHEN g.last_activity_at < NOW() - (p_inactivity_days || ' days')::interval THEN 'stale'
          ELSE 'public'
        END
      INTO v_is_visible, v_reason
      FROM commander_home_groups g
     WHERE g.id = v_group_id;

    IF NOT v_is_visible AND NOT v_is_member THEN
        RETURN QUERY
        SELECT g.id, sp.slug::text, g.name::text,
               NULL::text, NULL::text, g.profile_photo_url::text, NULL::text,
               NULL::text, NULL::text, NULL::text, NULL::text,
               NULL::int, NULL::int, NULL::int, NULL::text, NULL::time, NULL::text,
               g.is_private, g.is_active, v_is_visible, v_reason,
               NULL::timestamptz, NULL::int, NULL::int, 0::int,
               v_member_role::text, v_is_member,
               '[]'::jsonb, '[]'::jsonb, g.created_at
          FROM commander_home_groups g
          LEFT JOIN social_pages sp ON sp.linked_entity_type = 'home_group'
                                    AND sp.linked_entity_id = g.id::text
         WHERE g.id = v_group_id;
    ELSE
        RETURN QUERY
        SELECT
            g.id, sp.slug::text, g.name::text, g.tagline::text, g.description::text,
            g.profile_photo_url::text, g.cover_photo_url::text,
            g.city::text, g.state::text,
            g.default_game_type::text, g.default_stakes::text,
            g.typical_buyin_min, g.typical_buyin_max, g.max_players,
            g.typical_day::text, g.typical_time, g.frequency::text,
            g.is_private, g.is_active, v_is_visible, v_reason,
            g.last_activity_at, g.member_count, g.games_hosted,
            COALESCE((
                SELECT COUNT(*)::int FROM commander_home_games hg
                 WHERE hg.group_id = g.id AND hg.status IN ('scheduled','confirmed')
                   AND hg.scheduled_date >= CURRENT_DATE
            ), 0),
            v_member_role::text, v_is_member,
            COALESCE((
                SELECT jsonb_agg(row_payload ORDER BY sort_key)
                  FROM (
                    SELECT
                        jsonb_build_object(
                            'id', hg.id, 'title', hg.title,
                            'scheduled_date', hg.scheduled_date,
                            'start_time', hg.start_time, 'end_time', hg.end_time,
                            'game_type', hg.game_type, 'stakes', hg.stakes, 'format', hg.format,
                            'buyin_min', hg.buyin_min, 'buyin_max', hg.buyin_max,
                            'max_players', hg.max_players, 'status', hg.status,
                            'neighborhood', hg.neighborhood,
                            'rsvp_yes', COALESCE(hg.rsvp_yes, 0),
                            'rsvp_maybe', COALESCE(hg.rsvp_maybe, 0),
                            'waitlist_count', COALESCE(hg.waitlist_count, 0)
                        ) AS row_payload,
                        (hg.scheduled_date::text || ' ' || COALESCE(hg.start_time::text, '00:00')) AS sort_key
                      FROM commander_home_games hg
                     WHERE hg.group_id = g.id
                       AND hg.status IN ('scheduled','confirmed')
                       AND hg.scheduled_date >= CURRENT_DATE
                     ORDER BY hg.scheduled_date, hg.start_time LIMIT 5
                  ) AS upcoming
            ), '[]'::jsonb),
            COALESCE((
                SELECT jsonb_agg(row_payload ORDER BY created_at_sort DESC)
                  FROM (
                    SELECT
                        jsonb_build_object(
                            'id', r.id, 'rating', r.rating, 'review_text', r.review_text,
                            'created_at', r.created_at,
                            'reviewer_name', COALESCE(p.display_name, p.username, 'Anonymous'),
                            'game_title', hg.title, 'game_date', hg.scheduled_date
                        ) AS row_payload,
                        r.created_at AS created_at_sort
                      FROM commander_home_game_reviews r
                      JOIN commander_home_games hg ON hg.id = r.game_id
                      LEFT JOIN profiles p ON p.id = r.reviewer_id
                     WHERE hg.group_id = g.id
                       AND COALESCE(r.is_hidden, false) = false   -- ← NEW
                     ORDER BY r.created_at DESC LIMIT 3
                  ) AS reviews
            ), '[]'::jsonb),
            g.created_at
          FROM commander_home_groups g
          LEFT JOIN social_pages sp ON sp.linked_entity_type = 'home_group'
                                    AND sp.linked_entity_id = g.id::text
         WHERE g.id = v_group_id;
    END IF;
END;
$function$;
REVOKE ALL ON FUNCTION public.get_home_group_public_detail(text,uuid,integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_home_group_public_detail(text,uuid,integer) TO service_role;
CREATE OR REPLACE FUNCTION public.get_home_group_visibility_status(p_group_id uuid, p_inactivity_days integer DEFAULT 45)
 RETURNS TABLE(is_currently_visible boolean, reason_hidden text, days_stale integer, days_until_hidden integer, last_activity_at timestamp with time zone, visibility_override_until timestamp with time zone, threshold_days integer, is_override_active boolean)
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public'
AS $function$
#variable_conflict use_column
DECLARE
    v_is_private         boolean;
    v_is_active          boolean;
    v_last_activity      timestamptz;
    v_created_at         timestamptz;
    v_override_until     timestamptz;
    v_days_stale         int;
    v_days_left          int;
    v_override_active    boolean;
    v_reason             text;
    v_visible            boolean;
BEGIN
    SELECT g.is_private, g.is_active, g.last_activity_at, g.created_at, g.visibility_override_until
      INTO v_is_private, v_is_active, v_last_activity, v_created_at, v_override_until
      FROM commander_home_groups g
     WHERE g.id = p_group_id;

    IF NOT FOUND THEN
        RETURN QUERY SELECT
            false, 'not_found'::text, NULL::int, NULL::int,
            NULL::timestamptz, NULL::timestamptz, p_inactivity_days, false;
        RETURN;
    END IF;

    v_override_active := (v_override_until IS NOT NULL AND v_override_until > NOW());

    IF v_last_activity IS NOT NULL THEN
        v_days_stale := EXTRACT(EPOCH FROM (NOW() - v_last_activity))::int / 86400;
    END IF;

    IF v_is_private THEN
        v_visible := false; v_reason := 'private'; v_days_left := NULL;
    ELSIF NOT v_is_active THEN
        v_visible := false; v_reason := 'inactive'; v_days_left := NULL;
    ELSIF v_override_active THEN
        v_visible := true;  v_reason := NULL; v_days_left := NULL;
    ELSIF v_last_activity IS NULL
          AND v_created_at < NOW() - (p_inactivity_days || ' days')::interval THEN
        v_visible := false; v_reason := 'no_activity'; v_days_left := 0;
    ELSIF v_last_activity IS NOT NULL AND v_days_stale > p_inactivity_days THEN
        v_visible := false; v_reason := 'stale'; v_days_left := 0;
    ELSE
        v_visible := true;  v_reason := NULL;
        IF v_last_activity IS NOT NULL THEN
            v_days_left := p_inactivity_days - v_days_stale;
        ELSE
            v_days_left := p_inactivity_days
                           - (EXTRACT(EPOCH FROM (NOW() - v_created_at))::int / 86400);
        END IF;
        IF v_days_left < 0 THEN v_days_left := 0; END IF;
    END IF;

    RETURN QUERY SELECT
        v_visible,
        v_reason,
        v_days_stale,
        v_days_left,
        v_last_activity,
        v_override_until,
        p_inactivity_days,
        v_override_active;
END;
$function$;
REVOKE ALL ON FUNCTION public.get_home_group_visibility_status(uuid,integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_home_group_visibility_status(uuid,integer) TO authenticated, service_role;
CREATE OR REPLACE FUNCTION public.get_home_groups_facets()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public'
AS $function$
DECLARE v_facets jsonb;
BEGIN
    SELECT jsonb_build_object(
        'cities', COALESCE((
            SELECT jsonb_agg(jsonb_build_object('city', city, 'state', state, 'count', c))
              FROM (SELECT city, state, COUNT(*) AS c FROM commander_home_groups 
                     WHERE NOT is_private AND is_active AND profile_photo_url IS NOT NULL
                       AND last_activity_at > NOW() - INTERVAL '45 days'
                       AND city IS NOT NULL
                     GROUP BY city, state 
                     ORDER BY c DESC 
                     LIMIT 30) t
        ), '[]'::jsonb),
        'states', COALESCE((
            SELECT jsonb_agg(jsonb_build_object('state', state, 'count', c))
              FROM (SELECT state, COUNT(*) AS c FROM commander_home_groups 
                     WHERE NOT is_private AND is_active AND profile_photo_url IS NOT NULL
                       AND last_activity_at > NOW() - INTERVAL '45 days'
                       AND state IS NOT NULL
                     GROUP BY state
                     ORDER BY c DESC) t
        ), '[]'::jsonb),
        'game_types', COALESCE((
            SELECT jsonb_agg(jsonb_build_object('game_type', default_game_type, 'count', c))
              FROM (SELECT default_game_type, COUNT(*) AS c FROM commander_home_groups 
                     WHERE NOT is_private AND is_active AND profile_photo_url IS NOT NULL
                       AND last_activity_at > NOW() - INTERVAL '45 days'
                       AND default_game_type IS NOT NULL
                     GROUP BY default_game_type 
                     ORDER BY c DESC) t
        ), '[]'::jsonb),
        'stakes', COALESCE((
            SELECT jsonb_agg(jsonb_build_object('stakes', default_stakes, 'count', c))
              FROM (SELECT default_stakes, COUNT(*) AS c FROM commander_home_groups 
                     WHERE NOT is_private AND is_active AND profile_photo_url IS NOT NULL
                       AND last_activity_at > NOW() - INTERVAL '45 days'
                       AND default_stakes IS NOT NULL
                     GROUP BY default_stakes 
                     ORDER BY c DESC) t
        ), '[]'::jsonb),
        'tags', COALESCE((
            SELECT jsonb_agg(jsonb_build_object('tag', tag, 'count', c))
              FROM (SELECT unnest(tags) AS tag, COUNT(*) AS c 
                      FROM commander_home_groups 
                     WHERE NOT is_private AND is_active AND profile_photo_url IS NOT NULL
                       AND last_activity_at > NOW() - INTERVAL '45 days'
                       AND tags IS NOT NULL AND array_length(tags, 1) > 0
                     GROUP BY unnest(tags)
                     ORDER BY c DESC 
                     LIMIT 30) t
        ), '[]'::jsonb),
        'total_discoverable', (
            SELECT COUNT(*) FROM commander_home_groups 
             WHERE NOT is_private AND is_active AND profile_photo_url IS NOT NULL
               AND last_activity_at > NOW() - INTERVAL '45 days'
        )
    ) INTO v_facets;

    RETURN v_facets;
END; $function$;
REVOKE ALL ON FUNCTION public.get_home_groups_facets() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_home_groups_facets() TO anon, authenticated, service_role;
CREATE OR REPLACE FUNCTION public.get_host_dashboard(p_group_id uuid, p_caller_user_id uuid, p_inactivity_days integer DEFAULT 45)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
    v_group            RECORD;
    v_caller_role      text;
    v_is_visible       boolean;
    v_reason           text;
    v_days_stale       int;
    v_is_override      boolean;
    v_slug             text;

    v_stats            jsonb;
    v_upcoming         jsonb;
    v_recent_games     jsonb;
    v_pending          jsonb;
    v_recent_members   jsonb;
    v_recent_posts     jsonb;
    v_review_summary   jsonb;
BEGIN
    -- Auth guard
    IF auth.uid() IS NULL OR (auth.uid() <> p_caller_user_id) THEN
        RAISE EXCEPTION 'UNAUTHORIZED' 
              USING HINT = 'get_host_dashboard requires auth.uid() = p_caller_user_id';
    END IF;

    -- Load group
    SELECT * INTO v_group FROM commander_home_groups WHERE id = p_group_id;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'GROUP_NOT_FOUND';
    END IF;

    -- Authorization: owner or approved admin only
    IF v_group.owner_id = p_caller_user_id THEN
        v_caller_role := 'owner';
    ELSE
        SELECT role INTO v_caller_role
          FROM commander_home_members
         WHERE group_id = p_group_id
           AND user_id  = p_caller_user_id
           AND status   = 'approved'
           AND role IN ('admin','owner');
        IF NOT FOUND THEN
            RAISE EXCEPTION 'NOT_A_HOST' 
                  USING HINT = 'get_host_dashboard requires owner or admin role';
        END IF;
    END IF;

    -- Resolve slug for routing
    SELECT sp.slug INTO v_slug
      FROM social_pages sp
     WHERE sp.linked_entity_type = 'home_group'
       AND sp.linked_entity_id = v_group.id::text
     LIMIT 1;

    -- Compute visibility (same logic as get_home_group_visibility_status)
    v_is_override := (v_group.visibility_override_until IS NOT NULL 
                      AND v_group.visibility_override_until > NOW());
    v_days_stale  := CASE
                       WHEN v_group.last_activity_at IS NULL THEN NULL
                       ELSE GREATEST(0, EXTRACT(day FROM (NOW() - v_group.last_activity_at))::int)
                     END;
    v_is_visible  := CASE
                       WHEN NOT v_group.is_active THEN false
                       WHEN v_group.is_private THEN false  -- from public discovery POV
                       WHEN v_is_override THEN true
                       WHEN v_group.last_activity_at IS NULL THEN false
                       WHEN v_group.last_activity_at < NOW() - (p_inactivity_days || ' days')::interval THEN false
                       ELSE true
                     END;
    v_reason      := CASE
                       WHEN NOT v_group.is_active THEN 'inactive'
                       WHEN v_group.is_private THEN 'private'
                       WHEN v_is_override THEN 'override_active'
                       WHEN v_group.last_activity_at IS NULL THEN 'no_activity'
                       WHEN v_group.last_activity_at < NOW() - (p_inactivity_days || ' days')::interval THEN 'stale'
                       ELSE 'visible'
                     END;

    -- Stats
    SELECT jsonb_build_object(
        'total_members',      (SELECT COUNT(*) FROM commander_home_members 
                                WHERE group_id = p_group_id AND status = 'approved'),
        'pending_requests',   (SELECT COUNT(*) FROM commander_home_members 
                                WHERE group_id = p_group_id AND status = 'pending'),
        'banned_members',     (SELECT COUNT(*) FROM commander_home_members 
                                WHERE group_id = p_group_id AND status = 'banned'),
        'upcoming_games',     (SELECT COUNT(*) FROM commander_home_games 
                                WHERE group_id = p_group_id 
                                  AND status IN ('scheduled','confirmed')
                                  AND scheduled_date >= CURRENT_DATE),
        'completed_last_30d', (SELECT COUNT(*) FROM commander_home_games 
                                WHERE group_id = p_group_id 
                                  AND status = 'completed'
                                  AND scheduled_date >= CURRENT_DATE - 30),
        'total_games_hosted', COALESCE(v_group.games_hosted, 0)
    ) INTO v_stats;

    -- Upcoming games (next 10) with RSVP breakdown
    SELECT COALESCE(jsonb_agg(row_payload ORDER BY sort_key), '[]'::jsonb) INTO v_upcoming
      FROM (
        SELECT
            jsonb_build_object(
                'id', hg.id,
                'title', hg.title,
                'scheduled_date', hg.scheduled_date,
                'start_time', hg.start_time,
                'end_time', hg.end_time,
                'game_type', hg.game_type,
                'stakes', hg.stakes,
                'format', hg.format,
                'buyin_min', hg.buyin_min,
                'buyin_max', hg.buyin_max,
                'max_players', hg.max_players,
                'min_players', hg.min_players,
                'status', hg.status,
                'allow_guests', hg.allow_guests,
                'rsvp_yes', COALESCE(hg.rsvp_yes, 0),
                'rsvp_maybe', COALESCE(hg.rsvp_maybe, 0),
                'rsvp_no', COALESCE(hg.rsvp_no, 0),
                'waitlist_count', COALESCE(hg.waitlist_count, 0),
                'seats_available', GREATEST(0, COALESCE(hg.max_players, 9) - COALESCE(hg.rsvp_yes, 0))
            ) AS row_payload,
            (hg.scheduled_date::text || ' ' || COALESCE(hg.start_time::text, '00:00')) AS sort_key
          FROM commander_home_games hg
         WHERE hg.group_id = p_group_id
           AND hg.status IN ('scheduled','confirmed','draft')
           AND hg.scheduled_date >= CURRENT_DATE
         ORDER BY hg.scheduled_date, hg.start_time
         LIMIT 10
      ) x;

    -- Recent completed games (last 5)
    SELECT COALESCE(jsonb_agg(row_payload ORDER BY sort_key DESC), '[]'::jsonb) INTO v_recent_games
      FROM (
        SELECT
            jsonb_build_object(
                'id', hg.id,
                'title', hg.title,
                'scheduled_date', hg.scheduled_date,
                'status', hg.status,
                'format', hg.format,
                'rsvp_yes_final', COALESCE(hg.rsvp_yes, 0)
            ) AS row_payload,
            hg.scheduled_date AS sort_key
          FROM commander_home_games hg
         WHERE hg.group_id = p_group_id
           AND hg.status IN ('completed','cancelled')
         ORDER BY hg.scheduled_date DESC
         LIMIT 5
      ) x;

    -- Pending member requests (last 20)
    SELECT COALESCE(jsonb_agg(row_payload ORDER BY sort_key DESC), '[]'::jsonb) INTO v_pending
      FROM (
        SELECT
            jsonb_build_object(
                'member_id', m.id,
                'user_id', m.user_id,
                'username', COALESCE(p.display_name, p.username, 'Unknown'),
                'avatar_url', p.avatar_url,
                'requested_at', m.created_at,
                'invited_by', m.invited_by
            ) AS row_payload,
            m.created_at AS sort_key
          FROM commander_home_members m
          LEFT JOIN profiles p ON p.id = m.user_id
         WHERE m.group_id = p_group_id
           AND m.status = 'pending'
         ORDER BY m.created_at DESC
         LIMIT 20
      ) x;

    -- Recent joiners (last 5 approved)
    SELECT COALESCE(jsonb_agg(row_payload ORDER BY sort_key DESC), '[]'::jsonb) INTO v_recent_members
      FROM (
        SELECT
            jsonb_build_object(
                'user_id', m.user_id,
                'username', COALESCE(p.display_name, p.username, 'Unknown'),
                'avatar_url', p.avatar_url,
                'role', m.role,
                'joined_at', m.joined_at,
                'games_attended', COALESCE(m.games_attended, 0)
            ) AS row_payload,
            COALESCE(m.joined_at, m.created_at) AS sort_key
          FROM commander_home_members m
          LEFT JOIN profiles p ON p.id = m.user_id
         WHERE m.group_id = p_group_id
           AND m.status = 'approved'
           AND m.user_id <> v_group.owner_id
         ORDER BY COALESCE(m.joined_at, m.created_at) DESC
         LIMIT 5
      ) x;

    -- Recent posts (last 5)
    SELECT COALESCE(jsonb_agg(row_payload ORDER BY sort_key DESC), '[]'::jsonb) INTO v_recent_posts
      FROM (
        SELECT
            jsonb_build_object(
                'id', pst.id,
                'author_id', pst.author_id,
                'author_name', COALESCE(p.display_name, p.username),
                'content', LEFT(COALESCE(pst.content, ''), 280),
                'post_type', pst.post_type,
                'is_pinned', pst.is_pinned,
                'likes_count', COALESCE(pst.likes_count, 0),
                'comments_count', COALESCE(pst.comments_count, 0),
                'created_at', pst.created_at
            ) AS row_payload,
            pst.created_at AS sort_key
          FROM commander_home_posts pst
          LEFT JOIN profiles p ON p.id = pst.author_id
         WHERE pst.group_id = p_group_id
           AND COALESCE(pst.is_published, true) = true
         ORDER BY pst.created_at DESC
         LIMIT 5
      ) x;

    -- Review summary
    SELECT jsonb_build_object(
        'count',      COALESCE(COUNT(*), 0),
        'avg_rating', ROUND(COALESCE(AVG(r.rating)::numeric, 0), 2)
    ) INTO v_review_summary
      FROM commander_home_game_reviews r
      JOIN commander_home_games hg ON hg.id = r.game_id
     WHERE hg.group_id = p_group_id;

    -- Assemble final payload
    RETURN jsonb_build_object(
        'success', true,
        'caller_role', v_caller_role,
        'group', jsonb_build_object(
            'id', v_group.id,
            'slug', v_slug,
            'name', v_group.name,
            'tagline', v_group.tagline,
            'description', v_group.description,
            'profile_photo_url', v_group.profile_photo_url,
            'cover_photo_url', v_group.cover_photo_url,
            'city', v_group.city,
            'state', v_group.state,
            'is_private', v_group.is_private,
            'is_active', v_group.is_active,
            'default_game_type', v_group.default_game_type,
            'default_stakes', v_group.default_stakes,
            'typical_buyin_min', v_group.typical_buyin_min,
            'typical_buyin_max', v_group.typical_buyin_max,
            'max_players', v_group.max_players,
            'frequency', v_group.frequency,
            'typical_day', v_group.typical_day,
            'typical_time', v_group.typical_time,
            'club_code', v_group.club_code,
            'invite_code', v_group.invite_code,
            'created_at', v_group.created_at
        ),
        'visibility', jsonb_build_object(
            'is_visible', v_is_visible,
            'reason', v_reason,
            'days_stale', v_days_stale,
            'threshold_days', p_inactivity_days,
            'last_activity_at', v_group.last_activity_at,
            'visibility_override_until', v_group.visibility_override_until,
            'is_override_active', v_is_override,
            'can_revive', (v_reason = 'stale' OR v_reason = 'no_activity'),
            'warning_sent_at', v_group.inactivity_warning_sent_at,
            'hidden_notice_sent_at', v_group.inactivity_hidden_sent_at
        ),
        'stats', v_stats,
        'upcoming_games', v_upcoming,
        'recent_games', v_recent_games,
        'pending_requests', v_pending,
        'recent_members', v_recent_members,
        'recent_posts', v_recent_posts,
        'review_summary', v_review_summary
    );
END;
$function$;
REVOKE ALL ON FUNCTION public.get_host_dashboard(uuid,uuid,integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_host_dashboard(uuid,uuid,integer) TO service_role;
CREATE OR REPLACE FUNCTION public.get_poker_near_me_unified(p_lat numeric, p_lng numeric, p_radius_miles numeric DEFAULT 50, p_include_venues boolean DEFAULT true, p_include_home_games boolean DEFAULT true, p_state_filter text DEFAULT NULL::text, p_inactivity_days integer DEFAULT 45, p_limit integer DEFAULT 200)
 RETURNS TABLE(source text, entity_id text, name text, slug text, venue_type text, city text, state text, country text, address text, lat numeric, lng numeric, distance_miles numeric, photo_url text, is_verified boolean, trust_score numeric, stakes_cash text, games_offered text, poker_tables integer, has_tournaments boolean, accepts_home_games boolean, phone text, website text, is_private boolean, member_count integer, games_hosted integer, last_activity_at timestamp with time zone, tagline text)
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public', 'extensions'
AS $function$
DECLARE v_point geography; v_radius_m numeric;
BEGIN
    IF p_lat IS NULL OR p_lng IS NULL THEN RAISE EXCEPTION 'LAT_LNG_REQUIRED'; END IF;
    IF p_radius_miles <= 0 OR p_radius_miles > 500 THEN RAISE EXCEPTION 'INVALID_RADIUS'; END IF;
    v_point    := ST_SetSRID(ST_MakePoint(p_lng, p_lat), 4326)::geography;
    v_radius_m := p_radius_miles * 1609.344;

    RETURN QUERY
    SELECT * FROM (
      SELECT 'venue'::text AS src, pv.id::text AS eid, pv.name::text AS nm, pv.slug::text AS sg,
             COALESCE(pv.venue_type, 'poker_room')::text AS vt,
             pv.city::text AS cy, pv.state::text AS st, pv.country::text AS co, pv.address::text AS ad,
             COALESCE(pv.lat, pv.latitude)::numeric AS la, COALESCE(pv.lng, pv.longitude)::numeric AS lo,
             ROUND((ST_Distance(ST_SetSRID(ST_MakePoint(COALESCE(pv.lng, pv.longitude), COALESCE(pv.lat, pv.latitude)), 4326)::geography, v_point) / 1609.344)::numeric, 2) AS dm,
             COALESCE(pv.profile_photo_url, pv.cover_photo_url, pv.logo_url)::text AS ph,
             COALESCE(pv.is_claimed, false) AS iv, 
             pv.trust_score::numeric AS ts,
             array_to_string(pv.stakes_cash, ', ')::text AS sc,
             array_to_string(pv.games_offered, ', ')::text AS go,
             pv.poker_tables::integer AS pt,
             COALESCE(pv.has_tournaments, false) AS ht,
             COALESCE(pv.accepts_home_games, false) AS ahg,
             pv.phone::text AS phn, pv.website::text AS ws,
             NULL::boolean AS ipv, NULL::integer AS mc, NULL::integer AS gh,
             NULL::timestamptz AS laa, pv.tagline::text AS tgl
        FROM poker_venues pv
       WHERE p_include_venues = true
         AND COALESCE(pv.is_active, true) = true
         AND COALESCE(pv.is_suppressed, false) = false
         AND COALESCE(pv.lat, pv.latitude) IS NOT NULL
         AND COALESCE(pv.lng, pv.longitude) IS NOT NULL
         AND ST_DWithin(
             ST_SetSRID(ST_MakePoint(COALESCE(pv.lng, pv.longitude), COALESCE(pv.lat, pv.latitude)), 4326)::geography,
             v_point, v_radius_m)
         AND (p_state_filter IS NULL OR pv.state = p_state_filter)
      UNION ALL
      SELECT 'home_group'::text, grp.id::text, grp.name::text, sp.slug::text, 'home_game'::text,
             grp.city::text, grp.state::text, 'US'::text, NULL::text,
             area.point[1], area.point[2],
             ROUND((ST_Distance(ST_SetSRID(ST_MakePoint(area.point[2], area.point[1]),4326)::geography, v_point) / 1609.344)::numeric, 2),
             grp.profile_photo_url::text,
             (grp.profile_photo_url IS NOT NULL AND grp.last_activity_at > NOW() - INTERVAL '30 days'),
             NULL::numeric,
             grp.default_stakes::text, grp.default_game_type::text, NULL::integer,
             EXISTS (SELECT 1 FROM commander_home_games g 
                      WHERE g.group_id = grp.id AND g.format='tournament' 
                        AND g.scheduled_date >= CURRENT_DATE
                        AND g.status IN ('scheduled','confirmed')),
             NULL::boolean,
             NULL::text, NULL::text,
             grp.is_private, grp.member_count::integer, grp.games_hosted::integer,
             grp.last_activity_at, grp.tagline::text
        FROM commander_home_groups grp
        CROSS JOIN LATERAL (SELECT public.hg_general_area(grp.id) AS point OFFSET 0) area
        LEFT JOIN social_pages sp ON sp.linked_entity_type='home_group' AND sp.linked_entity_id = grp.id::text
       WHERE p_include_home_games = true
         AND grp.is_active = true
         AND NOT grp.is_private
         AND grp.profile_photo_url IS NOT NULL
         AND grp.last_activity_at > NOW() - (p_inactivity_days || ' days')::interval
         AND area.point IS NOT NULL
         AND ST_DWithin(ST_SetSRID(ST_MakePoint(area.point[2], area.point[1]),4326)::geography, v_point, v_radius_m)
         AND (p_state_filter IS NULL OR grp.state = p_state_filter)
    ) merged
    ORDER BY merged.dm
    LIMIT GREATEST(1, LEAST(p_limit, 500));
END;
$function$;
REVOKE ALL ON FUNCTION public.get_poker_near_me_unified(numeric,numeric,numeric,boolean,boolean,text,integer,integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_poker_near_me_unified(numeric,numeric,numeric,boolean,boolean,text,integer,integer) TO anon, authenticated, service_role;
CREATE OR REPLACE FUNCTION public.get_recommended_home_groups(p_caller_user_id uuid, p_limit integer DEFAULT 10)
 RETURNS TABLE(group_id uuid, name text, slug text, city text, state text, profile_photo_url text, member_count integer, friends_in_group bigint, recommendation_score numeric, reason text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
    v_user_city  text;
    v_user_state text;
BEGIN
    IF auth.role() IS DISTINCT FROM 'service_role' 
       AND (auth.uid() IS NULL OR auth.uid() IS DISTINCT FROM p_caller_user_id) THEN
        RAISE EXCEPTION 'UNAUTHORIZED';
    END IF;

    -- Qualify profiles.city / profiles.state to disambiguate from RETURN TABLE vars
    SELECT p.city, p.state INTO v_user_city, v_user_state
      FROM profiles p WHERE p.id = p_caller_user_id;

    RETURN QUERY
    WITH friend_groups AS (
      SELECT m.group_id, COUNT(DISTINCT m.user_id) AS friend_count
        FROM commander_home_members m
       WHERE m.user_id IN (
           SELECT DISTINCT CASE WHEN f.user_id = p_caller_user_id 
                                 THEN f.friend_id ELSE f.user_id END
             FROM friendships f
            WHERE (f.user_id = p_caller_user_id OR f.friend_id = p_caller_user_id)
              AND f.status = 'accepted'
       )
       AND m.status = 'approved'
       GROUP BY m.group_id
    ),
    scored AS (
      SELECT 
        g.id, g.name, sp.slug, g.city AS g_city, g.state AS g_state, 
        g.profile_photo_url,
        COALESCE(g.member_count, 0) AS member_count,
        COALESCE(fg.friend_count, 0) AS friends_in_group,
        (COALESCE(fg.friend_count, 0) * 30
         + CASE WHEN v_user_city IS NOT NULL AND g.city ILIKE v_user_city THEN 20 ELSE 0 END
         + CASE WHEN v_user_state IS NOT NULL AND g.state = v_user_state THEN 10 ELSE 0 END
         + LEAST(10, COALESCE(g.games_hosted, 0)) * 0.5
         + LEAST(5, COALESCE(g.view_count, 0) / 100.0)
        )::numeric AS score,
        CASE 
          WHEN COALESCE(fg.friend_count, 0) > 0 
            THEN fg.friend_count || ' friend' || 
                 CASE WHEN fg.friend_count > 1 THEN 's' ELSE '' END || ' in this group'
          WHEN v_user_city IS NOT NULL AND g.city ILIKE v_user_city 
            THEN 'In your city: ' || g.city
          WHEN v_user_state IS NOT NULL AND g.state = v_user_state 
            THEN 'In your state'
          ELSE 'Active home game'
        END AS reason
        FROM commander_home_groups g
        LEFT JOIN friend_groups fg ON fg.group_id = g.id
        LEFT JOIN social_pages sp 
               ON sp.linked_entity_type IN ('home_group','home_game') 
              AND sp.linked_entity_id = g.id::text
       WHERE g.is_active = true
         AND NOT g.is_private
         AND g.profile_photo_url IS NOT NULL
         AND g.last_activity_at > NOW() - INTERVAL '45 days'
         AND NOT EXISTS (SELECT 1 FROM commander_home_members m 
                          WHERE m.group_id = g.id AND m.user_id = p_caller_user_id)
         AND g.owner_id <> p_caller_user_id
    )
    SELECT s.id, s.name, s.slug, s.g_city, s.g_state, s.profile_photo_url,
           s.member_count, s.friends_in_group, s.score, s.reason
      FROM scored s
     ORDER BY s.score DESC
     LIMIT GREATEST(1, LEAST(p_limit, 50));
END;
$function$;
REVOKE ALL ON FUNCTION public.get_recommended_home_groups(uuid,integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_recommended_home_groups(uuid,integer) TO service_role;
CREATE OR REPLACE FUNCTION public.get_trending_home_groups(p_limit integer DEFAULT 12, p_near_lat numeric DEFAULT NULL::numeric, p_near_lng numeric DEFAULT NULL::numeric, p_radius_miles integer DEFAULT NULL::integer)
 RETURNS TABLE(group_id uuid, name text, city text, state text, profile_photo_url text, is_private boolean, member_count integer, recent_rsvps_30d bigint, trending_score numeric, distance_miles numeric, tags text[])
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public', 'extensions'
AS $function$
DECLARE
    v_point geography;
BEGIN
    IF p_near_lat IS NOT NULL AND p_near_lng IS NOT NULL THEN
        v_point := ST_SetSRID(ST_MakePoint(p_near_lng, p_near_lat), 4326)::geography;
    END IF;

    RETURN QUERY
    SELECT 
        mv.group_id, mv.name, mv.city, mv.state, mv.profile_photo_url, 
        mv.is_private, mv.member_count, mv.recent_rsvps_30d, mv.trending_score,
        CASE WHEN v_point IS NOT NULL AND mv.location_geog IS NOT NULL
             THEN ROUND((ST_Distance(mv.location_geog, v_point) / 1609.344)::numeric, 1)
             ELSE NULL END AS distance_miles,
        mv.tags
      FROM mv_home_groups_trending mv
     WHERE (v_point IS NULL OR p_radius_miles IS NULL OR mv.location_geog IS NULL
            OR ST_DWithin(mv.location_geog, v_point, p_radius_miles * 1609.344))
     ORDER BY mv.trending_score DESC
     LIMIT GREATEST(1, LEAST(p_limit, 50));
END;
$function$;
REVOKE ALL ON FUNCTION public.get_trending_home_groups(integer,numeric,numeric,integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_trending_home_groups(integer,numeric,numeric,integer) TO anon, authenticated, service_role;
CREATE OR REPLACE FUNCTION public.hg_board(p_group_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
DECLARE viewer uuid:=auth.uid(); member_ok boolean; listed boolean; events jsonb;
BEGIN
  IF viewer IS NULL THEN RAISE EXCEPTION 'AUTH_REQUIRED'; END IF;
  SELECT h.owner_id=viewer OR EXISTS(SELECT 1 FROM public.commander_home_members m WHERE
      m.group_id=h.id AND m.user_id=viewer AND m.status='approved'), NOT h.is_private
  INTO member_ok,listed FROM public.commander_home_groups h WHERE h.id=p_group_id AND h.is_active
    AND NOT EXISTS(SELECT 1 FROM public.commander_home_members m WHERE
      m.group_id=h.id AND m.user_id=viewer AND m.status IN ('banned','declined'));
  IF NOT FOUND THEN RETURN NULL; END IF;
  IF member_ok IS NOT TRUE AND NOT (listed IS TRUE AND EXISTS(
    SELECT 1 FROM public.social_pages s JOIN public.social_page_followers f ON f.page_id=s.id
    WHERE s.linked_entity_type='home_group' AND s.linked_entity_id=p_group_id::text
      AND s.is_public IS TRUE AND f.user_id=viewer AND f.status='approved'
  )) THEN RETURN NULL; END IF;
  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'id', g.id, 'title', g.title, 'date',g.scheduled_date, 'time',g.start_time,
    'host',g.host,'closed',g.closed,'capacity',g.max_players,'starts',g.starts,'arrivalMinutes',g.grace,
    'offerMinutes',coalesce((SELECT offer_minutes FROM public.hg_game_seat_rules WHERE game_id=g.id),10),
    'paused',coalesce((SELECT paused FROM public.hg_game_seat_rules WHERE game_id=g.id),false),
    'allocation',coalesce((SELECT allocation FROM public.hg_game_seat_rules WHERE game_id=g.id),'fifo'),
    'rolling',coalesce((SELECT rolling FROM public.hg_game_seat_rules WHERE game_id=g.id),false),
    'transfers',coalesce((SELECT transfers FROM public.hg_game_seat_rules WHERE game_id=g.id),true),
    'unassigned',CASE WHEN g.host AND g.format='cash' THEN (
      SELECT coalesce(jsonb_agg(jsonb_build_object('member',m.id,'name',public.fn_hg_caller_display_name(v.user_id),
        'here',v.checked_in_at IS NOT NULL) ORDER BY v.responded_at,m.id),'[]'::jsonb)
      FROM public.commander_home_rsvps v JOIN public.commander_home_members m ON m.group_id=p_group_id AND m.user_id=v.user_id
      WHERE v.game_id=g.id AND v.response='yes' AND m.status='approved' AND m.banned_at IS NULL
        AND NOT EXISTS(SELECT 1 FROM public.commander_home_seat_reservations r WHERE
          r.seat_event_id=g.id AND r.user_id=v.user_id AND NOT r.is_guest AND r.status IN ('reserved','seated'))) END,
    'roster',CASE WHEN g.host AND g.allow_guests AND g.guest_limit>0 AND g.format='cash' THEN (
      SELECT coalesce(jsonb_agg(jsonb_build_object('member',m.id,'name',coalesce(m.display_name,'Guest')) ORDER BY m.display_name,m.id),'[]'::jsonb)
      FROM public.commander_home_members m WHERE m.group_id=p_group_id AND m.status='approved'
        AND m.user_id IS NULL AND m.is_roster_only AND m.banned_at IS NULL
        AND NOT EXISTS(SELECT 1 FROM public.commander_home_seat_reservations s WHERE s.seat_event_id=g.id AND s.member_id=m.id AND s.status IN ('reserved','seated'))
    ) END,
    'exchange',CASE WHEN member_ok THEN (SELECT jsonb_build_object('id',z.id,'incoming',dst.user_id=viewer,
      'expires',z.created_at+interval '10 minutes','seat',CASE WHEN dst.user_id=viewer THEN z.old_seat ELSE z.new_seat END,
      'table',CASE WHEN dst.user_id=viewer THEN z.old_table ELSE z.new_table END)
      FROM public.hg_exchange z JOIN public.commander_home_seat_reservations src ON src.id=z.initiator
      JOIN public.commander_home_seat_reservations dst ON dst.id=z.recipient
      WHERE z.game_id=g.id AND viewer IN (src.user_id,dst.user_id) AND z.state='pending' AND z.created_at>now()-interval '10 minutes'
        AND src.status='reserved' AND dst.status='reserved' AND src.table_id=z.old_table AND dst.table_id=z.new_table
        AND src.seat_number=z.old_seat AND dst.seat_number=z.new_seat ORDER BY z.created_at DESC LIMIT 1) END,
    'nextNumber',coalesce(g.max_table,0)+1,
    'waiting',(SELECT count(*) FROM public.hg_seat_queue q WHERE q.game_id=g.id AND q.state='waiting'),
    'interested',(SELECT count(*) FROM public.hg_second_table x WHERE x.game_id=g.id),
    'interest',EXISTS(SELECT 1 FROM public.hg_second_table x WHERE x.game_id=g.id AND x.user_id=viewer),
    'response', (SELECT response FROM public.commander_home_rsvps v WHERE v.game_id=g.id AND v.user_id=viewer),
    'coming',(SELECT count(*) FROM public.commander_home_rsvps v WHERE v.game_id=g.id AND v.response='yes'),
    'myQueue',CASE WHEN member_ok THEN (SELECT jsonb_build_object(
      'state',q.state,'offer',q.offer_id,'until',q.offered_until,'seat',q.seat_number,
      'table',(SELECT table_number FROM public.commander_home_game_tables WHERE id=q.table_id),
      'ready',q.ready_at IS NOT NULL,'position',(SELECT count(*) FROM public.hg_seat_queue a WHERE a.game_id=g.id AND a.state='waiting'
                     AND (a.joined_at,a.id)<=(q.joined_at,q.id)))
      FROM public.hg_seat_queue q WHERE q.game_id=g.id AND q.user_id=viewer AND q.state IN ('waiting','offered','expired')) END,
    'queue',CASE WHEN g.host THEN (SELECT coalesce(jsonb_agg(jsonb_build_object(
      'id',q.id,'offer',q.offer_id,'ready',q.ready_at IS NOT NULL,'approved',q.approved_at IS NOT NULL,'joined',q.joined_at,
      'table',(SELECT table_number FROM public.commander_home_game_tables WHERE id=q.table_id),'name',public.fn_hg_caller_display_name(q.user_id),'state',q.state,'until',q.offered_until,
      'seat',q.seat_number) ORDER BY q.joined_at,q.id),'[]'::jsonb)
      FROM public.hg_seat_queue q WHERE q.game_id=g.id AND q.state IN ('waiting','offered')) END,
    'tables', (SELECT coalesce(jsonb_agg(jsonb_build_object(
      'number',t.table_number,'capacity',t.max_seats,'status',t.status,
      'layout',(SELECT layouts->(t.id::text) FROM public.hg_game_seat_rules WHERE game_id=g.id),
      'id',CASE WHEN member_ok THEN t.id END,'gameType',t.game_type,'stakes',t.stakes,
      'offers',(SELECT coalesce(jsonb_agg(q.seat_number),'[]'::jsonb) FROM public.hg_seat_queue q
         WHERE q.table_id=t.id AND q.state='offered'),
      'seats',(SELECT coalesce(jsonb_agg(jsonb_build_object(
        'seat',r.seat_number,'status',r.status,
        'name',CASE WHEN member_ok OR r.show_to_followers THEN
          CASE WHEN r.is_guest THEN 'Guest' ELSE public.fn_hg_caller_display_name(r.user_id) END END,
        'avatar',CASE WHEN member_ok AND NOT r.is_guest THEN
           (SELECT avatar_url FROM public.profiles WHERE id=r.user_id) END,
        'arrival',CASE WHEN member_ok THEN coalesce(r.arrival_at,v.checked_in_at) END,
        'late',CASE WHEN member_ok AND r.late_until>now() THEN r.late_until END,
        'expires',CASE WHEN (g.host OR r.user_id=viewer) AND g.grace IS NOT NULL AND r.status='reserved' AND
          coalesce(r.arrival_at,v.checked_in_at) IS NULL THEN greatest(r.late_until,greatest(g.starts,r.claimed_at)+make_interval(mins=>g.grace)) END,
        'onWay',CASE WHEN member_ok AND r.status='reserved' AND coalesce(r.arrival_at,v.checked_in_at) IS NULL THEN k.eta IS NOT NULL END,
        'away',CASE WHEN member_ok THEN k.away_since END,
        'ticket',CASE WHEN member_ok AND (g.host OR r.user_id=viewer) THEN jsonb_build_object(
           'eta',k.eta,'relief',k.relief,'access',k.access_request,'deadline',CASE WHEN r.status='reserved'
             AND coalesce(r.arrival_at,v.checked_in_at,r.late_until) IS NULL THEN k.confirm_by END,
           'confirmed',k.confirmed,'guestName',CASE WHEN g.host AND r.is_guest THEN r.guest_name END) END,
        'manage',CASE WHEN g.host THEN r.id END,'guest',r.is_guest,
        'friend',CASE WHEN member_ok AND NOT r.is_guest THEN EXISTS(SELECT 1 FROM public.friendships f WHERE f.status='accepted'
           AND ((f.user_id=viewer AND f.friend_id=r.user_id) OR (f.friend_id=viewer AND f.user_id=r.user_id))) END,
        'mine',CASE WHEN r.user_id=viewer AND NOT r.is_guest THEN r.id END,
        'shared',CASE WHEN r.user_id=viewer THEN r.show_to_followers END
      ) ORDER BY r.seat_number),'[]'::jsonb) FROM public.commander_home_seat_reservations r
       LEFT JOIN public.hg_ticket k ON k.reservation=r.id
       LEFT JOIN public.commander_home_rsvps v ON v.game_id=g.id AND v.user_id=r.user_id AND NOT r.is_guest
       WHERE r.table_id=t.id AND r.status IN ('reserved','seated'))
      ) ORDER BY t.table_number),'[]'::jsonb) FROM public.commander_home_game_tables t
      WHERE t.game_id=g.id AND t.status IN ('open_for_rsvp','running'))
    ) ORDER BY g.running DESC,g.scheduled_date,g.start_time,g.id),'[]'::jsonb) INTO events
    FROM (SELECT e.id,e.title,e.scheduled_date,e.start_time,e.max_players,e.allow_guests,e.guest_limit,e.format,
      (e.scheduled_date+e.start_time) AT TIME ZONE coalesce(nullif(e.timezone,''),
        (SELECT nullif(home.timezone,'') FROM public.commander_home_groups home WHERE home.id=e.group_id),
        'America/Chicago') AS starts,
      member_ok AND (e.host_id=viewer OR EXISTS(SELECT 1 FROM public.commander_home_groups h
       WHERE h.id=e.group_id AND h.owner_id=viewer)) AS host,
      e.rsvps_closed IS TRUE OR coalesce(e.rsvp_closes_at<=now(),false) AS closed,
      (SELECT max(table_number) FROM public.commander_home_game_tables t WHERE t.game_id=e.id) max_table,
      (SELECT arrival_minutes FROM public.hg_game_seat_rules h WHERE h.game_id=e.id) grace,
      EXISTS(
      SELECT 1 FROM public.commander_home_game_tables t WHERE t.game_id=e.id AND t.status='running'
    ) running FROM public.commander_home_games e WHERE e.group_id=p_group_id
      AND e.status IN ('scheduled','confirmed','in_progress')
      AND (e.scheduled_date>=current_date-1 OR e.status='in_progress' OR EXISTS(
        SELECT 1 FROM public.commander_home_game_tables t WHERE t.game_id=e.id AND t.status='running'))
      ORDER BY running DESC,e.scheduled_date,e.start_time,e.id LIMIT 20) g;
  RETURN jsonb_build_object('events',events,'canReserve',member_ok,'placement',(SELECT jsonb_build_object(
    'friends',near_friends,'accessible',accessible) FROM public.hg_seat_preferences WHERE group_id=p_group_id AND user_id=viewer),
    'preferred',(SELECT preferred FROM public.hg_seat_preferences WHERE group_id=p_group_id AND user_id=viewer));
END $function$;
REVOKE ALL ON FUNCTION public.hg_board(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.hg_board(uuid) TO authenticated, service_role;
CREATE OR REPLACE FUNCTION public.hg_lineup_action(p_game uuid, p_action text, p_input jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
DECLARE
 uid uuid:=auth.uid(); g record; host boolean; s record; q record; seat_no int;
 reply text; source uuid; dest uuid; deadline timestamptz; old_guc text; selected uuid; assigned int:=0;
BEGIN
 IF uid IS NULL THEN RAISE EXCEPTION 'AUTH_REQUIRED'; END IF;
 SELECT e.*,h.owner_id,coalesce(r.offer_minutes,10) mins,r.arrival_minutes
 INTO g FROM public.commander_home_games e JOIN public.commander_home_groups h ON e.group_id=h.id
 LEFT JOIN public.hg_game_seat_rules r ON r.game_id=e.id
 WHERE e.id=p_game AND h.is_active
 AND (e.status IN ('scheduled','confirmed','in_progress')
      OR (p_action='checkin' AND e.status='completed' AND e.scheduled_date>=current_date-2))
 AND (h.owner_id=uid OR EXISTS(SELECT 1 FROM public.commander_home_members m WHERE m.group_id=e.group_id
   AND m.user_id=uid AND m.status='approved'))
 AND NOT EXISTS(SELECT 1 FROM public.commander_home_members m WHERE m.group_id=e.group_id
   AND m.user_id=uid AND m.status IN ('banned','declined'))
 FOR UPDATE OF e;
 IF NOT FOUND THEN RAISE EXCEPTION 'GAME_UNAVAILABLE'; END IF;
 host:=smarter_private.hg_floor_host(p_game,uid);
 IF g.status='completed' AND NOT host THEN RAISE EXCEPTION 'GAME_UNAVAILABLE'; END IF;
 IF left(p_action,4)='cmd_' THEN RETURN smarter_private.hg_command(p_game,substr(p_action,5),p_input); END IF;
 IF p_action IN ('rules','move','release','remove','open','promote') AND NOT host THEN RAISE EXCEPTION 'HOST_ONLY'; END IF;
 IF p_action IN ('yes','maybe','no','wait','accept','decline') AND
    (g.rsvps_closed IS TRUE OR g.rsvp_closes_at<=clock_timestamp()) THEN RAISE EXCEPTION 'RSVPS_CLOSED'; END IF;

 IF p_action IN ('yes','maybe','no','wait') THEN
   IF p_action='wait' AND EXISTS(SELECT 1 FROM public.commander_home_seat_reservations
      WHERE seat_event_id=p_game AND user_id=uid AND NOT is_guest AND status IN ('reserved','seated'))
   THEN RAISE EXCEPTION 'ALREADY_SEATED'; END IF;
   IF p_action='wait' AND NOT EXISTS(SELECT 1 FROM public.commander_home_game_tables WHERE game_id=p_game AND status IN ('open_for_rsvp','running'))
   THEN RAISE EXCEPTION 'TABLE_NOT_OPEN'; END IF;
   SELECT response INTO reply FROM public.commander_home_rsvps WHERE game_id=p_game AND user_id=uid;
   IF p_action='wait' AND reply='yes' THEN
     INSERT INTO public.hg_seat_queue(game_id,user_id) VALUES(p_game,uid)
     ON CONFLICT(game_id,user_id) DO UPDATE SET state='waiting',joined_at=clock_timestamp(),offer_id=NULL,
        offered_until=NULL,table_id=NULL,seat_number=NULL WHERE hg_seat_queue.state NOT IN ('waiting','offered');
   ELSE
     reply:=CASE WHEN p_action='wait' THEN 'waitlist' ELSE p_action END;
     INSERT INTO public.commander_home_rsvps(game_id,user_id,response) VALUES(p_game,uid,reply)
       ON CONFLICT(game_id,user_id) DO UPDATE SET response=reply
       RETURNING response INTO reply;
   END IF;
   PERFORM public.hg_refresh_offers(p_game);
   RETURN jsonb_build_object('response',reply);
 ELSIF p_action IN ('accept','decline','leave','remove') THEN
   SELECT * INTO q FROM public.hg_seat_queue WHERE game_id=p_game AND state IN ('waiting','offered')
      AND CASE WHEN p_action='remove' THEN id=(p_input->>'queue')::uuid ELSE user_id=uid END FOR UPDATE;
   IF NOT FOUND THEN RAISE EXCEPTION 'OFFER_UNAVAILABLE'; END IF;
   IF p_action IN ('accept','decline') AND (q.state<>'offered' OR q.offer_id IS DISTINCT FROM (p_input->>'offer')::uuid)
   THEN RAISE EXCEPTION 'OFFER_UNAVAILABLE'; END IF;
   IF p_action='accept' THEN
     IF q.offered_until<=clock_timestamp() THEN
       PERFORM public.hg_refresh_offers(p_game);
       RETURN jsonb_build_object('expired',true);
     END IF;
     IF EXISTS(SELECT 1 FROM public.commander_home_game_tables WHERE id=q.table_id AND game_id=p_game AND status='running') THEN
       UPDATE public.hg_seat_queue SET ready_at=coalesce(ready_at,clock_timestamp()) WHERE id=q.id;
       RETURN jsonb_build_object('ok',true,'ready',true);
     END IF;
     UPDATE public.hg_seat_queue SET state='claiming' WHERE id=q.id;
     UPDATE public.commander_home_rsvps SET response='yes' WHERE game_id=p_game AND user_id=uid RETURNING response INTO reply;
     IF reply IS DISTINCT FROM 'yes' THEN RAISE EXCEPTION 'OFFER_UNAVAILABLE'; END IF;
     PERFORM public.rpc_hg_claim_seat(q.table_id,q.seat_number,false);
     UPDATE public.hg_seat_queue SET state='claimed' WHERE id=q.id;
   ELSE
     UPDATE public.hg_seat_queue SET state='declined' WHERE id=q.id;
     UPDATE public.commander_home_rsvps SET response='no' WHERE game_id=p_game AND user_id=q.user_id AND response='waitlist';
   END IF;
 ELSIF p_action IN ('draw_seats','seat_player') THEN
   IF NOT host THEN RAISE EXCEPTION 'HOST_ONLY'; END IF;
   IF g.format IS DISTINCT FROM 'cash' OR g.rsvps_closed OR g.rsvp_closes_at<=clock_timestamp()
     OR EXISTS(SELECT 1 FROM public.hg_game_seat_rules WHERE game_id=p_game AND allocation<>'fifo')
   THEN RAISE EXCEPTION 'RSVPS_CLOSED'; END IF;
   IF EXISTS(SELECT 1 FROM public.hg_seat_queue WHERE game_id=p_game AND state IN ('waiting','offered','claiming'))
   THEN RAISE EXCEPTION 'WAITING_FIRST'; END IF;
   FOR q IN
     SELECT v.user_id,m.id AS member,v.checked_in_at,coalesce(pref.accessible,false) accessible
       FROM public.commander_home_rsvps v JOIN public.commander_home_members m ON m.group_id=g.group_id AND m.user_id=v.user_id
       LEFT JOIN public.hg_seat_preferences pref ON pref.group_id=g.group_id AND pref.user_id=v.user_id
       WHERE v.game_id=p_game AND v.response='yes' AND m.status='approved' AND m.banned_at IS NULL
         AND (p_action='draw_seats' OR m.id=(p_input->>'member')::uuid)
         AND NOT EXISTS(SELECT 1 FROM public.commander_home_seat_reservations r
           WHERE r.seat_event_id=p_game AND r.user_id=v.user_id AND NOT r.is_guest AND r.status IN ('reserved','seated'))
       ORDER BY gen_random_uuid() FOR UPDATE OF v,m
   LOOP
     IF p_action='draw_seats' AND NOT coalesce((p_input->'members') @> to_jsonb(q.member),false)
     THEN RAISE EXCEPTION 'SEAT_CHANGED'; END IF;
     SELECT t.id,n,t.status INTO s FROM public.commander_home_game_tables t
       CROSS JOIN LATERAL generate_series(1,t.max_seats) n
       LEFT JOIN public.hg_game_seat_rules rule ON rule.game_id=t.game_id
       WHERE t.game_id=p_game AND (
         (p_action='draw_seats' AND t.status='open_for_rsvp')
         OR (p_action='seat_player' AND t.id=(p_input->>'table')::uuid AND n=(p_input->>'seat')::int
           AND t.status IN ('open_for_rsvp','running')))
       AND NOT EXISTS(SELECT 1 FROM public.commander_home_seat_reservations r WHERE r.table_id=t.id
         AND r.seat_number=n AND r.status IN ('reserved','seated'))
       AND NOT EXISTS(SELECT 1 FROM public.commander_home_seats physical WHERE physical.table_id=t.id
         AND physical.seat_number=n AND physical.status<>'empty')
       ORDER BY (q.accessible=coalesce((rule.layouts->(t.id::text)->'accessible') @> to_jsonb(n),false)) DESC,
         gen_random_uuid() LIMIT 1 FOR UPDATE OF t;
     IF NOT FOUND THEN RAISE EXCEPTION 'SEAT_CHANGED'; END IF;
     source:=gen_random_uuid();
     IF s.status='running' THEN
       INSERT INTO public.hg_ticket(reservation,admission) VALUES(source,pg_current_xact_id());
     END IF;
     INSERT INTO public.commander_home_seat_reservations(id,table_id,seat_number,user_id,member_id,
       is_guest,claimed_by_user_id,status,seated_at,arrival_at)
       VALUES(source,s.id,s.n,q.user_id,q.member,false,uid,
         CASE WHEN s.status='running' THEN 'seated' ELSE 'reserved' END,
         CASE WHEN s.status='running' THEN now() END,
         CASE WHEN s.status='running' THEN coalesce(q.checked_in_at,now()) ELSE q.checked_in_at END);
     IF s.status='running' THEN
       INSERT INTO public.commander_home_seats(game_id,table_id,seat_number,user_id,player_name,status,seated_at,reservation_id)
         VALUES(p_game,s.id,s.n,q.user_id,left(public.fn_hg_caller_display_name(q.user_id),120),'seated',now(),source);
     END IF;
     UPDATE public.commander_home_rsvps SET seat_number=s.n,
       checked_in_at=CASE WHEN s.status='running' THEN coalesce(checked_in_at,now()) ELSE checked_in_at END,
       checked_in_by=CASE WHEN s.status='running' AND checked_in_at IS NULL THEN uid ELSE checked_in_by END
       WHERE game_id=p_game AND user_id=q.user_id AND response='yes';
     assigned:=assigned+1;
   END LOOP;
   IF assigned=0 OR (p_action='draw_seats' AND assigned IS DISTINCT FROM jsonb_array_length(p_input->'members'))
   THEN RAISE EXCEPTION 'SEAT_CHANGED'; END IF;
 ELSIF p_action='layout' THEN
   IF NOT host THEN RAISE EXCEPTION 'HOST_ONLY'; END IF;
   SELECT t.id,t.max_seats INTO s FROM public.commander_home_game_tables t WHERE t.id=(p_input->>'table')::uuid
      AND t.game_id=p_game AND t.status IN ('running','open_for_rsvp') FOR UPDATE;
   IF NOT FOUND OR coalesce(p_input->>'shape','') NOT IN ('oval','round','rectangle')
     OR coalesce((p_input->>'rotation')::int,0) NOT IN (0,90,180,270)
     OR coalesce((p_input->>'dealer')::int,0) NOT BETWEEN 0 AND s.max_seats
     OR jsonb_typeof(p_input->'accessible') IS DISTINCT FROM 'array'
     OR jsonb_array_length(p_input->'accessible')>s.max_seats
     OR EXISTS(SELECT 1 FROM jsonb_array_elements(p_input->'accessible') v
          WHERE jsonb_typeof(v)<>'number' OR (v::text)::int NOT BETWEEN 1 AND s.max_seats)
   THEN RAISE EXCEPTION 'INVALID_LAYOUT'; END IF;
   INSERT INTO public.hg_game_seat_rules(game_id,layouts)
     VALUES(p_game,jsonb_build_object(s.id::text,jsonb_build_object('shape',p_input->>'shape',
        'rotation',coalesce((p_input->>'rotation')::int,0),'dealer',nullif((p_input->>'dealer')::int,0),'accessible',p_input->'accessible')))
     ON CONFLICT(game_id) DO UPDATE SET layouts=hg_game_seat_rules.layouts||excluded.layouts;
 ELSIF p_action='placement' THEN
   INSERT INTO public.hg_seat_preferences(group_id,user_id,near_friends,accessible)
     VALUES(g.group_id,uid,coalesce((p_input->>'friends')::boolean,false),coalesce((p_input->>'accessible')::boolean,false))
     ON CONFLICT(group_id,user_id) DO UPDATE SET near_friends=excluded.near_friends,accessible=excluded.accessible;
 ELSIF p_action='preferred' THEN
   INSERT INTO public.hg_seat_preferences(group_id,user_id,preferred)
     VALUES(g.group_id,uid,(p_input->>'seat')::integer)
     ON CONFLICT(group_id,user_id) DO UPDATE SET preferred=excluded.preferred;
 ELSIF p_action='interest' THEN
   IF p_input->>'enabled'='true' THEN
     INSERT INTO public.hg_second_table(game_id,user_id) VALUES(p_game,uid) ON CONFLICT DO NOTHING;
   ELSE DELETE FROM public.hg_second_table WHERE game_id=p_game AND user_id=uid; END IF;
 ELSIF p_action IN ('checkin','late','move','release') THEN
   source:=(p_input->>'reservation')::uuid;
   SELECT * INTO s FROM public.commander_home_seat_reservations WHERE id=source AND seat_event_id=p_game
     AND (status IN ('reserved','seated') OR (p_action='checkin' AND g.status='completed' AND status IN ('reserved','seated','completed')))
     AND (user_id=uid OR host) FOR UPDATE;
   IF NOT FOUND THEN RAISE EXCEPTION 'RESERVATION_INACTIVE'; END IF;
   IF p_action='move' THEN
     IF p_input ? 'from' AND ((p_input#>>'{from,table}')::uuid IS DISTINCT FROM s.table_id
        OR (p_input#>>'{from,seat}')::integer IS DISTINCT FROM s.seat_number) THEN RAISE EXCEPTION 'SEAT_CHANGED'; END IF;
     seat_no:=(p_input->>'seat')::integer;
     dest:=(p_input->>'table')::uuid;
     IF s.status='seated' THEN
       IF g.format IS DISTINCT FROM 'cash' OR NOT EXISTS(
          SELECT 1 FROM public.commander_home_game_tables t
          WHERE t.game_id=p_game AND t.id=dest AND t.status='running' AND seat_no BETWEEN 1 AND t.max_seats FOR UPDATE)
         OR EXISTS(SELECT 1 FROM public.commander_home_seats p
            WHERE p.table_id=dest AND p.seat_number=seat_no AND p.status<>'empty')
       THEN RAISE EXCEPTION 'SEAT_CHANGED'; END IF;
       UPDATE public.commander_home_seats SET table_id=dest, seat_number=seat_no WHERE game_id=p_game
         AND reservation_id=source AND table_id=s.table_id AND seat_number=s.seat_number AND status IN ('seated','away');
       IF NOT FOUND THEN RAISE EXCEPTION 'SEAT_CHANGED'; END IF;
       INSERT INTO public.hg_ticket(reservation,admission) VALUES(source,pg_current_xact_id())
         ON CONFLICT(reservation) DO UPDATE SET admission=excluded.admission;
     ELSIF NOT EXISTS(SELECT 1 FROM public.commander_home_game_tables t WHERE t.game_id=p_game AND t.id=dest
        AND t.status='open_for_rsvp' AND seat_no BETWEEN 1 AND t.max_seats) OR s.status<>'reserved'
     THEN RAISE EXCEPTION 'TABLE_NOT_OPEN'; END IF;
     UPDATE public.commander_home_seat_reservations SET table_id=dest,seat_number=seat_no WHERE id=source;
     IF NOT s.is_guest THEN UPDATE public.commander_home_rsvps SET seat_number=seat_no
       WHERE game_id=p_game AND user_id=s.user_id AND response='yes'; END IF;
   ELSIF p_action='release' THEN
     UPDATE public.commander_home_seat_reservations SET status='released',released_at=now() WHERE id=source;
     DELETE FROM public.commander_home_seats WHERE reservation_id=source;
     IF NOT s.is_guest THEN UPDATE public.commander_home_rsvps SET response='no',seat_number=NULL
       WHERE game_id=p_game AND user_id=s.user_id AND response='yes'; END IF;
   ELSIF p_action='late' THEN
     IF s.user_id IS DISTINCT FROM uid OR s.is_guest OR s.arrival_at IS NOT NULL OR s.status<>'reserved'
       OR s.late_until IS NOT NULL THEN RAISE EXCEPTION 'RESERVATION_INACTIVE'; END IF;
     deadline:=greatest(now(),(g.scheduled_date+g.start_time) AT TIME ZONE coalesce(nullif(g.timezone,''),
        (SELECT nullif(home.timezone,'') FROM public.commander_home_groups home WHERE home.id=g.group_id),
        'America/Chicago'));
     UPDATE public.commander_home_seat_reservations SET late_until=deadline+make_interval(mins=>coalesce(g.arrival_minutes,0)+15)
       WHERE id=source;
   ELSE
     IF s.is_guest OR s.user_id IS NULL THEN RAISE EXCEPTION 'RESERVATION_INACTIVE'; END IF;
     old_guc:=current_setting('app.hg_self_checkin_allowed',true);
     PERFORM set_config('app.hg_self_checkin_allowed','1',true);
     UPDATE public.commander_home_rsvps SET checked_in_at=now(),checked_in_by=uid
       WHERE game_id=p_game AND user_id=s.user_id AND response='yes' AND checked_in_at IS NULL;
     PERFORM set_config('app.hg_self_checkin_allowed',coalesce(old_guc,''),true);
     UPDATE public.commander_home_seat_reservations SET arrival_at=now(),late_until=NULL
       WHERE id=source AND arrival_at IS NULL;
   END IF;
 ELSIF p_action='rules' THEN
   INSERT INTO public.hg_game_seat_rules(game_id,offer_minutes,arrival_minutes,paused)
   VALUES(p_game,(p_input->>'minutes')::int,(p_input->>'arrival')::int,(p_input->>'paused')::boolean)
   ON CONFLICT(game_id) DO UPDATE SET offer_minutes=excluded.offer_minutes,
     arrival_minutes=excluded.arrival_minutes,paused=excluded.paused;
 ELSIF p_action='open' THEN
   seat_no:=(p_input->>'capacity')::int;
   IF (p_input->>'number')::int IS DISTINCT FROM (SELECT coalesce(max(table_number),0)+1
      FROM public.commander_home_game_tables WHERE game_id=p_game) THEN RAISE EXCEPTION 'TABLE_CHANGED'; END IF;
   IF (SELECT coalesce(sum(max_seats),0) FROM public.commander_home_game_tables
       WHERE game_id=p_game AND status IN ('open_for_rsvp','running'))+seat_no>100
   THEN RAISE EXCEPTION 'SEAT_LIMIT'; END IF;
   selected:=public.rpc_hg_create_table(p_game,g.game_type,g.stakes,g.format,g.buyin_min,g.buyin_max,seat_no,NULL);
   UPDATE public.commander_home_games SET max_players=greatest(max_players,
     (SELECT sum(max_seats) FROM public.commander_home_game_tables
       WHERE game_id=p_game AND status IN ('open_for_rsvp','running'))) WHERE id=p_game;
 ELSIF p_action='promote' THEN
   UPDATE public.hg_game_seat_rules SET paused=false WHERE game_id=p_game AND paused;
 ELSE RAISE EXCEPTION 'UNKNOWN_ACTION'; END IF;
 IF g.status IN ('scheduled','confirmed','in_progress') THEN
   PERFORM public.hg_refresh_offers(p_game);
 END IF;
 RETURN jsonb_build_object('ok',true,'assigned',assigned);
END $function$;
REVOKE ALL ON FUNCTION public.hg_lineup_action(uuid,text,jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.hg_lineup_action(uuid,text,jsonb) TO authenticated;
CREATE OR REPLACE FUNCTION public.hg_listing(p_group_id uuid, p_changes jsonb DEFAULT NULL::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
DECLARE
 caller uuid:=auth.uid(); g public.commander_home_groups%ROWTYPE; page public.social_pages%ROWTYPE;
 details jsonb; revision text; amenities text[]; wants_listing boolean; fresh boolean;
BEGIN
 IF caller IS NULL THEN RAISE EXCEPTION 'AUTH_REQUIRED'; END IF;
 SELECT * INTO g FROM public.commander_home_groups
  WHERE id=p_group_id AND owner_id=caller AND is_active IS TRUE FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'OWNER_REQUIRED'; END IF;
 SELECT * INTO STRICT page FROM public.social_pages
  WHERE linked_entity_type='home_group' AND linked_entity_id=g.id::text AND owner_id=caller FOR UPDATE;
 details:=coalesce(page.metadata->'home_listing','{}'::jsonb);
 revision:=coalesce(details->>'revision','initial');
 IF p_changes IS NOT NULL THEN
   IF p_changes->>'revision' IS DISTINCT FROM revision THEN RAISE EXCEPTION 'LISTING_CHANGED'; END IF;
   IF jsonb_typeof(p_changes->'listed') IS DISTINCT FROM 'boolean'
      OR jsonb_typeof(p_changes->'accepting') IS DISTINCT FROM 'boolean'
      OR jsonb_typeof(p_changes->'amenities') IS DISTINCT FROM 'array'
      OR length(p_changes::text)>1024 THEN RAISE EXCEPTION 'INVALID_LISTING'; END IF;
   wants_listing:=(p_changes->>'listed')::boolean;
   IF wants_listing AND g.is_private IS NOT FALSE THEN RAISE EXCEPTION 'PRIVATE_GROUP'; END IF;
   IF wants_listing AND NOT smarter_private.hg_host_verified(caller) THEN
     RAISE EXCEPTION 'HOST_VERIFICATION_REQUIRED' USING ERRCODE='P0001',
       HINT = 'Verify Your Phone Number Before Listing Your Home Game';
   END IF;
   amenities:=ARRAY(SELECT DISTINCT value FROM jsonb_array_elements_text(p_changes->'amenities') ORDER BY value);
   IF NOT amenities <@ ARRAY['parking','food','drinks','accessible','smoke_free','dealer','beginners','byob','pets','shuffler','tvs','social','competitive','experienced','dealer_choice','mixed','invite','pets_present','multiple_tvs','invite_only','casual']
   THEN RAISE EXCEPTION 'INVALID_AMENITY'; END IF;
   IF (amenities && ARRAY['invite','invite_only']) AND p_changes->'accepting'='true'::jsonb
   THEN RAISE EXCEPTION 'CONFLICTING_INVITE'; END IF;
   IF amenities @> ARRAY['invite','invite_only'] THEN RAISE EXCEPTION 'INVITE_MODE_CONFLICT'; END IF;
   details:=jsonb_build_object('revision',gen_random_uuid(),'paused',NOT wants_listing,
     'accepting',p_changes->'accepting','amenities',amenities,'confirmed_at',now());
   UPDATE public.social_pages SET is_public=wants_listing,updated_at=now(),
     metadata=coalesce(metadata,'{}'::jsonb)||jsonb_build_object('home_listing',details)
     WHERE id=page.id AND owner_id=caller RETURNING * INTO STRICT page;
 END IF;
 fresh:=coalesce(greatest(g.created_at,g.last_activity_at)>=now()-interval '45 days'
         OR g.visibility_override_until>now(),false);
 RETURN jsonb_build_object('revision',coalesce(details->>'revision','initial'),
   'listed',g.is_private IS FALSE AND page.is_public IS TRUE,'private',g.is_private IS NOT FALSE,
   'fresh',fresh,'verified',page.is_verified IS TRUE,'slug',page.slug,
   'accepting',coalesce(details->'accepting','false'::jsonb),
   'amenities',coalesce(details->'amenities','[]'::jsonb),'confirmedAt',details->'confirmed_at');
END $function$;
REVOKE ALL ON FUNCTION public.hg_listing(uuid,jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.hg_listing(uuid,jsonb) TO authenticated;
CREATE OR REPLACE FUNCTION public.hg_my_nights(p_compact boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
DECLARE viewer uuid:=auth.uid(); result jsonb;
BEGIN
 IF viewer IS NULL THEN RAISE EXCEPTION 'AUTH_REQUIRED'; END IF;
 WITH mine AS (
   SELECT e.id,e.group_id,e.title,coalesce(e.host_id,h.owner_id) AS host_id,e.scheduled_date,e.start_time,e.end_time,e.status,e.game_type,e.stakes,
     coalesce(nullif(e.timezone,''),nullif(h.timezone,''),'America/Chicago') timezone,
     h.name,h.club_code,v.response AS my_rsvp,v.is_confirmed AS my_confirmed,
     v.checked_in_at IS NOT NULL AS arrived,q.state AS queue,q.offered_until AS deadline,
     e.status='completed' AS past
   FROM public.commander_home_groups h JOIN public.commander_home_games e ON e.group_id=h.id
   LEFT JOIN public.commander_home_rsvps v ON v.game_id=e.id AND v.user_id=viewer
   LEFT JOIN public.hg_seat_queue q ON q.game_id=e.id AND q.user_id=viewer AND (q.state='waiting' OR (q.state='offered' AND q.offered_until>now()))
   WHERE h.is_active AND (h.owner_id=viewer OR EXISTS(SELECT 1 FROM public.commander_home_members m
     WHERE m.group_id=h.id AND m.user_id=viewer AND m.status='approved' AND m.banned_at IS NULL))
   AND NOT EXISTS(SELECT 1 FROM public.commander_home_members m WHERE m.group_id=h.id AND m.user_id=viewer
       AND (m.status IN ('declined','banned') OR m.banned_at IS NOT NULL))
   AND (e.status='in_progress' OR (e.status IN ('scheduled','confirmed') AND
     e.scheduled_date>=(now() AT TIME ZONE coalesce(nullif(e.timezone,''),nullif(h.timezone,''),'America/Chicago'))::date)
     OR (NOT p_compact AND e.status='completed' AND (v.response='yes' OR v.checked_in_at IS NOT NULL)))
   AND (NOT p_compact OR v.response='yes' OR q.state='offered')
 ), ranked AS (
   SELECT mine.*,row_number() OVER (PARTITION BY past ORDER BY coalesce(queue='offered',false) DESC,
     (status='in_progress') DESC,CASE WHEN past THEN scheduled_date END DESC,
     (scheduled_date+start_time) AT TIME ZONE timezone,id) AS pos FROM mine
 )
 SELECT coalesce(jsonb_agg(to_jsonb(g)||jsonb_build_object(
   'commander_home_groups',jsonb_build_object('name',g.name,'timezone',g.timezone),
   'coming',(SELECT count(*) FROM public.commander_home_rsvps v WHERE v.game_id=g.id AND v.response='yes'),
   'friends',CASE WHEN NOT g.past THEN (SELECT count(DISTINCT r.user_id)
     FROM public.commander_home_seat_reservations r JOIN public.commander_home_game_tables t ON t.id=r.table_id
     WHERE t.game_id=g.id AND t.status IN ('running','open_for_rsvp') AND r.status IN ('reserved','seated')
       AND NOT r.is_guest AND EXISTS(SELECT 1 FROM public.friendships f WHERE f.status='accepted'
           AND ((f.user_id=viewer AND f.friend_id=r.user_id) OR (f.friend_id=viewer AND f.user_id=r.user_id)))) END,
   'spot',(SELECT jsonb_build_object('table',t.table_number,'seat',r.seat_number,'status',r.status)
     FROM public.commander_home_seat_reservations r JOIN public.commander_home_game_tables t ON t.id=r.table_id
     WHERE t.game_id=g.id AND t.status IN ('running','open_for_rsvp') AND r.user_id=viewer
       AND NOT r.is_guest AND r.status IN ('reserved','seated') LIMIT 1),
   'playing',CASE WHEN NOT p_compact AND NOT g.past THEN (
     SELECT count(*) FROM public.commander_home_seat_reservations r JOIN public.commander_home_game_tables t ON t.id=r.table_id
       LEFT JOIN public.hg_ticket k ON k.reservation=r.id
     WHERE t.game_id=g.id AND t.status='running' AND r.status='seated' AND k.away_since IS NULL) END,
   'open',CASE WHEN NOT p_compact AND NOT g.past THEN (SELECT coalesce(sum(greatest(0,t.max_seats-
      (SELECT count(*) FROM public.commander_home_seat_reservations r WHERE r.table_id=t.id AND r.status IN ('reserved','seated'))-
      (SELECT count(*) FROM public.hg_seat_queue q WHERE q.table_id=t.id AND q.state='offered'))),0)
     FROM public.commander_home_game_tables t WHERE t.game_id=g.id AND t.status='open_for_rsvp') END
 ) ORDER BY g.past,g.pos),'[]'::jsonb) INTO result FROM ranked g WHERE g.pos<=CASE WHEN p_compact THEN 1 WHEN g.past THEN 20 ELSE 100 END;
 RETURN jsonb_build_object('events',result,'rooms',CASE WHEN NOT p_compact THEN (
   SELECT coalesce(jsonb_agg(jsonb_build_object('id',h.id,'name',h.name,'code',CASE WHEN h.owner_id=viewer OR m.status='approved' THEN h.club_code END,
       'pending',CASE WHEN h.owner_id=viewer THEN false ELSE m.status='pending' END) ORDER BY h.name,h.id),'[]'::jsonb)
   FROM public.commander_home_groups h LEFT JOIN public.commander_home_members m ON m.group_id=h.id AND m.user_id=viewer
   WHERE h.is_active AND m.banned_at IS NULL AND coalesce(m.status,'') NOT IN ('banned','declined')
     AND (h.owner_id=viewer OR m.status IN ('approved','pending'))
 ) END,
 -- Invitations addressed to the viewer and still open (2026-12-17). Every
 -- branch filters on the viewer's own id, so another user's invitation can
 -- never appear. Seat offers and swap requests are answered through
 -- hg_lineup_action ('accept'/'decline', 'cmd_accept_swap'/'cmd_decline_swap').
 'invitations',CASE WHEN NOT p_compact THEN (SELECT coalesce(jsonb_agg(i ORDER BY i->>'until',i->>'id'),'[]'::jsonb) FROM (
   SELECT jsonb_build_object('kind','seat_offer','id',q.offer_id,'game',e.id,'group',h.id,'name',h.name,'title',e.title,
       'date',e.scheduled_date,'time',e.start_time,'zone',coalesce(nullif(e.timezone,''),nullif(h.timezone,''),'America/Chicago'),
       'table',t.table_number,'seat',q.seat_number,'until',q.offered_until) i
     FROM public.hg_seat_queue q JOIN public.commander_home_games e ON e.id=q.game_id
     JOIN public.commander_home_groups h ON h.id=e.group_id
     LEFT JOIN public.commander_home_game_tables t ON t.id=q.table_id
    WHERE q.user_id=viewer AND q.state='offered' AND q.offer_id IS NOT NULL AND q.offered_until>now()
      AND h.is_active AND e.status IN ('scheduled','confirmed','in_progress')
      AND (h.owner_id=viewer OR EXISTS(SELECT 1 FROM public.commander_home_members m WHERE m.group_id=h.id
        AND m.user_id=viewer AND m.status='approved' AND m.banned_at IS NULL))
   UNION ALL
   SELECT jsonb_build_object('kind','seat_swap','id',x.id,'game',e.id,'group',h.id,'name',h.name,'title',e.title,
       'date',e.scheduled_date,'time',e.start_time,'zone',coalesce(nullif(e.timezone,''),nullif(h.timezone,''),'America/Chicago'),
       'table',t.table_number,'seat',x.old_seat,'until',x.created_at+interval '10 minutes')
     FROM public.hg_exchange x JOIN public.commander_home_seat_reservations r ON r.id=x.recipient
     JOIN public.commander_home_games e ON e.id=x.game_id JOIN public.commander_home_groups h ON h.id=e.group_id
     LEFT JOIN public.commander_home_game_tables t ON t.id=x.old_table
    WHERE r.user_id=viewer AND r.status='reserved' AND NOT r.is_guest AND x.state='pending'
      AND x.created_at>now()-interval '10 minutes'
      AND h.is_active AND e.status IN ('scheduled','confirmed','in_progress')
      AND (h.owner_id=viewer OR EXISTS(SELECT 1 FROM public.commander_home_members m WHERE m.group_id=h.id
        AND m.user_id=viewer AND m.status='approved' AND m.banned_at IS NULL))
   UNION ALL
   -- One-time invitations carry no addressee today. Read as jsonb so an
   -- addressee column ('invitee') added by the trust lane is honoured without
   -- this function changing; until then this branch returns nothing.
   SELECT jsonb_build_object('kind','one_time','id',v.id,'group',h.id,'name',h.name,'until',v.expires_at)
     FROM public.hg_invitations v JOIN public.commander_home_groups h ON h.id=v.group_id
    WHERE (to_jsonb(v)->>'invitee')=viewer::text AND NOT v.revoked AND NOT v.redeemed AND v.expires_at>now() AND h.is_active
      AND NOT EXISTS(SELECT 1 FROM public.commander_home_members m WHERE m.group_id=h.id AND m.user_id=viewer
        AND (m.status IN ('approved','declined','banned') OR m.banned_at IS NOT NULL))
 ) z(i)) END);
END $function$;
REVOKE ALL ON FUNCTION public.hg_my_nights(boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.hg_my_nights(boolean) TO authenticated;
CREATE OR REPLACE FUNCTION public.hg_night_directory(p_groups uuid[])
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
DECLARE viewer uuid:=auth.uid(); result jsonb;
BEGIN
 IF viewer IS NULL OR cardinality(p_groups)>100 THEN RAISE EXCEPTION 'INVALID_REQUEST'; END IF;
 SELECT coalesce(jsonb_object_agg(g.id,jsonb_build_object(
   'host_verified',smarter_private.hg_host_verified(g.owner_id),
   'member',g.owner_id=viewer OR EXISTS(SELECT 1 FROM public.commander_home_members m
      WHERE m.group_id=g.id AND m.user_id=viewer AND m.status='approved'),
   'live',EXISTS(SELECT 1 FROM public.commander_home_games e WHERE e.group_id=g.id AND e.status='in_progress'),
   'friends',(SELECT count(DISTINCT r.user_id)
     FROM public.commander_home_games e JOIN public.commander_home_game_tables t ON t.game_id=e.id
     JOIN public.commander_home_seat_reservations r ON r.table_id=t.id
     WHERE e.group_id=g.id AND e.status IN ('scheduled','confirmed','in_progress')
       AND (e.status='in_progress' OR e.scheduled_date>=(now() AT TIME ZONE coalesce(nullif(e.timezone,''),nullif(g.timezone,''),'America/Chicago'))::date)
       AND t.status IN ('running','open_for_rsvp') AND r.status IN ('reserved','seated') AND NOT r.is_guest
       AND (g.owner_id=viewer OR EXISTS(SELECT 1 FROM public.commander_home_members m WHERE m.group_id=g.id
         AND m.user_id=viewer AND m.status='approved') OR (r.show_to_followers AND EXISTS(
           SELECT 1 FROM public.social_pages s JOIN public.social_page_followers f ON f.page_id=s.id
           WHERE s.linked_entity_type='home_group' AND s.linked_entity_id=g.id::text AND s.is_public
             AND f.user_id=viewer AND f.status='approved')))
       AND EXISTS(SELECT 1 FROM public.friendships f WHERE f.status='accepted'
         AND ((f.user_id=viewer AND f.friend_id=r.user_id) OR (f.friend_id=viewer AND f.user_id=r.user_id))))
  )), '{}'::jsonb) INTO result
 FROM public.commander_home_groups g WHERE g.id=ANY(p_groups) AND g.is_active AND NOT g.is_private
 AND (greatest(g.last_activity_at,g.created_at)>=now()-interval '45 days' OR g.visibility_override_until>now())
 AND NOT EXISTS(SELECT 1 FROM public.social_pages s WHERE s.linked_entity_type='home_group'
    AND s.linked_entity_id=g.id::text AND s.is_public IS NOT TRUE)
 AND NOT EXISTS(SELECT 1 FROM public.commander_home_members m WHERE m.group_id=g.id AND m.user_id=viewer AND m.status IN ('declined','banned'));
 RETURN result;
END $function$;
REVOKE ALL ON FUNCTION public.hg_night_directory(uuid[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.hg_night_directory(uuid[]) TO authenticated, service_role;
CREATE OR REPLACE FUNCTION public.hg_plan_ops()
 RETURNS jsonb
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
 SELECT jsonb_build_object('games',(SELECT count(*) FROM public.commander_home_groups WHERE is_active AND NOT smarter_private.hg_is_fixture_group(id)),
   'hosts',(SELECT count(DISTINCT owner_id) FROM public.commander_home_groups WHERE is_active AND NOT smarter_private.hg_is_fixture_group(id)),
   'memberships',(SELECT count(*) FROM public.commander_home_members WHERE status='approved' AND NOT smarter_private.hg_is_fixture_group(group_id)),
   'pending',(SELECT count(*) FROM public.commander_home_members WHERE status='pending' AND NOT smarter_private.hg_is_fixture_group(group_id)),
   'reservations',(SELECT count(*) FROM public.commander_home_seat_reservations WHERE status='reserved'),
   'live',(SELECT count(*) FROM public.commander_home_games WHERE status='in_progress'),
   'today',(SELECT count(*) FROM public.commander_home_games e JOIN public.commander_home_groups g ON g.id=e.group_id
     WHERE e.scheduled_date=(now() AT TIME ZONE coalesce(nullif(e.timezone,''),g.timezone))::date AND e.status<>'cancelled'),
   'inactive',(SELECT count(*) FROM public.commander_home_groups WHERE is_active AND greatest(created_at,last_activity_at)<now()-interval '45 days'),
   'invites',(SELECT count(*) FROM public.hg_invitations WHERE created_at>=now()-interval '30 days'),
   'accepted',(SELECT count(*) FROM public.hg_invitations WHERE created_at>=now()-interval '30 days' AND redeemed),
   'reports',(SELECT count(*) FROM public.commander_home_content_reports WHERE status='pending'))
$function$;
REVOKE ALL ON FUNCTION public.hg_plan_ops() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.hg_plan_ops() TO service_role;
CREATE OR REPLACE FUNCTION public.hg_set_group_active(p_group uuid, p_active boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  caller uuid := auth.uid();
  staff boolean := coalesce(auth.role(), '') = 'service_role';
  cur public.commander_home_groups;
BEGIN
  IF NOT staff AND caller IS NULL THEN
    RAISE EXCEPTION 'AUTH_REQUIRED' USING ERRCODE = 'P0001', HINT = 'Sign In To Manage This Home Game';
  END IF;
  IF p_group IS NULL OR p_active IS NULL THEN
    RAISE EXCEPTION 'INVALID_REQUEST' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO cur FROM public.commander_home_groups WHERE id = p_group FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'GROUP_NOT_FOUND' USING ERRCODE = 'P0001', HINT = 'Home Game Group Not Found';
  END IF;
  IF NOT staff AND cur.owner_id IS DISTINCT FROM caller THEN
    RAISE EXCEPTION 'OWNER_REQUIRED' USING ERRCODE = 'P0001', HINT = 'Only The Owner Can Archive Or Reactivate This Home Game';
  END IF;
  IF cur.is_active IS NOT DISTINCT FROM p_active THEN
    RETURN jsonb_build_object('id', cur.id, 'is_active', cur.is_active, 'changed', false);
  END IF;
  UPDATE public.commander_home_groups
     SET is_active = p_active,
         last_activity_at = CASE WHEN p_active THEN now() ELSE last_activity_at END,
         updated_at = now()
   WHERE id = p_group;
  INSERT INTO public.commander_home_audit_log(group_id, actor_id, target_type, target_id, action, metadata)
  VALUES (p_group, caller, 'group', p_group,
          CASE WHEN p_active THEN 'group.reactivated' ELSE 'group.archived' END,
          jsonb_build_object('is_active', p_active));
  RETURN jsonb_build_object('id', cur.id, 'is_active', p_active, 'changed', true);
END
$function$;
REVOKE ALL ON FUNCTION public.hg_set_group_active(uuid,boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.hg_set_group_active(uuid,boolean) TO authenticated, service_role;
CREATE OR REPLACE FUNCTION public.revive_home_group(p_group_id uuid, p_caller_user_id uuid)
 RETURNS timestamp with time zone
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE g_owner_id uuid; g_is_active boolean; new_ts timestamptz;
BEGIN
    IF auth.role() IS DISTINCT FROM 'service_role'
       AND (auth.uid() IS NULL OR auth.uid() IS DISTINCT FROM p_caller_user_id) THEN
        RAISE EXCEPTION 'revive_home_group: caller identity mismatch' USING ERRCODE = '42501';
    END IF;
    IF p_group_id IS NULL OR p_caller_user_id IS NULL THEN
        RAISE EXCEPTION 'revive_home_group: both p_group_id and p_caller_user_id are required'
          USING ERRCODE = '22004';
    END IF;
    SELECT owner_id, is_active INTO g_owner_id, g_is_active
      FROM commander_home_groups WHERE id = p_group_id;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'revive_home_group: home group % not found', p_group_id USING ERRCODE = 'P0002';
    END IF;
    IF NOT g_is_active THEN
        RAISE EXCEPTION 'revive_home_group: group is deactivated and cannot be revived by host' USING ERRCODE = '22023';
    END IF;
    IF p_caller_user_id <> g_owner_id
       AND NOT EXISTS (SELECT 1 FROM commander_home_members m
                        WHERE m.group_id = p_group_id AND m.user_id = p_caller_user_id
                          AND m.status = 'approved' AND m.role = 'admin') THEN
        RAISE EXCEPTION 'revive_home_group: caller is not authorized for this group' USING ERRCODE = '42501';
    END IF;
    UPDATE commander_home_groups
       SET last_activity_at = NOW(), updated_at = NOW()
     WHERE id = p_group_id
     RETURNING last_activity_at INTO new_ts;

    -- ★ NEW: audit log
    INSERT INTO public.commander_home_audit_log
      (group_id, actor_id, target_type, target_id, action, metadata)
    VALUES (p_group_id, p_caller_user_id, 'group', p_group_id, 'revived',
            jsonb_build_object('new_last_activity_at', new_ts));

    RETURN new_ts;
END;
$function$;
REVOKE ALL ON FUNCTION public.revive_home_group(uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.revive_home_group(uuid,uuid) TO service_role;
CREATE OR REPLACE FUNCTION public.rpc_hg_list_public_tournaments(p_group_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
DECLARE
  v_result jsonb;
BEGIN
  -- Group must exist and be active
  IF NOT EXISTS (
    SELECT 1 FROM commander_home_groups
    WHERE id = p_group_id AND is_active = true
      AND (owner_id=auth.uid() OR NOT EXISTS (SELECT 1 FROM commander_home_members denied WHERE denied.group_id=p_group_id AND denied.user_id=auth.uid() AND denied.status IN ('banned','removed')))
      AND (is_private IS FALSE OR owner_id=auth.uid() OR EXISTS (SELECT 1 FROM commander_home_members allowed WHERE allowed.group_id=p_group_id AND allowed.user_id=auth.uid() AND allowed.status='approved'))
  ) THEN
    RETURN '[]'::jsonb;
  END IF;

  SELECT COALESCE(jsonb_agg(sub.j ORDER BY sub.scheduled_date, sub.start_time), '[]'::jsonb) INTO v_result
  FROM (
    SELECT
      jsonb_build_object(
        'id', g.id,
        'name', g.title,
        'description', g.description,
        'buy_in', g.buyin_min,
        'starting_stack', g.starting_stack,
        'structure', g.structure,
        'scheduled_date', g.scheduled_date,
        'start_time', g.start_time,
        'entries_cap', g.max_players,
        'rsvp_yes', g.rsvp_yes,
        'address', NULL::text,
        'neighborhood', g.neighborhood,
        'scheduled_at_iso',
          (g.scheduled_date::text || 'T' || to_char(g.start_time, 'HH24:MI:SS'))
      ) AS j,
      g.scheduled_date,
      g.start_time
    FROM commander_home_games g
    WHERE g.group_id = p_group_id
      AND g.format = 'tournament'
      AND g.status IN ('scheduled','confirmed','in_progress')
      AND (g.status='in_progress' OR g.scheduled_date >= (now() AT TIME ZONE coalesce(nullif(g.timezone,''),(SELECT nullif(home.timezone,'') FROM public.commander_home_groups home WHERE home.id=g.group_id),'America/Chicago'))::date)
  ) sub;

  RETURN v_result;
END;
$function$;
REVOKE ALL ON FUNCTION public.rpc_hg_list_public_tournaments(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rpc_hg_list_public_tournaments(uuid) TO authenticated, service_role;
CREATE OR REPLACE FUNCTION public.search_home_groups(p_search_text text DEFAULT NULL::text, p_city text DEFAULT NULL::text, p_state text DEFAULT NULL::text, p_game_type text DEFAULT NULL::text, p_stakes text DEFAULT NULL::text, p_lat double precision DEFAULT NULL::double precision, p_lng double precision DEFAULT NULL::double precision, p_radius_miles numeric DEFAULT NULL::numeric, p_exclude_joined boolean DEFAULT true, p_viewer_user_id uuid DEFAULT NULL::uuid, p_limit integer DEFAULT 50, p_inactivity_days integer DEFAULT 45)
 RETURNS TABLE(group_id uuid, slug text, name text, tagline text, profile_photo_url text, city text, state text, default_game_type text, default_stakes text, typical_buyin_min integer, typical_buyin_max integer, max_players integer, frequency text, member_count integer, last_activity_at timestamp with time zone, distance_miles numeric)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
    -- Phase 40: prevent viewer_id impersonation / membership enumeration
    IF p_viewer_user_id IS NOT NULL THEN
      IF COALESCE(auth.role(), '') <> 'service_role' THEN
        IF auth.uid() IS NULL OR auth.uid() <> p_viewer_user_id THEN
          RAISE EXCEPTION 'VIEWER_ID_MISMATCH'
                USING ERRCODE = '42501',
                      HINT = 'p_viewer_user_id must equal auth.uid() or be null';
        END IF;
      END IF;
    END IF;

    p_limit := LEAST(COALESCE(p_limit, 50), 100);

    RETURN QUERY
    WITH base AS (
        SELECT g.*,
               sp.slug,
               CASE
                 WHEN p_lat IS NULL OR p_lng IS NULL
                      OR g.latitude IS NULL OR g.longitude IS NULL
                 THEN NULL::numeric
                 ELSE ROUND((
                    3959 * acos(
                        LEAST(1,
                            cos(radians(p_lat)) * cos(radians(g.latitude)) *
                            cos(radians(g.longitude) - radians(p_lng)) +
                            sin(radians(p_lat)) * sin(radians(g.latitude))
                        )
                    )
                 )::numeric, 1)
               END AS dist
          FROM commander_home_groups g
          LEFT JOIN social_pages sp
            ON sp.linked_entity_type = 'home_group'
           AND sp.linked_entity_id = g.id::text
         WHERE g.is_private = false
           AND g.is_active  = true
           AND (
               (g.visibility_override_until IS NOT NULL AND g.visibility_override_until > NOW())
            OR (g.last_activity_at IS NOT NULL
                AND g.last_activity_at >= NOW() - (p_inactivity_days || ' days')::interval)
           )
    )
    SELECT
        b.id, b.slug::text, b.name::text, b.tagline::text,
        b.profile_photo_url::text,
        b.city::text, b.state::text,
        b.default_game_type::text, b.default_stakes::text,
        b.typical_buyin_min, b.typical_buyin_max, b.max_players,
        b.frequency::text, b.member_count, b.last_activity_at,
        b.dist
      FROM base b
     WHERE (p_search_text IS NULL
            OR b.name        ILIKE '%' || p_search_text || '%'
            OR b.tagline     ILIKE '%' || p_search_text || '%'
            OR b.description ILIKE '%' || p_search_text || '%'
            OR b.city        ILIKE '%' || p_search_text || '%')
       AND (p_city      IS NULL OR b.city ILIKE p_city)
       AND (p_state     IS NULL OR UPPER(b.state) = UPPER(p_state))
       AND (p_game_type IS NULL OR b.default_game_type ILIKE p_game_type)
       AND (p_stakes    IS NULL OR b.default_stakes ILIKE '%' || p_stakes || '%')
       AND (p_radius_miles IS NULL OR b.dist IS NULL OR b.dist <= p_radius_miles)
       AND (
           p_exclude_joined = false
           OR p_viewer_user_id IS NULL
           OR NOT EXISTS (
               SELECT 1 FROM commander_home_members m
                WHERE m.group_id = b.id
                  AND m.user_id = p_viewer_user_id
                  AND m.status IN ('approved','pending')
           )
           AND b.owner_id <> p_viewer_user_id
       )
     ORDER BY
        CASE WHEN p_lat IS NULL THEN 1 ELSE 0 END,
        b.dist NULLS LAST,
        b.last_activity_at DESC NULLS LAST
     LIMIT p_limit;
END;
$function$;
REVOKE ALL ON FUNCTION public.search_home_groups(text,text,text,text,text,double precision,double precision,numeric,boolean,uuid,integer,integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.search_home_groups(text,text,text,text,text,double precision,double precision,numeric,boolean,uuid,integer,integer) TO service_role;
CREATE OR REPLACE FUNCTION public.search_home_groups_v2(p_search_text text DEFAULT NULL::text, p_city text DEFAULT NULL::text, p_state text DEFAULT NULL::text, p_game_type text DEFAULT NULL::text, p_stakes text DEFAULT NULL::text, p_tags text[] DEFAULT NULL::text[], p_lat numeric DEFAULT NULL::numeric, p_lng numeric DEFAULT NULL::numeric, p_radius_miles integer DEFAULT NULL::integer, p_exclude_joined boolean DEFAULT false, p_viewer_user_id uuid DEFAULT NULL::uuid, p_limit integer DEFAULT 50, p_inactivity_days integer DEFAULT 45)
 RETURNS TABLE(group_id uuid, name text, slug text, tagline text, description text, city text, state text, profile_photo_url text, cover_photo_url text, is_private boolean, member_count integer, games_hosted integer, distance_miles numeric, tags text[], relevance_score real, recent_rsvps_30d bigint)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
    v_point   geography;
    v_tsquery tsquery;
BEGIN
    -- Phase 40: if a viewer_user_id is passed, verify it matches the caller.
    -- Prevents membership-enumeration via (exclude_joined=true vs false) diffing.
    -- Anonymous callers (auth.uid() IS NULL) may not supply p_viewer_user_id.
    IF p_viewer_user_id IS NOT NULL THEN
      IF COALESCE(auth.role(), '') <> 'service_role' THEN
        IF auth.uid() IS NULL OR auth.uid() <> p_viewer_user_id THEN
          RAISE EXCEPTION 'VIEWER_ID_MISMATCH'
                USING ERRCODE = '42501',
                      HINT = 'p_viewer_user_id must equal auth.uid() or be null';
        END IF;
      END IF;
    END IF;

    IF p_lat IS NOT NULL AND p_lng IS NOT NULL THEN
        v_point := ST_SetSRID(ST_MakePoint(p_lng, p_lat), 4326)::geography;
    END IF;

    IF p_search_text IS NOT NULL AND length(trim(p_search_text)) > 0 THEN
        v_tsquery := plainto_tsquery('english', p_search_text);
    END IF;

    RETURN QUERY
    SELECT
        g.id, g.name,
        sp.slug,
        g.tagline, g.description,
        g.city, g.state, g.profile_photo_url, g.cover_photo_url,
        g.is_private,
        COALESCE(g.member_count, 0),
        COALESCE(g.games_hosted, 0),
        CASE WHEN v_point IS NOT NULL AND g.location_geog IS NOT NULL
             THEN ROUND((ST_Distance(g.location_geog, v_point) / 1609.344)::numeric, 1)
             ELSE NULL END,
        g.tags,
        CASE WHEN v_tsquery IS NOT NULL
             THEN ts_rank(g.search_vector, v_tsquery)
             ELSE 0::real END,
        COALESCE((
            SELECT COUNT(*) FROM commander_home_rsvps r
            JOIN commander_home_games hg ON hg.id = r.game_id
            WHERE hg.group_id = g.id AND r.response='yes'
              AND r.responded_at > NOW() - INTERVAL '30 days'
        ), 0)
      FROM commander_home_groups g
      LEFT JOIN social_pages sp ON sp.linked_entity_type='home_group' AND sp.linked_entity_id = g.id::text
     WHERE g.is_active = true
       AND NOT g.is_private
       AND g.profile_photo_url IS NOT NULL
       AND g.last_activity_at > NOW() - (p_inactivity_days || ' days')::interval
       AND (v_tsquery IS NULL OR g.search_vector @@ v_tsquery)
       AND (p_city  IS NULL OR g.city  ILIKE '%' || p_city  || '%')
       AND (p_state IS NULL OR g.state ILIKE '%' || p_state || '%')
       AND (p_game_type IS NULL OR g.default_game_type = p_game_type)
       AND (p_stakes    IS NULL OR g.default_stakes    = p_stakes)
       AND (p_tags IS NULL OR g.tags && p_tags)
       AND (v_point IS NULL OR p_radius_miles IS NULL OR g.location_geog IS NULL
            OR ST_DWithin(g.location_geog, v_point, p_radius_miles * 1609.344))
       AND (NOT p_exclude_joined OR p_viewer_user_id IS NULL OR NOT EXISTS (
              SELECT 1 FROM commander_home_members m
               WHERE m.group_id = g.id AND m.user_id = p_viewer_user_id
                 AND m.status IN ('approved','pending')))
     ORDER BY
        CASE WHEN v_tsquery IS NOT NULL THEN ts_rank(g.search_vector, v_tsquery) ELSE 0::real END DESC,
        CASE WHEN v_point IS NOT NULL AND g.location_geog IS NOT NULL
             THEN ST_Distance(g.location_geog, v_point)
             ELSE 999999999 END ASC,
        g.last_activity_at DESC
     LIMIT GREATEST(1, LEAST(p_limit, 100));
END;
$function$;
REVOKE ALL ON FUNCTION public.search_home_groups_v2(text,text,text,text,text,text[],numeric,numeric,integer,boolean,uuid,integer,integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.search_home_groups_v2(text,text,text,text,text,text[],numeric,numeric,integer,boolean,uuid,integer,integer) TO service_role;
CREATE OR REPLACE FUNCTION public.search_poker_unified(p_query text, p_state_filter text DEFAULT NULL::text, p_city_filter text DEFAULT NULL::text, p_include_venues boolean DEFAULT true, p_include_home_games boolean DEFAULT true, p_inactivity_days integer DEFAULT 45, p_limit integer DEFAULT 30)
 RETURNS TABLE(source text, entity_id text, name text, slug text, venue_type text, city text, state text, photo_url text, tagline text, rank_score numeric, trust_score numeric, has_tournaments boolean, member_count integer, games_hosted integer, is_private boolean)
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public', 'extensions'
AS $function$
DECLARE v_tsquery tsquery; v_has_query boolean;
BEGIN
    v_has_query := p_query IS NOT NULL AND length(trim(p_query)) > 0;
    IF v_has_query THEN
        -- Build a prefix-enabled tsquery; fall back to plain on failure
        BEGIN
            v_tsquery := to_tsquery('english', 
                regexp_replace(trim(p_query), '\s+', ' & ', 'g') || ':*'
            );
        EXCEPTION WHEN OTHERS THEN
            v_tsquery := plainto_tsquery('english', p_query);
        END;
    END IF;

    RETURN QUERY
    SELECT * FROM (
      -- Branch 1: poker venues
      SELECT 'venue'::text AS src, pv.id::text AS eid, pv.name::text AS nm, pv.slug::text AS sg,
             COALESCE(pv.venue_type, 'poker_room')::text AS vt,
             pv.city::text AS cy, pv.state::text AS st,
             COALESCE(pv.profile_photo_url, pv.cover_photo_url, pv.logo_url)::text AS ph,
             pv.tagline::text AS tg,
             CASE 
                 WHEN v_has_query THEN
                    (COALESCE(ts_rank(pv.search_vector, v_tsquery), 0) * 100.0
                     + similarity(pv.name, p_query) * 50.0)::numeric
                 ELSE COALESCE(pv.trust_score, 0)::numeric
             END AS rs,
             pv.trust_score::numeric AS ts,
             COALESCE(pv.has_tournaments, false) AS ht,
             NULL::integer AS mc, NULL::integer AS gh, NULL::boolean AS ipv
        FROM poker_venues pv
       WHERE p_include_venues = true
         AND COALESCE(pv.is_active, true) = true
         AND COALESCE(pv.is_suppressed, false) = false
         AND (p_state_filter IS NULL OR pv.state = p_state_filter)
         AND (p_city_filter IS NULL OR pv.city ILIKE p_city_filter)
         AND (
             NOT v_has_query
             OR pv.search_vector @@ v_tsquery
             OR pv.name ILIKE '%' || p_query || '%'
             OR similarity(pv.name, p_query) > 0.2
         )
      UNION ALL
      -- Branch 2: home groups
      SELECT 'home_group'::text, grp.id::text, grp.name::text, sp.slug::text, 'home_game'::text,
             grp.city::text, grp.state::text,
             grp.profile_photo_url::text, grp.tagline::text,
             CASE 
                 WHEN v_has_query THEN
                    (COALESCE(ts_rank(grp.search_vector, v_tsquery), 0) * 100.0
                     + similarity(grp.name, p_query) * 50.0)::numeric
                 ELSE COALESCE(grp.games_hosted, 0)::numeric
             END,
             NULL::numeric,
             EXISTS (SELECT 1 FROM commander_home_games g 
                      WHERE g.group_id = grp.id AND g.format='tournament' 
                        AND g.scheduled_date >= CURRENT_DATE
                        AND g.status IN ('scheduled','confirmed')),
             grp.member_count::integer, grp.games_hosted::integer, grp.is_private
        FROM commander_home_groups grp
        LEFT JOIN social_pages sp ON sp.linked_entity_type='home_group' AND sp.linked_entity_id = grp.id::text
       WHERE p_include_home_games = true
         AND grp.is_active = true
         AND NOT grp.is_private
         AND grp.profile_photo_url IS NOT NULL
         AND grp.last_activity_at > NOW() - (p_inactivity_days || ' days')::interval
         AND (p_state_filter IS NULL OR grp.state = p_state_filter)
         AND (p_city_filter IS NULL OR grp.city ILIKE p_city_filter)
         AND (
             NOT v_has_query
             OR grp.search_vector @@ v_tsquery
             OR grp.name ILIKE '%' || p_query || '%'
             OR similarity(grp.name, p_query) > 0.2
         )
    ) merged
    ORDER BY merged.rs DESC NULLS LAST
    LIMIT GREATEST(1, LEAST(p_limit, 200));
END;
$function$;
REVOKE ALL ON FUNCTION public.search_poker_unified(text,text,text,boolean,boolean,integer,integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.search_poker_unified(text,text,text,boolean,boolean,integer,integer) TO anon, authenticated, service_role;
CREATE OR REPLACE FUNCTION public.search_unified_entities(p_query text, p_state text DEFAULT NULL::text, p_city text DEFAULT NULL::text, p_entity_type text DEFAULT NULL::text, p_limit integer DEFAULT 20)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public'
AS $function$
DECLARE v_result jsonb; v_tsq tsquery;
BEGIN
    IF p_query IS NULL OR length(trim(p_query)) < 2 THEN 
        RAISE EXCEPTION 'QUERY_TOO_SHORT'; 
    END IF;
    p_limit := LEAST(GREATEST(p_limit, 1), 100);
    -- Build a safe tsquery (prefix match)
    BEGIN
        v_tsq := to_tsquery('english', regexp_replace(trim(p_query), '\s+', ' & ', 'g') || ':*');
    EXCEPTION WHEN OTHERS THEN
        v_tsq := plainto_tsquery('english', p_query);
    END;

    WITH results AS (
        -- VENUES
        SELECT 'venue' AS entity_type, v.id::text AS entity_id,
               v.name, v.slug, v.city, v.state, v.venue_type AS subtype,
               v.trust_score AS rank_score, 
               v.tagline AS tagline,
               '/poker-near-me/' || lower(COALESCE(v.state,'us')) || '/' ||
                  COALESCE(regexp_replace(lower(v.city), '[^a-z0-9]+', '-', 'g'), 'city') || '/' ||
                  v.slug AS url_path,
               jsonb_build_object('is_claimed', v.is_claimed, 'commander_enabled', v.commander_enabled,
                                  'follower_count', v.follower_count, 'poker_tables', v.poker_tables) AS metadata
          FROM poker_venues v
         WHERE (p_entity_type IS NULL OR p_entity_type = 'venue')
           AND COALESCE(v.is_active, true) AND NOT COALESCE(v.is_suppressed, false)
           AND v.slug IS NOT NULL
           AND (p_state IS NULL OR v.state ILIKE p_state)
           AND (p_city IS NULL OR v.city ILIKE p_city)
           AND (v.search_vector @@ v_tsq OR v.name ILIKE '%' || p_query || '%')

        UNION ALL
        -- HOME GROUPS (public only)
        SELECT 'home_group', g.id::text,
               g.name, 
               (SELECT slug FROM social_pages sp 
                 WHERE sp.linked_entity_type='home_group' 
                   AND sp.linked_entity_id = g.id::text LIMIT 1),
               g.city, g.state, NULL,
               g.quality_score,
               g.tagline,
               '/home-games/' || g.id::text,
               jsonb_build_object('is_private', g.is_private,
                                  'quality_score', g.quality_score,
                                  'vitality_score', g.vitality_score)
          FROM commander_home_groups g
         WHERE (p_entity_type IS NULL OR p_entity_type = 'home_group')
           AND g.is_private = false
           AND (p_state IS NULL OR g.state ILIKE p_state)
           AND (p_city IS NULL OR g.city ILIKE p_city)
           AND (g.search_vector @@ v_tsq OR g.name ILIKE '%' || p_query || '%')

        UNION ALL
        -- CLUBS
        SELECT 'club', c.id::text, c.name, c.slug, NULL, NULL, NULL,
               NULL::real, c.description,
               '/clubs/' || COALESCE(c.slug, c.id::text),
               jsonb_build_object('is_public', c.is_public)
          FROM clubs c
         WHERE (p_entity_type IS NULL OR p_entity_type = 'club')
           AND COALESCE(c.is_public, true) = true
           AND c.name ILIKE '%' || p_query || '%'
    )
    SELECT jsonb_build_object(
        'generated_at', now(),
        'query', p_query,
        'filters', jsonb_build_object('state', p_state, 'city', p_city, 
                                      'entity_type', p_entity_type),
        'total', (SELECT COUNT(*) FROM results),
        'results', (SELECT COALESCE(jsonb_agg(row_to_json(t)), '[]'::jsonb)
                      FROM (SELECT * FROM results 
                             ORDER BY rank_score DESC NULLS LAST, name
                             LIMIT p_limit) t)
    ) INTO v_result;
    RETURN v_result;
END; $function$;
REVOKE ALL ON FUNCTION public.search_unified_entities(text,text,text,text,integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.search_unified_entities(text,text,text,text,integer) TO anon, authenticated, service_role;
CREATE OR REPLACE FUNCTION public.join_home_group(p_group_id uuid, p_caller_user_id uuid, p_invite_code text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
 SET row_security TO 'off'
AS $function$
DECLARE
  v_group public.commander_home_groups%ROWTYPE;
  v_existing public.commander_home_members%ROWTYPE;
  v_new_status text;
  v_new_id uuid;
  v_failed_attempts integer;
  v_submitted_code text;
  v_code_kind text;
  v_allow_declined_re_request boolean;
BEGIN
  IF auth.uid() IS NULL
     OR p_caller_user_id IS NULL
     OR auth.uid() <> p_caller_user_id THEN
    RAISE EXCEPTION 'UNAUTHORIZED';
  END IF;

  IF p_group_id IS NULL THEN
    RAISE EXCEPTION 'GROUP_NOT_FOUND';
  END IF;

  -- Serialize the same user's membership transition. The group-row lock below
  -- also pins the invite/privacy/owner configuration for the decision; joins
  -- to one group therefore serialize briefly while unrelated groups proceed.
  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtext(p_group_id::text),
    pg_catalog.hashtext(p_caller_user_id::text)
  );

  SELECT * INTO v_group
    FROM public.commander_home_groups
   WHERE id = p_group_id
   FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'GROUP_NOT_FOUND'; END IF;
  IF NOT coalesce(v_group.is_active, false) THEN RAISE EXCEPTION 'GROUP_INACTIVE'; END IF;
  IF v_group.owner_id = p_caller_user_id THEN RAISE EXCEPTION 'ALREADY_OWNER'; END IF;

  v_submitted_code := upper(btrim(p_invite_code));

  IF coalesce(v_group.is_private, true) THEN
    IF nullif(v_submitted_code, '') IS NULL THEN
      RAISE EXCEPTION 'INVITE_CODE_REQUIRED';
    END IF;

    SELECT count(*) INTO v_failed_attempts
      FROM public.commander_home_join_attempts
     WHERE user_id = p_caller_user_id
       AND succeeded = false
       AND attempted_at > now() - interval '1 hour';

    IF v_failed_attempts >= 10 THEN
      INSERT INTO public.commander_home_join_attempts(user_id, group_id, succeeded)
      VALUES (p_caller_user_id, p_group_id, false);
      RETURN jsonb_build_object(
        'success', false,
        'error', 'RATE_LIMITED',
        'hint', 'Too many failed invite-code attempts. Try again in 1 hour.'
      );
    END IF;

    v_code_kind := CASE
      WHEN v_group.invite_code IS NOT NULL
       AND upper(btrim(v_group.invite_code)) = v_submitted_code THEN 'invite'
      WHEN v_group.club_code IS NOT NULL
       AND upper(btrim(v_group.club_code)) = v_submitted_code THEN 'share'
      ELSE NULL
    END;

    IF v_code_kind IS NULL THEN
      INSERT INTO public.commander_home_join_attempts(user_id, group_id, succeeded)
      VALUES (p_caller_user_id, p_group_id, false);
      RETURN jsonb_build_object('success', false, 'error', 'INVALID_INVITE_CODE');
    END IF;
  END IF;

  SELECT * INTO v_existing
    FROM public.commander_home_members
   WHERE group_id = p_group_id
     AND user_id = p_caller_user_id
   FOR UPDATE;

  IF FOUND THEN
    CASE v_existing.status
      WHEN 'approved' THEN
        INSERT INTO public.commander_home_join_attempts(user_id, group_id, succeeded)
        VALUES (p_caller_user_id, p_group_id, true);
        RETURN jsonb_build_object(
          'success', true,
          'already_member', true,
          'status', 'approved',
          'role', v_existing.role,
          'member_id', v_existing.id
        );
      WHEN 'pending' THEN
        INSERT INTO public.commander_home_join_attempts(user_id, group_id, succeeded)
        VALUES (p_caller_user_id, p_group_id, true);
        RETURN jsonb_build_object(
          'success', true,
          'already_pending', true,
          'status', 'pending',
          'role', v_existing.role,
          'member_id', v_existing.id
        );
      WHEN 'banned' THEN
        INSERT INTO public.commander_home_join_attempts(user_id, group_id, succeeded)
        VALUES (p_caller_user_id, p_group_id, false);
        RETURN jsonb_build_object(
          'success', false,
          'error', 'BANNED',
          'hint', 'user is banned from this group'
        );
      WHEN 'declined' THEN
        -- Exact JSON boolean only. The string "true" is not an opt-in.
        v_allow_declined_re_request := coalesce(
          v_group.settings -> 'allow_declined_re_request' = 'true'::jsonb,
          false
        );
        IF NOT v_allow_declined_re_request THEN
          INSERT INTO public.commander_home_join_attempts(user_id, group_id, succeeded)
          VALUES (p_caller_user_id, p_group_id, false);
          RETURN jsonb_build_object(
            'success', false,
            'error', 'DECLINED',
            'hint', 'the host has not enabled a new membership request'
          );
        END IF;

        UPDATE public.commander_home_members
           SET status = 'pending',
               joined_at = NULL
         WHERE id = v_existing.id;
        INSERT INTO public.commander_home_join_attempts(user_id, group_id, succeeded)
        VALUES (p_caller_user_id, p_group_id, true);
        RETURN jsonb_build_object(
          'success', true,
          're_requested', true,
          'status', 'pending',
          'role', v_existing.role,
          'member_id', v_existing.id,
          'requires_approval', true
        );
      ELSE
        RAISE EXCEPTION 'MEMBERSHIP_STATE_INVALID';
    END CASE;
  END IF;

  -- Public share identifiers never approve a private membership. Only a
  -- secret invite can qualify, and the group's approval setting still wins.
  v_new_status := CASE
    WHEN coalesce(v_group.requires_approval, true) THEN 'pending'
    WHEN coalesce(v_group.is_private, true) AND v_code_kind = 'share' THEN 'pending'
    ELSE 'approved'
  END;

  INSERT INTO public.commander_home_members
    (group_id, user_id, role, status, joined_at, created_at)
  VALUES
    (p_group_id, p_caller_user_id, 'member', v_new_status,
     CASE WHEN v_new_status = 'approved' THEN now() ELSE NULL END,
     now())
  ON CONFLICT (group_id, user_id) WHERE user_id IS NOT NULL DO NOTHING
  RETURNING id INTO v_new_id;

  -- A concurrent legacy/direct insert can still win without participating in
  -- the advisory lock. Treat that as an idempotent replay and return the
  -- canonical stored state rather than leaking SQLSTATE 23505.
  IF v_new_id IS NULL THEN
    SELECT * INTO v_existing
      FROM public.commander_home_members
     WHERE group_id = p_group_id
       AND user_id = p_caller_user_id
     FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'MEMBERSHIP_CONFLICT';
    END IF;

    INSERT INTO public.commander_home_join_attempts(user_id, group_id, succeeded)
    VALUES (
      p_caller_user_id,
      p_group_id,
      v_existing.status IN ('approved', 'pending')
    );

    IF v_existing.status = 'approved' THEN
      RETURN jsonb_build_object(
        'success', true,
        'already_member', true,
        'concurrent_replay', true,
        'status', 'approved',
        'role', v_existing.role,
        'member_id', v_existing.id,
        'requires_approval', false
      );
    END IF;

    IF v_existing.status = 'pending' THEN
      RETURN jsonb_build_object(
        'success', true,
        'already_pending', true,
        'concurrent_replay', true,
        'status', 'pending',
        'role', v_existing.role,
        'member_id', v_existing.id,
        'requires_approval', true
      );
    END IF;

    IF v_existing.status = 'banned' THEN
      RETURN jsonb_build_object(
        'success', false,
        'error', 'BANNED',
        'hint', 'user is banned from this group'
      );
    END IF;

    IF v_existing.status = 'declined' THEN
      RETURN jsonb_build_object(
        'success', false,
        'error', 'DECLINED',
        'hint', 'the membership changed while this join was being processed'
      );
    END IF;

    RAISE EXCEPTION 'MEMBERSHIP_STATE_INVALID';
  END IF;

  INSERT INTO public.commander_home_join_attempts(user_id, group_id, succeeded)
  VALUES (p_caller_user_id, p_group_id, true);

  RETURN jsonb_build_object(
    'success', true,
    'status', v_new_status,
    'role', 'member',
    'member_id', v_new_id,
    'requires_approval', v_new_status = 'pending'
  );
END;
$function$;
REVOKE ALL ON FUNCTION public.join_home_group FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.join_home_group TO authenticated, service_role;
CREATE OR REPLACE FUNCTION public.redeem_home_group_invite_token(p_token text, p_caller_user_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
 SET row_security TO 'off'
AS $function$
DECLARE
    v_token         RECORD;
    v_group         RECORD;
    v_existing      RECORD;
    v_was_new       boolean := false;
    v_already_state text;
BEGIN
    IF auth.uid() IS NULL OR (auth.uid() <> p_caller_user_id) THEN
        RAISE EXCEPTION 'UNAUTHORIZED';
    END IF;

    SELECT * INTO v_token FROM commander_home_invite_tokens
     WHERE token = p_token AND is_active = true
     FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'INVALID_TOKEN'; END IF;
    IF v_token.expires_at IS NOT NULL AND v_token.expires_at < NOW() THEN
        RAISE EXCEPTION 'TOKEN_EXPIRED';
    END IF;

    SELECT * INTO v_group FROM commander_home_groups WHERE id = v_token.group_id;
    IF NOT FOUND THEN RAISE EXCEPTION 'GROUP_NOT_FOUND'; END IF;
    IF NOT v_group.is_active THEN RAISE EXCEPTION 'GROUP_INACTIVE'; END IF;

    IF v_group.owner_id = p_caller_user_id THEN
        RETURN jsonb_build_object(
            'success', true, 'via_token', v_token.id,
            'group_id', v_token.group_id, 'already_owner', true
        );
    END IF;

    SELECT * INTO v_existing
      FROM commander_home_members
     WHERE group_id = v_token.group_id AND user_id = p_caller_user_id;

    IF FOUND THEN
        IF v_existing.status = 'banned' THEN
            RAISE EXCEPTION 'BANNED' USING HINT = 'you are banned from this group';
        ELSIF v_existing.status = 'approved' THEN
            RETURN jsonb_build_object(
                'success', true, 'via_token', v_token.id,
                'group_id', v_token.group_id,
                'already_member', true, 'member_status', 'approved'
            );
        ELSIF v_existing.status IN ('pending', 'declined') THEN
            IF v_token.max_uses IS NOT NULL
               AND COALESCE(v_token.use_count, 0) >= v_token.max_uses THEN
                RAISE EXCEPTION 'TOKEN_EXHAUSTED';
            END IF;
            v_already_state := v_existing.status;
            PERFORM set_config('app.hg_token_redeem_allowed', '1', true);
            UPDATE commander_home_members
               SET status = 'approved', joined_at = NOW()
             WHERE id = v_existing.id;
            PERFORM set_config('app.hg_token_redeem_allowed', '', true);
            v_was_new := true;
        ELSE
            v_already_state := v_existing.status;
            v_was_new := false;
        END IF;
    ELSE
        IF v_token.max_uses IS NOT NULL
           AND COALESCE(v_token.use_count, 0) >= v_token.max_uses THEN
            RAISE EXCEPTION 'TOKEN_EXHAUSTED';
        END IF;
        PERFORM set_config('app.hg_token_redeem_allowed', '1', true);
        INSERT INTO commander_home_members
            (group_id, user_id, role, status, joined_at, created_at)
        VALUES
            (v_token.group_id, p_caller_user_id, 'member', 'approved', NOW(), NOW());
        PERFORM set_config('app.hg_token_redeem_allowed', '', true);
        v_was_new := true;
    END IF;

    IF v_was_new THEN
        UPDATE commander_home_invite_tokens
           SET use_count    = COALESCE(use_count, 0) + 1,
               last_used_at = NOW()
         WHERE id = v_token.id;

        -- ★ NEW: notify the token creator (if not themselves redeeming)
        IF v_token.created_by IS NOT NULL
           AND v_token.created_by <> p_caller_user_id THEN
            BEGIN
              PERFORM public.fn_emit_home_notification(
                p_user_id     => v_token.created_by,
                p_type        => 'home_invite_redeemed',
                p_title       => 'Your invite was used',
                p_message     => 'Someone joined ' ||
                                 COALESCE(v_group.name, 'your group') ||
                                 ' with your invite link.',
                p_link        => '/hub/home-games/group/' || v_group.id::text,
                p_data        => jsonb_build_object(
                                   'group_id', v_group.id,
                                   'token_id', v_token.id,
                                   'token_label', v_token.label,
                                   'redeemed_by', p_caller_user_id),
                p_pref_column => NULL
              );
            EXCEPTION WHEN OTHERS THEN
              RAISE WARNING 'redeem notify failed: %', SQLERRM;
            END;
        END IF;
    END IF;

    INSERT INTO commander_home_audit_log
        (group_id, actor_id, target_type, target_id, action, metadata)
    VALUES
        (v_token.group_id, p_caller_user_id, 'member', p_caller_user_id,
         'joined_via_token',
         jsonb_build_object('token_id', v_token.id, 'was_new', v_was_new,
                            'prior_status', v_already_state));

    RETURN jsonb_build_object(
        'success', true, 'via_token', v_token.id,
        'group_id', v_token.group_id, 'member_status', 'approved',
        'was_new', v_was_new, 'prior_status', v_already_state
    );
END;
$function$;
REVOKE ALL ON FUNCTION public.redeem_home_group_invite_token FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.redeem_home_group_invite_token TO service_role;
CREATE OR REPLACE FUNCTION public.request_public_home_game_seat(p_group_id uuid, p_game_id uuid, p_caller_user_id uuid, p_bringing_guests integer DEFAULT 0, p_guest_names text[] DEFAULT ARRAY[]::text[], p_message text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
 SET row_security TO 'off'
AS $function$
DECLARE
  v_group public.commander_home_groups%ROWTYPE;
  v_game public.commander_home_games%ROWTYPE;
  v_member public.commander_home_members%ROWTYPE;
  v_prior_rsvp public.commander_home_rsvps%ROWTYPE;
  v_rsvp public.commander_home_rsvps%ROWTYPE;
  v_public_page_id uuid;
  v_member_is_new boolean := false;
  v_member_reopened boolean := false;
  v_membership_status text;
  v_bringing_guests integer;
  v_guest_names text[];
  v_message text;
  v_requested_seats integer;
  v_prior_seats integer := 0;
  v_preserve_confirmation boolean := false;
  v_has_prior_rsvp boolean := false;
  v_game_start_at timestamptz;
  v_previous_claim_sub text := current_setting('request.jwt.claim.sub', true);
  v_previous_claims text := current_setting('request.jwt.claims', true);
BEGIN
  IF auth.uid() IS NULL
     OR p_caller_user_id IS NULL
     OR auth.uid() <> p_caller_user_id THEN
    RAISE EXCEPTION 'UNAUTHORIZED' USING ERRCODE = '42501';
  END IF;
  IF p_group_id IS NULL OR p_game_id IS NULL THEN
    RAISE EXCEPTION 'MISSING_PARAMS';
  END IF;

  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtext(p_group_id::text),
    pg_catalog.hashtext(p_caller_user_id::text)
  );

  SELECT * INTO v_group
    FROM public.commander_home_groups
   WHERE id = p_group_id
   FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'GROUP_NOT_FOUND'; END IF;
  IF NOT coalesce(v_group.is_active, false) THEN
    RAISE EXCEPTION 'GROUP_INACTIVE';
  END IF;

  -- Pin the page's publication/linkage state until commit. Calling the RPC
  -- directly cannot manufacture a public group/event association.
  SELECT page.id INTO v_public_page_id
    FROM public.social_pages page
   WHERE page.page_type = 'home_game'
     AND page.is_public IS TRUE
     AND page.linked_entity_type = 'home_group'
     AND page.linked_entity_id = p_group_id::text
   ORDER BY page.id
   LIMIT 1
   FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'PUBLIC_HOME_GAME_NOT_FOUND' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_game
    FROM public.commander_home_games
   WHERE id = p_game_id
     AND group_id = p_group_id
   FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'GAME_NOT_FOUND'; END IF;
  IF v_game.status NOT IN ('scheduled', 'confirmed')
     OR v_game.cancelled_at IS NOT NULL THEN
    RAISE EXCEPTION 'GAME_NOT_OPEN_FOR_RSVP';
  END IF;
  IF coalesce(v_game.rsvps_closed, false) THEN
    RAISE EXCEPTION 'RSVPS_CLOSED';
  END IF;
  IF v_game.rsvp_closes_at IS NOT NULL AND v_game.rsvp_closes_at <= now() THEN
    RAISE EXCEPTION 'RSVP_DEADLINE_PASSED';
  END IF;

  v_game_start_at := (v_game.scheduled_date + v_game.start_time)
    AT TIME ZONE coalesce(nullif(v_game.timezone, ''), v_group.timezone, 'America/New_York');
  IF v_game_start_at <= now() THEN
    RAISE EXCEPTION 'GAME_ALREADY_STARTED';
  END IF;

  v_bringing_guests := least(greatest(coalesce(p_bringing_guests, 0), 0), 10);
  IF NOT coalesce(v_game.allow_guests, false) THEN
    v_bringing_guests := 0;
  ELSIF v_game.guest_limit IS NOT NULL THEN
    v_bringing_guests := least(v_bringing_guests, greatest(v_game.guest_limit, 0));
  END IF;

  SELECT coalesce(
           array_agg(left(btrim(candidate.name), 80) ORDER BY candidate.ordinality),
           ARRAY[]::text[]
         )
    INTO v_guest_names
    FROM unnest(coalesce(p_guest_names, ARRAY[]::text[]))
      WITH ORDINALITY AS candidate(name, ordinality)
   WHERE candidate.ordinality <= v_bringing_guests
     AND nullif(btrim(candidate.name), '') IS NOT NULL;
  v_message := nullif(left(btrim(coalesce(p_message, '')), 500), '');

  IF p_caller_user_id = v_group.owner_id OR p_caller_user_id = v_game.host_id THEN
    v_membership_status := CASE
      WHEN p_caller_user_id = v_group.owner_id THEN 'owner'
      ELSE 'host'
    END;
  ELSE
    SELECT * INTO v_member
      FROM public.commander_home_members
     WHERE group_id = p_group_id
       AND user_id = p_caller_user_id
     FOR UPDATE;

    IF NOT FOUND THEN
      v_member := NULL;
      INSERT INTO public.commander_home_members
        (group_id, user_id, role, status, joined_at, created_at)
      VALUES
        (p_group_id, p_caller_user_id, 'member', 'pending', NULL, now())
      ON CONFLICT (group_id, user_id) WHERE user_id IS NOT NULL DO NOTHING
      RETURNING * INTO v_member;

      IF v_member.id IS NULL THEN
        SELECT * INTO v_member
          FROM public.commander_home_members
         WHERE group_id = p_group_id
           AND user_id = p_caller_user_id
         FOR UPDATE;
        IF NOT FOUND THEN RAISE EXCEPTION 'MEMBERSHIP_CONFLICT'; END IF;
      ELSE
        v_member_is_new := true;
      END IF;
    END IF;

    IF v_member.status = 'banned' THEN
      RAISE EXCEPTION 'MEMBERSHIP_BANNED' USING ERRCODE = '42501';
    ELSIF v_member.status = 'declined' THEN
      IF NOT coalesce(
        v_group.settings -> 'allow_declined_re_request' = 'true'::jsonb,
        false
      ) THEN
        RAISE EXCEPTION 'MEMBERSHIP_DECLINED' USING ERRCODE = '42501';
      END IF;

      -- The existing direct-write guard correctly forbids self-promotion.
      -- This purpose-scoped SECURITY DEFINER transition has already locked and
      -- authenticated the canonical identity, so suppress only nested auth
      -- detection for this one declined -> pending update.
      PERFORM set_config('request.jwt.claim.sub', '', true);
      PERFORM set_config('request.jwt.claims', '', true);
      UPDATE public.commander_home_members
         SET status = 'pending', joined_at = NULL
       WHERE id = v_member.id
         AND status = 'declined'
      RETURNING * INTO v_member;
      PERFORM set_config('request.jwt.claim.sub', coalesce(v_previous_claim_sub, ''), true);
      PERFORM set_config('request.jwt.claims', coalesce(v_previous_claims, ''), true);
      IF v_member.id IS NULL THEN RAISE EXCEPTION 'MEMBERSHIP_CHANGED'; END IF;
      v_member_reopened := true;
    ELSIF v_member.status NOT IN ('approved', 'pending') THEN
      RAISE EXCEPTION 'MEMBERSHIP_STATE_INVALID';
    END IF;

    v_membership_status := v_member.status;
    IF v_member_is_new OR v_member_reopened THEN
      INSERT INTO public.commander_home_audit_log
        (group_id, actor_id, target_type, target_id, action, metadata)
      VALUES (
        p_group_id,
        p_caller_user_id,
        'member',
        v_member.id,
        CASE WHEN v_member_is_new THEN 'member_requested' ELSE 'member_re_requested' END,
        jsonb_build_object(
          'source', 'public_home_game_seat_request',
          'game_id', p_game_id,
          'member_id', v_member.id,
          'member_user_id', v_member.user_id,
          'status', v_member.status
        )
      );
    END IF;
  END IF;

  SELECT * INTO v_prior_rsvp
    FROM public.commander_home_rsvps
   WHERE game_id = p_game_id
     AND user_id = p_caller_user_id
   FOR UPDATE;
  v_has_prior_rsvp := FOUND;

  v_requested_seats := 1 + v_bringing_guests;
  IF v_has_prior_rsvp AND v_prior_rsvp.response = 'yes' THEN
    v_prior_seats := 1 + greatest(coalesce(v_prior_rsvp.bringing_guests, 0), 0);
    v_preserve_confirmation := v_requested_seats <= v_prior_seats;
  END IF;

  -- The legacy RSVP permission trigger rejects caller-supplied updated_at and
  -- some system-maintained transitions. This purpose-scoped RPC has already
  -- authenticated, locked, and validated the caller/game/member, so suppress
  -- nested auth detection only for the atomic upsert and restore it before
  -- returning. The new membership/capacity triggers remain auth-independent.
  PERFORM set_config('request.jwt.claim.sub', '', true);
  PERFORM set_config('request.jwt.claims', '', true);
  INSERT INTO public.commander_home_rsvps AS current_rsvp
    (game_id, user_id, response, bringing_guests, guest_names, message,
     is_confirmed, responded_at, updated_at)
  VALUES
    (p_game_id, p_caller_user_id, 'yes', v_bringing_guests, v_guest_names,
     v_message, false, now(), now())
  ON CONFLICT (game_id, user_id) DO UPDATE
    SET response = 'yes',
        bringing_guests = EXCLUDED.bringing_guests,
        guest_names = EXCLUDED.guest_names,
        message = EXCLUDED.message,
        is_confirmed = CASE
          WHEN v_preserve_confirmation THEN current_rsvp.is_confirmed
          ELSE false
        END,
        seat_number = CASE
          WHEN v_preserve_confirmation THEN current_rsvp.seat_number
          ELSE NULL
        END,
        updated_at = now()
  RETURNING * INTO v_rsvp;
  PERFORM set_config('request.jwt.claim.sub', coalesce(v_previous_claim_sub, ''), true);
  PERFORM set_config('request.jwt.claims', coalesce(v_previous_claims, ''), true);

  RETURN jsonb_build_object(
    'success', true,
    'rsvp', jsonb_build_object(
      'id', v_rsvp.id,
      'response', v_rsvp.response,
      'is_confirmed', coalesce(v_rsvp.is_confirmed, false),
      'bringing_guests', coalesce(v_rsvp.bringing_guests, 0),
      'guest_names', coalesce(v_rsvp.guest_names, ARRAY[]::text[]),
      'message', v_rsvp.message,
      'responded_at', v_rsvp.responded_at,
      'updated_at', v_rsvp.updated_at
    ),
    'membership', jsonb_build_object(
      'id', v_member.id,
      'status', v_membership_status,
      'is_new', v_member_is_new,
      're_requested', v_member_reopened
    ),
    'wait_for_host_approval', NOT coalesce(v_rsvp.is_confirmed, false)
  );
END;
$function$;
REVOKE ALL ON FUNCTION public.request_public_home_game_seat FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.request_public_home_game_seat TO authenticated, service_role;
CREATE OR REPLACE FUNCTION public.manage_home_group_member(p_group_id uuid, p_member_user_id uuid, p_action text, p_caller_user_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
 SET row_security TO 'off'
AS $function$
DECLARE
  v_group public.commander_home_groups%ROWTYPE;
  v_target public.commander_home_members%ROWTYPE;
  v_caller_role text;
  v_valid_actions text[] := ARRAY[
    'invite',
    'approve',
    'decline',
    'ban',
    'unban',
    'promote_admin',
    'demote_member',
    'grant_host',
    'revoke_host',
    'remove'
  ];
  v_active_games integer;
  v_before jsonb;
  v_after jsonb;
  v_audit_action text;
BEGIN
  IF auth.uid() IS NULL
     OR p_caller_user_id IS NULL
     OR auth.uid() <> p_caller_user_id THEN
    RAISE EXCEPTION 'UNAUTHORIZED';
  END IF;

  IF p_group_id IS NULL OR p_member_user_id IS NULL THEN
    RAISE EXCEPTION 'MISSING_PARAMS';
  END IF;

  IF p_action IS NULL OR NOT (p_action = ANY(v_valid_actions)) THEN
    RAISE EXCEPTION 'INVALID_ACTION'
      USING HINT = 'action must be invite, approve, decline, ban, unban, promote_admin, demote_member, grant_host, revoke_host, or remove';
  END IF;

  -- Take the shared join/invite identity lock before the group-row lock. Both
  -- RPCs use this order, preventing a join-vs-invite lock inversion.
  IF p_action = 'invite' THEN
    PERFORM pg_catalog.pg_advisory_xact_lock(
      pg_catalog.hashtext(p_group_id::text),
      pg_catalog.hashtext(p_member_user_id::text)
    );
  END IF;

  SELECT * INTO v_group
    FROM public.commander_home_groups
   WHERE id = p_group_id
   FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'GROUP_NOT_FOUND';
  END IF;

  IF v_group.owner_id = p_caller_user_id THEN
    v_caller_role := 'owner';
  ELSE
    SELECT role INTO v_caller_role
      FROM public.commander_home_members
     WHERE group_id = p_group_id
       AND user_id = p_caller_user_id
       AND status = 'approved'
       AND role = 'admin'
     FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'NOT_A_HOST';
    END IF;
  END IF;

  -- Admin invitations are membership mutations too. Keep creation and its
  -- audit record in this caller-authenticated transaction instead of allowing
  -- API routes to insert approved memberships through the service role.
  IF p_action = 'invite' THEN
    IF p_member_user_id = p_caller_user_id THEN
      RAISE EXCEPTION 'CANNOT_SELF_MANAGE'
        USING HINT = 'use join_home_group for self-join';
    END IF;

    IF EXISTS (
      SELECT 1
        FROM public.commander_home_members
       WHERE group_id = p_group_id
         AND user_id = p_member_user_id
    ) THEN
      RAISE EXCEPTION 'ALREADY_MEMBER' USING ERRCODE = '23505';
    END IF;

    INSERT INTO public.commander_home_members (
      group_id,
      user_id,
      role,
      status,
      invited_by,
      joined_at
    ) VALUES (
      p_group_id,
      p_member_user_id,
      'member',
      'approved',
      p_caller_user_id,
      now()
    )
    ON CONFLICT (group_id, user_id) WHERE user_id IS NOT NULL DO NOTHING
    RETURNING * INTO v_target;

    IF v_target.id IS NULL THEN
      RAISE EXCEPTION 'ALREADY_MEMBER' USING ERRCODE = '23505';
    END IF;

    v_after := jsonb_build_object(
      'status', v_target.status,
      'role', v_target.role,
      'can_host', coalesce(v_target.can_host, false),
      'joined_at', v_target.joined_at
    );

    INSERT INTO public.commander_home_audit_log
      (group_id, actor_id, target_type, target_id, action, metadata)
    VALUES (
      p_group_id,
      p_caller_user_id,
      'member',
      v_target.id,
      'member_invited',
      jsonb_build_object(
        'requested_action', p_action,
        'member_id', v_target.id,
        'member_user_id', v_target.user_id,
        'is_roster_only', false,
        'before', NULL,
        'after', v_after
      )
    );

    RETURN jsonb_build_object(
      'success', true,
      'action', p_action,
      'member_id', v_target.id,
      'member_user_id', v_target.user_id,
      'new_state', v_after
    );
  END IF;

  -- The registered identity wins in the vanishingly unlikely event that a
  -- user's UUID equals a roster-only membership UUID in the same group.
  SELECT m.* INTO v_target
    FROM public.commander_home_members m
   WHERE m.group_id = p_group_id
     AND (
       m.user_id = p_member_user_id
       OR (m.user_id IS NULL AND m.id = p_member_user_id)
     )
   ORDER BY CASE WHEN m.user_id = p_member_user_id THEN 0 ELSE 1 END
   LIMIT 1
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'MEMBER_NOT_FOUND';
  END IF;

  IF v_target.user_id = p_caller_user_id THEN
    RAISE EXCEPTION 'CANNOT_SELF_MANAGE'
      USING HINT = 'use leave_home_group for self-exit';
  END IF;

  -- No member-management action can mutate the canonical owner row.
  IF v_target.user_id = v_group.owner_id OR v_target.role = 'owner' THEN
    RAISE EXCEPTION 'CANNOT_MODIFY_OWNER'
      USING HINT = 'use transfer_home_group_ownership to change the owner';
  END IF;

  IF v_caller_role = 'admin' THEN
    IF v_target.role = 'admin' THEN
      RAISE EXCEPTION 'ADMIN_CANNOT_MODIFY_PEER';
    END IF;
    IF p_action IN ('promote_admin', 'demote_member') THEN
      RAISE EXCEPTION 'OWNER_ONLY_ACTION'
        USING HINT = 'promote_admin and demote_member require owner';
    END IF;
  END IF;

  IF p_action IN ('grant_host', 'revoke_host')
     AND (v_target.status <> 'approved' OR v_target.role <> 'member') THEN
    RAISE EXCEPTION 'TARGET_NOT_APPROVED'
      USING HINT = 'hosting permission applies only to ordinary approved members';
  END IF;

  IF p_action = 'remove' AND v_target.user_id IS NOT NULL THEN
    SELECT count(*) INTO v_active_games
      FROM public.commander_home_games
     WHERE group_id = p_group_id
       AND host_id = v_target.user_id
       AND status IN ('scheduled', 'confirmed', 'in_progress');
    IF v_active_games > 0 THEN
      RAISE EXCEPTION 'MEMBER_IS_ACTIVE_GAME_HOST'
        USING HINT = 'member hosts ' || v_active_games
          || ' active game(s); cancel or reassign them before removing';
    END IF;
  END IF;

  v_before := jsonb_build_object(
    'status', v_target.status,
    'role', v_target.role,
    'can_host', coalesce(v_target.can_host, false),
    'joined_at', v_target.joined_at
  );

  CASE p_action
    WHEN 'approve' THEN
      IF v_target.status <> 'pending' THEN
        RAISE EXCEPTION 'TARGET_NOT_PENDING'
          USING HINT = 'current status is ' || v_target.status;
      END IF;
      UPDATE public.commander_home_members
         SET status = 'approved',
             joined_at = coalesce(joined_at, now())
       WHERE id = v_target.id;
      v_audit_action := 'member_approved';

    WHEN 'decline' THEN
      IF v_target.status <> 'pending' THEN
        RAISE EXCEPTION 'TARGET_NOT_PENDING'
          USING HINT = 'current status is ' || v_target.status;
      END IF;
      UPDATE public.commander_home_members
         SET status = 'declined', can_host = false
       WHERE id = v_target.id;
      v_audit_action := 'member_declined';

    WHEN 'ban' THEN
      UPDATE public.commander_home_members
         SET status = 'banned', role = 'member', can_host = false
       WHERE id = v_target.id;
      v_audit_action := 'member_banned';

    WHEN 'unban' THEN
      IF v_target.status <> 'banned' THEN
        RAISE EXCEPTION 'TARGET_NOT_BANNED';
      END IF;
      UPDATE public.commander_home_members
         SET status = 'approved', can_host = false
       WHERE id = v_target.id;
      v_audit_action := 'member_unbanned';

    WHEN 'promote_admin' THEN
      IF v_target.status <> 'approved' THEN
        RAISE EXCEPTION 'TARGET_NOT_APPROVED';
      END IF;
      IF v_target.role = 'admin' THEN
        RAISE EXCEPTION 'ALREADY_ADMIN';
      END IF;
      UPDATE public.commander_home_members
         SET role = 'admin'
       WHERE id = v_target.id;
      v_audit_action := 'member_promoted_admin';

    WHEN 'demote_member' THEN
      IF v_target.role <> 'admin' THEN
        RAISE EXCEPTION 'TARGET_NOT_ADMIN';
      END IF;
      UPDATE public.commander_home_members
         SET role = 'member'
       WHERE id = v_target.id;
      v_audit_action := 'member_demoted';

    WHEN 'grant_host' THEN
      UPDATE public.commander_home_members
         SET can_host = true
       WHERE id = v_target.id;
      v_audit_action := 'member_host_granted';

    WHEN 'revoke_host' THEN
      UPDATE public.commander_home_members
         SET can_host = false
       WHERE id = v_target.id;
      v_audit_action := 'member_host_revoked';

    WHEN 'remove' THEN
      PERFORM set_config('app.hg_member_remove_allowed', '1', true);
      DELETE FROM public.commander_home_members WHERE id = v_target.id;
      PERFORM set_config('app.hg_member_remove_allowed', '', true);
      v_audit_action := 'member_removed';
  END CASE;

  IF p_action = 'remove' THEN
    v_after := jsonb_build_object('removed', true);
  ELSE
    SELECT jsonb_build_object(
      'status', status,
      'role', role,
      'can_host', coalesce(can_host, false),
      'joined_at', joined_at
    )
      INTO v_after
      FROM public.commander_home_members
     WHERE id = v_target.id;
  END IF;

  -- This insert is intentionally in the same transaction as the mutation.
  -- Audit failure therefore fails closed and rolls the member change back.
  INSERT INTO public.commander_home_audit_log
    (group_id, actor_id, target_type, target_id, action, metadata)
  VALUES (
    p_group_id,
    p_caller_user_id,
    'member',
    v_target.id,
    v_audit_action,
    jsonb_build_object(
      'requested_action', p_action,
      'member_id', v_target.id,
      'member_user_id', v_target.user_id,
      'is_roster_only', coalesce(v_target.is_roster_only, false),
      'before', v_before,
      'after', v_after
    )
  );

  RETURN jsonb_build_object(
    'success', true,
    'action', p_action,
    'member_id', v_target.id,
    'member_user_id', v_target.user_id,
    'new_state', v_after
  );
END;
$function$;
REVOKE ALL ON FUNCTION public.manage_home_group_member FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.manage_home_group_member TO authenticated, service_role;
CREATE OR REPLACE FUNCTION public.hg_direct_member_insert()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE open_ boolean;
BEGIN
 IF current_user NOT IN ('anon','authenticated') THEN RETURN NEW; END IF;
 IF public.fn_home_caller_is_group_staff(NEW.group_id) THEN RETURN NEW; END IF;
 SELECT NOT g.is_private AND NOT coalesce(g.requires_approval, true) INTO open_
   FROM public.commander_home_groups g WHERE g.id = NEW.group_id;
 NEW.role := 'member';
 NEW.status := CASE WHEN coalesce(open_, false) AND NEW.status = 'approved' THEN 'approved' ELSE 'pending' END;
 NEW.joined_at := CASE WHEN NEW.status = 'approved' THEN now() END;
 NEW.can_host := false;
 NEW.is_regular := false;
 NEW.is_roster_only := false;
 NEW.flake_strikes := 0;
 NEW.games_attended := 0;
 NEW.games_hosted := 0;
 NEW.last_attended := NULL;
 NEW.last_strike_at := NULL;
 NEW.probation_until := NULL;
 NEW.banned_at := NULL;
 NEW.banned_by := NULL;
 NEW.ban_reason := NULL;
 NEW.invited_by := NULL;
 NEW.added_by_user_id := NULL;
 NEW.host_private_note := NULL;
 RETURN NEW;
END $function$;
REVOKE ALL ON FUNCTION public.hg_direct_member_insert FROM PUBLIC;
CREATE OR REPLACE FUNCTION public.hg_direct_rsvp_insert()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog', 'public'
AS $function$
BEGIN
 IF current_user NOT IN ('anon','authenticated') THEN RETURN NEW; END IF;
 IF EXISTS (SELECT 1 FROM public.commander_home_games g WHERE g.id = NEW.game_id
    AND (g.host_id = auth.uid() OR public.fn_home_caller_is_group_staff(g.group_id))) THEN RETURN NEW; END IF;
 NEW.is_confirmed := false;
 NEW.checked_in_at := NULL;
 NEW.checked_in_by := NULL;
 NEW.flaked := false;
 NEW.final_result_note := NULL;
 NEW.reminder_6h_sent_at := NULL;
 NEW.reminder_1h_sent_at := NULL;
 NEW.review_prompt_sent_at := NULL;
 RETURN NEW;
END $function$;
REVOKE ALL ON FUNCTION public.hg_direct_rsvp_insert FROM PUBLIC;
CREATE OR REPLACE FUNCTION public.fn_enforce_home_rsvp_field_permissions()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
 SET row_security TO 'off'
AS $function$
DECLARE
    v_caller uuid := auth.uid();
    v_is_self boolean;
    v_is_host boolean;
    v_rpc_selfcheckin boolean := false;
BEGIN
    IF auth.role() = 'service_role' OR v_caller IS NULL THEN RETURN NEW; END IF;
    IF pg_trigger_depth() > 1 THEN RETURN NEW; END IF;

    v_is_self := (NEW.user_id = v_caller);

    SELECT
      EXISTS (SELECT 1 FROM commander_home_games g
               WHERE g.id = NEW.game_id AND g.host_id = v_caller)
      OR EXISTS (SELECT 1 FROM commander_home_games g
                 JOIN commander_home_groups gr ON gr.id = g.group_id
                 WHERE g.id = NEW.game_id AND gr.owner_id = v_caller)
      OR EXISTS (SELECT 1 FROM commander_home_games g
                 JOIN commander_home_members m ON m.group_id = g.group_id
                 WHERE g.id = NEW.game_id
                   AND m.user_id = v_caller
                   AND m.role = 'admin'
                   AND m.status = 'approved')
    INTO v_is_host;

    -- GUC-gated self-checkin: only valid when the claim_home_game_seat
    -- (or successor) RPC explicitly sets app.hg_self_checkin_allowed='1'.
    -- Direct PostgREST self-check-in is blocked.
    v_rpc_selfcheckin := (
      v_is_self
      AND OLD.checked_in_at IS NULL
      AND NEW.checked_in_at IS NOT NULL
      AND COALESCE(current_setting('app.hg_self_checkin_allowed', true), '') = '1'
    );

    IF NEW.checked_in_at IS DISTINCT FROM OLD.checked_in_at
       OR NEW.checked_in_by IS DISTINCT FROM OLD.checked_in_by
       OR NEW.flaked        IS DISTINCT FROM OLD.flaked
       OR NEW.final_result_note IS DISTINCT FROM OLD.final_result_note
    THEN
      IF NOT v_is_host AND NOT v_rpc_selfcheckin THEN
        RAISE EXCEPTION 'HOST_ONLY_FIELD'
              USING HINT = 'checked_in_at, checked_in_by, flaked, final_result_note '
                         || 'can only be set by game host / group owner / admin';
      END IF;
    END IF;

    IF NEW.seat_number IS DISTINCT FROM OLD.seat_number THEN
      IF NOT v_is_host AND NOT v_is_self THEN
        RAISE EXCEPTION 'HOST_OR_SELF_ONLY_FIELD'
              USING HINT = 'seat_number can only be set by the RSVPing user or host/owner/admin';
      END IF;
    END IF;

    IF NEW.is_confirmed IS DISTINCT FROM OLD.is_confirmed THEN
      IF NOT v_is_host THEN
        IF NOT (v_is_self AND NEW.is_confirmed = false) THEN
          RAISE EXCEPTION 'HOST_ONLY_CONFIRMATION'
                USING HINT = 'only host/owner/admin can set is_confirmed=true';
        END IF;
      END IF;
    END IF;

    IF NEW.reminder_6h_sent_at IS DISTINCT FROM OLD.reminder_6h_sent_at
       OR NEW.reminder_1h_sent_at IS DISTINCT FROM OLD.reminder_1h_sent_at
       OR NEW.review_prompt_sent_at IS DISTINCT FROM OLD.review_prompt_sent_at
    THEN
      RAISE EXCEPTION 'SYSTEM_ONLY_FIELD'
            USING HINT = 'reminder/review timestamps are managed by the system';
    END IF;

    IF NEW.responded_at IS DISTINCT FROM OLD.responded_at THEN
      IF NOT v_is_host AND NOT v_is_self THEN
        RAISE EXCEPTION 'HOST_OR_SELF_ONLY_FIELD'
              USING HINT = 'responded_at can only be set by the RSVPing user or host/owner/admin';
      END IF;
    END IF;

    -- Pass 13 / pass 17 restore: updated_at is system-managed by
    -- trg_touch_updated_at which fires at pg_trigger_depth > 1 (handled
    -- by the early bypass above). User-initiated UPDATE payloads cannot
    -- include updated_at - blocks ordering-based log/digest tampering.
    IF NEW.updated_at IS DISTINCT FROM OLD.updated_at THEN
      RAISE EXCEPTION 'SYSTEM_ONLY_FIELD'
            USING HINT = 'updated_at is managed by trg_touch_updated_at; '
                      || 'do not include it in RSVP UPDATE payloads';
    END IF;

    IF NEW.response IS DISTINCT FROM OLD.response
       OR NEW.bringing_guests IS DISTINCT FROM OLD.bringing_guests
    THEN
      IF NOT v_is_self AND NOT v_is_host THEN
        RAISE EXCEPTION 'RSVP_OWNER_OR_HOST_ONLY_FIELD'
              USING HINT = 'response/bringing_guests can only be changed by the RSVPing user or host/owner/admin';
      END IF;
    END IF;

    IF NEW.message IS DISTINCT FROM OLD.message
       OR NEW.guest_names IS DISTINCT FROM OLD.guest_names
       OR NEW.rsvp_reason IS DISTINCT FROM OLD.rsvp_reason
    THEN
      IF NOT v_is_self THEN
        RAISE EXCEPTION 'RSVP_OWNER_ONLY_FIELD'
              USING HINT = 'only the RSVPing user can change their message, guest names, or rsvp reason';
      END IF;
    END IF;

    RETURN NEW;
END;
$function$;
REVOKE ALL ON FUNCTION public.fn_enforce_home_rsvp_field_permissions FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.fn_enforce_home_rsvp_field_permissions TO service_role;
CREATE OR REPLACE FUNCTION public.hg_refresh_offers(p_game uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
DECLARE g record; q record; slot record; room integer; now_at timestamptz;
BEGIN
 SELECT e.*,h.owner_id,h.is_active,r.layouts,coalesce(r.offer_minutes,10) mins,coalesce(r.paused,false) paused,
   coalesce(r.allocation,'fifo') allocation,coalesce(r.rolling,false) rolling
 INTO g FROM public.commander_home_games e JOIN public.commander_home_groups h ON h.id=e.group_id
 LEFT JOIN public.hg_game_seat_rules r ON r.game_id=e.id WHERE e.id=p_game FOR UPDATE OF e;
 IF NOT FOUND THEN RETURN; END IF;
 IF EXISTS(SELECT 1 FROM public.hg_exchange WHERE game_id=p_game AND state='moving') THEN RETURN; END IF;
 now_at:=clock_timestamp();
 IF g.status NOT IN ('scheduled','confirmed','in_progress') OR NOT g.is_active OR g.rsvps_closed IS TRUE
   OR g.rsvp_closes_at<=now_at THEN
   UPDATE public.hg_seat_queue SET state='cancelled' WHERE game_id=p_game AND state='offered';
   RETURN;
 END IF;
 UPDATE public.hg_seat_queue x SET state='cancelled'
 WHERE x.game_id=p_game AND x.state IN ('waiting','offered') AND x.user_id IS DISTINCT FROM g.owner_id
   AND NOT EXISTS(SELECT 1 FROM public.commander_home_members m WHERE m.group_id=g.group_id
     AND m.user_id=x.user_id AND m.status='approved');
 UPDATE public.hg_seat_queue SET state='expired'
 WHERE game_id=p_game AND state='offered' AND offered_until<=now_at;
 UPDATE public.hg_seat_queue x SET state='waiting',offer_id=NULL,offered_until=NULL,table_id=NULL,seat_number=NULL
 WHERE x.game_id=p_game AND x.state='offered' AND NOT EXISTS(
   SELECT 1 FROM public.commander_home_game_tables t WHERE t.id=x.table_id AND t.game_id=p_game
   AND (t.status='open_for_rsvp' OR (g.rolling AND g.format='cash' AND t.status='running')) AND t.max_seats>=x.seat_number);
 IF g.paused THEN RETURN; END IF;
 SELECT coalesce(g.max_players,100)
   - coalesce((SELECT sum(1+coalesce(v.bringing_guests,0)) FROM public.commander_home_rsvps v
      WHERE v.game_id=p_game AND v.response='yes'),0)
   - coalesce((SELECT sum(1+coalesce(v.bringing_guests,0)) FROM public.hg_seat_queue x
      LEFT JOIN public.commander_home_rsvps v ON v.game_id=x.game_id AND v.user_id=x.user_id
      WHERE x.game_id=p_game AND x.state='offered' AND v.response IS DISTINCT FROM 'yes'),0)
 INTO room;
 FOR q IN
   SELECT x.id,x.user_id,p.preferred,p.near_friends,p.accessible,CASE WHEN v.response='yes' THEN 0 ELSE 1+coalesce(v.bringing_guests,0) END needed
   FROM public.hg_seat_queue x
   LEFT JOIN public.hg_seat_preferences p ON p.group_id=g.group_id AND p.user_id=x.user_id
   LEFT JOIN public.commander_home_rsvps v ON v.game_id=x.game_id AND v.user_id=x.user_id
   LEFT JOIN LATERAL (
     SELECT count(*) AS visits FROM public.commander_home_games prior
      JOIN public.commander_home_rsvps was ON was.game_id=prior.id AND was.user_id=x.user_id
      WHERE g.allocation IN ('regular','rotate','early') AND prior.group_id=g.group_id AND prior.status='completed'
        AND prior.scheduled_date BETWEEN current_date-90 AND current_date AND was.checked_in_at IS NOT NULL
   ) history ON true
   WHERE x.game_id=p_game AND x.state='waiting' AND (g.allocation<>'approval' OR x.approved_at IS NOT NULL)
     AND (g.allocation<>'early' OR history.visits>0)
     AND (x.user_id=g.owner_id OR EXISTS(SELECT 1 FROM public.commander_home_members m WHERE m.group_id=g.group_id
       AND m.user_id=x.user_id AND m.status='approved' AND m.banned_at IS NULL))
     AND NOT EXISTS(
     SELECT 1 FROM public.commander_home_seat_reservations s WHERE s.seat_event_id=p_game
       AND s.user_id=x.user_id AND NOT s.is_guest AND s.status IN ('reserved','seated'))
   ORDER BY CASE g.allocation WHEN 'draw' THEN md5(x.id::text||p_game::text) END,
      CASE g.allocation WHEN 'rotate' THEN history.visits WHEN 'regular' THEN -history.visits END,
      x.joined_at,x.id FOR UPDATE OF x
 LOOP
   IF q.needed>room THEN CONTINUE; END IF;
   SELECT t.id,n INTO slot FROM public.commander_home_game_tables t
   CROSS JOIN LATERAL generate_series(1,t.max_seats) n
   WHERE t.game_id=p_game AND (t.status='open_for_rsvp' OR (g.rolling AND g.format='cash' AND t.status='running'))
   AND NOT EXISTS(SELECT 1 FROM public.commander_home_seats s WHERE s.table_id=t.id AND s.seat_number=n AND s.status<>'empty')
   AND NOT EXISTS(SELECT 1 FROM public.commander_home_seat_reservations s
      WHERE s.table_id=t.id AND s.seat_number=n AND s.status IN ('reserved','seated'))
   AND NOT EXISTS(SELECT 1 FROM public.hg_seat_queue x WHERE x.table_id=t.id AND x.seat_number=n AND x.state IN ('offered','claiming'))
   -- Keep queue priority intact. Rank available seats only after selecting the player.
   ORDER BY coalesce(q.accessible AND (g.layouts->(t.id::text)->'accessible') @> to_jsonb(n),false) DESC,
     coalesce(q.near_friends AND EXISTS(SELECT 1 FROM public.commander_home_seat_reservations r
       WHERE r.table_id=t.id AND r.status IN ('reserved','seated') AND NOT r.is_guest
         AND abs(n-r.seat_number) IN (1,t.max_seats-1) AND EXISTS(SELECT 1 FROM public.friendships f WHERE f.status='accepted'
           AND ((f.user_id=q.user_id AND f.friend_id=r.user_id) OR (f.friend_id=q.user_id AND f.user_id=r.user_id)))),false) DESC,
     (n=q.preferred) DESC NULLS LAST,t.table_number,n LIMIT 1;
   IF NOT FOUND THEN EXIT; END IF;
   UPDATE public.hg_seat_queue SET state='offered',offer_id=gen_random_uuid(),
     offered_until=least(now_at+make_interval(mins=>g.mins),g.rsvp_closes_at),
     table_id=slot.id,seat_number=slot.n WHERE id=q.id;
   room:=room-q.needed;
 END LOOP;
END $function$;
REVOKE ALL ON FUNCTION public.hg_refresh_offers FROM PUBLIC;
CREATE OR REPLACE FUNCTION smarter_private.hg_floor_host(p_game uuid, p_actor uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  e record;
  starts timestamptz;
BEGIN
  IF p_game IS NULL OR p_actor IS NULL THEN RETURN false; END IF;
  SELECT g.id, g.group_id, g.host_id, g.status, g.scheduled_date, g.start_time,
         g.timezone AS game_zone, h.owner_id, h.is_active, h.timezone AS group_zone
    INTO e
    FROM public.commander_home_games g
    JOIN public.commander_home_groups h ON h.id = g.group_id
   WHERE g.id = p_game;
  IF NOT FOUND OR e.is_active IS NOT TRUE THEN RETURN false; END IF;
  IF p_actor = e.owner_id OR p_actor = e.host_id THEN RETURN true; END IF;
  IF EXISTS (
    SELECT 1 FROM public.commander_home_members m
     WHERE m.group_id = e.group_id AND m.user_id = p_actor
       AND m.status = 'approved' AND m.banned_at IS NULL
       AND (m.role = 'admin' OR m.can_host IS TRUE)
  ) THEN
    RETURN true;
  END IF;
  starts := (e.scheduled_date + coalesce(e.start_time, time '19:00'))
    AT TIME ZONE coalesce(nullif(e.game_zone, ''), nullif(e.group_zone, ''), 'America/Chicago');
  IF (e.status = 'in_progress' OR (e.status IN ('scheduled', 'confirmed') AND starts + interval '12 hours' > now()))
     AND EXISTS (
       SELECT 1 FROM public.hg_plans p
         JOIN public.commander_home_members m ON m.group_id = e.group_id AND m.user_id = p_actor
        WHERE p.game_id = e.id AND p.helper = p_actor
          AND m.status = 'approved' AND m.banned_at IS NULL
     ) THEN
    RETURN true;
  END IF;
  RETURN false;
END
$function$;
REVOKE ALL ON FUNCTION smarter_private.hg_floor_host FROM PUBLIC;
CREATE OR REPLACE FUNCTION smarter_private.hg_is_fixture_group(p_group uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
 SELECT EXISTS (SELECT 1 FROM public.commander_home_groups g JOIN auth.users u ON u.id = g.owner_id
  WHERE g.id = p_group AND g.settings->>'qualification_fixture' = 'true'
    AND u.raw_app_meta_data->>'home_games_qualification_fixture' = 'true')
$function$;
REVOKE ALL ON FUNCTION smarter_private.hg_is_fixture_group FROM PUBLIC;
CREATE OR REPLACE FUNCTION public.fn_players_are_blocked(p_a uuid, p_b uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  SELECT EXISTS (SELECT 1 FROM public.blocked_users b
                  WHERE (b.blocker_id = p_a AND b.blocked_id = p_b)
                     OR (b.blocker_id = p_b AND b.blocked_id = p_a));
$function$;
REVOKE ALL ON FUNCTION public.fn_players_are_blocked FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.fn_players_are_blocked TO service_role;
CREATE OR REPLACE FUNCTION public.fn_generate_recurring_home_games()
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
DECLARE
  g record;
  calendar jsonb;
  weekdays text[];
  local_day date;
  candidate date;
  anchor_day date;
  wall_time timestamp;
  game_id uuid;
  generated integer := 0;
  skipped integer := 0;
  failed integer := 0;
BEGIN
  -- Serialize cooperating runs. The existing unique active group/date index
  -- arbitrates a simultaneous manual creation.
  PERFORM pg_advisory_xact_lock(hashtextextended('public.fn_generate_recurring_home_games',0));
  FOR g IN SELECT h.* FROM public.commander_home_groups h
    WHERE h.is_active AND h.auto_generate_games
      AND h.frequency IN ('weekly','biweekly','monthly')
      AND h.typical_time IS NOT NULL AND h.typical_day IS NOT NULL
      AND h.last_activity_at > now() - interval '60 days'
    ORDER BY h.id FOR UPDATE OF h
  LOOP
    BEGIN
      local_day := (now() AT TIME ZONE g.timezone)::date;
      calendar := coalesce(g.settings->'home_calendar_v1','{}'::jsonb);
      weekdays := regexp_split_to_array(lower(btrim(g.typical_day)), '[[:space:]]*,[[:space:]]*');
      IF local_day IS NULL OR g.owner_id IS NULL OR g.typical_time >= time '24:00'
        OR jsonb_typeof(calendar) <> 'object'
        OR jsonb_typeof(coalesce(calendar->'skip','[]'::jsonb)) <> 'array'
        OR NOT weekdays <@ ARRAY['sunday','monday','tuesday','wednesday','thursday','friday','saturday',
            'sun','mon','tue','tues','wed','thu','thur','thurs','fri','sat']
        OR NOT EXISTS (SELECT 1 FROM public.commander_home_members m WHERE m.group_id=g.id
          AND m.user_id=g.owner_id AND m.status='approved' AND m.banned_at IS NULL)
      THEN
        skipped := skipped+1;
        CONTINUE;
      END IF;
      anchor_day := coalesce((calendar->>'anchor')::date,(g.created_at AT TIME ZONE g.timezone)::date);
      IF anchor_day IS NULL THEN RAISE EXCEPTION 'Missing Calendar Anchor'; END IF;
    EXCEPTION WHEN OTHERS THEN
      failed := failed+1;
      RAISE WARNING 'Invalid Home Games calendar for group %, SQLSTATE %',g.id,SQLSTATE;
      CONTINUE;
    END;

    FOR offset_days IN 1..(7*least(12,greatest(1,coalesce(g.auto_generate_weeks_ahead,4)))) LOOP
      candidate := local_day + offset_days;
      IF candidate < anchor_day OR NOT EXISTS (
        SELECT 1 FROM unnest(weekdays) AS w(day_name)
        WHERE left(w.day_name,3) = (ARRAY['sun','mon','tue','wed','thu','fri','sat'])[extract(dow FROM candidate)::int+1]
      ) THEN CONTINUE; END IF;
      -- Every other Monday-based week, or the same ordinal weekday each
      -- calendar month. A missing fifth weekday is never rolled forward.
      IF g.frequency='biweekly' AND
        (date_trunc('week',candidate::timestamp)::date-date_trunc('week',anchor_day::timestamp)::date)%14<>0
        THEN CONTINUE; END IF;
      IF g.frequency='monthly' AND (extract(day FROM candidate)::int-1)/7<>(extract(day FROM anchor_day)::int-1)/7
        THEN CONTINUE; END IF;
      wall_time := candidate + g.typical_time;
      IF (calendar->'skip') ? to_char(candidate,'YYYY-MM-DD')
         OR ((wall_time AT TIME ZONE g.timezone) AT TIME ZONE g.timezone) <> wall_time
         OR EXISTS (SELECT 1 FROM public.commander_home_games e WHERE e.group_id=g.id AND e.scheduled_date=candidate)
      THEN
        skipped := skipped+1;
        CONTINUE;
      END IF;
      BEGIN
        INSERT INTO public.commander_home_games
          (group_id,host_id,title,game_type,stakes,format,buyin_min,buyin_max,
           scheduled_date,start_time,timezone,max_players,min_players,status,address_visible_to)
        VALUES (g.id,g.owner_id,'Home Game - '||to_char(candidate,'Mon DD'),
          coalesce(nullif(btrim(g.default_game_type),''),'nlhe'),g.default_stakes,'cash',
          g.typical_buyin_min,g.typical_buyin_max,candidate,g.typical_time,g.timezone,
          coalesce(g.max_players,9),least(4,coalesce(g.max_players,9)),'scheduled','host')
        ON CONFLICT (group_id,scheduled_date) WHERE status IS DISTINCT FROM 'cancelled' DO NOTHING
        RETURNING id INTO game_id;
        IF game_id IS NULL THEN skipped:=skipped+1; CONTINUE; END IF;
        INSERT INTO public.commander_home_audit_log(group_id,actor_id,target_type,target_id,action,metadata)
        VALUES(g.id,NULL,'game',game_id,'auto_generated',
          jsonb_build_object('source','recurring_cron','scheduled_date',candidate,'week',1+(offset_days-1)/7));
        generated := generated+1;
      EXCEPTION WHEN OTHERS THEN
        -- The insert and audit roll back together. One invalid room cannot
        -- starve every other room or leak its free text to the job log.
        failed := failed+1;
        RAISE WARNING 'Home Games generation failed for group %, SQLSTATE %',g.id,SQLSTATE;
        EXIT;
      END;
    END LOOP;
  END LOOP;
  RETURN jsonb_build_object('success',failed=0,'generated',generated,'skipped',skipped,'failed',failed,'run_at',now());
END;
$function$;
REVOKE ALL ON FUNCTION public.fn_generate_recurring_home_games FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.fn_generate_recurring_home_games TO service_role;
CREATE OR REPLACE FUNCTION public.fn_home_game_auto_complete()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
    v_completed int := 0;
    v_game      RECORD;
BEGIN
    -- Flip to completed if: status in scheduled/confirmed AND 
    -- (scheduled_date + COALESCE(end_time, 3am_next_day) + 6h) < NOW()
    FOR v_game IN
        SELECT * FROM commander_home_games
         WHERE status IN ('scheduled','confirmed','in_progress')
           AND (
               scheduled_date + COALESCE(end_time, TIME '03:00') 
                 + INTERVAL '6 hours'
                 + CASE WHEN end_time IS NULL OR end_time < TIME '06:00' 
                        THEN INTERVAL '1 day' ELSE INTERVAL '0 day' END
               ) < NOW()
    LOOP
        -- Use SECURITY DEFINER path through direct UPDATE (skip the complete_home_game RPC 
        -- because it wants auth.uid(); this is cron context)
        UPDATE commander_home_games 
           SET status = 'completed', updated_at = NOW()
         WHERE id = v_game.id;

        -- Bump group's games_hosted
        UPDATE commander_home_groups 
           SET games_hosted = COALESCE(games_hosted, 0) + 1
         WHERE id = v_game.group_id;

        -- Mark flakes
        UPDATE commander_home_rsvps
           SET flaked = true
         WHERE game_id = v_game.id 
           AND response = 'yes' 
           AND checked_in_at IS NULL;

        -- Increment attended for checked-in members
        UPDATE commander_home_members m
           SET games_attended = COALESCE(m.games_attended, 0) + 1,
               last_attended  = NOW()
          FROM commander_home_rsvps r
         WHERE r.game_id = v_game.id AND r.user_id = m.user_id
           AND m.group_id = v_game.group_id AND r.checked_in_at IS NOT NULL;

        INSERT INTO commander_home_audit_log (group_id, actor_id, target_type, target_id, action, metadata)
        VALUES (v_game.group_id, NULL, 'game', v_game.id, 'auto_completed',
                jsonb_build_object('source', 'cron', 'scheduled_date', v_game.scheduled_date));

        v_completed := v_completed + 1;
    END LOOP;

    RETURN jsonb_build_object(
        'success', true,
        'completed_count', v_completed,
        'run_at', NOW()
    );
END;
$function$;
REVOKE ALL ON FUNCTION public.fn_home_game_auto_complete FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.fn_home_game_auto_complete TO service_role;
CREATE OR REPLACE FUNCTION public.hg_general_area(p_group uuid)
 RETURNS numeric[]
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  SELECT ARRAY[round(g.latitude::numeric * 200) / 200, round(g.longitude::numeric * 200) / 200]
    FROM public.commander_home_groups g
   WHERE g.id = p_group AND g.is_active AND g.is_private IS FALSE
     AND g.latitude BETWEEN -90 AND 90 AND g.longitude BETWEEN -180 AND 180
$function$;
REVOKE ALL ON FUNCTION public.hg_general_area FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.hg_general_area TO anon, authenticated, service_role;
CREATE OR REPLACE FUNCTION public.fn_hg_trg_bump_activity()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_group_id uuid;
BEGIN
  v_group_id := COALESCE(
    (CASE WHEN TG_OP = 'DELETE' THEN OLD.group_id ELSE NEW.group_id END)
  );
  IF v_group_id IS NOT NULL THEN
    UPDATE public.commander_home_groups
       SET last_activity_at = NOW()
     WHERE id = v_group_id
       AND (last_activity_at IS NULL OR last_activity_at < NOW());
  END IF;
  RETURN COALESCE(NEW, OLD);
END;
$function$;
REVOKE ALL ON FUNCTION public.fn_hg_trg_bump_activity FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.fn_hg_trg_bump_activity TO service_role;
CREATE OR REPLACE FUNCTION public.geocode_us_city(p_city text, p_state text)
 RETURNS TABLE(lat numeric, lng numeric)
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO 'public'
AS $function$
BEGIN
  RETURN QUERY
  WITH cities(city, state, lat, lng) AS (VALUES
    -- Top 120 US cities by population + notable poker metros
    ('New York', 'NY', 40.7128::numeric, -74.0060::numeric),
    ('Los Angeles', 'CA', 34.0522, -118.2437),
    ('Chicago', 'IL', 41.8781, -87.6298),
    ('Houston', 'TX', 29.7604, -95.3698),
    ('Phoenix', 'AZ', 33.4484, -112.0740),
    ('Philadelphia', 'PA', 39.9526, -75.1652),
    ('San Antonio', 'TX', 29.4241, -98.4936),
    ('San Diego', 'CA', 32.7157, -117.1611),
    ('Dallas', 'TX', 32.7767, -96.7970),
    ('San Jose', 'CA', 37.3382, -121.8863),
    ('Austin', 'TX', 30.2672, -97.7431),
    ('Jacksonville', 'FL', 30.3322, -81.6557),
    ('Fort Worth', 'TX', 32.7555, -97.3308),
    ('Columbus', 'OH', 39.9612, -82.9988),
    ('Charlotte', 'NC', 35.2271, -80.8431),
    ('Indianapolis', 'IN', 39.7684, -86.1581),
    ('San Francisco', 'CA', 37.7749, -122.4194),
    ('Seattle', 'WA', 47.6062, -122.3321),
    ('Denver', 'CO', 39.7392, -104.9903),
    ('Washington', 'DC', 38.9072, -77.0369),
    ('Nashville', 'TN', 36.1627, -86.7816),
    ('Oklahoma City', 'OK', 35.4676, -97.5164),
    ('El Paso', 'TX', 31.7619, -106.4850),
    ('Boston', 'MA', 42.3601, -71.0589),
    ('Portland', 'OR', 45.5152, -122.6784),
    ('Las Vegas', 'NV', 36.1699, -115.1398),
    ('Detroit', 'MI', 42.3314, -83.0458),
    ('Memphis', 'TN', 35.1495, -90.0490),
    ('Louisville', 'KY', 38.2527, -85.7585),
    ('Baltimore', 'MD', 39.2904, -76.6122),
    ('Milwaukee', 'WI', 43.0389, -87.9065),
    ('Albuquerque', 'NM', 35.0844, -106.6504),
    ('Tucson', 'AZ', 32.2226, -110.9747),
    ('Fresno', 'CA', 36.7378, -119.7871),
    ('Sacramento', 'CA', 38.5816, -121.4944),
    ('Mesa', 'AZ', 33.4152, -111.8315),
    ('Kansas City', 'MO', 39.0997, -94.5786),
    ('Atlanta', 'GA', 33.7490, -84.3880),
    ('Omaha', 'NE', 41.2565, -95.9345),
    ('Colorado Springs', 'CO', 38.8339, -104.8214),
    ('Raleigh', 'NC', 35.7796, -78.6382),
    ('Long Beach', 'CA', 33.7701, -118.1937),
    ('Virginia Beach', 'VA', 36.8529, -75.9780),
    ('Miami', 'FL', 25.7617, -80.1918),
    ('Oakland', 'CA', 37.8044, -122.2712),
    ('Minneapolis', 'MN', 44.9778, -93.2650),
    ('Tulsa', 'OK', 36.1540, -95.9928),
    ('Bakersfield', 'CA', 35.3733, -119.0187),
    ('Wichita', 'KS', 37.6872, -97.3301),
    ('Arlington', 'TX', 32.7357, -97.1081),
    ('Aurora', 'CO', 39.7294, -104.8319),
    ('Tampa', 'FL', 27.9506, -82.4572),
    ('New Orleans', 'LA', 29.9511, -90.0715),
    ('Cleveland', 'OH', 41.4993, -81.6944),
    ('Anaheim', 'CA', 33.8366, -117.9143),
    ('Honolulu', 'HI', 21.3069, -157.8583),
    ('Santa Ana', 'CA', 33.7455, -117.8677),
    ('Riverside', 'CA', 33.9806, -117.3755),
    ('Corpus Christi', 'TX', 27.8006, -97.3964),
    ('Lexington', 'KY', 38.0406, -84.5037),
    ('Stockton', 'CA', 37.9577, -121.2908),
    ('Henderson', 'NV', 36.0395, -114.9817),
    ('Saint Paul', 'MN', 44.9537, -93.0900),
    ('St. Paul', 'MN', 44.9537, -93.0900),
    ('Cincinnati', 'OH', 39.1031, -84.5120),
    ('St. Louis', 'MO', 38.6270, -90.1994),
    ('Saint Louis', 'MO', 38.6270, -90.1994),
    ('Pittsburgh', 'PA', 40.4406, -79.9959),
    ('Greensboro', 'NC', 36.0726, -79.7920),
    ('Lincoln', 'NE', 40.8136, -96.7026),
    ('Anchorage', 'AK', 61.2181, -149.9003),
    ('Plano', 'TX', 33.0198, -96.6989),
    ('Orlando', 'FL', 28.5383, -81.3792),
    ('Irvine', 'CA', 33.6846, -117.8265),
    ('Newark', 'NJ', 40.7357, -74.1724),
    ('Durham', 'NC', 35.9940, -78.8986),
    ('Chula Vista', 'CA', 32.6401, -117.0842),
    ('Toledo', 'OH', 41.6528, -83.5379),
    ('Fort Wayne', 'IN', 41.0793, -85.1394),
    ('St. Petersburg', 'FL', 27.7676, -82.6403),
    ('Laredo', 'TX', 27.5306, -99.4803),
    ('Jersey City', 'NJ', 40.7178, -74.0431),
    ('Chandler', 'AZ', 33.3062, -111.8413),
    ('Madison', 'WI', 43.0731, -89.4012),
    ('Lubbock', 'TX', 33.5779, -101.8552),
    ('Scottsdale', 'AZ', 33.4942, -111.9261),
    ('Reno', 'NV', 39.5296, -119.8138),
    ('Buffalo', 'NY', 42.8864, -78.8784),
    ('Gilbert', 'AZ', 33.3528, -111.7890),
    ('Glendale', 'AZ', 33.5387, -112.1860),
    ('North Las Vegas', 'NV', 36.1989, -115.1175),
    ('Winston-Salem', 'NC', 36.0999, -80.2442),
    ('Chesapeake', 'VA', 36.7682, -76.2875),
    ('Norfolk', 'VA', 36.8508, -76.2859),
    ('Fremont', 'CA', 37.5485, -121.9886),
    ('Garland', 'TX', 32.9126, -96.6389),
    ('Irving', 'TX', 32.8140, -96.9489),
    ('Hialeah', 'FL', 25.8576, -80.2781),
    ('Richmond', 'VA', 37.5407, -77.4360),
    ('Boise', 'ID', 43.6150, -116.2023),
    ('Spokane', 'WA', 47.6588, -117.4260),
    ('Baton Rouge', 'LA', 30.4515, -91.1871),
    ('Tacoma', 'WA', 47.2529, -122.4443),
    ('San Bernardino', 'CA', 34.1083, -117.2898),
    ('Modesto', 'CA', 37.6391, -120.9969),
    ('Fontana', 'CA', 34.0922, -117.4350),
    ('Des Moines', 'IA', 41.5868, -93.6250),
    ('Moreno Valley', 'CA', 33.9425, -117.2297),
    ('Santa Clarita', 'CA', 34.3917, -118.5426),
    ('Fayetteville', 'NC', 35.0527, -78.8784),
    ('Birmingham', 'AL', 33.5186, -86.8104),
    ('Oxnard', 'CA', 34.1975, -119.1771),
    ('Rochester', 'NY', 43.1566, -77.6088),
    ('Port St. Lucie', 'FL', 27.2730, -80.3582),
    ('Grand Rapids', 'MI', 42.9634, -85.6681),
    ('Huntsville', 'AL', 34.7304, -86.5861),
    ('Salt Lake City', 'UT', 40.7608, -111.8910),
    ('Frisco', 'TX', 33.1507, -96.8236),
    ('Yonkers', 'NY', 40.9312, -73.8987),
    ('Amarillo', 'TX', 35.2220, -101.8313),
    ('Glendale', 'CA', 34.1425, -118.2551),
    ('Huntington Beach', 'CA', 33.6595, -117.9988),
    ('McKinney', 'TX', 33.1972, -96.6397),
    ('Montgomery', 'AL', 32.3792, -86.3077),
    ('Augusta', 'GA', 33.4735, -82.0105),
    ('Akron', 'OH', 41.0814, -81.5190),
    ('Little Rock', 'AR', 34.7465, -92.2896),
    ('Tallahassee', 'FL', 30.4383, -84.2807),
    ('Providence', 'RI', 41.8240, -71.4128),
    ('Knoxville', 'TN', 35.9606, -83.9207),
    ('Grand Prairie', 'TX', 32.7460, -96.9978),
    ('Worcester', 'MA', 42.2626, -71.8023),
    ('Oceanside', 'CA', 33.1959, -117.3795),
    ('Chattanooga', 'TN', 35.0456, -85.3097),
    ('Overland Park', 'KS', 38.9822, -94.6708),
    ('Bridgeport', 'CT', 41.1865, -73.1952),
    ('Fort Lauderdale', 'FL', 26.1224, -80.1373)
  )
  SELECT c.lat, c.lng FROM cities c
  WHERE lower(trim(c.city)) = lower(trim(p_city))
    AND upper(trim(c.state)) = upper(trim(p_state))
  LIMIT 1;
END;
$function$;
CREATE OR REPLACE FUNCTION public.update_home_game_rsvp_counts()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  UPDATE commander_home_games
     SET rsvp_yes = (SELECT COUNT(*) FROM commander_home_rsvps
                      WHERE game_id = COALESCE(NEW.game_id, OLD.game_id) AND response = 'yes'),
         rsvp_maybe = (SELECT COUNT(*) FROM commander_home_rsvps
                        WHERE game_id = COALESCE(NEW.game_id, OLD.game_id) AND response = 'maybe'),
         rsvp_no = (SELECT COUNT(*) FROM commander_home_rsvps
                     WHERE game_id = COALESCE(NEW.game_id, OLD.game_id) AND response = 'no'),
         waitlist_count = (SELECT COUNT(*) FROM commander_home_rsvps
                            WHERE game_id = COALESCE(NEW.game_id, OLD.game_id) AND response = 'waitlist'),
         updated_at = NOW()
   WHERE id = COALESCE(NEW.game_id, OLD.game_id);
  RETURN COALESCE(NEW, OLD);
END;
$function$;
CREATE OR REPLACE FUNCTION public.fn_ca_is_fixture_account(p_user_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT p_user_id IS NOT NULL
    AND NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = p_user_id AND COALESCE(p.is_horse, false))
    AND (
      p_user_id::text LIKE '00000000-0000-0000-0000-%'
      OR EXISTS (SELECT 1 FROM public.ca_cert_accounts c WHERE c.user_id = p_user_id AND c.active)
      OR EXISTS (SELECT 1 FROM auth.users u WHERE u.id = p_user_id AND u.email LIKE '%.invalid')
    );
$function$;
CREATE OR REPLACE FUNCTION public.fn_notification_type_pref_key(p_type text)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE PARALLEL SAFE
 SET search_path TO 'pg_catalog'
AS $function$
  SELECT m.pref_key
  FROM (VALUES
      ('new_message', 'new_message'),
      ('incoming_call', 'incoming_call'),
      ('missed_call', 'missed_call'),
      ('friend_request', 'friend_request'),
      ('friend_accept', 'friend_accept'),
      ('new_follow', 'new_follow'),
      ('like', 'like'),
      ('comment', 'comment'),
      ('mention', 'mention'),
      ('live', 'live'),
      ('live_invite', 'live_invite'),
      ('live_gift', 'live_gift'),
      ('video_library_upload', 'video_library_upload'),
      ('home_game_new', 'home_game_new'),
      ('home_game_rsvp', 'home_game_rsvp'),
      ('home_game_reminder', 'home_game_reminder'),
      ('home_game_cancelled', 'home_game_cancelled'),
      ('home_group_announcement', 'home_group_announcement'),
      ('home_group_friend_joined', 'home_group_friend_joined'),
      ('home_group_request', 'home_group_request'),
      ('club_announcement', 'club_announcement'),
      ('table_invite', 'table_invite'),
      ('seat_open', 'seat_open'),
      ('tournament_starting', 'tournament_starting'),
      ('nightly_invites', 'nightly_invites'),
      ('trivia_challenges', 'trivia_challenges'),
      ('late_reg_closing', 'late_reg_closing'),
      ('venue_alert', 'venue_alert'),
      ('personal_assistant_audit_complete', 'personal_assistant_audit_complete'),
      ('personal_assistant_review_due', 'personal_assistant_review_due'),
      ('personal_assistant_weekly_digest', 'personal_assistant_weekly_digest'),
      ('diamond_received', 'diamond_received'),
      ('bonus', 'bonus'),
      ('achievement', 'achievement'),
      ('daily_challenge', 'daily_challenge'),
      ('academy_reminder', 'academy_reminder'),
      ('vip', 'vip'),
      ('venue_claim', 'venue_claim'),
      ('system', 'system'),
      ('cashier', 'cashier'),
      ('home_game_late', 'home_game_rsvp'),
      ('home_game_live', 'live'),
      ('home_game_new_followed', 'home_game_new'),
      ('home_game_seat', 'home_game_rsvp'),
      ('home_game_table', 'home_group_announcement'),
      ('home_game_waitlist_promoted', 'home_game_rsvp'),
      ('trivia_challenge_accepted', 'trivia_challenges'),
      ('trivia_challenge_received', 'trivia_challenges'),
      ('message', 'new_message'),
      ('dm', 'new_message'),
      ('messenger_message', 'new_message'),
      ('call_incoming', 'incoming_call'),
      ('call_missed', 'missed_call'),
      ('friend_accepted', 'friend_accept'),
      ('follow', 'new_follow'),
      ('follow_request', 'new_follow'),
      ('page_like', 'like'),
      ('post_like', 'like'),
      ('home_post_like', 'like'),
      ('page_comment', 'comment'),
      ('post_comment', 'comment'),
      ('reply', 'comment'),
      ('home_post_comment', 'comment'),
      ('page_mention', 'mention'),
      ('tag', 'mention'),
      ('reel_like', 'like'),
      ('reel_comment', 'comment'),
      ('live_started', 'live'),
      ('going_live', 'live'),
      ('home_game_rsvp_confirmed', 'home_game_rsvp'),
      ('home_game_new_follower', 'home_group_friend_joined'),
      ('home_game_host_broadcast', 'home_group_announcement'),
      ('home_group_announcement_followed', 'home_group_announcement'),
      ('home_group_approved', 'home_group_request'),
      ('home_group_pending_request', 'home_group_request'),
      ('home_group_banned', 'home_group_request'),
      ('home_group_hidden', 'home_group_request'),
      ('home_group_stale_warning', 'home_group_request'),
      ('home_badges_earned', 'achievement'),
      ('venue_claim_approved', 'venue_claim'),
      ('vip_lapse', 'vip'),
      ('vip_stipend', 'vip'),
      ('page_completion_nudge', 'system'),
      ('welcome_back_chips', 'bonus'),
      ('promo_play_through', 'bonus'),
      ('welcome_back_club_nudge', 'bonus'),
      ('welcome_back_play_nudge', 'bonus'),
      ('ticket_received', 'bonus'),
      ('ticket_cancelled', 'bonus'),
      ('late_reg', 'late_reg_closing'),
      ('game_threshold', 'venue_alert'),
      ('geofence_alert', 'venue_alert'),
      ('pnm_follow_update', 'venue_alert'),
      ('page_update', 'venue_alert'),
      ('waitlist_seat_open', 'seat_open'),
      ('waitlist_offer_expired', 'seat_open'),
      ('waitlist_ready', 'seat_open'),
      ('seat_available', 'seat_open'),
      ('cashout_request', 'cashier'),
      ('cashout_request_escrow', 'cashier'),
      ('cashout_overdue', 'cashier'),
      ('cashout_prebreach_warning', 'cashier'),
      ('cashout_approved', 'cashier'),
      ('cashout_cancelled', 'cashier'),
      ('cashout_denied', 'cashier'),
      ('cashout_expired_refund', 'cashier'),
      ('credit_request', 'cashier'),
      ('credit_approved', 'cashier'),
      ('credit_denied', 'cashier'),
      ('credit_cancelled', 'cashier'),
      ('settlement_dispute_filed', 'cashier'),
      ('dispute_resolved', 'cashier'),
      ('accounting_invoice', 'cashier'),
      ('weekly_rakeback_credit', 'cashier'),
      ('agent_weekly_statement', 'cashier'),
      ('invoice_reminder', 'cashier'),
      ('diamond_spin_settlement', 'cashier'),
      ('diamond_spin_owner_credit', 'cashier'),
      ('chip_request', 'cashier'),
      ('notice_board_mention', 'club_announcement'),
      ('notice_board_reply', 'club_announcement'),
      ('club_invite_joined', 'club_announcement'),
      ('club_join_request', 'club_announcement'),
      ('club_member_left', 'club_announcement'),
      ('club_role_changed', 'club_announcement'),
      ('member_joined', 'club_announcement'),
      ('club_security', 'system'),
      ('tournament_blinding_off', 'tournament_starting'),
      ('tournament_resumed', 'tournament_starting'),
      ('tournament_cash', 'tournament_starting'),
      ('tournament_reminder_15m', 'tournament_starting'),
      ('tournament_reminder_2m', 'tournament_starting'),
      ('trivia_nightly_reminder', 'tournament_starting'),
      ('trivia_round_open', 'tournament_starting'),
      ('trivia_nightly_invite', 'nightly_invites'),
      ('bankroll_challenge_ended', 'daily_challenge'),
      ('rakeback_received', 'cashier'),
      ('settlement', 'cashier'),
      ('financial_attestation', 'cashier'),
      ('accounting_invoice_detail', 'cashier'),
      ('financial_digest', 'cashier'),
      ('club_monthly_pnl', 'cashier'),
      ('financial_incident', 'cashier'),
      ('weekly_payout_report', 'cashier'),
      ('union_statements_issued', 'cashier'),
      ('weekly_horse_promo_report', 'cashier'),
      ('weekly_settlement_summary', 'cashier'),
      ('club_invite_signup', 'club_announcement'),
      ('club_invite_verified', 'club_announcement'),
      ('weekly_wire_published', 'system'),
      ('monthly_magazine_published', 'system'),
      -- Types main named on 2026-12-18 (#13733, #13752); the client map lists them,
      -- so the bell switch governs them here too.
      ('engine_break_failed', 'system'),
      ('engine_break_recovered', 'system'),
      ('estate_digest', 'system'),
      ('financial_incident_resolved', 'cashier'),
      ('guarantee_bank_short', 'cashier'),
      ('guarantee_bank_recovered', 'cashier'),
      ('accounting_correction', 'cashier'),
      ('cashier_cashout', 'cashier'),
      ('cashout_requested', 'cashier'),
      ('credit_limit_change', 'cashier'),
      ('commission_claimed', 'cashier'),
      ('union_invoice', 'cashier'),
      ('union_invoice_disputed', 'cashier'),
      ('relaunch_chips_landed', 'bonus'),
      ('announcement_chips_landed', 'bonus'),
      ('vip_renewal_chips', 'vip'),
      ('bankroll_challenge_completed', 'daily_challenge'),
      ('club_ownership_transferred', 'club_announcement'),
      ('player_announcement', 'club_announcement'),
      ('home_game_digest', 'home_group_announcement'),
      ('venue_claim_rejected', 'venue_claim'),
      ('your_turn', 'seat_open'),
      ('your_turn_reminder', 'seat_open'),
      ('time_bank_active', 'seat_open'),
      ('hand_won', 'achievement'),
      ('hand_of_the_day', 'achievement'),
      ('ban_appeal_approved', 'system'),
      ('ban_appeal_denied', 'system'),
      ('moderation_action', 'system'),
      ('moderation_auto_hide', 'system'),
      ('daily_login', 'bonus'),
      ('streak_reward', 'achievement'),
      ('trivia_entry', 'tournament_starting'),
      ('home_group_ownership_transferred', 'home_group_announcement'),
      ('home_invite_redeemed', 'home_group_friend_joined'),
      ('referral_agent_goal_reached', 'club_announcement'),
      ('agent_upgrade_request', 'club_announcement'),
      ('agent_upgrade_approved', 'club_announcement'),
      ('agent_upgrade_declined', 'club_announcement')
  ) AS m(notification_type, pref_key)
  WHERE m.notification_type = btrim(p_type)
$function$;
CREATE OR REPLACE FUNCTION public.fn_notification_pref_off(p_value jsonb, p_at timestamp with time zone DEFAULT now())
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE PARALLEL SAFE
 SET search_path TO 'pg_catalog'
AS $function$
BEGIN
  IF p_value IS NULL THEN
    RETURN false;
  END IF;
  IF p_value = 'false'::jsonb THEN
    RETURN true;
  END IF;
  IF jsonb_typeof(p_value) = 'string'
     AND (p_value #>> '{}') ~ '^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}(:?\d{2})?)$' THEN
    BEGIN
      RETURN (p_value #>> '{}')::timestamptz > p_at;
    EXCEPTION WHEN OTHERS THEN
      -- Shaped like a time but not one ("2026-13-45T99:99Z"). This runs inside
      -- the BEFORE INSERT trigger, so raising would fail every notification
      -- for the player. A value that cannot be read is on, never silence.
      RETURN false;
    END;
  END IF;
  RETURN false;
END
$function$;
CREATE OR REPLACE FUNCTION public.fn_notification_row_pref_key(p_type text, p_data jsonb)
 RETURNS text
 LANGUAGE sql
 STABLE PARALLEL SAFE
 SET search_path TO 'pg_catalog', 'public'
AS $function$
  SELECT CASE
    WHEN p_data ->> 'source' = 'owner-real-alert'
     AND (p_data ->> 'kind') ~ '^[a-z0-9_]{1,40}$'
      THEN 'ops_' || (p_data ->> 'kind')
    ELSE public.fn_notification_type_pref_key(p_type)
  END
$function$;
CREATE OR REPLACE FUNCTION public.fn_notification_type_turned_off_silences()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  v_key text;
  v_prefs jsonb;
BEGIN
  IF NEW.user_id IS NULL OR NEW.type IS NULL THEN
    RETURN NEW;
  END IF;
  v_key := public.fn_notification_row_pref_key(NEW.type, NEW.data);
  IF v_key IS NULL THEN
    RETURN NEW;
  END IF;
  SELECT np.push_type_prefs INTO v_prefs
    FROM public.notification_preferences np
   WHERE np.user_id = NEW.user_id;
  IF v_prefs IS NULL THEN
    RETURN NEW;
  END IF;
  IF public.fn_notification_pref_off(v_prefs -> v_key) THEN
    -- Stored, never received: read on arrival and marked, so producers that
    -- read their row back stay whole (20261218015640 header). _push keeps it
    -- out of push_outbox (fn_mirror_notification_to_push_outbox).
    NEW.read := true;
    NEW.is_read := true;
    NEW.data := COALESCE(NEW.data, '{}'::jsonb) || jsonb_build_object('turned_off', true);
    IF NEW.data ->> '_push' IS NULL THEN
      NEW.data := NEW.data || jsonb_build_object('_push', 'turned_off');
    END IF;
  ELSIF v_prefs -> ('phone:' || v_key) = 'false'::jsonb
        AND NEW.data ->> '_push' IS NULL THEN
    -- Bell only: listed and unread as usual, never queued for the phone.
    NEW.data := COALESCE(NEW.data, '{}'::jsonb) || jsonb_build_object('_push', 'phone_off');
  END IF;
  RETURN NEW;
END
$function$;
CREATE OR REPLACE FUNCTION public.rpc_hg_claim_seat(p_table_id uuid, p_seat_number integer, p_is_guest boolean DEFAULT false)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_user_id        uuid := auth.uid();
  v_table          RECORD;
  v_group_id       uuid;
  v_reservation_id uuid;
  v_caller_name    text;
  v_guest_name     text;
  v_existing_rsvp  text;
BEGIN
  IF v_user_id IS NULL THEN RAISE EXCEPTION 'AUTH_REQUIRED'; END IF;

  -- Pull the parent game's status and capacity alongside the table.
  SELECT t.id, t.game_id, t.status, t.max_seats,
         g.group_id, g.status AS game_status
    INTO v_table
    FROM public.commander_home_game_tables t
    JOIN public.commander_home_games g ON g.id = t.game_id
   WHERE t.id = p_table_id;

  IF v_table.id IS NULL THEN RAISE EXCEPTION 'TABLE_NOT_FOUND'; END IF;

  -- A retried claim (lost response, double tap, reconnect) for the seat this
  -- member already holds returns that same reservation: never a second row,
  -- never the caller's own seat reported as taken.
  SELECT r.id INTO v_reservation_id
    FROM public.commander_home_seat_reservations r
   WHERE r.table_id = p_table_id AND r.seat_number = p_seat_number
     AND r.status IN ('reserved','seated')
     AND CASE WHEN p_is_guest THEN r.is_guest AND r.claimed_by_user_id = v_user_id
              ELSE NOT r.is_guest AND r.user_id = v_user_id END
     AND (EXISTS (SELECT 1 FROM public.commander_home_members m
                   WHERE m.group_id = v_table.group_id AND m.user_id = v_user_id AND m.status = 'approved')
          OR EXISTS (SELECT 1 FROM public.commander_home_groups h
                   WHERE h.id = v_table.group_id AND h.owner_id = v_user_id));
  IF v_reservation_id IS NOT NULL THEN RETURN v_reservation_id; END IF;

  -- FIX 1: the parent game must still be live. Table status alone is not
  -- sufficient - the two are independent enums with no cascade.
  IF v_table.game_status IS NOT NULL
     AND v_table.game_status IN ('cancelled','completed') THEN
    RAISE EXCEPTION 'GAME_NOT_ACTIVE' USING HINT = v_table.game_status;
  END IF;

  IF v_table.status <> 'open_for_rsvp' THEN
    RAISE EXCEPTION 'TABLE_NOT_OPEN' USING HINT = v_table.status;
  END IF;
  IF p_seat_number < 1 OR p_seat_number > v_table.max_seats THEN
    RAISE EXCEPTION 'SEAT_OUT_OF_BOUNDS';
  END IF;

  v_group_id := v_table.group_id;

  IF NOT EXISTS (
    SELECT 1 FROM public.commander_home_members
     WHERE group_id = v_group_id AND user_id = v_user_id AND status = 'approved'
  ) AND NOT EXISTS (
    SELECT 1 FROM public.commander_home_groups
     WHERE id = v_group_id AND owner_id = v_user_id
  ) THEN
    RAISE EXCEPTION 'NOT_A_MEMBER';
  END IF;

  -- FIX 2: never let a seat claim overwrite a host-set waitlist/decline.
  SELECT response INTO v_existing_rsvp
    FROM public.commander_home_rsvps
   WHERE game_id = v_table.game_id AND user_id = v_user_id;

  IF v_existing_rsvp IN ('waitlist','no') THEN
    RAISE EXCEPTION 'WAITLISTED_CANNOT_SELF_SEAT' USING HINT = v_existing_rsvp;
  END IF;

  IF p_is_guest THEN
    -- BUG-2 fix: truncate caller display name so "{name} + Guest" never
    -- exceeds the 120-char guest_name CHECK constraint. 112 = 120 - 8
    -- (length of " + Guest").
    v_caller_name := LEFT(public.fn_hg_caller_display_name(v_user_id), 112);
    v_guest_name := v_caller_name || ' + Guest';
    BEGIN
      INSERT INTO public.commander_home_seat_reservations
        (table_id, seat_number, user_id, guest_name, is_guest, claimed_by_user_id, status)
      VALUES (p_table_id, p_seat_number, NULL, v_guest_name, true, v_user_id, 'reserved')
      RETURNING id INTO v_reservation_id;
    EXCEPTION WHEN unique_violation THEN
      -- FIX 3: map the storage-layer guards to domain errors.
      IF SQLERRM LIKE '%one_guest_per_user_per_table%' THEN
        RAISE EXCEPTION 'GUEST_ALREADY_CLAIMED';
      ELSE
        RAISE EXCEPTION 'SEAT_TAKEN';
      END IF;
    END;
  ELSE
    BEGIN
      INSERT INTO public.commander_home_seat_reservations
        (table_id, seat_number, user_id, is_guest, claimed_by_user_id, status)
      VALUES (p_table_id, p_seat_number, v_user_id, false, v_user_id, 'reserved')
      RETURNING id INTO v_reservation_id;
    EXCEPTION WHEN unique_violation THEN
      IF SQLERRM LIKE '%user_table_active%' OR SQLERRM LIKE '%one_person_per_event%' THEN
        RAISE EXCEPTION 'ALREADY_AT_TABLE';
      ELSE
        RAISE EXCEPTION 'SEAT_TAKEN';
      END IF;
    END;

    INSERT INTO public.commander_home_rsvps
      (game_id, user_id, response, seat_number, is_confirmed, responded_at)
    VALUES (v_table.game_id, v_user_id, 'yes', p_seat_number, false, now())
    ON CONFLICT (game_id, user_id) DO UPDATE
      SET response = 'yes',
          seat_number = EXCLUDED.seat_number,
          responded_at = now()
      -- Belt-and-braces on FIX 2: even under a concurrent host update, never
      -- flip a waitlist/decline to 'yes' via this path.
      WHERE public.commander_home_rsvps.response NOT IN ('waitlist','no');
  END IF;

  RETURN v_reservation_id;
END $function$;
CREATE TRIGGER aa_hg_direct_write BEFORE INSERT ON public.commander_home_members FOR EACH ROW EXECUTE FUNCTION public.hg_direct_member_insert();
CREATE TRIGGER trg_hg_enforce_rsvp_membership_state BEFORE INSERT OR UPDATE ON public.commander_home_rsvps FOR EACH ROW EXECUTE FUNCTION public.fn_hg_enforce_rsvp_membership_state();
CREATE TRIGGER trg_enforce_home_rsvp_field_permissions BEFORE UPDATE ON public.commander_home_rsvps FOR EACH ROW EXECUTE FUNCTION public.fn_enforce_home_rsvp_field_permissions();
CREATE TRIGGER aa_hg_direct_write BEFORE INSERT ON public.commander_home_rsvps FOR EACH ROW EXECUTE FUNCTION public.hg_direct_rsvp_insert();
CREATE TRIGGER trg_hg_bump_on_game AFTER INSERT OR UPDATE ON public.commander_home_games FOR EACH ROW EXECUTE FUNCTION public.fn_hg_trg_bump_activity();
CREATE TRIGGER trg_hg_bump_on_member AFTER INSERT OR UPDATE ON public.commander_home_members FOR EACH ROW EXECUTE FUNCTION public.fn_hg_trg_bump_activity();
CREATE TRIGGER ab_notification_type_turned_off BEFORE INSERT ON public.notifications FOR EACH ROW EXECUTE FUNCTION public.fn_notification_type_turned_off_silences();
SET check_function_bodies = on;
