-- TIER: 2   AFFECTS: venue_reviews (one trigger), the room score function
-- IRREVERSIBLE: no
-- A venue review nobody could check is now held instead of published unread. The owner is
-- told in Messenger, as for a product review. And a hidden review no longer moves the room's
-- public score: the function averaged every review, including the ones taken down.
set local lock_timeout = '4s';

do $$ begin
  if md5(pg_get_functiondef('public.recalculate_venue_trust_score(text)'::regprocedure)) is distinct from '4180770dac830172f5f8690d754a71dd'
  then raise exception 'Unexpected predecessor: recalculate_venue_trust_score'; end if;
end $$;

create or replace function public.recalculate_venue_trust_score(p_venue_id text)
returns void language plpgsql set search_path to 'public' as $function$
declare
  v_vid integer;
  v_avg numeric;
  v_all numeric;
begin
  begin
    v_vid := p_venue_id::integer;
  exception when invalid_text_representation or numeric_value_out_of_range then
    raise exception 'INVALID_VENUE_ID' using hint = 'p_venue_id must parse as integer';
  end;
  select avg(rating) filter (where is_flagged is not true)::numeric(3,2), avg(rating)::numeric(3,2)
    into v_avg, v_all from public.venue_reviews where venue_id = v_vid;
  if v_avg is not null then
    update public.poker_venues set trust_score = v_avg where id = v_vid;
  elsif v_all is not null then
    -- Its only reviews are hidden. If the score came from them, it goes back to the default.
    update public.poker_venues set trust_score = default where id = v_vid and trust_score = v_all;
  end if;
end $function$;
revoke all on function public.recalculate_venue_trust_score(text) from public, anon, authenticated;
grant execute on function public.recalculate_venue_trust_score(text) to service_role;

create function public.fn_tell_owner_venue_review_waiting()
returns trigger language plpgsql security definer set search_path to '' as $function$
declare cfg public.bug_report_routing%rowtype; v_room text;
begin
  select * into cfg from public.bug_report_routing where id;
  if not found or cfg.conversation_id is null then
    raise warning 'venue review % is waiting and was not announced: no owner conversation', new.id; return null;
  end if;
  select name into v_room from public.poker_venues where id = new.venue_id;
  insert into public.social_messages (conversation_id, sender_id, content, message_type, media_metadata)
  values (cfg.conversation_id, cfg.sender_user_id,
          'Room Review Waiting' || E'\nRoom: ' || coalesce(v_room, new.venue_id::text) || E'\nRating: ' || new.rating || ' Out Of 5'
          || E'\nFrom: ' || new.reviewer_name || E'\n\n' || left(coalesce(new.review_text, ''), 1500)
          || E'\n\nPublish Or Remove: https://smarter.poker/admin?tab=reviews',
          'text', jsonb_build_object('kind', 'venue_review_waiting', 'source_table', 'venue_reviews', 'source_id', new.id));
  insert into public.push_outbox (recipient_user_id, title, body, url, event, tag, status, related_entity_id)
  values (cfg.recipient_user_id, 'Room Review Waiting', new.rating || ' Out Of 5 For ' || coalesce(v_room, 'A Room'),
          '/hub/messenger?conversation=' || cfg.conversation_id::text, 'bug_report', 'venue_review:' || new.id, 'pending', new.id);
  return null;
exception when others then
  raise warning 'venue review % is waiting and was not announced: %', new.id, sqlerrm;
  return null;
end $function$;
revoke all on function public.fn_tell_owner_venue_review_waiting() from public, anon, authenticated;

create trigger trg_venue_review_waiting after insert on public.venue_reviews
  for each row when (new.is_flagged is true) execute function public.fn_tell_owner_venue_review_waiting();
