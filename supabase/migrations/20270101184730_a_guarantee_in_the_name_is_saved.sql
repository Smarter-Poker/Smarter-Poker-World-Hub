-- A tournament called "5 000gtd Black Chip Bounty" had no guarantee saved, and 147 called
-- "$1K Gtd. NLH" had the $60 buy-in saved as one. Each collector read the name its own way.
-- The table now reads it once, for all of them: a prize guarantee only, never first-place
-- money, seats, packages, or the event a satellite feeds. Checked on the live names it agrees
-- with every guarantee a collector had read for itself.
create or replace function public.pnm_guarantee_in_name(name text, buy_in integer)
returns integer
language plpgsql
immutable
set search_path to ''
as $$
declare
  said text := regexp_replace(coalesce(name, ''), 're-?\s?(entry|entries|buys?)', '', 'gi');
  raw text;
  amount numeric;
begin
  if said !~* '(gtd|guarant)'
     or said ~* '(1st|first|winner takes|seats?\M|packages?|tickets?|satellite|qualif|progressive|\mno\s+(gtd|guarant)|not\s+guarant)' then
    return null;
  end if;
  raw := coalesce(
    substring(said from '(?i)(\$?\m\d{1,3}(?:[ ,]\d{3})+|\$?\m\d+(?:\.\d+)?\s?k|\$?\m\d{3,7})\s*(?:(?:NLH|NL|NLHE|PLO|PLO8|Big O|Omaha|Hold.?em|No Limit|Prize Pool)\s+)*(?:gtd|guarant)'),
    substring(said from '(?i)(?:gtd|guarant\w*)[\s:\-]*(\$\d{1,3}(?:[ ,]\d{3})+|\$\d+(?:\.\d+)?\s?k|\$\d{3,7})'));
  if raw is null then return null; end if;
  amount := case when raw ~* 'k' then regexp_replace(raw, '[^0-9.]', '', 'g')::numeric * 1000
    else regexp_replace(raw, '[^0-9]', '', 'g')::numeric end;
  if amount < 250 or amount > 50000000 or amount <= coalesce(buy_in, 0) then return null; end if;
  return amount::integer;
end;
$$;

create or replace function public.pnm_vdt_guarantee_from_name()
returns trigger
language plpgsql
set search_path to ''
as $$
begin
  -- A figure the collector read wins, unless it is only the buy-in again.
  if coalesce(new.guaranteed, 0) = 0 or new.guaranteed = new.buy_in then
    new.guaranteed := coalesce(public.pnm_guarantee_in_name(new.tournament_name, new.buy_in), new.guaranteed);
  end if;
  return new;
end;
$$;

revoke all on function public.pnm_guarantee_in_name(text, integer) from public, anon, authenticated;
revoke all on function public.pnm_vdt_guarantee_from_name() from public, anon, authenticated;
grant execute on function public.pnm_guarantee_in_name(text, integer) to service_role;

drop trigger if exists trg_pnm_vdt_guarantee_from_name on public.venue_daily_tournaments;
create trigger trg_pnm_vdt_guarantee_from_name
  before insert or update of tournament_name, guaranteed, buy_in on public.venue_daily_tournaments
  for each row execute function public.pnm_vdt_guarantee_from_name();

update public.venue_daily_tournaments t
   set guaranteed = public.pnm_guarantee_in_name(t.tournament_name, t.buy_in)
 where (coalesce(t.guaranteed, 0) = 0 or t.guaranteed = t.buy_in)
   and public.pnm_guarantee_in_name(t.tournament_name, t.buy_in) is not null;
