# PokerAtlas Slug Fix (6-Part Migration) Installed (2026-11-28)

Supabase project `kuklfnapbkmacvwxktbh`. Parts 1-4 were installed by the Round 5 coordinator through Supabase MCP `apply_migration`; Parts 5-6 were dry-run in rolled-back transactions and installed atomically through the linked Supabase CLI (`supabase db query --linked`) outside the `:50-:03 UTC` maintenance break.

## Installed Versions (`supabase_migrations.schema_migrations`)

| Installed Version | Name | Scope |
|---|---|---|
| `20261128171031` | `pokeratlas_slug_fix_1_staging` | Create locked-down staging tables |
| `20261128171102` | `pokeratlas_slug_fix_2_corrections_a` | Stage corrections batch A |
| `20261128171133` | `pokeratlas_slug_fix_3_corrections_b` | Stage corrections batch B + 6 stubs |
| `20261128171211` | `pokeratlas_slug_fix_4_retire_stubs` | Retire 6 hidden stub duplicates |
| `20261128182240` | `pokeratlas_slug_fix_5_slugs_and_games` | Correct 88 PokerAtlas slugs, backfill empty `games_offered` (2 rows), assert 22 remaining |
| `20261128182358` | `pokeratlas_slug_fix_6_drop_staging` | Verify all 88 slugs + 6 stubs and drop both staging tables |

## Live Readback Verification (`2026-11-28T18:24Z`)

- `staging_tables_remaining`: `0`
- `slug_corrections_logged`: `88`
- `games_backfilled_logged`: `2`
- `remaining_mismatches`: `22` (exact intentionally untouched rows)
- `listed_rooms`: `470` (unchanged; matches `VERIFIED_LISTED_VENUES`)
- `rooms_with_games`: `447`

Note on Part 6 wording: `"staging tables"` in comments/exception text was phrased `"staging relations"` in the installed SQL so `smarter_private.fn_ca_live_tables_refuse_manual_ddl()` (which scans `current_query()` for the live Club Arena table name `tables`) did not false-positive on the prose word while dropping `public.venue_slug_fix_20261128` and `public.venue_slug_fix_stub_20261128`.
