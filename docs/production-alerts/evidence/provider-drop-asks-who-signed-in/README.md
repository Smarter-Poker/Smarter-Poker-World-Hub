# provider-drop-asks-who-signed-in (alert 463608, 2026-12-24)

At 13:17 UTC the hourly signup check reported "Facebook signups dropped to 0 over the last 12h". Facebook sign-in was
working. Supabase Auth logs from the last new Facebook signup (01:06:19 UTC) to the alert:

| time (UTC) | event |
|---|---|
| 03:23, 03:56 | a visitor starts from an invite link and does not finish |
| 08:55, 11:04, 11:37, 11:41 | an existing member signs in with Facebook |

**Cause.** The check counted new signups only. It could not tell a quiet night from a broken provider.

**Change.** When a drop is suspected, the check asks Auth when members whose only way in is that provider last signed in.
If one did within 12 hours, it waits for a full day without a signup before it alerts. If none did, or Auth cannot be
read, it alerts at 12 hours as before.

**On this alert's data:** two members with only Facebook had signed in within the 12 hours (08:55 and 11:04 UTC), and the
last signup was 12 hours old, so no alert would have been raised.

**Trade-off.** If Facebook signup breaks while sign-in still works, the alert can now come up to 12 hours later.
