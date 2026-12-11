# Course 1 clarity review (December 11, 2026)

Scope: every teaching page of Course 1 (Phase 1, Courses 1.1 to 1.4, 20 lessons,
161 reader teaching pages; the count is unchanged), as the reader builds them
(`buildLessonReaderPages` over `src/content/academy/phases/phase1.js`).

Why an expert review and not a data ranking: production has about three
learners so far, too few page views to rank pages by drop-off or wrong answers.
No "worst five from data" is claimed here.

## Method

For every teaching page:

1. **Sentence length.** Every sentence over 25 words was flagged (card
   strings such as `K♥ 9♥ 6♥ 2♥ Q♣` count one word per card, so a few flags are
   shorter to read than the count says).
2. **Reading level.** Flesch-Kincaid grade of the page's spoken text. Most pages
   sit at grade 0 to 6; anything at grade 7 or above was read by hand.
3. **Terms before they are taught.** The glossary is already enforced by
   `__tests__/academy-lessons-teach-before-they-use.law.test.mjs`; this review
   looked for the words that law cannot see (phrases that are not glossary
   entries, and terms used in a lesson's opening example before its own body
   explains them).
4. **One new idea per page, and an example for each idea.** Read by hand
   against the summary and the section bullets.
5. **Poker correctness.** Every number, hand comparison and rule re-checked.

## Flags found

| Lesson | Page | Flag | Action |
|---|---|---|---|
| 1.1.4 Follow the Deal | When Does a Betting Round End? | 26-word sentence | Comma added; kept (it is one rule, and splitting it would separate its two conditions) |
| 1.1.5 The Five Actions | Do Not Fold When Checking Is Free | 29-word sentence on string bets | **Rewritten** into three short sentences |
| 1.1.5 The Five Actions | When Someone Has Bet | Introduces "limping" and "check-raise" and "string bet" across the lesson | Kept: each is defined where it appears, on its own bullet |
| 1.2.1 Spot a Pair | Set or Trips | 26-word sentence | **Rewritten** into two sentences |
| 1.2.3 Best Five Cards | Watch Boards With Four of a Suit | Two 26 to 27 word sentences | Kept: both are 19 words without the card strings |
| 1.2.4 Break a Tie | Compare the Next Highest Card | **Missing example.** The summary states the two-pair tie-break (higher pair, then lower pair, then kicker) but no page shows it | **Not changed yet (blocked).** Adding the example adds numbers and a teaching page, and `academy-es-phase1.test.mjs` requires the Spanish lesson to mirror every English string and number, which needs new Spanish copy; the owner has paused Spanish work. Ready-to-ship English: "With two pair, compare the higher pair first, then the lower pair, then the kicker: K-K-7-7-2 beats K-K-5-5-A." It also needs an activity for the new page |
| 1.3.2 Read a Stack | Stacks of Twenty | 31-word sentence, grade 8 | **Rewritten** into four short sentences |
| 1.3.2 Read a Stack | Read the Other Stacks Too | 36-word sentence, grade 8; uses the all-in idea (no one can win more from a player than they started with) before Lesson 1.3.4 teaches it, and "a later lesson" was vague | **Rewritten**: three short sentences and a pointer to the lesson by name (What All-In Means) |
| 1.3.3 Size a Legal Raise | When a Player Goes All-In for Less | Grade 8; "reopen the betting" is a term the course never teaches | **Rewritten** in plain words: "does not give players who already acted a new chance to raise" |
| 1.3.4 What All-In Means | You Can Only Bet What Is in Front of You | 28-word sentence | **Rewritten** into two sentences |
| 1.4.1 Find Your Seat | Nine-Player Tables | 33-word sentence with a parenthesis | **Rewritten** into two sentences, the list after a colon |
| 1.4.2 Whose Turn Is It? | Before the Flop and After It | 32-word sentence; "the small blind first" read as a fixed rule, though the next bullet says folded players are skipped | **Rewritten** ("That is usually the small blind. The button goes last."), kept within the page's 280-character budget so the page break does not move |
| 1.4.3 Why Acting Last Helps | Opening example ("At the Table") | **Term before taught**: "check behind" is used before the lesson says what it is | **Rewritten** to explain it in the example, then name it |
| 1.4.3 Why Acting Last Helps | What Acting Last Gives You | "middling hand" is jargon a beginner has not met | **Rewritten** as "a hand that is only fair" |
| 1.4.3 Why Acting Last Helps | Same Cards, Different Seat | 27 and 39-word sentences, grade 10 to 11 | **Rewritten** into short sentences |
| 1.4.4 Play From the Button | Which Seats Win the Most | 31-word sentence, grade 12 | **Rewritten** into four short sentences |
| 1.4.4 Play From the Button | Why This Takes the Pressure Off | 32-word sentence, grade 12 | **Rewritten** as "three habits" and three short sentences |
| 1.4.5 Hands by Position | More Players Behind You | 29-word example sentence, grade 11 | **Rewritten** into two sentences |
| 1.4.5 Hands by Position | Phase 1 Complete | 43-word list sentence | **Rewritten** into three sentences |
| 1.4.5 Hands by Position | Myth and Truth | The body's example is king-nine; the myth's truth switched to ace-nine, a second hand the page never discussed | **Rewritten** to use king-nine throughout |
| 1.3.1 Count Your Chips, 1.3.5 Choose a Game Format | whole lesson | Thin (5 teaching pages) but each page holds one idea with an example | Kept |

Poker correctness: no rule or number was wrong. The one inconsistency (ace-nine
vs king-nine) is fixed; the two-pair example is held back as noted.

Before: 15 sentences over 25 words on Course 1 teaching pages. After: 3 by
the counter: one single rule with two conditions (1.1.4), one long only because
of card strings (1.2.3), and one the counter misreads because it does not split
at a closing quote (1.4.3: two questions of 6 and 10 words).

## Pages changed (16 pages in 11 lessons)

1.1.4 (comma only), 1.1.5, 1.2.1, 1.3.2 (two pages), 1.3.3, 1.3.4, 1.4.1, 1.4.2,
1.4.3 (three pages), 1.4.4 (two pages), 1.4.5 (three blocks: example, Phase 1
Complete, myth). Every lesson keeps its page count and page breaks, so every
teaching page keeps its activity.

## Voice, video and activities

- **Voice.** Changed text changes the narration hash of each changed page.
  `public/academy/voice/phase-1.json` was regenerated with
  `node scripts/academy-voice/exportNarrationManifest.mjs`; the change to
  that manifest triggers `.github/workflows/academy-voice.yml` on the pull
  request and on merge, which renders and uploads only the hashes the bucket
  does not have (the changed pages) and verifies every recording the manifest
  names. Unchanged pages keep their hashes, so their recordings are reused.
- **Spanish.** The owner asked for no new Spanish work. Spanish lesson text is
  untouched and keeps its existing recordings.
- **Video alignment.** No clip transcript names a sentence that changed. The
  clip-vs-page laws (`academy-video-matches-page.law.test.mjs`,
  `academy-clips-teach-before-they-use.law.test.mjs`) pass.
- **Activities and Spanish mirror.** No lesson's page count or page breaks
  moved (checked with the reader's own `buildLessonReaderPages`), so
  `academy-teaching-page-activity-coverage.law.test.mjs` still finds an
  activity on every page, and no rewritten string added or removed a number,
  so `academy-es-phase1.test.mjs` still finds every Spanish string mirrored.
