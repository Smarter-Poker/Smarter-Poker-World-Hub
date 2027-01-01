# Facebook photos are kept, and refused portraits are counted

## Facebook photos

29 of 159 Facebook players still had Meta's 30 day link as their profile photo.
Asked one by one on December 30: 16 answered `image/avif`, 13 answered 404
"Profile Picture Not Found".

- Why it broke: the copier compared the type Meta named with a list of four, and
  Meta added a fifth. A list of types is a guess about somebody else's server.
  The bytes are now decoded and stored as JPEG, so a new type cannot break it.
- Why a missing photo never ended: a 404 was treated as a hiccup. The dead link
  was saved as the photo and fetched again on almost every visit. It now gives the
  player their own table portrait. A 5xx or a timeout still keeps the link.

## Refused portraits

A portrait refused for its background used one of the player's tries and left no
trace. Every failed try is now a row in `client_error_events` (14 days, read by
the daily digest): `code` starts `AVATAR_`, `message` is the reason. No
description and no photo are stored.

    select code, message, source, count(*) from client_error_events
    where code like 'AVATAR_%' group by 1, 2, 3;

Tests: `__tests__/meta-oauth-pixel-hardening.law.test.mjs`,
`__tests__/custom-avatar-generation.test.mjs`.
