// LAW: the messenger browser harnesses find the page's conversation channel.
// 2026-12-21: pages/hub/messenger.js joins `conversation:<id>:<random suffix>`,
// but the continuity harness looked for the unsuffixed name exactly, found no
// socket, and its "a new message arrives while reading" case could not run.
// Both harnesses now share scripts/lib/messengerChannelTopic.cjs; this law ties
// that rule to the name the page really builds.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { isConversationTopic } = require('../scripts/lib/messengerChannelTopic.cjs');
const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const ID = '00000000-0000-4000-8000-000000000003';

test('the rule accepts the page channel with and without its suffix, and nothing else', () => {
    assert.equal(isConversationTopic(`realtime:conversation:${ID}`, ID), true);
    assert.equal(isConversationTopic(`realtime:conversation:${ID}:k3x9ab`, ID), true);
    assert.equal(isConversationTopic(`realtime:conversation:${ID}0`, ID), false, 'another conversation whose id starts the same');
    assert.equal(isConversationTopic(`realtime:conversation:00000000-0000-4000-8000-000000000004:k3x9ab`, ID), false);
    assert.equal(isConversationTopic(undefined, ID), false);
});

test('the page still builds the name the rule expects', () => {
    const page = read('pages/hub/messenger.js');
    const built = page.match(/\.channel\(`conversation:\$\{activeConversation\.id\}(:[^`]*)?`\)/);
    assert.ok(built, 'pages/hub/messenger.js no longer builds `conversation:<id>…`; update scripts/lib/messengerChannelTopic.cjs and this law together');
    const suffix = built[1] ? ':k3x9ab' : '';
    assert.equal(isConversationTopic(`realtime:conversation:${ID}${suffix}`, ID), true);
});

test('both harnesses use the shared rule and neither compares the name exactly', () => {
    for (const file of ['scripts/test-messenger-continuity-browser.cjs', 'scripts/test-messenger-send-browser.cjs']) {
        const source = read(file);
        assert.match(source, /require\('\.\/lib\/messengerChannelTopic\.cjs'\)/, file);
        assert.doesNotMatch(source, /topic === `realtime:conversation:/, file);
    }
});
