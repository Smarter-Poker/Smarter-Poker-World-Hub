# World Hub pins, third pass

December 25 2026. What was wrong, why, and what stops it coming back.

1. **A nearly full phone could empty the account's pins.** The pins and the note of what the account held were two stored records. Full storage could accept the small note and refuse the pins; after a reload that read as "the player removed them", and it was saved. They are now one record, stored whole or not at all. No account had saved pins yet, so nobody lost any.
2. **Two tabs could start from the same old answer.** Turns were taken inside one tab only. Saves and reads now take turns across tabs, and stop waiting after five seconds for a tab the phone has put to sleep.
3. **One private page that could not be checked failed every pin.** It is now left out of the answer, neither found nor gone. A yes from any one check is enough. Venue staff are asked for by number: both tables hold a number, and asking with anything else is an error.
4. **An approved owner could not review a join notice.** The rows were read correctly and then judged by `active` alone. The law now covers rows already read, not only the question asked.
5. **The editor moved the reader without a change.** It compared lists by identity, and every read makes a new list. It compares what is in them, and focus never scrolls.
6. **A pin refused because another device filled the row said nothing.** Both places that pin now say the row is full.
7. **"1 Open" read as "1 libres".** The short forms had no singular. They do in all five languages.
8. **The row heading, its Edit button, Search, the view buttons and Explore All Features stayed English.** They were written in the code. They are phrases now.

The saving rules moved out of the React hook into `src/lib/hub/shortcutsAccount.mjs`, so `__tests__/hub-shortcuts-account.test.mjs` runs them for real: two devices, a failed read, a choice made during a save, full storage and a reload, a full row, two tabs.
