// Single canonical list of catalog games whose default variant is PLO4.
// Never duplicate this list in API routes, concept generators, or leak analyzers:
// cash-015 (Overbetting) is NLH PioSOLVER (overbets are illegal in Pot-Limit Omaha).
export const DEFAULT_PLO4_GAME_IDS = Object.freeze(['cash-005']);

export function isDefaultPlo4Game(gameId) {
  return DEFAULT_PLO4_GAME_IDS.includes(String(gameId || '').trim().toLowerCase());
}
