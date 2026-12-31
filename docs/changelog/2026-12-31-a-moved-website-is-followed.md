# A Club's Website Is Followed When It Moves

**What broke.** Forty-odd listed rooms saved a website address the club has since
left behind. The old address redirects, and the collector refuses any page that is
not on the address it was given, so it read none of those sites. It said so in its
log every night and nothing corrected the rows. The weekly website check looked
only for sites that had been sold or hacked.

**What changed.** The weekly check now follows a move. The saved link changes only
when the new page names the room and shows its own phone number or street address,
on two separate reads. A redirect to a site builder's address, a parent brand's
page or another business is left alone. Claimed and Commander rooms are never
touched. Each change has a row in `venue_directory_enrichment_log`. Tried against
all 524 listed rooms on December 31, 2026: eight moves found, none wrong.

**Two saves lost to one slow answer.** Venues 3082 and 3083 lost their nightly
stamp when the database timed out at 3:49 AM Chicago. Other tables already retried
a timeout; the venue save was an older copy without it. There is now one save path.

**Measured and not built.** 51 schedule PDFs on clubs' content hosts are refused
each night. The ones that could be downloaded were read with the collector's own
parser: none holds a dated tournament (structure sheets, a scanned calendar, a
code of conduct), so the refusal stays.

Pinned by `scripts/test_pnm_website_check.py` and
`test_a_venue_save_survives_one_slow_database_answer`.
