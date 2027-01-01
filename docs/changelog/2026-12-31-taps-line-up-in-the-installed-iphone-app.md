# Taps Line Up In The Installed iPhone App

Seen on a real iPhone 15 with the Home Screen app: in Messenger, Hub, Back and
every bottom menu button did nothing. Tapping about 60 points above a button
opened it. A black band showed above the bottom menu.

**Why.** Every page claims the whole screen (`viewport-fit=cover`) except two that
declared their own viewport without it: Messenger and the Training arena. Moving
in or out of them changed the screen area while the app was running. The page had
also stayed scrolled by one status bar, which iOS does to clear the keyboard and
does not always undo. The page was drawn in one place and tapped in another.

**What changed.** Messenger claims the whole screen like every other page, and
returns to the top when the keyboard closes. The arena uses the shared viewport
and leaves room for the status bar.

**Why nothing caught it.** Browser tests have no status bar inset and no installed
app mode, so both pages looked right in every one. The new test reads the
declaration instead: `__tests__/every-hub-page-fills-the-iphone-screen.law.test.mjs`.
