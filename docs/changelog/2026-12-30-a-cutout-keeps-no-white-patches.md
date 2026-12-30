# A Cutout Keeps No White Patches

**What was wrong.** The avatar cutout that shipped in #5238 cleared only the white joined to the edge of the picture. White closed in by the character (inside a horn, between an arm and the body) stayed as a solid patch on the table. A wide character was refused although its background had come away cleanly, and every portrait kept a thin pale outline.

**Why it was missed.** The tests used drawn squares, and one of them pinned the patch as correct ("preserve enclosed white detail" on a perfectly flat square). Nobody had run the cutout on pictures the live model returned.

**How it was found.** The older stored portraits still hold the model's colours under their transparent pixels. Rebuilding 44 of them and running the cutout showed 43 accepted and white patches in several. After this change all 44 are accepted.

**Fix.** `cutout` in `src/lib/avatars/avatarPreview.mjs` also clears closed areas that are as flat and bright as the backdrop, removes white from the two edge pixels, and widens the canvas for a wide character. Shaded white (cloth, teeth, metal) stays. Scenery, frames and solid photographs are still refused.

**Limit.** A closed area under about a tenth of one percent of the picture is left alone, because at that size it cannot be told apart from a highlight.

**Guard.** `__tests__/custom-avatar-generation.test.mjs`.
