# A venue claim says it is under review (January 2, 2027)

A venue claim waited for staff from 10:10 AM. The person who sent it was told this:

- On the venue's page: "Your Claim: under_review", the word stored in the database.
- On the claim page, once it was opened again: nothing. The page never read a claim already sent, so it offered the empty form again. Right after sending, it said "Claim Recorded (Under_review)" above the same form.

Now both pages take their words from `src/lib/poker-near-me/venueClaimWords.mjs`: the claim is under review, nothing is approved yet, what settles it is a yes from the venue's own listed email or phone, and a notice follows the decision. The claim page reads the claimant's own claim and shows it in place of the form. A claim that was refused or ended can be sent again.

Guard: `__tests__/a-claim-says-it-is-under-review.test.mjs`.
