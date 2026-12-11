# 2026-12-10: A Platform God/Admin Presents The Second Factor Wherever The Platform Role Is The Authority (lane W3-B)

Companion PRs: Club Arena (policy table, database gate, append-only audit) and
Club Commander, branch `claude/security-staff-mfa-audit-2026-12-10`.

## Before

- `/api/admin/**`, debug, emergency, clawbot: proof required (unchanged).
- `/api/horses/**` (operator console): an UNENROLLED god/admin wrote on the
  bearer token alone; only the env switch `HORSES_OPERATOR_REQUIRE_SECOND_FACTOR`
  could change that and it is not set. Production: 3 god/admin profiles, 0
  enabled factors.
- Six Club Arena routes let a platform admin act on a club or union they do not
  belong to with no second factor: `bbj` (jackpot on/off), `union-invoice`
  (issue, send), `union-wallet` (every fund transfer), `spin-activation`
  (activate, fund), `union-application` (approve/reject joins and leaves),
  `anti-cheat` (review flag, kick player).
- `/auth/mfa` told an unenrolled account "head back and carry on": no way to
  enrol from the place the refusal sends you.

## After

- `src/lib/adminSecondFactor.js`
  - `platformAdminFactorRequired`: the `wh_platform_admin` row of
    `public.staff_second_factor_policy` decides. Installed ON; a missing table
    (before the Club Arena migration installs), missing row or failed read is ON.
    Only an explicit `enforce: false` turns it off.
  - `verifyOperatorSecondFactor`: an unenrolled operator whose profile is a
    platform god/admin is refused 403 `{ requiresMfa, requiresEnrollment }`.
    Operators who hold only a named console permission keep the
    enrolment-aware rule (and the env switch).
  - `requirePlatformAuthoritySecondFactor(req, res, userId)`: for routes outside
    the wrapper. No enabled factor: 403 with `requiresEnrollment`. Otherwise the
    same proof check as admin routes (user-bound, unexpired, epoch).
- The six routes call it only on a write and only when the platform role is
  the authority (a union lead, club owner or staff member acting on their own
  union or club is not asked here).
- Enrolment path: `/auth/mfa` offers **Turn On Two-Factor**, which opens
  `/hub/settings?section=account&enroll=2fa&next=<page>`; Settings opens the
  existing enrolment modal and, once the factor is on and the modal is closed
  (backup codes seen), sends the browser to `/auth/mfa?next=<page>` for the code,
  then back. `src/lib/twoFactorEnrollment.mjs` carries only same-origin paths.

## What a live user will notice

The three god/admin accounts must turn on the text-code factor once (Settings,
Account, Two-Factor) before their next `/horses` write or platform-authority
club/union write. Until they do, those writes answer 403 and the page sends
them to enrol and straight back. To pause this without a deploy, set the
`wh_platform_admin` row to `enforce = false` (service role).

UI note: the only visual change is one extra text button in the existing
not-enrolled notice on `/auth/mfa`, in that notice's existing style.

## Tests

- `__tests__/platform-admin-second-factor-everywhere.test.mjs` (new, imported in
  `_test-guards-exist`): 5 cases; fails on main (the exports and calls do not exist).
- Updated: `admin-second-factor.test.mjs` (the "unenrolled operator is allowed"
  cases now use a named-permission operator), `operator-writes-outside-the-console-need-the-second-factor.test.mjs`
  (adds the unenrolled god case), harness `loadPolicy` double.

## Left

- Club Arena-side and Commander-side enrolment for aal2 (TOTP) does not exist;
  their policy rows stay OFF until it does.
- World Hub routes that write through the service role leave `audit_trail`
  rows only where a database trigger sees `auth.uid()`; the bbj switch written
  by `bbj.js` is therefore not attributed to its actor. Not changed here.
