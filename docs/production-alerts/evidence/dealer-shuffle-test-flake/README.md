# The shuffle check failed a fair deck (2026-12-23)

`tests/orb9-dealer-engine.test.js` deals 10,000 decks and required every card to come first within 25% of its share.
At that size chance alone moves a card by about 7%, and there are 52 cards.

| | decks | limit | failed runs of the unchanged dealer | largest deviation seen |
|---|---|---|---|---|
| before | 10,000 | 25% | 7 of 400 | 28.2% |
| after | 104,000 | 15% | 0 of 300 | 8.5% |

Since 2026-12-22 the required TypeScript Check has run every test no workflow lists, this one included, so it failed
unrelated pull requests. First seen on #4663, run 51352678727, job 158652102842.

The dealer itself is unchanged. The runs above were made in a cloud session on Node 22.
