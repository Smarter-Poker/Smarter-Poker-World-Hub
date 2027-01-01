# A social page shows its name

On a phone the page for The Felt Society had no readable name: the title was behind the cover picture, and the line under
it was cut in half. Found while checking another change on the live site.

**Cause.** The picture and the words share a row that starts 65 pixels up, over the cover. The words were lined up with the
bottom of the picture, which leaves room for two lines. A page with its own address has a third, so the name went up behind
the cover.

**Fix.** The words start just below the cover and grow downward.

**Prevention.** `__tests__/a-social-page-shows-its-name.law.test.mjs` compares the two distances.
