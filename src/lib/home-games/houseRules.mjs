// The pinned House Rules block on a Home Game's community page. Rules are
// written per game (`special_rules`), so the block shows the rules of the next
// game that has any, shortened to a few lines until the player expands it.

export const RULES_PREVIEW_LINES = 3;
export const RULES_PREVIEW_CHARS = 220;

/** `games` is the schedule in start order. Null when no upcoming game has rules. */
export function pinnedHouseRules(games) {
  for (const game of Array.isArray(games) ? games : []) {
    const text = typeof game?.special_rules === 'string' ? game.special_rules.trim() : '';
    if (!text) continue;
    const lines = text.split(/\r?\n/);
    let preview = lines.slice(0, RULES_PREVIEW_LINES).join('\n');
    if (preview.length > RULES_PREVIEW_CHARS) preview = preview.slice(0, RULES_PREVIEW_CHARS).trimEnd();
    const long = preview.length < text.length;
    return { gameId: game.id, title: game.title || 'Poker Night', text, preview: long ? preview + '...' : text, long };
  }
  return null;
}
