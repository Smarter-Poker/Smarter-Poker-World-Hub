# #SMARTERDESIGN

#SMARTERDESIGN is the Smarter.Poker interface used for the approved Club Arena console, Bankroll Manager, and Toke Tracker.

## Poker Near Me visual standard (December 26, 2026)

Use the [owner's three-screen Poker Near Me reference](../.agent/skills/smarterdesign/references/poker-near-me.webp) for #SMARTERDESIGN. Open it before styling and compare the rendered page at phone size. This direction supersedes earlier square panel and fixed nine-slice requirements for new interiors. Preserve locked navigation and the existing image header and help behavior.

- Give primary destinations large, sculpted 3D artwork with recognizable silhouettes, polished silver, cobalt reflections, directional light and contact shadows. Use crisp transparent cutouts. Keep text live. Avoid generic glyphs, clip art and flat tiles.
- Build depth with deep ink-navy surfaces, softly rounded steel edges, a white-blue top reflection and a shaded lower bevel. Ground the selected item with a concentrated pool of blue light and an accessible selected state.
- Follow the left screen for three-across image tiles and a cinematic feature card. Use the center screen for layered controls and the right screen for compact rows with a dimensional object, a bold label and a clear action. Preserve generous touch targets.
- Use bold white headings, silver secondary text and clear size contrast. Verify the visual hierarchy, crop, depth and legibility in the real page and its dialogs on mobile and desktop.

## Material and hierarchy

Use an ink-navy canvas, a single continuous steel edge, cobalt for the selected control, and an ice-blue highlight. The page title sits inside the product. Keep the existing app header, footer and navigation in their established positions. Give the product its own title and meaningful artwork where available. Reuse a badge once. Remove leaves, diagonal neon slashes, duplicate artwork, overlapping frames and old background images underneath rebuilt panels.

Use title case for interface labels. Preserve usernames, identifiers, real product names, units and conventional acronyms. Use strong bold type for titles, readable labels for controls, and tabular figures for balances and statistics. Align comparable amounts on the same edge. Give each metric its unit and keep its label beside it, including on narrow phones.

## Image headers

The Cashier header is the visual reference for every #SMARTERDESIGN page image header. Use the following composition inside one continuous steel rim.

- Place a bold, recognizable page icon on the left in a circular chrome frame. Reserve room for the full circle at phone widths.
- Set the page name beside the icon in bold, solid white or silver type. Keep lettering live and selectable, with a uniform fill through the middle of each letter. Keep any existing meaningful club name above the title.
- Transition the dark title area smoothly into a realistic scene on the right. Give each page its own icon, subject and composition. The vault belongs to Cashier. Carry the framing and typography across pages while choosing artwork that identifies each destination.
- Anchor a working question-mark button in the upper-right corner. Give it a page-specific accessible name, visible keyboard focus and at least a 44px touch target. It opens that page’s help, FAQs or tutorial. Keep both the title and the help control clear when the title wraps or the artwork crops.
- Never put Back To Dashboard, or any other return link, inside the image header. It sits directly above the header, left aligned. In World Hub pass it through `BankrollImageHeader`'s `back` prop, which renders the row above the frame.

### The image-header question mark (standard, Dan 2026-11-27)

Every image header uses the same painted chrome question mark as the Club Arena Cashier header, and never any other. That means no text "?", no CSS circle, no icon-font glyph and no per-page variant.

- **Asset.** World Hub: `SD_HEADER_HELP_ICON` (`src/components/smarterdesign/headerHelp.js`, `/images/smarterdesign/header-help.webp`, derived from the full-size `public/images/header-help-v4.png`). Club Arena: `PageHelp` (`images/header-help-v4.png`). Both are the same art.
- **Control.** Render it inside `.sd-header-help` from `styles/smarterdesign.css`: a 44px transparent touch target with the icon at 36px, a page-specific accessible name and a visible focus ring.
- **Position.** Tuck it into the upper-right corner as close to the edges as it can sit without touching the frame. Place the icon's top and right edges 3px clear of the painted rim's inner edge. The rim is the opaque chrome, not the border-image box: `chrome-readout.webp` paints 9 of its 21px slice, so at 8px the chrome is 3.5px wide. The offset is arithmetic, not eyeballed: painted rim, minus the header's CSS border, plus 3px, minus the 4px between the icon and its touch target. A header with a different rim declares `--sd-help-rim` and/or `--sd-help-border`. The VIP frame's 6px border is the worked example.
- **Frames that are not the steel rim.** A page that repaints the header frame sets the frame's numbers on the control rather than moving it by hand: `--sd-help-border` (the CSS border width) and `--sd-help-rim` (how much of it is painted). VIP: 6px border. Dealer Reference: the rim belongs to its panel. Training (`src/styles/worlds/training.css`, 2px brushed-chrome border): `--sd-help-border: 2px; --sd-help-rim: 2px`.
- **No page skins it.** The control's border, radius, background, shadow, outline, filter and transform are guarded as `!important` inside `@layer sd-header-help` in `styles/smarterdesign.css`. Layered important declarations beat every unlayered page rule whatever its specificity, so a page-wide button skin (Training's chrome layer, the store's square focus outline) can never box the icon again. Do not restyle the control from a page; change the frame numbers instead.
- **Clearance.** Reserve right padding on the header copy so a wrapped title never runs under the icon.

`__tests__/image-header-help-icon.law.test.mjs` refuses a different icon, a text "?", a hand-placed offset and a return link inside the header.

![Cashier reference showing the circular chip emblem, title, vault scene and help button](../.agent/skills/smarterdesign/references/cashier-header.webp)

The approved lettering treatment for new work is solid white or silver. Preserve the product’s locked global header and footer around the page image header.

## Color

Use white for primary text, silver for secondary text, and ice blue or cyan for emphasis, links and focus. Use signed amounts and red for losses and errors. No green on any screen, email, share picture or document (owner, 2026-12-31, "we don't use green anywhere either!"): gains and success are chrome white, or cobalt and ice blue where white already carries ordinary text. `__tests__/no-green-anywhere.law.test.mjs` reads every colour we write and holds the short list of exceptions: the $25 chip, the club suit of a four-colour deck, and felts a player picks. Use a text label or symbol alongside color when the distinction matters.

Never use yellow, gold, amber, purple, violet, lavender, pink or magenta text anywhere. Apply the rule to headings, values, links, badges, chart labels, legends, tooltips, input placeholders, disabled controls, print and export previews. Set the color at its source. Leave uploaded photographs and original records intact.

### Cross-repo palette (2026-11-28)

Club Arena defines the table palette as `--sd-ice` #86daff, `--sd-ice-strong` #74dfff, `--sd-silver` #bdd0e2, `--sd-silver-dim` #9fbacc, `--sd-white` #f4f8ff, `--sd-cobalt-top` #087cfa, `--sd-cobalt-mid` #0044ac, `--sd-cobalt-deep` #002b68, `--sd-green` and `--sd-red` #ff8a93 (its `docs/SMARTERDESIGN-TABLE-PALETTE.md`). World Hub declares the same names with the same values on `:root` in `styles/smarterdesign.css`, except `--sd-green`: World Hub draws it light cobalt (#5b9dff) under the no-green ruling, while Club Arena still holds #4dc660. One name differs in meaning: Club Arena's `--sd-ink` is body text (#f1f5fc); World Hub's scoped `--sd-ink` is the navy ground, so World Hub code uses `--sd-white-ink` for body text. Change a shared value in both repos in the same piece of work.

World Hub and Club Arena use the same custom-property names for the #SmarterDesign inks, so a colour is read by name in both repos instead of being copied as a literal. World Hub declares them in `styles/smarterdesign.css`: the new names on `:root`, and `--sd-ice`, `--sd-silver` and `--sd-text` in the `.smarterdesign` scope, where they already were.

| Token | Value | Job |
| --- | --- | --- |
| `--sd-ice` | `#86daff` | Emphasis, links, focus (scoped to `.smarterdesign`) |
| `--sd-ice-strong` | `#74dfff` | Live values, chevrons, timestamps, the strongest emphasis |
| `--sd-silver` | `#bdd0e2` | Secondary text (scoped to `.smarterdesign`) |
| `--sd-silver-dim` | `#9fbacc` | Labels, counts, meta |
| `--sd-white-ink` | `#f2f7ff` | Titles and values (the same ink as the scoped `--sd-text`) |
| `--sd-cobalt-1` to `--sd-cobalt-4` | `#1981ec`, `#0c55c0`, `#07377e`, `#125bba` | Stops of the selected/primary cobalt: `linear-gradient(180deg, var(--sd-cobalt-1), var(--sd-cobalt-2) 26%, var(--sd-cobalt-3) 76%, var(--sd-cobalt-4))`, inside `chrome-active-v2.webp` |
| `--sd-house-green` | `#5b9dff` | Real wins, gains and success only. The name is historical; the colour is light cobalt, never green |
| `--sd-error-red` | `#ff5b6e` | Error ink and real losses only |
| `--sd-error-rule` | `#f02849` | Error rule or border |

New work reads these names. Changing a value is a change to both repos, made in the same round. Poker Near Me is guarded at source by `scripts/ci/check-pnm-smarterdesign-css.mjs` (CHECK 30: no `text-transform: uppercase`, no colour literal in the 20-70 or 260-345 degree hue bands outside its reasoned exemptions, no new painted-chassis reference) and on rendered pages by `e2e/pnm-smarterdesign-render.spec.ts`.

## Controls and responsive layout

Use one frame per surface. Group related information with spacing, dividers and headings. Keep the primary action visible and subordinate secondary actions. Mark selection visually and expose it to assistive technology. Give buttons a visible keyboard focus, pressed and disabled state and a comfortable touch target. Use one simple view with authorized tools available in context.

Allow long lists, ledgers and dialogs to scroll vertically. Keep amounts and actions reachable above the actual footer. Let a long label wrap or move the entire value below its label. Keep avatars in a reserved column when identities are displayed. Make charts fit the viewport and give their numbers readable text equivalents. Respect reduced motion and keep live status quiet between meaningful updates.

Apply the treatment to every control and display in a workflow, including the working form, its close button, selected filters, chart annotations, readouts and empty states. Use a clear, labeled close control with a 44px touch target. Center adjustment dialogs in the viewport and keep fields and dismissal reachable with the keyboard and on small screens.

**Whole-card and image clickability.** Whenever a destination card, feature panel, or illustrated tile pairs artwork with a CTA button or link, clicking anywhere on the artwork or card surface must open that destination — never only the button. Keep the primary semantic link or button inside the card for keyboard and screen-reader navigation, guard nested interactive targets so navigation triggers once, and provide pointer cursor and hover feedback across the whole card.

**Subpages, popups, and Poker Arena table parity.** Carry the authentic nine-slice metallic chrome rims (`chrome-readout.webp`, `chrome-row.webp`, `chrome-active.webp`, `chrome-stat.webp`), cobalt active controls, and ink-navy surfaces through every subpage, bottom sheet, settings drawer, popup, tab, filter chip, and button, never leaving child routes or modals in flat legacy borders. Any poker table workspace (including Virtual Sandbox and Training tables) must render the authentic Club Arena / Poker Arena table skin, room background, 4-color Arena playing cards (`/hub/club-arena/cards/4color/*.webp`), Arena card backs, and Arena dealer button via `clubArenaTheme`.

**Crisp playing cards & zero global `crisp-edges` degradation.** Never apply `image-rendering: crisp-edges`, `pixelated`, or `-webkit-optimize-contrast` globally to `img`, `svg`, or playing card renderers because browsers switch to nearest-neighbor downscaling and shred high-resolution `360x504` cards. Always use smooth `image-rendering: auto`, `object-fit: contain`, crisp white card stock, and exact `5:7` card proportions. Interactive poker drill modals must open centered in the middle of the viewport (never pinned to the bottom) and render real 4-color playing cards rather than raw shorthand like `"You Hold AhKd"`.

**Zero approximation tilde (`~`) in UI copy.** Never render the tilde (`~`) character in player-facing UI text, metrics, odds, or EV totals anywhere (e.g. write `157.5 BB` or `35% By River`, never `~157.5 BB` or `~35%`). Guarded permanently in `copyPolicy.mjs` and `__tests__/no-tilde-in-ui-copy.law.test.mjs`.

In Bankroll Manager, open the dashboard on a normal entry. Show the launcher there and place Jarvis Insights at the bottom. Each destination has a Back To Dashboard control directly above its image header, never inside it. A header Add + opens the existing entry flow wherever the user can create records. Place contextual descriptions, FAQs and tutorials behind the upper-right question mark on the product header. Keep required field labels, form feedback and units visible.

Size each data table to the space inside its frame. For short statistics such as Position, Hands, VPIP and PFR, show the row label and every value together on first view. Let the content determine column widths, reduce unused cell padding and allow headings to wrap. For dense records on narrow screens, use a stacked layout that keeps each value paired with its heading. Preserve all fields, readable type, touch targets and the relationship between the row and its values. Reserve sideways scrolling for content whose meaning depends on a wider surface and genuinely cannot reflow.

Check populated tables inside their actual containers at phone, tablet and desktop widths. Confirm that the first and last columns, their labels and representative long values are visible together. Inspect the table’s own scroll area as well as the page. Apply this check to equivalent tables in alternate modes and linked subpages.

## Interior review on every design change

**Full click-through coverage.** Start at each real entry point in the assigned product. List every mode, tab, linked subpage, drill-down, evidence view, editor, popup, chart, filter, and expanded section it exposes. Follow each path until it reaches its final usable screen. Apply #SMARTERDESIGN to the contents, controls, data, empty states, and return path at every level. Track each destination against an observed interaction and visible result. For role-specific paths, check the authorized experience and record any remaining access or data gap.

Open each affected page, expanded panel and dialog through its normal controls. Review the inside of the workflow as carefully as its header. In a calendar form, group the event details together, give the reminder its own row, and place Save and Cancel together in a reachable footer. In analytics, give period controls, figures, chart, and breakdowns distinct spaces. In a reference tool such as Jarvis, keep the question, submit action, answer, and earlier questions identifiable.

Use a continuous steel rim around each intended surface. Separate information within the surface with headings, consistent gutters and alignment. Fit the frame to its contents. Reserve space for icons and actions, align comparable numbers and units, and let long names or values wrap without covering adjacent content. Use purpose-made, recognizable artwork at a size where its subject is clear. Replace weak, stretched or repeated imagery at the source.

Check the actual page at a narrow phone width and at desktop width. Open the dialog, enter a value, change a filter, expand a section and dismiss it using the available controls. Check applicable populated, empty, loading, error and disabled states. Inspect focus, scrolling, readable chart labels, complete frame edges and the last action above the footer. When an issue recurs in another affected view, fix the owning component or shared layout, then exercise both views. Finish with a review of the rendered interior and its working controls.

## Applying the style in World Hub

Use the source classes in `styles/smarterdesign.css` for mastheads, sections, metrics, tabs and actions. Product components own the layout of their data. The native layout and authentication, financial calculations, persistence, entitlements and navigation remain the source of truth.

Review the actual routes on narrow mobile and desktop. Exercise the normal controls and their visible results. Inspect loading, populated, empty, disabled and error states where supported. Check chart and portal text in the rendered page. Confirm the deployed revision and real signed-in page before reporting a release.
