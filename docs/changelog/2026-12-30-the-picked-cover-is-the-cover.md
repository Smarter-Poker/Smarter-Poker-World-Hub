# The Picked Cover Is The Cover

The magazine rebuilds itself twice a day and once more at release, and each rebuild chose a news photo for the front.
A designed cover had no way to stay on.

`COMMISSIONED_COVERS` in `src/lib/magazine/magazineSchema.mjs` now holds one designed cover per issue. It goes on after every rebuild. The
art is the whole page, so the reader, newsstand, email, PDF and press file show it with nothing drawn over it, and on
screen each printed cover line still opens its page. The quality gate stops an issue that lost its picked cover or
whose cover names the wrong page.

The list is empty: no issue changes until a cover is picked.

Test: `__tests__/magazine-commissioned-cover.law.test.mjs`.
