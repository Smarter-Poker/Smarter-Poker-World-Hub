import { UUID_SHAPE_RE } from './uuidShape.mjs';
// Any 8-4-4-4-12 hex id: see uuidShape.mjs for why the strict RFC-4122 shape is wrong here.
const UUID_RE = UUID_SHAPE_RE;

export function isPersistedEndlessHighScoreProjection(value) {
    return value?.status === 'persisted'
        && Number.isInteger(value.highScore)
        && value.highScore >= 0
        && Number.isInteger(value.verifiedCorrect)
        && value.verifiedCorrect >= 0
        && value.highScore >= value.verifiedCorrect
        && typeof value.improved === 'boolean'
        && typeof value.replayed === 'boolean'
        && typeof value.projectionId === 'string'
        && UUID_RE.test(value.projectionId);
}

export function isIneligibleEndlessHighScoreProjection(value) {
    return value?.status === 'ineligible'
        && value.reason === 'historical_run_boundary_overrun'
        && value.highScore === null
        && value.improved === false;
}

export function isTerminalEndlessHighScoreProjection(value) {
    return isPersistedEndlessHighScoreProjection(value)
        || isIneligibleEndlessHighScoreProjection(value);
}
