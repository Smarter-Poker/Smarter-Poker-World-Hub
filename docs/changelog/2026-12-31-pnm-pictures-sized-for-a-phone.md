# Poker Near Me Pictures Are Sized For A Phone

One map page downloaded about 6 MB of small pictures: a 2.9 MB room logo shown at
44 pixels, and painted icons of about 170 KB each.

- Room logos now go through the site's image resizer. That logo is 2.6 KB. In all,
  123 stored logos are over 200 KB, the largest 9.5 MB.
- The painted icons were 4 MB together. They are gone; see
  `2026-12-31-pnm-frameless-icons.md`.

**Why.** Cards and pins used the uploaded file's own address, and the icons were cut
at full size from the master sheet. Neither looks wrong on a fast desktop.
Guard: `__tests__/pnm-pictures-are-sized-for-a-phone.law.test.mjs`.
