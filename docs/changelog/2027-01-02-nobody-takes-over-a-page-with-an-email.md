# Nobody takes over a page with an email address (January 2, 2027)

**Found.** `claim_unclaimed_listing`, on `/charity/<slug>` and `/league/<code>`, made whoever typed an
email or a phone number the page's "organizer_verified" organizer. Nothing was sent to prove the
address. Worse, it saved over the lead row of that address and answered with a fresh key for it, so
typing another organizer's email would have handed over that organizer's session. The ordinary
sign-up door (`capture.js`, "Host Session Takeover Guard") refuses exactly that; the claim doors
were written later and never asked it.

**Did anybody?** No. No clock has a host, no charity event was ever claimed, no standing either.

**Changed.** Both doors answer 410 and write nothing. Their forms, and the "Pre-RSVP" card that could
only appear on such a listing, are gone. An organizer makes their own page.

**The other claim paths, read the same day.** Venues: `pnm_submit_venue_claim` only files a claim "under
review"; approval is staff only (5 claimed venues, all held by an admin account). Home games: the emailed
link. Clubs: only the owner transfers a club, with a second factor. Staff and member invites: a one-time
code. League standings: `fn_growth_link_table_or_social_conversion` lets a new account adopt the
standing of a player NAME in a league link. It gives a "Verified Claimed Profile" badge and no
control; 0 such standings exist. It is a database function and is not changed here.

Guard: `__tests__/nobody-takes-over-a-page-with-an-email.law.test.mjs`.

## A saved birthday is read only

Edit Profile offered three lists on a birthday already on file, from age 16, and sent the birthday with
every save. The age gate's rule lets a stated birthday stand, so touching a list would have cost the
player the whole save. A saved birthday is now words, it is not part of a save, the years start at 18, a
date under 18 is refused on the page with the reason, and choosing one waits for Save instead of saving
itself after five seconds. Guard: `__tests__/a-saved-birthday-is-read-only.law.test.mjs`.
