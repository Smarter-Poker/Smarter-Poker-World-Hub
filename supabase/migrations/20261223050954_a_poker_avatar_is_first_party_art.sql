-- TIER:        2
-- AUTHOR:      Claude (session for Dan, 2026-12-22)
-- AFFECTS:     function public.fn_profiles_default_ninja_avatar() only (no table DDL, no lock on profiles)
-- IRREVERSIBLE: no (re-run the previous definition from 20261220143306)
--
-- WHY:
--   robin9719 (player 1035929) sat at a Club Arena table with a bare "R"
--   instead of an avatar. Step 2 of social signup (#4373, 2026-12-20) offered
--   the Google / Facebook sign-in picture as a "My Photo" Poker Avatar and
--   saved that raw third-party URL as profiles.arena_avatar_url. Google's
--   picture for an account with no photo is a letter on a coloured disc and
--   Facebook's URL is signed and expires. This guard kept it because it only
--   replaced NULL / blank / identicon / unsafe values and preserved every
--   other https URL. Five accounts were affected; all five were repaired on
--   2026-12-23 05:10 UTC (two kept their photo from our own storage mirror).
--
-- HOW:
--   One added condition on the last branch of the arena_avatar_url guard: a
--   value that is not a same-origin path and not https on smarter.poker, a
--   smarter.poker subdomain or this project's storage is replaced with the
--   player's library portrait, exactly like a NULL. Quick Avatar data: URIs
--   are still handled by the branch above it. Nothing else changes.
--   The signup page and its validator stop offering the sign-in picture in
--   the same pull request; this is the layer that holds for every writer.

CREATE OR REPLACE FUNCTION public.fn_profiles_default_ninja_avatar()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  c_ninja constant text := '/avatars/table/free_ninja@2x.webp';
  c_legacy_svg constant text := '^data:image/svg\+xml.*(letter-spacing=|>[[:space:]]*[A-Za-z0-9?]{0,3}[[:space:]]*</text>)';
  c_identicon constant text := '(dicebear|ui-avatars\.com)';
  c_unsafe_svg constant text := '(<script\y|javascript:|foreignObject|\yon[a-z]+\s*=|<iframe\y|<object\y|<embed\y|<animate\y|<set\y|<use\y|\y(?:xlink:)?href\s*=|&#)';
  c_svg_encoded_bypass constant text := '(%25[0-9a-f]{2}|%(?:4[1-9a-f]|5[0-9a]|6[1-9a-f]|7[0-9a])|%26(?:%23|#))';
  v_svg text;
BEGIN
  -- Horses own their separate roster art pipeline; closed accounts stay immutable.
  IF COALESCE(NEW.is_horse, false) OR COALESCE(NEW.status, 'active') = 'deleted' THEN
    RETURN NEW;
  END IF;

  -- Guard arena_avatar_url (not covered by trg_validate_home_url_fields):
  -- normalize NULL/blank/legacy letter-SVG/identicon and unsafe URLs/SVGs to Shadow Ninja,
  -- while preserving real photos, library assets, and safe encodeURIComponent Quick Avatars.
  IF NEW.arena_avatar_url IS NULL
     OR btrim(NEW.arena_avatar_url) ~* '^([[:alnum:]?]{1,3}|null|undefined)$'
     OR BTRIM(NEW.arena_avatar_url) = ''
     OR NEW.arena_avatar_url ~* c_identicon THEN
    NEW.arena_avatar_url :=
      '/avatars/table/free_' ||
      (ARRAY['ninja','fox','knight','cowboy','lion','pirate','wizard','samurai'])
        [1 + (get_byte(uuid_send(NEW.id), 15) % 8)] || '@2x.webp';
  ELSIF NEW.arena_avatar_url ~* '^data:image/svg\+xml' THEN
    IF NEW.arena_avatar_url ~* '^data:image/svg\+xml[^,]*;base64'
       OR NEW.arena_avatar_url ~* c_svg_encoded_bypass
       OR length(NEW.arena_avatar_url) > 4096 THEN
      NEW.arena_avatar_url :=
      '/avatars/table/free_' ||
      (ARRAY['ninja','fox','knight','cowboy','lion','pirate','wizard','samurai'])
        [1 + (get_byte(uuid_send(NEW.id), 15) % 8)] || '@2x.webp';
    ELSE
      v_svg := NEW.arena_avatar_url;
      v_svg := regexp_replace(v_svg, '%3c', '<', 'gi');
      v_svg := regexp_replace(v_svg, '%3e', '>', 'gi');
      v_svg := regexp_replace(v_svg, '%3d', '=', 'gi');
      v_svg := regexp_replace(v_svg, '%3a', ':', 'gi');
      v_svg := regexp_replace(v_svg, '%2f', '/', 'gi');
      v_svg := regexp_replace(v_svg, '%20', ' ', 'gi');
      v_svg := regexp_replace(v_svg, '%09', ' ', 'gi');
      v_svg := regexp_replace(v_svg, '%0a', ' ', 'gi');
      v_svg := regexp_replace(v_svg, '%0d', ' ', 'gi');
      v_svg := regexp_replace(v_svg, '%22', '"', 'gi');
      v_svg := regexp_replace(v_svg, '%27', '''', 'gi');
      IF v_svg ~* c_legacy_svg OR v_svg ~* c_unsafe_svg THEN
        NEW.arena_avatar_url :=
      '/avatars/table/free_' ||
      (ARRAY['ninja','fox','knight','cowboy','lion','pirate','wizard','samurai'])
        [1 + (get_byte(uuid_send(NEW.id), 15) % 8)] || '@2x.webp';
      END IF;
    END IF;
  ELSIF public.fn_is_unsafe_url(NEW.arena_avatar_url)
        -- A Poker Avatar is first-party art only (2026-12-22): a same-origin
        -- path, or https on smarter.poker / a subdomain / this project's own
        -- storage. A Google or Facebook sign-in picture (or any other host)
        -- is never kept: Google's is a bare letter for an account with no
        -- photo and Facebook's expires, which seated robin9719 (1035929) with
        -- an initial instead of an avatar.
        OR NOT (
          NEW.arena_avatar_url ~ '^/[^/]'
          OR NEW.arena_avatar_url ~* '^https://(([a-z0-9-]+\.)*smarter\.poker|kuklfnapbkmacvwxktbh\.supabase\.co)(/|$)'
        ) THEN
    NEW.arena_avatar_url :=
      '/avatars/table/free_' ||
      (ARRAY['ninja','fox','knight','cowboy','lion','pirate','wizard','samurai'])
        [1 + (get_byte(uuid_send(NEW.id), 15) % 8)] || '@2x.webp';
  END IF;

  -- Guard avatar_url: normalize NULL/blank/identicon and legacy letter-monogram SVGs
  -- to Shadow Ninja, leaving arbitrary unsafe URLs untouched so trg_validate_home_url_fields
  -- (which runs alphabetically after this trigger) still raises SQLSTATE 22023 fail-closed.
  IF NEW.avatar_url IS NULL
     OR BTRIM(NEW.avatar_url) = ''
     OR NEW.avatar_url ~* c_identicon THEN
    NEW.avatar_url := c_ninja;
  ELSIF NEW.avatar_url ~* '^data:image/svg\+xml'
        AND NOT (NEW.avatar_url ~* '^data:image/svg\+xml[^,]*;base64')
        AND NOT (NEW.avatar_url ~* c_svg_encoded_bypass) THEN
    v_svg := NEW.avatar_url;
    v_svg := regexp_replace(v_svg, '%3c', '<', 'gi');
    v_svg := regexp_replace(v_svg, '%3e', '>', 'gi');
    v_svg := regexp_replace(v_svg, '%3d', '=', 'gi');
    v_svg := regexp_replace(v_svg, '%3a', ':', 'gi');
    v_svg := regexp_replace(v_svg, '%2f', '/', 'gi');
    v_svg := regexp_replace(v_svg, '%20', ' ', 'gi');
    v_svg := regexp_replace(v_svg, '%09', ' ', 'gi');
    v_svg := regexp_replace(v_svg, '%0a', ' ', 'gi');
    v_svg := regexp_replace(v_svg, '%0d', ' ', 'gi');
    v_svg := regexp_replace(v_svg, '%22', '"', 'gi');
    v_svg := regexp_replace(v_svg, '%27', '''', 'gi');
    IF v_svg ~* c_legacy_svg AND NOT (v_svg ~* c_unsafe_svg) THEN
      NEW.avatar_url := c_ninja;
    END IF;
  END IF;

  RETURN NEW;
END;
$function$;

-- POST-APPLY ASSERTION: the installed guard carries the first-party rule, and
-- no open human account holds a third-party or missing Poker Avatar.
DO $$
DECLARE v_bad integer;
BEGIN
  IF position('smarter\.poker|kuklfnapbkmacvwxktbh' in pg_get_functiondef('public.fn_profiles_default_ninja_avatar()'::regprocedure)) = 0 THEN
    RAISE EXCEPTION 'post-apply failed: first-party rule missing from fn_profiles_default_ninja_avatar';
  END IF;
  SELECT count(*) INTO v_bad FROM public.profiles
   WHERE NOT COALESCE(is_horse, false) AND COALESCE(status, 'active') <> 'deleted'
     AND (arena_avatar_url IS NULL OR NOT (
            arena_avatar_url ~ '^/[^/]'
         OR arena_avatar_url ~* '^data:image/svg\+xml'
         OR arena_avatar_url ~* '^https://(([a-z0-9-]+\.)*smarter\.poker|kuklfnapbkmacvwxktbh\.supabase\.co)(/|$)'));
  IF v_bad > 0 THEN
    RAISE EXCEPTION 'post-apply failed: % open human profiles hold a third-party or missing Poker Avatar', v_bad;
  END IF;
END $$;
