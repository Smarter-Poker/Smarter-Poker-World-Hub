/**
 * Weekly Games is scheduled on Open Claw, stores opt-in off profiles,
 * and never adds a pages/api/cron file or a vercel.json cron.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');

test('weekly games digest is an Open Claw job outside pages/api/cron', () => {
    const dispatcher = read('scripts/openclaw-cron-dispatcher.py');
    assert.match(dispatcher, /\/api\/retention\/weekly-games-digest/);
    assert.match(dispatcher, /day_of_week='wed', hour=15, minute=10/);
    assert.match(dispatcher, /day_of_week='wed', hour=16, minute=10/);
    const vercel = read('vercel.json');
    assert.equal(vercel.includes('weekly-games-digest'), false);
    const digestRoute = read('pages/api/retention/weekly-games-digest.js');
    assert.match(digestRoute, /handleWeeklyGamesCron/);
});

test('weekly games mail imports the postal address and does not retype it', () => {
    const source = read('src/lib/retention/weeklyGamesDigest.mjs');
    assert.match(source, /from '\.\.\/email\/postalAddress\.mjs'/);
    assert.equal(source.includes('9624 Cicero'), false);
    assert.match(source, /List-Unsubscribe-Post/);
});

test('the public page captures city, radius, and logged-out email', () => {
    const page = read('pages/hub/weekly-games.js');
    assert.match(page, /Weekly Games Near You/);
    assert.match(page, /Send Confirmation/);
    assert.match(page, /weekly-games-email/);
    assert.match(page, /\/api\/retention\/weekly-games-subscribe/);
    assert.match(read('__tests__/global-header-approved.test.mjs'), /files\.length, 341/);
    assert.match(read('__tests__/global-header-approved.test.mjs'), /\/hub\/weekly-games/);
});
