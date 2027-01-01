/**
 * push-prefs.js -- SINGLE SOURCE OF TRUTH for push notification types.
 *
 * Shared module: safe to import from both server (API routes) and client
 * (settings UI). Contains no Node built-ins and no secrets.
 *
 * DEFAULT-ON, OPT-OUT MODEL (design rule 3 from the PepNationLab handoff):
 *   - A missing notification_preferences row means push IS allowed.
 *   - A missing key in push_type_prefs means that type IS allowed.
 *   - ONLY an explicit `false` suppresses.
 * This is what makes notifications work out of the box for the 990 existing
 * profiles that have never opened the settings page.
 */

// Display groups, in the order the settings page renders them.
export const PUSH_GROUPS = [
    'Messages and Calls',
    'Social',
    'Live and Streams',
    'Home Games',
    'Poker and Clubs',
    'Rewards and Account',
];

/**
 * Every push type smarter.poker can emit.
 * `key`   -- stable identifier, also the notifications.type value
 * `group` -- one of PUSH_GROUPS
 * `label` -- settings row title
 * `desc`  -- settings row subtitle
 */
export const PUSH_TYPES = [
    // -- Messages and Calls ---------------------------------------------------
    { key: 'new_message', group: 'Messages and Calls', label: 'New Messages', desc: 'Someone sends you a direct message' },
    { key: 'incoming_call', group: 'Messages and Calls', label: 'Incoming Calls', desc: 'Someone is calling you right now' },
    { key: 'missed_call', group: 'Messages and Calls', label: 'Missed Calls', desc: 'You missed a call' },

    // -- Social ---------------------------------------------------------------
    { key: 'friend_request', group: 'Social', label: 'Friend Requests', desc: 'Someone wants to connect with you' },
    { key: 'friend_accept', group: 'Social', label: 'Friend Accepted', desc: 'Someone accepted your friend request' },
    { key: 'new_follow', group: 'Social', label: 'New Followers', desc: 'Someone started following you' },
    { key: 'like', group: 'Social', label: 'Post Likes', desc: 'Someone liked your post or reel' },
    { key: 'comment', group: 'Social', label: 'Comments', desc: 'Someone commented on your post' },
    { key: 'mention', group: 'Social', label: 'Mentions', desc: 'Someone mentioned you' },

    // -- Live and Streams -----------------------------------------------------
    { key: 'live', group: 'Live and Streams', label: 'Going Live', desc: 'A player you follow starts streaming' },
    { key: 'live_invite', group: 'Live and Streams', label: 'Stream Invites', desc: 'You are invited to co-host a stream' },
    { key: 'live_gift', group: 'Live and Streams', label: 'Gifts Received', desc: 'Someone sent you a gift on stream' },
    { key: 'video_library_upload', group: 'Live and Streams', label: 'Channel Videos', desc: 'A followed video channel publishes a verified video' },

    // -- Home Games -----------------------------------------------------------
    { key: 'home_game_new', group: 'Home Games', label: 'New Home Games', desc: 'A group you follow schedules a game' },
    { key: 'home_game_rsvp', group: 'Home Games', label: 'Game RSVPs', desc: 'Someone RSVPs to a game you host' },
    { key: 'home_game_reminder', group: 'Home Games', label: 'Game Reminders', desc: 'A game you joined starts soon' },
    { key: 'home_game_cancelled', group: 'Home Games', label: 'Game Cancelled', desc: 'A game you joined was called off' },
    { key: 'home_group_announcement', group: 'Home Games', label: 'Group Announcements', desc: 'A host posts to your group' },
    { key: 'home_group_friend_joined', group: 'Home Games', label: 'Friends Joining', desc: 'A friend joins a group you are in' },
    { key: 'home_group_request', group: 'Home Games', label: 'Membership Requests', desc: 'Join requests and approvals' },

    // Host loop (2026-12-30). The database checks these before it writes the row
    // (smarter_private.hg_notice), so off means never received.
    { key: 'home_game_review', group: 'Home Games', label: 'Game Reviews', desc: 'One request to review a game you were checked in to' },
    { key: 'home_host_tips', group: 'Home Games', label: 'Hosting Opportunities', desc: 'Players near you want a game, or you are ready to host one' },

    // -- Poker and Clubs ------------------------------------------------------
    { key: 'club_announcement', group: 'Poker and Clubs', label: 'Club Announcements', desc: 'Your club posts news' },
    // Club Arena's Member Attention Alerts (2027-01-01): a club owner switched
    // them on in Club Settings, and a member is stuck or is at the Cashier with
    // an empty wallet. Its own key, so muting it never mutes the club's news.
    { key: 'member_attention', group: 'Poker and Clubs', label: 'Member Attention Alerts', desc: 'A member of a club you own is stuck, or is at the cashier with an empty wallet' },
    { key: 'table_invite', group: 'Poker and Clubs', label: 'Table Invites', desc: 'You are invited to a table' },
    { key: 'seat_open', group: 'Poker and Clubs', label: 'Seat Available', desc: 'A seat opens on a waitlist you joined' },
    { key: 'tournament_starting', group: 'Poker and Clubs', label: 'Tournament Starting', desc: 'A tournament you registered for is about to begin' },
    // Its own switch (2026-12-31): a player can keep the reminders for events
    // they are in and silence the ones for events they only starred, or the
    // reverse. Removing the star stops it for that event alone.
    { key: 'tournament_favorite', group: 'Poker and Clubs', label: 'Favorite Tournament Reminders', desc: 'A tournament you starred as a favorite is about to start' },
    // Nightly Trivia invites (registered 2026-12-01): the noon invite and the
    // 30-minute call, sent only to players who have not entered tonight. Its own
    // default-on toggle so muting invites never mutes the start reminders of an
    // event a player DID enter (those stay on tournament_starting).
    { key: 'nightly_invites', group: 'Poker and Clubs', label: 'Nightly Invites', desc: 'Tonight\'s Nightly Trivia invite at noon and 30 minutes before it starts' },
    // Trivia 1v1 challenges (registered 2026-12-17): a player challenges you,
    // or accepts your challenge and starts your clock. Its own key so the
    // toggle names it (an unregistered type would be ungated and unmutable).
    { key: 'trivia_challenges', group: 'Poker and Clubs', label: 'Trivia Challenges', desc: 'A player challenges you to a Trivia 1v1, or accepts your challenge' },
    { key: 'late_reg_closing', group: 'Poker and Clubs', label: 'Late Reg Closing', desc: 'Last call to register' },
    { key: 'venue_alert', group: 'Poker and Clubs', label: 'Venue Alerts', desc: 'Games near you and rooms you follow' },
    // Personal Assistant (registered 2026-11-25). Both are explicit keys so the
    // push gate can name them: an unregistered type resolves to null, which
    // means "unknown, allow it", and the toggle would silently do nothing.
    { key: 'personal_assistant_audit_complete', group: 'Poker and Clubs', label: 'Leak Finder Audits', desc: 'Your Leak Finder hand audit finishes' },
    { key: 'personal_assistant_review_due', group: 'Poker and Clubs', label: 'Study Reviews Due', desc: 'A spaced-repetition leak review is due' },
    { key: 'personal_assistant_weekly_digest', group: 'Poker and Clubs', label: 'Weekly Coaching Digest', desc: 'Your weekly poker leak and drill progress summary' },

    // -- Rewards and Account --------------------------------------------------
    { key: 'diamond_received', group: 'Rewards and Account', label: 'Diamonds Received', desc: 'Someone sent you diamonds' },
    { key: 'bonus', group: 'Rewards and Account', label: 'Bonuses', desc: 'A bonus lands in your account' },
    { key: 'achievement', group: 'Rewards and Account', label: 'Achievements', desc: 'You unlock a badge or milestone' },
    { key: 'daily_challenge', group: 'Rewards and Account', label: 'Daily Missions', desc: 'Your daily missions reset and new ones are ready' },
    // Poker Academy reminders (registered 2026-12-05). One evening reminder a
    // day at most, sent by src/lib/academy/retentionReminderRunner.mjs when a
    // streak ends tonight or Mistake Vault cards are due. Its own key so the
    // toggle names it: an unregistered type resolves to null, which means
    // "unknown, allow it", and a player could never switch it off.
    { key: 'academy_reminder', group: 'Rewards and Account', label: 'Poker Academy Reminders', desc: 'Your streak ends tonight or review cards are due' },
    // One reminder a day at most, for a Micro Task the player started and left
    // unfinished (src/lib/offerwall/taskReminders.mjs, 2026-12-25).
    { key: 'micro_task_reminder', group: 'Rewards and Account', label: 'Micro Task Reminders', desc: 'A task you started still has Diamonds to collect' },
    { key: 'micro_task_big_offer', group: 'Rewards and Account', label: 'High Pay Task Alerts', desc: 'A new high-paying, well-rated Micro Task goes live. Off until you turn it on' },
    { key: 'vip', group: 'Rewards and Account', label: 'VIP Status', desc: 'VIP renewals, stipends and expiry warnings' },
    { key: 'venue_claim', group: 'Rewards and Account', label: 'Venue Claims', desc: 'Updates on a venue you claimed' },
    { key: 'system', group: 'Rewards and Account', label: 'System and Security', desc: 'Account, security and platform notices' },

    // Added 2026-08-30 with the #1498 triggers. Cash-outs, credit decisions and
    // settlement disputes had NO server-side notification at all until that
    // migration — the client called a transport retired on 2026-08-19 — so this
    // key has no legacy users and no migration to do.
    //
    // It is its own toggle rather than being folded into `system` because the
    // two are not the same promise: `system` is security and platform notices,
    // and somebody who mutes those should not thereby stop being told that
    // their money moved.
    { key: 'cashier', group: 'Rewards and Account', label: 'Cashier and Credit', desc: 'Cash-outs, credit decisions and settlement disputes' },
];

export const PUSH_TYPE_KEYS = new Set(PUSH_TYPES.map((t) => t.key));

/**
 * Map a raw event / notification type string onto a canonical PushTypeKey.
 * Unknown events return null, which means UNGATED -- they always fire. That is
 * deliberate: a new feature that forgets to register its type still reaches the
 * user rather than silently going dark.
 */
const EVENT_ALIASES = {
    // messaging
    message: 'new_message',
    dm: 'new_message',
    messenger_message: 'new_message',
    call_incoming: 'incoming_call',
    call_missed: 'missed_call',
    // social
    friend_accepted: 'friend_accept',
    follow: 'new_follow',
    home_post_like: 'like',
    home_post_comment: 'comment',
    reel_like: 'like',
    reel_comment: 'comment',
    // live
    live_started: 'live',
    going_live: 'live',
    // home games
    home_game_rsvp_confirmed: 'home_game_rsvp',
    home_game_new_followed: 'home_game_new',
    home_game_seat: 'home_game_rsvp',
    home_game_waitlist_promoted: 'home_game_rsvp',
    home_game_late: 'home_game_rsvp',
    home_game_table: 'home_group_announcement',
    home_game_live: 'live',
    home_game_new_follower: 'home_group_friend_joined',
    home_game_host_broadcast: 'home_group_announcement',
    home_group_announcement_followed: 'home_group_announcement',
    home_group_approved: 'home_group_request',
    home_group_pending_request: 'home_group_request',
    home_group_banned: 'home_group_request',
    home_group_hidden: 'home_group_request',
    home_group_stale_warning: 'home_group_request',
    home_badges_earned: 'achievement',
    home_game_review_prompt: 'home_game_review',
    home_local_demand: 'home_host_tips',
    home_host_invite: 'home_host_tips',
    // rewards
    venue_claim_approved: 'venue_claim',
    vip_lapse: 'vip',
    vip_stipend: 'vip',
    page_completion_nudge: 'system',
    // Welcome-back chips (Dan 2026-11-04): the Midway Union's free chips for a
    // sign-up who has not played, the join-a-club nudge and the play nudge.
    // Gated by the Bonuses switch like every other chip promotion.
    welcome_back_chips: 'bonus',
    promo_play_through: 'bonus',
    welcome_back_club_nudge: 'bonus',
    welcome_back_play_nudge: 'bonus',
    kings_club_ad_offer_unlocked: 'bonus',
    kings_club_reload_ready: 'bonus',
    // poker
    late_reg: 'late_reg_closing',
    game_threshold: 'venue_alert',
    geofence_alert: 'venue_alert',
    // Poker Near Me follow alerts (20261201152725_pnm_follow_alerts.sql): a
    // followed room posted a schedule or added a big tournament, or a followed
    // series posted events. Same switch as every other venue alert.
    pnm_follow_update: 'venue_alert',

    // THE ONE THAT WAS MISSING (added 2026-08-28).
    //
    // The Club Arena engine writes `type: 'waitlist_seat_open'`
    // (club-arena server/src/services/supabase/seats.ts, notifyWaitlistSeatOpen),
    // and the DB mirror trigger copies that string straight into
    // push_outbox.event. Nothing in this file knew the word. Measured over the
    // fourteen days before this line existed, that was 2,341 of 2,462 outbox
    // rows -- ninety-five per cent of everything this gate has ever been asked
    // to judge, and it could not name any of it.
    //
    // eventToTypeKey returned null, which is "unknown, allow it", so the
    // failure was invisible: seat offers went out and nobody filed a bug. What
    // it actually cost was the two things a null key silently forfeits:
    //
    //   1. URGENCY. `seat_open` is in URGENT_TYPES precisely so a seat about to
    //      be forfeited pierces quiet hours and the daily cap. An unrecognised
    //      event is never urgent, so the one notification class that must
    //      survive a quiet-hours window was the one being dropped by it. Held
    //      seats expire; the player is not told, and the offer is gone.
    //
    //   2. CONSENT. The "Seat Available" toggle writes
    //      push_type_prefs.seat_open. pushTypeAllowed was asked about `null`
    //      and answered "allow", so switching it off did nothing at all.
    //
    // Neither had bitten yet only because no account had set quiet hours, a
    // daily cap, or that toggle -- there was almost nobody subscribed to push
    // to set them. Enrolment shipped on 2026-08-27, so both were about to.
    waitlist_seat_open: 'seat_open',

    /* The lapse notice belongs to the SAME toggle as the offer (2026-08-30).
       Somebody who has turned "Seat Available" off has said they do not want
       to hear about seats, and being told about one they did not get is still
       hearing about seats. Mapping it also stops it falling through
       eventToTypeKey as null, which means "unknown, allow it" — the exact
       failure documented at length above.

       In practice `fn_offer_open_seat` and `fn_sweep_stale_waitlists` both
       write this row with `data->>'_push' = 'skip'`, so the mirror trigger
       returns before an outbox row exists and this gate is never consulted.
       That is a decision about INTERRUPTING, not about consent, and it can be
       revisited — the mapping is here so revisiting it cannot silently ship
       an ungated push. */
    waitlist_offer_expired: 'seat_open',

    // ── CASHIER, CREDIT AND DISPUTES (added 2026-08-30 with #1498) ──────────
    //
    // These are the event strings the new database triggers write into
    // `notifications.type`, which the mirror trigger copies verbatim into
    // `push_outbox.event`:
    //
    //   NEW (club-arena 20260830_notify_money_flows_server_side.sql):
    //     fn_notify_credit_request -> credit_request | credit_approved | credit_denied
    //     fn_notify_dispute        -> settlement_dispute_filed | dispute_resolved
    //
    //   PRE-EXISTING, and unregistered here until today, which is its own
    //   instance of the bug described above — cash-outs have been notifying
    //   correctly server-side all along, ungated:
    //     fn_notify_agent_on_cashout -> cashout_request
    //     fn_cashout_approve         -> cashout_approved
    //     fn_cashout_release         -> cashout_cancelled | cashout_denied
    //     fn_cashout_request         -> cashout_request_escrow
    //     fn_expire_stale_cashouts   -> cashout_expired_refund
    //
    // These are read out of pg_proc, not guessed. An earlier draft of this list
    // carried four event names I had invented for a trigger of my own
    // (cashout_requested / _completed / _rejected / _expired); that trigger was
    // dropped once the catalogue showed the RPCs already owned the flow, and
    // the invented names went with it. A mapping for an event nothing emits is
    // not harmless — it reads as coverage.
    //
    // They are registered HERE, in the same change that starts emitting them,
    // for the reason written at length above `waitlist_seat_open`: an event this
    // file cannot name returns null from eventToTypeKey, and null means
    // "unknown, allow it". That silently forfeits consent — the Cashier and
    // Credit toggle would render in Settings, write `push_type_prefs.cashier`,
    // and do absolutely nothing. That bug has already happened once here, to
    // 95% of all outbox traffic. Not again on the money paths.
    cashout_request: 'cashier',
    cashout_request_escrow: 'cashier',
    cashout_overdue: 'cashier',
    cashout_prebreach_warning: 'cashier',
    notice_board_mention: 'club_announcement',
    notice_board_reply: 'club_announcement',
    cashout_approved: 'cashier',
    cashout_cancelled: 'cashier',
    cashout_denied: 'cashier',
    cashout_expired_refund: 'cashier',
    credit_request: 'cashier',
    credit_approved: 'cashier',
    credit_denied: 'cashier',
    credit_cancelled: 'cashier',
    settlement_dispute_filed: 'cashier',
    dispute_resolved: 'cashier',
    // Invoice and rakeback receipts honor the existing financial push toggle.
    accounting_invoice: 'cashier',
    weekly_rakeback_credit: 'cashier',
    agent_weekly_statement: 'cashier',
    // 48 hour nudge and 5 day flag for unpaid invoices (fn_send_invoice_reminders).
    invoice_reminder: 'cashier',
    // One payment on one invoice: reported by the billed side, corrected or not received by the issuer.
    invoice_payment_reported: 'cashier',
    invoice_payment_corrected: 'cashier',
    invoice_payment_not_received: 'cashier',

    // ── BLINDING OFF (added 2026-08-30 with #1498's last call site) ────────
    //
    // Emitted by trg_notify_blinding_off on table_seats when the engine flags
    // is_sitting_out / is_away on a LIVE TOURNAMENT seat: the player is paying
    // blinds and antes to not be there.
    //
    // Mapped to `tournament_starting` rather than a key of its own, for the
    // one reason that outranks tidiness: `tournament_starting` is in
    // URGENT_TYPES, so this pierces quiet hours and the daily cap. A player
    // bleeding chips at 3am needs telling at 3am — that is the entire value of
    // the notification, and an unmapped event can never be urgent (see the
    // waitlist_seat_open note above, where exactly that was forfeited).
    //
    // The trade is that muting "Tournament Starting" also mutes this. That is
    // the right side of the trade: both say "your tournament needs you now",
    // and the alternative is a new toggle that is quiet by default at the one
    // hour it matters.
    tournament_blinding_off: 'tournament_starting',

    // ── TOURNAMENT RESUMED (added 2026-09-13) ──────────────────────────────
    //
    // Raised by the Club Arena engine when a tournament picks back up after
    // the hourly :55 maintenance break (Club Arena CLAUDE.md section 13). A
    // player who closed the app during the five-minute freeze was never told
    // that play had restarted, and their seat is being dealt cards, posting
    // blinds and paying antes whether or not they are there to see it.
    //
    // Mapped to `tournament_starting` for exactly the reason blinding-off is:
    // that key is in URGENT_TYPES, so this pierces quiet hours and the daily
    // cap. "Your tournament is running again" at 3am is only worth sending if
    // it is allowed to arrive at 3am. The same trade applies - muting
    // "Tournament Starting" mutes this too - and it is the same right answer.
    tournament_resumed: 'tournament_starting',

    // ── TRIVIA NIGHTLY REMINDER (added 2026-11-25, Wave 3 Track 1) ─────────
    //
    // Emitted by trivia_dispatch_nightly_reminders_v1 at 7:57 PM CT, three
    // minutes before the start, to every entrant and to players who opted into
    // Tonight at 8 Trivia Nightly reminders. Mapped to `tournament_starting` so it
    // honors both push_type_prefs.tournament_starting and legacy
    // user_notification_preferences.tournament_reminders while piercing quiet
    // hours and daily caps as a time-critical pre-start warning.
    trivia_nightly_reminder: 'tournament_starting',

    // ── TRIVIA ROUND LIVE (added 2026-11-29) ───────────────────────────────
    //
    // Emitted by trivia_tournament_round_live_push_v1 when a Nightly Trivia
    // round opens for a human seat that has not started its questions. The
    // player has five minutes before the server records a no-show, so this is
    // as time-critical as the pre-start reminder and maps to the same key.
    trivia_round_open: 'tournament_starting',

    // ── TRIVIA NIGHTLY INVITE (added 2026-12-01) ────────────────────────────
    //
    // Emitted by trivia_dispatch_nightly_invites_v1 at noon and 7:30 PM CT to
    // recent Trivia players who have not entered tonight. A marketing invite,
    // not a time-critical warning: it maps to its own `nightly_invites` key,
    // which is not urgent, so quiet hours and the daily cap apply. The
    // dispatcher also skips anyone whose push_type_prefs.nightly_invites is
    // false before it enqueues.
    trivia_nightly_invite: 'nightly_invites',

    // ── TRIVIA 1v1 CHALLENGES (added 2026-12-17) ───────────────────────────
    //
    // Sent by src/lib/trivia/challengeNotifications.mjs when a targeted
    // challenge or rematch invite is created and when a challenge is accepted.
    // Not urgent: an absent challenger is refunded if they never play
    // (no-contest rule), so quiet hours and the daily cap apply.
    trivia_challenge_received: 'trivia_challenges',
    trivia_challenge_accepted: 'trivia_challenges',

    // Club Arena & rewards production event aliases so every notification row
    // maps to a real preference key for per-type mute / push gating.
    club_invite_joined: 'club_announcement',
    club_join_request: 'club_announcement',
    club_role_changed: 'club_announcement',
    member_joined: 'club_announcement',
    tournament_cash: 'tournament_starting',
    tournament_reminder_15m: 'tournament_starting',
    tournament_reminder_2m: 'tournament_starting',
    // A starred tournament, three minutes before it starts (2026-12-31).
    // Registered for it: the same promise as the reminders above, so the same
    // switch and the same standing at night. Only starred: its own switch
    // (`tournament_favorite`), which is NOT urgent, so a quiet window the
    // player set and their daily cap hold it. It is deliberately not in
    // WAITS_OVERNIGHT_TYPES: a player who starred a late event asked for it.
    tournament_favorite_registered_3m: 'tournament_starting',
    tournament_favorite_3m: 'tournament_favorite',
    // A starred event was cancelled or moved: the same switch as the reminder.
    tournament_favorite_changed: 'tournament_favorite',
    ticket_received: 'bonus',
    diamond_spin_settlement: 'cashier',
    chip_request: 'cashier',
    bankroll_challenge_ended: 'daily_challenge',
    page_update: 'venue_alert',
    waitlist_ready: 'seat_open',
    seat_available: 'seat_open',

    // Additional live production notification types audited from public.notifications
    // (30-day production query, 2026-12-12) so every real row can be muted/unmuted.
    rakeback_received: 'cashier',
    settlement: 'cashier',
    financial_attestation: 'cashier',
    accounting_invoice_detail: 'cashier',
    financial_digest: 'cashier',
    club_monthly_pnl: 'cashier',
    financial_incident: 'cashier',
    weekly_payout_report: 'cashier',
    union_statements_issued: 'cashier',
    weekly_horse_promo_report: 'cashier',
    weekly_settlement_summary: 'cashier',
    club_invite_signup: 'club_announcement',
    club_invite_verified: 'club_announcement',
    weekly_wire_published: 'system',
    monthly_magazine_published: 'system',

    // Additional live API & SQL event aliases audited 2026-12-13
    page_like: 'like',
    post_like: 'like',
    page_comment: 'comment',
    post_comment: 'comment',
    reply: 'comment',
    page_mention: 'mention',
    tag: 'mention',
    follow_request: 'new_follow',
    club_member_left: 'club_announcement',
    club_security: 'system',
    lead_sms_reply: 'system',
    ticket_cancelled: 'bonus',
    diamond_spin_owner_credit: 'cashier',

    // Types the database map already switched and this copy did not know
    // (2026-12-31, read from Club Arena 20261231084438). The law now compares
    // against that whole list, so a type added there fails here until listed.
    hand_of_the_day: 'achievement',
    hand_won: 'achievement',
    streak_reward: 'achievement',
    announcement_chips_landed: 'bonus',
    daily_login: 'bonus',
    relaunch_chips_landed: 'bonus',
    accounting_correction: 'cashier',
    cashier_cashout: 'cashier',
    cashout_requested: 'cashier',
    commission_claimed: 'cashier',
    credit_limit_change: 'cashier',
    financial_incident_resolved: 'cashier',
    guarantee_bank_recovered: 'cashier',
    guarantee_bank_short: 'cashier',
    union_invoice: 'cashier',
    union_invoice_disputed: 'cashier',
    agent_upgrade_approved: 'club_announcement',
    agent_upgrade_declined: 'club_announcement',
    agent_upgrade_request: 'club_announcement',
    club_ownership_transferred: 'club_announcement',
    player_announcement: 'club_announcement',
    referral_agent_goal_reached: 'club_announcement',
    bankroll_challenge_completed: 'daily_challenge',
    home_game_digest: 'home_group_announcement',
    home_group_ownership_transferred: 'home_group_announcement',
    home_invite_redeemed: 'home_group_friend_joined',
    time_bank_active: 'seat_open',
    your_turn: 'seat_open',
    your_turn_reminder: 'seat_open',
    ban_appeal_approved: 'system',
    ban_appeal_denied: 'system',
    engine_break_failed: 'system',
    engine_break_recovered: 'system',
    estate_digest: 'system',
    moderation_action: 'system',
    moderation_auto_hide: 'system',
    trivia_entry: 'tournament_starting',
    venue_claim_rejected: 'venue_claim',
    vip_renewal_chips: 'vip',
};

// Test pushes are never gated by per-type preferences -- if a user clicks
// "Send Test" they must receive it, otherwise the button lies about the state
// of their subscription.
const UNGATED_EVENTS = new Set(['admin_test', 'self_test', 'diagnostic']);

/**
 * True for the diagnostic sends behind the "Send Test" button.
 *
 * These must pierce quiet hours and the daily cap as well as the per-type gate.
 * A test that is silently swallowed because it is 11pm tells the user their
 * subscription is broken when it is perfectly healthy -- which is the exact
 * failure this whole stack exists to eliminate.
 */
export function isDiagnosticEvent(event) {
    return Boolean(event) && UNGATED_EVENTS.has(String(event).trim());
}

export function eventToTypeKey(event) {
    if (!event) return null;
    const e = String(event).trim();
    if (UNGATED_EVENTS.has(e)) return null;
    if (PUSH_TYPE_KEYS.has(e)) return e;
    if (EVENT_ALIASES[e]) return EVENT_ALIASES[e];
    return null;
}

/**
 * Every raw notification.type string that resolves to one of `keys`: the key
 * itself plus each alias that maps to it. Used to leave a turned-off type out
 * of the bell and the feed in the database query itself, so a page of results
 * is never spent on rows that will not be shown. Ungated events never appear.
 * @param {Iterable<string>} keys canonical PushTypeKeys
 * @returns {string[]} sorted, de-duplicated raw types
 */
export function notificationTypesForKeys(keys) {
    const wanted = new Set();
    for (const k of keys || []) if (PUSH_TYPE_KEYS.has(k)) wanted.add(k);
    if (wanted.size === 0) return [];
    const out = new Set(wanted);
    for (const [alias, key] of Object.entries(EVENT_ALIASES)) {
        if (wanted.has(key)) out.add(alias);
    }
    return [...out].sort();
}

/**
 * The whole raw type -> preference key map (keys and aliases). Pinned against
 * the shared database function public.fn_notification_type_pref_key by
 * __tests__/turned-off-notification-types-never-show.law.test.mjs.
 */
export function notificationTypePrefKeyMap() {
    const out = {};
    for (const t of PUSH_TYPES) out[t.key] = t.key;
    for (const [alias, key] of Object.entries(EVENT_ALIASES)) if (!(alias in out)) out[alias] = key;
    return out;
}

const PUSH_TYPE_BY_KEY = new Map(PUSH_TYPES.map((t) => [t.key, t]));

/**
 * Resolve a raw notification.type onto its canonical PUSH_TYPES metadata
 * ({ key, group, label, desc }), or null for ungated/unknown types.
 */
export function getPushTypeInfo(rawType) {
    const key = eventToTypeKey(rawType);
    if (!key) return null;
    return PUSH_TYPE_BY_KEY.get(key) || null;
}

/**
 * ONE RULE FOR "IS THIS SWITCH OFF RIGHT NOW" (2026-12-18), the JavaScript twin
 * of the shared database's public.fn_notification_pref_off(value) (Club Arena
 * migration 20261218051241):
 *   - `false`                          off;
 *   - a JSON string holding an ISO-8601 instant matching SNOOZE_UNTIL_RE
 *                                      snoozed: off until that instant, on after;
 *   - anything else (missing, true, a malformed string, a number)  on.
 * Default-on is preserved: only an explicit false or a live snooze silences.
 */
export const SNOOZE_UNTIL_RE = /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}(:?\d{2})?)$/;

/** Milliseconds of a snooze instant, or NaN when it is not one. */
export function snoozeUntilMs(value) {
    if (typeof value !== 'string' || !SNOOZE_UNTIL_RE.test(value)) return NaN;
    // Normalise to the subset every JS engine parses: 'T' separator, at most
    // millisecond precision, and a +HH:MM offset.
    let v = value.replace(' ', 'T').replace(/(\.\d{3})\d+/, '$1');
    v = v.replace(/([+-]\d{2})(\d{2})$/, '$1:$2').replace(/([+-]\d{2})$/, '$1:00');
    return Date.parse(v);
}

export function prefIsOff(value, now = Date.now()) {
    if (value === false) return true;
    const until = snoozeUntilMs(value);
    return Number.isFinite(until) && until > (now instanceof Date ? now.getTime() : now);
}

/** The phone-only switch for a key: `phone:<key>` = false keeps the bell, drops the push. */
export const PHONE_PREF_PREFIX = 'phone:';
export function phonePushOff(prefs, key) {
    if (!key || !prefs || typeof prefs !== 'object') return false;
    return prefs[`${PHONE_PREF_PREFIX}${key}`] === false;
}

/**
 * Owner operations alerts carry their own switch per alert kind
 * (data.source 'owner-real-alert' and data.kind ^[a-z0-9_]{1,40}$ -> key
 * `ops_<kind>`, whatever the row's type; in practice the type is 'system').
 * The twin of public.fn_notification_row_pref_key, which checks only the
 * source and the kind.
 */
export const OPS_ALERT_SOURCE = 'owner-real-alert';
export const OWNER_ATTENTION_SOURCE = 'owner-attention';
export const OPS_KIND_RE = /^[a-z0-9_]{1,40}$/;
export const OPS_PREF_KEY_RE = /^ops_[a-z0-9_]{1,40}$/;

export function notificationRowPrefKey(type, data) {
    if (data && typeof data === 'object') {
        if (data.source === OPS_ALERT_SOURCE && typeof data.kind === 'string' && OPS_KIND_RE.test(data.kind)) {
            return `ops_${data.kind}`;
        }
        if (data.source === OWNER_ATTENTION_SOURCE) {
            const kind = typeof data.kind === 'string' && OPS_KIND_RE.test(data.kind) ? data.kind : 'money';
            return `ops_${kind}`;
        }
    }
    return eventToTypeKey(type);
}

/**
 * THE GATE. True unless the key's switch is off now (false or a live snooze)
 * or its phone switch is off. Unknown / ungated keys are allowed.
 * @param {Record<string, unknown>|null|undefined} prefs push_type_prefs jsonb
 * @param {string|null} key canonical PushTypeKey (or ops_<kind>)
 */
export const OPT_IN_PUSH_TYPES = new Set(['micro_task_big_offer']);

export function pushTypeAllowed(prefs, key, now = Date.now()) {
    if (!key) return true; // ungated / unknown type
    // High-pay alerts stay off until the player turns the switch on.
    if (OPT_IN_PUSH_TYPES.has(key)) {
        if (!prefs || typeof prefs !== 'object') return false;
        return prefs[key] === true && !phonePushOff(prefs, key);
    }
    if (!prefs || typeof prefs !== 'object') return true;
    return !prefIsOff(prefs[key], now) && !phonePushOff(prefs, key);
}

/** Group PUSH_TYPES for rendering. Returns [{ group, types: [...] }]. */

/**
 * LEGACY PREFERENCE BRIDGE.
 *
 * smarter.poker already had a notification settings UI (/hub/settings ->
 * Notifications) writing boolean columns on `user_notification_preferences`,
 * years before push_type_prefs existed. Those switches were invisible to the
 * push gate, so a user who turned "Tournament reminders" off in the UI they can
 * actually reach would still have been pushed. That is a silent broken promise,
 * and it is exactly the class of bug this stack exists to remove.
 *
 * This maps each push type onto the legacy column that governs it. The gate
 * honours BOTH tables and suppresses if EITHER says no.
 */
export const LEGACY_PREF_COLUMN = {
    new_message: 'messenger_alerts',
    incoming_call: 'messenger_alerts',
    missed_call: 'messenger_alerts',

    friend_request: 'friend_activity',
    friend_accept: 'friend_activity',
    new_follow: 'friend_activity',
    mention: 'social_mentions',
    like: 'home_game_post_likes',
    comment: 'home_game_post_comments',

    live: 'live_notifications',
    live_invite: 'live_notifications',
    live_gift: 'live_notifications',

    home_game_new: 'home_game_new_game_posted',
    home_game_rsvp: 'home_game_rsvp_confirmations',
    home_game_reminder: 'home_game_reminders',
    home_game_cancelled: 'home_game_cancellations',
    home_group_announcement: 'home_game_announcements',
    home_group_request: 'home_game_host_requests',

    tournament_starting: 'tournament_reminders',
    late_reg_closing: 'tournament_reminders',
    venue_alert: 'venue_alerts',
    club_announcement: 'club_updates',

    diamond_received: 'diamond_rewards',
    bonus: 'diamond_rewards',
    daily_challenge: 'daily_mission_reminders',
};

/** Every legacy column the gate may need to read. */
export const LEGACY_PREF_COLUMNS = Array.from(new Set([...Object.values(LEGACY_PREF_COLUMN), 'daily_challenges']));

/**
 * Legacy gate. Same default-on semantics: only an explicit `false` suppresses.
 */
export function legacyPrefAllowed(legacyRow, key) {
    if (!key || !legacyRow) return true;
    const col = LEGACY_PREF_COLUMN[key];
    if (!col) return true;
    if (key === 'daily_challenge' && legacyRow.daily_challenges === false) return false;
    return legacyRow[col] !== false;
}

/**
 * QUIET HOURS.
 *
 * Returns true when `now` falls inside the user's do-not-disturb window.
 * Windows wrap midnight (start 22, end 7 means 22:00 -> 07:00), which is the
 * normal case and the reason this is not a naive `start <= h && h < end`.
 *
 * Evaluated in the USER'S timezone, not the server's. A poker product pushes
 * around the clock; getting this wrong means waking people at 4am.
 */
export function isWithinQuietHours(prefs, now = new Date()) {
    if (!prefs) return false;
    const start = prefs.quiet_hours_start;
    const end = prefs.quiet_hours_end;
    if (start == null || end == null) return false;
    if (start === end) return false; // zero-length window = disabled

    // A WINDOW WITHOUT A TIMEZONE IS NOT A WINDOW (fixed 2026-08-28).
    //
    // This used to fall back to `|| 'UTC'`. That reads like a harmless default
    // and is not one: the comment above this function says the whole point is
    // to evaluate in the USER'S timezone, and UTC is the one timezone we know
    // is not theirs -- it is the absence of an answer. A player in Los Angeles
    // who set 22:00-07:00 without a tz was judged eight hours ahead, so the
    // window landed on 14:00-23:00 their time. They got silence through the
    // afternoon and pushes at 3am: exactly backwards, and exactly the failure
    // this function exists to prevent.
    //
    // Unconfigured now means unenforced. Silencing somebody on a guess is
    // worse than not silencing them, because a missed notification is visible
    // to them and a wrongly-applied quiet hour is not. Every writer of these
    // columns should send a tz -- pages/api/notifications/push-types.js
    // validates one against ICU -- and rows predating that requirement simply
    // do not get a window until one is set.
    if (!prefs.quiet_hours_tz) return false;

    let hour;
    try {
        hour = Number(new Intl.DateTimeFormat('en-US', {
            hour: 'numeric', hour12: false, timeZone: prefs.quiet_hours_tz,
        }).format(now));
        if (Number.isNaN(hour)) return false;
        if (hour === 24) hour = 0; // some ICU builds emit 24 for midnight
    } catch {
        return false; // an invalid timezone must never block a notification
    }

    // Wrapping window (e.g. 22 -> 7) vs simple window (e.g. 1 -> 6).
    return start > end ? (hour >= start || hour < end) : (hour >= start && hour < end);
}

/**
 * QUIET HOURS FOR A PLAYER WHO NEVER CHOSE ANY (owner approved 2026-12-22).
 *
 * Quiet hours shipped as an opt-in and nobody opted in: of 75 saved preference
 * rows, none had a window, and in one week about 380 pushes landed between
 * 10 PM and 8 AM Central, over half of them bonus play-through notices.
 *
 * The default is deliberately NARROWER than a window a player sets. Their own
 * window holds everything except URGENT_TYPES. The default holds only the types
 * and events named here: nobody asked for silence, so a message, a call, a
 * seat, a tournament, a cash-out, a security notice or a type nobody has
 * classified still comes through. A new type is never silenced by accident.
 *
 * Turning quiet hours off is stored as a zero-length window (0 to 0), because
 * null has always meant "never chose".
 */
export const DEFAULT_QUIET_HOURS = Object.freeze({
    quiet_hours_start: 22, quiet_hours_end: 8, quiet_hours_tz: 'America/Chicago',
});
export const WAITS_OVERNIGHT_TYPES = new Set([
    'like', 'comment', 'mention', 'new_follow', 'friend_request', 'friend_accept',
    'live', 'live_gift', 'video_library_upload',
    'home_game_new', 'home_group_announcement', 'home_group_friend_joined',
    'club_announcement', 'nightly_invites', 'venue_alert',
    'personal_assistant_audit_complete', 'personal_assistant_review_due', 'personal_assistant_weekly_digest',
    'diamond_received', 'bonus', 'achievement', 'daily_challenge', 'academy_reminder', 'micro_task_reminder', 'micro_task_big_offer', 'vip', 'venue_claim',
]);
/** Routine notices filed under a switch whose other events must come through. */
export const WAITS_OVERNIGHT_EVENTS = new Set([
    'rakeback_received', 'weekly_rakeback_credit', 'agent_weekly_statement', 'page_completion_nudge',
]);
/** Sent once, about the player's own money: delivered in the morning, not dropped. */
export const HELD_UNTIL_MORNING_EVENTS = new Set([
    'rakeback_received', 'weekly_rakeback_credit', 'agent_weekly_statement', 'welcome_back_chips', 'diamond_received',
    'kings_club_ad_offer_unlocked', 'kings_club_reload_ready',
]);

/** Null start or end has always meant "never chose". */
export function choseQuietHours(prefs) {
    return prefs?.quiet_hours_start != null && prefs?.quiet_hours_end != null;
}

/** Is this event quiet right now, by the player's own window or the default? */
export function isQuietNow(prefs, event, key, now = new Date()) {
    if (choseQuietHours(prefs)) return isWithinQuietHours(prefs, now);
    if (!WAITS_OVERNIGHT_TYPES.has(key) && !WAITS_OVERNIGHT_EVENTS.has(event)) return false;
    return isWithinQuietHours({
        ...DEFAULT_QUIET_HOURS,
        ...(prefs?.quiet_hours_tz ? { quiet_hours_tz: prefs.quiet_hours_tz } : {}),
    }, now);
}

/**
 * Types urgent enough to pierce quiet hours and the daily cap. A ringing call
 * or a seat that is about to be forfeited is time-critical; a post like is not.
 */
export const URGENT_TYPES = new Set(['incoming_call', 'seat_open', 'tournament_starting']);

export function isUrgentType(key) {
    return URGENT_TYPES.has(key);
}

export function groupedPushTypes() {
    return PUSH_GROUPS.map((group) => ({
        group,
        types: PUSH_TYPES.filter((t) => t.group === group),
    })).filter((g) => g.types.length > 0);
}

export default {
    PUSH_GROUPS,
    PUSH_TYPES,
    PUSH_TYPE_KEYS,
    eventToTypeKey,
    pushTypeAllowed,
    groupedPushTypes,
};
