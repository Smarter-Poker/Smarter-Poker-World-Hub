# The file trace waits for the static workers

Vercel's 8 GB build machine killed three production builds overnight. #5423 lowered the browser compile, and left the
whole build's peak where it was, about 5,600 MB, in static generation.

**Cause.** Next works out which files each server function needs (the file trace) in the main `next build` process. It
started that trace before generating the static pages and kept three static workers alive beside it. In run 53168938201
the main process held 3,143 MB at the peak and the three workers 2,118 MB. Only about 740 MB of the main process was in
use. The rest was memory the trace had finished with and Node had not given back.

**Change.** The trace starts after the static workers have exited (`scripts/next-build-traces-patch.cjs`, patch 10 of
`scripts/patch-next.js`). The trace is Next's own and gets the same inputs.

| `e421293d`, cold, one run each | whole-build peak | static generation | final steps | after the compile | total |
|---|---|---|---|---|---|
| as it was (run 53170507203) | 5,635 MB | 5,635 MB | 4,072 MB | 82 s | 271 s |
| two static workers (run 53170525748) | 5,086 MB | 5,086 MB | 3,990 MB | 113 s | 400 s |
| one static worker (run 53170542492) | 4,872 MB | 4,872 MB | 4,030 MB | 116 s | 388 s |
| trace after the workers (run 53170561830) | 4,315 MB | 2,599 MB | 3,591 MB | 73 s | 276 s |

Two more builds of the change itself, one started from another commit's cache as Vercel does:

| build | whole-build peak | phase |
|---|---|---|
| main `6ff0d71c`, without the change (run 53173674851, first build) | 5,568 MB | static generation |
| the change, warm from that build (run 53173674851, second build) | 4,382 MB | compile |
| the change, Vercel Build Parity on the pull request | 4,317 MB | compile |

Runners differ in speed, so the two slow totals are not a fair comparison. The peak is now the browser compile.

**What the build produces.** The same 13,057 files by name, apart from six browser chunks renamed by their hash. The
two-worker build, which leaves the trace alone, differs from the first build by six such names too. Every page's HTML
differs in all four builds, because it carries the commit and those chunk names, so it was not compared byte for byte.
All 1,830 traces are identical except the one for `/`. That page is static and has no server bundle in either build.
Next traces it anyway, and after the change its bundle is already gone when it does.

**What stops it coming back.** Vercel Build Parity refuses a pull request whose whole build passes 5,200 MB (it was 6,000).
The six three-worker builds measured today the old way peaked at 5,260 to 5,635 MB. A Next release that moves this code fails the build by name.
Test: `__tests__/the-build-compiles-in-a-worker.law.test.mjs`.

**Not proved.** These are GitHub runners. Vercel does not report the memory its builds use.
