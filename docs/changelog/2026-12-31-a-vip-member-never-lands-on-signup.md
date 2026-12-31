# A paying VIP member never lands on Sign Up For VIP

Dan, December 30: "JOEMAMA HAS VIP, AND IT STILL BROUGHT HIM TO THE SIGN UP FOR
VIP PAGE." His Card membership was active and read correctly everywhere; so were
all 55 Card members. The addresses were wrong, not the records.

**Why:** the VIP button in the header is drawn for members only, and opened the
VIP sales page. Every "Get VIP" link ends at `/hub/vip-membership/{plan}` or
`?plan=`. Those pages offered "Subscribe With Card" without asking whether the
player already pays; only the plain VIP page did. Each link had to know, and one
that did not, or an old app build, or an old message, sold VIP to a member.

**Fix:** the page decides (`src/lib/store/vipArrival.mjs`), from the
server's membership answer. A Card, Lifetime or failed-renewal member is taken to
Manage VIP. Checkout already refused all three. The header button opens Manage in
World Hub, Club Commander and Club Arena. Unknown is not a member. A free month still sees its $1 offer (10.46),
and a receipt, a gift page and the plain VIP page are left alone.

Pinned by `__tests__/a-vip-member-never-lands-on-signup.law.test.mjs`.
