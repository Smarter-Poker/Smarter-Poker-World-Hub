# Messenger: No Gap Under The Bottom Menu On iPhone

After the first fix today, taps in the installed iPhone app landed correctly, but
Messenger still showed a black gap under its bottom menu. iOS measures the screen
short whenever a page changes the viewport while the app is running. Messenger no
longer changes it. It did so to stop iOS zooming into small text boxes; those boxes
are now 16px on phones, which stops the zoom by itself.
Guard: `__tests__/every-hub-page-fills-the-iphone-screen.law.test.mjs`.
