# A Parked Or Suspended Site Is Unlinked

Three listed clubs (On The River, The River, West Texas Card House) linked to
GoDaddy's parked page and one (Viking Social) to a suspended account.

**Why the weekly check missed them.** It looks for the words "for sale" or
"parked domain". GoDaddy serves an empty page whose only line sends the browser to
`/lander`, and that page says "is parked free"; the check never runs the page's
script, so it read nothing and called the site fine.

The check now knows the redirect, "is parked free" and "account suspended", still
on two separate reads. The four links, one 404 and one site with an invalid
certificate were removed, each with a history row.

Ten more rooms were verified the same day from their operators' own pages, read in
a browser because the sites refuse a plain request. Table counts corrected from
those pages: MGM National Harbor 53, Orleans 35, The Nash 14, Midnight Rose 6.

Pinned by `scripts/test_pnm_website_check.py`.
