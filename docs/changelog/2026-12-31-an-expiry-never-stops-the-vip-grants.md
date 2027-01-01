# Retiring old Diamonds no longer stops the VIP Diamond grants (2026-12-31)

The daily VIP job retired expired Lifetime Diamonds first, in one database call for everybody, and stopped if that
failed. On the first day any expired, 55 members' lots took longer than the database allows, so nothing was retired and
nobody after that step would have been paid. The job now pays every member first, then retires ten members a call.
Lots still waiting are named as the reason the run failed. Law:
`__tests__/an-expiry-never-stops-the-vip-grants.law.test.mjs`.
