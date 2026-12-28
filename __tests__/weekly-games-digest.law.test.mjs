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

test('one switch opens the form, the menu rows and the send, and it is off by default', () => {
    const lib = read('src/lib/retention/weeklyGamesSwitch.mjs');
    assert.equal((lib.match(/NEXT_PUBLIC_WEEKLY_GAMES_EMAIL === 'on'/g) || []).length, 2);
    assert.match(read('pages/hub/weekly-games.js'), /\{WEEKLY_GAMES_EMAIL_ON \? <form/);
    assert.match(read('pages/api/retention/weekly-games-subscribe.js'), /if \(!weeklyGamesEmailOn\(\)\) return res\.status\(503\)/);
    const menus = read('src/config/hamburgerMenus.js');
    const rows = menus.match(/.*'\/hub\/weekly-games'.*/g);
    assert.equal(rows.length, 2);
    for (const row of rows) assert.match(row, /WEEKLY_GAMES_EMAIL_ON \?/);
    assert.doesNotMatch(read('vercel.json') + read('scripts/openclaw-cron-dispatcher.py'), /WEEKLY_GAMES_EMAIL/, 'nothing in the repository turns it on');
});

test('the address a stranger types is counted, whoever asks', () => {
    const route = read('pages/api/retention/weekly-games-subscribe.js');
    assert.match(route, /limitAddress: \(email\) => applyDurableRateLimit\(client, res, weeklyGamesAddressLimit\(hashConfirmToken\(email\)\)\)/);
    assert.match(read('src/lib/account/earnPrivacyRows.mjs'), /await forgetWeeklyGamesSubscriber\(supabase, userId\)/);
});
