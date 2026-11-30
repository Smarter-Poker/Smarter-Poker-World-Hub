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

export const approvedHeaderCss = `
.sp-header-frame {
  --sp-header-action-count: 4;
  position: relative;
  display: grid;
  grid-template-columns: 32% 36% 32%;
  align-items: center;
  width: 100%;
  height: clamp(76px, 10.2vw, 168px);
  padding: 6px 1.15%;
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
  left: 44.5%;
  width: 11%;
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
.sp-header-left { grid-template-columns: .68fr 1.14fr 1.2fr; gap: 3%; padding-right: 4%; }
.sp-header-actions { grid-template-columns: repeat(var(--sp-header-action-count), minmax(0, 1fr)); padding-left: 3%; gap: 3%; }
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
  width: 100%;
  max-width: 112px;
  aspect-ratio: 1;
  background-image: url('${approvedHeaderAssets.icons.webp}');
  background-image: ${imageSet(approvedHeaderAssets.icons)};
  background-size: 200% 200%;
}
.sp-header-icon--wallet { background-position: 0 0; }
.sp-header-icon--vip { background-position: 100% 0; }
.sp-header-icon--messages { background-position: 0 100%; }
.sp-header-icon--alerts { background-position: 100% 100%; }
/* The owner's November 29 instruction replaces the old masked black rim.
   Only this live circle draws the new 1px chrome border; no baked ornament. */
.sp-header-frame .sp-header-avatar-slot {
  display: block;
  position: relative;
  width: 74%;
  max-width: 82px;
  height: auto;
  aspect-ratio: 1;
  box-sizing: border-box;
  overflow: hidden;
  border: 1px solid #c6cbd0;
  border-radius: 50%;
  background: #050708;
  pointer-events: none;
}
.sp-header-frame .sp-header-avatar {
  display: block;
  width: 100%;
  height: 100%;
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
@media (max-width: 840px) {
  .sp-header-frame {
    height: 110px;
    grid-template-columns: 51% 49%;
    grid-template-rows: 48px 48px;
    padding: 4px 10px;
    border-radius: 16px;
  }
  .sp-header-left { grid-column: 1; grid-row: 1; grid-template-columns: 44px minmax(44px, 1fr) minmax(44px, 1fr); padding-right: 4%; gap: 3%; }
  .sp-header-brand { grid-column: 2; grid-row: 1; padding: 0 7%; }
  .sp-header-brand::before { width: 4px; left: 1%; }
  .sp-header-brand::after { width: 4px; right: 0; }
  .sp-header-nav-art--menu { max-width: 42px; }
  .sp-header-nav-art--back { max-width: 84px; }
  .sp-header-nav-art--hub { max-width: 90px; }
  .sp-header-brand-art { max-width: 230px; }
  .sp-header-actions {
    grid-column: 1 / -1;
    grid-row: 2;
    justify-self: center;
    width: min(100%, 350px);
    padding: 0;
    gap: 5%;
  }
  .sp-header-frame .sp-header-button { min-width: 44px; min-height: 44px; }
  .sp-header-icon { width: 48px; max-width: 100%; }
  .sp-header-frame .sp-header-avatar-slot { width: 37px; max-width: 76%; }
  .sp-header-frame .sp-header-badge { top: 0; right: 3px; }
}
`;
