/**
 * WORLD HUB HOME - NO FLOATING TOP-BAND BARS UNDER GLOBAL HEADER (2026-12-15)
 *
 * Owner direction (Dan, 2026-12-15): remove the floating resume/countdown bars
 * that previously rendered on `pages/hub/index.js` at hardcoded `top: '54px'`
 * behind `UniversalHeader` (up to 168px tall on desktop), causing a blue/gray
 * sliver to peek out beneath the global header on `https://smarter.poker/hub`.
 *
 * Locks three permanent invariants:
 *   1. `pages/hub/index.js` mounts neither `AcademyContinueHubCard` nor
 *      `SeatTicketCountdownPill` (`hub-top-band`), nor any `54px` top-band
 *      offset state.
 *   2. The retired `AcademyContinueHubCard.jsx` component stays removed.
 *   3. `SeatTicketCountdownPill` remains mounted inline on TriviaLobby and
 *      TriviaConsole and never falls back to a hardcoded `'54px'` top offset.
 */
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => readFileSync(join(ROOT, rel), 'utf8');

test('pages/hub/index.js mounts no floating top-band bars underneath UniversalHeader', () => {
  const hubIndex = read('pages/hub/index.js');
  assert.doesNotMatch(
    hubIndex,
    /AcademyContinueHubCard/,
    'pages/hub/index.js must not import or render AcademyContinueHubCard',
  );
  assert.doesNotMatch(
    hubIndex,
    /SeatTicketCountdownPill/,
    'pages/hub/index.js must not import or render SeatTicketCountdownPill',
  );
  assert.doesNotMatch(
    hubIndex,
    /hub-top-band|seatTicketTopOffset|data-academy-hub-resume/,
    'pages/hub/index.js must not carry floating top-band overlay wiring',
  );
  assert.doesNotMatch(
    hubIndex,
    /useState\(\s*['"]54px['"]\s*\)/,
    'pages/hub/index.js must not hardcode a 54px top offset under UniversalHeader',
  );
  assert.equal(
    existsSync(join(ROOT, 'src/components/training/academy/AcademyContinueHubCard.jsx')),
    false,
    'AcademyContinueHubCard.jsx must remain deleted',
  );
});

test('SeatTicketCountdownPill stays inline on Trivia surfaces and clears --sp-header-height if positioned fixed', () => {
  assert.match(read('src/components/trivia/TriviaLobby.jsx'), /<SeatTicketCountdownPill\b/);
  assert.match(read('src/components/trivia/console/TriviaConsole.jsx'), /<SeatTicketCountdownPill\b/);
  const pill = read('src/components/trivia/SeatTicketCountdownPill.jsx');
  assert.doesNotMatch(
    pill,
    /['"]54px['"]/,
    'SeatTicketCountdownPill must never default to a hardcoded 54px top offset behind UniversalHeader',
  );
  assert.match(
    pill,
    /--sp-header-height/,
    'SeatTicketCountdownPill fixed top fallback must anchor to --sp-header-height',
  );
});
