# A frozen build ends

World Hub has one production build slot. On December 25 at 2:07 AM Central a build stopped
and held it for 26 minutes, and every merge behind it waited.

- The compile now ends itself after 20 minutes and each test suite in the build after 10.
  A normal build is live 8 to 12 minutes after it starts. An ended build fails, the site
  keeps serving the last good version, and the next merge builds.
- Not covered: a freeze while Vercel downloads the code, before our command runs. The build
  of December 25 froze there. It happened once in 538 builds. Ending it sooner needs a second
  build slot, which Vercel charges for by the minute; it is not switched on.

Law: `__tests__/a-frozen-build-ends.law.test.mjs`.
