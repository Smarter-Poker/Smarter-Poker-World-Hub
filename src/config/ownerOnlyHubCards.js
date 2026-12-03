/* ═══════════════════════════════════════════════════════════════════════════
   OWNER-ONLY WORLD HUB CARDS

   NO CARD IS OWNER-ONLY (Dan, 2026-12-02, BINDING): "UNHIDE TRIVIA GAMES, AND
   MAKE IT PUBLICALLY AVAILABLE TO EVERY ONE, UNHIDE ANY AND ALL WORLD HUB
   CARDS ... NOTHING SHOULD BE HIDDEN ANYMORE."

   History: Club Commander, Personal Assistant, Training and Trivia were
   hidden from every account except Dan's on 2026-10-11; Training was
   unhidden 2026-11-09; the rest were unhidden 2026-12-02. This list must
   stay empty. __tests__/owner-only-hub-cards.test.mjs fails if any card id
   is added back. A player's own Customize My Hub choices are theirs and are
   not affected by this file.
   ═══════════════════════════════════════════════════════════════════════════ */

export const OWNER_ONLY_HUB_CARD_IDS = Object.freeze([]);

// Dan's accounts. daniel@bekavactrading.com is the platform owner id used
// elsewhere (OWNER_OPERATIONAL_ID); danbek4545@gmail.com is his other login.
export const HUB_CARD_OWNER_USER_IDS = Object.freeze([
    '47965354-0e56-43ef-931c-ddaab82af765',
    '3bb71bfe-f723-427c-aac7-a853ba04a014',
]);

export function isHubCardOwner(userId) {
    return typeof userId === 'string' && HUB_CARD_OWNER_USER_IDS.includes(userId);
}

/** Card ids this user must not see. Empty for everyone since 2026-12-02. */
export function getOwnerOnlyHiddenCardIds(userId) {
    return isHubCardOwner(userId) ? [] : [...OWNER_ONLY_HUB_CARD_IDS];
}

/** Cards kept out of the recent row. Empty for everyone since 2026-12-02. */
export function getRecentWorldHiddenCardIds(userId) {
    return getOwnerOnlyHiddenCardIds(userId).filter((id) => id !== 'personal-assistant');
}
