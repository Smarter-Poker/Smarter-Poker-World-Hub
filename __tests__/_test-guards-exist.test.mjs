import { fileURLToPath } from 'node:url';
import './search-input-reset-and-ux-hardening.law.test.mjs';
import './wallet-realtime-and-balance-authority.law.test.mjs';
import './vip-money-integrity-deadlock-and-alert-hardening.law.test.mjs';
import './money-commerce-promo-iap-alert-suite.law.test.mjs';
import './kings-club-ad-offer-autopayout.law.test.mjs';
import './wave10-delivery-onetap-step2-hardening.law.test.mjs';
import './email-verify-code-route.test.mjs';
// 2026-12-20: Trivia play, answers, the review list and bracket reloads match their limits.
import './trivia-play-is-never-throttled.law.test.mjs';
import './refused-requests-explain-and-retry.law.test.mjs';
import './refused-requests-read-plainly-everywhere.law.test.mjs';
import './commander-league-display.test.mjs';
import './commander-league-player-hardening.test.mjs';
import './commander-leagues-ecosystem.test.mjs';
import './commander-leagues-phase6.test.mjs';
import './commander-leagues-phase7.test.mjs';
import './commander-leagues-hardening.law.test.mjs';
import './vercel-build-tests-isolated-from-prod-env.law.test.mjs';
// 2026-12-20: reels telemetry, uploads, table chat and the video status poll match their limits.
import './social-reels-table-request-caps.law.test.mjs';
import './trivia-beacon-cap-and-load-shift.law.test.mjs';
import './reels-seo.test.mjs';
import './messenger-reactions-shape.test.mjs';
import './messenger-friends-hardening.test.mjs';
import './club-arena-hud-training-games-stay-real.test.mjs';
import './pnm-event-and-room-schema.law.test.mjs';
import './pnm-intent-landing-pages.law.test.mjs';
import './training-header-seals-are-emblems.test.mjs';
import './training-counts-agree-with-their-number.test.mjs';
import './training-components-smarterdesign-palette.law.test.mjs';
// 2026-12-20: training answers, Leak Finder progress and Flashcards match their limits.
import './training-assistant-request-caps.law.test.mjs';
import './gto-trainer-retries-and-study-saves.law.test.mjs';
import './image-header-scene-is-sized-for-the-device.test.mjs';
import './video-library-breadcrumbs.test.mjs';
import './video-library-mobile-phase8-delivery.test.mjs';
import './video-library-mobile-phase8-integration.test.mjs';
import './video-library-owner-panel.test.mjs';
import './video-library-member-upload.test.mjs';
import './video-library-mobile-phase8-tracking.test.mjs';
import './video-library-learning-delivery.test.mjs';
import './video-library-pause-quiz.test.mjs';
import './video-library-players.test.mjs';
import './video-library-playlist-conflict.test.mjs';
import './video-library-personal-delivery.test.mjs';
import './video-library-queue-hook.test.mjs';
import './video-library-study-component.test.mjs';
import './video-library-queue.test.mjs';
import './video-library-study.test.mjs';
import './video-library-social-share.test.mjs';
import './video-library-channels.test.mjs';
import './video-library-channel-follow.test.mjs';
import './academy-w3-bundle-split.test.mjs';
import './video-library-phase5-delivery.test.mjs';
import './video-library-recent-searches.test.mjs';
import './video-library-live.test.mjs';
import './video-library-playback.test.mjs';
import './video-library-creator-chapters.test.mjs';
import './video-library-browse.test.mjs';
import './video-library-help-steps.test.mjs';
import './auth-network-deadline.test.mjs';
import './notification-feed-recovery.test.mjs';
import './union-leave-read-errors.test.mjs';
import './union-wallet-exact-cents-and-duplicate.test.mjs';
import './delete-account-closes-the-account.test.mjs';
import './poker-arena-is-always-first.law.test.mjs';
import './world-hub-cards-are-never-hidden.law.test.mjs';
import './every-hub-summary-call-names-its-page.law.test.mjs';
import './every-hub-summary-claim-is-true.law.test.mjs';
import './every-worldhub-alert-producer-has-a-resolver.law.test.mjs';
import './schema-faq-and-rich-results.test.mjs';
import './series-edge-cache-and-410.test.mjs';
import './watch-page-links-only-to-real-channels.test.mjs';
import './series-calendar-and-og.test.mjs';
import './llms-full-txt-standards.test.mjs';
import './indexing-webhook.test.mjs';
import './weekend-tournaments-landing.test.mjs';
import './aeo-direct-answers-and-paa.test.mjs';
import './aeo-wikidata-disambiguation.test.mjs';
import './aeo-comparative-matrix-tables.test.mjs';
import './aeo-segmented-sitemaps.test.mjs';
import './aeo-dynamic-og-cards.test.mjs';
import './aeo-ai-agent-api.test.mjs';
import './aeo-tool-schemas.test.mjs';
import './aeo-freerolls-hub.test.mjs';
import './world-hub-live-commander-freerolls.test.mjs';
import './world-hub-freerolls-phase5.test.mjs';
import './world-hub-freerolls-hardening.test.mjs';
import './freeroll-prizes-are-chips.test.mjs';
import './aeo-freerolls-calendar-og.test.mjs';
import './aeo-freerolls-global-wiring.test.mjs';
import './freeroll-schedule-is-canonical.test.mjs';
import './first-touch-attribution.test.mjs';
import './growth-reddit-referral.test.mjs';
import './founder-linkedin-is-linked.test.mjs';
import './public-venue-privacy.test.mjs';
// 2026-12-10 (WH-D1 route audit): the routes the first security review did not reach.
// Erasing your own account needs fresh proof on both erase routes, not a bearer token alone.
import './account-erasure-needs-fresh-proof.test.mjs';
// 2026-12-11 player protection: new-device sign-in notice, Sign Out Everywhere (verified caller only, rate-limited, audited), Where You're Signed In.
import './player-protection-sign-in-devices.test.mjs';
// The AI venue routes withhold an unverified home listing's address and phone; search text cannot extend a filter.
import './ai-venue-routes-withhold-unverified-listing-details.test.mjs';
// Support mail carries no caller markup; "account ids" placed in a filter are account ids.
import './support-mail-and-account-id-inputs-are-plain-values.test.mjs';
// Twelve more routes judge their shared secret in constant time.
import './route-secrets-are-judged-in-constant-time.test.mjs';
// 2026-12-11 (security wave 2): no server code falls back from the server key to the anon key; a missing key answers 503.
import './no-server-code-falls-back-to-the-anon-key.law.test.mjs';
// 2026-12-12 (security wave 3): enforced CSP promotion, Pages Router 404 CSP fix, COOP/CORP headers, SRI guard, safeRedirectPath, and pinned deps.
import './wave3-csp-headers-redirect-pins.law.test.mjs';
import './post-deploy-slo-check.test.mjs';
import './academy-w3-voice-timings-coverage.test.mjs';
import './pnm-listing-privacy-and-seo.test.mjs';
import './pnm-backend-hardening.law.test.mjs';
import './pnm-frontend-wiring-hardening.law.test.mjs';
import './pnm-game-taxonomy.law.test.mjs';
import './pnm-round3-runtime-and-tools.law.test.mjs';
import './pnm-round5-hardening.law.test.mjs';
import './pnm-forensic-hardening.law.test.mjs';
import './pnm-r6-complete-hardening.law.test.mjs';
import './pnm-phase2-every-page-hardening.law.test.mjs';
import './pnm-phase3-speed-search-ux-hardening.law.test.mjs';
import './pnm-phase4-forensic-hardening-and-ui.law.test.mjs';
import './pnm-phase5-complete-upgrades.law.test.mjs';
import './pnm-phase6-complete-upgrades.law.test.mjs';
import './pnm-phase7-forensic-hardening.law.test.mjs';
import './pnm-phase8-complete-platform.law.test.mjs';
import './pnm-phase9-complete-platform.law.test.mjs';
import './pnm-phase10-complete-platform.law.test.mjs';
import './pnm-phase11-complete-platform.law.test.mjs';
import './pnm-phase12-full-us-coverage.law.test.mjs';
import './pnm-phase13-complete-platform.law.test.mjs';
import './pnm-phase14-complete-platform.law.test.mjs';
import './pnm-phase15-us-coverage-all-details.law.test.mjs';
import './pnm-phase16-complete-platform.law.test.mjs';
import './pnm-phase17-forensic-hardening.law.test.mjs';
import './pnm-phase18-complete-platform.law.test.mjs';
import './pnm-phase19-deep-forensic-hardening.law.test.mjs';
import './us-poker-directory-completeness.test.mjs';
import './phase10-us-directory-batching-scrapers-completeness.test.mjs';
import './phase11-enrichment-propagation-and-calendar-details.test.mjs';
import './phase13-24h-audit-hardening.test.mjs';
import './pnm-borrowed-contact-guard.test.mjs';
import './aeo-deep-dive-optimizations.test.mjs';
import './aeo-phase3-features.test.mjs';
import './the-required-browser-gates-always-report.law.test.mjs';
import './aeo-video-library-schema.test.mjs';
import './llms-corpus-parity.law.test.mjs';
import './phase31-security-txt.test.mjs';
import './phases-27-34-aeo.test.mjs';
import './pages-routes-are-claimed-once.test.mjs';
import './phases-35-50-aeo.test.mjs';
import './pnm-commander-bridge-hardening.law.test.mjs';
import './pnm-commander-ecosystem-phase29.law.test.mjs';
import './pnm-phase30-forensic-hardening.law.test.mjs';
import './pnm-phase31-ecosystem-complete.law.test.mjs';
import './pnm-phase32-directory-highhands-homegames.law.test.mjs';
import './pnm-phase33-embeds-homegames-attribution-jsonld.law.test.mjs';
import './pnm-phase34-calendar-clock-claim-location.law.test.mjs';
import './pnm-phase35-forensic-hardening.law.test.mjs';
import './pnm-phase36-live-feeds-and-venue-hardening.law.test.mjs';
import './pnm-phase37-jackpots-offline-redirect-dst.law.test.mjs';
import './pnm-phase38-offline-register-seo-and-shared-ics.law.test.mjs';
import './pnm-phase39-forensic-audit-and-ui-polish.law.test.mjs';
/**
 * META-GUARD: __tests__/_test-guards-exist.test.mjs
 * ─────────────────────────────────────────────────────────────────────────
 * Asserts that all OTHER signup-related test files still exist on disk.
 * Closes the "delete the guard" meta failure mode caught by the chaos
 * drill: if signup-hardening.test.mjs is deleted, no other assertion can
 * fail because there's no assertion left to fire. THIS file fires that
 * assertion from a different file.
 *
 * Filename is `_test-guards-exist.test.mjs` (leading underscore) so it
 * sorts FIRST alphabetically — node --test runs files in lexical order.
 * If you delete this one, build-safety-gate.yml CHECK 8 catches it
 * (the workflow greps for `node --test __tests__` and fails if no test
 * files match).
 *
 * The full chain of self-protection:
 *   - Delete this file → build-safety-gate workflow misses an expected
 *     test invocation → CI fails
 *   - Delete signup-hardening.test.mjs → THIS file fails
 *   - Delete auth-routes-exist.test.mjs → THIS file fails AND
 *     next.config.js IIFE fails the build
 *   - Delete a critical auth file → next.config.js IIFE +
 *     auth-routes-exist + signup-hardening all fail
 *
 * No single deletion can hide a regression.
 */
import './club-arena-shell-cache.test.mjs';
import './club-arena-mint-chips-live-rate.test.mjs';
import './pa-sandbox-restored.test.mjs';
import './pa-saved-hands-and-review.test.mjs';
import './pa-review-workstation.test.mjs';
import './pa-sandbox-enhancements.test.mjs';
import './pa-forensic-api-hardening.law.test.mjs';
import './pa-forensic-review-auth.law.test.mjs';
import './pa-forensic-sandbox.law.test.mjs';
import './bankroll-forensic-hardening.law.test.mjs';
import './academy-w3-learner-ux.test.mjs';
import './academy-w4-forensic-hardening.law.test.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import assert from 'node:assert/strict';

// ─────────────────────────────────────────────────────────────────────────
// Club shop rules suite, executed HERE on purpose.
//
// CI invokes an explicit list of test files inside
// .github/workflows/build-safety-gate.yml (CHECK 8). Adding a file to that
// list requires a token with the GitHub `workflow` permission, which the
// automation PAT does not have. Importing the suite from a file CI ALREADY
// runs makes its 20 cases execute in CI regardless — node:test registers
// every test declared during module evaluation, including imported ones.
//
// If CHECK 16 is ever added to the workflow, this import becomes redundant
// (the cases would simply run twice) and can be dropped.
// See .agent/handoffs/2026-08-19-ci-check16-shop-rules.md
import '../tests/shop-item-rules.test.mjs';
import '../tests/unchecked-money-rpc.test.mjs';
import '../tests/club-ledger-rpc-envelope.test.mjs';
import '../tests/spin-500x-retired.test.mjs';
import '../tests/no-stray-club-arena-build.test.mjs';
import '../tests/one-build-command.test.mjs';
import '../tests/spin-reserve-fund-contract.test.mjs';
// The welcome package (30-day VIP + 500 diamonds) is earned by phone
// verification, never at birth (Dan, 2026-10-07). Executed here for the same
// workflow-permission reason as the suites above.
import './the-welcome-package-is-earned-by-phone-verification.law.test.mjs';
import './phone-verification-uptake.test.mjs';
// Cancellation's transactional storage cases belong to the same required CHECK 8 registry.
import './horses-tournament-intent-storage.test.mjs';
// API/server @vercel/nft static-page trace guard (incident 86bcafc1, 2026-11-26).
import './api-routes-never-trace-static-pages.law.test.mjs';
// Full-tree AST parse, duplicate-binding/export, local-import, route-collision & merge-tree guard (incident 86bcafc1, 2026-11-27).
import './module-parse-and-bindings.law.test.mjs';
// Extended Vercel deployability (vercel.json schema/crons + package-lock parity),
// shared-game-links middleware contract, and alias/dynamic-import/Next.js page hardening.
import './vercel-json-is-deployable.law.test.mjs';
import './shared-game-links.test.mjs';
import './vercel-build-hardening.law.test.mjs';
import './pg17-parallel-and-build-parity.law.test.mjs';
import './phase5-storage-cdn-and-endpoint-parity.test.mjs';
import './phase7-polling-and-cdn-egress.test.mjs';
import './phase8-root-cache-and-select-slim.test.mjs';
import './phase12-edge-cache-select-slim-polling.test.mjs';
import './phase15-egress-cdn-select-and-polling.test.mjs';
import './phase2-world-hub-css-media-and-query-hardening.law.test.mjs';

// ─────────────────────────────────────────────────────────────────────────
// The 48 guards CI had never run.
//
// Found 2026-09-04 (#1312): build-safety-gate CHECK 8 runs an explicit
// allowlist, and 52 of 177 files in this directory were named by no workflow,
// no npm script and no import. They passed by hand and were invisible to every
// pull request - the same shape as the healthcheck that pinged an
// unauthenticated endpoint and let 58 cron jobs 401 for a full day.
//
// FOUR WERE FAILING when finally run, and each was a real defect:
//   api-routes-exist             the resolver could not read `${expr}` inside a
//                                path segment, so two live handlers read as
//                                missing handlers.
//   training-surface-inventory   fed a .json file to @babel/parser and died.
//                                Broken since #1125 on 2026-08-31.
//   news-intelligence-phase-7    three assertions pinned pre-Title-Case copy.
//   club-arena-generation-budget its script was correctly deleted with #1274
//                                when Club Arena moved to its own origin. The
//                                guard was left behind. Deleted.
//
// Imported here rather than added to CHECK 8 because that list needs a token
// with the `workflow` permission, which the automation PAT does not have.
// node:test registers every case declared during module evaluation.
//
// TWO ARE DELIBERATELY NOT IMPORTED, and the meta-guard below allowlists
// them by name with the reason. Both run their own harness and call
// process.exit() on import, which would truncate this whole run.
import './api-routes-exist.test.mjs';
import './bankroll-header-actions-on-the-title-row.test.mjs';
import './bankroll-export-download.test.mjs';
import './bankroll-analytics-view.test.mjs';
import './bankroll-trend-axis.test.mjs';
import './toke-tracker-pages.test.mjs';
import './bankroll-live-suite.test.mjs';
// 2026-11-29: the signed-in production check of the push/fold training games.
import './training-pushfold-live-suite.test.mjs';
// 2026-11-30: a push/fold chart question draws the table its chart was solved
// for (size, equal stacks, the all-in seat, a pot with the all-in in it).
import './training-chart-table-view.test.mjs';
import './bankroll-write-live-suite.test.mjs';
import './bankroll-phone-speed.test.mjs';
import './bankroll-shell-wiring.test.mjs';
import './the-log-sheet-sits-above-the-global-header.law.test.mjs';
import './bankroll-first-load-reads-in-one-batch.law.test.mjs';
import './bankroll-leak-view-honesty.test.mjs';
import './bankroll-staking-math.test.mjs';
import './bankroll-toke-report.test.mjs';
import './bankroll-ledger-math.test.mjs';
import './bankroll-club-arena-sessions.test.mjs';
import './bankroll-club-arena-sessions-disappear.test.mjs';
import './bankroll-history-currency-backer.test.mjs';
import './bankroll-lib-w3.test.mjs';
import './bankroll-db-rpc-fallback.test.mjs';
import './bankroll-totals-sql-matches-ledger-math.test.mjs';
import './bankroll-receipts-are-read-kept-and-sent.test.mjs';
import './bankroll-one-number-everywhere.test.mjs';
import './bankroll-trip-math.test.mjs';
import './bankroll-tournament-schedule.test.mjs';
import './bankroll-reports-audit.test.mjs';
import './bankroll-local-dates.test.mjs';
import './bankroll-api-routes.test.mjs';
import './bankroll-w3-apireview.test.mjs';
import './bankroll-deleted-entry-frees-receipts.test.mjs';
import './bankroll-jarvis-session-insights.test.mjs';
import './toke-dealer-reference.test.mjs';
import './bankroll-mobile-upgrades.test.mjs';
import './bankroll-display-eur-everywhere.test.mjs';
import './bankroll-live-session.test.mjs';
import './bankroll-undo-delete.test.mjs';
import './bankroll-session-import.test.mjs';
import './bankroll-data-io.test.mjs';
import './bankroll-tax-packet.test.mjs';
import './bankroll-ledger-batch.test.mjs';
import './bankroll-stake-affordability.test.mjs';
import './club-stats-maintenance-runtime-budget.test.mjs';
// 2026-09-22: the same route schedules only its periodic steps. Runs the real
// handler through vm.SourceTextModule (CHECK 8 passes --experimental-vm-modules).
import './club-stats-maintenance-does-no-repair-work.law.test.mjs';
import './deployment-version-stamp.test.mjs';
import './events-calendar-ssr-fallback.test.mjs';
import './fallback-menu-safety.test.mjs';
import './settings-single-entry.test.mjs';
import './footer-follows-the-reader-not-a-rail.test.mjs';
import './footer-anchoring-rule-needs-anchoring.test.mjs';
import './the-shell-artwork-is-in-the-server-html.law.test.mjs';
import './global-header-approved.test.mjs';
import './global-header-profile-frame-law.test.mjs';
// 2026-09-04, the "Log Out does nothing" fix. Its sibling guard
// hamburger-never-regresses runs from `prebuild`, which fires on `npm run
// build` but NOT on the `npx next build` the push script uses - so these two
// went in here, where CHECK 8 reaches them on every pull request.
// signout-contract pins that handleLogout clears the BACKUP key too: clearing
// only the primary meant ensureAuthReady restored the session from the backup
// on the way to the redirect, and the user was signed back in by their own
// logout. query-params pins that a menu row's ?section= / ?tab= / ?source= is
// one its destination page actually accepts - the existing route guard strips
// the query before checking, so it only ever proved the file exists, and
// Delete Account had been sending a value Settings ignores.
import './hamburger-signout-contract.test.mjs';
import './menu-query-params-are-real.test.mjs';
import './next-google-font-loader-patch.test.mjs';
import './one-google-fonts-answer-per-build.law.test.mjs';
// 2026-10-05: update_page_preferences REPLACES the whole jsonb column, so every
// service that calls it must merge the caller's patch over the stored value,
// and a failed read or save must throw rather than look saved.
import './page-preferences-merge-before-save.test.mjs';
// Phase 10, 2026-10-06: the five fleet content metrics come from one database
// function, service_role only, whose feed denominator keeps horses in it; the
// analytics route and the Stats tab read that function and nothing else.
import './fleet-content-metrics.test.mjs';
// Phase 10 follow-up: the permanent repeated-grounded-post cleanup stays
// bounded to horse-authored fleet posts while preserving refusal ledgers.
import './repeated-grounded-post-cleanup.test.mjs';
import './horse-hand-reviews-panel.test.mjs';
import './horses-console-phase1.test.mjs';
import './horses-libs-review.test.mjs';
// Phase A, 2026-09-04: the horses run a deterministic engine, so no /horses
// source may offer them a language model. This one has to be reachable more
// than most: the control it removes has been named as "the thing to remove
// next" in three separate documents, which is the shape of a rule that keeps
// getting re-broken.
import './horses-no-language-model-for-the-fleet.test.mjs';
// Phase 10, 2026-10-06: the Settings tab offers the two switches the live
// engine reads (the master switch and one per posting mode) and nothing that
// steers nothing; a mode flip is an audited UPDATE of an existing row, never an
// insert and never automatic.
import './horses-settings-wired-to-the-worker.test.mjs';
import './horses-operator-foundation.test.mjs';
import './horses-phase2-client.test.mjs';
import './horses-phase2-migration.test.mjs';
import './horses-phase2-server.test.mjs';
import './horses-phase3-client.test.mjs';
import './horses-phase3-migration.test.mjs';
import './horses-phase3-reverify.test.mjs';
// Phase 4, 2026-09-04. The law file is the one that must never become
// unreachable: it pins that no read excludes a horse, and that nothing tells
// an operator a restriction bites while enforcement is off.
import './horses-phase4-client.test.mjs';
import './horses-phase4-migration.test.mjs';
import './horses-phase4-players-are-players.law.test.mjs';
import './horses-phase4-server.test.mjs';
import './horses-an-rpc-write-has-a-where.test.mjs';
// Phase 5, 2026-09-06. Game-integrity findings remain review evidence, never
// automatic punishment; horses stay in every read; and detector gaps stay
// loud until the underlying hands have really been scanned.
import './horses-phase5-client.test.mjs';
import './horses-phase5-migration.test.mjs';
import './horses-phase5-server.test.mjs';
import './horses-phase5-integrity-is-honest.law.test.mjs';
import './horses-phase5-reverify.test.mjs';
import './horses-phase5-release-audit.test.mjs';
// Phase 9 shared infrastructure: session-only operator context, discoverable
// Next chunks, and accessible large-list virtualization. Imported here because
// required CHECK 8 runs this meta-guard without a full application build.
import './horses-phase9-infrastructure.test.mjs';
import './horses-club-arena-panel.test.mjs';
import './horses-phase9-architecture.test.mjs';
import './horses-phase9-core-panels.test.mjs';
import './horses-phase9-legacy-panels.test.mjs';
import './operator-console-visual-system.test.mjs';
import './horses-admin-states-are-honest.law.test.mjs';
import './horses-operator-console-parses.law.test.mjs';
// A retired (benched, closed) horse is never selected again (2026-10-06).
import './a-closed-horse-is-never-selected-again.law.test.mjs';
import './horses-reverify-client.test.mjs';
import './horses-reverify-panels.test.mjs';
import './horses-reverify-routes.test.mjs';
import './horses-routes-group-a.test.mjs';
import './horses-routes-group-b.test.mjs';
import './horses-subpages-phase1.test.mjs';
import './login-painted-auth-state.test.mjs';
import './messenger-prefs-sync.test.mjs';
import './mobile-foundation.test.mjs';
import './modal-history-core.test.mjs';
import './news-intelligence-phase-7.test.mjs';
import './news-images-always-load.law.test.mjs';
import './news-desk-tells-the-truth.law.test.mjs';
import './no-slide-to-see.law.test.mjs';
import './overlays-leave-room-to-close.law.test.mjs';
import './page-tutorials.test.mjs';
import './pa-closeout-hardening.test.mjs';
// Mobile phase 4 (Personal Assistant): pins the wrapping anchors, the restored
// Decision Loop label and session date, the wrapping trend row and coaching
// views, 100dvh, overflow-x clip, the 12px floor and the eight-step tutorial.
import './pa-mobile-upgrades.test.mjs';
// Mobile phase 5 (Training Games): pins the wrapping pills row, the 12px
// floor, the returned labels, the three breakpoints and the tutorial.
import './training-mobile-upgrades.test.mjs';
import './preflop-accessibility-phase7.test.mjs';
import './preflop-mobile-upgrades.test.mjs';
// Mobile phase 3 (Poker Near Me): pins the stacked-section discovery page,
// the retired swipe navigation, the sheets, the 12px floor and the tutorial.
import './pnm-mobile-upgrades.test.mjs';
import './poker-near-me-sitemap-parity.test.mjs';
// 2026-11-29: the Series tab hid every series already under way.
import './poker-near-me-series-upcoming-includes-running.test.mjs';
import './poker-tours-hydration.test.mjs';
import './pre-push-typescript-baseline-safety.test.mjs';
// 21 of 26 advertised rewards had never paid a diamond. This pins the triggers
// that fix it, the shared reference-id that stops a trigger and an endpoint
// both paying, and every anti-farming guard.
import './an-advertised-reward-is-actually-payable.law.test.mjs';
import './safe-profile-columns-are-granted.test.mjs';
// Registered 2026-09-08. It had lived only as the npm script
// "test:social-poker-cards", so nothing ran it, and it had been RED on main
// since #1601 removed the copied PostCard from ClubPagesView and
// PublicGameBoard - the exact shape section 10.8 names: a check nobody can see
// is not a check. Fixed and wired in here so it runs in CHECK 8.
import './social-poker-card-picker.test.mjs';
// 2026-09-21: the picker and the composer card controls rendered and driven
// for real - spoken card names, 44px targets, whole streets only, focus,
// long press, and the drafts of a video post that uploads in the background.
import './social-poker-card-picker-interaction.test.mjs';
// 2026-09-30, Phase 8.1 (discovery and the feed): the All / Hands tab row,
// the exclude= paging contract with the feed API (last two carry lists, 40
// ids, ranked pages keep the server order, appends never repeat an id, no
// recycling) and the feed video player (muted autoplay, one Unmute control
// that shares sp:reels:muted with Reels, the caption under the media). All
// three drive the real page through the poker-card harness.
import './social-feed-tabs.test.mjs';
import './social-feed-paging-contract.test.mjs';
import './social-feed-video-player.test.mjs';
// 2026-09-29: club page posts are shown as the page (name, avatar, link), never
// as the person who posted them, on the feed card, the pinned strip, the media
// lightbox, the public club page and both APIs. Owner decision: automated club
// digests must appear as the club, not as a person.
import './page-posts-show-the-page.test.mjs';
// 2026-09-29, Phase 7: a puzzle post shows its choices under the board, the
// clock before the reveal and the answer only after social_puzzles.revealed_at;
// a post without a puzzle renders byte for byte as before.
import './social-puzzle-answer-card.test.mjs';
import './store-commerce-hardening.test.mjs';
// 2026-09-05, the diamond wallet audit. Caught by this file's own meta-guard
// before it could become another guard nobody runs: the law was written, passed
// locally, and was reachable from no workflow, no npm script and no import -
// which is exactly the shape of the 52 guards found unreachable on 2026-09-04.
import './the-wallet-badges-count-the-whole-ledger.law.test.mjs';
// 2026-09-13, the same audit's second pass. /api/rewards/progress reports
// whether today's login is claimed and what the next claim pays, from the
// catalog's own rule; the wallet's Escape backs out one layer, not all of them.
import './the-earn-pane-knows-what-it-cannot-tell.test.mjs';
import './the-stats-panel-is-summed-in-sql.test.mjs';
// 2026-09-30. The same panel, one level up: phase 7 gave the BREAKDOWN a
// could-not-tell state and left the panel itself with two - `!stats` drew an
// animated skeleton with no loading gate, and the route answers 200 with a
// bare `lifetime: null` when its stats read throws, so Stats loaded for ever
// and said nothing. This pins the third outcome at both ends, and pins the
// live smoke's by-hand invocation to an npm script rather than to a claim.
import './the-stats-panel-says-when-it-cannot-tell.test.mjs';
import './the-ledger-speaks-to-the-player.law.test.mjs';
// Phase 8 of 8, 2026-09-29. Phases 1 to 7 each pinned ONE side of the
// route/client boundary, so the two could drift while both stayed green: a
// renamed field, a bucket key nothing renders, a column dropped from the
// route's select. This one pins the JOIN, against a snapshot of what
// production actually declares (scripts/ci/lib/diamond-wallet-contract.mjs).
import './the-route-and-the-client-agree.test.mjs';
// Trivia lifeline charges are client-requested but server-priced. This guard
// pins the database replay envelope so a cheaper or differently typed debit
// can never masquerade as the paid skip.
import './trivia-lifeline-spend-integrity.test.mjs';
// Horse Brain Phase 2, 2026-09-06: the canonical policy boundary and God Mode
// grading must run in required CI, not only in a developer's targeted command.
import './god-mode-policy-grading.test.mjs';
import './solver-policy-service.test.mjs';
// Horse Brain Phase 3, 2026-09-07: cache provenance, canonical regrading,
// atomic counters, the live drift schedule, and legacy writer retirement are
// release gates rather than an optional developer-only audit.
import './horse-phase3-training-cache-truth.test.mjs';
import './marketplace-phase-8-lifetime-entitlements.test.mjs';
import './training-arena-phase-5.test.mjs';
import './training-card-visual-contract.test.mjs';
import './training-history-outage-honesty.test.mjs';
import './training-hub-outage-honesty.test.mjs';
import './training-hub-media-audit.test.mjs';
import './training-immersive-gameplay.test.mjs';
import './training-ev-ante-stacks-utg-balance.law.test.mjs';
import './training-shelf-arrows-keep-their-tap-target.law.test.mjs';
import './training-has-no-sizing-bar.law.test.mjs';
import './squad-create-survives-real-friend-rows.law.test.mjs';
import './training-phase-3-closeout.test.mjs';
import './training-phase6-release-harness.test.mjs';
import './training-production-smoke-auth.test.mjs';
import './training-production-smoke-contract.test.mjs';
// Dan, 2026-10-12: the Training reference charts open to everyone.
import './training-reference-is-public-b.test.mjs';
import './training-route-runtime-inventory.test.mjs';
import './training-request-deadline.test.mjs';
import './training-reference-is-public-a.test.mjs';
import './training-hub-progressive-grid.test.mjs';
import './training-arena-lobby-ui.test.mjs';
import './training-global-smarterdesign-click-cards.test.mjs';
import './training-mega-upgrade.test.mjs';
import './preflop-charts-smarterdesign.law.test.mjs';
import './preflop-charts-forensic-hardening-20261202.law.test.mjs';
import './training-surface-inventory.test.mjs';
// Training reference pages open to everyone (Dan, 2026-10-12: "THEY SHOULD
// OPEN TO EVERYONE"): anonymous reads, signed-in writes, no anonymous writes.
import './training-reference-is-public-c.test.mjs';
// The Trivia console redesign, 2026-09-21: every Trivia surface stays on the
// painted Club Arena chassis with the master inks, the footer law, thirteen
// distinct middle artworks, a black canvas, the schema focus ring and the
// default-off PvP and Tournament gates.
import './trivia-console-contract.test.mjs';
import './trivia-second-daily-start.law.test.mjs';
import './trivia-pvp-containment.test.mjs';
// Trivia Phase 5: server-owned PvP engine v2 (stable 20-45 s horse deadline, human first, ledger settlement).
import './trivia-pvp-engine-v2.test.mjs';
import './trivia-tournament-containment.test.mjs';
// Trivia Phase 6: nightly tournament engine (8 PM Central schedule, horse population, bracket, settlement).
import './trivia-nightly-tournament.test.mjs';
// Trivia Phase 7: competitive journey analytics, lobby/account boundaries,
// exact PvP/tournament consumer contracts, and request-time token rollover.
import './trivia-competitive-journey-analytics.test.mjs';
import './trivia-competitive-lobby-phase-7.test.mjs';
import './trivia-lobby-account-isolation.test.mjs';
import './trivia-phase-7-pvp-consumer-model.test.mjs';
import './trivia-phase-7-tournament-consumer-model.test.mjs';
import './trivia-pvp-token-rollover.test.mjs';
// Trivia Phase 3: eligibility-only paid/competitive pools, engine v3 golden seeds.
import './trivia-phase-3-engine.test.mjs';
import './trivia-p3-v3-hardening.test.mjs';
// Trivia Phase 3: the spend route refuses a stray trivia_entry charge.
import './trivia-entry-spend-retired.test.mjs';
import './trivia-ui-foundation.test.mjs';
// Trivia Phase 2: versioned rules seed parity, conserving money helpers,
// ledger migration ACLs with every switch OFF, and the lifeline/audit wiring.
import './trivia-ledger-phase-2.test.mjs';
import './trivia-hardening-20261124.test.mjs';
import './world-command-destinations.test.mjs';
import './world-command-menu-law.test.mjs';
import './world-menu-presentation.test.mjs';
import './world-command-navigation-state.test.mjs';
import './world-copy-policy.test.mjs';

// Open Claw cron auth guards, executed HERE for the same reason as the block
// above: CHECK 8's list in build-safety-gate.yml is workflow-permission
// territory. This suite pins the fix for the 2026-08-31 outage in which 58
// scheduled jobs answered 401 for a full day behind a green healthcheck. It
// had been sitting on disk unrun by CI since it was written - a guard nobody
// executes is the same kind of decoration as a healthcheck that pings an
// unauthenticated endpoint, which is the very failure it exists to prevent.
import './openclaw-workers-secret.test.mjs';
// Phase 7 dispatcher entry and the puzzle migration invariants (2026-09-30).
import './phase7-content-dispatch.test.mjs';
// Phase 10 dispatcher entry for the Monday fleet digest (2026-10-07).
import './fleet-weekly-digest-dispatch.test.mjs';
// Nightly news and magazine image and link sweep dispatcher entry (2026-12-03).
import './image-health-sweep-dispatch.test.mjs';
// Required CHECK 8 also enforces the recovered Video worker publication boundary.
import './openclaw-video-library-routing.test.mjs';
// 2026-12-01 (incident 997045a4): pnm-directory-health pages only when the same
// venue ids stay drifted across samples, not on two separate listing releases.
import './openclaw-pnm-directory-drift-pages-only-when-it-persists.test.mjs';
import './video-source-registry-phase3.test.mjs';
import './video-enrichment-editorial-phase4.test.mjs';
import './video-reel-candidate-phase5.test.mjs';
import './video-native-studio-phase6.test.mjs';
// The same boundary's shared 7-day availability-freshness contract: SQL,
// JavaScript readers, Python renewal target and daily verifier capacity.
import './video-library-freshness-contract.test.mjs';
import './video-library-official-publisher-migration.test.mjs';
import './fresh-public-youtube-verification-ids-migration.test.mjs';
import './yt-worker-release-safety.test.mjs';
// 2026-09-21, fleet recertification D1: /api/cron/video-library-reels reaches
// only the gated workers route, and the reels bridge script refuses to write
// while the fleet switch is off or as anything but a pinned non-horse
// profile. Same CHECK 8 reasoning as the block above.
import './video-library-reels-fails-closed.test.mjs';
// Video Library and Reels Phase 1 (2026-09-23): the suites behind
// `npm run test:video-reels-phase-1` that need nothing from node_modules, so
// CHECK 8 (which does not `npm ci`) executes them instead of only naming them.
// Poker-only canonical feed, fail-closed availability, owner-scoped state and
// the painted console surfaces. Left out on purpose: video-library-phase-8
// (imports eslint) and yt-transcode-worker-rights-guard (imports
// @supabase/supabase-js); both stay in the npm script.
import './auxiliary-reels-console.test.mjs';
import './background-video-upload-recovery.test.mjs';
import './news-live-wire-phase-4.test.mjs';
import './news-source-chips-and-mobile-grid.test.mjs';
import './sweep-2026-10-12-regressions.test.mjs';
import './news-reels-club-arena-console.test.mjs';
import './profile-reels-console.test.mjs';
import './reels-phase2-profile-quarantine.test.mjs';
import './reels-phase2-profile-removal-and-cache.test.mjs';
import './reels-phase2-route-runtime.test.mjs';
import './reels-phase2-reconciliation-operator.test.mjs';
import './reels-reconciliation-authority-repair-migration.test.mjs';
import './reels-service-rpc-authority-compat-migration.test.mjs';
import './reels-authority-repair-postgres.test.mjs';
import './reels-carousel-console.test.mjs';
import './reels-console-dependencies.test.mjs';
import './reels-embedded-console-visual.test.mjs';
import './social-feed-normal-ui.test.mjs';
import './link-preview-poker-news-images.test.mjs';
import './social-authority-broadcast.test.mjs';
import './social-feed-normal-live-safety.test.mjs';
import './historical-user-reels-recovery-migration.test.mjs';
import './historical-user-reels-post-rights-followup-migration.test.mjs';
import './social-reel-alias-reconciliation-migration.test.mjs';
import './reels-live-check.test.mjs';
import './reels-learning-diversity.test.mjs';
import './reels-mixed-category-contract.test.mjs';
import './reels-social-endless-continuation.test.mjs';
import './social-feed-request-sequencing.test.mjs';
import './user-reel-publication-recovery.test.mjs';
import './video-embed-report-adjudication.test.mjs';
import './video-library-access-phase-9.test.mjs';
import './video-library-club-arena-console.test.mjs';
import './video-library-curation.test.mjs';
import './video-library-watch-pages.test.mjs';
import './video-library-watch-performance.test.mjs';
import './video-library-phase-5.test.mjs';
import './video-library-phase-6.test.mjs';
import './video-library-phase-7.test.mjs';
import './video-reels-api-resilience.test.mjs';
import './video-reels-collections-integrity.test.mjs';
import './video-reels-integrity-phase-1.test.mjs';
import './video-reels-phase7-unified-delivery.test.mjs';
import './video-reels-phase8-learning-contract.test.mjs';
import './video-reels-phase8-learning-loop.test.mjs';
import './video-reels-ui-integrity.test.mjs';
import './video-reels-youtube-sql-security.test.mjs';
import './video-operations-live-safety.test.mjs';
import './social-card-live-safety.test.mjs';

// 2026-09-04: a synthetic probe never signs a person out. login-probe was
// pointed at Dan's own account and called a bare signOut() - global scope -
// every 15 minutes, revoking his session on every device and parking every
// Club Arena table he opened on "Reconnecting To The Table" for 22 hours.
// Same CHECK 8 reasoning as the blocks above: imported here so CI runs it.
import './synthetic-probes-never-sign-out-a-person.law.test.mjs';
// 2026-09-04, the quiet half of the same incident: thirty-seven files carried
// Dan's personal address as the account to sign in as, e2e/00-auth.setup.ts
// among them, so every CI run signed in as him. The account is
// TEST_USER_EMAIL from the environment now, and this law keeps it there.
import './a-script-never-wears-a-persons-face.law.test.mjs';
// 2026-09-04: the hub notices a revoked session (it would have looked signed
// in for seven days; PostgREST checks signatures, not session rows).
import './the-hub-notices-a-revoked-session.law.test.mjs';
// 2026-09-27: HubNotificationsFeed painted routed owner-operational rows
// straight off a raw postgres_changes socket subscription, bypassing the
// personal_notifications view's own exclusion. Pins the shared classifier
// (src/lib/notifications/ownerOperationalClassifier.mjs) both the client
// feed and the server push router now import from, so the three lists
// CLAUDE.md 10.84 warns about drifting stay one list.
import './owner-operational-realtime-feed-visibility.test.mjs';
// 2026-09-04: a probe that cannot run says so where probes speak (recovery-probe
// had been silent for a day: unconfigured, and exiting before its heartbeat).
import './a-probe-that-cannot-run-says-so.law.test.mjs';
// 2026-09-04: the 3am pager. Alertmanager posts page=sms alerts to the Hub
// route added in this commit; this suite pins the auth gate, Twilio call,
// retry semantics, and house rules (only the six named alerts wake anyone).
// Imported here because CHECK 8's explicit list needs the `workflow` PAT
// permission the automation token does not have.
import './alertmanager-page.test.mjs';
// 2026-09-06, phase 7 of the same programme: the twenty-two hours BEGAN with
// one environment variable, edited in a dashboard, leaving no commit and no
// log line. This pins the detector that would now notice - and pins that it
// never asks Vercel to decrypt, never carries a value, and exits 2 rather
// than 0 when it cannot see.
import './an-env-var-cannot-change-unseen.law.test.mjs';
// 2026-09-07: `env(safe-area-inset-top)` was applied on BOTH <body> and the
// sticky header, so on an installed PWA the header sat one whole status bar too
// low (118px of dead space on a Dynamic Island phone, where 59 is correct). It
// is invisible in a browser tab, where the inset is 0, which is precisely why
// it needs a test rather than an eye.
import './the-status-bar-inset-has-one-owner.test.mjs';
// 2026-09-07: two scrapers judged themselves on the absence of errors rather
// than on what they produced, in opposite directions. One reported success
// while every dispatch 401'd for five weeks; the other could never report
// success at all and was red every day for five months, hiding a real 42P10.
import './a-scraper-run-is-judged-on-what-it-produced.test.mjs';
// 2026-09-13: the installed PWA relaunched at start_url (/hub) every time iOS
// discarded it, and nothing recorded where the player was. Pins the recorder,
// the inline restore script in _document, and the urgent `tournament_resumed`
// push that tells a player their seat is being dealt again after the break.
import './the-app-reopens-where-you-left-it.test.mjs';
// 2026-09-22: a club's table count has one writer, the database's
// trg_tables_sync_club_counts_* triggers. manage-table decremented it again
// through decrement_club_table_count, dropped on 2026-09-20, and a
// read-and-write-back of count - 1 when that call failed. Runs the real
// handler through vm.SourceTextModule, which CHECK 8's
// --experimental-vm-modules provides for this file.
import './a-club-table-count-has-one-writer.law.test.mjs';
// 2026-09-24: the gate that finds the NEXT dead rpc without a person looking.
// decrement_club_table_count was dropped by a migration in ANOTHER repository,
// so CHECK 17 (a migration this branch adds must already be applied) could not
// see it. CHECK 26 reads the live PostgREST catalogue instead. This law pins
// the scanner's parser and its decision; CI runs the scanner itself.
import './an-rpc-call-names-a-live-function.law.test.mjs';
// 2026-09-28: push-health's once-per-window cooldown also reads the owner's
// routed operational originals (store-only delivery writes no personal row
// for them), and fails open per recipient. Imported here so CHECK 8 runs it
// on every pull request.
import './push-health-alert-cooldown.test.mjs';
// 2026-09-28: push-health never addresses the owner account personally; what it
// finds is recorded for the Production Alerts task as store episodes that
// coalesce while a condition persists (resolved on the same source when
// push-health can see it clear, otherwise closed by that task), and a notice
// that reaches him anyway is detected. Runs the real route and gateway.
// Imported here so CHECK 8 runs it on every pull request (the workflow is too
// large to edit through the publishing bridge).
import './push-health-owner-alert-episodes.test.mjs';
// 2026-09-28, review round 2: those episodes move only on evidence. A device
// that is merely not pushed, a failed read or a quiet day never resolves one;
// what a run whose store write was refused observed reaches the store with a
// later run; every line the admins are told has its own addressed episode.
// Shares push-health-alert-harness.mjs (not a suite).
import './push-health-alert-evidence.test.mjs';
// 2026-09-28, review rounds 3 and 4: a condition that clears only when devices
// change is closed by the Production Alerts fleet, never by push-health (a
// replaced, retired or not-yet-pushed device looks like one that recovered); a
// refused run's observations are kept, with no evidence about the owner account,
// and replayed by the one run that claims them, never reopening an episode the
// fleet closed (review r25); a run whose detector could not look does not move
// its window; every rotation is recorded once.
import './push-health-alert-positive-evidence.test.mjs';
// 2026-11-11: a reliability push is proven by the receiving device, not by
// provider acceptance: the per-push receipt route and the service worker ack.
import './push-delivery-receipt-route.test.mjs';
import './push-worker-device-receipt.test.mjs';

// 2026-12-10 (lane WH-D3): a route wrapped with withAdminSecondFactor is
// admin-only unless it is on the pinned list of staff routes; every wrapped
// route is run to show its legitimate callers still get in.
import './admin-wrapper-requires-the-admin-role.law.test.mjs';
// Unknown is refused (503) and identity comes from the verified token.
import './unknown-is-refused-and-identity-comes-from-the-token.test.mjs';
// 2026-12-10 (lane WH-D5): funding a club has the mint's single-operation
// ceiling; the admin load test only targets this deployment; the one-time
// content cleanup route is retired; no chat line is written at, or read back
// from, an anonymous table.
import './operator-console-bounds-and-anonymous-table-chat.test.mjs';

// Four venue page actions that were wired to nothing: the review deep link, the
// two forms that failed silently, and the hero that hotlinked a casino.
import './venue-page-actions-reach-the-person.test.mjs';

// The article reader proxy checked the caller's URL and then followed redirects
// blindly, which let a 302 reach the cloud metadata address.
import './the-proxy-checks-every-redirect-hop.test.mjs';

// Venue art is hotlinked from 104 casino domains that img-src can never list.
// The mirror holds it; these pin the guard and the readers that prefer it.
import './venue-art-comes-from-the-mirror.test.mjs';

// The card asked for /images/venues/<id>.png for every venue and hid the 404
// in onError. 405 of 478 venues have no such file. This pins the manifest
// that replaced the guess, and the card that must consult it.
import './a-venue-mark-is-only-asked-for-when-it-exists.test.mjs';
import './every-listed-room-has-a-logo-plate.test.mjs';

// The guard was half-applied: four map readers used it and the tour pin did
// not, and the tournaments API put an unmirrored URL in a field called
// logo_url. This pins the shared components so a new caller is covered.
import './no-venue-picture-reaches-the-dom-unguarded.test.mjs';

// Every venue page served two og:image tags and the generic site card won,
// so all 478 shared one picture. next/head does not deduplicate by
// `property`, only by `key`, and the two producers used different keys.
import './a-venue-page-shares-its-own-card.test.mjs';

// The Report-Only CSP can only graduate if its violations reach us, so the
// reporting wiring and the endpoint that receives it are guarded here.
import './csp-violations-reach-us.test.mjs';
import './front-door-bot-and-abuse-blocking.test.mjs';
import './third-party-scripts-are-inventoried.test.mjs';

// Phase 8, discovery and the feed: topics are derived by one rule (mirrored
// in src/lib/socialTopics.js), the feed API gains the Hands tab, the
// per-author cap, the exclude list with carry, played-with ordering and the
// native-video ready check. Each behaviour has its own test; every one runs
// the real handler against an in-memory PostgREST.
import './social-topics-derivation.test.mjs';
import './social-feed-hands-tab.test.mjs';
import './social-feed-author-cap.test.mjs';
import './social-feed-exclude-and-carry.test.mjs';
import './social-feed-played-with.test.mjs';
import './social-feed-video-ready.test.mjs';

// Phase 8 profile stats (p8-profile): the hand-stats RPC migration text, the
// public route behind it, the rendered "At The Tables" card (identical for a
// horse and a human profile) and the ready-only predicates on the profile
// Reels tab. New files run nowhere unless they are imported here.
import './profile-hand-stats-rpc.test.mjs';
import './profile-hand-stats-api.test.mjs';
import './profile-hand-stats-card.test.mjs';
import './profile-reels-tab-ready-only.test.mjs';
import './public-profile-api.test.mjs';
import './public-profile-consumer.test.mjs';

// Phase 8 discovery: social_posts.topics is derived by one SQL rule for every
// writer (the trigger runs after the video contract), the backfill runs the
// same rule over the existing rows and creates the GIN index the Hands tab
// reads, and the played-with helper the ranked feed calls is service role only.
// Horses are players: none of the three reads is_horse or origin_type.
import './social-post-topics-rule-migration.test.mjs';
import './social-post-topics-backfill-migration.test.mjs';
import './feed-played-with-migration.test.mjs';
// Phase 9.1 the hand replay renderer (p9-hub): the hand_clip_jobs queue
// migration and its four functions, the disabled hand_clip mode row, the pure
// render pieces, the render cron driven through fakes (every failure reason
// ends in finish(failed), the publish call only for a horse job the fleet
// marked), and the Vercel, Next and dispatcher wiring. Horses are players: the
// request function reads the hand_history RLS predicate and nothing else.
import './hand-clip-jobs-migration.test.mjs';
import './hand-clip-mode-row-migration.test.mjs';
import './hand-clip-render-lib.test.mjs';
import './render-hand-clips-cron.test.mjs';
import './hand-clip-config.test.mjs';
// 2026-12-10: the route's real browser launch and one real clip (opt-in:
// HAND_CLIP_REAL_RENDER=1; the default run only loads the driver).
import './hand-clip-real-render.test.mjs';
// Phase 8 video learning: approved-only semantic/full-text search, owner-only
// study continuity, and service-owned bot-resistant organic measurement.
import './video-learning-discovery-phase8-migration.test.mjs';

// 2026-09-30 profile privacy: a stranger reads only public profile columns,
// and the owner reads their own money, legal name and whereabouts through
// get_my_full_profile(). A browser read naming an owner-only column is
// refused whole (42501) once Club Arena revokes them.
import './a-profile-shows-strangers-only-what-the-table-needs.law.test.mjs';
import './a-server-route-hands-a-stranger-no-private-field.law.test.mjs';

// 2026-10-05: the roster (content_authors) never reaches a browser. Presence
// is one `online` list from /api/social/presence for every player alike, and
// the /horses console reads the roster through /api/horses/roster.
import './the-roster-never-reaches-a-browser.law.test.mjs';

// 2026-10-05: a post never says who wrote it. No browser read of social_posts
// names origin_type or metadata (or selects *), and every server route hands a
// post over as toBrowserPost(row): only the metadata keys the UI renders.
import './a-post-never-says-who-wrote-it.law.test.mjs';

// 2026-10-05: a Reel never says who made it. No browser file names
// social_reels.origin_type, every Reel leaves the server reader through
// toBrowserReel(row), and a source name is the video's, never the pipeline's.
import './a-reel-never-says-who-made-it.law.test.mjs';
// Players attest a Sports Reel topic the way a horse does (World Hub #2150).
import './players-share-sports-reels.test.mjs';

const REPO = path.resolve(fileURLToPath(new URL('.', import.meta.url)), '..');

const REQUIRED_TEST_FILES = [
    '__tests__/auth-routes-exist.test.mjs',
    // A monitor must never revoke a person's sessions (2026-09-04 outage).
    '__tests__/synthetic-probes-never-sign-out-a-person.law.test.mjs',
    '__tests__/a-script-never-wears-a-persons-face.law.test.mjs',
    '__tests__/the-hub-notices-a-revoked-session.law.test.mjs',
    '__tests__/a-probe-that-cannot-run-says-so.law.test.mjs',
    // A call naming a function the database no longer has is PGRST202, a 404
    // in an `error` object. Deleting this law un-gates CHECK 26.
    '__tests__/an-rpc-call-names-a-live-function.law.test.mjs',
    // An env var cannot change unseen (2026-09-03 began with exactly one).
    '__tests__/an-env-var-cannot-change-unseen.law.test.mjs',
    // Pins the two-hop cron auth boundary (Vercel 200 / workers 404). Deleting
    // it would silently un-protect the 2026-08-31 workers outage fix.
    '__tests__/openclaw-workers-secret.test.mjs',
    '__tests__/signup-hardening.test.mjs',
    // Bot and fake-account blocking at the front door (BotID + durable caps + signup pass).
    '__tests__/front-door-bot-and-abuse-blocking.test.mjs',
    '__tests__/build-2-deliverables.test.mjs',
    '__tests__/retired-error-provider.test.mjs',
    '__tests__/phase-3-deliverables.test.mjs',
    '__tests__/phase-4-deliverables.test.mjs',
    // Personal Assistant guards. menu-routes catches dead hamburger links;
    // pa-no-undef catches the undefined-identifier class that white-screened
    // the Leak Finder in production. Both run in `prebuild`.
    '__tests__/menu-routes-exist.test.mjs',
    '__tests__/pa-no-undef.test.mjs',
    // The Log Out fix (2026-09-04). menu-routes-exist above is deliberately
    // NOT a substitute for query-params-are-real: it strips ?query before it
    // resolves a path, so it proves the destination file exists and nothing
    // about whether the destination reads the parameter the row sends it.
    '__tests__/hamburger-signout-contract.test.mjs',
    '__tests__/menu-query-params-are-real.test.mjs',
    // Proves the Blob-URL equity worker still computes the same numbers as
    // EquityEngine.js — the worker holds a generated COPY of the Monte Carlo
    // core, so drift is silent and user-visible.
    '__tests__/equity-worker-parity.test.mjs',
    // Body-scroll locking (roadmap #47). This bug has been fixed twice and
    // regressed once, each attempt trading one failure mode for another:
    // recover leaked locks and you stomp live ones, refuse to stomp live ones
    // and a leaked lock strands the app forever. The guard pins BOTH halves.
    '__tests__/scroll-lock.test.mjs',
    // The Trivia lobby catalogue is the shared contract for all fifteen
    // destinations, the retained Daily/Quick Stakes artwork, and the two
    // competitive modes that must fail closed until their audits land.
    '__tests__/trivia-ui-foundation.test.mjs',
    '__tests__/trivia-pvp-containment.test.mjs',
    // Phase 5 server-owned PvP engine v2 source contracts and transport policy.
    '__tests__/trivia-pvp-engine-v2.test.mjs',
    '__tests__/trivia-tournament-containment.test.mjs',
    // Phase 6 nightly tournament API policy, release gate, legacy entry rewire and OpenClaw job gate.
    '__tests__/trivia-nightly-tournament.test.mjs',
    // Phase 3 question eligibility + deterministic engine v3 (1,000 golden seeds).
    '__tests__/trivia-phase-3-engine.test.mjs',
    // The spend route refuses a trivia_entry charge; entry is charged at session start.
    '__tests__/trivia-entry-spend-retired.test.mjs',
    // The console contract: chassis, inks, footer law and artwork families.
    '__tests__/trivia-console-contract.test.mjs',
    // Trivia Phase 2 ledger: the rules registry seed is generated from the one
    // JS module and every paid solo mode is seeded exactly as it runs today.
    '__tests__/trivia-ledger-phase-2.test.mjs',
    // Club shop item rules. shopItemRules.js is the single validator shared by
    // BOTH admin write paths; before it existed the two disagreed and items
    // created from the World Hub granted nothing on redeem, accepted any image
    // URL, and could be hard-deleted along with their purchase history.
    'tests/shop-item-rules.test.mjs',
    // Ratchet: money RPCs that RETURN {success:false} instead of raising, whose
    // return value is never read. This exact shape shipped a free-item exploit
    // in marketplace-purchase — a REJECTED debit looked identical to a
    // successful one because only the (null) transport error was checked.
    'tests/unchecked-money-rpc.test.mjs',
    'scripts/check-unchecked-money-rpc.mjs',
    // ClubLedger envelope contract. debit() had an insufficient-balance branch
    // that could never fire, because fn_debit_chips RETURNS {success:false}
    // rather than raising — so an over-draw reached the audit writer as a
    // completed debit. Five of these seven cases fail against the old code.
    'tests/club-ledger-rpc-envelope.test.mjs',
    // The retired 500x Spin tier. Dropping a column that a deployed client
    // still selects answers 42703 for the WHOLE request - that is how every
    // Spin lobby badge went dark at once on 2026-08-21. This guard keeps a
    // select off the three columns being removed from v_spin_reserve_health,
    // so the reader can never come back after the columns are gone.
    'tests/spin-500x-retired.test.mjs',
    // A stray Club Arena build at the repo root. 966 files and 108 MB landed
    // there in one commit on 2026-08-21, none of it reachable, 345 of them
    // chunks from a build that no longer existed - so a grep for a symbol
    // found it twice with nothing to say which copy production served.
    'tests/no-stray-club-arena-build.test.mjs',
    // One build command. The E2E workflow built the app its own way, without
    // the patch step or the heap headroom package.json sets, and OOM'd on 14 of
    // 14 runs across every branch - so "E2E Tests: failure" became the normal
    // state of every PR and the job stopped meaning anything.
    'tests/one-build-command.test.mjs',
    // The union Spin reserve fund control. Two functions in the database differ
    // by a suffix: one claims an op id and refuses to mint, the other does
    // neither and returns the identical shape. This pins the endpoint to the
    // safe one, and pins it to reading { ok } rather than the { success } every
    // neighbouring money RPC returns.
    'tests/spin-reserve-fund-contract.test.mjs',
    '__tests__/newsletter-forensic-pass-hardening.law.test.mjs',
    '__tests__/weekly-wire-v5-ecosystem-suite.law.test.mjs',
    '__tests__/smarter-poker-magazine.law.test.mjs',
    '__tests__/magazine-editorial-gate.law.test.mjs',
    '__tests__/magazine-promised-items.law.test.mjs',
    '__tests__/magazine-reader-and-preview.law.test.mjs',
    '__tests__/magazine-vault-plate.law.test.mjs',
    '__tests__/magazine-reader-accessibility.law.test.mjs',
    '__tests__/magazine-layout-pass3.law.test.mjs',
    '__tests__/magazine-pdf-photos.law.test.mjs',
    '__tests__/magazine-layout-pass4.law.test.mjs',
    '__tests__/magazine-benchmark-rules.law.test.mjs',
    '__tests__/magazine-screen-images.law.test.mjs',
    '__tests__/magazine-house-sections.law.test.mjs',
    '__tests__/magazine-critical-css.law.test.mjs',
    '__tests__/merge-check-names-the-pr-head.law.test.mjs',
    '__tests__/api-routes-never-trace-static-pages.law.test.mjs',
    '__tests__/module-parse-and-bindings.law.test.mjs',
    '__tests__/sitemap-indexing-hygiene-20261203.law.test.mjs',
    '__tests__/seo-indexation-archive-cwv-20261205.law.test.mjs',
    '__tests__/forensic-seo-cls-heading-ui-20261205.law.test.mjs',
];

test('every signup-related guard test file exists on disk', () => {
    const missing = REQUIRED_TEST_FILES.filter(
        (rel) => !fs.existsSync(path.join(REPO, rel)),
    );
    assert.deepEqual(
        missing,
        [],
        `Guard test file(s) deleted — without these, regressions to the\nsignup flow can land without any CI signal. If you genuinely need to\nremove one, REPLACE it with a new guard that protects the same\nfailure class. Missing:\n${missing.map((m) => '  - ' + m).join('\n')}`,
    );
});

test('every signup-related guard test file is non-trivial (>500 bytes)', () => {
    for (const rel of REQUIRED_TEST_FILES) {
        const full = path.join(REPO, rel);
        if (!fs.existsSync(full)) continue; // covered above
        const size = fs.statSync(full).size;
        assert.ok(
            size > 500,
            `${rel} is suspiciously small (${size} bytes). Was it stubbed out / truncated?`,
        );
    }
});

// ─────────────────────────────────────────────────────────────────────────
// META-GUARD: no guard file may be unreachable by CI.
//
// This is the actual fix for #1312. Everything above it is paying down the
// backlog so this can go green. A test nobody runs is worse than no test: it
// reads as coverage on the directory listing and asserts nothing on any pull
// request. Four of the 52 orphans found on 2026-09-04 were failing, and had
// been for days.
//
// A guard counts as reachable when it is named in a workflow, named in
// package.json, or imported by this file. Anything else must be allowlisted
// here WITH A REASON, so the exclusion is a decision somebody wrote down
// rather than an oversight nobody can see.
// ─────────────────────────────────────────────────────────────────────────
const CI_UNREACHABLE_ON_PURPOSE = {
    // Run their own harness and call process.exit() on import, which would
    // truncate this entire run and silently hide every case declared after
    // them. They pass standalone; they are simply not importable suites.
    'messenger-utils.test.mjs': 'self-executing harness, process.exit() on import',
    'server-auth-asymmetric.test.mjs': 'self-executing harness, process.exit() on import',
};

import './video-operations-phase10.test.mjs';
// 2026-11-28: the News desktop sidebar dock sticks (overflow-x clip, not hidden).
import './news-sidebar-dock-sticks.test.mjs';
// Dan 2026-10-11: four World Hub cards hidden from everyone but him.
import './owner-only-hub-cards.test.mjs';
// 2026-12-12: failed WebGL texture fetches never crash 3D Canvas Engine (alert 455590).
import './hub-webgl-safe-texture.law.test.mjs';
// 2026-11-28: venue games from the PokerAtlas catalog, touring rows are not rooms (20261128164243/164318/164501, 20261128112757).
import './venue-directory-data-root-postgres.test.mjs';
// 2026-11-28: wrong PokerAtlas slugs and duplicate rooms fixed in the data (20261128164646, 20261128164731).
import './venue-slug-and-duplicate-fixes.postgres.test.mjs';
import './pokeratlas-slugs-match-the-rooms-own-page.postgres.test.mjs';
// Dan 2026-10-15: Share & Invite short links credit the sender.
import './club-invite-short-links.test.mjs';
import './club-invite-figures.test.mjs';
// 2026-10-17 sweep: conversation previews are plain text; digest figures carry separators.
import './messenger-preview-is-plain-text.test.mjs';
import './messenger-calls-work.law.test.mjs';
import './messenger-calls-live-safety.test.mjs';
// Dan 2026-11-27: Jarvis out of Messenger; one row per accounting issuer.
import './messenger-one-row-per-issuer.law.test.mjs';
import './messenger-calls-device-safety.test.mjs';
import './messenger-typed-text-is-white.law.test.mjs';
import './messenger-add-chips-suggestion.test.mjs';
import './messenger-issuer-row-reads-every-thread.test.mjs';
import './digest-figures-carry-separators.test.mjs';
// 2026-11-28: the Poker News header has no seal and sets its title first.
import './news-header-title-first.test.mjs';
// 2026-11-28: News video cards wear one frame, the thin chrome rim.
import './news-video-cards-wear-one-frame.test.mjs';
// 2026-12-02: portrait and native covers letterbox, and the Videos tab shows no view counts.
import './news-video-card-portrait-contain.test.mjs';
// GSC Series 4 And Series 5 Technical SEO Test Guards
import './gsc-series4-phase1.test.mjs';
import './gsc-series4-phase2.test.mjs';
import './gsc-series4-phase3.test.mjs';
import './gsc-series4-phase4.test.mjs';
import './gsc-series4-phase5.test.mjs';
import './gsc-series4-phase6.test.mjs';
import './gsc-series4-phase7.test.mjs';
import './gsc-series4-phase8.test.mjs';
import './gsc-series5-phase1.test.mjs';
import './gsc-series5-phase2.test.mjs';
import './gsc-series5-phase3.test.mjs';
import './gsc-series5-phase4.test.mjs';
import './gsc-series5-phase5.test.mjs';
import './gsc-series5-phase6.test.mjs';
import './gsc-series5-phase7.test.mjs';
import './gsc-series5-phase8.test.mjs';
// 2026-11-30: series, tours and venue pages tell the truth about time.
import './pnm-series-tours-venue-pages-20261130.test.mjs';
import './pnm-links-skip-the-entry-redirect.law.test.mjs';
import './pnm-collectors-follow-the-directory.law.test.mjs';
import './pnm-venue-names-keep-their-casing.test.mjs';
import './pnm-snapshot-refreshes-at-build.test.mjs';
import './pnm-all-venues-json-is-retired.law.test.mjs';
import './pnm-listed-rooms-have-slugs-and-clean-series.law.test.mjs';
// AEO Phases 20-26: discovery hub Markdown, Dataset, FAQ/Speakable, calculator, location, venue and tour fact sheets.
import './phase20-discovery-hub-markdown.test.mjs';
import './phase21-dataset-schema.test.mjs';
import './phase22-discovery-faq-speakable.test.mjs';
import './phase23-calculator-schema.test.mjs';
import './phase24-location-markdown.test.mjs';
import './phase25-venue-fact-sheet-md.test.mjs';
import './phase26-tour-fact-sheet-md.test.mjs';
import './world-hub-connection-hardening.test.mjs';
import './twilio-status-webhook.test.mjs';
import './sms-carrier-refused-numbers.test.mjs';
import './digest-shows-the-fix.test.mjs';
import './digest-commander-failed-saves.test.mjs';
import './digest-commander-room-health.test.mjs';
import './commander-email-relay.test.mjs';
import './commander-sms-relay.test.mjs';
import './commander-billing.test.mjs';
import './live-floor-never-shows-stale-play.test.mjs';
import './player-hub-signed-out-no-waitlist-call.test.mjs';
import './player-tournament-tabs-fit-phone.test.mjs';
import './notifications-is-the-top-menu-setting.law.test.mjs';
import './sign-up-for-vip-is-the-top-menu-setting.law.test.mjs';
import './vip-free-grants-removed-from-profile-sql.law.test.mjs';
import './the-world-menu-references-follow-the-approved-drawer.law.test.mjs';
import './vip-free-month-is-not-a-diamond-pass.law.test.mjs';
import './vip-card-signup-over-any-running-term.test.mjs';
import './weekly-rakeback-credit-notices.test.mjs';
import './backlink-embed-citation-engine.test.mjs';
import './satellite-seat-math-is-exact-icm.law.test.mjs';
import './satellite-content-matches-the-module.law.test.mjs';
import './machine-descriptions-match-the-tool-methods.law.test.mjs';
import './calculator-audit-B1.law.test.mjs';
import './calculators-share-one-source-of-truth.law.test.mjs';
import './calculator-surfaces-state-their-method.law.test.mjs';
import './calculator-audit-C1.law.test.mjs';
import './board-texture-guides-match-the-analyzer.law.test.mjs';
import './calculator-audit-A1.law.test.mjs';
import './calculator-audit-A2.law.test.mjs';
import './calculator-audit-B2.law.test.mjs';
import './calculator-audit-D1.law.test.mjs';
import './calculator-audit-D2.law.test.mjs';
import './calculator-audit-E1.law.test.mjs';
import './calculator-audit-E2.law.test.mjs';
import './calculator-audit-F1.law.test.mjs';
import './calculator-audit-F2.law.test.mjs';
import './tax-figures-have-one-source.law.test.mjs';
import './matchup-prose-numbers-are-computed.law.test.mjs';
import './tool-pages-state-their-method.law.test.mjs';
import './tool-pages-smarterdesign-shell.law.test.mjs';
import './tool-pages-smarterdesign-rollout-R2.law.test.mjs';
import './tool-pages-smarterdesign-rollout-R3.law.test.mjs';
import './tool-pages-smarterdesign-rollout-R4.law.test.mjs';
import './tool-pages-smarterdesign-rollout-R5.law.test.mjs';
import './embed-mode-has-one-reader.law.test.mjs';
import './tool-pages-smarterdesign-everywhere.law.test.mjs';
import './tool-header-art-is-its-own.law.test.mjs';
import './tool-pages-smarterdesign-rollout-R1.law.test.mjs';
import './seo-backlink-programme-invariants.law.test.mjs';
import './aeo-traffic-expansion-master.test.mjs';
import './training-reconciled-workflows.test.mjs';
import './training-simplification-mtt-design.test.mjs';
import './hub-settings-rail-opt-in.test.mjs';
import './fleet-content-cleanup-migration.test.mjs';
import './promo-campaigns.test.mjs';
import './weekly-wire-newsletter.test.mjs';
import './weekly-wire-v3-suite.test.mjs';
// 2026-12-01: a test whose fixture is dated pins the clock it is judged at, so
// the calendar reaching the fixture cannot flip its verdict.
import './a-dated-fixture-pins-its-clock.law.test.mjs';
import './aeo-discovery-hardening.law.test.mjs';
import './geo-generative-engine-optimization.law.test.mjs';
import './gsc-audit-remediation-20261126.law.test.mjs';
import './seo-aeo-geo-phase2-20261126.law.test.mjs';
import './seo-aeo-geo-phase3-20261126.law.test.mjs';
import './trivia-p11-deadlock-and-sim.test.mjs';
import './trivia-integrity-elo-horse.test.mjs';
import './trivia-study-pool-curation.test.mjs';
import './trivia-v3-ops-burnin.test.mjs';
import './trivia-realtime-social-growth.test.mjs';
import './trivia-pvp-realtime-duel.test.mjs';
import './trivia-ops-alerts-reminders.test.mjs';
import './trivia-club-nights.test.mjs';
import './trivia-streak-study-lobby.test.mjs';
import './trivia-pvp-elo-duel-realtime.test.mjs';
import './trivia-streak-champ-og.test.mjs';
import './trivia-club-spectator-training.test.mjs';
import './trivia-ops-reconcile-fix.test.mjs';
import './hud-stats-markdown-twin.test.mjs';
import './trivia-public-leaderboards-do-not-read-profiles.test.mjs';
import './trivia-burnin-scorecard-ops.test.mjs';
import './trivia-push-worker-rt.test.mjs';
import './trivia-pool-quality-audit.test.mjs';
import './trivia-fortress-db-api-laws.test.mjs';
import './trivia-fortress-admin-lb-laws.test.mjs';
import './trivia-fortress-ui-laws.test.mjs';
import './trivia-mfa-gate-fortress-laws.test.mjs';
import './trivia-launch-gateboard-laws.test.mjs';
import './trivia-smarterdesign-competitive-admin-laws.test.mjs';
import './trivia-smarterdesign-gameplay-laws.test.mjs';
import './trivia-smarterdesign-lobby-laws.test.mjs';
import './trivia-pass2-fortress-laws.test.mjs';
import './trivia-wave4-lobby-push-laws.test.mjs';
import './trivia-wave4-pvp-rematch-laws.test.mjs';
import './trivia-wave4-study-pool-laws.test.mjs';
import './trivia-wave5-resilience-haptics-laws.test.mjs';
import './trivia-visual-polish-laws.test.mjs';
import './newsletter-zero-broken-links-and-images.law.test.mjs';
import './smarter-poker-magazine.law.test.mjs';
// Magazine pass 5 (2026-12-10): editorial gate for pull quotes, captions, cover lines and contents deks.
import './magazine-editorial-gate.law.test.mjs';
// Magazine pass 5 (2026-12-10): a page prints every item its headline promises.
import './magazine-promised-items.law.test.mjs';
// Magazine pass 3 (2026-12-03): reader view and draft privacy, real photos over plates, page copyfit.
import './magazine-reader-and-preview.law.test.mjs';
import './magazine-vault-plate.law.test.mjs';
// Magazine pass 5 (2026-12-10): reader accessibility (skip link, live spread label, focus ring, reduced motion).
import './magazine-reader-accessibility.law.test.mjs';
import './magazine-layout-pass3.law.test.mjs';
// Magazine pass 5 (2026-12-10): the PDF prints page photos at their own shape and ends copy on whole sentences.
import './magazine-pdf-photos.law.test.mjs';
import './magazine-layout-pass4.law.test.mjs';
import './magazine-benchmark-rules.law.test.mjs';
// Magazine pass 5 (2026-12-10): photos served as resized modern files, cover first.
import './magazine-screen-images.law.test.mjs';
// Magazine pass 6 (2026-12-10): Feature Spotlight, Hand Of The Month and New On Smarter.Poker in every issue.
import './magazine-house-sections.law.test.mjs';
// Magazine phone speed (2026-12-10): magazine routes inline only the CSS they use.
import './magazine-critical-css.law.test.mjs';
// CI (2026-12-10): simulated-merge checks name the PR head sha, not FETCH_HEAD (main).
import './merge-check-names-the-pr-head.law.test.mjs';
import './newsletter-end-to-end-wiring-and-ops.law.test.mjs';
import './weekly-wire-v4-enhancements.law.test.mjs';
import './newsletter-forensic-pass-hardening.law.test.mjs';
import './weekly-wire-v5-ecosystem-suite.law.test.mjs';
import './newsletter-v6-forensic-hardening.law.test.mjs';
import './seo-aeo-geo-phase4-20261126.law.test.mjs';
import './seo-aeo-geo-forensic-hardening-20261126.law.test.mjs';
import './seo-aeo-geo-phase6-20261126.law.test.mjs';
import './seo-aeo-geo-phase7-20261126.law.test.mjs';
import './gsc-breadcrumbs-datasets-fix-20261127.law.test.mjs';
import './gsc-events-structured-data-zero-warnings-20261129.law.test.mjs';
import './smarterdesign-organic-cro-20261127.law.test.mjs';
import './all-105-clicked-pages-hardening-20261127.law.test.mjs';
import './smarterdesign-seo-kit-foundation.law.test.mjs';
import './seo-aeo-geo-smarterdesign-and-conversion-fortress.law.test.mjs';
import './phase2-seo-smarterdesign-fortress-20261127.law.test.mjs';
import './unlock-gate-shows-no-fabricated-data.law.test.mjs';
// The site's room count is the database's, from src/lib/venueCount.mjs (2026-11-27).
import './the-room-count-is-real.law.test.mjs';
import './the-venue-claims-are-real.law.test.mjs';
import './the-room-counts-maintain-themselves.law.test.mjs';
// The AI corpus (.md routes, llms-*.txt, markdownIngestion) states the live room count (2026-11-28).
import './the-ai-corpus-room-count-is-live.law.test.mjs';
// The pages and the route-served AI surfaces state the live room count (2026-11-28).
import './the-pages-state-the-live-room-count.law.test.mjs';
import './the-research-figures-are-real.law.test.mjs';
import './phase3-conversion-funnel-fortress-20261127.law.test.mjs';
import './phase4-seo-ctr-and-activation-fortress-20261127.law.test.mjs';
import './forensic-hardening-fortress-20261127.law.test.mjs';
import './growth-wave1-cro-funnel-fortress-20261127.law.test.mjs';
import './growth-wave2-interactive-ux-fortress-20261127.law.test.mjs';
import './growth-wave3-programmatic-seo-fortress-20261127.law.test.mjs';
import './growth-wave4-attribution-ops-fortress-20261127.law.test.mjs';
import './a-request-the-database-must-refuse-is-not-sent.law.test.mjs';
import './a-profile-post-count-asks-the-post-policy.law.test.mjs';
import './removed-pitch-decks-stay-gone.law.test.mjs';
import './trivia-ops-perf-timeout-laws.test.mjs';
import './trivia-wave5-spectator-club-laws.test.mjs';
import './trivia-wave5-stats-calendar-laws.test.mjs';
import './trivia-phase3-enhancements.test.mjs';
import './smarterdesign-standard.test.mjs';
import './diamond-store-smarterdesign.test.mjs';
import './trivia-hardening-audit.test.mjs';
import './trivia-phase4-polish.test.mjs';
import './trivia-phase5-launch-polish.test.mjs';
import './trivia-question-bank-cleanup-migration.test.mjs';
import './trivia-phase6-poker-truth-and-ux.test.mjs';
import './trivia-phase7-master-enhancements.test.mjs';
import './trivia-nightly-autoplay.test.mjs';
import './trivia-nightly-noshow-safety-net.test.mjs';
import './trivia-nightly-entered-alert-prompt.test.mjs';
import './trivia-email-reminder-and-digest.test.mjs';
import './trivia-nightly-fair-horse-field.test.mjs';
import './trivia-live-player-proof.test.mjs';
// 2026-12-17: the live PvP proof plays only as its isolated password-less fixture.
import './trivia-pvp-proof-uses-an-isolated-player.law.test.mjs';
import './vip-menu-check-uses-an-isolated-non-member.law.test.mjs';
import './trivia-pvp-horse-knowledge.law.test.mjs';
import './trivia-nightly-retention-screens.test.mjs';
import './trivia-daily-seat-ticket.test.mjs';
import './trivia-nightly-entry-push-mint.test.mjs';
import './trivia-verified-math-questions.test.mjs';
import './trivia-verified-math-refill.test.mjs';
import './trivia-no-repeat-policy.test.mjs';
import './trivia-followups-20261130.test.mjs';
import './trivia-pool-quality-20261201.test.mjs';
import './trivia-horse-gates-mint-first.test.mjs';
import './trivia-client-wiring-20261130.test.mjs';
import './trivia-integrity-guards-2026-11-30.test.mjs';
import './a-dropped-connection-is-not-a-stale-build.law.test.mjs';
import './render-marketplace-fixtures.test.mjs';
import './store-header-art-manifest.test.mjs';
import './the-live-stream-sdk-stays-off-pages-that-never-stream.law.test.mjs';
import './the-open-command-menu-paints-above-the-header.law.test.mjs';
import './the-global-header-is-rendered-once.law.test.mjs';
import './the-citation-box-loads-its-solver-on-demand.law.test.mjs';
import './a-toast-shows-even-when-its-animation-cannot-load.law.test.mjs';
import './otc-tier1-overlay-attribution-onetap-20261127.law.test.mjs';
import './otc-tier2-leak-finder-and-activation-20261127.law.test.mjs';
import './otc-tier2-bofu-compare-and-matchups-20261127.law.test.mjs';
import './otc-tier3-serp-schema-and-lifecycle-20261127.law.test.mjs';
import './otc-tier4-live-funnel-telemetry-20261127.law.test.mjs';
import './otc-tier4-reminder-sync-and-viral-loop-20261127.law.test.mjs';
import './otc-tier4-local-geo-conversion-20261127.law.test.mjs';
import './otc-tier4-100-matchups-and-live-drip-20261127.law.test.mjs';
import './otc-tier5-overlay-and-pwa-peak-20261128.law.test.mjs';
import './otc-tier5-metered-calc-and-magic-link-20261128.law.test.mjs';
import './otc-tier5-glossary-rules-bridges-20261128.law.test.mjs';
import './otc-tier5-day1-drip-and-bofu-switchers-20261128.law.test.mjs';
import './otc-tier6-calculator-ecosystem-20261128.law.test.mjs';
import './otc-tier6-day3-and-event-reminders-20261128.law.test.mjs';
import './otc-tier6-venue-video-conversion-20261128.law.test.mjs';
import './otc-tier6-attribution-and-full-funnel-20261128.law.test.mjs';
import './otc-forensic-all-phases-hardening-20261128.law.test.mjs';
import './otc-tier7-all-calculators-savebar-20261128.law.test.mjs';
import './otc-tier7-posthog-stability-and-ab-stats-20261128.law.test.mjs';
import './otc-tier7-habit-digest-vip-graduation-and-push-20261128.law.test.mjs';
import './otc-tier7-og-scorecards-and-150-matchups-20261128.law.test.mjs';
import './otc-tier8-returning-guest-and-day0-onboarding-20261128.law.test.mjs';
import './otc-tier8-preflop-quiz-and-venue-pulse-20261128.law.test.mjs';
import './otc-tier8-embeddable-widgets-and-tonight-hub-20261128.law.test.mjs';
import './otc-tier8-hand-paste-teaser-and-link-mesh-20261128.law.test.mjs';
import './otc-tier9-auth-og-sitemap-and-parity-20261128.law.test.mjs';
import './otc-forensic-tiers-1-to-9-hardening-20261128.law.test.mjs';
import './otc-tier10-freeroll-and-pnm-geo-conversion-20261128.law.test.mjs';
import './otc-tier10-learn-clusters-bridge-and-mesh-20261128.law.test.mjs';
import './otc-tier10-viral-og-scorecards-and-referral-share-20261128.law.test.mjs';
import './site-wide-payload-budget.test.mjs';
import './jarvis-photo-reader-removed.test.mjs';
import './an-internal-link-reaches-a-page.law.test.mjs';
import './preflop-vip-upsell-loads-on-demand.law.test.mjs';
import './every-internal-link-reaches-a-page-before-merge.law.test.mjs';
import './preflop-guest-save-prompt.law.test.mjs';
import './gto-chart-study-is-awarded.law.test.mjs';
import './bankroll-w4-cleanup.test.mjs';
import './world-roots-fetch-only-their-own-page.law.test.mjs';
import './client-bundles-never-import-node-crypto.law.test.mjs';
import './the-equity-calculator-loads-its-engine-on-demand.law.test.mjs';
import './the-build-compiles-in-a-worker.law.test.mjs';
import './a-module-name-is-unique-without-its-case.law.test.mjs';
import './the-mini-player-is-never-a-scroll-anchor.law.test.mjs';
import './bankroll-chart-ticks-in-display-currency.test.mjs';
import './repo-traps-stay-fixed.law.test.mjs';
import './vercel-build-test-deps-survive-vercelignore.law.test.mjs';
import './bankroll-restore-puts-links-back.test.mjs';
import './bankroll-access-follows-the-feature-matrix.test.mjs';
import './bankroll-accessibility.law.test.mjs';
import './bankroll-fx-rates.test.mjs';
import './no-crisp-edges-image-degradation.law.test.mjs';
import './no-tilde-in-ui-copy.law.test.mjs';
import './odds-calculator-sorting-and-spade.test.mjs';
import './equity-calculator-header-fixes.test.mjs';

import './mobile-header-never-faded.law.test.mjs';
import './below-header-offsets-use-the-measured-header.law.test.mjs';
import './usePersistedState.hydration.test.mjs';
import './training-game-answer-source.test.mjs';
// 2026-11-29: a solved row's spot type is read from its recorded solver node,
// so the two verified catalog spots are reachable, bounded to three hands a
// batch. The engine and route half (training-solved-spots-are-reachable) runs
// in npm run test:training:phase6-authority.
import './training-solver-spot-types.test.mjs';
// 2026-11-29: the trivia generation validators accept 2 to 6 options, the
// range the database and serving accept (184 live push/fold questions have 2).
import './trivia-validators-accept-two-to-six-options.test.mjs';
import './trivia-two-option-questions.test.mjs';
// 2026-11-30: Trivia server hardening - Nightly ledger refusal statuses, retired
// legacy write paths, nightly@2 rules and live treasury parity, never-repeat
// roster mirror, servable pool depth, dead workers generator, retired tick row.
import './trivia-server-hardening-20261130.test.mjs';
// 2026-12-01: Nightly acquisition - projected prize pool, noon and 7:30 PM
// invites, first Nightly free, Daily to Nightly links.
import './trivia-nightly-acquisition.test.mjs';
// 2026-12-01: Trivia hardening continuation - lobby projected pool & first
// Nightly free, Web Push TTLs for reminder/round-live/invites, entered-player
// device-push CTA, and v3-aware daily cron health.
import './trivia-nightly-hardening-20261201.test.mjs';
// 2026-12-01: Wave 1 forensic sweep - Nightly broadcast/results/timeout/slot/ITM/reminder/spectator,
// 1v1 PvP decision/rematch/challenge/release-gate/rank/timestamps, serverless seen-history, cron health.
import './trivia-wave1-nightly-pvp-hardening-20261201.test.mjs';
import './trivia-follow-player.test.mjs';
// 2026-12-01: Wave 2 forensic sweep - Arcade cash-out/stakePot recovery, Endless/Time-Attack/Mixed
// restart & auth-refresh safety, TriviaResult review/voided/authoritative payout, Lobby cache/routing,
// Achievements/Study/Stats/Leaderboard/Club-Nights/StreakFreeze/Admin-Pool hardening.
import './trivia-wave2-solo-lobby-hardening-20261201.test.mjs';
import './trivia-nightly-showup-report.test.mjs';
import './trivia-nextgen-upgrades-20261201.test.mjs';
import './trivia-tournament-live-deck.law.test.mjs';
import './trivia-lobby-cold-budget.law.test.mjs';
import './trivia-no-horse-wording-all-surfaces.law.test.mjs';
import './trivia-nightly-clock-name-late-arrival.law.test.mjs';
import './trivia-wave-a-conversion-ux-20261201.test.mjs';
import './trivia-wave-b-ops-rivalries-seo-20261201.test.mjs';
import './trivia-nightly-hub-countdown.law.test.mjs';
import './trivia-nightly-sweep-20261203.law.test.mjs';
import './trivia-wave-c-seo-ops-ux-resilience-20261202.test.mjs';
import './trivia-round-question-recap.test.mjs';
import './trivia-review-round-gate.law.test.mjs';
import './trivia-wave-d-scale-ux-coaching-ops-20261202.test.mjs';
import './trivia-wave-e-growth-speed-ux-ops-20261202.test.mjs';
import './trivia-wave-f-perf-seo-ux-ops-20261202.test.mjs';
import './trivia-forensic-hardening-laws-20261202.test.mjs';
import './training-chart-games-end-to-end.test.mjs';
import './training-chip-chair-short-stack-charts.test.mjs';
import './training-early-seat-short-stack-charts.test.mjs';
import './training-resteal-wars-charts.test.mjs';
import './training-pko-bounty-charts.test.mjs';
import './training-hardening-invariants.law.test.mjs';
import './pio-v31-spot-reader.test.mjs';
import './training-pio-v31-serving.test.mjs';
import './training-pio-recorded-source.test.mjs';
import './training-folded-cards-guard.test.mjs';
// 2026-12-01: gto_scenarios is filled only from pure cells of solved push/fold
// charts (source chart-solved-spot-v1), checked by an independent text-reading verifier.
import './trivia-gto-scenarios-solved-spots.test.mjs';
import './verification-console-layout.law.test.mjs';
// 2026-11-29: Poker Near Me reads "today" from the viewer's date or each
// venue's own zone, serves only listed rooms and current dates, asks for each
// weekend date exactly, and collapses cross-collector duplicate tournaments.
import './pnm-dates-and-tournament-feeds.test.mjs';
import './pnm-dates-client-surfaces.test.mjs';
// 2026-12-01: Poker Near Me discovery: game/stakes/buy-in/date search, follow
// alerts from the collectors' own inserts (never a poller, never twice),
// zero-result searches with a coarse place only, the city trip planner and
// next steps on every dead end (existing pages, never a redirect).
import './pnm-discovery-search-alerts-planner.test.mjs';
import './pnm-venue-page-reports-live-notes.test.mjs';
import './gsc-video-and-page-indexing-fortress-20261201.law.test.mjs';
import './gsc-next-phase-indexing-authority-fortress-20261201.law.test.mjs';
import './seo-universal-og-eeat-sitemaps-fortress-20261202.law.test.mjs';
// 2026-12-01: every workflow behind a required check runs on merge_group, so
// main can take a merge queue without it stalling or passing on a skipped job.
import './required-checks-run-in-the-merge-queue.law.test.mjs';
import './seo-aeo-perf-complete-fortress-20261202.law.test.mjs';
import './seo-phase2-hub-perf-fortress-20261202.law.test.mjs';
import './seo-forensic-hardening-20261203.law.test.mjs';
import './pnm-round4-hardening.law.test.mjs';
// 2026-12-02: Social media <-> live club cards, club floor panels, waitlist signup,
// PII redaction, and anti-regression wiring guards.
import './social-club-live-cards.law.test.mjs';
import './email-verification-unlocks-the-kingfish-signup-bonus.test.mjs';
// 2026-12-03: Full Poker Near Me <-> Club Commander <-> Social Clubs triangle
// integration, home-game address shield, .ics calendar, embed board, waitlist pill,
// and idempotent bankroll session sync.
import './pnm-commander-social-triangle.law.test.mjs';
import './marketplace-stacking-and-play-money-integrity.law.test.mjs';
// 2026-12-03: Meta pixel script bytes are outside every first-party mobile JS
// ceiling and have their own documented allowance.
import './meta-pixel-is-outside-the-first-party-js-budget.test.mjs';
// 2026-12-03: mobile signup friction and the six /learn strategy guides.
import './signup-mobile-friction-20261203.test.mjs';
import './learn-guides-in-sitemap-20261203.test.mjs';
// 2026-12-03: Wave 3 — synthetic club filtering, canonical slug resolution,
// High Hand / tournament overlay tickers, Wall-TV board, incremental Realtime
// delta patching, player rewards/self-exclusion, and live triangle canary.
import './wave3-tv-delta-compliance-cleanups.law.test.mjs';
import './wave4-tablecaptain-player-hub.law.test.mjs';
// 2026-12-03: GSC sitemap-indexing hygiene (zero-noindex sitemap contract,
// /hub/training/final-table-sim indexability + summary schema, article SSR 503 resilience,
// and dynamic sitemap empty-on-failure 503 guard).
import './sitemap-indexing-hygiene-20261203.law.test.mjs';
// 2026-12-05: paginated News & Video Library archive hubs, publish-time IndexNow
// auto-ping wiring, article editorial depth + CLS dims, and CWV payload hardening.
import './seo-indexation-archive-cwv-20261205.law.test.mjs';
// 2026-12-05: forensic SEO single-H1 on magazine, SERP meta description clamp,
// CLS image width/height across hubs/watch/training, and archive interactive UI.
import './forensic-seo-cls-heading-ui-20261205.law.test.mjs';
// 2026-12-03: International E.164 phone verification plus SMS, Voice Call, and WhatsApp OTP.
import './international-phone-verification.test.mjs';
// 2026-12-03: Wave G Trivia master upgrade laws (edge cache, jitter, 30 SEO quizzes, embeds, feeds, 4-color deck, ghosts, leak profile, admin reports & preflight).
import './trivia-wave-g-master-upgrade-laws-20261203.test.mjs';
// 2026-12-05: Post-Wave-G 4-agent forensic hardening & UI craft laws (hooks crash, MFA bypass, leak profile/offline study/integrity/ghost schemas, 4-color propagation, Nightly OG DTO & XFO /embed scoping).
import './trivia-forensic-hardening-laws-20261205.test.mjs';
// 2026-12-06: Scraper fleet runtime markers, pagination, API contract & UI hardening laws.
import './poker-near-me-scraper-fleet-hardening.law.test.mjs';
// 2026-12-06: World Hub hidden-tab polling guards, 15s live-club Realtime throttling, single-mount seat read, and social-media channel hygiene.
import './hub-background-polling-and-channels.test.mjs';
import './phase2-egress-pooling-resume.test.mjs';
import './phase4-pooling-and-cdn-egress.test.mjs';
import './phase3-cdn-and-storage-egress.test.mjs';
// 2026-12-06: Reddit ad landing at /start. The page, quiz, and short signup stay off every other route.
import './reddit-start-landing.test.mjs';
// 2026-12-06: Batched git cat-file --batch vercelignore parity speed/accuracy and crash triage/symbolication/canary guards.
import './check-vercelignore-parity-batch.test.mjs';
import './crash-triage-enrichment.test.mjs';
// 2026-12-07: GSC Dec 7 4xx/404 video watch & literal [param] redirects, Markdown canonical Link headers,
// geo-block crawler/Academy allowlists, and Zero-To-Hero Poker Academy SEO/GEO/AEO publication laws.
import './gsc-dec7-4xx-404-and-poker-academy-seo-geo-aeo.law.test.mjs';
// 2026-12-07: 22-item 4-wave GSC zero-warning VideoObject/Dataset/Series fortress, 20-course AEO,
// 52 .es.vtt Spanish tracks, 143-term Bilingual Lingo Hub, 1,500-page link mesh, AI tool API, compare, embed & viral bridges.
import './world-hub-22wave-academy-gsc-fortress.law.test.mjs';
// 2026-12-07: Phase 9 vanity 308 redirects, compare .md mirror, slim trilingual Lingo Hub with audio pronunciation,
// Felt Lab AEO/FAQ/Speakable, 5-spot embed widget, Hub edge caching & AI feed parity fortress.
import './world-hub-phase9-academy-cwv-ai-fortress.law.test.mjs';
// 2026-12-07: Phase 10 Vercel Hub edge Cache-Control overrides, slim Lingo SSR, Exam noindex,
// literal Embed Spot labels & HTTP Link Markdown alternate headers fortress.
import './world-hub-phase10-cwv-edge-academy-fortress.law.test.mjs';
// 2026-12-08: Phase 11 high-contrast Google SERP favicon + 2027 Tournament Series Schedule hubs fortress.
import './world-hub-phase11-2027-series-favicon-fortress.law.test.mjs';
// 2026-12-11: Phase 12 permanent 308 redirect for retired/blocked YouTube watch URLs (eliminates GSC 404 validation failures).
import './world-hub-phase12-zero-retired-watch-404.law.test.mjs';
// 2026-12-08: Nightly Trivia start batches full-bracket horse fill before trivia_tournament_start (incident a2a0351b).
import './trivia-nightly-start-batch-fill.law.test.mjs';
// 2026-12-11: Deep-dive 100% Trivia QA audit, 1 PM Matinee parity, validator/curation gates, live a11y, Lobby discovery & Club Nights hardening laws.
import './trivia-deep-audit-matinee-qa-hardening-laws-20261211.test.mjs';
// 2026-12-12: Wave H master upgrade laws (DB indexes/telemetry/highlights/digest RPCs, PLO bank & SEO expansion, bracket tree, OBS overlay, spaced repetition, PvP rematch, guest handoff, RUM & preflight canary).
import './trivia-master-wave-h-laws-20261211.test.mjs';
// 2026-12-12: Wave I forensic hardening & upgrade laws (anti-leak display-remapped community splits, settled-only highlights, operator telemetry actions & 2-option fix, cross-device Study SRS + Leak Drill, Daily & Mode server leaderboards, cross-Hub readiness/countdown, playable offline SEO quizzes, OBS alias routes & a11y/hydration fixes).
import './trivia-master-wave-i-laws-20261212.test.mjs';
// 2026-12-08: OWASP ZAP scan. The resolved next stays at or above the patched floor (16.0.0 - 16.4.4 is
// rated critical) and poweredByHeader stays false so getServerSideProps pages stop sending X-Powered-By.
import './the-shipped-next-is-patched-and-unadvertised.law.test.mjs';
// 2026-12-08: the OWASP ZAP build gate keeps its three outcomes (clean, High alert, could not tell).
import './zap-gate.test.mjs';
import './club-arena-retired-chip-routes.test.mjs';
import './club-arena-cashout-history-scope.test.mjs';
import './social-pages-owner-editable-columns.test.mjs';
import './link-preview-refuses-internal-addresses.test.mjs';
import './internal-ssr-token-is-not-the-service-key.test.mjs';
import './geeves-shared-cache-and-conversation-ownership.test.mjs';
import './shared-device-account-state.test.mjs';
import './admin-second-factor.test.mjs';
import './platform-admin-second-factor-everywhere.test.mjs';
import './admin-routes-verify-the-second-factor.law.test.mjs';
import './internal-routes-need-a-real-credential.test.mjs';
// 2026-12-08 security review, accounts lane: a staff position is linked only on a mailbox-proven email.
import './staff-link-requires-a-mailbox-proven-email.test.mjs';
// 2026-12-08: the text second factor is bound to its number; moving it needs the current factor.
import './second-factor-phone-change-needs-the-current-factor.test.mjs';
// 2026-12-08: text-code send and check limits are durable and survive a replaced code; 6-digit MFA codes.
import './sms-code-limits-survive-code-replacement.test.mjs';
// 2026-12-11 security lane X1: every paid code send passes the SMS pumping guard (countries, line types, durable caps); Twilio carries the codes (2026-12-19).
import './sms-send-guard-refuses-pumping.test.mjs';
// 2026-12-11 security lane X1: this app prefers its own named Supabase secret key over the shared legacy key.
import './supabase-secret-key-is-per-app.test.mjs';
// 2026-12-11 (security wave 2): hendonmob sync, drill-pack and the Academy assessment read as the caller; the row rules hold.
import './caller-token-routes-keep-to-their-own-rows.test.mjs';
// 2026-12-08: a staff claim code is spent once and wrong codes lock the account durably.
import './staff-claim-codes-lock-and-redeem-once.test.mjs';
// 2026-12-08 security review F4.3: a hand from an anonymous table reaches a player aliased
// (browser reads hand_history_for_viewer; service-role routes pass rows through the viewer rule).
import './anonymous-hands-reach-players-aliased.test.mjs';
import './hand-history-raw-readers-are-accounted-for.law.test.mjs';
// 2026-12-08 security review F5.10: messenger attachments are stored as paths and shown through signed URLs.
import './messenger-media-is-signed-not-public.test.mjs';
import './caller-owned-routes-act-as-the-caller.test.mjs';
import './browser-uploads-stay-in-the-uploaders-folder.test.mjs';
import './security-backlog-x3.test.mjs';
// 2026-12-08 (W3H): store, gift, intro-price and social-reward gates need a mailbox-proven email.
import './store-gates-need-a-mailbox-proven-email.test.mjs';
// 2026-12-08 (W3H): a password change mails the account's own address.
import './password-change-tells-the-account-address.test.mjs';
import './second-factor-proof-epoch-voids-older-proofs.test.mjs';
// 2026-12-11 (wave 2): the authenticator app (Supabase TOTP) is a second factor beside the text code.
import './authenticator-app-second-factor.test.mjs';
// 2026-12-08 (W3H): credentialed CORS only for origins we own (no registrable vercel.app pattern, no prod localhost).
import './cors-allows-only-origins-we-own.test.mjs';
// 2026-12-08 (W3H): shared secrets are header only and compared in constant time (cron, venue trigger, lobby images).
import './shared-secrets-are-header-only-and-constant-time.test.mjs';
// 2026-12-09 (W5H): GET /api/social/pages gives the owner view only to the verified owner and no owner id to anyone else.
import './social-pages-get-hides-the-owner-from-strangers.test.mjs';
// 2026-12-09 (W5H): the messenger link preview uses the resolved-address SSRF guard on every hop.
import './messenger-link-preview-refuses-internal-addresses.test.mjs';
// 2026-12-09 (W5H): admin load-test, security-audit and emergency-cleanup compare their secret in constant time.
import './admin-route-secrets-are-constant-time.test.mjs';
// 2026-12-09 (W5H): the second-factor cookies are signed with MFA_SESSION_SECRET only, never a fallback key.
// 2026-12-09 (W5H): a texted code is matched on the number AND the account that asked for it.
import './sms-codes-belong-to-the-account-that-asked.test.mjs';
// 2026-12-09 (W5H): the selection rule of the reviewed pre-#3794 reddit-start email backfill.
import './reddit-start-unproven-email-backfill-selection.test.mjs';
// 2026-12-10 (WH-D2 route audit, n to z): the central reward door pays only the action it verifies itself.
import './rewards-claim-pays-only-what-it-verifies.test.mjs';
// 2026-12-11: Poker Academy Tier 2 exact read-along timestamps, Commute Mode, Course 2 parity, offline completion queue, and bundle lightening.
import './academy-tier2-reader-sync-and-offline.test.mjs';
// 2026-12-10 (WH-D2): no signed-in account can create or close a table, or place one in a club, through the legacy engine routes.
import './engine-table-writes-are-retired.test.mjs';
// 2026-12-10 (WH-D2): the article proxy sandboxes every content type that can run script.
import './proxy-sandboxes-active-content.test.mjs';
// 2026-12-10 (WH-D2): the indexing webhook needs its secret on every deployment and submits only this site's URLs.
import './indexing-webhook-needs-its-secret-on-every-deployment.test.mjs';
// 2026-12-10 (WH-D2): Open Graph cards fetch a logo only from the platform's image hosts.
import './og-cards-fetch-only-platform-image-hosts.test.mjs';
// 2026-12-10 (WH-D2): the shared video analysis row cannot be replaced or steered by a signed-in caller.
import './video-analysis-shared-cache-is-not-caller-writable.test.mjs';
// 2026-12-10 (WH-D4 route audit, poker, training, promo): an operator write outside /api/admin and /api/horses needs the operator second factor.
import './operator-writes-outside-the-console-need-the-second-factor.test.mjs';
// 2026-12-10 (WH-D4): the five routes that pay a social reward ask for a proven mailbox, not account age alone.
import './social-rewards-need-a-mailbox-proven-email.test.mjs';
// 2026-12-10 (WH-D4): a promo code never pays more accounts than max_uses, and a VIP grant never shortens a membership.
import './promo-code-cap-and-vip-date-hold-under-concurrency.test.mjs';
// 2026-12-10 (WH-D4): three more machine secrets are compared in constant time.
import './machine-secrets-are-compared-in-constant-time-wh-d4.test.mjs';
// 2026-12-10 (WH-D4): public live game and referral answers carry no account id and no withheld address.
import './public-answers-do-not-carry-account-ids-wh-d4.test.mjs';
// 2026-12-10 (WH-D4): the venue review reward is paid by the capped award function, once per venue.
import './venue-review-reward-goes-through-the-capped-award-function.test.mjs';
// 2026-12-10 (WH-D4): deleting a post removes only storage objects in the author's own folder.
import './deleting-a-post-removes-only-the-authors-own-media.test.mjs';
// 2026-12-10 (WH-D6): signed-out telemetry writes have a durable cap; live game reports, reviews and review votes are bounded; signed-out leaderboards carry no account ids.
import './signed-out-writes-reports-votes-and-ids-are-bounded-wh-d6.test.mjs';
// 2026-12-10 (WH-D6): table chat staff actions are bound to the table's own club, and history follows the database read rule.
import './table-chat-staff-actions-are-bound-to-the-tables-club-wh-d6.test.mjs';
// 2026-12-10 (WH-D6): signed-out check-in leaderboards and venue schedules carry no account ids.
import './public-checkin-leaderboards-and-schedules-carry-no-account-ids-wh-d6.test.mjs';
// 2026-12-10 (WH-D7): public leaderboards and home game listings carry no account ids; venue names match literally; drill packs, custom training game ids and runout lookups are bounded; the table chat Dealer name is plain text.
import './public-leaderboards-like-filters-and-drill-pack-creators-wh-d7.test.mjs';
// 2026-12-10 (WH-E1): a seated player's table chat line saves, read from table_seats and written as the caller under the database insert rules.
import './table-chat-send-saves-a-seated-players-line-wh-e1.test.mjs';
// 2026-12-10 (WH-E1): a scored Training attempt starts no higher than the player's unlocked level, before any snapshot is written.
import './training-attempt-level-is-the-unlocked-level-wh-e1.test.mjs';
// 2026-12-10 (WH-E2): the Lows the 12-10 route audits left open: one shared training health probe, no development cron bypass, page post media bounded, no player 'system' messages, ensure-profile email from the token, durable model cost caps, a bounded MCP stream, no anon key on scraper health, no study group owner ids, public reads rate limited.
import './remaining-route-lows-are-closed-wh-e2.test.mjs';
// 2026-12-10 (W1-E): model routes bounded: no anonymous club logo images, durable per-account caps on the hand reader, GTO panel and video analysis, bounded live help and avatar prompts, review moderation fenced as untrusted data, MCP rate limited and batches capped.
import './model-routes-are-bounded-w1e.test.mjs';
import './satellite-award-messenger-dispatch.test.mjs';
// 2026-12-10 (WH-A): shared secrets go through the constant-time helper; the page viewer comes from the token; no credential text in the tree.
import './shared-secret-compares-go-through-the-constant-time-helper.test.mjs';
import './social-pages-viewer-comes-from-the-token.test.mjs';
import './no-credential-literals-in-the-tree.law.test.mjs';
// 2026-12-10 secret sweep: no Google API key literal in any tracked file, and
// the messenger location share reads its map key from the environment.
import './no-google-api-key-literals.law.test.mjs';
// 2026-12-10 (WH-A): deleting a page post removes only objects in the author's own folder.
import './deleting-a-page-post-removes-only-the-authors-own-media.test.mjs';
// 2026-12-10 (W2-B, ZAP mediums): script-src names inline scripts by hash, never
// 'unsafe-inline'/'unsafe-eval'; '*' CORS only on listed public routes, none with credentials.
import './inline-scripts-are-hashed-not-unsafe-inline.law.test.mjs';
import './cors-wildcards-are-public-and-credential-free.law.test.mjs';
import './no-inline-event-handler-attributes.law.test.mjs';
// 2026-12-10 (W3-C): service-role routes fail closed; session stats are bounded; portal hides DB errors.
import './session-stats-are-bounded.test.mjs';
import './proxied-apps-are-named-by-every-directive.test.mjs';
import './a-player-cannot-write-a-hand-into-hand-history.test.mjs';
import './a-stranger-cannot-open-another-clubs-table.test.mjs';
// 2026-12-11: the 121 route files checked only by pattern were read in full; what that found is pinned here.
import './route-readthrough-2026-12-11.test.mjs';
// 2026-12-11: the one-off mover for the 13 old public Messenger attachments and bankroll receipts.
import './move-old-public-files-private.test.mjs';
import './world-hub-phase13-ai-edge-ctr-fortress.law.test.mjs';
import './world-hub-phase14-complete-seo-aeo-fortress.law.test.mjs';
import './world-hub-phase15-best-players-cluster.law.test.mjs';
import './world-hub-phase16-multilingual-research-and-link-hygiene.law.test.mjs';
import './world-hub-phase18-us-tournaments-tours-series.law.test.mjs';
import './world-hub-phase19-complete-us-series-tours.law.test.mjs';
import './world-hub-phase20-homepage-pagerank-and-ai-manifests.law.test.mjs';
import './world-hub-phase21-forensic-hardening-and-wiring.law.test.mjs';
import './world-hub-phase22-md-mcp-cities-ics-embeds.law.test.mjs';
import './world-hub-phase23-click-to-user-conversion-engine.law.test.mjs';
// 2026-12-11: Shadow Ninja is the default poker avatar when a user does not select one.
import './default-poker-avatar-is-ninja.test.mjs';
import './world-hub-phase17-entity-and-category-hubs.law.test.mjs';
import './academy-seo-quick-check-and-digest.test.mjs';
// 2026-12-11 (Academy Tier 3 Lane C): guest Lesson 1 carryover, World Hub resume bar, fast-track offer, GTO training bridge, and anonymized coaching hand replayer.
import './academy-tier3-growth-and-coaching.test.mjs';
// 2026-12-12: World Hub allows Web Serial and USB only on /commander proxy routes.
import './commander-web-serial-policy.test.mjs';
// 2026-12-12: World Hub proxies /zxing/:path* to Club Commander so iPad ID PDF417 WASM never 404s.
import './commander-zxing-proxy.test.mjs';
// 2026-12-13: Club Commander member invite claim, club auto-connect, and post-auth profile photo redirect.
import './commander-member-invite.test.mjs';
// 2026-12-14: VIP signup promo (500 Diamonds + 25 chips) is earned by the $1 paid VIP signup, not phone verification alone.
import './vip-signup-promo-is-earned-by-the-dollar-signup.law.test.mjs';
// 2026-12-17: phone verification pays 500 Diamonds once, never a VIP month; no surface advertises a phone VIP month.
import './phone-verification-pays-diamonds-not-vip.law.test.mjs';
import './vip-promo-enhancements.law.test.mjs';
// 2026-12-17 (Dan: "$1 VIP ONLY COVERS EVERYTHING"): VIP is only ever bought; no promotion, promo code,
// bonus, referral or profile write grants VIP, and no copy advertises free VIP.
import './vip-is-only-ever-bought.law.test.mjs';
// 2026-12-18: asking for a phone code twice never spends the one already sent.
import './a-repeat-tap-never-kills-the-code-already-sent.law.test.mjs';
// 2026-12-18: the same for a sign-in (second factor) text code, on the route and on both screens.
import './a-repeat-tap-keeps-the-sign-in-code-already-sent.law.test.mjs';
// 2026-12-18: a location with no coordinates is never drawn, measured or saved as 0,0.
import './a-map-never-draws-a-location-without-coordinates.law.test.mjs';
// 2026-12-18: World Hub lock-free auth token fast-path, wakeup retry, recoverable Realtime, map/messenger crash guards, and warm-cache webpack memory collection.
import './world-hub-perf-and-crash-hardening.law.test.mjs';
// 2026-12-19: Club invite signup branding, real invite code, Google-first OAuth, SSR hydration, SMS prefill, one-tap sms: ticket handoff, Meta ViewContent retargeting, and cold-lead hardening.
import './invite-signup-branding.test.mjs';
// 2026-12-20: per-recipient messenger sends are paced, never duplicated, and reported honestly.
import './share-and-invite-sends-are-paced.law.test.mjs';
import './refused-writes-are-kept-and-sent.law.test.mjs';
// 2026-12-21: the messenger browser harnesses find the page's suffixed conversation channel.
import './messenger-harness-matches-the-page-channel.law.test.mjs';
// 2026-12-21: public routes fit a room of signed-out people on one network; signed-in players are counted by account.
import './public-routes-fit-a-shared-room.law.test.mjs';
// 2026-12-21: telemetry past its cap is sampled, not refused, and never sets off the refusal alert.
import './telemetry-is-sampled-not-refused.law.test.mjs';
// 2026-12-21: Training does not prefetch the 66.7 KB Leak Finder page on load.
import './training-does-not-prefetch-the-leak-finder.law.test.mjs';
import './many-players-at-full-pace-are-never-refused.law.test.mjs';
import './rajdhani-fallback-keeps-heading-lines.law.test.mjs';
// 2026-12-21: the Home Games join relay signs the caller's address so Commander never counts everyone on smarter.poker as one guesser.
import './home-games-relay-signs-the-caller.law.test.mjs';
// 2026-12-21: a draft another tab is typing is shown, never kept as this page's own draft (the stray "y").
import './messenger-tab-mirror-is-not-a-draft.law.test.mjs';
import './test-runs-do-not-write-telemetry.law.test.mjs';
import './quick-spot-drill-is-never-throttled.law.test.mjs';
import './bug-reports-are-counted-across-servers.law.test.mjs';
import './chip-offer-read-and-cashout-bulk-cancel-are-paced.law.test.mjs';
import './money-and-mail-caps-are-counted-across-servers.law.test.mjs';
import './invite-signup-hardening.law.test.mjs';
// 2026-12-19 (Route A): a personal signup link prefills the lead's name, email and phone.
import './a-personal-signup-link-prefills-the-lead.law.test.mjs';
// 2026-12-19: Keep /auth/signup and /auth/login mounted across shallow ?authError= cleanup, validate referral asset URLs, and guard Kings Club invite flow in real Chromium E2E.
import './auth-cancel-banner-and-asset-url-hardening.law.test.mjs';
// 2026-12-19: club invite ticket promo scoping, AES-256-GCM ?p= prefill tokens, direct bot OG preview, /auth/login invite parity, trust strip, social proof, geo Step 2, and IAB escape hatch.
import './invite-signup-funnel-polish.law.test.mjs';
// 2026-12-19: club-invited signups attach to the invited club immediately on signup (OAuth begin, Step 2, email OTP) and never fire false Independent User alerts.
import './club-invite-auto-attach-on-signup.law.test.mjs';
// 2026-12-19: require Poker Alias + Avatar before joining Kings Club, Step-2 geo chip, OTP auto-submit, IAB escape URL, login auto-join, verify-phone prefill cue, Step-2 recovery, CAPI KingsClubJoined, and safe self-heal.
import './kings-club-alias-avatar-and-conversion-hardening.law.test.mjs';

test('every guard in __tests__ is reachable by CI', () => {
    const here = fs.readFileSync(path.join(REPO, '__tests__', '_test-guards-exist.test.mjs'), 'utf8');
    const workflows = fs.readdirSync(path.join(REPO, '.github', 'workflows'))
        .filter((f) => f.endsWith('.yml') || f.endsWith('.yaml'))
        .map((f) => fs.readFileSync(path.join(REPO, '.github', 'workflows', f), 'utf8'))
        .join('\n');
    const pkg = fs.readFileSync(path.join(REPO, 'package.json'), 'utf8');

    const orphans = fs.readdirSync(path.join(REPO, '__tests__'))
        .filter((f) => f.endsWith('.test.mjs'))
        .filter((f) => f !== '_test-guards-exist.test.mjs')
        .filter((f) => !(f in CI_UNREACHABLE_ON_PURPOSE))
        .filter((f) => !workflows.includes(f) && !pkg.includes(f) && !here.includes(`'./${f}'`));

    assert.deepEqual(
        orphans,
        [],
        `${orphans.length} guard file(s) are executed by NOTHING - no workflow, no npm script, ` +
        `no import. A test CI never runs asserts nothing. Either import it above, add it to a ` +
        `workflow, or record it in CI_UNREACHABLE_ON_PURPOSE with a reason:\n  ` +
        orphans.join('\n  '),
    );
});
// Decoy credentials are refused with the normal 401 and alerted once per source per hour.
import './decoy-credentials.test.mjs';
// 2026-12-20: guessing lead phones, backup codes and promo codes is counted across all servers.
import './request-runaway-guard.law.test.mjs';
import './timed-callers-use-a-budgeted-route.law.test.mjs';
import './sensitive-guessing-is-durably-counted.law.test.mjs';
import './test-runs-do-not-write-rum-samples.law.test.mjs';
import './tests-do-not-depend-on-the-date.law.test.mjs';
import './tests-do-not-leak-process-state.law.test.mjs';
import './verified-accounts-are-counted-by-account.law.test.mjs';
// Provider account watch (security swarm item 2): read-only snapshot, recorded gaps, CRON_SECRET-only route.
import './provider-account-watch.test.mjs';
import './agents-merge-their-own-work.law.test.mjs';
// Trivia PvP adoption (ledger row 171): entry points, First Match Free and the Nightly invitation.
import './trivia-pvp-entry-points-first-match-free.law.test.mjs';
import './academy-w3-program-health-analytics.test.mjs';
// Security Wave 3: dead route cleanup, proxy/upload hardening, webhook replay, secret/PII redaction, provider-watch/auth alerts, LiveKit/push/LLM & fail-closed chaos.
import './wave3-routes-proxy-webhooks-redaction.test.mjs';
// Poker Near Me Phase 20: countsOnly projection, int4 clamping, shareable My Plan + conflict detection, calendar ARIA grid, Schedule TBA, and E2E/budget gates.
import './pnm-phase20-perf-ux-hardening.law.test.mjs';
// Poker Near Me Phase 21: 18 forensic root-cause fixes (webcal state abbr, ?plan= decode, time parser, ARIA grid hierarchy, tours reset, compare Null Island, API cache keys/clamping/route_id/total).
import './pnm-phase21-forensic-hardening.law.test.mjs';
// 2026-12-13: Supabase Postgrest builders implement PromiseLike (.then only, no .catch/.finally).
import './no-supabase-builder-catch.law.test.mjs';
// 2026-12-13: Vendored MemberDetailPanel PIN override, role parity, and 5xx/429 PIN preservation.
import './commander-member-detail-panel-hardening.test.mjs';
// 2026-12-13: World Hub <-> Club Commander shared sp_theme cookie, CSP-hashed theme bootstrap, and 44px Appearance drawer toggle.
import './world-hub-theme-sync.law.test.mjs';
// 2026-12-13: Real-time social live cash & tournament poker tables with black-rail felt, avatars, and chip stacks.
import './social-live-tables-tournaments.law.test.mjs';
// 2026-12-12 (Trivia Wave J 24-Hour Forensic Bug Hunt & Hardening): Postgrest thenable safety, 8 live SQL RPCs, OBS isolation, guest handoff, offline runner, unified SRS & PvP rematch.
import './trivia-master-wave-j-forensic-hardening-20261212.test.mjs';
import './trivia-master-wave-k-laws-20261212.test.mjs';
// Poker Near Me Phase 22: ICU cache, ETag 304 SWR, SQL date bounds, map bbox, Commander Compare/offline offerings, full player loop, Geo-SEO/AEO Markdown, and 8-route E2E gates.
import './pnm-phase22-ecosystem-perf-hardening.law.test.mjs';
// Poker Near Me Phase 23: Edge CDN headers, live-tables 15s snapshot cache, venueMeta logo dedup, ETag SWR rollout, Player Radar, Corridor ICS/offline, Commander deep links, and coverage-floor verification.
import './pnm-phase23-cdn-payload-player-loop.law.test.mjs';
// Phase 24: KINGS CLUB 25-chip invite auto-payout, email/SMS runner, tombstoned probe filter, email typo guard, and live canary hardening.
import './world-hub-phase24-kings-club-invites-and-cro-hardening.law.test.mjs';
// Phase 25: KINGS CLUB invite email Array-to fix, 72h reminder, 24h auto-invite, owner conversion alert, and /embed/series-2027 widget.
import './world-hub-phase25-kings-email-embed-cro.law.test.mjs';
// Phase 26: Dynamic city tournament CTR & lowest-buy-in FAQPage, /api/og/poker-iq share card, GOAT quiz SMS/share CTA, and admin KINGS CLUB invite funnel.
import './world-hub-phase26-ctr-og-admin-hardening.law.test.mjs';
// Phase 27: Dynamic state tournament CTR/FAQ, 1-click SmarterScheduleEmbedBox on state/city/2027 hubs, and KINGS CLUB invite funnel KPI strip in /admin/signup-health.
import './world-hub-phase27-state-ctr-embed-admin.law.test.mjs';
// Phase 28: GSC sibling-stop H1 disambiguation, Bing >=125c venue meta descriptions, and above-the-fold SmarterScheduleAlertBar on top Bing landing pages.
import './world-hub-phase28-gsc-canonical-bing-cro.law.test.mjs';
// Phase 29: Calculator & /learn above-the-fold CRO bars and 1-click zero-cookie embed backlink flywheel.
import './world-hub-phase29-calculator-cro-embed-flywheel.law.test.mjs';
// Phase 30: Above-the-fold CRO alert bars on all /compare/[slug] pages, /compare/decision-matrix, /freerolls, and /tools/rake-calculator.
import './world-hub-phase30-compare-freerolls-rake-cro.law.test.mjs';
// Phase 31: Above-the-fold CRO alert bars on all /rules/[slug], /glossary/[term], /learn/[topic], and flagship best-free comparison hubs.
import './world-hub-phase31-rules-glossary-learn-bestfree-cro.law.test.mjs';
// Phase 32: Above-the-fold CRO alert bars across all remaining 8 commercial best-free hubs and the master /tools hub.
import './world-hub-phase32-all-bestfree-tools-hub-cro.law.test.mjs';
// Phase 33: Above-the-fold CRO alert bars across poker-rooms state/city guides, poker-series guides, /games/[variant], and /learn/best-poker-players.
import './world-hub-phase33-rooms-guides-games-players-cro.law.test.mjs';
// Phase 34: Forensic hardening (series SSR alert bar parity, /poker-series/2027 alert bar, PNM ROUTE_META 120-160c descriptions, compact city tournament titles).
import './world-hub-phase34-forensic-hardening.law.test.mjs';
import './world-hub-phase35-36-seo-hygiene-and-tools-cro.law.test.mjs';
import './world-hub-phase37-universal-cro.law.test.mjs';
import './world-hub-phase43-activation-engine.law.test.mjs';
import './world-hub-phase44-retention-viral.law.test.mjs';
import './world-hub-phase45-md-and-flagship-cro.law.test.mjs';
import './world-hub-phase46-forensic-hardening.law.test.mjs';
import './world-hub-phase47-complete-cro-og-and-drift-guards.law.test.mjs';
import './world-hub-phase48-meta-budgets-poker-rooms-cro-and-under100.law.test.mjs';
import './training-wave-af-forensic-hardening.law.test.mjs';
// Poker Near Me Phase 24: Forensic root-cause fixes & permanent laws (live-tables bbox, Null Island guard, Report Outdated field mapping, cloud plan sync, events-calendar ?view=/?q= hydration, series SSR counts, LocationPage commander_enabled).
import './pnm-phase24-forensic-root-cause.law.test.mjs';
import './pnm-phase25-perf-intelligence-seo.law.test.mjs';
import './pnm-phase26-intelligence-a11y-seo.law.test.mjs';
import './pnm-phase27-forensic-hardening.law.test.mjs';
// 2026-12-15: Club Arena HubFrame suppresses framed UniversalHeader natively; OfflineBar and GuestConversionBar clear UniversalHeader.
import './global-header-chrome-layers.law.test.mjs';
// 2026-12-15: World Hub home (/hub) mounts no floating top-band resume/countdown bars under UniversalHeader.
import './hub-home-no-floating-header-bars.law.test.mjs';
// 2026-12-15: Messenger DOM reconciliation safety law (hardens Android Chrome NotFoundError removeChild).
import './messenger-dom-reconcile-safety.law.test.mjs';
import './world-hub-phase49-2day-forensic-hardening.law.test.mjs';
import './world-hub-phase50-bing-sitescan-zero-issues.law.test.mjs';
// 2026-12-17: Help links to the guide for the screen it was opened from.
// Imported so CHECK 8 runs it on every pull request.
import './help-links-to-the-guide-for-your-screen.law.test.mjs';
import './world-hub-phase51-53-commander-seo-and-polish.law.test.mjs';
import './world-hub-phase54-commander-funnel-and-roi.law.test.mjs';
import './world-hub-phase55-commander-b2b-and-sitemap-fortress.law.test.mjs';
import './world-hub-phase56-mcp-venue-funnel-and-blind-sheets.law.test.mjs';
import './world-hub-phase57-commander-benchmark-payouts-intl.law.test.mjs';
import './world-hub-phase58-commander-cities-and-canary.law.test.mjs';
import './world-hub-phase59-commander-growth-engine.law.test.mjs';
import './world-hub-phase60-intl-cities-tools-and-open-data.law.test.mjs';
import './world-hub-phase61-forensic-hardening.law.test.mjs';
// 2026-12-17: the field guides live on smarter.poker/guides; every guide
// routes, every internal link resolves, the copy matches its source digest.
// Imported here so CHECK 8 runs it on every pull request.
import './the-guides-live-on-smarter-poker.law.test.mjs';
// 2026-12-17: verified marketplace profiles are the company's and Club
// Commander's sameAs, from one list. Imported so CHECK 8 runs it.
import './listing-profiles-are-verified-and-wired.law.test.mjs';
// 2026-12-18: HubPageSummary has one #SmarterDesign dress on every page.
// Imported so CHECK 8 runs it on every pull request.
import './hub-page-summary-smarterdesign.law.test.mjs';
// 2026-12-18: PostgREST reruns a 40001 refusal with no limit. Imported so
// CHECK 8 runs it on every pull request.
import './a-stale-write-is-answered-once.law.test.mjs';
import './news-link-opens-the-full-story.law.test.mjs'; // Dan 2026-12-18: a news link shows the full story with no tap
import './workflows-never-read-runner-in-job-env.law.test.mjs'; // 2026-12-18: a rejected workflow file is a check that never runs
// 2026-12-18: the digest's BBJ rake and horse cash report plans with known dates.
import './digest-house-figures-plans-with-known-dates.law.test.mjs';
// 2026-12-18: operator anti-cheat reads real engine hand_history.actions[] and community_cards instead of nonexistent chips_invested/hand_name.
import './anti-cheat-reads-real-hand-history.law.test.mjs';
// 2026-12-19: Phase 4 Kings Club conversion, host ticket automation, Meta CAPI EMQ/auth fix, canary event_key fix, mobile /auth/* speed diet & hardening laws.
import './kings-club-conversion-suite.law.test.mjs';
// 2026-12-19: Hardening laws for /admin/signup-health, OperatorConsoleShell, PWA route resume, overlay/scroll-lock isolation, and host/owner signup alerts.
import './arena-onboarding-measurement.test.mjs';
import './signup-health-and-admin-pwa-hardening.law.test.mjs';
// 2026-12-20: Live-data audit 7-bug root-cause hardening (arena_avatar_url sync, all OAuth/OTP Step-2 enforcement, deferred email conversion + CAPI KingsClubJoined, club_joined accuracy, non-owner invite owner-alert suppression, birth_year backfill, Step-2 recovery invite forwarding).
import './kings-club-7bug-audit-hardening.law.test.mjs';
// 2026-12-20: Kings Club conversion overhaul (Route B phone match prefill, unnested 24h/72h lead follow-ups with encrypted ?p= URLs, ticket-queue live sync + reconciler + silent-failure alerts, Google OAuth provider fix + host auto-welcome DM, typo autofix + alias pills + IAB Google demotion + retargeting events, cached club pulse, historical Player... nudge, Ad-ID ROI leaderboard).
import './kings-club-conversion-overhaul-hardening.law.test.mjs';
// 2026-12-20: Wave 4 single-RPC real-human signup health, ad-to-signup automation, CAPI receipts, admin auth standardization, PwaUpdatePill, and synthetic-account drift guard.
import './wave4-ad-funnel-rpc-admin-hardening.law.test.mjs';
// 2026-12-21: Authoritative resolution for all 10 fn_ca_owner_page_kind operational alert sources + operational snake_case and digit/plural copy hardening.
import './operational-alert-resolution-and-copy.law.test.mjs';
// 2026-12-21 (Wave 3 CPU): Single-pass page-0 video catalog pagination, WeakMap channel registry coalescer, zero-catalog watch-page channel resolution, and bounded L1 public catalog cache.
import './video-library-single-pass-and-channel-registry-cache.law.test.mjs';
// 2026-12-21 (Wave 4 CPU): Video Library & Poker News cache coherency, single-flight SSR/API L1 coalescing, singleton server clients, page-0 single-pass counts, and Realtime initial-SUBSCRIBED coalescing.
import './wave4-video-news-cache-coherency-and-realtime-coalesce.law.test.mjs';
