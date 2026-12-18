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
