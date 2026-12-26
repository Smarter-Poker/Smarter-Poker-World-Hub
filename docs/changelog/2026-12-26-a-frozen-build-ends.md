# A frozen build ends

World Hub has one production build slot. On December 25 at 2:07 AM Central a build stopped
and held it for 26 minutes, and every merge behind it waited.

- The compile now ends itself after 20 minutes and each test suite in the build after 10.
  A normal build is live 8 to 12 minutes after it starts. An ended build fails, the site
  keeps serving the last good version, and the next merge builds.
- A freeze while Vercel downloads the code comes before any command of ours. It happened
  twice in about 560 builds: December 25 at 2:07 AM (26 minutes) and December 26 at 12:39 PM
  (31 minutes), each until a person cancelled it. The next merge now cancels a build ahead of
  it that has downloaded for five minutes; a normal download takes 18 seconds.
- Not covered: the newest build freezing with no merge after it. Vercel ends that at 45
  minutes. A second build slot would remove it; Vercel charges for that by the minute, so it
  is not switched on.

Law: `__tests__/a-frozen-build-ends.law.test.mjs`.
