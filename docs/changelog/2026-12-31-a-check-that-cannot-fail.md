# A check that cannot fail (2026-12-31)

CHECK 21 printed "public/ IS OVER BUDGET" on every pull request and GitHub showed it green.
Every step of every workflow was read for the same fault, and public/ was made lighter.

| What was wrong | Why it happened | What stops it coming back |
|---|---|---|
| CHECK 21 (public/ budget), 22 (Python pins) and 23 (audit log columns) could not fail. | `if node check \| tee log` reads the exit status of `tee`. GitHub's default shell is `bash -e`, without pipefail. | `shell: bash` on each step, which turns pipefail on. The law test reads every workflow and refuses a check piped away without it. |
| CHECK 2 (unused hook imports) could not fail. | It counted with `grep -c ... \|\| echo 0`. With no match that is "0" twice, which is not a number, so the comparison was an error and never true. | The check is a tested script, `check-unused-hooks.mjs`. The unused imports in 31 files are gone. The law test refuses that way of counting. |
| The Personal Assistant production probe, the YouTube cookie harvest and the two Academy render plans hid a failure. | The same pipe. The harvest ran its pipe on the other side of `ssh`, where pipefail here means nothing. | pipefail, with `tail` on the runner's side of `ssh`. |
| The YouTube cookie upload accepted refused cookies. | Its probe ended in `\| tail -10 \|\| true`, and its two refusals counted the way CHECK 2 did. | Both can fail now. |
| The lock file check said "in sync" when npm itself failed. | It searched npm's words instead of asking npm. | `npm ci --dry-run` on the committed files. |
| public/ reached 674.2 MB in 5,876 files against a budget of 280.5 MB. | Nothing ever stopped a pull request that added to it. | The budget is the true size plus 3 percent, 592 MB and 5,960 files, and it blocks. |

**What left public/ (60 MB)**

- 61 Printful mockups were lossless WebP of about 1 MB each. They are WebP at quality 92 with the
  same names and sizes, compared side by side at the pixels that differ most.
- 166 PNGs were packed tighter. Every pixel was compared and is the same. Files pinned by a hash,
  and the playing cards the Academy videos hash, were left alone.

95 more images and sounds left later the same day: old header, button and VIP card versions,
store screenshots and sound drafts. No code in this repo, Club Arena, Commander, commander-shared or
the workers names them, and neither does any row in 1,900 database tables, any message, post,
notification or push, or any database function. The same search found 194 other images, so it can
find one. Twelve old logo and banner versions stay: emails sent long ago cannot be searched.

Steps that are advice on purpose are listed with their reason in the law test.

Pinned by `__tests__/a-check-that-cannot-fail.law.test.mjs`.
