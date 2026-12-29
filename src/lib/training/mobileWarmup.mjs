import { pokerDNA } from './skillReview.mjs';
import { TRAINING_LIBRARY } from '../../data/TRAINING_LIBRARY.js';
import { reviewedStudyChoices } from './curriculumLite.mjs';
import { reviewedGameId } from './trainingReviewCoverage.mjs';

// A fixed bank can be selected by score. It cannot be filtered to the seat,
// street or variant of a different hand. Rank the same reviewed banks as Study
// Plan and let the arena supply each game's own preset and signed questions.
export function mobileWarmup(playable, sessions) {
  const available = new Set(Array.isArray(playable) ? playable.map(game => game?.id) : []);
  const games = TRAINING_LIBRARY.filter(game =>
    available.has(game.id) && !game.vipOnly && reviewedGameId(game.id));
  if (!games.length) return null;

  const choices = reviewedStudyChoices(games, sessions);
  const suggested = pokerDNA(sessions, { games }).suggested;
  const review = suggested ? { game: suggested.game, score: suggested } : choices.find(({ score }) => score && score.correct < score.total);
  // A first visit, an unavailable history, and an all-correct history never
  // establish a weakness. Offer an unplayed drill when possible.
  const choice = review || choices.find(({ game, score }) => !score && game.id === 'cash-002')
    || choices.find(({ score }) => !score) || choices[0];
  const { game, score } = choice;
  return {
    game,
    title: game.exerciseTitle || game.name,
    subtitle: suggested?.reason === 'due' ? 'Ready For Review' : review ? `${score.correct} Of ${score.total} Correct Recently` : '10 Questions',
    basis: review ? 'recent-score' : 'daily-warmup',
    // Batch preload signs ten as a short custom session. Other small counts
    // would open a full campaign round and change what the player agreed to.
    overrides: { questionsCount: 10 },
  };
}
