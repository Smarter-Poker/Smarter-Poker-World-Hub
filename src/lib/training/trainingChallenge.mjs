import { resolveArenaPresetForGame } from './trainingPresets.mjs';
import { reviewedGameId } from './trainingReviewCoverage.mjs';

// Use only the catalog preset. Personal filters and private hands never
// travel with a duel or a study-room link.
export function challengeRequest(gameId, sessionId) {
  if (!reviewedGameId(gameId) || !/^[a-zA-Z0-9_-]{8,100}$/.test(sessionId || '')) return null;
  const { variant, format, bettingStructure } = resolveArenaPresetForGame(gameId);
  const query = new URLSearchParams({ gameId, level: '1', count: '10', createDuel: '1', sessionId });
  if (variant) query.set('variant', variant);
  if (format) query.set('format', format);
  if (bettingStructure) query.set('bettingStructure', bettingStructure);
  return '/api/training/batch-preload?' + query;
}

// The server owns the locked sequence and verifies the signature at play
// time. Do not keep any preloaded questions or compute scores in the lobby.
export function challengeLinks(gameId, sessionId, response) {
  const duel = response?.duel;
  if (!reviewedGameId(gameId) || !sessionId || response?.success !== true || response.gameId !== gameId
    || response.sessionId !== sessionId || response.sessionKind !== 'custom'
    || response.targetHands !== 10 || response.count !== 10 || duel?.gameId !== gameId
    || duel.variant !== (resolveArenaPresetForGame(gameId).variant || 'nlh')
    || duel.role !== 'challenger' || duel.level !== 1 || duel.targetHands !== 10
    || !Array.isArray(duel.questionIds) || duel.questionIds.length !== 10
    || !duel.questionIds.every(id => typeof id === 'string' && id.trim())
    || new Set(duel.questionIds).size !== 10 || !/^duel_[a-zA-Z0-9]{1,24}$/.test(duel.duelId)
    || typeof duel.duelToken !== 'string' || duel.duelToken.length < 16 || duel.duelToken.length > 8192
    || !/^[\w-]+\.[\w-]+$/.test(duel.duelToken)) return null;
  // Minting has no duel id in its attempt config. Each player needs a
  // distinct, stable session for the config that now includes that id.
  const arena = duelRole => {
    const session = duelRole + '_' + duel.duelId;
    const query = new URLSearchParams({
      level: '1', source: 'pvp-duel', duelRole, duelToken: duel.duelToken,
      session, sessionId: session, variant: duel.variant,
    });
    return '/hub/training/arena/' + gameId + '?' + query;
  };
  return {
    play: arena('challenger'),
    invite: 'https://smarter.poker' + arena('opponent'),
    scores: '/hub/training/pvp-lobby?duelToken=' + encodeURIComponent(duel.duelToken),
  };
}

export function studyRooms(gameId, response) {
  if (!reviewedGameId(gameId) || !response?.success || !Array.isArray(response.groups)) return null;
  const pinSpot = '/hub/training/arena/' + gameId + '?start=1&hands=10&source=study-group-share';
  return response.groups.filter(group =>
    group?.joined === true && typeof group.name === 'string' && group.name.trim()
    && /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(group.id)
  ).map(({ id, name }) => ({
    id, name, href: '/hub/training/study-group?' + new URLSearchParams({ roomId: id, pinSpot }),
  }));
}
