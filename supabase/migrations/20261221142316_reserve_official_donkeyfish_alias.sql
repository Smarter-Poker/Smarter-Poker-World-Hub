-- Tier 2. Owner-directed official poker alias. Author: Codex, 2026-12-21.
-- Affects public.profiles, is_reserved_username and fn_protect_profile_username_and_gate.
-- Reuse the installed row guard. No alteration or lock of live table structure.
-- The alias resolver uses alias first, then username. An availability lookup
-- cannot guard direct writes, and the username index does not cover aliases.
-- Keep the brand username, profile links and historical records unchanged.
-- The verified publisher is also the platform sender. Never transfer a name.
BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '12s';
DO $pre$
BEGIN
  IF md5(pg_get_functiondef('public.is_reserved_username(text)'::regprocedure))
     IS DISTINCT FROM 'e26a76c88a50bd960c94d55b334151f2' THEN
    RAISE EXCEPTION 'Reserved names preimage changed';
  END IF;
  IF md5(pg_get_functiondef('public.fn_protect_profile_username_and_gate()'::regprocedure))
     IS DISTINCT FROM 'c2c87d5579b31a8481ca044d5e20a82e' THEN
    RAISE EXCEPTION 'Profile guard preimage changed';
  END IF;
  IF NOT EXISTS (
    SELECT FROM pg_trigger WHERE tgrelid = 'public.profiles'::regclass
      AND tgfoid = 'public.fn_protect_profile_username_and_gate()'::regprocedure
      AND tgname = 'trg_protect_profile_username_and_gate' AND tgtype = 23
      AND tgenabled IN ('O','A') AND tgqual IS NULL AND tgattr = ''
  ) THEN
    RAISE EXCEPTION 'Expected enabled profile guard for every insert and update';
  END IF;
  IF NOT EXISTS (
    SELECT FROM public.profiles
    WHERE id = '2d1cd6c3-5700-4af9-a271-d4863fdab20d'
      AND username = 'smarterpoker' AND alias = 'SmarterPokerOfficial'
      AND display_name = 'Smarter.Poker Official'
  ) THEN
    RAISE EXCEPTION 'Official identity changed';
  END IF;
  IF EXISTS (
    SELECT FROM public.profiles
    WHERE lower(btrim(alias, E' @\t\n\r')) = 'donkeyfish'
       OR lower(btrim(username, E' @\t\n\r')) = 'donkeyfish'
  ) THEN
    RAISE EXCEPTION 'Poker alias already in use';
  END IF;
END
$pre$;

CREATE OR REPLACE FUNCTION public.is_reserved_username(p_username text)
 RETURNS boolean
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO 'public'
AS $function$
DECLARE
  v text;
  v_exact text[] := ARRAY[
    -- System / admin
    'admin','administrator','root','sudo','superuser','system','sys','default',
    'staff','owner','mod','moderator','manager','team','official','officials',
    'verified','certified','authentic','authorized','employee','employees',
    'founder','ceo','cto','cfo','coo','exec','executive',
    -- Support / contact
    'support','helpdesk','helpcenter','helpcentre','help','helpme','helpus',
    'contact','contactus','contact_us','info','inquiry','hello','hi',
    'customerservice','customer_service','customersupport','customer_support',
    'cs','csr','faq','feedback','report','abuse',
    -- Brand: Smarter.Poker
    'smarter','smarterpoker','smartpoker','smarter_poker','smarter.poker',
    'smarter_pkr','smarterpkr','smarter_official','smarterofficial',
    'smarter_support','smarter_team','smarter_admin','smarter_help',
    'smarter_staff','smarter_mod','smarterpoker_official','smarterpoker_team',
    'smarterpoker_support','smarterpoker_admin','smarterpoker_help',
    'sp_official','sp_support','sp_admin','sp_team',
    -- Sub-products
    'jarvis','geeves','pokerbrain','poker_brain','clubarena','club_arena',
    'clubcommander','club_commander','clubcomm','pokernearme','poker_near_me',
    -- Founder / known accounts
    'donkeyfish','kingfish','danbekavac','dan_bekavac','dan.bekavac','bekavac','dbekavac',
    -- Generic AI / bots
    'bot','robot','ai','gpt','chatgpt','claude','openai','anthropic',
    -- Web / dev infra
    'api','apis','www','web','app','apps','mobile','http','https','ftp',
    'dev','prod','staging','localhost','test','testing','demo','example',
    'sample','samples',
    -- Auth / security
    'password','passwd','login','signup','signin','signout','logout',
    'register','security','auth','authentication','oauth','sso','session',
    'token','mfa','2fa','otp','verify','verification',
    -- Communication
    'email','mail','postmaster','webmaster','hostmaster','noreply','no_reply',
    'mailer','mailerdaemon','newsletter',
    -- Money / finance
    'money','cash','bank','banking','wallet','treasury','payment','payments',
    'billing','invoice','stripe','paypal','venmo','cashapp','zelle','square',
    'applepay','googlepay','plaid',
    -- Poker terms
    'poker','dealer','tournament','tournaments','cashier','casino','casinos',
    'vip','vips','premium','pro','pros','gold','silver','platinum',
    'diamond','diamonds','chip','chips','table','tables','lobby',
    -- Competitor / impersonation
    'pokerstars','ggpoker','partypoker','888poker','americascardroom','acr',
    'wsop','worldseries','pokerbros','clubgg','pokerrrr','suprema','pokerdom',
    'naturalpoker','x-poker','xpoker',
    -- Scam / spam
    'free','freemoney','free_money','winner','winners','prize','jackpot',
    'lottery','claim','claimnow','claim_now','urgent','alert','warning',
    'notice','security_alert','account_locked','password_reset','verify_now',
    -- Generic placeholders
    'null','undefined','nil','none','void','anonymous','anon','guest','user',
    'users','everyone','all','nobody','somebody','default','me','you','i',
    -- Edge cases
    'dot','period','underscore','hyphen','space','tab'
  ];
BEGIN
  v := lower(trim(both ' @' from coalesce(p_username, '')));
  IF v IS NULL OR v = '' THEN RETURN true; END IF;

  -- Exact-match
  IF v = ANY(v_exact) THEN RETURN true; END IF;

  -- Prefix patterns - brand impersonation
  IF v ~ '^smarter[._]'      THEN RETURN true; END IF;  -- smarter_X, smarter.X
  IF v ~ '^smarterpoker'     THEN RETURN true; END IF;  -- anything starting with smarterpoker
  IF v ~ '^smartpoker'       THEN RETURN true; END IF;
  IF v ~ '^smarterpkr'       THEN RETURN true; END IF;
  IF v ~ '^jarvis[._0-9]'    THEN RETURN true; END IF;
  IF v ~ '^geeves[._0-9]'    THEN RETURN true; END IF;
  IF v ~ '^kingfish'         THEN RETURN true; END IF;  -- kingfish*, no impersonation of Dan
  IF v ~ '^bekavac'          THEN RETURN true; END IF;
  IF v ~ '^danbekavac'       THEN RETURN true; END IF;
  IF v ~ '^pokerbrain'       THEN RETURN true; END IF;
  IF v ~ '^clubarena'        THEN RETURN true; END IF;
  IF v ~ '^clubcommander'    THEN RETURN true; END IF;

  -- Prefix patterns - system role impersonation (must have separator to avoid blocking 'admins'-as-substring etc)
  IF v ~ '^admin[._]'        THEN RETURN true; END IF;
  IF v ~ '^support[._]'      THEN RETURN true; END IF;
  IF v ~ '^staff[._]'        THEN RETURN true; END IF;
  IF v ~ '^official[._]'     THEN RETURN true; END IF;
  IF v ~ '^moderator[._]'    THEN RETURN true; END IF;
  IF v ~ '^help[._]'         THEN RETURN true; END IF;

  -- Suffix patterns - system role impersonation
  IF v ~ '_admin$'           THEN RETURN true; END IF;
  IF v ~ '_support$'         THEN RETURN true; END IF;
  IF v ~ '_staff$'           THEN RETURN true; END IF;
  IF v ~ '_official$'        THEN RETURN true; END IF;
  IF v ~ '_team$'            THEN RETURN true; END IF;
  IF v ~ '_mod$'             THEN RETURN true; END IF;
  IF v ~ '_moderator$'       THEN RETURN true; END IF;
  IF v ~ '_help$'            THEN RETURN true; END IF;

  RETURN false;
END;
$function$;

CREATE OR REPLACE FUNCTION public.fn_protect_profile_username_and_gate()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE
  v_existing_id uuid;
BEGIN
  -- Official alias reservation. The Arena reads alias before username.
  -- A service import or alias-only write must obey the same ownership rule.
  IF NEW.id = '2d1cd6c3-5700-4af9-a271-d4863fdab20d' THEN
    -- Older editors echo the unchanged public handle into alias on every save.
    IF TG_OP = 'UPDATE' AND OLD.alias = 'DonkeyFish'
       AND NEW.username = OLD.username AND NEW.alias = OLD.username THEN
      NEW.alias := OLD.alias;
    END IF;
    IF NEW.alias IS DISTINCT FROM 'DonkeyFish' THEN
      RAISE EXCEPTION 'Official Poker Alias Is Locked' USING ERRCODE = '23514';
    END IF;
  ELSIF TG_OP = 'INSERT' OR NEW.alias IS DISTINCT FROM OLD.alias
      OR NEW.username IS DISTINCT FROM OLD.username OR NEW.id IS DISTINCT FROM OLD.id THEN
    IF lower(btrim(NEW.alias, E' @\t\n\r')) = 'donkeyfish'
       OR lower(btrim(NEW.username, E' @\t\n\r')) = 'donkeyfish' THEN
      RAISE EXCEPTION 'That Poker Alias Is Reserved' USING ERRCODE = '23514';
    END IF;
  END IF;

  -- Trusted callers bypass entirely
  IF current_user IN ('postgres','service_role','supabase_admin','supabase_auth_admin') THEN
    RETURN NEW;
  END IF;

  -- Username validation: fires on INSERT (any non-empty username) or UPDATE
  -- when the username changed. All checks operate on the lowercase form so
  -- case-mixed inputs are validated correctly.
  IF TG_OP = 'INSERT' OR NEW.username IS DISTINCT FROM OLD.username THEN
    IF NEW.username IS NOT NULL AND btrim(NEW.username) <> '' THEN
      -- (1) Format
      IF lower(NEW.username) !~ '^[a-z0-9][a-z0-9_.]{2,19}$' THEN
        RAISE EXCEPTION 'Username Must Be 3-20 Characters Using Letters, Numbers, Underscores, Or Periods (No Spaces Or Special Characters).'
          USING ERRCODE = '22023';
      END IF;
      -- (2) Reserved words
      IF public.is_reserved_username(NEW.username) THEN
        RAISE EXCEPTION 'That Username Is Reserved. Pick A Different One.'
          USING ERRCODE = '22023';
      END IF;
      -- (3) Case-insensitive uniqueness - friendly message before the
      --     unique index can fire its raw 23505 error. Excludes self so a
      --     user resaving their own row (e.g. case-only change to OLD value)
      --     doesn't get rejected.
      SELECT id INTO v_existing_id FROM public.profiles
       WHERE lower(username) = lower(NEW.username)
         AND id <> NEW.id
       LIMIT 1;
      IF v_existing_id IS NOT NULL THEN
        RAISE EXCEPTION 'That Username Is Already Taken. Pick A Different One.'
          USING ERRCODE = '22023';
      END IF;
    END IF;
  END IF;

  -- Gate transition guard: false→true (or INSERT-with-true) requires all fields
  IF NEW.social_profile_completed = true
     AND (TG_OP = 'INSERT' OR coalesce(OLD.social_profile_completed, false) = false) THEN
    IF coalesce(btrim(NEW.full_name), '') = '' THEN
      RAISE EXCEPTION 'Cannot Mark Profile Complete Without A Full Name.'
        USING ERRCODE = '22023';
    END IF;
    IF coalesce(btrim(NEW.username), '') = '' THEN
      RAISE EXCEPTION 'Cannot Mark Profile Complete Without A Username.'
        USING ERRCODE = '22023';
    END IF;
    IF length(regexp_replace(coalesce(NEW.phone, ''), '[^0-9]', '', 'g')) NOT BETWEEN 7 AND 15 THEN
      RAISE EXCEPTION 'Cannot Mark Profile Complete Without A Valid Phone Number (7-15 Digits).'
        USING ERRCODE = '22023';
    END IF;
  END IF;

  RETURN NEW;
END;
$function$;

UPDATE public.profiles SET alias = 'DonkeyFish'
WHERE id = '2d1cd6c3-5700-4af9-a271-d4863fdab20d'
  AND username = 'smarterpoker' AND alias = 'SmarterPokerOfficial'
  AND display_name = 'Smarter.Poker Official';

DO $post$
BEGIN
  IF NOT EXISTS (
    SELECT FROM public.profiles
    WHERE id = '2d1cd6c3-5700-4af9-a271-d4863fdab20d'
      AND username = 'smarterpoker' AND alias = 'DonkeyFish'
      AND display_name = 'Smarter.Poker Official'
  ) OR public.is_reserved_username(' @dONKEYfISH ') IS NOT TRUE
    OR public.is_reserved_username('kingfish') IS NOT TRUE
    OR public.is_reserved_username('RiverSeat77') IS NOT FALSE
    OR EXISTS (
      SELECT FROM public.profiles WHERE id <> '2d1cd6c3-5700-4af9-a271-d4863fdab20d'
        AND (lower(btrim(alias, E' @\t\n\r')) = 'donkeyfish'
          OR lower(btrim(username, E' @\t\n\r')) = 'donkeyfish')
    ) THEN
    RAISE EXCEPTION 'Official poker alias did not bind';
  END IF;
END
$post$;
COMMIT;

-- Rollback through a new qualified migration only. Pin both then-installed
-- bodies, restore their previous definitions after reconciling any new rules,
-- then restore alias SmarterPokerOfficial for the verified UUID only.
