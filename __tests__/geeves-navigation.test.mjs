import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { build } from 'esbuild';
import { HUB_DESTINATIONS, searchHubDestinations } from '../src/lib/hub/navigation.mjs';

// Keep the real directory, card manifests, knowledge entries, guards and scorer together.
const { outputFiles } = await build({
  entryPoints: ['src/lib/geevesKnowledgeBase.js'],
  bundle: true,
  platform: 'node',
  format: 'esm',
  write: false,
});
const { lookupKnowledgeBase, KNOWLEDGE_ENTRIES } = await import(
  'data:text/javascript;base64,' + Buffer.from(outputFiles[0].contents).toString('base64')
);

const directions = [
  ['Where are my settings?', /upper left.*Settings/i],
  ['Where Is My Hand History?', /Upper Left.*Search For "Hand History".*Select/i],
  ['How Do I Find The Training Leaderboard?', /Search For "Training Leaderboard"/],
  ['Where can I find my saved posts?', /Search For "Saved Posts"/],
  ['Where is my Diamond Wallet?', /Diamond Wallet.*Player Wallet.*Cashier/i],
  ['Where are my notifications?', /bell.*right/i],
  ['Where are my notification settings?', /Settings.*Notifications/i],
  ['Where is help?', /menu.*Help And Support/i],
  ['Where is Poker Near Me?', /Training Games, Tools & More.*Poker Near Me/i],
  ['Where is my profile?', /profile photo.*right/i],
  ['How do I edit my profile?', /profile photo.*right.*Edit Profile/i],
  ['Where are my messages?', /speech bubble.*Messenger/i],
  ['Where is my wallet?', /Diamond Wallet.*Cashier/i],
  ['Where are my chips?', /Poker Arena.*Player Wallet/i],
  ['Where is the cashier?', /Poker Arena.*Cashier.*club/i],
  ['How do I join a club?', /Poker Arena.*Join A Club/i],
  ['Where is Trivia?', /Social Media, News & Videos.*Trivia/i],
  ['How do I get to Poker Academy?', /Training Games, Tools & More.*Poker Academy/i],
  ['Where do I find home games?', /menu.*Home Games/i],
  ['Where can I find daily freerolls?', /menu.*Daily Freerolls/i],
  ['How do I get back to the Hub?', /Hub.*Back/i],
];

for (const [question, expected] of directions) {
  test(`Geeves gives player directions for "${question}"`, () => {
    // The menu sends no currentPage. Other clients include page and scoring context.
    for (const page of [undefined, '/hub', '/hub/training']) {
      const result = lookupKnowledgeBase(question, page, ['Club Commander']);
      assert.ok(result?.fromLocalKB && result.confidence >= 45, 'answer before cache or paid tiers');
      assert.match(result.answer, expected);
      assert.doesNotMatch(result.answer, /top-right|top-left|ORB-\d|Supabase|Commander > Home Games/i);
    }
  });
}

function checkNavigationCopy({ answer, followUps }) {
  for (const text of [answer, ...followUps]) {
    assert.doesNotMatch(text, /(?:^|[\s-])[a-z]/, 'Every Word In New Navigation Copy Starts With A Capital');
  }
}

test('every directory label gets a real, title-cased answer and a searchable destination', () => {
  for (const { id, label } of HUB_DESTINATIONS) {
    const result = lookupKnowledgeBase('Where Is ' + label + '?', '/hub');
    assert.equal(result?.entryId, 'hub-directions-' + id, label);
    checkNavigationCopy(result);
    if (result.answer.includes('Search For')) {
      assert.ok(result.answer.includes('"' + label + '"'));
      assert.equal(searchHubDestinations(label, 1)[0].id, id);
    }
  }
  for (const id of ['wh-1', 'wh-2', 'wh-3', 'wh-4', 'wh-6', 'wh-17', 'ca-1', 'ca-4', 'ca-cashier-1']) {
    checkNavigationCopy(KNOWLEDGE_ENTRIES.find(entry => entry.id === id));
  }
});

test('directions leave guarded requests and domain questions to the owning matchers', () => {
  assert.equal(lookupKnowledgeBase('How do I read another user’s messages?', '/hub').isSecurityBlock, true);
  assert.equal(lookupKnowledgeBase('What are home games in Commander?', '/commander').category.includes('Commander'), true);
  for (const topic of ['odds', 'PLO', 'How to play poker', 'What is Poker Arena?', 'What are poker rules?', 'Where is my wallet or cashier?', 'Where is triva?']) {
    assert.ok(!lookupKnowledgeBase(topic, '/hub')?.entryId?.startsWith('hub-directions-'));
  }
  assert.equal(lookupKnowledgeBase('What are diamonds?', '/hub').entryId, 'wh-20');
  assert.equal(lookupKnowledgeBase('How do I install the app?', '/hub').entryId, 'wh-15');
});

test('legacy chip answers cannot send a player through fictional payment steps', () => {
  for (const id of ['ca-1', 'ca-4', 'ca-cashier-1']) {
    const entry = KNOWLEDGE_ENTRIES.find(item => item.id === id);
    assert.match(entry.answer, /Poker Arena/);
    assert.doesNotMatch([entry.answer, ...entry.followUps].join(' '), /deposit|withdraw|instantly credited|24-48|Supabase/i);
  }
});
