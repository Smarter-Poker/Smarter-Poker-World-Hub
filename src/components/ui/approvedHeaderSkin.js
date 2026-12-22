// Presentation shared by the World Hub and its Commander consumer.
// Asset URLs are immutable; no face, balance or membership state is baked in.
export const approvedHeaderAssets = {
  "icons": {
    "avif": "/images/global-header/right-icons-atlas.a496f231f1.avif",
    "webp": "/images/global-header/right-icons-atlas.636628fb65.webp"
  },
  "leather": {
    "avif": "/images/global-header/quilted-leather.810f7aa62d.avif",
    "webp": "/images/global-header/quilted-leather.370c7d78b5.webp"
  },
  "navigation": {
    "avif": "/images/global-header/left-controls-atlas.47901110d3.avif",
    "webp": "/images/global-header/left-controls-atlas.5e029390d4.webp"
  }
};

const imageSet = (asset) => `image-set(url("${asset.avif}") type("image/avif"), url("${asset.webp}") type("image/webp"))`;

// The fixed World Hub shell reserves this same height before hydration.
// Keep one row at every width, including the five-action VIP presentation.
export const approvedHeaderSurfaceHeight = 'clamp(68px, 8.4vw, 112px)';

export const approvedHeaderCss = `
/* First paint only. The shell publishes the measured height on mount. */
:root {
  --sp-hub-header-reserve: calc(var(--approved-header-safe-top, 0px) + ${approvedHeaderSurfaceHeight});
}
.approved-global-header,
.approved-global-header__clearance {
  --approved-header-surface-height: ${approvedHeaderSurfaceHeight};
}
.sp-header-frame {
  --sp-header-action-count: 4;
  --sp-header-surface-height: ${approvedHeaderSurfaceHeight};
  position: relative;
  display: grid;
  /* The side tracks are equal, so the wordmark's centre is the header's
     centre at every width (owner, 2026-12-02: "Smarter.Poker should be
     directly in the middle", with larger left controls). */
  /* Each side track also never shrinks below the room its action buttons
     need, so narrow widths give up wordmark width, never touch targets or
     the centre line. */
  grid-template-columns: minmax(calc(var(--sp-header-action-count) * 44px + 16px), 100fr) minmax(0, var(--sp-header-brand-track, 78fr)) minmax(calc(var(--sp-header-action-count) * 44px + 16px), 100fr);
  grid-template-rows: minmax(44px, 1fr);
  align-items: center;
  width: 100%;
  height: var(--sp-header-surface-height);
  padding: 4px 1.15%;
  box-sizing: border-box;
  overflow: hidden;
  isolation: isolate;
  --sp-header-rim: linear-gradient(180deg, #292929, #131313 18%, #090909 82%, #3b3b3a);
  border: 3px solid transparent;
  border-radius: clamp(14px, 2vw, 30px);
  background: url('${approvedHeaderAssets.leather.webp}') center / 360px 360px padding-box,
    var(--sp-header-rim) border-box;
  box-shadow: inset 0 0 0 1px #484848, inset 0 0 0 3px #131313, inset 0 0 0 4px #000;
  background-image: ${imageSet(approvedHeaderAssets.leather)},
    var(--sp-header-rim);
  color: #fff;
  line-height: 1;
}
.sp-header-frame[data-membership='vip'] { --sp-header-action-count: 5; }
.sp-header-frame::before,
.sp-header-frame::after {
  content: '';
  position: absolute;
  z-index: 2;
  /* The wordmark's track owns the shine at every responsive width. */
  grid-column: 2 / 3;
  left: 50%;
  width: 40%;
  transform: translateX(-50%);
  height: 2px;
  background: linear-gradient(90deg, transparent, #008aff 35%, #d7faff 50%, #008aff 65%, transparent);
  filter: drop-shadow(0 0 3px #008dff);
  pointer-events: none;
}
.sp-header-frame::before { top: 1px; }
.sp-header-frame::after { bottom: 1px; }
.sp-header-left,
.sp-header-actions {
  display: grid;
  align-items: center;
  height: 100%;
  min-width: 0;
}
.sp-header-left {
  grid-column: 1;
  grid-row: 1;
  grid-template-columns: minmax(44px, .68fr) minmax(44px, 1.14fr) minmax(44px, 1.2fr);
  gap: 3%;
  padding-right: 4%;
}
.sp-header-actions {
  grid-column: 3;
  grid-row: 1;
  grid-template-columns: repeat(var(--sp-header-action-count), minmax(0, 1fr));
  padding-left: 2%;
  gap: clamp(1px, .3vw, 6px);
}
.sp-header-frame .sp-header-button {
  position: relative;
  display: grid;
  place-items: center;
  width: 100%;
  height: 100%;
  min-width: 0;
  min-height: 44px;
  margin: 0;
  padding: 0;
  appearance: none;
  border: 0;
  border-radius: 8px;
  background: transparent;
  cursor: pointer;
  touch-action: manipulation;
  -webkit-tap-highlight-color: transparent;
}
.sp-header-frame .sp-header-button:focus,
.sp-header-frame .sp-header-button:focus-visible { outline: none; box-shadow: none; }
.sp-header-frame .sp-header-button:focus-visible {
  background: radial-gradient(closest-side, rgba(54, 186, 255, .34), transparent 82%);
}
.sp-header-frame .sp-header-button:active { opacity: .76; }
.sp-header-nav-art,
.sp-header-brand-art,
.sp-header-nav-art--menu { aspect-ratio: 204 / 177; background-size: 1064.705882% 409.039548%; background-position: 7.876016% 52.285192%; }
.sp-header-nav-art--back { aspect-ratio: 398 / 223; background-size: 545.728643% 324.663677%; background-position: 31.454340% 53.892216%; }
.sp-header-nav-art--hub { aspect-ratio: 428 / 223; background-size: 507.476636% 324.663677%; background-position: 61.410550% 53.892216%; }
.sp-header-brand-art { aspect-ratio: 605 / 115; background-size: 359.008264% 629.565217%; background-position: 98.915124% 50.903120%; }
.sp-header-icon { display: block; pointer-events: none; user-select: none; background-repeat: no-repeat; }
.sp-header-nav-art { width: 100%; height: auto; background-image: url('${approvedHeaderAssets.navigation.webp}'); background-image: ${imageSet(approvedHeaderAssets.navigation)}; }
.sp-header-brand {
  position: relative;
  display: grid;
  grid-column: 2;
  grid-row: 1;
  place-items: center;
  height: 94%;
  padding: 0 10%;
  min-width: 0;
}
.sp-header-brand::before,
.sp-header-brand::after {
  content: '';
  position: absolute;
  top: 0;
  bottom: 0;
  width: clamp(4px, .65vw, 11px);
  border: 1px solid #a2a7aa;
  background: linear-gradient(90deg, #1e2326, #e6e9ea 35%, #737a7f 62%, #151a1d);
  pointer-events: none;
}
.sp-header-brand::before { left: 2%; transform: skewX(23deg); }
.sp-header-brand::after { right: 2%; transform: skewX(-23deg); }
.sp-header-brand-art { width: 100%; height: auto; background-image: url('${approvedHeaderAssets.navigation.webp}'); background-image: ${imageSet(approvedHeaderAssets.navigation)}; }
.sp-header-nav-art--menu { max-width: 160px; }
.sp-header-nav-art--back { max-width: 248px; }
.sp-header-nav-art--hub { max-width: 267px; }
.sp-header-brand-art { max-width: 700px; }
.sp-header-icon {
  width: min(100%, calc(var(--sp-header-surface-height) - 18px));
  max-width: 112px;
  aspect-ratio: 1;
  background-image: url('${approvedHeaderAssets.icons.webp}');
  background-image: ${imageSet(approvedHeaderAssets.icons)};
  /* Each 192px crop stays inside its 256px atlas cell, removing transparent
     padding without stretching the artwork or revealing a neighbor. */
  background-size: 266.666667% 266.666667%;
}
.sp-header-icon--wallet { background-position: 13.125% 10%; }
.sp-header-icon--vip { background-position: 88.125% 9.6875%; }
.sp-header-icon--messages { background-position: 10.3125% 90.625%; }
.sp-header-icon--alerts { background-position: 88.125% 90%; }
/* The owner's November 29 instruction replaces the old masked black rim.
   Only this live circle draws the new 1px chrome border; no baked ornament. */
.sp-header-frame .sp-header-avatar-slot {
  display: block;
  position: relative;
  width: min(90%, calc((var(--sp-header-surface-height) - 18px) * .9));
  max-width: 101px;
  height: auto;
  aspect-ratio: 1;
  box-sizing: border-box;
  overflow: hidden;
  border: 1px solid #c6cbd0;
  border-radius: 50%;
  background: #050708;
  pointer-events: none;
}
/* The photo's height comes from its width, never from a percentage of the
   circle. height: 100% of a circle sized by aspect-ratio resolves against
   different boxes per engine (WebKit drew 99x101 in a 99px circle), and at
   768px and below the site-wide responsive image reset in src/index.css
   (img:not(.sp-avatar):not(...), specificity 0,4,1) replaced it with
   height: auto and the photo's natural ratio (the 360x378 default avatar
   drew 34x35.6 in a 34px circle; a landscape photo left bars).
   aspect-ratio: 1 (not "auto 1") overrides the natural ratio. */
.sp-header-frame .sp-header-avatar {
  display: block;
  width: 100%;
  height: auto;
  aspect-ratio: 1;
  border: 0;
  border-radius: 50%;
  object-fit: cover;
  object-position: center;
  pointer-events: none;
}
.sp-header-frame .sp-header-badge {
  position: absolute;
  top: 12%;
  right: 0;
  display: grid;
  place-items: center;
  min-width: 18px;
  min-height: 18px;
  padding: 1px 4px;
  box-sizing: border-box;
  border: 1px solid #050505;
  border-radius: 999px;
  background: #d91136;
  color: #fff;
  font: 800 11px/1 system-ui, sans-serif;
}
@media (max-width: 599px) {
  .sp-header-frame {
    grid-template-columns: minmax(calc(var(--sp-header-action-count) * 24px + var(--sp-header-phone-room, 6px)), 100fr) minmax(0, var(--sp-header-brand-track, 63fr)) minmax(calc(var(--sp-header-action-count) * 24px + var(--sp-header-phone-room, 6px)), 100fr);
    border-radius: 14px;
    background-size: 240px 240px, auto;
  }
  .sp-header-left {
    grid-template-columns: minmax(24px, .68fr) minmax(24px, 1.14fr) minmax(24px, 1.2fr);
    padding-right: 2px;
    gap: 1px;
  }
  .sp-header-brand { padding: 0 7%; height: 72%; }
  .sp-header-brand::before { width: 3px; left: 2%; }
  .sp-header-brand::after { width: 3px; right: 2%; }
  .sp-header-actions { padding-left: 2px; gap: 1px; }
  /* Eight controls and the wordmark share the phone's single row. Keep
     44px vertical targets and at least 24px horizontal targets, rather
     than forcing the entire actions group below the navigation. */
  .sp-header-frame .sp-header-button { min-width: 24px; min-height: 44px; }
  .sp-header-frame .sp-header-badge { top: 0; right: 3px; }
}

/* The two owners share the frame geometry and the avatar's one chrome
   border. Only the World Hub allocates room for live action labels. */
.sp-header-frame[data-header-theme='chrome'] {
  --sp-header-surface-height: clamp(58px, 10.2vw, 168px);
}
.sp-header-frame[data-header-theme='cobalt'] {
  --sp-header-rim: linear-gradient(168deg, #257eff, #062570 17%, #398aff 39%, #002060 68%, #1864d8 89%, #489dff);
  --sp-header-brand-track: 76fr;
  --sp-header-icon-width: min(90%, clamp(30px, 5vw, 63px), calc(var(--sp-header-surface-height) - 32px));
  padding: 3px 1%;
  border-width: 4px;
  border-radius: 15px;
  box-shadow: inset 0 2px 9px #0009, 0 5px 24px #0008;
}
.sp-header-frame[data-header-theme='cobalt']::before,
.sp-header-frame[data-header-theme='cobalt']::after { display: none; }
[data-header-theme='cobalt'] .sp-header-brand::before,
[data-header-theme='cobalt'] .sp-header-brand::after {
  background: linear-gradient(transparent, #367dff 43%, #1b5cc8 57%, transparent);
  width: 2px;
}
/* A 605:115 wordmark must fit the 92px-tall max brand slot even at 4K. */
[data-header-theme='cobalt'] .sp-header-brand-art { max-width: 480px; }
[data-header-theme='cobalt'] .sp-header-left { grid-template-columns: .77fr 1fr 1fr; gap: 2%; padding: 0; }
[data-header-theme='cobalt'] .sp-header-actions { gap: 1px; padding-left: 0; }
[data-header-theme='cobalt'] .sp-header-button {
  box-sizing: border-box;
  align-content: center;
  gap: 3px;
}
[data-header-theme='cobalt'] .sp-header-button:focus-visible { outline: 2px solid #8adfff; outline-offset: -2px; }
@media (hover: hover) {
  [data-header-theme='cobalt'] .sp-header-button:hover { filter: brightness(1.25); background: #12366177; }
}
[data-header-theme='cobalt'] .sp-header-button:active { transform: scale(.96); }
[data-header-theme='cobalt'] .sp-header-icon,
[data-header-theme='cobalt'] .sp-header-avatar-slot,
[data-header-theme='cobalt'] .sp-header-nav-art--menu { width: var(--sp-header-icon-width); }
[data-header-theme='cobalt'] .sp-header-nav-art--back,
[data-header-theme='cobalt'] .sp-header-nav-art--hub { max-width: min(142px, calc((var(--sp-header-surface-height) - 14px) * 398 / 223)); }
.sp-header-caption,
.sp-header-short-name {
  font: 680 clamp(11px, 1.28vw, 16px)/1.15 -apple-system, BlinkMacSystemFont, Arial, sans-serif;
  color: #f4faff;
  text-shadow: 0 1px 3px #000;
  white-space: nowrap;
  pointer-events: none;
}
.sp-header-short-name { display: none; }
@media (max-width: 599px) {
  .sp-header-frame[data-header-theme='cobalt'] {
    --sp-header-brand-track: 8fr;
    --sp-header-phone-room: 26px;
    padding: 2px;
    border-width: 3px;
  }
  /* Owner (2026-12-21): hide the squeezed Smarter.Poker wordmark on mobile
     and raise Back/Hub to sit even with Menu and the right-side icons. */
  [data-header-theme='cobalt'] .sp-header-brand { display: none; }
  [data-header-theme='cobalt'] .sp-header-left { grid-template-columns: .7fr 1fr 1.075fr; gap: 2px; }
  [data-header-theme='cobalt'] .sp-header-actions { grid-template-columns: minmax(32px, 1fr) minmax(31px, 1.08fr) 1fr 1fr; }
  [data-header-theme='cobalt'] .sp-header-button { padding-bottom: 15px; }
  [data-header-theme='cobalt'] .sp-header-nav-art--back { max-width: min(100%, calc((var(--sp-header-surface-height) - 32px) * 398 / 223)); }
  [data-header-theme='cobalt'] .sp-header-nav-art--hub { max-width: min(100%, calc((var(--sp-header-surface-height) - 32px) * 428 / 223)); }
  /* The narrowest VIP Inbox is 26px. Linux system-ui made 99+ wider
     than its slot. Use the caption's compact type and keep all digits. */
  [data-header-theme='cobalt'] .sp-header-badge {
    right: 0;
    padding-inline: 1px;
    font: 700 10px/1 Arial, sans-serif;
    letter-spacing: -.04em;
  }
  .sp-header-caption, .sp-header-short-name {
    position: absolute;
    bottom: 4px;
    font-size: clamp(9.5px, 2.73vw, 12px);
    letter-spacing: -.03em;
  }
  .sp-header-frame[data-header-theme='cobalt'][data-membership='vip'] {
    --sp-header-brand-track: 8fr;
    --sp-header-phone-room: 18px;
  }
  [data-header-theme='cobalt'][data-membership='vip'] .sp-header-actions {
    --sp-header-icon-width: min(94%, 28px);
    grid-template-columns: minmax(24px, .78fr) minmax(31px, 1.17fr) minmax(24px, .76fr) minmax(26px, 1fr) minmax(29px, 1fr);
  }
  [data-membership='vip'] .sp-header-caption { font-size: clamp(9.5px, 2.51vw, 11px); }
  [data-membership='vip'] .approved-global-header__profile .sp-header-caption { display: none; }
  .sp-header-short-name { display: block; font-size: 10px; }
}

/* Lobby search on phones (owner, 2026-12-22): one compact control under Back
   and Hub. It takes the caption band those two buttons leave empty, so the
   header keeps its single-row height and every other control keeps its place.
   Wider screens keep the search row on the page itself. */
.sp-header-frame .sp-header-search { display: none; }
@media (max-width: 767px) {
  /* Specific enough to outrank the site-wide phone rule that makes every
     button 44px tall with 16px text (src/index.css). */
  .sp-header-frame[data-header-search='true'] .sp-header-left > button.sp-header-search {
    grid-column: 2 / 4;
    grid-row: 1;
    align-self: end;
    z-index: 1;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 5px;
    width: 100%;
    min-width: 0;
    height: 22px;
    min-height: 0;
    margin: 0;
    padding: 0 6px;
    box-sizing: border-box;
    appearance: none;
    border: 1px solid #4f9dff;
    border-radius: 999px;
    background: #04132a;
    color: #d9ecff;
    font: 680 12px/1 -apple-system, BlinkMacSystemFont, Arial, sans-serif;
    cursor: pointer;
    touch-action: manipulation;
    -webkit-tap-highlight-color: transparent;
  }
  .sp-header-frame .sp-header-search svg { flex: none; }
  .sp-header-frame .sp-header-search:focus-visible { outline: 2px solid #8adfff; outline-offset: -2px; }
  .sp-header-frame .sp-header-search:active { transform: scale(.97); }
  /* All four share the one row: name each cell so the grid never wraps. */
  [data-header-search='true'] .sp-header-left > :nth-child(1) { grid-area: 1 / 1; }
  [data-header-search='true'] .sp-header-left > :nth-child(2) { grid-area: 1 / 2; }
  [data-header-search='true'] .sp-header-left > :nth-child(3) { grid-area: 1 / 3; }
  [data-header-search='true'] .sp-header-left > .sp-header-button:not(:first-child) { padding-bottom: 24px; }
  [data-header-theme='cobalt'][data-header-search='true'] .sp-header-nav-art--back {
    max-width: min(100%, calc((var(--sp-header-surface-height) - 38px) * 398 / 223));
  }
  [data-header-theme='cobalt'][data-header-search='true'] .sp-header-nav-art--hub {
    max-width: min(100%, calc((var(--sp-header-surface-height) - 38px) * 428 / 223));
  }
}
`;
