-- The PokerAtlas rooms the directory lists, one row per (venue, PokerAtlas
-- room slug). Collectors read this instead of a checked-in catalog so a room
-- the directory retires, suppresses or merges stops being collected on the
-- next cycle. The WHERE clause is the listed-room rule of
-- src/lib/poker-near-me/listedRooms.mjs (LISTED_ROOM_SQL); the pairing is
-- pinned by __tests__/pnm-collectors-follow-the-directory.law.test.mjs.
create or replace view public.pnm_listed_room_pokeratlas_slugs
with (security_invoker = true) as
select distinct v.id as venue_id, lower(s.slug) as slug
from public.poker_venues v
cross join lateral (
  select nullif(btrim(v.pokeratlas_slug), '') as slug
  union all
  select (regexp_match(u, 'pokeratlas\.com/poker-room/([a-z0-9-]+)', 'i'))[1]
  from unnest(array[v.pokeratlas_url, v.poker_atlas_url, v.scrape_url, v.schedule_scrape_url]) as u
) s
where s.slug is not null
  and v.is_active
  and v.is_suppressed = false
  and v.canonical_venue_id is null
  and not (coalesce(v.source, '') = 'self_registration'
           and coalesce(v.data_quality, '') not in ('scraped_verified', 'canonical'))
  and v.venue_type not in ('series', 'tour', 'home_game');

comment on view public.pnm_listed_room_pokeratlas_slugs is
  'PokerAtlas room slugs of listed directory rooms (listedRooms.mjs LISTED_ROOM_SQL). Collectors collect only these rooms.';

revoke all on public.pnm_listed_room_pokeratlas_slugs from public, anon, authenticated, service_role;
grant select on public.pnm_listed_room_pokeratlas_slugs to service_role;
