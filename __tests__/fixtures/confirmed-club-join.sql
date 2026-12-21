-- Isolated PG17 fixture. Receipt / attribution functions read back from production
-- before the migration. No production player records or network clients.
CREATE ROLE authenticated;
CREATE ROLE anon;
CREATE ROLE service_role;
CREATE SCHEMA smarter_private;
CREATE SCHEMA auth;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$ SELECT current_setting('test.uid')::uuid $$;
CREATE TABLE public.club_members(club_id uuid,user_id uuid,agent_id uuid,invited_by uuid,
  role text default 'player',status text default 'active',is_active boolean default true,is_bot boolean default false,
  membership_lifecycle_status text default 'active',departed_at timestamptz,joined_at timestamptz,created_at timestamptz default now(),
  PRIMARY KEY(club_id,user_id));
CREATE TABLE public.profiles(id uuid primary key, username text,alias text,app_settings jsonb,is_horse boolean,referred_by uuid,created_at timestamptz default now());
CREATE TABLE public.clubs(id uuid primary key,owner_id uuid,name text);
CREATE TABLE public.agents(user_id uuid,club_id uuid,status text);
CREATE TABLE public.referrals(referrer_id uuid,referee_id uuid,created_at timestamptz);
CREATE TABLE smarter_private.club_referral_placements(club_id uuid,user_id uuid,referrer_id uuid);
CREATE TABLE public.club_invite_attributions(club_id uuid,user_id uuid,inviter_id uuid,status text,claimed_at timestamptz,joined_at timestamptz);
CREATE TABLE public.notification_preferences(user_id uuid primary key,preferences jsonb,email_enabled boolean,mute_all boolean,push_type_prefs jsonb,updated_at timestamptz);
CREATE TABLE public.notifications(id uuid primary key default gen_random_uuid(),user_id uuid,actor_id uuid,type text,title text,message text,data jsonb,action_url text,read boolean,is_read boolean,created_at timestamptz default now());
CREATE TABLE public.push_outbox(id uuid primary key,recipient_user_id uuid,title text,body text,url text,event text,tag text,status text,related_entity_id uuid,created_at timestamptz default now());
CREATE TABLE public.club_invite_ticket_queue(club_id uuid,user_id uuid,ticket_status text,auto_payout_status text,offer_type text,utm_source text,utm_campaign text);
CREATE TABLE public.club_invite_chip_offers(club_id uuid,user_id uuid,status text);
CREATE TABLE public.social_conversation_participants(conversation_id uuid,user_id uuid);
CREATE TABLE public.messenger_send_requests(request_id uuid,sender_id uuid,conversation_id uuid,message_id uuid,created_at timestamptz default now());
CREATE TABLE smarter_private.club_invite_join_notifications (
  club_id uuid NOT NULL,member_user_id uuid NOT NULL,recipient_user_id uuid NOT NULL,
  notification_id uuid NOT NULL UNIQUE,state text NOT NULL DEFAULT 'pending' CHECK (state in ('pending','queued','failed')),
  attempts integer NOT NULL DEFAULT 0 CHECK(attempts>=0),last_error text,last_sqlstate text,created_at timestamptz default now(),
  updated_at timestamptz default now(),last_attempt_at timestamptz,queued_at timestamptz,
  recipient_role text NOT NULL DEFAULT 'inviter' CHECK (recipient_role in ('inviter','agent','super_agent')),
  PRIMARY KEY (club_id, member_user_id, recipient_user_id),CHECK(member_user_id<>recipient_user_id),
  CHECK ((state = 'queued') = (queued_at IS NOT NULL))
);
CREATE OR REPLACE FUNCTION smarter_private.club_invite_join_notification_recipient(p_club_id uuid, p_user_id uuid)
 RETURNS uuid
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
  WITH evidence AS (
    SELECT CASE
      WHEN a.status = 'blocked' THEN NULL::uuid
      WHEN a.inviter_id IS NOT NULL
        AND (
          -- Outbox history expires after 30 days and notices after 90 days.
          -- A first receipt for an older membership must not recreate a push
          -- whose delivery evidence has legitimately expired. Once recorded,
          -- the exact recipient's receipt remains retryable indefinitely.
          (a.status = 'joined' AND (
            COALESCE(cm.joined_at, cm.created_at) > now() - interval '30 days'
            OR EXISTS (
              SELECT 1 FROM smarter_private.club_invite_join_notifications j
               WHERE j.club_id = cm.club_id AND j.member_user_id = cm.user_id
                 AND j.recipient_user_id = a.inviter_id
            )
          ))
          OR (a.status IN ('signed_up','verified') AND a.claimed_at > now() - interval '30 days')
        )
        THEN a.inviter_id
      -- The automatic placement receipt is the durable record that this
      -- membership was placed from this referrer. It is deleted when the
      -- placement is refused or superseded, so it never outlives its evidence.
      WHEN pl.referrer_id IS NOT NULL AND (
          cm.created_at > now() - interval '30 days'
          OR EXISTS (
            SELECT 1 FROM smarter_private.club_invite_join_notifications j
             WHERE j.club_id = cm.club_id AND j.member_user_id = cm.user_id
               AND j.recipient_user_id = pl.referrer_id
          ))
        THEN pl.referrer_id
      WHEN (cm.created_at > now() - interval '30 days' AND (
          -- An ordinary recorded referral that existed by the time of the join
          -- (an hour of slack for the referral trigger landing just after it).
          r.created_at IS NULL OR r.created_at <= cm.created_at + interval '1 hour'
          -- Email confirmation can record the real signup referral hours after
          -- automatic membership. Accept that original event within the same
          -- 30-day attribution horizon, never an unrelated old club membership.
          OR (r.created_at <= p.created_at + interval '30 days'
              AND cm.created_at >= p.created_at
              AND cm.created_at <= p.created_at + interval '1 hour')))
        OR EXISTS (
          SELECT 1 FROM smarter_private.club_invite_join_notifications j
           WHERE j.club_id = cm.club_id AND j.member_user_id = cm.user_id
             AND j.recipient_user_id = COALESCE(cm.invited_by, r.referrer_id, p.referred_by)
        )
        THEN COALESCE(cm.invited_by, r.referrer_id, p.referred_by)
      ELSE NULL::uuid
    END AS recipient
    FROM public.club_members cm
    JOIN public.profiles p ON p.id = cm.user_id
    LEFT JOIN public.club_invite_attributions a
      ON a.club_id = cm.club_id AND a.user_id = cm.user_id
    LEFT JOIN public.referrals r ON r.referee_id = cm.user_id
    LEFT JOIN smarter_private.club_referral_placements pl
      ON pl.club_id = cm.club_id AND pl.user_id = cm.user_id
    WHERE cm.club_id = p_club_id AND cm.user_id = p_user_id
      AND cm.status IN ('pending','active','approved','automatic')
      AND COALESCE(cm.is_active, true)
      AND COALESCE(cm.membership_lifecycle_status::text, 'active') = 'active'
      AND NOT COALESCE(cm.is_bot, false) AND NOT COALESCE(p.is_horse, false)
      -- Creating your own club is not joining from an invite (Dec 11: a
      -- referred player who created a club read as his referrer's join).
      AND COALESCE(cm.role, 'player') <> 'owner'
      AND NOT EXISTS (SELECT 1 FROM public.clubs c
                       WHERE c.id = cm.club_id AND c.owner_id = cm.user_id)
  )
  SELECT e.recipient FROM evidence e
   WHERE e.recipient IS NOT NULL AND e.recipient <> p_user_id
     AND EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = e.recipient)
$function$;
CREATE OR REPLACE FUNCTION smarter_private.club_invite_join_upline_recipients(p_club_id uuid, p_user_id uuid, p_inviter_id uuid)
 RETURNS TABLE(recipient_user_id uuid, upline_role text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
  WITH club AS (
    SELECT c.owner_id FROM public.clubs c WHERE c.id = p_club_id
  ), level1 AS (
    -- The member's recorded agent. The owner is the top of the tree, so a
    -- member placed directly under the owner has no agent level at all.
    SELECT u.user_id, u.agent_id,
           u.status IN ('active','approved','automatic') AND COALESCE(u.is_active, true)
             AND COALESCE(u.membership_lifecycle_status::text, 'active') = 'active'
             AND EXISTS (SELECT 1 FROM public.agents ag WHERE ag.club_id = p_club_id
                          AND ag.user_id = u.user_id AND ag.status = 'active') AS eligible
      FROM public.club_members m
      JOIN public.club_members u ON u.club_id = p_club_id AND u.user_id = m.agent_id
     WHERE m.club_id = p_club_id AND m.user_id = p_user_id
       AND u.user_id <> p_user_id
       AND u.user_id IS DISTINCT FROM (SELECT owner_id FROM club)
  ), level2 AS (
    -- That agent's own recorded agent, read even when the agent level itself
    -- is suspended: the super agent remains responsible for the downline.
    SELECT s.user_id,
           s.status IN ('active','approved','automatic') AND COALESCE(s.is_active, true)
             AND COALESCE(s.membership_lifecycle_status::text, 'active') = 'active'
             AND EXISTS (SELECT 1 FROM public.agents ag WHERE ag.club_id = p_club_id
                          AND ag.user_id = s.user_id AND ag.status = 'active') AS eligible
      FROM level1 l
      JOIN public.club_members s ON s.club_id = p_club_id AND s.user_id = l.agent_id
     WHERE s.user_id <> p_user_id AND s.user_id <> l.user_id
       AND s.user_id IS DISTINCT FROM (SELECT owner_id FROM club)
  ), chain AS (
    SELECT user_id, 'agent'::text AS upline_role, 1 AS depth FROM level1 WHERE eligible
    UNION ALL
    SELECT user_id, 'super_agent'::text, 2 FROM level2 WHERE eligible
  )
  SELECT ch.user_id, ch.upline_role FROM chain ch
   WHERE ch.user_id IS DISTINCT FROM p_inviter_id
     AND EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = ch.user_id)
   ORDER BY ch.depth
$function$;
GRANT USAGE ON SCHEMA auth TO authenticated;
GRANT SELECT, UPDATE, DELETE ON notifications TO authenticated;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
CREATE POLICY own ON public.notifications TO authenticated USING(user_id=auth.uid());

CREATE TABLE public.club_messenger_admissions(club_id uuid,user_id uuid,active boolean,generation uuid default gen_random_uuid(),
 owner_generation uuid,transaction_id bigint,started_at timestamptz,PRIMARY KEY(club_id,user_id));
CREATE TABLE public.user_notification_preferences(user_id uuid PRIMARY KEY,club_updates boolean);
CREATE FUNCTION public.fn_notification_pref_off(jsonb,timestamptz DEFAULT now()) RETURNS boolean LANGUAGE sql AS
 $$ SELECT $1 IS NOT DISTINCT FROM 'false'::jsonb $$;
CREATE FUNCTION smarter_private.weekly_rakeback_email_destination(uuid,uuid,text) RETURNS text LANGUAGE sql AS
 $$ SELECT 'verified@example.test'::text $$;

CREATE TABLE auth.users(id uuid PRIMARY KEY,email text);
CREATE TABLE public.ca_cert_accounts(user_id uuid PRIMARY KEY, active boolean);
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

-- Admission-scoped welcome and milestone read model.
ALTER TABLE auth.users ADD COLUMN last_sign_in_at timestamptz;
ALTER TABLE public.profiles ADD COLUMN player_number text, ADD COLUMN avatar_url text;
ALTER TABLE public.club_members ADD COLUMN hands_played integer DEFAULT 0;
CREATE TABLE public.tournament_players(user_id uuid,tournament_id uuid,status text);
CREATE TABLE public.tournaments(id uuid PRIMARY KEY,club_id uuid,status text,started_at timestamptz);
CREATE TABLE public.social_conversations(id uuid PRIMARY KEY,is_group boolean);
