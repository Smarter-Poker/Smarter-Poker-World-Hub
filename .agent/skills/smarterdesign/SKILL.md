---
name: smarterdesign
description: Apply the Smarter.Poker Poker Near Me 3D chrome and cobalt style to product pages, Bankroll Manager, Toke Tracker or Club Arena. Use when the user requests #SMARTERDESIGN, matching the approved Arena layouts, or checking UI consistency and text colors.
---

# #SMARTERDESIGN

## Poker Near Me visual standard (December 26, 2026)

Use the [owner's three-screen Poker Near Me reference](references/poker-near-me.webp) for #SMARTERDESIGN. Open it before styling and compare the rendered page at phone size. This direction supersedes earlier square panel and fixed nine-slice requirements for new interiors. Preserve locked navigation and the existing image header and help behavior.

- Give primary destinations large, sculpted 3D artwork with recognizable silhouettes, polished silver, cobalt reflections, directional light and contact shadows. Use crisp transparent cutouts. Keep text live. Avoid generic glyphs, clip art and flat tiles.
- Build depth with deep ink-navy surfaces, softly rounded steel edges, a white-blue top reflection and a shaded lower bevel. Ground the selected item with a concentrated pool of blue light and an accessible selected state.
- Follow the left screen for three-across image tiles and a cinematic feature card. Use the center screen for layered controls and the right screen for compact rows with a dimensional object, a bold label and a clear action. Preserve generous touch targets.
- Use bold white headings, silver secondary text and clear size contrast. Verify the visual hierarchy, crop, depth and legibility in the real page and its dialogs on mobile and desktop.

## Implementation

1. Locate each real entry point, nested tab, modal, chart and alternate state. Inspect the current approved Club Arena surface and its real header and footer. Preserve normal routes, authorized actions, data ownership and financial calculations.
2. Build the interior from its owning components. Use ink-navy surfaces, one continuous steel rim, cobalt selected controls, white titles and silver supporting text. Integrate one relevant product mark where it identifies the page. Remove duplicate imagery, legacy backplates, leaves, diagonal neon slashes and double frames.
3. Set text colors at the source. Use white, silver, ice blue and cyan. Draw no green anywhere: gains and success are chrome white or cobalt. Reserve red for actual losses and errors, with signs or explicit labels. Never use yellow, gold, amber, purple, violet, lavender, pink or magenta fonts anywhere, including badges, chart SVG text, legends, tooltips, disabled controls, empty states and exports.
4. Use title case for UI labels. Preserve identifiers, real names, acronyms and units. Use an explicit label for each amount, align comparable numbers and give avatars their own space. Let lists scroll and rows grow. Keep the footer clear of the last action.
5. Use the existing World Hub `styles/smarterdesign.css` components or the current product’s approved equivalents. Keep a single simple workflow with partitioned permissions. Preserve accessible focus, selection, reduced motion and pressed feedback. Reuse existing handlers and maintain truthful loading, success and error states.
6. Check the real page at phone and desktop widths. Open and close nested views, change a filter and verify its content, and check portaled UI and chart text. Use isolated fixtures for write paths. Follow the repository’s publication and signed-in verification procedure before claiming a live result.

7. Carry the design through every screen and interaction. Inspect every button and its states, chart, data display, dialog, and X/close affordance. Give close controls an accessible name and a 44px hit area. Center adjustment dialogs and verify focus, Escape, mobile scrolling and return navigation.
8. For Bankroll Manager and Toke Tracker, keep entry actions near the top and contextual help in the upper-right question mark. Keep the Bankroll launcher on Dashboard and Jarvis Insights at its foot. Subpages provide Back To Dashboard directly above the image header, never inside it (`BankrollImageHeader` `back` prop).

9. Model every page image header on [the Cashier reference](references/cashier-header.webp). Use one steel rim, a prominent page-specific icon in a circular chrome frame on the left, and a bold title beside it in solid white or silver with uniform letter fill. Blend the dark title surface into a realistic scene on the right. Choose a distinct icon and scene for every destination. The vault belongs to Cashier. Place an accessible working question mark in the upper right with a 44px target and page-specific help. It is always the one painted chrome "?" from the Cashier header (`SD_HEADER_HELP_ICON` inside `.sd-header-help`), never a text "?", CSS circle or other icon, with its top and right edges 3px clear of the painted chrome rim. See "The image-header question mark" in `docs/SMARTERDESIGN.md`. Check the title, circle, scene crop and help action on phone and desktop.

10. On every design review, open the actual interiors on phone and desktop. Give headings, filters, data, forms and footer actions visibly distinct spaces. Verify complete steel edges, readable labels and units, natural wrapping, visible focus and reachable close/submit actions. Inspect artwork at its rendered size and replace weak or repetitive imagery. Exercise each affected disclosure, dialog and chart option in its supported populated, empty, loading and error states. Correct defects at the owning source and verify equivalent uses of that component before closing the review.

11. Walk every branch in the assigned page or product. Inventory its modes, tabs, links, evidence views, chart and table controls, editors, dialogs, filters and role-specific destinations. Open each reachable child through the interface, complete its #SMARTERDESIGN treatment, and verify the result and return path. Record each checked destination and disclose missing access or data. Apply this requirement to future fixes and redesigns.

12. Fit tables to the space inside the frame. Keep every short metric visible with its row label, trim redundant column widths and padding, and wrap long headings. Reflow dense records into labeled rows on phones. Preserve every value, font legibility and keyboard and touch access. At phone, tablet and desktop widths, check the actual inner scroll container and both outermost columns with populated records. Review equivalent tables across modes and subpages.

13. Make the entire card and artwork clickable on destination cards. Whenever a card, tile, or hero banner pairs an image or illustration with a CTA button or link, clicking anywhere on the image or card surface must navigate to that destination, never only the button. Preserve the semantic link/button inside for keyboard and assistive-tech access, avoid nesting interactive controls inside `<a>`, and guard clicks on nested controls so navigation fires once.

14. Apply #SMARTERDESIGN to every subpage, popup, bottom sheet, modal, tab, filter chip, readout, and button, never stopping at the landing page. Replace flat hairline boxes and legacy buttons with the Poker Near Me luminous steel edges or compatible legacy metallic chrome rims (`chrome-readout.webp`, `chrome-row.webp`, `chrome-active.webp`, `chrome-stat.webp`), cobalt active bevels, and ink-navy surfaces. Any poker table surface (such as Virtual Sandbox or Training) must use the authentic Club Arena / Poker Arena table skin, room background, 4-color Arena playing cards (`/hub/club-arena/cards/4color/*.webp`), card backs, and dealer button via `clubArenaTheme` rather than generic overlays or low-res clip-art decks.

15. Keep playing cards razor-sharp and copy clean everywhere. Never set `image-rendering: crisp-edges`, `pixelated`, or `-webkit-optimize-contrast` on global `img` selectors or playing card components (always use `image-rendering: auto`, `object-fit: contain`, exact `5:7` aspect ratios, and clean `#ffffff` card faces). Never use the tilde (`~`) character in UI copy, numbers, or metrics anywhere in the app. Center active drill and decision dialogs in the viewport (`BottomSheet centered`) and render real 4-color Club Arena playing cards instead of raw text shorthand like "You Hold AhKd".

In World Hub, read `docs/SMARTERDESIGN.md` for the canonical design standard.
