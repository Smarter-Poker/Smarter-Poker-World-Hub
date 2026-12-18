# A turned-off notification type is never shown, counted or pushed

Dan, 2026-12-17, after turning Daily Missions off: "notifications shouldn't be
shown as 'muted' if you shut one off, they should just stop being received if
the user doesn't want them."

## Why it broke

The per-type switch writes `notification_preferences.push_type_prefs`. Only the
push gate read it. The bell, the Notifications page, the Social drawer and every
count API listed and counted the row anyway, and the UI painted a "Muted" pill
on it.

Club Arena PR #13641 (migration `20261218015640`) fixes the database side: a
BEFORE INSERT trigger stores a row of a turned-off type already read with
`data.turned_off = true` (never dropped, because producers read their row
back), and `set_push_type_pref` marks a type's unread rows read when it is
turned off.

## What World Hub does now

- `src/lib/notifications/turnedOff.mjs` holds the one rule: a row is hidden if
  it is stored turned off or its type maps (push-prefs.js) to a key the player
  has turned off now.
- `/api/notifications/feed`, `list`, `unread-count` and `/api/user/get-header-stats`
  leave both kinds out in SQL: the type in-list gains every alias of a
  turned-off key, and `data->>turned_off.is.null,data->>turned_off.neq.true`
  keeps rows whose data is null or lacks the key (a negated equality would drop
  them). A refused preference read answers 5xx, never "nothing is off".
- `isVisibleNotification` hides a stored turned-off row, so Realtime payloads
  and cached lists never paint one.
- The Notifications page, the Social Media drawer and the Club Arena bell
  component leave turned-off types out of the list and unread count, show no
  Muted pill, and manage types under "Turned Off (n)" / "Turned Off
  Notifications" with Turn On.
- The push dispatcher suppresses (`notification_turned_off`) any outbox row
  whose notification is stored turned off, before the preference gate and
  independent of current preferences; if it cannot check, it holds those rows
  (`turned_off_unconfirmed`, attempt given back).

Pinned by `__tests__/turned-off-notification-types-never-show.law.test.mjs`,
which also pins World Hub's type map against a checked-in snapshot of
`public.fn_notification_type_pref_key` and names the types the database map
does not know yet.

## Snoozes, the phone switch and owner operations alerts (2026-12-18)

Club Arena migration `20261218051241` widens what a `push_type_prefs` value
means (`public.fn_notification_pref_off`): `false` is off, an ISO-8601 instant
string is a snooze (off until then), anything else is on. `phone:<key>` =
false stops the push but keeps the bell row. An owner operations alert (type
`system`, `data.source` `owner-real-alert`, `data.kind` `^[a-z0-9_]{1,40}$`)
answers to `ops_<kind>` instead of `system` (`fn_notification_row_pref_key`).

- `push-prefs.js`: `prefIsOff`, `phonePushOff`, `notificationRowPrefKey`;
  `pushTypeAllowed` refuses a live snooze and a phone switch. Every gate
  caller (dispatcher, inline enqueue, accounting, message, tournament-reminder
  and Academy senders, SMS backup) inherits it.
- `push-gate.js`: `gateDecision` takes `opts.prefKey`; a phone refusal is
  reported as `phone_disabled:<key>`.
- `push-dispatch.js`: one read per batch names each notification's stored
  marker and its switch, so an owner alert is gated on `ops_<kind>`.
- `turnedOff.mjs` and the client: a live snooze hides, an expired one does
  not, `phone:` keys never hide; the feed queries drop owner alerts whose ops
  switch is off and keep them when only `system` is off.
- `/api/notifications/push-types` PATCH accepts `ops_<kind>` keys.
