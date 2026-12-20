-- Isolated PostgreSQL only. Reproduce the service RPC and its journal projection.
CREATE SCHEMA auth;
CREATE SCHEMA smarter_private;
CREATE ROLE anon;
CREATE ROLE authenticated;
CREATE ROLE service_role;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$ SELECT NULL::uuid $$;
CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql AS $$ SELECT current_setting('role') $$;
CREATE TABLE profiles(id uuid PRIMARY KEY, role text, username text, full_name text, diamonds numeric);
CREATE TABLE ca_payout_freeze(scope text, cleared_at timestamptz);
CREATE TABLE ca_mint_policy(id int PRIMARY KEY, per_operation_cap_chips numeric, per_operation_cap_diamonds numeric,
 rolling_24h_cap_chips numeric, rolling_24h_cap_diamonds numeric);
INSERT INTO ca_mint_policy VALUES(1,1000,1000,2000,2000);
CREATE TABLE ca_op_claims(op_id text PRIMARY KEY, fn_name text, claimed_by uuid, result jsonb, finalized_at timestamptz);
CREATE TABLE diamond_transactions(id uuid DEFAULT gen_random_uuid(), user_id uuid, type text, transaction_type text,
 amount numeric, balance_after numeric, description text, source text, metadata jsonb, counterparty text, issuance_class text, reference_id text);
CREATE TABLE ca_mint_ledger(op_id text UNIQUE, action text, asset text, holder_type text, holder_id uuid, holder_label text,
 amount numeric, balance_before numeric, balance_after numeric, supply_after numeric, reason text, performed_by uuid,
 performed_by_label text, chip_ledger_id uuid, diamond_tx_id uuid);
CREATE TABLE smarter_private.diamond_supply_parts(writer_pid integer PRIMARY KEY, net numeric NOT NULL);
CREATE FUNCTION fn_ca_mint_issued_24h(text) RETURNS numeric LANGUAGE sql AS $$ SELECT 0::numeric $$;
CREATE FUNCTION fn_ca_launch_opening_authorized(text,text,text,uuid,numeric) RETURNS boolean LANGUAGE sql AS $$ SELECT false $$;
CREATE FUNCTION fn_ca_release_claim(text,text,jsonb) RETURNS jsonb LANGUAGE sql AS $$ SELECT $3 $$;
CREATE OR REPLACE FUNCTION smarter_private.capture_diamond_supply_delta()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
DECLARE
  movement numeric := 0;
BEGIN
  IF TG_OP = 'TRUNCATE' THEN
    DELETE FROM smarter_private.diamond_supply_parts WHERE writer_pid > 0;
    UPDATE smarter_private.diamond_supply_parts SET net = 0 WHERE writer_pid = 0;
    RETURN NULL;
  END IF;
  IF TG_OP <> 'INSERT' AND OLD.asset = 'diamonds' THEN
    movement := CASE WHEN OLD.action = 'mint' THEN -OLD.amount ELSE OLD.amount END;
  END IF;
  IF TG_OP <> 'DELETE' AND NEW.asset = 'diamonds' THEN
    movement := movement + CASE WHEN NEW.action = 'mint' THEN NEW.amount ELSE -NEW.amount END;
  END IF;
  IF movement <> 0 THEN
    INSERT INTO smarter_private.diamond_supply_parts AS parts (writer_pid, net)
    VALUES (pg_backend_pid(), movement)
    ON CONFLICT (writer_pid) DO UPDATE SET net = parts.net + EXCLUDED.net;
  END IF;
  RETURN NULL;
END;
$function$;
CREATE OR REPLACE FUNCTION public.fn_ca_mint_supply(p_asset text)
 RETURNS numeric
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT COALESCE(SUM(CASE WHEN action = 'mint' THEN amount ELSE -amount END), 0)
    FROM public.ca_mint_ledger WHERE asset = p_asset;
$function$;
INSERT INTO profiles(id,username,diamonds) VALUES ('aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa','Phone fixture',10);
INSERT INTO ca_mint_ledger(asset,action,amount) VALUES ('diamonds','mint',300),('chips','mint',900);
INSERT INTO smarter_private.diamond_supply_parts VALUES(0,300);
CREATE TRIGGER ca_diamond_supply_delta AFTER INSERT OR UPDATE OR DELETE ON ca_mint_ledger
 FOR EACH ROW EXECUTE FUNCTION smarter_private.capture_diamond_supply_delta();
CREATE TRIGGER ca_diamond_supply_reset AFTER TRUNCATE ON ca_mint_ledger
 FOR EACH STATEMENT EXECUTE FUNCTION smarter_private.capture_diamond_supply_delta();
INSERT INTO ca_mint_ledger(asset,action,amount) VALUES ('diamonds','burn',40);
-- The installed preimage includes Club Arena's opening grant ceiling guard.
-- MINT PREIMAGE
REVOKE ALL ON FUNCTION public.fn_ca_mint(text,text,uuid,numeric,text,text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.fn_ca_mint(text,text,uuid,numeric,text,text,text) TO service_role;
CREATE FUNCTION phone_mint_fixture(op text) RETURNS jsonb LANGUAGE sql AS $$
 SELECT fn_ca_mint('diamonds','player','aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa',500,'Phone verification: 500 Diamonds',op,'promotional')
$$;
