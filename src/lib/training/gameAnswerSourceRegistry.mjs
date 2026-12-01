/**
 * The Training answer-source classifier bound to the live registries: the
 * per-game solver contract and the scenario routing map. UI code asks this by
 * game id; the rules live in gameAnswerSource.mjs.
 */
import { pioQueryService } from '../../services/PIOQueryService.js';
import { getGameScenarioConfig } from '../../config/GameScenarioMap.ts';
import { createGameAnswerSourceResolver } from './gameAnswerSource.mjs';

export const getGameAnswerSource = createGameAnswerSourceResolver({
  getGameConfig: (gameId) => pioQueryService.getGameConfig(gameId),
  getScenarioConfig: (gameId) => getGameScenarioConfig(gameId),
});
