/* ═══════════════════════════════════════════════════════════════════════════
   LIVE HELP — Barrel export
   ═══════════════════════════════════════════════════════════════════════════ */

export { useLiveHelp, AGENTS } from './useLiveHelp';
export type { Agent, Message } from './useLiveHelp';
// LiveHelpPanel is not re-exported: UniversalHeader loads it on first open, and
// one re-export here puts it back on every page.
