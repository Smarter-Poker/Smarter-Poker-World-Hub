-- Local-only stand-ins for existing read models.
ALTER TABLE profiles ADD COLUMN app_settings jsonb, ADD COLUMN preferences jsonb,
 ADD COLUMN diamond_balance bigint DEFAULT 0, ADD COLUMN total_hands_played int DEFAULT 0,
 ADD COLUMN last_seen timestamptz, ADD COLUMN phone text;
ALTER TABLE auth.users ADD COLUMN raw_user_meta_data jsonb, ADD COLUMN deleted_at timestamptz, ADD COLUMN banned_until timestamptz;
ALTER TABLE ca_mint_ledger ADD COLUMN diamond_tx_id uuid, ADD COLUMN holder_id uuid, ADD COLUMN action text,
 ADD COLUMN asset text, ADD COLUMN holder_type text, ADD COLUMN amount numeric, ADD COLUMN reason text;
ALTER TABLE diamond_transactions ADD COLUMN id uuid, ADD COLUMN amount bigint;
CREATE TABLE player_stats(user_id uuid,hands_played int);
CREATE TABLE notification_preferences(user_id uuid PRIMARY KEY,quiet_hours_tz text, quiet_hours_start smallint,quiet_hours_end smallint,
 mute_all boolean,marketing_enabled boolean,social_alerts boolean,push_enabled boolean,push_type_prefs jsonb);
CREATE TABLE tournaments(id uuid PRIMARY KEY,status text,buy_in_amount numeric,buy_in_fee numeric);
CREATE TABLE tournament_players(tournament_id uuid,user_id uuid,status text);
CREATE TABLE table_seats(user_id uuid,left_at timestamptz);
CREATE TABLE ca_signup_promo_verified_phones(user_id uuid,phone_hash text);
CREATE SCHEMA extensions;
CREATE EXTENSION pgcrypto WITH SCHEMA extensions;
ALTER TABLE smarter_private.kings_phone_offer_deliveries ADD COLUMN decided_at timestamptz DEFAULT now();
CREATE OR REPLACE FUNCTION fn_wheel_state_v2(uuid,bigint) RETURNS jsonb LANGUAGE sql AS $$
 SELECT jsonb_build_object('ok',true,'enabled',true,'available',true,
   'welcome',jsonb_build_object('available',smarter_private.arena_welcome_spin(auth.uid(),$1))) $$;
