# The Installed iPhone App Uses The Whole Screen On Short Pages

Messenger showed a black band under its bottom menu on a real iPhone. Two earlier
changes today did not remove it, so they had the wrong cause. iOS lays an installed
page out one status bar short until the page is as tall as the screen, a known bug
(webkit.org/b/313800). Long pages never show it; Messenger is exactly one screen tall.
Every page with the bottom menu now makes the document as tall as the screen.
Guard: `__tests__/every-hub-page-fills-the-iphone-screen.law.test.mjs`.
