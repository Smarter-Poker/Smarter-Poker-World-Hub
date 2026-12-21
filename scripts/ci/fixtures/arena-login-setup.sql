-- Existing login consumer and counter, 2026-12-20. Local synthetic accounts only.

CREATE TABLE auth.users(id uuid PRIMARY KEY, email text, is_anonymous boolean DEFAULT false, last_sign_in_at timestamptz);
CREATE TABLE profiles(id uuid PRIMARY KEY, username text,display_name text,alias text,created_at timestamptz DEFAULT now(),phone_verified boolean DEFAULT false);
CREATE VIEW smarter_private.sp_real_humans AS SELECT p.* FROM profiles p JOIN auth.users u USING(id) WHERE NOT u.is_anonymous;
CREATE TABLE smarter_private.player_login_counts(user_id uuid PRIMARY KEY,logins integer,last_sign_in_at timestamptz,updated_at timestamptz);
CREATE TABLE smarter_private.kings_phone_offer_deliveries(user_id uuid PRIMARY KEY,status text,reason text,login_number integer,sender_user_id uuid,conversation_id uuid,message_id uuid,push_outbox_id uuid,push_status text,last_error text);
CREATE TABLE ca_mint_ledger(op_id text);
CREATE TABLE diamond_transactions(user_id uuid, transaction_type text,reference_id text);
CREATE TABLE push_outbox(id uuid DEFAULT gen_random_uuid(),recipient_user_id uuid,title text,body text,url text,tag text,event text,status text,related_entity_id uuid);
ALTER TABLE clubs ADD COLUMN lifecycle_status text DEFAULT 'active';
ALTER TABLE social_conversations ADD COLUMN last_message_at timestamptz;
CREATE TABLE messenger_scheduled(id uuid,conversation_id uuid,sender_id uuid,text text,message_type text,media_url text,status text, scheduled_at timestamptz,updated_at timestamptz);
CREATE TABLE messenger_participants(conversation_id uuid,user_id uuid);
CREATE TABLE messenger_messages(conversation_id uuid,sender_id uuid,text text,message_type text,media_url text,status text);
CREATE TABLE messenger_conversations(id uuid,last_message_text text,last_message_at timestamptz,updated_at timestamptz);
CREATE TABLE wheel_spins(user_id uuid,host_id uuid DEFAULT '00000000-0000-0000-0000-000000000802',is_welcome boolean DEFAULT true);
CREATE TABLE wheel_configs(host_id uuid,enabled boolean,welcome_spin_enabled boolean,welcome_budget_chips numeric);
CREATE TABLE diamond_game_configs(host_id uuid,game text,enabled boolean,max_multiplier_cents int,allow_fixture_accounts boolean);
CREATE TABLE diamond_game_pools(host_id uuid,game text,reserved_chips numeric);
CREATE TABLE plinko_tables(activated_at timestamptz,max_multiplier_cents int);
CREATE TABLE ca_payout_freeze(scope text,cleared_at timestamptz);
INSERT INTO wheel_configs VALUES ('00000000-0000-0000-0000-000000000802',true,true,500);
INSERT INTO diamond_game_configs SELECT host_id,unnest(ARRAY['crash','crossing','mines','plinko']),true,2000,false FROM wheel_configs;
INSERT INTO plinko_tables VALUES(now(),2000);
CREATE FUNCTION fn_wheel_state_v2(uuid,bigint) RETURNS jsonb LANGUAGE sql AS $$SELECT '{}'::jsonb$$;
CREATE FUNCTION fn_wheel_host(uuid,OUT host_id uuid,OUT host_kind text) LANGUAGE sql AS $$SELECT host_id,'union'::text FROM wheel_configs$$;
CREATE FUNCTION fn_wheel_v2_enabled() RETURNS boolean LANGUAGE sql AS $$SELECT true$$;
CREATE FUNCTION fn_wheel_v2_welcome_spent(uuid) RETURNS numeric LANGUAGE sql AS $$SELECT 0$$;
CREATE FUNCTION fn_ca_bridge_rate() RETURNS int LANGUAGE sql AS $$SELECT 100$$;
CREATE FUNCTION fn_diamond_game_owner(uuid,text) RETURNS uuid LANGUAGE sql AS $$SELECT '00000000-0000-0000-0000-000000000801'::uuid$$;
CREATE FUNCTION fn_diamond_game_cover(uuid,text) RETURNS numeric LANGUAGE sql AS $$SELECT 500$$;
CREATE FUNCTION fn_diamond_spin_available(uuid) RETURNS numeric LANGUAGE sql AS $$SELECT 500$$;
CREATE FUNCTION fn_diamond_spins_owner_agreed(uuid,text) RETURNS boolean LANGUAGE sql AS $$SELECT true$$;
CREATE FUNCTION fn_ca_is_fixture_account(uuid) RETURNS boolean LANGUAGE sql AS $$SELECT false$$;
CREATE FUNCTION fn_ca_is_cert_account(uuid) RETURNS boolean LANGUAGE sql AS $$SELECT false$$;
CREATE FUNCTION fn_diamond_game_cap_cents(diamond_game_configs,diamond_game_pools,numeric,numeric,int) RETURNS int LANGUAGE sql AS $$SELECT $5$$;
INSERT INTO auth.users(id,email) VALUES ('7f5b582a-b07e-40c6-81cc-35fbfd74b885','support@smarter.poker');
INSERT INTO profiles(id,username) SELECT id,'support' FROM auth.users;
REVOKE ALL ON FUNCTION fn_messenger_dispatch_scheduled(integer) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION fn_messenger_dispatch_scheduled(integer) TO service_role;

CREATE OR REPLACE FUNCTION smarter_private.record_player_login(p_user_id uuid, p_signed_in_at timestamp with time zone, p_previous_sign_in_at timestamp with time zone)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  c_same_login constant interval := interval '30 minutes';
  v_row record;
  v_try integer := 0;
BEGIN
  IF p_user_id IS NULL OR p_signed_in_at IS NULL THEN
    RETURN NULL;
  END IF;
  LOOP
    v_try := v_try + 1;
    SELECT l.logins, l.last_sign_in_at INTO v_row
      FROM smarter_private.player_login_counts l
     WHERE l.user_id = p_user_id
     FOR UPDATE;
    IF FOUND THEN
      IF p_signed_in_at - v_row.last_sign_in_at >= c_same_login THEN
        UPDATE smarter_private.player_login_counts
           SET logins = v_row.logins + 1, last_sign_in_at = p_signed_in_at, updated_at = clock_timestamp()
         WHERE user_id = p_user_id;
        RETURN v_row.logins + 1;
      END IF;
      UPDATE smarter_private.player_login_counts
         SET last_sign_in_at = GREATEST(v_row.last_sign_in_at, p_signed_in_at), updated_at = clock_timestamp()
       WHERE user_id = p_user_id;
      RETURN NULL;
    END IF;
    -- First sign-in seen for this account. An earlier sign-in at least 30
    -- minutes before this one (an account older than this count) is its first
    -- login, so this one is its second.
    INSERT INTO smarter_private.player_login_counts (user_id, logins, last_sign_in_at)
    VALUES (p_user_id,
            CASE WHEN p_previous_sign_in_at IS NOT NULL
                      AND p_signed_in_at - p_previous_sign_in_at >= c_same_login
                 THEN 2 ELSE 1 END,
            p_signed_in_at)
    ON CONFLICT (user_id) DO NOTHING
    RETURNING logins INTO v_row;
    IF FOUND THEN
      RETURN v_row.logins;
    END IF;
    IF v_try >= 2 THEN
      -- ON CONFLICT waited for the other inserter, so its row is visible now;
      -- reaching here twice means it rolled back twice. The trigger records it.
      RAISE EXCEPTION 'player_login_count_contended';
    END IF;
  END LOOP;
END
$function$;
CREATE TRIGGER sign_in AFTER UPDATE OF last_sign_in_at ON auth.users FOR EACH ROW
 WHEN (NEW.last_sign_in_at IS DISTINCT FROM OLD.last_sign_in_at) EXECUTE FUNCTION smarter_private.on_auth_sign_in();
CREATE TRIGGER signup AFTER INSERT ON auth.users FOR EACH ROW EXECUTE FUNCTION smarter_private.on_auth_sign_in();
INSERT INTO auth.users(id,last_sign_in_at) VALUES (gen_random_uuid(),now()-interval '2 days');
