import React from 'react';

/**
 * #SMARTERDESIGN for /hub/news (Dan, 2026-11-27): "POKER NEWS ... NEEDS THE
 * SAME #SMARTERDESIGN UPGRADE TO EVERY SINGLE PAGE, SUBPAGE, BUTTON AND
 * EVERYTHING ELSE, EXACTLY LIKE WE'VE DONE FOR EVERY OTHER WORLD HUB PAGE".
 *
 * Visual layer only, rendered after LiveWireStyles so it wins on equal terms.
 * The page keeps every state, handler, feed and route. The rules follow
 * docs/SMARTERDESIGN.md:
 *   - one continuous crisp vector metallic rim per surface (dual-layer
 *     padding-box / border-box gradients, zero stretched raster border-image),
 *     never a framed card inside a framed section;
 *   - crisp metallic controls that light cobalt when selected (tabs, source
 *     chips, sort, view toggle) with a 44px touch target;
 *   - white titles, silver supporting text, ice blue emphasis; red only for
 *     Breaking and errors; no yellow, gold, amber, purple or pink text;
 *   - condensed live type for titles and tabular figures for counts.
 * The `!important` flags here answer the `!important` flags in
 * LiveWireStyles; nothing else needs them.
 */
export default function NewsSmarterDesignStyles() {
    return (
        <style jsx global>{`
            .news-hub.live-wire.smarterdesign {
                --nsd-in-oklab: ;
                --nsd-ink: #040d18;
                --nsd-ink-fill: linear-gradient(#040d18, #040d18);
                --nsd-navy: linear-gradient(155deg var(--nsd-in-oklab), #182d43 0%, #0b1c2c 43%, #050e18 87%);
                --nsd-control: linear-gradient(180deg var(--nsd-in-oklab), #263f58, #112338 39%, #071420 77%, #12283c);
                --nsd-cobalt: linear-gradient(180deg var(--nsd-in-oklab), #1981ec, #0c55c0 26%, #07377e 76%, #125bba);
                --nsd-steel-rim: linear-gradient(
                    145deg var(--nsd-in-oklab),
                    #cfe4f4 0%,
                    #6b8ba4 18%,
                    #253c52 46%,
                    #88aec9 76%,
                    #d8ecfb 100%
                );
                --nsd-steel-rim-soft: linear-gradient(
                    145deg var(--nsd-in-oklab),
                    #a8c4da 0%,
                    #4c6b84 24%,
                    #1f354a 52%,
                    #6889a4 80%,
                    #bdd6ea 100%
                );
                --nsd-cobalt-rim: linear-gradient(
                    145deg var(--nsd-in-oklab),
                    #9ee3ff 0%,
                    #2c97ff 28%,
                    #0e5bc7 58%,
                    #74dfff 100%
                );
                --nsd-bevel: inset 0 1px 0 rgba(242, 247, 255, 0.22), inset 0 -1px 0 rgba(2, 8, 16, 0.72);
                --nsd-bevel-active: inset 0 1px 0 rgba(210, 240, 255, 0.42), inset 0 -1px 0 rgba(4, 24, 62, 0.72);
                --nsd-radius-panel: 10px;
                --nsd-radius-card: 8px;
                --nsd-radius-ctrl: 7px;
                --nsd-type: var(--font-rajdhani, 'Arial Narrow'), 'Arial Narrow', sans-serif;
                --wire-ice: #f2f7ff;
                --wire-muted: #bdd0e2;
                --wire-blue: #86daff;
                background:
                    radial-gradient(ellipse at 70% 0%, rgba(21, 59, 100, 0.34), transparent 46%),
                    #040d18;
                color: #f2f7ff;
            }
            @supports (background: linear-gradient(in oklab, white, black)) {
                .news-hub.live-wire.smarterdesign {
                    --nsd-in-oklab: in oklab;
                }
            }

            /* ---------- Image header: directly under the global header ----------
               Dan, 2026-11-27: "THE HEADER IMAGE NEEDS TO BE MOVED UP TO THE TOP OF
               THE PAGE, (JUST BELOW THE GLOBAL HEADER)". The global header's own
               clearance block already reserves its height; the page's old 60px
               "room for the fixed header" padding and the layout's top padding
               stacked a second gap on top of it. */
            .news-hub.live-wire.smarterdesign {
                /* 0, not env(safe-area-inset-top): the header's clearance
                   already includes the status-bar inset, so the env() pad
                   opened a second, inset-sized gap on iPhone installs. */
                padding-top: 0 !important;
            }
            .news-hub.live-wire.smarterdesign .layout {
                padding-top: 8px !important;
            }
            .news-hub.smarterdesign .news-image-header {
                margin: 0 0 12px;
                overflow: hidden !important;
                border: 2px solid transparent !important;
                border-image: none !important;
                border-radius: var(--nsd-radius-panel) !important;
                background:
                    radial-gradient(ellipse at 22% 110%, #153b64, transparent 63%) padding-box,
                    linear-gradient(115deg, #0c2035, #071322 58%, #040b14) padding-box,
                    var(--nsd-steel-rim) border-box !important;
                background-clip: padding-box, padding-box, border-box !important;
                box-shadow: var(--nsd-bevel), 0 8px 22px rgba(0, 0, 0, 0.42) !important;
            }
            .news-hub.smarterdesign .news-image-header .sd-header-help {
                --sd-help-border: 2px;
                --sd-help-rim: 2px;
            }
            .news-hub.smarterdesign dialog[class*="BankrollHelp"][class*="dialog"] {
                border: 2px solid transparent !important;
                border-image: none !important;
                border-radius: var(--nsd-radius-panel) !important;
                background:
                    var(--nsd-navy) padding-box,
                    var(--nsd-steel-rim) border-box !important;
                background-clip: padding-box, border-box !important;
                box-shadow: var(--nsd-bevel), 0 14px 36px rgba(0, 0, 0, 0.65) !important;
            }
            .news-hub.smarterdesign .sd-panel,
            .news-hub.smarterdesign [class*="SmarterSeoKit"][class*="frame"] {
                border: 2px solid transparent !important;
                border-image: none !important;
                border-radius: var(--nsd-radius-panel) !important;
                background:
                    var(--nsd-navy) padding-box,
                    var(--nsd-steel-rim) border-box !important;
                background-clip: padding-box, border-box !important;
                box-shadow: var(--nsd-bevel), 0 8px 22px rgba(0, 0, 0, 0.42) !important;
            }
            .news-hub.smarterdesign [class*="SmarterSeoKit"][class*="frameActive"] {
                border: 2px solid transparent !important;
                border-image: none !important;
                border-radius: var(--nsd-radius-panel) !important;
                background:
                    radial-gradient(115% 80% at 50% -15%, #1d4e89 0%, #0b2038 50%, #040d18 100%) padding-box,
                    var(--nsd-cobalt-rim) border-box !important;
                background-clip: padding-box, border-box !important;
                box-shadow: var(--nsd-bevel-active), 0 8px 24px rgba(0, 0, 0, 0.48) !important;
            }
            .news-hub.smarterdesign .sd-button,
            .news-hub.smarterdesign [class*="SmarterSeoKit"][class*="ctaSecondary"] {
                border: 1.5px solid transparent !important;
                border-image: none !important;
                border-radius: var(--nsd-radius-ctrl) !important;
                background:
                    var(--nsd-control) padding-box,
                    var(--nsd-steel-rim-soft) border-box !important;
                background-clip: padding-box, border-box !important;
                box-shadow: var(--nsd-bevel) !important;
            }
            .news-hub.smarterdesign .sd-button.sd-primary,
            .news-hub.smarterdesign .sd-button.active,
            .news-hub.smarterdesign [class*="SmarterSeoKit"][class*="ctaPrimary"] {
                border: 1.5px solid transparent !important;
                border-image: none !important;
                border-radius: var(--nsd-radius-ctrl) !important;
                background:
                    var(--nsd-cobalt) padding-box,
                    var(--nsd-cobalt-rim) border-box !important;
                background-clip: padding-box, border-box !important;
                box-shadow: var(--nsd-bevel-active), 0 0 12px rgba(25, 129, 236, 0.32) !important;
            }
            /* HubPageSummary renders .sd-conv-cta directly after PageTransition on /hub/news */
            body:has(.news-hub.smarterdesign) section.sd-conv-cta[class*="SmarterSeoKit"][class*="frame"] {
                border: 2px solid transparent !important;
                border-image: none !important;
                border-radius: 10px !important;
                background:
                    radial-gradient(115% 80% at 50% -15%, #1d4e89 0%, #0b2038 50%, #040d18 100%) padding-box,
                    linear-gradient(145deg, #9ee3ff 0%, #2c97ff 28%, #0e5bc7 58%, #74dfff 100%) border-box !important;
                background-clip: padding-box, border-box !important;
                box-shadow: inset 0 1px 0 rgba(210, 240, 255, 0.42), inset 0 -1px 0 rgba(4, 24, 62, 0.72), 0 8px 24px rgba(0, 0, 0, 0.48) !important;
            }
            body:has(.news-hub.smarterdesign) section.sd-conv-cta [class*="SmarterSeoKit"][class*="ctaPrimary"] {
                border: 1.5px solid transparent !important;
                border-image: none !important;
                border-radius: 7px !important;
                background:
                    linear-gradient(180deg, #1981ec, #0c55c0 26%, #07377e 76%, #125bba) padding-box,
                    linear-gradient(145deg, #9ee3ff 0%, #2c97ff 28%, #0e5bc7 58%, #74dfff 100%) border-box !important;
                background-clip: padding-box, border-box !important;
                box-shadow: inset 0 1px 0 rgba(210, 240, 255, 0.42), inset 0 -1px 0 rgba(4, 24, 62, 0.72), 0 0 12px rgba(25, 129, 236, 0.32) !important;
            }
            body:has(.news-hub.smarterdesign) section.sd-conv-cta [class*="SmarterSeoKit"][class*="ctaSecondary"] {
                border: 1.5px solid transparent !important;
                border-image: none !important;
                border-radius: 7px !important;
                background:
                    linear-gradient(180deg, #263f58, #112338 39%, #071420 77%, #12283c) padding-box,
                    linear-gradient(145deg, #a8c4da 0%, #4c6b84 24%, #1f354a 52%, #6889a4 80%, #bdd6ea 100%) border-box !important;
                background-clip: padding-box, border-box !important;
                box-shadow: inset 0 1px 0 rgba(242, 247, 255, 0.22), inset 0 -1px 0 rgba(2, 8, 16, 0.72) !important;
            }
            .news-hub.smarterdesign .news-desk-kicker {
                display: flex;
                flex-wrap: wrap;
                align-items: center;
                column-gap: 5px;
                row-gap: 1px;
                white-space: normal;
                margin: 0;
                color: #bdd0e2;
                font: 700 clamp(0.74rem, 1.1vw, 0.88rem)/1.25 var(--nsd-type);
                letter-spacing: 0.03em;
                text-transform: none;
                font-variant-numeric: tabular-nums;
            }
            /* Each kicker segment stays whole; the line breaks between them,
               so "Updated Just Now" never runs under the help button. */
            .news-hub.smarterdesign .news-desk-kicker > span {
                white-space: nowrap;
            }
            /* ---------- Lazy feed anchor and sidebar dock ---------- */
            .news-hub.smarterdesign .news-reels-preview-anchor {
                display: block;
                height: 0;
            }
            .news-hub.smarterdesign .sidebar-dock {
                display: flex;
                flex-direction: column;
                gap: 16px;
            }
            @media (min-width: 1001px) {
                /* overflow-x: hidden on the page makes it a scroll container,
                   and a sticky element inside one never sticks to the window.
                   clip hides the same overflow without that side effect. A
                   browser without clip drops this rule and keeps hidden. */
                .news-hub.smarterdesign {
                    overflow-x: clip !important;
                    overflow-y: visible !important;
                }
                /* The global header is about 10.2vw tall at every width. */
                .news-hub.smarterdesign .sidebar-dock {
                    position: sticky;
                    top: calc(10.25vw + 12px);
                    max-height: calc(100vh - 10.25vw - 24px);
                    overflow-y: auto;
                    overscroll-behavior: contain;
                    scrollbar-width: thin;
                }
            }
            @media (max-width: 1000px) {
                .news-hub.smarterdesign .sidebar-dock {
                    display: contents;
                }
            }
            .news-hub.smarterdesign .mspt-more {
                display: flex;
                align-items: center;
                justify-content: center;
                width: 100%;
                min-height: 44px;
                margin: 8px 0 4px;
            }
            /* ---------- Shared chrome controls ---------- */
            .news-hub.smarterdesign :is(
                .section-tab,
                .source-chip,
                .view-toggle button,
                .feed-status-alert button,
                .feed-filter-chip button,
                .no-results button,
                .see-all-btn,
                .view-all,
                .event-register,
                .location-enable,
                .reels-empty-state button,
                .news-reels-console__text-action,
                .share-buttons button,
                .newsletter button
            ) {
                box-sizing: border-box;
                min-height: 44px;
                border: 1.5px solid transparent !important;
                border-image: none !important;
                border-radius: var(--nsd-radius-ctrl) !important;
                background:
                    var(--nsd-control) padding-box,
                    var(--nsd-steel-rim-soft) border-box !important;
                background-clip: padding-box, border-box !important;
                color: #f2f7ff !important;
                font-family: var(--nsd-type) !important;
                font-weight: 700 !important;
                letter-spacing: 0.02em;
                text-transform: none !important;
                box-shadow: var(--nsd-bevel) !important;
                cursor: pointer;
                touch-action: manipulation;
            }
            .news-hub.smarterdesign :is(
                .section-tab.active,
                .section-tab[aria-selected="true"],
                .source-chip.active,
                .view-toggle button.active,
                .event-register,
                .feed-status-alert button
            ) {
                border: 1.5px solid transparent !important;
                border-image: none !important;
                background:
                    var(--nsd-cobalt) padding-box,
                    var(--nsd-cobalt-rim) border-box !important;
                background-clip: padding-box, border-box !important;
                color: #fff !important;
                box-shadow: var(--nsd-bevel-active), 0 0 12px rgba(25, 129, 236, 0.32) !important;
            }
            .news-hub.smarterdesign :is(
                .section-tab,
                .source-chip,
                .story-sort-toggle button,
                .view-toggle button,
                .no-results button,
                .event-register,
                .share-buttons button
            ):active {
                filter: brightness(0.89);
            }
            .news-hub.smarterdesign :is(button, a, input, [role="button"], [role="tab"]):focus-visible {
                outline: 2px solid #9ee3ff !important;
                outline-offset: 2px;
            }

            /* ---------- Section tabs ---------- */
            .news-hub.smarterdesign .section-tabs {
                display: grid;
                grid-template-columns: repeat(5, minmax(0, 1fr));
                gap: 6px;
                margin: 0 0 12px;
                padding: 0;
                border: 0 !important;
                background: transparent !important;
                box-shadow: none !important;
            }
            .news-hub.smarterdesign .section-tab {
                display: inline-flex;
                align-items: center;
                justify-content: center;
                gap: 5px;
                min-width: 0;
                padding: 4px 6px !important;
                font-size: clamp(0.82rem, 2.6vw, 1.02rem) !important;
                line-height: 1.1;
                text-align: center;
                white-space: normal;
                overflow-wrap: anywhere;
            }
            .news-hub.smarterdesign .section-tab svg {
                flex: none;
                color: #86daff;
            }
            .news-hub.smarterdesign .section-tab.active svg {
                color: #fff;
            }

            /* ---------- Breaking ticker ---------- */
            .news-hub.smarterdesign .breaking-ticker {
                min-height: 44px;
                margin: 0 0 12px;
                overflow: hidden !important;
                border: 1.5px solid transparent !important;
                border-image: none !important;
                border-radius: var(--nsd-radius-card) !important;
                background:
                    var(--nsd-navy) padding-box,
                    var(--nsd-steel-rim-soft) border-box !important;
                background-clip: padding-box, border-box !important;
                box-shadow: var(--nsd-bevel) !important;
                color: #f2f7ff;
            }
            .news-hub.smarterdesign .breaking-badge {
                border-radius: 0;
                background: #c4222f;
                color: #fff;
                font-family: var(--nsd-type);
                font-weight: 700;
                letter-spacing: 0.04em;
            }

            /* ---------- Source chips ---------- */
            .news-hub.smarterdesign .source-filters {
                gap: 6px;
                margin: 0 0 12px;
                padding: 0 0 2px;
                border: 0 !important;
                background: transparent !important;
                box-shadow: none !important;
            }
            .news-hub.smarterdesign .source-chip {
                display: inline-flex;
                align-items: center;
                gap: 7px;
                flex: none;
                padding: 4px 13px !important;
                font-size: 0.95rem !important;
            }
            .news-hub.smarterdesign .source-chip .chip-dot {
                width: 7px;
                height: 7px;
                border-radius: 50%;
                background: #86daff !important;
                box-shadow: 0 0 6px rgba(134, 218, 255, 0.7);
            }
            .news-hub.smarterdesign .source-chip.active .chip-dot {
                background: #fff !important;
            }
            .news-hub.smarterdesign .source-chip .chip-count {
                min-width: 1.4em;
                padding: 1px 6px;
                border-radius: 9px;
                background: rgba(4, 13, 24, 0.7);
                color: #bdd0e2;
                font: 700 0.78rem/1.3 var(--font-inter, Inter), sans-serif;
                font-variant-numeric: tabular-nums;
                text-align: center;
            }
            .news-hub.smarterdesign .source-chip.active .chip-count {
                color: #fff;
            }

            /* ---------- Search and view ---------- */
            .news-hub.smarterdesign .search-view-row {
                gap: 8px;
                margin: 0 0 12px;
                padding: 0 !important;
                border: 0 !important;
                background: transparent !important;
                box-shadow: none !important;
            }
            .news-hub.smarterdesign .news-search-input {
                box-sizing: border-box;
                min-height: 44px;
                border: 1.5px solid transparent !important;
                border-image: none !important;
                border-radius: var(--nsd-radius-card) !important;
                background:
                    var(--nsd-ink-fill) padding-box,
                    var(--nsd-steel-rim-soft) border-box !important;
                background-clip: padding-box, border-box !important;
                color: #f2f7ff !important;
                font: 500 1rem/1.2 var(--font-inter, Inter), sans-serif !important;
                box-shadow: var(--nsd-bevel) !important;
            }
            .news-hub.smarterdesign .news-search-input::placeholder {
                color: #9fb4c8;
                opacity: 1;
                font-family: var(--font-inter, Inter), sans-serif;
                letter-spacing: 0;
            }
            .news-hub.smarterdesign .search-leading-icon,
            .news-hub.smarterdesign .search-clear-button {
                color: #86daff !important;
            }
            .news-hub.smarterdesign .search-clear-button {
                min-width: 44px;
                min-height: 44px;
            }
            .news-hub.smarterdesign .search-dropdown {
                overflow: hidden;
                border: 1.5px solid transparent !important;
                border-image: none !important;
                border-radius: var(--nsd-radius-card) !important;
                background:
                    var(--nsd-navy) padding-box,
                    var(--nsd-steel-rim-soft) border-box !important;
                background-clip: padding-box, border-box !important;
                box-shadow: var(--nsd-bevel), 0 10px 26px rgba(0, 0, 0, 0.52) !important;
            }
            .news-hub.smarterdesign .search-suggestion {
                min-height: 44px;
                color: #f2f7ff;
            }
            .news-hub.smarterdesign .search-suggestion.active,
            .news-hub.smarterdesign .search-suggestion:focus-visible {
                background: rgba(25, 129, 236, 0.28) !important;
            }
            .news-hub.smarterdesign .suggestion-source {
                color: #86daff !important;
                font-family: var(--nsd-type);
                font-weight: 700;
            }
            .news-hub.smarterdesign .view-toggle {
                gap: 6px;
                padding: 0 !important;
                border: 0 !important;
                background: transparent !important;
            }
            .news-hub.smarterdesign .view-toggle button {
                display: grid;
                place-items: center;
                width: 44px;
                min-width: 44px;
                height: 44px;
                padding: 0 !important;
            }
            .news-hub.smarterdesign .bookmark-counter {
                color: #86daff;
                font: 700 0.9rem/1 var(--nsd-type);
                font-variant-numeric: tabular-nums;
            }

            /* ---------- Story signal and sort ---------- */
            .news-hub.smarterdesign .story-signal-bar {
                gap: 8px;
                margin: 0 0 12px;
                padding: 6px 6px 6px 12px !important;
                border: 2px solid transparent !important;
                border-image: none !important;
                border-radius: var(--nsd-radius-panel) !important;
                background:
                    var(--nsd-navy) padding-box,
                    var(--nsd-steel-rim) border-box !important;
                background-clip: padding-box, border-box !important;
                box-shadow: var(--nsd-bevel), 0 8px 22px rgba(0, 0, 0, 0.42) !important;
            }
            .news-hub.smarterdesign .story-signal-readout {
                gap: 7px;
                color: #bdd0e2;
                font: 700 0.86rem/1.2 var(--nsd-type);
                letter-spacing: 0.03em;
                text-transform: none;
                white-space: nowrap;
            }
            .news-hub.smarterdesign .story-signal-readout strong {
                color: #fff;
                font: 700 1.25rem/1 var(--nsd-type);
                font-variant-numeric: tabular-nums;
            }
            .news-hub.smarterdesign .story-signal-pulse {
                background: #86daff;
                box-shadow: 0 0 8px rgba(134, 218, 255, 0.8);
            }
            .news-hub.smarterdesign .story-signal-copy {
                color: #9fb4c8;
                font-family: var(--font-inter, Inter), sans-serif;
                font-weight: 500;
                text-transform: none;
            }
            .news-hub.smarterdesign .story-sort-toggle {
                gap: 6px;
                border: 0 !important;
                background: transparent !important;
            }
            /* Recessed inner controls so the Story Signal bar never double-frames */
            .news-hub.smarterdesign .story-sort-toggle button {
                box-sizing: border-box;
                display: inline-flex;
                align-items: center;
                justify-content: center;
                gap: 5px;
                min-height: 44px;
                padding: 4px 14px !important;
                border: 1px solid rgba(134, 218, 255, 0.24) !important;
                border-image: none !important;
                border-radius: 6px !important;
                background: rgba(4, 13, 24, 0.65) !important;
                color: #f2f7ff !important;
                font-family: var(--nsd-type) !important;
                font-weight: 700 !important;
                font-size: 1rem !important;
                letter-spacing: 0.02em;
                text-transform: none !important;
                box-shadow: inset 0 1px 0 rgba(242, 247, 255, 0.08) !important;
                cursor: pointer;
                touch-action: manipulation;
                white-space: nowrap;
            }
            .news-hub.smarterdesign .story-sort-toggle button.active {
                border: 1px solid rgba(134, 218, 255, 0.58) !important;
                border-image: none !important;
                background: var(--nsd-cobalt) !important;
                color: #fff !important;
                box-shadow: var(--nsd-bevel-active), 0 0 10px rgba(25, 129, 236, 0.28) !important;
            }

            /* ---------- Status, notices, stats ---------- */
            .news-hub.smarterdesign .feed-status-alert,
            .news-hub.smarterdesign .feed-filter-chip,
            .news-hub.smarterdesign .bookmark-notice,
            .news-hub.smarterdesign .reading-stats-bar {
                border: 1.5px solid transparent !important;
                border-image: none !important;
                border-radius: var(--nsd-radius-card) !important;
                background:
                    var(--nsd-navy) padding-box,
                    var(--nsd-steel-rim-soft) border-box !important;
                background-clip: padding-box, border-box !important;
                box-shadow: var(--nsd-bevel) !important;
                color: #f2f7ff;
            }
            .news-hub.smarterdesign .feed-status-alert strong {
                color: #ff8a93;
            }
            .news-hub.smarterdesign .feed-status-alert span,
            .news-hub.smarterdesign .bookmark-notice {
                color: #bdd0e2;
            }
            .news-hub.smarterdesign .feed-filter-chip {
                display: inline-flex;
                align-items: center;
                gap: 8px;
                padding: 3px 3px 3px 12px;
                color: #86daff;
                font: 700 0.9rem/1.2 var(--nsd-type);
            }
            .news-hub.smarterdesign .feed-filter-chip button {
                padding: 2px 12px;
            }
            .news-hub.smarterdesign .reading-stats-bar {
                display: flex;
                flex-wrap: wrap;
                justify-content: center;
                gap: 4px 14px;
                margin: 0 0 12px;
                padding: 8px 12px;
                color: #bdd0e2;
                font: 700 0.86rem/1.2 var(--nsd-type);
                font-variant-numeric: tabular-nums;
            }
            .news-hub.smarterdesign .reading-stats-bar span {
                border: 0 !important;
                background: transparent !important;
                color: #bdd0e2 !important;
            }

            /* ---------- Story grid: the cards carry the rims, the grid does not ---------- */
            .news-hub.smarterdesign .news-grid {
                gap: 10px;
                padding: 0 !important;
                border: 0 !important;
                background: transparent !important;
                box-shadow: none !important;
            }
            .news-hub.smarterdesign .news-grid::before,
            .news-hub.smarterdesign .news-box::after,
            .news-hub.smarterdesign .widget::before,
            .news-hub.smarterdesign .reels-preview-section::before {
                display: none !important;
                content: none !important;
            }
            .news-hub.smarterdesign .news-box {
                overflow: hidden !important;
                border: 1.5px solid transparent !important;
                border-image: none !important;
                border-radius: var(--nsd-radius-card) !important;
                background:
                    var(--nsd-ink-fill) padding-box,
                    var(--nsd-steel-rim-soft) border-box !important;
                background-clip: padding-box, border-box !important;
                box-shadow: var(--nsd-bevel) !important;
            }
            .news-hub.smarterdesign .news-grid:not(.news-grid-list) > .news-card-wrap:first-child .news-box {
                border: 2px solid transparent !important;
                border-image: none !important;
                border-radius: var(--nsd-radius-panel) !important;
                background:
                    var(--nsd-navy) padding-box,
                    var(--nsd-steel-rim) border-box !important;
                background-clip: padding-box, border-box !important;
                box-shadow: var(--nsd-bevel), 0 8px 22px rgba(0, 0, 0, 0.42) !important;
            }
            .news-hub.smarterdesign .news-box .box-image,
            .news-hub.smarterdesign .news-box .box-image img {
                border-radius: 0 !important;
            }
            .news-hub.smarterdesign .news-box:hover {
                transform: none !important;
                filter: brightness(1.06);
            }
            .news-hub.smarterdesign .news-box .box-title {
                color: #f2f7ff !important;
                font-family: var(--nsd-type) !important;
                font-weight: 700 !important;
                letter-spacing: 0 !important;
                text-transform: none !important;
            }
            .news-hub.smarterdesign .news-box .box-excerpt {
                color: #bdd0e2 !important;
            }
            .news-hub.smarterdesign .news-box :is(.box-meta, .time, .views, .separator) {
                color: #9fb4c8 !important;
                font-variant-numeric: tabular-nums;
            }
            .news-hub.smarterdesign .news-box .source {
                color: #86daff !important;
                font-family: var(--nsd-type);
                font-weight: 700;
            }
            .news-hub.smarterdesign .news-box .card-open {
                min-width: 44px;
                min-height: 44px;
            }
            .news-hub.smarterdesign :is(.read-indicator, .read-time-badge) {
                border: 1px solid rgba(134, 218, 255, 0.3) !important;
                border-radius: 4px !important;
                background: rgba(4, 13, 24, 0.86) !important;
                color: #86daff !important;
                font-family: var(--nsd-type);
                font-weight: 700;
            }
            .news-hub.smarterdesign .news-card-wrap.keyboard-focused .news-box,
            .news-hub.smarterdesign .news-list-item.keyboard-focused {
                outline: 2px solid #9ee3ff;
                outline-offset: 2px;
            }

            /* ---------- More stories list ---------- */
            .news-hub.smarterdesign .section-title,
            .news-hub.smarterdesign .more-stories-section > .section-title,
            .news-hub.smarterdesign .widget h4,
            .news-hub.smarterdesign .newsletter h4 {
                display: flex;
                align-items: center;
                gap: 8px;
                color: #f2f7ff !important;
                font: 700 clamp(1.05rem, 2.4vw, 1.4rem)/1.15 var(--nsd-type) !important;
                letter-spacing: 0.015em !important;
                text-transform: none !important;
            }
            .news-hub.smarterdesign :is(.section-title, .widget h4) svg {
                color: #86daff !important;
            }
            .news-hub.smarterdesign .section-desc {
                color: #bdd0e2;
            }
            .news-hub.smarterdesign .time-group-header {
                color: #86daff;
                font: 700 0.92rem/1.2 var(--nsd-type);
                letter-spacing: 0.03em;
                text-transform: none;
                border: 0;
            }
            .news-hub.smarterdesign .news-list {
                gap: 6px;
            }
            .news-hub.smarterdesign .news-list-item {
                border: 1.5px solid transparent !important;
                border-image: none !important;
                border-radius: var(--nsd-radius-card) !important;
                background:
                    var(--nsd-navy) padding-box,
                    var(--nsd-steel-rim-soft) border-box !important;
                background-clip: padding-box, border-box !important;
                box-shadow: var(--nsd-bevel) !important;
            }
            .news-hub.smarterdesign .news-list-item::before {
                display: none !important;
            }
            .news-hub.smarterdesign .news-list-item.read {
                opacity: 0.78;
            }
            .news-hub.smarterdesign .list-content h4,
            .news-hub.smarterdesign .list-title-btn {
                color: #f2f7ff !important;
                font-family: var(--nsd-type) !important;
                font-weight: 700 !important;
            }
            .news-hub.smarterdesign .list-meta {
                color: #9fb4c8 !important;
                font-variant-numeric: tabular-nums;
            }
            .news-hub.smarterdesign .category-pill {
                border-radius: 4px !important;
                background: rgba(134, 218, 255, 0.12) !important;
                color: #86daff !important;
            }
            .news-hub.smarterdesign .news-list-item .list-actions button {
                min-width: 44px;
                min-height: 44px;
                border: 0 !important;
                background: transparent !important;
                color: #bdd0e2 !important;
            }
            .news-hub.smarterdesign .new-badge {
                border-radius: 4px !important;
                background: #0c55c0 !important;
                color: #fff !important;
                font-family: var(--nsd-type);
            }
            .news-hub.smarterdesign .trending-badge {
                background: rgba(134, 218, 255, 0.18) !important;
                color: #86daff !important;
            }

            /* ---------- Sidebar widgets: one rim each, hairlines inside ---------- */
            .news-hub.smarterdesign .widget,
            .news-hub.smarterdesign .reels-preview-section {
                border: 2px solid transparent !important;
                border-image: none !important;
                border-radius: var(--nsd-radius-panel) !important;
                background:
                    var(--nsd-navy) padding-box,
                    var(--nsd-steel-rim) border-box !important;
                background-clip: padding-box, border-box !important;
                box-shadow: var(--nsd-bevel), 0 8px 22px rgba(0, 0, 0, 0.42) !important;
            }
            .news-hub.smarterdesign :is(.mspt-list, .trending-list, .leaderboard, .events-list, .history-list) li {
                border-bottom: 1px solid rgba(134, 218, 255, 0.14) !important;
            }
            .news-hub.smarterdesign .trending-list .rank {
                color: #86daff !important;
                font-family: var(--nsd-type) !important;
                font-weight: 700;
                font-variant-numeric: tabular-nums;
            }
            .news-hub.smarterdesign :is(.widget-source, .mspt-time, .event-meta, .location-note, .widget-empty) {
                color: #9fb4c8 !important;
            }
            .news-hub.smarterdesign :is(.mspt-prize, .guarantee, .buy-in, .points) {
                color: #86daff !important;
                font-variant-numeric: tabular-nums;
            }
            .news-hub.smarterdesign .newsletter input {
                min-height: 44px;
                border: 1.5px solid transparent !important;
                border-image: none !important;
                border-radius: var(--nsd-radius-card) !important;
                background:
                    var(--nsd-ink-fill) padding-box,
                    var(--nsd-steel-rim-soft) border-box !important;
                background-clip: padding-box, border-box !important;
                box-shadow: var(--nsd-bevel) !important;
                color: #f2f7ff !important;
            }

            /* ---------- Videos and events: the section is open, rows carry the rim ---------- */
            .news-hub.smarterdesign .videos-section,
            .news-hub.smarterdesign .events-section,
            .news-hub.smarterdesign .reels-section {
                border: 0 !important;
                background: transparent !important;
                box-shadow: none !important;
            }
            .news-hub.smarterdesign .video-card,
            .news-hub.smarterdesign .event-row {
                overflow: hidden !important;
                border: 1.5px solid transparent !important;
                border-image: none !important;
                border-radius: var(--nsd-radius-card) !important;
                background:
                    var(--nsd-navy) padding-box,
                    var(--nsd-steel-rim-soft) border-box !important;
                background-clip: padding-box, border-box !important;
                box-shadow: var(--nsd-bevel) !important;
            }
            .news-hub.smarterdesign .event-date {
                border: 1.5px solid transparent !important;
                border-image: none !important;
                border-radius: var(--nsd-radius-card) !important;
                background:
                    var(--nsd-ink-fill) padding-box,
                    var(--nsd-steel-rim-soft) border-box !important;
                background-clip: padding-box, border-box !important;
                box-shadow: var(--nsd-bevel) !important;
            }
            .news-hub.smarterdesign .event-date :is(.month, .day) {
                color: #f2f7ff !important;
                font-family: var(--nsd-type);
            }
            .news-hub.smarterdesign .event-date .month {
                color: #86daff !important;
            }
            .news-hub.smarterdesign .event-details :is(h3, h4, .name) {
                color: #f2f7ff !important;
                font-family: var(--nsd-type);
                font-weight: 700;
            }
            .news-hub.smarterdesign .event-register {
                display: inline-flex;
                align-items: center;
                justify-content: center;
                padding: 4px 14px !important;
            }

            /* ---------- Empty and loading ---------- */
            .news-hub.smarterdesign .no-results {
                color: #bdd0e2;
            }
            .news-hub.smarterdesign .no-results svg {
                color: #86daff;
            }
            .news-hub.smarterdesign .no-results p {
                color: #f2f7ff;
                font: 700 1.1rem/1.25 var(--nsd-type);
            }
            .news-hub.smarterdesign .no-results button {
                padding: 4px 18px;
            }
            .news-hub.smarterdesign .skeleton-card {
                border: 1.5px solid transparent;
                border-image: none;
                border-radius: var(--nsd-radius-card);
                background:
                    var(--nsd-ink-fill) padding-box,
                    var(--nsd-steel-rim-soft) border-box;
                background-clip: padding-box, border-box;
                box-shadow: var(--nsd-bevel);
            }

            /* ---------- Share dialog ---------- */
            .news-hub.smarterdesign .share-modal {
                border: 2px solid transparent !important;
                border-image: none !important;
                border-radius: var(--nsd-radius-panel) !important;
                background:
                    var(--nsd-navy) padding-box,
                    var(--nsd-steel-rim) border-box !important;
                background-clip: padding-box, border-box !important;
                box-shadow: var(--nsd-bevel), 0 12px 32px rgba(0, 0, 0, 0.62) !important;
            }
            .news-hub.smarterdesign .share-modal h3 {
                color: #f2f7ff;
                font: 700 1.35rem/1.15 var(--nsd-type);
            }
            .news-hub.smarterdesign .share-modal p {
                color: #bdd0e2;
            }
            .news-hub.smarterdesign .share-buttons {
                gap: 8px;
            }
            .news-hub.smarterdesign .share-buttons button {
                display: inline-flex;
                align-items: center;
                justify-content: center;
                gap: 8px;
                padding: 4px 12px;
            }
            .news-hub.smarterdesign .share-modal .close-modal,
            .news-hub.smarterdesign .news-reels-viewer__close {
                display: grid;
                place-items: center;
                width: 44px;
                min-width: 44px;
                height: 44px;
                padding: 0;
                border: 1.5px solid transparent !important;
                border-image: none !important;
                border-radius: var(--nsd-radius-ctrl) !important;
                background:
                    var(--nsd-control) padding-box,
                    var(--nsd-steel-rim-soft) border-box !important;
                background-clip: padding-box, border-box !important;
                box-shadow: var(--nsd-bevel) !important;
                color: #f2f7ff !important;
                font-size: 1.4rem;
                line-height: 1;
            }

            /* ---------- "N New Stories" key: fixed under the global header ---------- */
            .news-hub.smarterdesign .news-new-stories {
                position: fixed;
                top: calc(var(--sp-header-height, 58px) + 8px);
                left: 50%;
                z-index: 60;
                transform: translateX(-50%);
                min-height: 44px;
                padding: 6px 18px;
                border: 1.5px solid transparent !important;
                border-image: none !important;
                border-radius: var(--nsd-radius-ctrl) !important;
                background:
                    var(--nsd-cobalt) padding-box,
                    var(--nsd-cobalt-rim) border-box !important;
                background-clip: padding-box, border-box !important;
                color: #fff !important;
                font-size: 1rem;
                box-shadow: var(--nsd-bevel-active), 0 6px 16px rgba(0, 0, 0, 0.55) !important;
            }

            /* ---------- Scroll aids ---------- */
            .news-hub.smarterdesign .scroll-progress {
                background: linear-gradient(90deg, #1981ec, #86daff) !important;
            }
            .news-hub.smarterdesign .scroll-to-top-fab {
                width: 48px;
                height: 48px;
                border: 1.5px solid transparent !important;
                border-image: none !important;
                border-radius: var(--nsd-radius-ctrl) !important;
                background:
                    var(--nsd-cobalt) padding-box,
                    var(--nsd-cobalt-rim) border-box !important;
                background-clip: padding-box, border-box !important;
                color: #fff !important;
                box-shadow: var(--nsd-bevel-active), 0 4px 14px rgba(0, 0, 0, 0.6) !important;
            }

            @media (max-width: 520px) {
                .news-hub.smarterdesign .section-tabs {
                    gap: 4px;
                }
                .news-hub.smarterdesign .section-tab {
                    flex-direction: column;
                    gap: 2px;
                    padding: 3px 2px !important;
                    font-size: 0.8rem !important;
                }
                .news-hub.smarterdesign .story-signal-bar {
                    padding-left: 8px !important;
                }
                .news-hub.smarterdesign .story-signal-readout {
                    gap: 5px;
                    font-size: 0.8rem;
                }
                .news-hub.smarterdesign .story-sort-toggle button {
                    min-width: 0 !important;
                    padding: 4px 10px !important;
                    font-size: 0.92rem !important;
                }
                .news-hub.smarterdesign .story-signal-copy {
                    display: none;
                }
            }
        `}</style>
    );
}
