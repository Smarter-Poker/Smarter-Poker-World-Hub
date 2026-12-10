// Owner, 2026-12-05: Club Arena's Add Chips opens a message to the player's
// upline agent with "I Would Like To Add Some More Chips Please" in ghost
// writing the player can touch to use, or type their own.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const input = readFileSync(new URL('../src/components/messenger/MessageInput.js', import.meta.url), 'utf8');
const page = readFileSync(new URL('../pages/hub/messenger.js', import.meta.url), 'utf8');
const start = readFileSync(new URL('../pages/api/messenger/start-conversation.js', import.meta.url), 'utf8');

test('the suggestion is ghost writing that a tap puts in the box and never sends', () => {
  assert.match(input, /suggestion = ''/);
  assert.match(input, /!String\(text \|\| ''\)\.trim\(\) && !pendingMedia/);
  assert.match(input, /onClick=\{\(\) => \{ setText\(ghostSuggestion\); inputRef\.current\?\.focus\(\); \}\}/);
  assert.match(input, /placeholder=\{pendingMedia \? 'Add A Caption\.\.\.' : ghostSuggestion \|\| 'Aa'\}/);
  const chip = input.slice(input.indexOf('data-message-suggestion'), input.indexOf('{ghostSuggestion}\n'));
  assert.doesNotMatch(chip, /onSend/);
});

test('the messenger shows it only in the thread with the linked recipient', () => {
  assert.match(page, /const \{ recipientId, suggest \} = router\.query;/);
  assert.match(page, /suggestion=\{linkSuggestion && activeConversation\.otherUser\?\.id === linkSuggestion\.recipientId \? linkSuggestion\.text : ''\}/);
});

test('a player and their club agent open a direct thread, not a buried request', () => {
  assert.match(start, /async function isClubAgentPair\(supabase, userId, otherUserId\)/);
  assert.match(start, /\.eq\('user_id', userId\)\.eq\('agent_id', otherUserId\)/);
  assert.match(start, /\.eq\('user_id', otherUserId\)\.eq\('agent_id', userId\)/);
  // 2026-12-10: an unreadable friendship is refused (503) above this line, so it is no longer "friends".
  assert.match(start, /if \(friendship === null\) \{\s*return res\.status\(503\)/);
  assert.match(start, /const areFriends = friendship \|\| agentPair === true;/);
  // Blocking is still checked first.
  assert.ok(start.indexOf('isBlockedEitherWay(supabase, user.id, otherUserId)') < start.indexOf('isClubAgentPair(supabase, user.id, otherUserId)'));
});
