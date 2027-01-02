# A Club Moves Through The Union Doors (2027-01-02)

Needs Club Arena migrations 20270102063111 and 20270102063118 installed first.

| What happened | Why it broke | Now |
| --- | --- | --- |
| An owner's request to leave a union never saved | `requester_user_id` is NOT NULL and the route never sent it | It is sent, with the club's number |
| Approving a leave, or removing a club, took it out with its week still open | Both routes deleted the membership and asked nothing | `fn_union_decide_leave` and `fn_union_release_club` check first, and their words reach the screen |
| A failed approval could leave a club half in a union | Four calls, one after another | `fn_union_admit_club` does all of it in one transaction |
| A club that had left was told it was already approved | The route read old approvals as current | Only an open application counts |
| A club that had left could have been added back without its owner | Adding a club took an old approval as consent | Only an open application is consent |
| An application always went to Midway | The contract did not name `unionId`, so it was dropped | It goes to the union the owner is looking at |
| An owner could not take back an application, and his Horses stayed off while it waited | There was no such action | `withdraw` |
| An owner could not see where his club stood | The join and leave buttons are on a page that sends every owner away (Club Arena) | `status` names the union, the open requests and what is left to do; Club Settings shows it |
| Anybody could read a club's application status | The route never asked whose club it was | Only its owner |

Regression: `__tests__/a-union-refusal-says-what-to-empty.law.test.mjs` runs the real handlers, and refuses any file under `pages` or `src` that adds or removes a membership itself.
