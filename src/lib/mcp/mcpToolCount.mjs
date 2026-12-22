/**
 * Browser-safe single source of truth for the public Smarter.Poker MCP tool count.
 * Kept free of node:* imports so client pages (e.g. pages/facts.js -> pages/api/ai/facts.js)
 * can bundle it cleanly in Next.js webpack builds.
 * Verified against MCP_TOOLS.length by __tests__/world-hub-phase61-forensic-hardening.law.test.mjs.
 */
export const MCP_TOOLS_COUNT = 74;
