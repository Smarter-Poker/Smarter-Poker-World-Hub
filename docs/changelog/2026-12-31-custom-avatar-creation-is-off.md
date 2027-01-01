# Custom avatar creation is off (2026-12-31)

**Dan:** "just hide the custom avatar creation for now. it has too many bugs and is too
expensive to run. Hid it everywhere it currently exists so nobody has access to it"

One switch, `CUSTOM_AVATAR_CREATION_OPEN` in `src/content/product/passes.mjs`, is `false`.

- `/api/avatar/generate-from-text`, `generate-from-photo`, `edit-avatar` and `accept` answer
  503 `AVATAR_CREATION_OFF` before reading a player or calling the image model. This also
  covers any page or app version still open.
- Every way in is gone: Avatar Gallery, `/hub/avatars?create=1`, the selector's AI tab,
  Settings, Profile Edit and the VIP receipt.
- The Custom Avatar pass is not sold or listed, and the VIP list no longer promises a
  builder. It names what VIP still opens: every VIP avatar in the library.
- `useFeatureGate('custom_avatar')` still opens the VIP card backs in Profile Edit. Its
  popup offers VIP or All Access, never the retired pass.

Saved portraits still show, can be equipped and can be deleted. No active pass existed, so
nobody is owed a refund. Poker Arena's button is removed in its own repository.

**To turn it back on:** set the switch to `true`, put `custom_avatar` back in
`DAY_PASS_DIAMONDS`, `VIP_WALL_PASS_KEYS` and the store's pass list, and change the law test.
Pinned by `__tests__/custom-avatar-creation-is-off.law.test.mjs`.
