# Notice Board Alerts Follow The Post (2026-12-28)

Dan: "agents should not get push notifications for this message board, unless they post to it ... every can read and see it, but only the posters or agents tagged get a notification", then "admin's get 100% of notifications".

| Who | Is notified about |
| --- | --- |
| Admin | Every notice, poll, payout, scheduled notice and reply |
| Agent, super agent, owner, co-owner | A post they wrote, replied to or are tagged on |
| Player | Nothing, as before |

Nobody is notified of their own action, and a person's own notification settings still win. Everyone on the board reads everything they could read before.

**What was wrong.** New posts and replies already followed this for agents. Two senders did not: "Remind Unconfirmed Staff" on a Confirm Campaign went to every member who had not confirmed, and a message sent into the board's own conversation would have gone to all of them (none ever was). Admins heard only about posts they took part in.

**How it holds.** `fn_notice_alert_allowed` is the one rule, checked by `fn_notification_delivery_guard` as each notification is written, so a sender added later cannot go round it. `notice_tell_admins` on `club_notice_board` writes the admins' alerts, so a payout sent to the board by the cashier or the overdue job counts too.

Also fixed: publishing a scheduled notice by hand in the minutes after it fell due dropped its tags.

Not changed: overdue payout alerts, which are about the payout and not a post. They follow the club's own Alerts settings.

Pinned by `__tests__/notice-board-alerts-postgres.test.mjs`.
