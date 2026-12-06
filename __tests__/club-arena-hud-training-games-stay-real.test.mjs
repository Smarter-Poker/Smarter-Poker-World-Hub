// The Club Arena Smarter HUD's Leaks section (Player Stats) opens five World Hub training games by id:
// Club Arena src/services/playerHud/leaks/leakTraining.ts, docs/player-hud/LEAKS.md (2026-12-05).
// Club Arena's CI cannot read this repository, so this test is the only check that those ids still
// exist. If a game is renamed or retired here, change the id in Club Arena in the same change.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { getGameById } from '../src/data/TRAINING_LIBRARY.js';

const LINKED_BY_CLUB_ARENA = {
    'cash-003': 'Defense Matrix', // foldToCbetHigh
    'cash-007': '3-Bet Pots', // foldToThreeBetHigh, threeBetLow
    'bluff-catcher': 'Bluff Catcher', // showdownHigh
    'adv-012': 'MDF Defender', // showdownLow
    'mtt-001': 'Push/Fold Mastery', // shortShoveLow
};

test('every training game the Club Arena HUD links to still exists under the same id', () => {
    for (const [id, name] of Object.entries(LINKED_BY_CLUB_ARENA)) {
        const game = getGameById(id);
        assert.ok(game, `training game ${id} (${name}) is linked from the Club Arena HUD and must exist`);
        assert.equal(game.name, name, `training game ${id} changed name; check it still fits the HUD leak`);
    }
});

test('the play route those links use still exists', () => {
    assert.ok(existsSync(new URL('../pages/hub/training/play/[gameId].js', import.meta.url)));
});
