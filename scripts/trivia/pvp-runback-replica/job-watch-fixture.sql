\set ON_ERROR_STOP on
-- The roles exist already: fixture.sql made them on this server.
ALTER ROLE service_role SET statement_timeout = '8s';
CREATE SCHEMA extensions;
CREATE TABLE extensions.pg_stat_statements(userid oid, query text, calls bigint, total_exec_time double precision);
INSERT INTO extensions.pg_stat_statements SELECT 'service_role'::regrole, 'WITH pgrst_source AS (SELECT * FROM "public"."seed"())', 1, 1;
CREATE TABLE cron_execution_log(job_name text, status text, started_at timestamptz, error text);
CREATE TABLE trivia_tournaments(id uuid, schedule_kind text, scheduled_local_time time, scheduled_local_date date, start_time timestamptz,
    end_time timestamptz, lifecycle_state text, engine_version text, horse_population_mode text, horse_target integer, format_snapshot jsonb, final_resolved_at timestamptz);
CREATE TABLE trivia_competitive_cutover_certificates(gate_key text, enabled boolean, certificate_version integer, created_at timestamptz);
CREATE TABLE trivia_tournament_horse_schedule(tournament_id uuid, status text, planned_join_at timestamptz);
CREATE TABLE trivia_tournament_entrants(tournament_id uuid, participant_kind text, entry_state text);
CREATE TABLE trivia_tournament_bracket_rounds(tournament_id uuid, round_number integer, status text, opens_at timestamptz, deadline_at timestamptz);
CREATE TABLE trivia_tournament_seats(matchup_id uuid, seat_no smallint, tournament_id uuid, round_number integer, participant_kind text, session_opened_at timestamptz);
CREATE TABLE trivia_tournament_horse_actions(matchup_id uuid, seat_no smallint, "position" smallint, outcome text);
CREATE FUNCTION trivia_tournament_clock() RETURNS timestamptz LANGUAGE sql AS 'SELECT clock_timestamp()';
CREATE FUNCTION trivia_event_flag_enabled(text) RETURNS boolean LANGUAGE sql AS 'SELECT false';
CREATE FUNCTION trivia_tournament_local_start_utc(d date, tz text, t time) RETURNS timestamptz LANGUAGE sql AS 'SELECT (d + t) AT TIME ZONE tz';
