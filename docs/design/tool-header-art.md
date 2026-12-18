# Header Art For /tools Pages

Every page under `/tools` has an image header: a round chrome seal on the left
and a scene on the right. Each page shows its own subject. Nothing is borrowed
from another page, and `__tests__/tool-header-art-is-its-own.law.test.mjs`
fails when a page tries.

## The Rules The Pictures Follow

These are the owner's rules. They apply to every seal and every scene.

- No Green. That includes green poker felt; felt is black or charcoal.
- No Yellow. That includes gold and amber chips, lamps and trophies.
- No Baby Blue. Blue is the deep cobalt accent only.
- No Lettering. If a picture ever needs words, the first letter of every word
  is capitalised and every word is spelled correctly; leave words out instead.
- Solid. No transparency; nothing shows through a frame or a card.
- The picture shows the page's own subject, plainly, at phone size.

## Where The Pictures Come From

| Part | Source | Output |
| :--- | :--- | :--- |
| Seal | One lucide icon per page in chrome, `scripts/design/render-training-seals.mjs` (`tool-<slug>` entries). No two pages share an icon. | `tool-<slug>-seal.webp`, 352 by 352, WebP quality 88, about 5 to 9 KB |
| Scene | Tongyi-MAI Z-Image-Turbo (Apache-2.0) through mflux 0.19.2 (MIT) on the Mac, the Trivia intro-art pipeline. Subjects and the shared style block are in `scripts/design/tool-header-scenes.py`. | `tool-<slug>-scene.webp`, 1080 by 500, WebP quality 86, 20 to 100 KB |

Both land in `public/images/smarterdesign/headers/`. The export also writes
`docs/design/tool-header-art.manifest.json`: file hash, seed, prompt hash and
the measured share of banned colours for each picture. The law test compares
the files on disk with that manifest, so a picture replaced by hand fails
until it has been through the export again.

No account, key or paid service is involved. mflux and the model weights are a
one-time download of about 33 GB; keep them outside the repository and remove
them when finished.

## Adding Or Replacing A Page's Art

1. Add the page to `SUBJECTS` in `scripts/design/tool-header-scenes.py`. Write
   what the photograph shows, in positive words only. The model has no negative
   prompt, so naming a banned thing invites it. Cards lie face down, dials and
   signs are plain, and nothing carries text.
2. Add `'tool-<slug>': '<icon>'` to `SEAL_ICONS` in
   `scripts/design/render-training-seals.mjs` and render it:
   `node scripts/design/render-training-seals.mjs tool-<slug>`.
3. Write the prompts and paint two or three seeds:
   `python3 scripts/design/tool-header-scenes.py prompts <workdir>`, then
   `mflux-generate-z-image-turbo --model z-image-turbo --prompt-file <workdir>/prompts/<slug>.txt --seed <seed> --width 1280 --height 592 --metadata --output <workdir>/gen/<slug>-s<seed>.png`.
4. Look at every picture. Reject anything with a banned colour, lettering,
   a wrong count, or a subject that does not read at a glance. Reword the
   subject and paint again rather than accept a near miss.
5. Put the chosen seed in `PICKS` and run
   `python3 scripts/design/tool-header-scenes.py export <workdir> <repo-root>`.
   It refuses a picture over the colour limits.
6. Point the page's entry in `src/content/tools/toolHeaderArt.mjs` (or
   `toolHeaderArtExtra/`) at `tool-<slug>` with `fit: 'specific'`.
7. Run `node --test __tests__/tool-header-art-is-its-own.law.test.mjs` and
   look at the page at 393px and on desktop.
