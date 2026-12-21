-- Production DDL (pg_dump --schema-only, 2026-12-18) of the tables Home Games round three touches,
-- reduced for a scratch database: no foreign keys, triggers, policies or non-core defaults.
CREATE TABLE public.operational_alert_events (
    id bigint NOT NULL,
    source text NOT NULL,
    event_key text NOT NULL,
    alertname text NOT NULL,
    status text NOT NULL,
    severity text NOT NULL,
    payload jsonb NOT NULL,
    received_at timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    last_received_at timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    delivery_count bigint DEFAULT 1 NOT NULL,
    investigation_status text DEFAULT 'new'::text NOT NULL,
    investigation jsonb DEFAULT '{}'::jsonb NOT NULL,
    investigation_touched_at timestamp with time zone,
    CONSTRAINT operational_alert_events_alertname_check CHECK (((length(alertname) >= 1) AND (length(alertname) <= 240))),
    CONSTRAINT operational_alert_events_event_key_check CHECK (((length(event_key) >= 1) AND (length(event_key) <= 512))),
    CONSTRAINT operational_alert_events_owner_accounting_addressed CHECK (((source <> 'owner-accounting-notifications'::text) OR (NOT ((payload ->> 'target_task_id'::text) IS DISTINCT FROM '01a09b86-5ba8-7290-8657-1041f13dd3ca'::text)) OR ((((id)::text || ':'::text) || md5((payload)::text)) = ANY ('{176726:cc113f38e40a93b8520864eca62e7e3e,227426:b11b3ba5d70fbb126240a3c16283b4bb,231885:c44c78e803cea2d4d603cf96d3583059,232673:c560e82c8f12be3422223ce514d21f05,232709:1bb6ac47e6d8b5f496139c51a6de25d5,233193:c30c48c046eefb23ad1c09b992027db3,238605:8429b853e0f05c64cc1b1025171b9345,239780:df146a7e9f1866ee05749a2c5020e922,241236:5faa9933836e53fb09a5704957d7c22f,243476:f8f6666ce0b8025c69c2d562d6060131,244412:6dc9e61c414b63fd895945d5cf08ee5f,244441:9ce6c8c1c64ed8211f172f0ec3f5ad02,244705:49321089308da0be3bd9f6953241554c,248809:d1ce978c90eea826e6a73a779a80db44,249845:12a5baaf73df3d64a955e3aad453f5f4}'::text[])))),
    CONSTRAINT operational_alert_events_payload_check CHECK (((jsonb_typeof(payload) = 'object'::text) AND (octet_length((payload)::text) <= 262144))),
    CONSTRAINT operational_alert_events_severity_check CHECK (((length(severity) >= 1) AND (length(severity) <= 40))),
    CONSTRAINT operational_alert_events_source_check CHECK (((length(source) >= 1) AND (length(source) <= 120))),
    CONSTRAINT operational_alert_events_status_check CHECK ((status = ANY (ARRAY['firing'::text, 'resolved'::text, 'info'::text])))
)
WITH (autovacuum_vacuum_scale_factor='0.05', autovacuum_analyze_scale_factor='0.02');

CREATE TABLE public.profiles (
    id uuid NOT NULL,
    full_name text,
    display_name text,
    first_name text,
    last_name text,
    username text,
    email text,
    phone text,
    bio text,
    city text,
    state text,
    alias text,
    avatar_url text DEFAULT '/avatars/table/free_ninja@2x.webp'::text,
    role text DEFAULT 'user'::text,
    status text DEFAULT 'active'::text,
    is_vip boolean DEFAULT false,
    is_horse boolean DEFAULT false,
    is_admin boolean DEFAULT false,
    is_online boolean DEFAULT false,
    player_number text,
    diamonds bigint DEFAULT 0 NOT NULL,
    diamond_balance bigint DEFAULT 0,
    diamond_multiplier numeric(3,2) DEFAULT 1.00,
    level integer DEFAULT 1,
    tier text DEFAULT 'Newcomer'::text,
    skill_tier text DEFAULT 'Newcomer'::text,
    login_streak integer DEFAULT 0,
    streak_days integer DEFAULT 0,
    settings jsonb DEFAULT '{}'::jsonb,
    preferences jsonb DEFAULT '{}'::jsonb,
    social_page_id uuid,
    favorite_venue uuid,
    home_poker_club uuid,
    referred_by uuid,
    friends_count integer DEFAULT 0,
    hendon_total_cashes integer DEFAULT 0,
    hendon_total_earnings numeric DEFAULT 0,
    email_verified boolean DEFAULT false,
    phone_verified boolean DEFAULT false,
    onboarding_complete boolean DEFAULT false,
    last_login timestamp with time zone DEFAULT now(),
    last_login_date date DEFAULT CURRENT_DATE,
    last_seen timestamp with time zone DEFAULT now(),
    created_at timestamp with time zone DEFAULT now(),
    updated_at timestamp with time zone DEFAULT now(),
    training_view_mode text DEFAULT 'grid'::text,
    last_trivia_date date,
    trivia_streak integer DEFAULT 0,
    trivia_high_score integer DEFAULT 0,
    total_hands_played integer DEFAULT 0,
    notification_token text,
    referral_code text,
    horse_status character varying DEFAULT 'available'::character varying,
    horse_profile jsonb DEFAULT '{}'::jsonb,
    sounds_enabled boolean DEFAULT true,
    vibrations_enabled boolean DEFAULT true,
    show_stack_bb boolean DEFAULT false,
    birth_year integer,
    favorite_hand_type text DEFAULT 'holdem'::text,
    card_back_preference text DEFAULT 'white'::text,
    country text,
    website text,
    twitter text,
    instagram text,
    hendon_url text,
    favorite_game text,
    favorite_hand text,
    home_casino text,
    cover_photo_url text,
    favorite_hand_plo text,
    app_settings jsonb DEFAULT '{}'::jsonb,
    display_name_preference text DEFAULT 'full_name'::text,
    cover_photo_position text DEFAULT '50% 50%'::text,
    tiktok text,
    telegram text,
    birthday date,
    hendon_biggest_cash numeric,
    use_real_name boolean DEFAULT false,
    streak_count integer DEFAULT 0,
    access_tier text DEFAULT 'Full_Access'::text,
    vip_tier text,
    vip_expires_at timestamp with time zone,
    last_active timestamp with time zone DEFAULT now(),
    poker_near_me_preferences jsonb DEFAULT '{"geofenceAlerts": true, "locationEnabled": true, "showNewcomerFriendly": true}'::jsonb,
    can_review boolean DEFAULT true,
    deleted_reviews_count integer DEFAULT 0,
    kyc_status text DEFAULT 'NONE'::text NOT NULL,
    kyc_provider text,
    kyc_inquiry_id text,
    kyc_completed_at timestamp with time zone,
    kyc_rejection_reason text,
    age_verified boolean DEFAULT false NOT NULL,
    age_verified_at timestamp with time zone,
    jurisdiction_country text,
    mfa_required boolean DEFAULT false NOT NULL,
    hub_preferences jsonb DEFAULT '{}'::jsonb NOT NULL,
    friend_preferences jsonb DEFAULT '{}'::jsonb NOT NULL,
    store_preferences jsonb DEFAULT '{}'::jsonb NOT NULL,
    messenger_preferences jsonb DEFAULT '{}'::jsonb NOT NULL,
    reels_preferences jsonb DEFAULT '{}'::jsonb NOT NULL,
    over_18_attested_at timestamp with time zone,
    jurisdiction_region text,
    jurisdiction_acknowledged_at timestamp with time zone,
    home_games_onboarded_at timestamp with time zone,
    social_profile_completed boolean DEFAULT false NOT NULL,
    is_farming_flagged boolean DEFAULT false,
    stripe_customer_id text,
    club_arena_tos_accepted_at timestamp with time zone,
    bankroll_preferences jsonb,
    memory_games_preferences jsonb,
    news_preferences jsonb,
    video_library_preferences jsonb,
    memory_elo integer,
    arena_avatar_url text DEFAULT '/avatars/table/free_ninja@2x.webp'::text,
    equipped_frame text,
    equipped_aura text,
    use_avatar_as_profile_pic boolean DEFAULT false,
    status_text text,
    player_tags text[] DEFAULT '{}'::text[],
    vip_lifetime_card_purchase_id uuid,
    lifetime_vip_since timestamp with time zone,
    trivia_preferences jsonb DEFAULT '{}'::jsonb NOT NULL,
    trivia_preferences_revision bigint DEFAULT 0 NOT NULL,
    vip_gift_id uuid,
    club_arena_tos_revision text,
    CONSTRAINT profiles_diamonds_nonnegative CHECK ((diamonds >= 0)),
    CONSTRAINT profiles_kyc_provider_check CHECK (((kyc_provider IS NULL) OR (kyc_provider = ANY (ARRAY['persona'::text, 'veriff'::text, 'jumio'::text, 'onfido'::text, 'stub'::text])))),
    CONSTRAINT profiles_kyc_status_check CHECK ((kyc_status = ANY (ARRAY['NONE'::text, 'PENDING'::text, 'APPROVED'::text, 'REJECTED'::text, 'EXPIRED'::text]))),
    CONSTRAINT profiles_trivia_preferences_revision_nonnegative CHECK ((trivia_preferences_revision >= 0))
)
WITH (autovacuum_vacuum_scale_factor='0.02', autovacuum_analyze_scale_factor='0.01', autovacuum_vacuum_cost_delay='2', autovacuum_vacuum_cost_limit='1000');

CREATE TABLE public.notifications (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    type text NOT NULL,
    title text NOT NULL,
    message text,
    data jsonb DEFAULT '{}'::jsonb,
    read boolean DEFAULT false,
    created_at timestamp with time zone DEFAULT now(),
    updated_at timestamp with time zone DEFAULT now(),
    is_read boolean DEFAULT false,
    action_url text,
    metadata jsonb DEFAULT '{}'::jsonb,
    actor_id uuid,
    link text,
    read_at timestamp with time zone
);

CREATE TABLE public.commander_home_games (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    group_id uuid NOT NULL,
    host_id uuid NOT NULL,
    title text,
    description text,
    game_type text DEFAULT 'nlhe'::text NOT NULL,
    stakes text,
    buyin_min integer,
    buyin_max integer,
    scheduled_date date NOT NULL,
    start_time time without time zone NOT NULL,
    end_time time without time zone,
    address text,
    address_visible_to text DEFAULT 'rsvp'::text,
    location_notes text,
    max_players integer DEFAULT 9,
    min_players integer DEFAULT 4,
    rsvp_yes integer DEFAULT 0,
    rsvp_maybe integer DEFAULT 0,
    rsvp_no integer DEFAULT 0,
    waitlist_count integer DEFAULT 0,
    status text DEFAULT 'scheduled'::text NOT NULL,
    allow_guests boolean DEFAULT false,
    guest_limit integer DEFAULT 1,
    food_drinks text,
    special_rules text,
    settings jsonb DEFAULT '{}'::jsonb,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now(),
    schedule_days text[] DEFAULT '{}'::text[],
    social_page_id uuid,
    approximate_lat double precision,
    approximate_lng double precision,
    neighborhood text,
    format text DEFAULT 'cash'::text NOT NULL,
    cover_photo_url text,
    cancelled_at timestamp with time zone,
    cancelled_by uuid,
    cancellation_reason text,
    rsvp_closes_at timestamp with time zone,
    rsvps_closed boolean DEFAULT false,
    notes_for_attendees text,
    timezone text,
    starting_stack integer,
    structure text,
    CONSTRAINT chk_game_addr_visible_to_len CHECK (((address_visible_to IS NULL) OR (length(address_visible_to) <= 64))),
    CONSTRAINT chk_game_address_len CHECK (((address IS NULL) OR (length(address) <= 500))),
    CONSTRAINT chk_game_buyin_max_upper CHECK (((buyin_max IS NULL) OR (buyin_max <= 100000000))),
    CONSTRAINT chk_game_buyin_min_upper CHECK (((buyin_min IS NULL) OR (buyin_min <= 100000000))),
    CONSTRAINT chk_game_cancel_reason_len CHECK (((cancellation_reason IS NULL) OR (length(cancellation_reason) <= 1000))),
    CONSTRAINT chk_game_description_len CHECK (((description IS NULL) OR (length(description) <= 10000))),
    CONSTRAINT chk_game_food_drinks_len CHECK (((food_drinks IS NULL) OR (length(food_drinks) <= 2000))),
    CONSTRAINT chk_game_format_len CHECK (((format IS NULL) OR (length(format) <= 64))),
    CONSTRAINT chk_game_loc_notes_len CHECK (((location_notes IS NULL) OR (length(location_notes) <= 2000))),
    CONSTRAINT chk_game_neighborhood_len CHECK (((neighborhood IS NULL) OR (length(neighborhood) <= 200))),
    CONSTRAINT chk_game_notes_att_len CHECK (((notes_for_attendees IS NULL) OR (length(notes_for_attendees) <= 5000))),
    CONSTRAINT chk_game_special_rules_len CHECK (((special_rules IS NULL) OR (length(special_rules) <= 5000))),
    CONSTRAINT chk_game_stakes_len CHECK (((stakes IS NULL) OR (length(stakes) <= 64))),
    CONSTRAINT chk_game_title_len CHECK (((title IS NULL) OR (length(title) <= 200))),
    CONSTRAINT chk_game_type_len CHECK (((game_type IS NULL) OR (length(game_type) <= 64))),
    CONSTRAINT chk_home_games_buyin_max_nonneg CHECK (((buyin_max IS NULL) OR (buyin_max >= 0))),
    CONSTRAINT chk_home_games_buyin_min_le_max CHECK (((buyin_min IS NULL) OR (buyin_max IS NULL) OR (buyin_min <= buyin_max))),
    CONSTRAINT chk_home_games_buyin_min_nonneg CHECK (((buyin_min IS NULL) OR (buyin_min >= 0))),
    CONSTRAINT chk_home_games_guest_limit CHECK (((guest_limit IS NULL) OR ((guest_limit >= 0) AND (guest_limit <= 10)))),
    CONSTRAINT chk_home_games_max_players CHECK (((max_players IS NULL) OR ((max_players >= 1) AND (max_players <= 100)))),
    CONSTRAINT chk_home_games_min_le_max CHECK (((min_players IS NULL) OR (max_players IS NULL) OR (min_players <= max_players))),
    CONSTRAINT chk_home_games_min_players CHECK (((min_players IS NULL) OR ((min_players >= 0) AND (min_players <= 100)))),
    CONSTRAINT chk_home_games_rsvp_maybe_nonneg CHECK (((rsvp_maybe IS NULL) OR (rsvp_maybe >= 0))),
    CONSTRAINT chk_home_games_rsvp_no_nonneg CHECK (((rsvp_no IS NULL) OR (rsvp_no >= 0))),
    CONSTRAINT chk_home_games_rsvp_yes_nonneg CHECK (((rsvp_yes IS NULL) OR (rsvp_yes >= 0))),
    CONSTRAINT chk_home_games_waitlist_nonneg CHECK (((waitlist_count IS NULL) OR (waitlist_count >= 0))),
    CONSTRAINT commander_home_games_address_visible_to_check CHECK (((address_visible_to IS NULL) OR (address_visible_to = ANY (ARRAY['all'::text, 'rsvp'::text, 'approved'::text])))),
    CONSTRAINT commander_home_games_format_check CHECK ((format = ANY (ARRAY['cash'::text, 'tournament'::text]))),
    CONSTRAINT commander_home_games_status_check CHECK ((status = ANY (ARRAY['draft'::text, 'scheduled'::text, 'confirmed'::text, 'in_progress'::text, 'completed'::text, 'cancelled'::text]))),
    CONSTRAINT commander_home_games_structure_check CHECK (((structure IS NULL) OR (structure = ANY (ARRAY['turbo'::text, 'standard'::text, 'deep'::text, 'bounty'::text, 'rebuy'::text]))))
);

CREATE TABLE public.commander_home_groups (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    name text NOT NULL,
    description text,
    owner_id uuid NOT NULL,
    club_code text,
    invite_code text,
    qr_code_url text,
    is_private boolean DEFAULT true,
    requires_approval boolean DEFAULT true,
    city text,
    state text,
    zip_code text,
    latitude numeric(10,8),
    longitude numeric(11,8),
    default_game_type text DEFAULT 'nlhe'::text,
    default_stakes text,
    typical_buyin_min integer,
    typical_buyin_max integer,
    max_players integer DEFAULT 9,
    typical_day text,
    typical_time time without time zone,
    frequency text,
    member_count integer DEFAULT 1,
    games_hosted integer DEFAULT 0,
    settings jsonb DEFAULT '{}'::jsonb,
    is_active boolean DEFAULT true,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now(),
    cover_photo_url text,
    profile_photo_url text,
    tagline text,
    last_activity_at timestamp with time zone DEFAULT now() NOT NULL,
    inactivity_warning_sent_at timestamp with time zone,
    inactivity_hidden_sent_at timestamp with time zone,
    visibility_override_until timestamp with time zone,
    tags text[] DEFAULT '{}'::text[],
    share_click_count integer DEFAULT 0 NOT NULL,
    view_count integer DEFAULT 0 NOT NULL,
    promoted_to_club_id uuid,
    promotion_requested_at timestamp with time zone,
    promotion_approved_at timestamp with time zone,
    messenger_conversation_id uuid,
    search_vector tsvector,
    auto_generate_games boolean DEFAULT false,
    auto_generate_weeks_ahead integer DEFAULT 4,
    auto_ban_after_flakes integer,
    is_21_plus boolean DEFAULT false,
    is_charity boolean DEFAULT false,
    charity_beneficiary text,
    smoking_policy text,
    quality_score numeric,
    vitality_score numeric,
    vitality_refreshed_at timestamp with time zone,
    timezone text DEFAULT 'America/Chicago'::text NOT NULL,
    vouch_count integer DEFAULT 0 NOT NULL,
    contact_phone text,
    website_url text,
    location_geog text,
    CONSTRAINT chk_group_typical_buyin_max_upper CHECK (((typical_buyin_max IS NULL) OR (typical_buyin_max <= 100000000))),
    CONSTRAINT chk_group_typical_buyin_min_upper CHECK (((typical_buyin_min IS NULL) OR (typical_buyin_min <= 100000000))),
    CONSTRAINT chk_grp_charity_len CHECK (((charity_beneficiary IS NULL) OR (length(charity_beneficiary) <= 200))),
    CONSTRAINT chk_grp_city_len CHECK (((city IS NULL) OR (length(city) <= 100))),
    CONSTRAINT chk_grp_club_code_len CHECK (((club_code IS NULL) OR (length(club_code) <= 64))),
    CONSTRAINT chk_grp_contact_phone_len CHECK (((contact_phone IS NULL) OR (char_length(contact_phone) <= 30))),
    CONSTRAINT chk_grp_default_gtype_len CHECK (((default_game_type IS NULL) OR (length(default_game_type) <= 64))),
    CONSTRAINT chk_grp_default_stakes_len CHECK (((default_stakes IS NULL) OR (length(default_stakes) <= 64))),
    CONSTRAINT chk_grp_description_len CHECK (((description IS NULL) OR (length(description) <= 5000))),
    CONSTRAINT chk_grp_frequency_len CHECK (((frequency IS NULL) OR (length(frequency) <= 100))),
    CONSTRAINT chk_grp_invite_code_len CHECK (((invite_code IS NULL) OR (length(invite_code) <= 64))),
    CONSTRAINT chk_grp_name_len CHECK ((length(name) <= 120)),
    CONSTRAINT chk_grp_smoking_len CHECK (((smoking_policy IS NULL) OR (length(smoking_policy) <= 200))),
    CONSTRAINT chk_grp_state_len CHECK (((state IS NULL) OR (length(state) <= 100))),
    CONSTRAINT chk_grp_tagline_len CHECK (((tagline IS NULL) OR (length(tagline) <= 200))),
    CONSTRAINT chk_grp_typical_day_len CHECK (((typical_day IS NULL) OR (length(typical_day) <= 500))),
    CONSTRAINT chk_grp_website_url_len CHECK (((website_url IS NULL) OR (char_length(website_url) <= 255))),
    CONSTRAINT chk_grp_zip_len CHECK (((zip_code IS NULL) OR (length(zip_code) <= 20))),
    CONSTRAINT chk_home_groups_games_hosted_nonneg CHECK (((games_hosted IS NULL) OR (games_hosted >= 0))),
    CONSTRAINT chk_home_groups_max_players CHECK (((max_players IS NULL) OR ((max_players >= 1) AND (max_players <= 100)))),
    CONSTRAINT chk_home_groups_member_count_nonneg CHECK (((member_count IS NULL) OR (member_count >= 0))),
    CONSTRAINT chk_home_groups_typical_buyin_max_nonneg CHECK (((typical_buyin_max IS NULL) OR (typical_buyin_max >= 0))),
    CONSTRAINT chk_home_groups_typical_buyin_min_le_max CHECK (((typical_buyin_min IS NULL) OR (typical_buyin_max IS NULL) OR (typical_buyin_min <= typical_buyin_max))),
    CONSTRAINT chk_home_groups_typical_buyin_min_nonneg CHECK (((typical_buyin_min IS NULL) OR (typical_buyin_min >= 0))),
    CONSTRAINT commander_home_groups_auto_ban_after_flakes_check CHECK (((auto_ban_after_flakes IS NULL) OR ((auto_ban_after_flakes >= 1) AND (auto_ban_after_flakes <= 20)))),
    CONSTRAINT commander_home_groups_auto_generate_weeks_ahead_check CHECK (((auto_generate_weeks_ahead >= 1) AND (auto_generate_weeks_ahead <= 12))),
    CONSTRAINT commander_home_groups_frequency_check CHECK ((frequency = ANY (ARRAY['weekly'::text, 'biweekly'::text, 'monthly'::text, 'irregular'::text]))),
    CONSTRAINT commander_home_groups_share_click_count_nonneg CHECK (((share_click_count IS NULL) OR (share_click_count >= 0))),
    CONSTRAINT commander_home_groups_smoking_policy_check CHECK (((smoking_policy IS NULL) OR (smoking_policy = ANY (ARRAY['smoking_ok'::text, 'outside_only'::text, 'non_smoking'::text])))),
    CONSTRAINT commander_home_groups_timezone_present CHECK ((btrim(timezone) <> ''::text)),
    CONSTRAINT commander_home_groups_view_count_nonneg CHECK (((view_count IS NULL) OR (view_count >= 0)))
);

CREATE TABLE public.social_pages (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    owner_id uuid,
    page_type text NOT NULL,
    name text NOT NULL,
    slug text,
    description text,
    avatar_url text,
    cover_url text,
    category text DEFAULT 'general'::text,
    website text,
    contact_email text,
    phone text,
    location_city text,
    location_state text,
    location_country text DEFAULT 'US'::text,
    linked_venue_id text,
    linked_entity_type text,
    linked_entity_id text,
    follower_count integer DEFAULT 0,
    post_count integer DEFAULT 0,
    member_count integer DEFAULT 0,
    is_verified boolean DEFAULT false,
    is_public boolean DEFAULT true,
    allow_member_posts boolean DEFAULT true,
    require_post_approval boolean DEFAULT false,
    metadata jsonb DEFAULT '{}'::jsonb,
    created_at timestamp with time zone DEFAULT now(),
    updated_at timestamp with time zone DEFAULT now(),
    view_count integer DEFAULT 0,
    avg_rating numeric(3,2) DEFAULT 0,
    CONSTRAINT ck_home_group_link_is_home_game CHECK (((linked_entity_type IS DISTINCT FROM 'home_group'::text) OR (page_type = 'home_game'::text))),
    CONSTRAINT social_pages_page_type_check CHECK ((page_type = ANY (ARRAY['venue'::text, 'group'::text, 'brand'::text, 'community'::text, 'club'::text, 'home_game'::text, 'charity'::text])))
);

CREATE TABLE public.commander_home_rsvps (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    game_id uuid NOT NULL,
    user_id uuid NOT NULL,
    response text NOT NULL,
    bringing_guests integer DEFAULT 0,
    guest_names text[],
    message text,
    is_confirmed boolean DEFAULT false,
    seat_number integer,
    responded_at timestamp with time zone DEFAULT now(),
    updated_at timestamp with time zone DEFAULT now(),
    checked_in_at timestamp with time zone,
    checked_in_by uuid,
    flaked boolean DEFAULT false,
    final_result_note text,
    reminder_6h_sent_at timestamp with time zone,
    reminder_1h_sent_at timestamp with time zone,
    review_prompt_sent_at timestamp with time zone,
    rsvp_reason text,
    CONSTRAINT chk_home_rsvps_bringing_guests CHECK (((bringing_guests IS NULL) OR ((bringing_guests >= 0) AND (bringing_guests <= 20)))),
    CONSTRAINT chk_rsvp_final_note_len CHECK (((final_result_note IS NULL) OR (length(final_result_note) <= 2000))),
    CONSTRAINT chk_rsvp_message_len CHECK (((message IS NULL) OR (length(message) <= 1000))),
    CONSTRAINT chk_rsvp_response_len CHECK (((response IS NULL) OR (length(response) <= 64))),
    CONSTRAINT commander_home_rsvps_response_check CHECK (((response IS NULL) OR (response = ANY (ARRAY['yes'::text, 'maybe'::text, 'no'::text, 'waitlist'::text])))),
    CONSTRAINT commander_home_rsvps_rsvp_reason_check CHECK (((rsvp_reason IS NULL) OR (length(rsvp_reason) <= 500)))
);

CREATE TABLE public.commander_home_announcement_receipts (
    sender uuid NOT NULL,
    group_id uuid NOT NULL,
    request_key text NOT NULL,
    fingerprint bytea NOT NULL,
    result jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.commander_home_audit_log (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    group_id uuid,
    actor_id uuid,
    target_type text NOT NULL,
    target_id uuid,
    action text NOT NULL,
    metadata jsonb DEFAULT '{}'::jsonb,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT commander_home_audit_log_group_or_user_scope CHECK (((group_id IS NOT NULL) OR (target_type = 'user'::text)))
);

CREATE TABLE public.commander_home_game_tables (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    game_id uuid NOT NULL,
    table_number integer NOT NULL,
    name text,
    game_type text DEFAULT 'NLH'::text NOT NULL,
    stakes text,
    format text DEFAULT 'cash'::text NOT NULL,
    buyin_min integer,
    buyin_max integer,
    max_seats integer DEFAULT 9 NOT NULL,
    status text DEFAULT 'open_for_rsvp'::text NOT NULL,
    is_default boolean DEFAULT false NOT NULL,
    started_at timestamp with time zone,
    ended_at timestamp with time zone,
    created_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT chk_gtable_buyin_max_upper CHECK (((buyin_max IS NULL) OR (buyin_max <= 100000000))),
    CONSTRAINT chk_gtable_buyin_min_upper CHECK (((buyin_min IS NULL) OR (buyin_min <= 100000000))),
    CONSTRAINT chk_gtable_format_len CHECK (((format IS NULL) OR (length(format) <= 64))),
    CONSTRAINT chk_gtable_game_type_len CHECK (((game_type IS NULL) OR (length(game_type) <= 64))),
    CONSTRAINT chk_gtable_name_len CHECK ((length(name) <= 120)),
    CONSTRAINT chk_gtable_stakes_len CHECK (((stakes IS NULL) OR (length(stakes) <= 64))),
    CONSTRAINT chk_home_game_tables_buyin_max_nonneg CHECK (((buyin_max IS NULL) OR (buyin_max >= 0))),
    CONSTRAINT chk_home_game_tables_buyin_min_nonneg CHECK (((buyin_min IS NULL) OR (buyin_min >= 0))),
    CONSTRAINT chk_home_game_tables_table_number CHECK (((table_number >= 1) AND (table_number <= 100))),
    CONSTRAINT commander_home_game_tables_buyin_range_ok CHECK (((buyin_min IS NULL) OR (buyin_max IS NULL) OR (buyin_min <= buyin_max))),
    CONSTRAINT commander_home_game_tables_format_check CHECK ((format = ANY (ARRAY['cash'::text, 'tournament'::text, 'sitngo'::text, 'mixed'::text]))),
    CONSTRAINT commander_home_game_tables_max_seats_check CHECK (((max_seats >= 2) AND (max_seats <= 10))),
    CONSTRAINT commander_home_game_tables_status_check CHECK ((status = ANY (ARRAY['draft'::text, 'open_for_rsvp'::text, 'running'::text, 'ended'::text, 'cancelled'::text])))
);

CREATE TABLE public.commander_home_group_share_log (
    id bigint NOT NULL,
    group_id uuid NOT NULL,
    token_id uuid,
    caller_uid uuid,
    inserted_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE SEQUENCE public.commander_home_group_share_log_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.commander_home_group_share_log_id_seq OWNED BY public.commander_home_group_share_log.id;

CREATE TABLE public.commander_home_group_view_log (
    id bigint NOT NULL,
    group_id uuid NOT NULL,
    caller_uid uuid,
    inserted_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE SEQUENCE public.commander_home_group_view_log_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.commander_home_group_view_log_id_seq OWNED BY public.commander_home_group_view_log.id;

CREATE TABLE public.commander_home_invite_tokens (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    group_id uuid NOT NULL,
    created_by uuid NOT NULL,
    token text NOT NULL,
    max_uses integer,
    use_count integer DEFAULT 0 NOT NULL,
    click_count integer DEFAULT 0 NOT NULL,
    expires_at timestamp with time zone,
    is_active boolean DEFAULT true NOT NULL,
    label text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    last_used_at timestamp with time zone,
    CONSTRAINT chk_invite_label_len CHECK (((label IS NULL) OR (length(label) <= 120))),
    CONSTRAINT commander_home_invite_tokens_check CHECK ((use_count <= COALESCE(max_uses, 2147483647))),
    CONSTRAINT commander_home_invite_tokens_click_count_nonneg CHECK (((click_count IS NULL) OR (click_count >= 0))),
    CONSTRAINT commander_home_invite_tokens_max_uses_check CHECK (((max_uses IS NULL) OR (max_uses >= 1))),
    CONSTRAINT commander_home_invite_tokens_use_count_check CHECK ((use_count >= 0))
);

CREATE TABLE public.commander_home_members (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    group_id uuid NOT NULL,
    user_id uuid,
    role text DEFAULT 'member'::text NOT NULL,
    status text DEFAULT 'pending'::text NOT NULL,
    games_attended integer DEFAULT 0,
    games_hosted integer DEFAULT 0,
    last_attended timestamp with time zone,
    can_host boolean DEFAULT false,
    notifications_enabled boolean DEFAULT true,
    notify_announcements boolean DEFAULT true,
    notify_new_games boolean DEFAULT true,
    notify_game_reminders boolean DEFAULT true,
    notify_rsvp_updates boolean DEFAULT true,
    invited_by uuid,
    joined_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    pending_nudge_sent_at timestamp with time zone,
    last_read_posts_at timestamp with time zone,
    is_regular boolean DEFAULT false,
    flake_strikes integer DEFAULT 0 NOT NULL,
    host_private_note text,
    probation_until timestamp with time zone,
    display_name text,
    phone text,
    added_by_user_id uuid,
    is_roster_only boolean DEFAULT false NOT NULL,
    last_strike_at timestamp with time zone,
    banned_at timestamp with time zone,
    banned_by uuid,
    ban_reason text,
    CONSTRAINT chk_home_members_flake_strikes CHECK (((flake_strikes IS NULL) OR (flake_strikes >= 0))),
    CONSTRAINT chk_member_phone_len CHECK (((phone IS NULL) OR (length(phone) <= 50))),
    CONSTRAINT chk_member_private_note_len CHECK (((host_private_note IS NULL) OR (length(host_private_note) <= 2000))),
    CONSTRAINT commander_home_members_games_hosted_nonneg CHECK (((games_hosted IS NULL) OR (games_hosted >= 0))),
    CONSTRAINT commander_home_members_identity_check CHECK (((user_id IS NOT NULL) OR ((is_roster_only = true) AND (display_name IS NOT NULL) AND ((char_length(TRIM(BOTH FROM display_name)) >= 1) AND (char_length(TRIM(BOTH FROM display_name)) <= 120))))),
    CONSTRAINT commander_home_members_role_check CHECK ((role = ANY (ARRAY['owner'::text, 'admin'::text, 'member'::text]))),
    CONSTRAINT commander_home_members_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'approved'::text, 'declined'::text, 'banned'::text])))
);

CREATE TABLE public.commander_home_post_comments (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    post_id uuid NOT NULL,
    author_id uuid NOT NULL,
    content text NOT NULL,
    is_edited boolean DEFAULT false,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    is_hidden boolean DEFAULT false NOT NULL,
    hidden_at timestamp with time zone,
    hidden_by uuid,
    hidden_reason text,
    CONSTRAINT chk_home_post_comments_content_nonblank CHECK ((length(btrim(content)) >= 1)),
    CONSTRAINT commander_home_post_comments_content_check CHECK (((length(content) >= 1) AND (length(content) <= 2000)))
);

CREATE TABLE public.commander_home_posts (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    group_id uuid NOT NULL,
    author_id uuid NOT NULL,
    content text NOT NULL,
    post_type text DEFAULT 'announcement'::text,
    image_urls text[],
    video_url text,
    likes_count integer DEFAULT 0,
    comments_count integer DEFAULT 0,
    is_pinned boolean DEFAULT false,
    is_published boolean DEFAULT true,
    visible_to text DEFAULT 'members'::text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now(),
    data jsonb DEFAULT '{}'::jsonb NOT NULL,
    is_edited boolean DEFAULT false NOT NULL,
    is_hidden boolean DEFAULT false NOT NULL,
    hidden_at timestamp with time zone,
    hidden_by uuid,
    hidden_reason text,
    CONSTRAINT chk_home_posts_content_length CHECK (((content IS NULL) OR (length(content) <= 10000))),
    CONSTRAINT chk_home_posts_content_nonblank CHECK ((length(btrim(content)) >= 1)),
    CONSTRAINT commander_home_posts_comments_count_nonneg CHECK (((comments_count IS NULL) OR (comments_count >= 0))),
    CONSTRAINT commander_home_posts_likes_count_nonneg CHECK (((likes_count IS NULL) OR (likes_count >= 0))),
    CONSTRAINT commander_home_posts_post_type_check CHECK ((post_type = ANY (ARRAY['announcement'::text, 'game_recap'::text, 'photo'::text, 'update'::text]))),
    CONSTRAINT commander_home_posts_visible_to_check CHECK ((visible_to = ANY (ARRAY['public'::text, 'members'::text])))
);

CREATE TABLE public.commander_home_seat_reservations (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    table_id uuid NOT NULL,
    seat_number integer NOT NULL,
    user_id uuid,
    member_id uuid,
    guest_name text,
    is_guest boolean DEFAULT false NOT NULL,
    claimed_by_user_id uuid NOT NULL,
    status text DEFAULT 'reserved'::text NOT NULL,
    claimed_at timestamp with time zone DEFAULT now() NOT NULL,
    seated_at timestamp with time zone,
    released_at timestamp with time zone,
    note text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    seat_event_id uuid NOT NULL,
    show_to_followers boolean DEFAULT false NOT NULL,
    late_until timestamp with time zone,
    arrival_at timestamp with time zone,
    CONSTRAINT chk_reservation_note_len CHECK (((note IS NULL) OR (length(note) <= 500))),
    CONSTRAINT commander_home_seat_reservations_guest_name_len CHECK (((guest_name IS NULL) OR ((char_length(guest_name) >= 1) AND (char_length(guest_name) <= 120)))),
    CONSTRAINT commander_home_seat_reservations_identity_check CHECK (((user_id IS NOT NULL) OR (guest_name IS NOT NULL))),
    CONSTRAINT commander_home_seat_reservations_seat_number_check CHECK (((seat_number >= 1) AND (seat_number <= 10))),
    CONSTRAINT commander_home_seat_reservations_status_check CHECK ((status = ANY (ARRAY['reserved'::text, 'seated'::text, 'released'::text, 'no_show'::text, 'cancelled'::text])))
);

CREATE TABLE public.friendships (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    friend_id uuid NOT NULL,
    status text DEFAULT 'pending'::text,
    created_at timestamp with time zone DEFAULT now(),
    CONSTRAINT friendships_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'accepted'::text, 'blocked'::text])))
);

CREATE TABLE public.hg_album_items (
    id uuid NOT NULL,
    group_id uuid NOT NULL,
    author uuid NOT NULL,
    uploader uuid NOT NULL,
    album text NOT NULL,
    caption text NOT NULL,
    photo bytea NOT NULL,
    created_at timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    CONSTRAINT hg_album_items_album_check CHECK (((length(album) >= 1) AND (length(album) <= 60))),
    CONSTRAINT hg_album_items_caption_check CHECK (((length(caption) >= 1) AND (length(caption) <= 180))),
    CONSTRAINT hg_album_items_photo_check CHECK ((((octet_length(photo) >= 4) AND (octet_length(photo) <= 196608)) AND (SUBSTRING(photo FROM 1 FOR 2) = decode('ffd8'::text, 'hex'::text)) AND (SUBSTRING(photo FROM (octet_length(photo) - 1)) = decode('ffd9'::text, 'hex'::text))))
);

CREATE TABLE public.hg_alert_emails (
    notification_id uuid NOT NULL,
    user_id uuid NOT NULL,
    group_id uuid NOT NULL,
    kind text NOT NULL,
    status text DEFAULT 'pending'::text NOT NULL,
    reason text,
    claim uuid,
    attempts integer DEFAULT 0 NOT NULL,
    provider_id text,
    first_attempt timestamp with time zone,
    next_attempt timestamp with time zone DEFAULT now() NOT NULL,
    sent_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT hg_alert_emails_attempts_check CHECK (((attempts >= 0) AND (attempts <= 10))),
    CONSTRAINT hg_alert_emails_provider_id_check CHECK (((provider_id IS NULL) OR (length(provider_id) <= 200))),
    CONSTRAINT hg_alert_emails_reason_check CHECK (((reason IS NULL) OR (length(reason) <= 120))),
    CONSTRAINT hg_alert_emails_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'sending'::text, 'sent'::text, 'failed'::text, 'skipped'::text])))
);

CREATE TABLE public.hg_alert_fatigue (
    user_id uuid NOT NULL,
    day date NOT NULL,
    zone text NOT NULL,
    capped integer NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT hg_alert_fatigue_capped_check CHECK ((capped > 0))
);

CREATE TABLE public.hg_alert_log (
    notification_id uuid NOT NULL,
    group_id uuid NOT NULL,
    kind text NOT NULL,
    audience text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.hg_claim_failures (
    day date NOT NULL,
    category text NOT NULL,
    attempts bigint DEFAULT 1 NOT NULL
);

CREATE TABLE public.hg_claim_failures_hourly (
    hour timestamp with time zone NOT NULL,
    category text NOT NULL,
    attempts bigint DEFAULT 0 NOT NULL,
    CONSTRAINT hg_claim_failures_hourly_attempts_check CHECK ((attempts >= 0))
);

CREATE TABLE public.hg_discussion (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    group_id uuid NOT NULL,
    game_id uuid,
    author uuid,
    channel text NOT NULL,
    body text NOT NULL,
    pinned boolean DEFAULT false NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT hg_discussion_body_check CHECK (((length(body) >= 1) AND (length(body) <= 1000))),
    CONSTRAINT hg_discussion_channel_check CHECK ((channel = ANY (ARRAY['game'::text, 'hosts'::text, 'audit'::text, 'updates'::text])))
);

CREATE TABLE public.hg_help (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    member_id uuid NOT NULL,
    topic text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    resolved_at timestamp with time zone,
    resolved_by uuid,
    diagnostics jsonb,
    diagnosed_at timestamp with time zone,
    CONSTRAINT hg_help_diagnostics_bounded CHECK (((diagnostics IS NULL) OR ((jsonb_typeof(diagnostics) = 'object'::text) AND (octet_length((diagnostics)::text) <= 4096)))),
    CONSTRAINT hg_help_topic_check CHECK ((topic = ANY (ARRAY['Joining'::text, 'Invitations'::text, 'Seat Reservation'::text, 'Push Alerts'::text, 'Streaming'::text, 'Membership Dispute'::text, 'Listing Accuracy'::text, 'Host Conduct'::text])))
);

CREATE TABLE public.hg_host_library (
    group_id uuid NOT NULL,
    house text DEFAULT ''::text NOT NULL,
    welcome text DEFAULT ''::text NOT NULL,
    templates jsonb DEFAULT '{}'::jsonb NOT NULL,
    venues jsonb DEFAULT '{}'::jsonb NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.hg_invitations (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    group_id uuid NOT NULL,
    creator uuid NOT NULL,
    digest bytea NOT NULL,
    expires_at timestamp with time zone NOT NULL,
    revoked boolean DEFAULT false NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    redeemed boolean DEFAULT false NOT NULL
);

CREATE TABLE public.hg_listing_views (
    group_id uuid NOT NULL,
    day date NOT NULL,
    views bigint DEFAULT 0 NOT NULL,
    CONSTRAINT hg_listing_views_views_check CHECK ((views >= 0))
);

CREATE TABLE public.hg_message_receipts (
    outbox_id uuid NOT NULL,
    device_id uuid NOT NULL,
    notification_id uuid NOT NULL,
    digest text NOT NULL,
    issued timestamp with time zone DEFAULT now() NOT NULL,
    received timestamp with time zone,
    displayed timestamp with time zone,
    CONSTRAINT hg_message_receipts_check CHECK (((displayed IS NULL) OR (received IS NOT NULL))),
    CONSTRAINT hg_message_receipts_digest_check CHECK ((digest ~ '^[0-9a-f]{64}$'::text))
);

CREATE TABLE public.hg_opinions (
    game_id uuid NOT NULL,
    player uuid NOT NULL,
    organized boolean NOT NULL,
    accurate boolean NOT NULL,
    repeat_visit boolean NOT NULL
);

CREATE TABLE public.hg_ops_watch_state (
    id boolean DEFAULT true NOT NULL,
    last_run timestamp with time zone NOT NULL,
    CONSTRAINT hg_ops_watch_state_id_check CHECK (id)
);

CREATE TABLE public.hg_plans (
    game_id uuid NOT NULL,
    location_name text,
    address text,
    directions text,
    audience text NOT NULL,
    hours integer NOT NULL,
    allowed uuid[] DEFAULT '{}'::uuid[] NOT NULL,
    helper uuid,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT hg_plans_audience_check CHECK ((audience = ANY (ARRAY['members'::text, 'confirmed'::text, 'individual'::text]))),
    CONSTRAINT hg_plans_hours_check CHECK (((hours >= 0) AND (hours <= 168)))
);

CREATE TABLE public.hg_private_attendance (
    member_id uuid NOT NULL,
    game_id uuid NOT NULL,
    withdrew_at timestamp with time zone,
    deadline timestamp with time zone,
    review text,
    changed_by uuid,
    reviewed_at timestamp with time zone,
    CONSTRAINT hg_private_attendance_review_check CHECK ((review = ANY (ARRAY['excused'::text, 'present'::text])))
);

CREATE TABLE public.hg_seat_preferences (
    group_id uuid NOT NULL,
    user_id uuid NOT NULL,
    preferred integer,
    near_friends boolean DEFAULT false NOT NULL,
    accessible boolean DEFAULT false NOT NULL,
    CONSTRAINT hg_seat_preferences_preferred_check CHECK (((preferred >= 1) AND (preferred <= 10)))
);

CREATE TABLE public.hg_seat_queue (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    game_id uuid NOT NULL,
    user_id uuid NOT NULL,
    joined_at timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    state text DEFAULT 'waiting'::text NOT NULL,
    offer_id uuid,
    offered_until timestamp with time zone,
    table_id uuid,
    seat_number integer,
    approved_at timestamp with time zone,
    ready_at timestamp with time zone,
    CONSTRAINT hg_seat_queue_check CHECK (((state <> 'offered'::text) OR ((offer_id IS NOT NULL) AND (offered_until IS NOT NULL) AND (table_id IS NOT NULL) AND ((seat_number >= 1) AND (seat_number <= 10))))),
    CONSTRAINT hg_seat_queue_state_check CHECK ((state = ANY (ARRAY['waiting'::text, 'offered'::text, 'claiming'::text, 'expired'::text, 'declined'::text, 'claimed'::text, 'cancelled'::text])))
);

CREATE TABLE public.hg_second_table (
    game_id uuid NOT NULL,
    user_id uuid NOT NULL
);

CREATE TABLE public.hg_setup_drafts (
    owner uuid NOT NULL,
    draft jsonb NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT hg_setup_drafts_draft_check CHECK (((jsonb_typeof(draft) = 'object'::text) AND (octet_length((draft)::text) <= 16384)))
);

CREATE TABLE public.hg_terms_acceptance (
    user_id uuid NOT NULL,
    kind text NOT NULL,
    version integer NOT NULL,
    accepted_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT hg_terms_acceptance_kind_check CHECK ((kind = ANY (ARRAY['host'::text, 'player_age'::text]))),
    CONSTRAINT hg_terms_acceptance_version_check CHECK ((version > 0))
);

CREATE TABLE public.hg_trust_events (
    id bigint NOT NULL,
    kind text NOT NULL,
    actor uuid NOT NULL,
    scope uuid,
    at timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    CONSTRAINT hg_trust_events_kind_check CHECK ((kind = ANY (ARRAY['join'::text, 'invitation'::text, 'announcement'::text, 'report'::text])))
)
WITH (autovacuum_vacuum_scale_factor='0.02', autovacuum_vacuum_threshold='500', autovacuum_analyze_scale_factor='0.01', autovacuum_analyze_threshold='250');

ALTER TABLE public.hg_trust_events ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.hg_trust_events_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);

CREATE TABLE public.notification_preferences (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid,
    push_enabled boolean DEFAULT true,
    email_enabled boolean DEFAULT true,
    sms_enabled boolean DEFAULT false,
    marketing_enabled boolean DEFAULT false,
    tournament_alerts boolean DEFAULT true,
    social_alerts boolean DEFAULT true,
    training_alerts boolean DEFAULT true,
    preferences jsonb DEFAULT '{}'::jsonb,
    created_at timestamp with time zone DEFAULT now(),
    updated_at timestamp with time zone DEFAULT now(),
    mute_all boolean DEFAULT false NOT NULL,
    browser_push boolean DEFAULT false NOT NULL,
    push_type_prefs jsonb DEFAULT '{}'::jsonb NOT NULL,
    quiet_hours_start smallint,
    quiet_hours_end smallint,
    quiet_hours_tz text,
    daily_push_cap integer DEFAULT 0 NOT NULL,
    CONSTRAINT notification_preferences_daily_push_cap_check CHECK ((daily_push_cap >= 0)),
    CONSTRAINT notification_preferences_quiet_hours_end_check CHECK (((quiet_hours_end IS NULL) OR ((quiet_hours_end >= 0) AND (quiet_hours_end <= 23)))),
    CONSTRAINT notification_preferences_quiet_hours_start_check CHECK (((quiet_hours_start IS NULL) OR ((quiet_hours_start >= 0) AND (quiet_hours_start <= 23))))
);

ALTER TABLE public.operational_alert_events ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.operational_alert_events_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);

CREATE TABLE public.social_page_followers (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    page_id uuid,
    user_id uuid,
    role text DEFAULT 'follower'::text,
    notifications_enabled boolean DEFAULT true,
    created_at timestamp with time zone DEFAULT now(),
    status text DEFAULT 'approved'::text NOT NULL,
    updated_at timestamp with time zone DEFAULT now(),
    CONSTRAINT social_page_followers_role_check CHECK ((role = ANY (ARRAY['follower'::text, 'member'::text, 'moderator'::text, 'admin'::text, 'owner'::text])))
);

ALTER TABLE ONLY public.commander_home_group_share_log ALTER COLUMN id SET DEFAULT nextval('public.commander_home_group_share_log_id_seq'::regclass);

ALTER TABLE ONLY public.commander_home_group_view_log ALTER COLUMN id SET DEFAULT nextval('public.commander_home_group_view_log_id_seq'::regclass);

ALTER TABLE ONLY public.commander_home_announcement_receipts
    ADD CONSTRAINT commander_home_announcement_receipts_pkey PRIMARY KEY (sender, group_id, request_key);

ALTER TABLE ONLY public.commander_home_audit_log
    ADD CONSTRAINT commander_home_audit_log_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.commander_home_game_tables
    ADD CONSTRAINT commander_home_game_tables_number_per_game UNIQUE (game_id, table_number);

ALTER TABLE ONLY public.commander_home_game_tables
    ADD CONSTRAINT commander_home_game_tables_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.commander_home_games
    ADD CONSTRAINT commander_home_games_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.commander_home_group_share_log
    ADD CONSTRAINT commander_home_group_share_log_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.commander_home_group_view_log
    ADD CONSTRAINT commander_home_group_view_log_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.commander_home_groups
    ADD CONSTRAINT commander_home_groups_club_code_key UNIQUE (club_code);

ALTER TABLE ONLY public.commander_home_groups
    ADD CONSTRAINT commander_home_groups_invite_code_key UNIQUE (invite_code);

ALTER TABLE ONLY public.commander_home_groups
    ADD CONSTRAINT commander_home_groups_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.commander_home_invite_tokens
    ADD CONSTRAINT commander_home_invite_tokens_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.commander_home_invite_tokens
    ADD CONSTRAINT commander_home_invite_tokens_token_key UNIQUE (token);

ALTER TABLE ONLY public.commander_home_members
    ADD CONSTRAINT commander_home_members_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.commander_home_post_comments
    ADD CONSTRAINT commander_home_post_comments_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.commander_home_posts
    ADD CONSTRAINT commander_home_posts_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.commander_home_rsvps
    ADD CONSTRAINT commander_home_rsvps_game_id_user_id_key UNIQUE (game_id, user_id);

ALTER TABLE ONLY public.commander_home_rsvps
    ADD CONSTRAINT commander_home_rsvps_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.commander_home_seat_reservations
    ADD CONSTRAINT commander_home_seat_reservations_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.friendships
    ADD CONSTRAINT friendships_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.friendships
    ADD CONSTRAINT friendships_user_id_friend_id_key UNIQUE (user_id, friend_id);

ALTER TABLE ONLY public.hg_album_items
    ADD CONSTRAINT hg_album_items_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.hg_alert_emails
    ADD CONSTRAINT hg_alert_emails_pkey PRIMARY KEY (notification_id);

ALTER TABLE ONLY public.hg_alert_fatigue
    ADD CONSTRAINT hg_alert_fatigue_pkey PRIMARY KEY (user_id, day);

ALTER TABLE ONLY public.hg_alert_log
    ADD CONSTRAINT hg_alert_log_pkey PRIMARY KEY (notification_id);

ALTER TABLE ONLY public.hg_claim_failures_hourly
    ADD CONSTRAINT hg_claim_failures_hourly_pkey PRIMARY KEY (hour, category);

ALTER TABLE ONLY public.hg_claim_failures
    ADD CONSTRAINT hg_claim_failures_pkey PRIMARY KEY (day, category);

ALTER TABLE ONLY public.hg_discussion
    ADD CONSTRAINT hg_discussion_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.hg_help
    ADD CONSTRAINT hg_help_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.hg_host_library
    ADD CONSTRAINT hg_host_library_pkey PRIMARY KEY (group_id);

ALTER TABLE ONLY public.hg_invitations
    ADD CONSTRAINT hg_invitations_digest_key UNIQUE (digest);

ALTER TABLE ONLY public.hg_invitations
    ADD CONSTRAINT hg_invitations_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.hg_listing_views
    ADD CONSTRAINT hg_listing_views_pkey PRIMARY KEY (group_id, day);

ALTER TABLE ONLY public.hg_message_receipts
    ADD CONSTRAINT hg_message_receipts_digest_key UNIQUE (digest);

ALTER TABLE ONLY public.hg_message_receipts
    ADD CONSTRAINT hg_message_receipts_pkey PRIMARY KEY (outbox_id, device_id);

ALTER TABLE ONLY public.hg_opinions
    ADD CONSTRAINT hg_opinions_pkey PRIMARY KEY (game_id, player);

ALTER TABLE ONLY public.hg_ops_watch_state
    ADD CONSTRAINT hg_ops_watch_state_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.hg_plans
    ADD CONSTRAINT hg_plans_pkey PRIMARY KEY (game_id);

ALTER TABLE ONLY public.hg_private_attendance
    ADD CONSTRAINT hg_private_attendance_pkey PRIMARY KEY (member_id, game_id);

ALTER TABLE ONLY public.hg_seat_preferences
    ADD CONSTRAINT hg_seat_preferences_pkey PRIMARY KEY (group_id, user_id);

ALTER TABLE ONLY public.hg_seat_queue
    ADD CONSTRAINT hg_seat_queue_game_id_user_id_key UNIQUE (game_id, user_id);

ALTER TABLE ONLY public.hg_seat_queue
    ADD CONSTRAINT hg_seat_queue_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.hg_second_table
    ADD CONSTRAINT hg_second_table_pkey PRIMARY KEY (game_id, user_id);

ALTER TABLE ONLY public.hg_setup_drafts
    ADD CONSTRAINT hg_setup_drafts_pkey PRIMARY KEY (owner);

ALTER TABLE ONLY public.hg_terms_acceptance
    ADD CONSTRAINT hg_terms_acceptance_pkey PRIMARY KEY (user_id, kind, version);

ALTER TABLE ONLY public.hg_trust_events
    ADD CONSTRAINT hg_trust_events_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.notification_preferences
    ADD CONSTRAINT notification_preferences_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.notification_preferences
    ADD CONSTRAINT notification_preferences_user_id_key UNIQUE (user_id);

ALTER TABLE ONLY public.notifications
    ADD CONSTRAINT notifications_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.operational_alert_events
    ADD CONSTRAINT operational_alert_events_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.operational_alert_events
    ADD CONSTRAINT operational_alert_events_source_event_key_key UNIQUE (source, event_key);

ALTER TABLE ONLY public.profiles
    ADD CONSTRAINT profiles_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.social_page_followers
    ADD CONSTRAINT social_page_followers_page_id_user_id_key UNIQUE (page_id, user_id);

ALTER TABLE ONLY public.social_page_followers
    ADD CONSTRAINT social_page_followers_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.social_pages
    ADD CONSTRAINT social_pages_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.social_pages
    ADD CONSTRAINT social_pages_slug_key UNIQUE (slug);

CREATE INDEX ca_stall_resolved_table_episode_idx ON public.operational_alert_events USING btree (((payload ->> 'table_id'::text)), id DESC) WHERE ((source = 'ca-stall-watch'::text) AND (alertname = 'TableStoppedDealing'::text) AND (status = 'resolved'::text));

CREATE UNIQUE INDEX commander_home_game_tables_one_default_per_game ON public.commander_home_game_tables USING btree (game_id) WHERE (is_default = true);

CREATE UNIQUE INDEX commander_home_members_group_user_unique_active ON public.commander_home_members USING btree (group_id, user_id) WHERE (user_id IS NOT NULL);

CREATE UNIQUE INDEX commander_home_seat_reservations_one_guest_per_user_per_table ON public.commander_home_seat_reservations USING btree (table_id, claimed_by_user_id) WHERE ((is_guest = true) AND (status = ANY (ARRAY['reserved'::text, 'seated'::text])));

CREATE UNIQUE INDEX commander_home_seat_reservations_seat_lock ON public.commander_home_seat_reservations USING btree (table_id, seat_number) WHERE (status = ANY (ARRAY['reserved'::text, 'seated'::text]));

CREATE UNIQUE INDEX commander_home_seat_reservations_user_table_active ON public.commander_home_seat_reservations USING btree (table_id, user_id) WHERE ((status = ANY (ARRAY['reserved'::text, 'seated'::text])) AND (user_id IS NOT NULL) AND (is_guest = false));

CREATE INDEX hg_album_author ON public.hg_album_items USING btree (author);

CREATE INDEX hg_album_recent ON public.hg_album_items USING btree (group_id, created_at DESC);

CREATE INDEX hg_alert_emails_due ON public.hg_alert_emails USING btree (next_attempt) WHERE (status = ANY (ARRAY['pending'::text, 'sending'::text]));

CREATE INDEX hg_alert_emails_group ON public.hg_alert_emails USING btree (group_id, created_at DESC);

CREATE INDEX hg_alert_emails_user ON public.hg_alert_emails USING btree (user_id);

CREATE INDEX hg_alert_log_created ON public.hg_alert_log USING btree (created_at);

CREATE INDEX hg_alert_log_group ON public.hg_alert_log USING btree (group_id, created_at DESC);

CREATE INDEX hg_discussion_author ON public.hg_discussion USING btree (author);

CREATE INDEX hg_discussion_event ON public.hg_discussion USING btree (game_id, created_at DESC);

CREATE INDEX hg_discussion_group ON public.hg_discussion USING btree (group_id, channel, created_at DESC);

CREATE INDEX hg_help_created ON public.hg_help USING btree (created_at DESC);

CREATE UNIQUE INDEX hg_help_open ON public.hg_help USING btree (member_id, topic) WHERE (resolved_at IS NULL);

CREATE INDEX hg_invitations_group ON public.hg_invitations USING btree (group_id, created_at DESC);

CREATE INDEX hg_message_notification ON public.hg_message_receipts USING btree (notification_id);

CREATE INDEX hg_offer_expiry ON public.hg_seat_queue USING btree (offered_until) WHERE (state = 'offered'::text);

CREATE UNIQUE INDEX hg_one_roster_seat_per_event ON public.commander_home_seat_reservations USING btree (seat_event_id, member_id) WHERE ((member_id IS NOT NULL) AND (user_id IS NULL) AND (status = ANY (ARRAY['reserved'::text, 'seated'::text])));

CREATE UNIQUE INDEX hg_only_offer ON public.hg_seat_queue USING btree (table_id, seat_number) WHERE (state = 'offered'::text);

CREATE INDEX hg_opinions_player ON public.hg_opinions USING btree (player);

CREATE INDEX hg_preferences_user ON public.hg_seat_preferences USING btree (user_id);

CREATE INDEX hg_private_attendance_game ON public.hg_private_attendance USING btree (game_id);

CREATE INDEX hg_seat_queue_order ON public.hg_seat_queue USING btree (game_id, state, joined_at, id);

CREATE INDEX hg_seat_queue_user ON public.hg_seat_queue USING btree (user_id);

CREATE INDEX hg_second_table_user ON public.hg_second_table USING btree (user_id);

CREATE INDEX hg_trust_events_actor ON public.hg_trust_events USING btree (kind, actor, at);

CREATE INDEX hg_trust_events_scope ON public.hg_trust_events USING btree (kind, scope, at) WHERE (scope IS NOT NULL);

CREATE UNIQUE INDEX home_seat_one_person_per_event ON public.commander_home_seat_reservations USING btree (seat_event_id, user_id) WHERE ((status = ANY (ARRAY['reserved'::text, 'seated'::text])) AND (NOT is_guest) AND (user_id IS NOT NULL));

CREATE INDEX idx_commander_home_invite_tokens_created_by ON public.commander_home_invite_tokens USING btree (created_by);

CREATE INDEX idx_commander_home_post_comments_hidden_by ON public.commander_home_post_comments USING btree (hidden_by);

CREATE INDEX idx_friendships_friend ON public.friendships USING btree (friend_id);

CREATE INDEX idx_friendships_status ON public.friendships USING btree (status);

CREATE INDEX idx_friendships_user ON public.friendships USING btree (user_id);

CREATE INDEX idx_hg_trust_events_actor_id ON public.hg_trust_events USING btree (actor);

CREATE INDEX idx_home_audit_actor ON public.commander_home_audit_log USING btree (actor_id, created_at DESC);

CREATE INDEX idx_home_groups_discoverable ON public.commander_home_groups USING btree (last_activity_at DESC, created_at DESC) WHERE ((is_private = false) AND (is_active = true));

CREATE INDEX idx_home_groups_owner ON public.commander_home_groups USING btree (owner_id);

CREATE INDEX idx_home_groups_public_discover ON public.commander_home_groups USING btree (is_active, is_private, state, city, updated_at DESC);

CREATE INDEX idx_home_groups_quality_score ON public.commander_home_groups USING btree (quality_score DESC NULLS LAST) WHERE ((is_active = true) AND (NOT is_private));

CREATE INDEX idx_home_groups_vitality ON public.commander_home_groups USING btree (vitality_score DESC NULLS LAST) WHERE (is_active = true);

CREATE INDEX idx_home_members_group ON public.commander_home_members USING btree (group_id, status);

CREATE INDEX idx_home_members_status ON public.commander_home_members USING btree (status);

CREATE INDEX idx_home_members_user ON public.commander_home_members USING btree (user_id, status);

CREATE INDEX idx_home_post_comments_author ON public.commander_home_post_comments USING btree (author_id);

CREATE INDEX idx_home_rsvps_game ON public.commander_home_rsvps USING btree (game_id, response);

CREATE INDEX idx_home_share_log_recent ON public.commander_home_group_share_log USING btree (group_id, inserted_at DESC);

CREATE INDEX idx_home_view_log_recent ON public.commander_home_group_view_log USING btree (group_id, inserted_at DESC);

CREATE UNIQUE INDEX idx_notif_dedup_friend_request ON public.notifications USING btree (user_id, type, ((data ->> 'sender_id'::text))) WHERE (type = 'friend_request'::text);

CREATE UNIQUE INDEX idx_notif_dedup_group_friend ON public.notifications USING btree (user_id, type, ((data ->> 'group_id'::text)), ((data ->> 'friend_id'::text))) WHERE (type = 'home_group_friend_joined'::text);

CREATE INDEX idx_notifications_actor_id ON public.notifications USING btree (actor_id);

CREATE INDEX idx_notifications_user_all ON public.notifications USING btree (user_id, created_at DESC);

CREATE INDEX idx_notifications_user_id ON public.notifications USING btree (user_id);

CREATE INDEX idx_notifications_user_id_id ON public.notifications USING btree (user_id, id);

CREATE INDEX idx_notifications_user_type_read ON public.notifications USING btree (user_id, type, read, created_at DESC);

CREATE INDEX idx_notifications_user_unread ON public.notifications USING btree (user_id, read, created_at DESC) WHERE (read = false);

CREATE INDEX idx_operational_alert_events_firing_source_alert ON public.operational_alert_events USING btree (source, alertname, received_at DESC) WHERE (status = 'firing'::text);

CREATE INDEX idx_operational_alert_events_open_last_received ON public.operational_alert_events USING btree (last_received_at DESC) WHERE (status <> 'resolved'::text);

CREATE INDEX idx_operational_alert_events_received_at ON public.operational_alert_events USING btree (received_at DESC, severity) WHERE (investigation_status IS DISTINCT FROM 'informational'::text);

CREATE INDEX idx_operational_alert_events_source_last_received ON public.operational_alert_events USING btree (source, last_received_at DESC);

CREATE INDEX idx_profiles_closed_person ON public.profiles USING btree (id) WHERE ((status = 'deleted'::text) AND (is_horse IS NOT TRUE));

CREATE INDEX idx_profiles_farming_flagged ON public.profiles USING btree (is_farming_flagged);

CREATE INDEX idx_profiles_kyc_status ON public.profiles USING btree (kyc_status) WHERE (kyc_status = ANY (ARRAY['PENDING'::text, 'APPROVED'::text, 'REJECTED'::text]));

CREATE UNIQUE INDEX idx_profiles_referral_code ON public.profiles USING btree (referral_code) WHERE (referral_code IS NOT NULL);

CREATE UNIQUE INDEX idx_profiles_username_lower ON public.profiles USING btree (lower(username)) WHERE (username IS NOT NULL);

CREATE INDEX idx_social_pages_home_games ON public.social_pages USING btree (page_type, is_public, location_state, location_city) WHERE (page_type = 'home_game'::text);

CREATE INDEX idx_social_pages_linked_entity ON public.social_pages USING btree (linked_entity_type, linked_entity_id) WHERE (linked_entity_type IS NOT NULL);

CREATE INDEX idx_social_pages_linked_home_group ON public.social_pages USING btree (linked_entity_id) WHERE (linked_entity_type = 'home_group'::text);

CREATE INDEX idx_social_pages_owner ON public.social_pages USING btree (owner_id);

CREATE INDEX idx_social_pages_type ON public.social_pages USING btree (page_type);

CREATE INDEX idx_social_pages_venue ON public.social_pages USING btree (linked_venue_id);

CREATE UNIQUE INDEX notifications_daily_mission_cycle_unique ON public.notifications USING btree (user_id, ((data ->> 'cycle_date'::text))) WHERE ((type = 'daily_challenge'::text) AND ((data ->> 'source'::text) = 'club_arena_daily_missions'::text));

CREATE UNIQUE INDEX notifications_pa_leak_audit_job_unique ON public.notifications USING btree (((data ->> 'paAuditJobId'::text))) WHERE ((type = 'personal_assistant_audit_complete'::text) AND (data ? 'paAuditJobId'::text));

CREATE UNIQUE INDEX one_god_account_only ON public.profiles USING btree (role) WHERE (role = 'god'::text);

CREATE INDEX operational_alert_events_alertmanager_firing_idx ON public.operational_alert_events USING btree (alertname, (((payload -> 'alert'::text) ->> 'fingerprint'::text)), (((payload -> 'alert'::text) ->> 'startsAt'::text))) WHERE ((source = 'alertmanager'::text) AND (status = 'firing'::text));

CREATE INDEX operational_alert_events_alertmanager_recovery_idx ON public.operational_alert_events USING btree (alertname, (((payload -> 'alert'::text) ->> 'fingerprint'::text)), (((payload -> 'alert'::text) ->> 'startsAt'::text))) WHERE ((source = 'alertmanager'::text) AND (status = 'resolved'::text));

CREATE INDEX operational_alert_events_investigation_touched_idx ON public.operational_alert_events USING btree (investigation_touched_at) WHERE (investigation_touched_at IS NOT NULL);

CREATE INDEX operational_alert_events_mirror_alert_idx ON public.operational_alert_events USING btree (split_part(event_key, ':'::text, 1), source, id) WHERE (source = ANY (ARRAY['financial-alerts-backfill'::text, 'financial-alerts-updates'::text, 'drift-incidents-backfill'::text, 'drift-incidents-updates'::text]));

CREATE INDEX operational_alert_pending_idx ON public.operational_alert_events USING btree (investigation_status, id);

CREATE UNIQUE INDEX profiles_username_lower_key ON public.profiles USING btree (lower(username)) WHERE ((username IS NOT NULL) AND (username <> ''::text));

CREATE INDEX profiles_vip_gift_idx ON public.profiles USING btree (vip_gift_id) WHERE (vip_gift_id IS NOT NULL);

CREATE UNIQUE INDEX uniq_profiles_verified_phone ON public.profiles USING btree (phone) WHERE ((phone_verified = true) AND (phone IS NOT NULL) AND (phone <> ''::text));

CREATE UNIQUE INDEX uq_commander_home_games_one_active_per_group_per_date ON public.commander_home_games USING btree (group_id, scheduled_date) WHERE (status IS DISTINCT FROM 'cancelled'::text);

CREATE UNIQUE INDEX uq_commander_home_members_one_owner_per_group ON public.commander_home_members USING btree (group_id) WHERE (role = 'owner'::text);

CREATE UNIQUE INDEX uq_profiles_player_number ON public.profiles USING btree (player_number) WHERE (player_number IS NOT NULL);

CREATE TABLE public.push_outbox (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    recipient_user_id uuid,
    title text NOT NULL,
    body text NOT NULL,
    url text,
    icon_url text,
    badge_url text,
    tag text,
    status text DEFAULT 'pending'::text NOT NULL,
    attempts integer DEFAULT 0 NOT NULL,
    failure_reason text,
    related_entity_id uuid,
    event text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    sent_at timestamp with time zone,
    claimed_at timestamp with time zone,
    image_url text,
    accounting_notification_id uuid,
    next_attempt_at timestamp with time zone,
    CONSTRAINT accounting_push_deferral_requires_typed_receipt CHECK (((next_attempt_at IS NULL) OR ((accounting_notification_id IS NOT NULL) AND isfinite(next_attempt_at)))),
    CONSTRAINT accounting_push_notification_identity CHECK (((accounting_notification_id IS NULL) OR ((NOT (event IS DISTINCT FROM 'accounting_invoice'::text)) AND (NOT (related_entity_id IS DISTINCT FROM accounting_notification_id))))),
    CONSTRAINT push_outbox_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'processing'::text, 'sent'::text, 'failed'::text, 'skipped'::text])))
);

CREATE TABLE public.commander_home_content_reports (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    reporter_id uuid NOT NULL,
    reported_type text NOT NULL,
    reported_id uuid NOT NULL,
    reason_category text NOT NULL,
    reason_text text,
    status text DEFAULT 'pending'::text NOT NULL,
    reviewed_by uuid,
    reviewed_at timestamp with time zone,
    moderator_note text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    content_author_id uuid,
    content_hidden_at timestamp with time zone,
    action_taken text,
    CONSTRAINT chk_home_reports_no_self_report CHECK ((reporter_id IS DISTINCT FROM content_author_id)),
    CONSTRAINT commander_home_content_reports_action_taken_check CHECK (((action_taken IS NULL) OR (action_taken = ANY (ARRAY['dismiss'::text, 'hide_content'::text, 'delete_content'::text, 'warn_author'::text, 'strike_author'::text, 'ban_author'::text])))),
    CONSTRAINT commander_home_content_reports_reason_category_check CHECK ((reason_category = ANY (ARRAY['spam'::text, 'harassment'::text, 'hate_speech'::text, 'nudity'::text, 'violence'::text, 'illegal'::text, 'fake_game'::text, 'self_harm'::text, 'doxxing'::text, 'other'::text]))),
    CONSTRAINT commander_home_content_reports_reason_text_check CHECK ((length(reason_text) <= 2000)),
    CONSTRAINT commander_home_content_reports_reported_type_check CHECK ((reported_type = ANY (ARRAY['post'::text, 'comment'::text, 'group'::text, 'member'::text, 'game'::text, 'review'::text]))),
    CONSTRAINT commander_home_content_reports_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'hidden_pending_review'::text, 'reviewed'::text, 'actioned'::text, 'dismissed'::text])))
);

CREATE TABLE public.hg_reports (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    group_id uuid NOT NULL,
    reporter uuid NOT NULL,
    target text NOT NULL,
    topic text NOT NULL,
    note text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    resolved_at timestamp with time zone,
    resolved_by uuid,
    CONSTRAINT hg_reports_note_check CHECK (((note IS NULL) OR (char_length(note) <= 500))),
    CONSTRAINT hg_reports_target_check CHECK ((target = ANY (ARRAY['listing'::text, 'host'::text]))),
    CONSTRAINT hg_reports_topic_check CHECK ((topic = ANY (ARRAY['rake'::text, 'safety'::text, 'underage'::text, 'harassment'::text, 'misleading'::text, 'spam'::text, 'other'::text])))
);

ALTER TABLE ONLY public.commander_home_content_reports
    ADD CONSTRAINT commander_home_content_reports_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.hg_reports
    ADD CONSTRAINT hg_reports_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.push_outbox
    ADD CONSTRAINT push_outbox_pkey PRIMARY KEY (id);

CREATE INDEX accounting_push_deferred_due ON public.push_outbox USING btree (next_attempt_at, id) WHERE ((status = 'pending'::text) AND (next_attempt_at IS NOT NULL));

CREATE UNIQUE INDEX accounting_push_one_notification_receipt ON public.push_outbox USING btree (accounting_notification_id) WHERE (accounting_notification_id IS NOT NULL);

CREATE UNIQUE INDEX hg_reports_one_open ON public.hg_reports USING btree (reporter, group_id, target) WHERE (resolved_at IS NULL);

CREATE INDEX hg_reports_open ON public.hg_reports USING btree (created_at) WHERE (resolved_at IS NULL);

CREATE INDEX idx_hg_reports_group_id ON public.hg_reports USING btree (group_id);

CREATE INDEX idx_hg_reports_resolved_by ON public.hg_reports USING btree (resolved_by);

CREATE INDEX push_outbox_event_idx ON public.push_outbox USING btree (event, created_at DESC);

CREATE INDEX push_outbox_pending_idx ON public.push_outbox USING btree (status, created_at) WHERE (status = 'pending'::text);

CREATE INDEX push_outbox_processing_claimed_idx ON public.push_outbox USING btree (claimed_at) WHERE (status = 'processing'::text);

CREATE INDEX push_outbox_recipient_idx ON public.push_outbox USING btree (recipient_user_id, created_at DESC);

CREATE INDEX push_outbox_recipient_pending_idx ON public.push_outbox USING btree (recipient_user_id) WHERE (status = ANY (ARRAY['pending'::text, 'processing'::text]));

CREATE INDEX push_outbox_recipient_sent_idx ON public.push_outbox USING btree (recipient_user_id, sent_at DESC) WHERE (status = 'sent'::text);

CREATE UNIQUE INDEX push_outbox_trivia_nightly_invite_once ON public.push_outbox USING btree (recipient_user_id, tag) WHERE (event = 'trivia_nightly_invite'::text);

CREATE UNIQUE INDEX uq_home_reports_pending_per_target ON public.commander_home_content_reports USING btree (reporter_id, reported_type, reported_id) WHERE (status = 'pending'::text);

-- Stand-ins for platform functions outside Home Games.
CREATE FUNCTION public.fn_ca_is_cert_account(uuid) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT false $$;
CREATE FUNCTION public.fn_hg_caller_display_name(p_user_id uuid) RETURNS text LANGUAGE sql STABLE AS $$
 SELECT coalesce(p.username, 'Player') FROM public.profiles p WHERE p.id = p_user_id $$;
CREATE TABLE public.hg_test_notices(user_id uuid, type text, title text, link text, data jsonb);
CREATE FUNCTION public.fn_emit_home_notification(p_user_id uuid, p_type text, p_title text, p_message text, p_link text, p_data jsonb, p_pref_column text DEFAULT NULL)
 RETURNS void LANGUAGE sql AS $$ INSERT INTO public.hg_test_notices VALUES (p_user_id, p_type, p_title, p_link, p_data) $$;
CREATE TABLE public.clubs(id uuid primary key, owner_id uuid);

CREATE OR REPLACE FUNCTION smarter_private.hg_terms_version(p_kind text)
 RETURNS integer
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'pg_catalog'
AS $function$
 SELECT CASE p_kind WHEN 'host' THEN 1 WHEN 'player_age' THEN 1 END
$function$

;
CREATE OR REPLACE FUNCTION smarter_private.hg_has_terms(p_user uuid, p_kind text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
 SELECT EXISTS (SELECT 1 FROM public.hg_terms_acceptance
   WHERE user_id = p_user AND kind = p_kind AND version = smarter_private.hg_terms_version(p_kind))
$function$

;
CREATE OR REPLACE FUNCTION smarter_private.hg_trust_take(p_kind text, p_actor uuid, p_scope uuid DEFAULT NULL::uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE cap integer := smarter_private.hg_trust_limit(p_kind); used integer;
BEGIN
 IF cap IS NULL OR p_actor IS NULL THEN RAISE EXCEPTION 'hg_trust_take: invalid %', p_kind; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('hg_trust:'||p_kind||':'||coalesce(p_scope, p_actor)::text, 0));
 DELETE FROM public.hg_trust_events WHERE kind = p_kind AND at <= clock_timestamp() - interval '24 hours'
   AND CASE WHEN p_scope IS NULL THEN actor = p_actor ELSE scope = p_scope END;
 SELECT count(*) INTO used FROM public.hg_trust_events
  WHERE kind = p_kind AND CASE WHEN p_scope IS NULL THEN actor = p_actor ELSE scope = p_scope END;
 IF used >= cap THEN
   RAISE EXCEPTION 'RATE_LIMITED' USING ERRCODE='P0001', DETAIL = p_kind,
     HINT = 'Daily limit of '||cap||' reached. Try again tomorrow.';
 END IF;
 INSERT INTO public.hg_trust_events(kind, actor, scope) VALUES (p_kind, p_actor, p_scope);
END $function$

;
CREATE OR REPLACE FUNCTION smarter_private.hg_alert_staff(g uuid, u uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'extensions'
AS $function$
 SELECT EXISTS(SELECT 1 FROM public.commander_home_groups h WHERE h.id=g AND h.is_active AND
   (h.owner_id=u OR EXISTS(SELECT 1 FROM public.commander_home_members m
    WHERE m.group_id=h.id AND m.user_id=u AND m.status='approved' AND m.role='admin' AND m.banned_at IS NULL)))
$function$

;
CREATE OR REPLACE FUNCTION public.fn_record_operational_alert(p_source text, p_event_key text, p_alertname text, p_status text, p_severity text, p_payload jsonb)
 RETURNS bigint
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE v_id bigint;
BEGIN
  -- A repeat delivery bumps the receipt. It never rewrites evidence, and it
  -- never changes a destination the row already names. The one thing it adds
  -- is the destination a row recorded before its writer addressed alerts:
  -- without it, a long-running alert first recorded unaddressed stays out of
  -- the owning lane for as long as it keeps firing.
  --
  -- AN INFORMATIONAL EVENT IS RECORDED INFORMATIONAL (2026-10-15). A row
  -- whose writer says status 'info' AND severity 'info' is a record, not an
  -- incident: the hourly "Accounting Documents Issued (Owner Copy)" summary
  -- (20260927143752) and the per-release receipts of a Post-Deploy episode
  -- (the episode's own firing row is the alert). It lands as 'informational',
  -- which the fleet does not triage, instead of 'new', which it must close by
  -- hand every hour. Everything else still lands 'new'.
  INSERT INTO public.operational_alert_events(source,event_key,alertname,status,severity,payload,investigation_status)
  VALUES(p_source,p_event_key,p_alertname,p_status,p_severity,p_payload,
         CASE WHEN p_status = 'info' AND p_severity = 'info' THEN 'informational' ELSE 'new' END)
  ON CONFLICT (source,event_key) DO UPDATE
  SET last_received_at=clock_timestamp(), delivery_count=operational_alert_events.delivery_count+1,
      payload=CASE
        WHEN jsonb_typeof(operational_alert_events.payload)='object'
         AND NOT (operational_alert_events.payload ? 'target_task_id')
         AND jsonb_typeof(EXCLUDED.payload->'target_task_id')='string'
        THEN operational_alert_events.payload
             || jsonb_build_object('target_task_id',EXCLUDED.payload->'target_task_id')
        ELSE operational_alert_events.payload END
  RETURNING id INTO v_id;
  RETURN v_id;
END;
$function$

;

-- Production definitions as of 2026-12-18 (pg_get_functiondef), the pre-images round three edits in place.
CREATE OR REPLACE FUNCTION smarter_private.hg_join_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
BEGIN
 IF NEW.user_id IS NULL OR NEW.user_id IS DISTINCT FROM auth.uid() OR NEW.role = 'owner'
    OR NEW.status NOT IN ('pending','approved') THEN RETURN NEW; END IF;
 IF TG_OP = 'UPDATE' AND OLD.status IN ('pending','approved') AND OLD.user_id IS NOT DISTINCT FROM NEW.user_id THEN
   RETURN NEW;
 END IF;
 IF NOT smarter_private.hg_has_terms(NEW.user_id, 'player_age') THEN
   RAISE EXCEPTION 'AGE_CONFIRMATION_REQUIRED' USING ERRCODE='P0001',
     HINT = 'Confirm You Are At Least 21, Or The Legal Age For Poker Where You Live, Before Requesting A Seat';
 END IF;
 PERFORM smarter_private.hg_trust_take('join', NEW.user_id);
 RETURN NEW;
END $function$

;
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
END $function$

;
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
END $function$

;
CREATE OR REPLACE FUNCTION smarter_private.hg_account_leaves(p_user uuid, p_forget boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE previous_sub text := current_setting('request.jwt.claim.sub', true);
 previous_claims text := current_setting('request.jwt.claims', true);
BEGIN
 -- A system correction, not the caller's own edit: the identity guards on
 -- these tables treat a request without claims as internal.
 PERFORM set_config('request.jwt.claim.sub', '', true);
 PERFORM set_config('request.jwt.claims', '', true);
 UPDATE public.commander_home_games SET status = 'cancelled', cancelled_at = now(),
   cancellation_reason = 'The Host Is No Longer Available'
  WHERE host_id = p_user AND status IN ('draft','scheduled','confirmed','in_progress');
 IF p_forget THEN
   UPDATE public.commander_home_groups SET is_active = false, owner_id = NULL WHERE owner_id = p_user;
   UPDATE public.commander_home_games SET host_id = NULL WHERE host_id = p_user;
   UPDATE public.commander_home_members SET invited_by = NULL WHERE invited_by = p_user;
   UPDATE public.commander_home_members SET added_by_user_id = NULL WHERE added_by_user_id = p_user;
   DELETE FROM public.hg_seat_preferences WHERE user_id = p_user;
   DELETE FROM public.hg_second_table WHERE user_id = p_user;
   DELETE FROM public.hg_invitations WHERE creator = p_user;
   DELETE FROM public.hg_album_items WHERE uploader = p_user;
   DELETE FROM public.commander_home_announcement_receipts WHERE sender = p_user;
   UPDATE public.hg_help SET resolved_by = NULL WHERE resolved_by = p_user;
   UPDATE public.hg_plans SET helper = NULL WHERE helper = p_user;
   UPDATE public.hg_plans SET allowed = array_remove(allowed, p_user) WHERE p_user = ANY (allowed);
   UPDATE public.hg_private_attendance SET changed_by = NULL WHERE changed_by = p_user;
   UPDATE public.commander_home_group_share_log SET caller_uid = NULL WHERE caller_uid = p_user;
   UPDATE public.commander_home_group_view_log SET caller_uid = NULL WHERE caller_uid = p_user;
   UPDATE public.commander_home_audit_log SET target_id = NULL WHERE target_id = p_user;
 ELSE
   UPDATE public.commander_home_groups SET is_active = false WHERE owner_id = p_user AND is_active;
 END IF;
 PERFORM set_config('request.jwt.claim.sub', coalesce(previous_sub, ''), true);
 PERFORM set_config('request.jwt.claims', coalesce(previous_claims, ''), true);
END $function$

;
CREATE OR REPLACE FUNCTION public.hg_planner(p_group uuid, p_game uuid DEFAULT NULL::uuid, p_action text DEFAULT 'read'::text, p_data jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
 viewer uuid:=auth.uid(); own uuid; membership uuid; staff boolean; evt public.commander_home_games; plan public.hg_plans; lib public.hg_host_library;
 starts timestamptz; room_zone text; running boolean:=false; helper boolean:=false; admitted boolean:=false; attended boolean:=false;
 chosen uuid:=nullif(p_data->>'helper','')::uuid; thread text:=coalesce(p_data->>'channel','game');
 message_body text:=trim(p_data->>'body'); label_ text:=trim(p_data->>'name'); target uuid:=nullif(p_data->>'id','')::uuid;
 permitted uuid[]; ticket uuid; note text; feedback jsonb; event_list jsonb; summary jsonb; records jsonb;
BEGIN
 IF viewer IS NULL OR p_data IS NULL OR octet_length(p_data::text)>16000 OR p_action IS NULL THEN RAISE EXCEPTION 'INVALID_REQUEST'; END IF;
 IF p_action<>'read' THEN PERFORM pg_advisory_xact_lock(hashtextextended('planner:'||p_group,0)); END IF;
 SELECT owner_id,timezone INTO own,room_zone FROM public.commander_home_groups WHERE id=p_group AND is_active;
 IF own IS NULL OR (own<>viewer AND NOT EXISTS(SELECT 1 FROM public.commander_home_members WHERE group_id=p_group AND user_id=viewer AND status='approved')) THEN RAISE EXCEPTION 'MEMBERS_ONLY'; END IF;
 SELECT id INTO membership FROM public.commander_home_members WHERE group_id=p_group AND user_id=viewer AND status='approved';
 IF membership IS NULL AND p_action<>'read' THEN RAISE EXCEPTION 'MEMBERS_ONLY'; END IF;
 staff:=viewer=own OR EXISTS(SELECT 1 FROM public.commander_home_members WHERE group_id=p_group AND user_id=viewer AND status='approved' AND role='admin');
 SELECT * INTO lib FROM public.hg_host_library WHERE group_id=p_group;
 IF p_game IS NOT NULL THEN
   SELECT * INTO evt FROM public.commander_home_games WHERE id=p_game AND group_id=p_group;
   IF NOT FOUND THEN RAISE EXCEPTION 'GAME_UNAVAILABLE'; END IF;
   starts:=(evt.scheduled_date+coalesce(evt.start_time,time '19:00')) AT TIME ZONE coalesce(nullif(evt.timezone,''),nullif(room_zone,''),'America/Chicago');
   running:=evt.status='in_progress' OR (evt.status IN ('scheduled','confirmed') AND starts+interval '12 hours'>now());
   SELECT * INTO plan FROM public.hg_plans WHERE game_id=p_game;
   helper:=running AND coalesce(plan.helper=viewer,false);
   admitted:=running AND (staff OR helper OR ((plan.hours=0 OR now()>=starts-make_interval(hours=>plan.hours)) AND
     (plan.audience='members' OR (plan.audience='individual' AND viewer=ANY(plan.allowed)) OR
     (plan.audience='confirmed' AND EXISTS(SELECT 1 FROM public.commander_home_rsvps WHERE game_id=p_game AND user_id=viewer AND response='yes' AND is_confirmed)))));
   attended:=evt.status='completed' AND EXISTS(SELECT 1 FROM public.commander_home_rsvps WHERE game_id=p_game AND user_id=viewer AND checked_in_at IS NOT NULL);
 END IF;
 IF p_action='read' THEN
   SELECT coalesce(jsonb_agg(a),'[]') INTO event_list FROM (
     SELECT id,title,scheduled_date,status,start_time FROM public.commander_home_games
     WHERE group_id=p_group AND (status IN ('in_progress','completed') OR (status IN ('scheduled','confirmed') AND scheduled_date>=current_date-1))
     ORDER BY CASE status WHEN 'in_progress' THEN 1 WHEN 'completed' THEN 3 ELSE 2 END,
       CASE WHEN status='completed' THEN scheduled_date END DESC, scheduled_date,start_time LIMIT 60) a;
   SELECT coalesce(jsonb_agg(row_),'[]') INTO records FROM (
     SELECT d.id,d.channel,d.body,d.created_at,d.pinned,d.author=membership mine,public.fn_hg_caller_display_name((SELECT user_id FROM public.commander_home_members m WHERE m.id=d.author AND m.group_id=p_group)) AS author
     FROM public.hg_discussion d WHERE d.group_id=p_group AND
       ((d.game_id=p_game AND d.channel='game') OR (d.channel='updates' AND (d.game_id IS NULL OR d.game_id=p_game))
          OR (d.channel IN('hosts','audit') AND staff))
     ORDER BY d.pinned DESC,d.created_at DESC LIMIT 80) row_;
   IF staff THEN
     SELECT jsonb_build_object('games',count(*),'completed',count(*) FILTER(WHERE status='completed'),
       'cancelled',count(*) FILTER(WHERE status='cancelled'),
       'confirmed',(SELECT count(*) FROM public.commander_home_rsvps r JOIN public.commander_home_games e ON e.id=r.game_id
         WHERE e.group_id=p_group AND e.scheduled_date>=current_date-90 AND r.response='yes' AND r.is_confirmed),
       'checked',(SELECT count(*) FROM public.commander_home_rsvps r JOIN public.commander_home_games e ON e.id=r.game_id
         WHERE e.group_id=p_group AND e.scheduled_date>=current_date-90 AND r.checked_in_at IS NOT NULL),
       'repeat',(SELECT count(*) FROM (SELECT r.user_id FROM public.commander_home_rsvps r JOIN public.commander_home_games e ON e.id=r.game_id
         WHERE e.group_id=p_group AND e.scheduled_date>=current_date-90 AND r.checked_in_at IS NOT NULL GROUP BY r.user_id HAVING count(*)>1) a))
       INTO summary FROM public.commander_home_games WHERE group_id=p_group AND scheduled_date>=current_date-90;
     SELECT jsonb_build_object('responses',count(*),'organized',count(*) FILTER(WHERE organized),
       'accurate',count(*) FILTER(WHERE accurate),'returning',count(*) FILTER(WHERE repeat_visit))
       INTO feedback FROM public.hg_opinions WHERE game_id=p_game HAVING count(*)>=5;
   END IF;
   RETURN jsonb_build_object('staff',staff,'owner',viewer=own,'helper',helper,'games',event_list,'messages',records,
     'rules',lib.house,'welcome',lib.welcome,'active',running,'attended',attended,'summary',summary,'feedback',feedback,
     'answered',EXISTS(SELECT 1 FROM public.hg_opinions WHERE game_id=p_game AND player=membership),
     'canSee',coalesce(admitted,false),'arrival',CASE WHEN admitted AND plan.game_id IS NOT NULL THEN jsonb_build_object('name',plan.location_name,'address',plan.address,'directions',plan.directions) END,
     'setup',CASE WHEN staff AND running THEN to_jsonb(plan) END,
     'helpers',CASE WHEN staff THEN (SELECT coalesce(jsonb_agg(jsonb_build_object('id',user_id,'name',public.fn_hg_caller_display_name(user_id))),'[]') FROM public.commander_home_members WHERE group_id=p_group AND status='approved' AND user_id IS NOT NULL) END,
     'templates',CASE WHEN staff THEN coalesce(lib.templates,'{}') END,'venues',CASE WHEN viewer=own THEN coalesce(lib.venues,'{}') END,
     'links',CASE WHEN viewer=own THEN (SELECT coalesce(jsonb_agg(a),'[]') FROM (SELECT id,expires_at,revoked,redeemed,created_at FROM public.hg_invitations WHERE group_id=p_group ORDER BY created_at DESC LIMIT 20) a) END,
     'visits',(SELECT count(*) FROM public.commander_home_rsvps r JOIN public.commander_home_games e ON e.id=r.game_id WHERE e.group_id=p_group AND r.user_id=viewer AND r.checked_in_at IS NOT NULL));
 ELSIF p_action='feedback' THEN
   IF NOT attended THEN RAISE EXCEPTION 'ATTENDANCE_REQUIRED'; END IF;
   INSERT INTO public.hg_opinions VALUES(p_game,membership,(p_data->>'organized')::boolean,(p_data->>'accurate')::boolean,(p_data->>'again')::boolean) ON CONFLICT DO NOTHING;
   RETURN jsonb_build_object('success',true);
 ELSIF p_action='say' THEN
   IF thread NOT IN ('game','hosts','updates') OR (thread='game' AND running IS NOT TRUE) OR (thread='hosts' AND NOT staff)
     OR (thread='updates' AND NOT (staff OR helper)) OR coalesce(length(message_body),0) NOT BETWEEN 1 AND 1000 THEN RAISE EXCEPTION 'NOT_ALLOWED'; END IF;
   IF EXISTS(SELECT 1 FROM public.hg_discussion WHERE group_id=p_group AND author=membership AND channel=thread AND game_id IS NOT DISTINCT FROM (CASE WHEN thread='hosts' THEN NULL ELSE p_game END) AND body=message_body AND created_at>now()-interval '1 minute')
     THEN RETURN jsonb_build_object('success',true); END IF;
   IF (SELECT count(*) FROM public.hg_discussion WHERE group_id=p_group AND author=membership AND created_at>now()-interval '1 minute')>=15 THEN RAISE EXCEPTION 'WAIT_A_MINUTE'; END IF;
   INSERT INTO public.hg_discussion(group_id,game_id,author,channel,body) VALUES(p_group,CASE WHEN thread='hosts' THEN NULL ELSE p_game END,membership,thread,message_body);
   RETURN jsonb_build_object('success',true);
 ELSIF p_action IN ('pin','delete') THEN
   IF p_action='pin' AND NOT staff THEN RAISE EXCEPTION 'NOT_ALLOWED'; END IF;
   IF p_action='pin' THEN
     UPDATE public.hg_discussion SET pinned=coalesce((p_data->>'on')::boolean,false) WHERE id=target AND group_id=p_group AND channel<>'audit';
   ELSE
     DELETE FROM public.hg_discussion WHERE id=target AND group_id=p_group AND channel<>'audit' AND (staff OR author=membership);
   END IF;
   IF NOT FOUND THEN RAISE EXCEPTION 'NOT_ALLOWED'; END IF;
   note:='Message Moderated';
 ELSIF NOT staff THEN RAISE EXCEPTION 'HOST_REQUIRED';
 ELSIF p_action='plan' AND running THEN
   IF chosen IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.commander_home_members WHERE group_id=p_group AND user_id=chosen AND status='approved') THEN RAISE EXCEPTION 'INVALID_HELPER'; END IF;
   SELECT coalesce(array_agg(DISTINCT x::uuid),'{}') INTO permitted FROM jsonb_array_elements_text(coalesce(p_data->'allowed','[]')) t(x)
     WHERE EXISTS(SELECT 1 FROM public.commander_home_members WHERE group_id=p_group AND user_id=x::uuid AND status='approved');
   INSERT INTO public.hg_plans(game_id,location_name,address,directions,audience,hours,allowed,helper)
   VALUES(p_game,left(label_,80),left(trim(p_data->>'address'),300),left(trim(p_data->>'directions'),1000),p_data->>'audience',(p_data->>'hours')::int,permitted,chosen)
   ON CONFLICT(game_id) DO UPDATE SET location_name=excluded.location_name,address=excluded.address,directions=excluded.directions,
     audience=excluded.audience,hours=excluded.hours,allowed=excluded.allowed,helper=excluded.helper,updated_at=now();
   note:='Arrival And Backup Settings Updated';
 ELSIF p_action='rules' THEN
   INSERT INTO public.hg_host_library(group_id,house,welcome) VALUES(p_group,left(coalesce(p_data->>'rules',''),2500),left(coalesce(p_data->>'welcome',''),500))
     ON CONFLICT(group_id) DO UPDATE SET house=excluded.house,welcome=excluded.welcome,updated_at=now();
   note:='Welcome And Rules Updated';
 ELSIF p_action IN ('template','venue','forget_template','forget_venue') THEN
   IF coalesce(length(label_),0) NOT BETWEEN 1 AND 60 OR label_ IN ('__proto__','constructor','prototype') OR (p_action LIKE '%venue' AND own<>viewer) THEN RAISE EXCEPTION 'NOT_ALLOWED'; END IF;
   INSERT INTO public.hg_host_library(group_id) VALUES(p_group) ON CONFLICT DO NOTHING;
   IF p_action='template' AND NOT coalesce(
     (p_data->>'min_players')::int BETWEEN 2 AND (p_data->>'max_players')::int
     AND (p_data->>'max_players')::int <= 100 AND (p_data->>'guest_limit')::int BETWEEN 0 AND 10
     AND p_data->>'scheduled_time' ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$',false) THEN RAISE EXCEPTION 'INVALID_TEMPLATE'; END IF;
   IF p_action IN ('template','forget_template') THEN
     UPDATE public.hg_host_library SET templates=CASE WHEN p_action='template' THEN templates||jsonb_build_object(label_,jsonb_build_object(
       'title',left(p_data->>'title',120),'game_type',left(p_data->>'game_type',40),'stakes',left(p_data->>'stakes',40),
       'scheduled_time',left(p_data->>'scheduled_time',5),'min_players',(p_data->>'min_players')::int,'max_players',(p_data->>'max_players')::int,
       'guest_limit',(p_data->>'guest_limit')::int,'allow_guests',(p_data->>'allow_guests')::boolean,'notes',left(p_data->>'notes',2000),'food_drinks',left(p_data->>'food_drinks',500))) ELSE templates-label_ END,updated_at=now() WHERE group_id=p_group;
   ELSE
     UPDATE public.hg_host_library SET venues=CASE WHEN p_action='venue' THEN venues||jsonb_build_object(label_,jsonb_build_object('name',label_,'address',left(p_data->>'address',300),'directions',left(p_data->>'directions',1000))) ELSE venues-label_ END,updated_at=now() WHERE group_id=p_group;
   END IF;
   IF EXISTS(SELECT 1 FROM public.hg_host_library WHERE group_id=p_group AND octet_length(templates::text)+octet_length(venues::text)>60000) THEN RAISE EXCEPTION 'LIBRARY_FULL'; END IF;
   note:='Host Library Updated';
 ELSIF p_action='invite' AND viewer=own THEN
   IF (SELECT count(*) FROM public.hg_invitations WHERE group_id=p_group AND created_at>now()-interval '1 hour')>=50 THEN RAISE EXCEPTION 'INVITATION_LIMIT'; END IF;
   ticket:=gen_random_uuid();
   INSERT INTO public.hg_invitations(group_id,creator,digest,expires_at) VALUES(p_group,viewer,sha256(convert_to(ticket::text,'UTF8')),now()+make_interval(hours=>greatest(1,least(168,(p_data->>'hours')::int))));
   note:='One-Time Invite Created';
 ELSIF p_action='revoke' AND viewer=own THEN
   UPDATE public.hg_invitations SET revoked=true WHERE id=target AND group_id=p_group;
   IF NOT FOUND THEN RAISE EXCEPTION 'LINK_UNAVAILABLE'; END IF;
   note:='Invitation Revoked';
 ELSE RAISE EXCEPTION 'NOT_ALLOWED';
 END IF;
 INSERT INTO public.hg_discussion(group_id,game_id,author,channel,body) VALUES(p_group,p_game,membership,'audit',note);
 RETURN jsonb_build_object('success',true,'ticket',ticket);
END $function$

;
CREATE OR REPLACE FUNCTION smarter_private.weekly_rakeback_email_destination(p_user uuid, p_club uuid, p_kind text)
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
 SELECT u.email FROM auth.users u JOIN public.profiles p ON p.id=u.id
 LEFT JOIN public.notification_preferences f ON f.user_id=u.id
 WHERE u.id=p_user AND u.email_confirmed_at IS NOT NULL AND u.deleted_at IS NULL AND u.email ~ '^[^@[:space:]]+@[^@[:space:]]+[.][^@[:space:].]+$'
 AND (u.banned_until IS NULL OR u.banned_until<=now()) AND NOT public.fn_ca_is_cert_account(u.id)
 AND f.email_enabled IS DISTINCT FROM false AND f.mute_all IS NOT TRUE
 AND (p_kind<>'club' OR EXISTS(SELECT FROM public.clubs c WHERE c.id=p_club AND c.owner_id=u.id))
 -- Verified seed records are still synthetic mailboxes. Device enrollment is independent.
 AND lower(split_part(u.email,'@',2)) !~ '(^|[.])(invalid|test|localhost|example)$'
 AND lower(split_part(u.email,'@',2)) NOT IN ('example.com','example.org','example.net','horses.smarter.poker','hydra.smarter.poker','horse.ai','bot.smarter.poker','hydra.bot')
 AND NOT (p.is_horse IS TRUE AND lower(u.email) LIKE 'horse%@smarter.poker')
$function$

;
CREATE OR REPLACE FUNCTION smarter_private.hg_trust_limit(p_kind text)
 RETURNS integer
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'pg_catalog'
AS $function$
 SELECT CASE p_kind WHEN 'join' THEN 10 WHEN 'invitation' THEN 50 WHEN 'announcement' THEN 20 WHEN 'report' THEN 5 END
$function$

;
CREATE OR REPLACE FUNCTION public.hg_plan_ops()
 RETURNS jsonb
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
 SELECT jsonb_build_object('games',(SELECT count(*) FROM public.commander_home_groups WHERE is_active),
   'hosts',(SELECT count(DISTINCT owner_id) FROM public.commander_home_groups WHERE is_active),
   'memberships',(SELECT count(*) FROM public.commander_home_members WHERE status='approved'),
   'pending',(SELECT count(*) FROM public.commander_home_members WHERE status='pending'),
   'reservations',(SELECT count(*) FROM public.commander_home_seat_reservations WHERE status='reserved'),
   'live',(SELECT count(*) FROM public.commander_home_games WHERE status='in_progress'),
   'today',(SELECT count(*) FROM public.commander_home_games e JOIN public.commander_home_groups g ON g.id=e.group_id
     WHERE e.scheduled_date=(now() AT TIME ZONE coalesce(nullif(e.timezone,''),g.timezone))::date AND e.status<>'cancelled'),
   'inactive',(SELECT count(*) FROM public.commander_home_groups WHERE is_active AND greatest(created_at,last_activity_at)<now()-interval '45 days'),
   'invites',(SELECT count(*) FROM public.hg_invitations WHERE created_at>=now()-interval '30 days'),
   'accepted',(SELECT count(*) FROM public.hg_invitations WHERE created_at>=now()-interval '30 days' AND redeemed),
   'reports',(SELECT count(*) FROM public.commander_home_content_reports WHERE status='pending'))
$function$

;
CREATE OR REPLACE FUNCTION public.hg_desk_ops()
 RETURNS jsonb
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
 SELECT public.hg_plan_ops()||jsonb_build_object(
  'created',(SELECT count(*) FROM public.commander_home_groups WHERE created_at>=now()-interval '30 days'),
  'onboarded',(SELECT count(*) FROM public.commander_home_groups g WHERE g.is_active AND EXISTS(SELECT 1 FROM public.commander_home_games e WHERE e.group_id=g.id)
      AND EXISTS(SELECT 1 FROM public.commander_home_members m WHERE m.group_id=g.id AND m.status='approved' AND m.user_id<>g.owner_id)),
  'tables',(SELECT count(*) FROM public.commander_home_game_tables WHERE status='running'),
  'possibleDuplicates',(SELECT count(*) FROM (SELECT lower(name),lower(city),lower(state) FROM public.commander_home_groups WHERE is_active GROUP BY 1,2,3 HAVING count(*)>1) d),
  'failedPush',(SELECT count(DISTINCT o.id) FROM public.hg_alert_log l JOIN public.notifications n ON n.id=l.notification_id JOIN public.push_outbox o
      ON o.recipient_user_id=n.user_id AND o.related_entity_id=n.id AND o.created_at BETWEEN l.created_at-interval '1 minute' AND l.created_at+interval '1 minute'
      WHERE l.created_at>=now()-interval '7 days' AND o.status='failed'),
  'emailSent',(SELECT count(*) FROM public.hg_alert_emails WHERE status='sent' AND created_at>=now()-interval '7 days'),
  'emailFailed',(SELECT count(*) FROM public.hg_alert_emails WHERE status='failed' AND created_at>=now()-interval '7 days'),
  'emailSkipped',(SELECT count(*) FROM public.hg_alert_emails WHERE status='skipped' AND created_at>=now()-interval '7 days'),
  'cappedPush',(SELECT count(*) FROM public.hg_alert_log l JOIN public.notifications n ON n.id=l.notification_id
      WHERE l.created_at>=now()-interval '7 days' AND n.data->>'hg_capped'='true'),
  'opsAlerts',(SELECT count(*) FROM public.operational_alert_events a WHERE a.source='home-games-ops'
      AND a.status='firing' AND a.investigation_status IN ('new','investigating')),
  'cases',(SELECT coalesce(jsonb_agg(c),'[]') FROM (SELECT h.id,h.topic,h.created_at,m.group_id,h.member_id,h.diagnostics,h.diagnosed_at
   FROM public.hg_help h JOIN public.commander_home_members m ON m.id=h.member_id WHERE h.resolved_at IS NULL ORDER BY h.created_at LIMIT 40) c),
  'support',(SELECT count(*) FROM public.hg_help WHERE resolved_at IS NULL),
  'topics',(SELECT coalesce(jsonb_agg(t),'[]') FROM (SELECT topic,count(*) open_count FROM public.hg_help WHERE resolved_at IS NULL GROUP BY topic) t))
$function$

;
CREATE OR REPLACE FUNCTION public.hg_journey_ops(p_days integer DEFAULT 30)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
 WITH w AS (SELECT least(greatest(coalesce(p_days,30),1),365) AS days,
   now()-make_interval(days=>least(greatest(coalesce(p_days,30),1),365)) AS since)
 SELECT jsonb_build_object('days',w.days,
  'listingViews',(SELECT coalesce(sum(v.views),0) FROM public.hg_listing_views v WHERE v.day>=(w.since)::date),
  'joinRequests',(SELECT count(*) FROM public.commander_home_members m JOIN public.commander_home_groups g ON g.id=m.group_id
     WHERE m.created_at>=w.since AND m.user_id IS NOT NULL AND m.user_id<>g.owner_id AND NOT m.is_roster_only),
  'approvals',(SELECT count(*) FROM public.commander_home_members m JOIN public.commander_home_groups g ON g.id=m.group_id
     WHERE m.status='approved' AND coalesce(m.joined_at,m.created_at)>=w.since AND m.user_id IS NOT NULL
       AND m.user_id<>g.owner_id AND NOT m.is_roster_only),
  'firstRsvp',(SELECT count(*) FROM (SELECT r.user_id,min(r.responded_at) AS first_at FROM public.commander_home_rsvps r
     WHERE r.response='yes' GROUP BY r.user_id) f WHERE f.first_at>=w.since),
  'firstSeatLock',(SELECT count(*) FROM (SELECT s.user_id,min(s.claimed_at) AS first_at FROM public.commander_home_seat_reservations s
     WHERE s.user_id IS NOT NULL GROUP BY s.user_id) f WHERE f.first_at>=w.since),
  'firstCheckIn',(SELECT count(*) FROM (SELECT r.user_id,min(r.checked_in_at) AS first_at FROM public.commander_home_rsvps r
     WHERE r.checked_in_at IS NOT NULL GROUP BY r.user_id) f WHERE f.first_at>=w.since),
  'returnedForSecond',(SELECT count(*) FROM (SELECT r.user_id,(array_agg(r.checked_in_at ORDER BY r.checked_in_at))[2] AS second_at
     FROM public.commander_home_rsvps r WHERE r.checked_in_at IS NOT NULL GROUP BY r.user_id) f WHERE f.second_at>=w.since))
 FROM w
$function$

;
CREATE OR REPLACE FUNCTION public.hg_daily_summary(p_day date)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
 WITH w AS (SELECT p_day::timestamp AT TIME ZONE 'America/Chicago' AS lo,(p_day+1)::timestamp AT TIME ZONE 'America/Chicago' AS hi)
 SELECT jsonb_build_object('day',p_day,
  'newGroups',(SELECT count(*) FROM public.commander_home_groups g WHERE g.created_at>=w.lo AND g.created_at<w.hi),
  'gamesRun',(SELECT count(*) FROM public.commander_home_games e WHERE e.scheduled_date=p_day AND e.status IN ('in_progress','completed')),
  'seatsFilled',(SELECT count(*) FROM public.commander_home_seat_reservations s JOIN public.commander_home_games e ON e.id=s.seat_event_id
     WHERE e.scheduled_date=p_day AND e.status IN ('in_progress','completed') AND (s.status IN ('reserved','seated') OR s.seated_at IS NOT NULL)),
  'alertsCreated',(SELECT count(*) FROM public.hg_alert_log l WHERE l.created_at>=w.lo AND l.created_at<w.hi),
  'failedAlerts',(SELECT count(DISTINCT o.id) FROM public.hg_alert_log l JOIN public.push_outbox o ON o.related_entity_id=l.notification_id
     WHERE l.created_at>=w.lo AND l.created_at<w.hi AND o.status='failed')
    +(SELECT count(*) FROM public.hg_alert_emails e WHERE e.created_at>=w.lo AND e.created_at<w.hi AND e.status='failed'),
  'emailsSent',(SELECT count(*) FROM public.hg_alert_emails e WHERE e.sent_at>=w.lo AND e.sent_at<w.hi),
  'cappedPushes',(SELECT count(*) FROM public.hg_alert_log l JOIN public.notifications n ON n.id=l.notification_id
     WHERE l.created_at>=w.lo AND l.created_at<w.hi AND n.data->>'hg_capped'='true'),
  'newSupport',(SELECT count(*) FROM public.hg_help h WHERE h.created_at>=w.lo AND h.created_at<w.hi),
  'openSupport',(SELECT count(*) FROM public.hg_help h WHERE h.resolved_at IS NULL),
  'openOpsAlerts',(SELECT count(*) FROM public.operational_alert_events a WHERE a.source='home-games-ops'
     AND a.status='firing' AND a.investigation_status IN ('new','investigating')))
 FROM w
$function$

;
