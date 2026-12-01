-- 40 rooms showed a PokerAtlas page as their own "Website" (2026-12-01).
-- scripts/discover_slugs.py wrote a discovered schedule source into
-- poker_venues.website whenever its first patch failed. Each room's
-- PokerAtlas page (schema.org JSON-LD) was read on 2026-12-01: only Jamestown
-- Saloon lists a site of its own; the rest have none, so the field is empty
-- rather than pointing players at another directory.
update public.poker_venues set website = 'https://www.jamestownsaloon.com/' where id = 3012;
update public.poker_venues set website = null
 where website ~* '^https?://([a-z0-9-]+\.)*(pokeratlas\.com|bravo\.poker|thehendonmob\.com)(/|$)';

-- A room's website is the room's own site, never a poker directory's page.
alter table public.poker_venues
  add constraint poker_venues_website_is_not_a_directory_page
  check (website is null
         or website !~* '^https?://([a-z0-9-]+\.)*(pokeratlas\.com|bravo\.poker|thehendonmob\.com)(/|$)');
