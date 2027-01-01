# Every New Avatar Fits The Table Frame

**What was wrong.** Club Arena draws a new portrait as a square with the crown near the top and shows its upper three quarters. Older portraits have hand-measured crops; new ones do not. The image service was never told a shape, and a live test on December 30 returned a 1248 by 832 picture, which the table would have stretched and drawn small. The same picture kept two small white patches above the ears, under the size limit set in #5248.

**How it was found.** One real avatar was generated on the live site after #5248 was published, and looked at. The tests used square fixtures.

**Fix.** `cutout` in `src/lib/avatars/avatarPreview.mjs` finishes every portrait as a 1024 pixel square, centred, crown at six percent. The text request asks for a square. A closed white area is now judged by how sharply it ends: a gap stops at the character, a highlight fades. Measured on 152 closed areas in 45 live portraits. All 45 are accepted.

**Second live check.** A regenerated portrait and an edited one came back framed correctly, but backdrop between a gold crown and pale fur stayed white, because one side of it is not a sharp edge. A broad, flat gap with mostly sharp sides now opens too. Measured on 154 closed areas in 47 live portraits.

**Third live check.** The space above one pale ear stayed white while its twin opened, at the flatness limit. A gap also stops being near-white just past its border on almost every side; no highlight measured does except one speck of a metal plate. That is now enough on its own for a broad area. Measured on 155 closed areas in 48 live portraits.

**Guard.** `__tests__/custom-avatar-generation.test.mjs` checks landscape, portrait, wide and small pictures, a 24 pixel gap, a highlight and a thin line.

**Not changed.** Portraits saved before this keep their own measured crops.

## A line along the edge moved the head

One live portrait sat half way down its frame. The model had left a grey line one
pixel wide and 355 tall on the right edge, and the frame was fitted to the line
as well as the character. The outer 0.6% of every picture is now trimmed before
anything is measured. Test: `__tests__/custom-avatar-generation.test.mjs`.
