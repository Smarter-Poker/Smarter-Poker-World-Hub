# The Trivia countdown no longer pushes the page down

For 20 minutes before the 1 PM and 8 PM events, "Trivia Live In 14:32" appears
on every Trivia page. It can only be known after the page has painted, and it
was drawn in the page, so everything below it dropped by the height of the bar
while a player was reading or about to tap an answer.

**How it was found.** The Trivia speed check failed on six unrelated pull
requests in two days, each time with the same number (layout shift 0.18872298934807766
against a limit of 0.1), and every one of those runs measured its pages shortly
before 1 PM Chicago. It read as a random failure; the check was right.

**Measured.** At 12:45 PM the page dropped 152 pixels, once on some pages and
twice on others: 0.0942 each, and 0.0942 + 0.0942 + 0.0003 is the 0.1887 the
check reported. At 10 AM the same pages score under 0.002.

**Fix.** The countdown and the "Your Next Round Is Open" notice float above the
footer (`TriviaReminderDock`), with room added at the end of the page. Several
consoles on one page share one bar.

**Guard.** Five browser cases set the clock to 12:45 PM Chicago, so the check no
longer depends on when it runs, and allow 0.02, and
`__tests__/a-trivia-reminder-never-moves-the-page.law.test.mjs`.
