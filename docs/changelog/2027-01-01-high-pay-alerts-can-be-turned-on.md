# High Pay Alerts can be turned on

"Turn On High Pay Alerts" on the Earn Diamonds page did nothing when tapped, for every player since it was added.

**Cause.** Two faults, one behind the other.

1. The button sent `POST`. The route answers `GET` and `PATCH`, refused it with a 405, and the button ignored the refusal.
2. With `PATCH` it would still have failed. Every other push type is on by default, so turning one on deletes its stored
   key. High Pay Alerts are off until the player asks, and with no key stored they stay off.

Settings had the matching fault: with nothing stored it drew the High Pay switch as on.

**Fix.** The button sends `PATCH` and says so when a setting was not saved. The route stores `true` for an opt-in type, and
writes only over the value it read, so a switch tapped at the same moment is kept. Settings draws an opt-in type as on only
when it is. No database change.

**Prevention.** `__tests__/a-browser-call-uses-a-method-its-route-answers.law.test.mjs` compares every written-out browser
call with the methods its route names, and runs the switch through the real route.

Nobody who tapped the button before was signed up by this change; they have to turn it on.
