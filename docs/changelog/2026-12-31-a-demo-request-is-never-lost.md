# 2026-12-31 - A Club Commander Demo Request Is Never Lost

Club Commander is measured by rooms that ask to be shown it. No request had ever been
recorded, and several of the ways to ask could not have recorded one.

| What was wrong | Why | Now |
| --- | --- | --- |
| A contact who had set up a table before was told "Room Sandbox Provisioned". Nothing was saved and nobody was told | The form used the general capture step, which protects an existing host's row by saving nothing and answering OK | A request is its own record on that person's row. The host's settings are not touched |
| Requests from the demo page and the room cards were never marked or counted as demo requests | They sent a flag no code read | Every way in uses the one `request_commander_demo` action, or is turned into it by the server |
| The demo buttons on `/start/poker-club` answered 403 without a saved token | The action accepted only a token or a signed-in owner | Contact details are enough. A token still decides which room a visitor may act on |
| Saving room details on the start page marked the lead as asking for a demo | The page sent the flag by itself | Only asking is asking |
| "Confirmation Sent!" when none was | Written into the page | The pages say what the server saved |
| A notice that failed by bell, email and text was reported as sent, and the same room could never be announced twice | The lock was kept and the outcome dropped; one notice per lead forever | The outcome is stored and shown. A failed one is tried again on the next ask, and each new ask has its own notice |
| No count by page or over time | - | Growth Leads, Demo Requests tab. A failed read says it could not be read |
| Most Club Commander pages led to "Claim Your Room", and the demo was the ninth button on the overview | - | "See The Demo" and "Ask For A Demo" near the top of every Club Commander page |
| Tapping a link to a section of another page landed at the top of that page | The app shell scrolled every in-app page change to the top, after the browser had found the section | The shell lands on the named section |
| The demo page showed 6 games and 14 waiting players when it could not read the sample room | Numbers stood in for a failed read | No numbers are shown |
| "Call Me" and "Book A Setup Call" answered "Queued" and "Confirmed, Receipt Dispatched" even when nothing was saved or emailed | The save's error was never read, and the words were fixed | Both go through the same recorder. A failed save is an error, and the page says what was done |
| A personal preview told a named room it would save thousands a year on "walkaways" | The figure was tables times a made-up number | Removed. The software cost is shown as a worked example with its assumption, and says it is not their bill |

The preview's button no longer promises a free 30-day trial: Commander's sign-up reads no such
thing and the published offer is a paid first month. The callback button no longer promises a
call in 60 seconds.

People who asked for a demo no longer get the automatic "finish your setup" emails.
Quotes from real rooms have a place (`src/content/commander/roomQuotes.mjs`). It is empty,
needs a dated consent for each one, and shows nothing until then.

No database change. Requests live in `growth_captured_leads.tool_config.demoRequests`.
Pinned by `__tests__/a-demo-request-is-never-lost.law.test.mjs`.
