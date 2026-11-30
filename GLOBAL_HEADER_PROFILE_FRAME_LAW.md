# GLOBAL HEADER PROFILE FRAME LAW

**Current owner-approved design, 2026-11-29: the live profile photo has one
1px chrome rim, matching the new black leather and chrome header. The photo
stays circular and has no separate baked ornament underneath it.**

This explicit approval supersedes the September 0.5px black hairline and
opaque-mask requirement. It does not permit the old thick, broken or offset
portrait frame to return.

Enforced by `__tests__/global-header-profile-frame-law.test.mjs` and the real
presenter cases in `__tests__/global-header-approved.test.mjs`. Club Arena's
counterpart retains its historical test filename,
`tests/the-header-portrait-frame-is-a-hairline.law.test.ts`, with its rendered
portrait checks in `tests/e2e/header-portrait-frame.spec.ts` and `docs/LAWS.md`.

## Current implementation

Both World Hub consumers use `src/components/ui/ApprovedHeaderSurface.jsx`
and its shared styles in `src/components/ui/approvedHeaderSkin.js`:

- `src/components/ui/UniversalHeader.js` supplies the real member photo,
  membership state and World Hub actions.
- `vendor/commander-shared/src/components/commander/shared/CommanderLayout.jsx`
  supplies the same identity data and its existing Commander actions.

The shared surface owns these guarantees:

1. **One 1px chrome rim.** `.sp-header-avatar-slot` declares
   `border: 1px solid #c6cbd0` once. Phone styles inherit this border rather
   than draw another frame. There is no decorative ring or glow behind it.
2. **An independent circle.** The slot uses `aspect-ratio: 1`, `height: auto`,
   `border-radius: 50%`, `box-sizing: border-box` and `overflow: hidden`.
   The button centers that slot in a grid. A comfortable touch target can be
   taller than the portrait without turning the portrait into an ellipse or
   moving it relative to another painted circle.
3. **A live, borderless photo.** The image fills the slot with
   `object-fit: cover` and `object-position: center`. It adds no border,
   shadow, filter or outline. Member profile selection and the existing
   explicit Arena-avatar preference remain owned by the identity resolver.
4. **No legacy whole-header image or mask.** The native chrome frame, leather
   texture and separate action artwork do not bake in a face or profile
   ornament. Consumers must not restore the old black masking disc or
   percentage coordinates from the 1648 by 168 header picture.
5. **Shared geometry.** Both consumers use the shared presenter instead of
   copying its portrait CSS. Membership changes redistribute the four or
   five right controls and leave the live portrait in place.

The source contracts protect these declarations and the shared consumers.
The presenter tests exercise live photo changes, membership changes, fallbacks
and action wiring. Browser checks remain necessary for actual rendered size,
centering, safe areas and the matching chrome appearance.

## Historical context: why the previous rule existed

The previous approved header picture baked a silver ring and blue glow around
a placeholder silhouette. From August through September 2026, the owner
repeatedly required a thin black edge instead:

- **2026-09-07:** “the profile pic is supposed to be a .5 pixel black frame that
  'appears invisible' instead of this thick broken frame that exists now.”
- **2026-09-05:** the thin “.5 pixel invisible black frame.”
- **2026-09-03:** the “.50 pixel black invisible circle frame.”
- **2026-08-31:** remove the profile ring; use a thin black circular edge.

On September 1, a profile correction was wrongly interpreted as permission to
show the baked ring. The masking disc was removed, and tests then forbade the
mask the owner had requested. Later fixes restored the thin edge and adjusted
its position while leaving the unwanted ring visible. A separate global
44px button minimum also stretched the old percentage-based portrait geometry
on phones.

The September rule therefore required an opaque black disc over the entire
ornament and a single 0.5px black border on the photo. That repair was correct
for the old artwork. The November 29 approval expressly replaces the rim and
the artwork construction. Preserve the lesson: follow the latest explicit
approved design, keep one actual portrait frame and verify the circle at its
rendered size. Do not restore either historical design through stale tests.
