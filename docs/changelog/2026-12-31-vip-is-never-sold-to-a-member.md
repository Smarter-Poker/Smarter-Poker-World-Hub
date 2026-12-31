# VIP is never sold to a member, and a chosen avatar stays

Dan: "JOEMAMA HAS VIP, AND IT STILL BROUGHT HIM TO THE SIGN UP FOR VIP PAGE." The page
itself was fixed first (#5308). This is the sweep for the same fault everywhere else.

**Why members were sold VIP**

- The server's page is the same for everybody, so it carried the visitor's "Create Free
  Account" bar and "Join VIP $20/Month" until the scripts loaded. A mark set before the
  first paint now hides both from a browser that holds a session, and `AvatarContext`
  replaces the mark with the real answer.
- Settings, Messenger, Bankroll, venue pages, trivia hints and the avatar gallery read
  "not known yet" as "not a member", or read `is_vip` for themselves. Each now sells
  only on the server's known "no" (CLAUDE.md 10.48).
- "VIP Expires Soon" was emailed by date alone. A Card membership's date is only its
  next renewal, so members who renew by themselves were told VIP was ending. Card
  members who renew and Lifetime are left out, and an unread subscription list sends none.
- The day 25 VIP email never asked whether the player already had VIP.
- The avatar gallery asks for its list twice: once before VIP is known, once after. The
  first also reads unlocks, so it could finish last and leave a member looking at locked
  VIP avatars until a reload. Only the newest request may fill the list now.
- The shared "Create Free Account" block under Hub pages carries the same pre-load mark.

**Why avatars changed by themselves**

- Ninja is both the portrait nobody chose and one a player may choose. `ensure-profile`
  could not tell them apart and put the signup portrait back. It now asks for a saved
  selection first.
- A failed avatar read answered "never chose one", so the screen fell back to the photo.
- A social-only choice was saved as the portrait worn at the table, and a new profile
  photo replaced an equipped portrait on screen.
- A locked portrait asked "Where To Apply?" before refusing, an equipped one could not
  be used elsewhere, and a used free slot looked open again after a delete.

Pinned by `__tests__/vip-is-never-sold-to-a-member-and-a-chosen-avatar-stays.law.test.mjs`,
`__tests__/avatar-creator.test.mjs`
and `__tests__/a-signed-in-player-is-never-shown-a-guest-offer.law.test.mjs`.
