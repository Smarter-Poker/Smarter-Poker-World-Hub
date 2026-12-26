// Step 2 can come after a player has started playing (CLAUDE.md 10.73). It offered
// them a random name and preselected the first portrait: one tap replaced both.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { chosenIdentity } from '../src/lib/signupProfileDetails.mjs';
import { recordWelcomeStep } from '../src/lib/welcomeProgress.mjs';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

test('a chosen name is kept; a placeholder is not a choice', () => {
    assert.deepEqual(chosenIdentity({ username: 'froggyxx420', arena_avatar_url: '/avatars/table/free_wizard@2x.webp' }), { username: 'froggyxx420', keepsAvatar: true });
    assert.deepEqual(chosenIdentity({ username: 'Nate669', arena_avatar_url: null }), { username: 'Nate669', keepsAvatar: false });
    for (const username of ['Player4ffd65fd1', 'player0ac855a3b', '', null]) assert.equal(chosenIdentity({ username, arena_avatar_url: '/avatars/free/lion.webp' }), null);
    assert.equal(chosenIdentity(null), null);
});

test('the server says what was chosen, and the form starts from it', () => {
    assert.match(read('pages/api/profile/signup-details.js'), /chosen = chosenIdentity\(held\);/);
    const signup = read('pages/auth/signup.js');
    assert.match(signup, /const suggested = chosen\?\.username \|\| suggestSignupAlias\(seedName\)/);
    assert.match(signup, /avatarUrl: chosen\?\.keepsAvatar \? '' : \(prev\.avatarUrl \|\| defaultAvatar\)/);
    // An empty portrait is never written: socialProfileValues leaves the held one alone.
    assert.match(read('src/lib/signupProfileDetails.mjs'), /\.\.\.\(cleanAvatarUrl \? \{ arena_avatar_url: cleanAvatarUrl \} : \{\}\)/);
});

test('the Hub asks for Step 2 whatever the phone says', () => {
    const hub = read('pages/hub/index.js');
    assert.match(hub, /const willAsk = !shownThisSession && \(owesDetails \|\| \(eligible && !dismissed && !skippedThisSession\)\);/);
    assert.match(hub, /if \(!eligible && !owesDetails\) return;/);
});

test('the opening is counted where it plays, and a lost count is sent once more', async () => {
    assert.match(read('pages/auth/signup.js'), /browserRecordFirstSignInOpening\(userId\);[\s\S]{0,160}recordWelcomeStep\('opening', \{ token: getAccessToken\(\) \}\)/);
    const run = async (...answers) => {
        let sent = 0;
        recordWelcomeStep('opening', { token: 't', retryMs: 1, fetchImpl: async () => { sent += 1; const answer = answers.shift(); if (!answer) throw new Error('offline'); return { status: answer }; } });
        await new Promise((resolve) => setTimeout(resolve, 30));
        return sent;
    };
    assert.equal(await run(200), 1);
    assert.equal(await run(401), 1, 'a refusal is an answer');
    assert.equal(await run(503, 200), 2);
    assert.equal(await run(), 2, 'never more than one retry');
});
