// Nightly Trivia: an entered player whose device cannot receive the 7:57 PM CT
// reminder is asked, right after entering, to turn alerts on.
//
// 2026-12-04: a player entered at 6:07 PM CT, the reminder fired on time but was
// skipped (`skipped_no_subscription`) because the account had no push
// subscription, and the player was a Round 1 no-show. 3 of 6 reminders sent
// Dec 2-5 were skipped the same way.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const prompt = read('src/components/trivia/tournaments/NightlyEnteredAlertPrompt.jsx');
const page = read('pages/hub/trivia/tournaments.js');

test('the tournament page shows the alert prompt to entered players before the start', () => {
    assert.match(page, /import NightlyEnteredAlertPrompt from '..\/..\/..\/src\/components\/trivia\/tournaments\/NightlyEnteredAlertPrompt';/);
    assert.match(page, /viewState === 'entered' \? <NightlyEnteredAlertPrompt tournamentId=\{tournamentId\} \/> : null/);
});

test('the prompt covers every way a device can miss the reminder', () => {
    const modeFn = prompt.slice(prompt.indexOf('export function nightlyAlertPromptMode'), prompt.indexOf('function readDismissed'));
    assert.match(modeFn, /if \(iosNeedsInstall\) return 'ios_install';/);
    assert.match(modeFn, /if \(permission === 'denied'\) return 'blocked';/);
    assert.match(modeFn, /if \(permission === 'granted' && subscribed\) return 'none';/);
    assert.match(modeFn, /return 'enable';/, 'never-asked and granted-without-subscription both offer the enable button');
});

test('alerts are enabled only from a direct tap, never on mount', () => {
    const effect = prompt.slice(prompt.indexOf('useEffect('), prompt.indexOf('if (mode !== \'done\''));
    assert.doesNotMatch(effect, /enablePush\(|requestPermission/);
    assert.match(prompt, /const handleEnable = async \(\) => \{[\s\S]*await enablePush\(\);/);
    assert.match(prompt, /onClick=\{handleEnable\}/);
});

test('a failed enable never shows success and a refusal shows the recovery steps', () => {
    const handler = prompt.slice(prompt.indexOf('const handleEnable'), prompt.indexOf('if (mode === \'done\') {'));
    assert.match(handler, /if \(result\?\.ok\) \{\s*setMode\('done'\);/);
    assert.match(handler, /=== 'denied'\) \{\s*setMode\('blocked'\);/);
    assert.match(handler, /setNote\(/);
});

test('the prompt has no emoji and keeps 44px touch targets', () => {
    assert.doesNotMatch(prompt, /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u);
    assert.match(prompt, /minHeight: '44px'/);
});
