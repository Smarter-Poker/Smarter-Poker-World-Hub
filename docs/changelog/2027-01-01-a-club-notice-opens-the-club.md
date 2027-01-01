# A Club Notice Opens The Club

**Seen.** Tapping "Weekly Rakeback Received" in the World Hub bell opened a card-room page that said "Venue Not Found". 505 notices carry that address.

**Cause.** Two database functions store `/club/<id>`. A Club Arena club lives at `/hub/club-arena/clubs/<id>`; `/club/` is the card-room page here. The bell trusts a stored address and never questioned it.

**Now.** The one resolver sends such a notice to the club when the notice names that club. Old notices work too. A card room's own link is unchanged. Club Arena's bell got the same repair in its #15807.
