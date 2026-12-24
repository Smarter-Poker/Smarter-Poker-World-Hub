# Evidence: alert 463220, NewsStoriesNotOpening (2026-12-23T16:00:15Z)

- The workers news check reported `Poker.org: 502` for one story, 1 of 5
  publishers. 502 is the proxy's own answer after two failed attempts.
- 16:16Z: the same story through production's proxy (deployment
  `dpl_Cq3oqVoM3xsYLVTTA6754mA6eEkp`, commit d29e0b22) answered 200 with the
  article title, `X-Proxy-Success: true`, `X-Vercel-Cache: MISS`. The fault had
  passed.
- Production's runtime logs for 15:55 to 16:05Z hold no line naming
  poker.org. The handler kept the reason in a variable and never used it.
- An earlier firing (461946, 2026-12-21T14:00Z, `TimeoutError`) was also
  Poker.org and also cleared by itself.

What the publisher answered at 16:00Z is not known and cannot be recovered.

Test: 4 of 5 cases fail on the old handler, 5 of 5 pass on the new one. All 202
tests in the files that name `api/proxy` pass. `scripts/test-article-reader.js`
was not run: it needs Puppeteer and live publisher access.
