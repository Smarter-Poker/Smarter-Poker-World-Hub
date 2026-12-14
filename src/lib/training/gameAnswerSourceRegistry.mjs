/**
 * The Training answer-source classifier bound to the live registries: the
 * per-game solver contract and the scenario routing map. UI code asks this by
 * game id; the rules live in gameAnswerSource.mjs.
 */
import { pioQueryService } from '../../services/PIOQueryService.js';
import { getGameScenarioConfig } from '../../config/GameScenarioMap.ts';
import { createGameAnswerSourceResolver } from './gameAnswerSource.mjs';

import { isCatalogLesson } from './catalogLessons.mjs';

const pokerMath = Object.freeze({
  id: 'concepts_only',
  label: 'Poker Math',
  startNote: 'Calculate With The Given Numbers. Each Answer Applies To The Stated Assumptions.',
});

export function getGameAnswerSource(gameId) {
  return isCatalogLesson(gameId) ? pokerMath : resolveSource(gameId);
}

const resolveSource = createGameAnswerSourceResolver({
  getGameConfig: (gameId) => pioQueryService.getGameConfig(gameId),
  getScenarioConfig: (gameId) => getGameScenarioConfig(gameId),
});
