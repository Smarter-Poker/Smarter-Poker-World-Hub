# Tournament Card Buttons Share One Typeface

On the Daily Tournaments card, Report Outdated, + Plan and Copy Event Link were
drawn in a different, wider typeface than the buttons beside them, so their labels
wrapped to two and three lines on a phone.

**Why.** Those three are real buttons and the rest are links. A link takes the
page's typeface; a button does not unless its style says so, and `.card-link` never
did. It now does. Pinned by `__tests__/pnm-search-on-every-page.law.test.mjs`.
