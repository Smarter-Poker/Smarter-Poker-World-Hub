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
export const approvedHeaderSurfaceHeight = 'clamp(58px, 10.2vw, 168px)';

export const approvedHeaderCss = `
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
  grid-template-columns: minmax(calc(var(--sp-header-action-count) * 44px + 16px), 100fr) minmax(0, 78fr) minmax(calc(var(--sp-header-action-count) * 44px + 16px), 100fr);
  grid-template-rows: minmax(44px, 1fr);
  align-items: center;
  width: 100%;
  height: var(--sp-header-surface-height);
  padding: 4px 1.15%;
  box-sizing: border-box;
  overflow: hidden;
  isolation: isolate;
  border: 3px solid transparent;
  border-radius: clamp(14px, 2vw, 30px);
  background: url('${approvedHeaderAssets.leather.webp}') center / 360px 360px padding-box,
    linear-gradient(180deg, #fff 0%, #8c9195 8%, #202427 18%, #dce0e3 32%, #3b4043 52%, #fff 82%, #6c7479 91%, #e0e4e7 100%) border-box;
  box-shadow: inset 0 0 0 1px #13181b, inset 0 0 0 3px #6a6e70, inset 0 0 0 4px #000;
  background-image: ${imageSet(approvedHeaderAssets.leather)},
    linear-gradient(180deg, #fff 0%, #8c9195 8%, #202427 18%, #dce0e3 32%, #3b4043 52%, #fff 82%, #6c7479 91%, #e0e4e7 100%);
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
    grid-template-columns: minmax(calc(var(--sp-header-action-count) * 24px + 6px), 100fr) minmax(0, 63fr) minmax(calc(var(--sp-header-action-count) * 24px + 6px), 100fr);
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
`;
