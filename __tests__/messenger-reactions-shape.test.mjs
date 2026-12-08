import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
    groupMessageReactions,
    normalizeMessageReactions,
    toggleMessageReaction,
} from '../src/lib/messengerReactions.mjs';

const ROOT = resolve(import.meta.dirname, '..');

test('normalizeMessageReactions keeps canonical array entries and drops invalid items', () => {
    const out = normalizeMessageReactions([
        { reaction: '👍', user_id: 'u1' },
        { reaction: '🔥', user_id: 42 },
        { reaction: '', user_id: 'u2' },
        null,
        'corrupt',
    ]);
    assert.deepEqual(out, [
        { reaction: '👍', user_id: 'u1' },
        { reaction: '🔥', user_id: '42' },
    ]);
});

test('normalizeMessageReactions safely converts legacy plain-object reaction maps without throwing', () => {
    const legacy = { '👍': ['u1', 'u2'], '❤️': 2, '😂': [] };
    const normalized = normalizeMessageReactions(legacy);
    assert.deepEqual(normalized, [
        { reaction: '👍', user_id: 'u1' },
        { reaction: '👍', user_id: 'u2' },
        { reaction: '❤️', user_id: '' },
        { reaction: '❤️', user_id: '' },
    ]);
    assert.deepEqual(groupMessageReactions(legacy), { '👍': 2, '❤️': 2 });
});

test('normalizeMessageReactions handles null, undefined, primitives, and empty objects', () => {
    for (const bad of [null, undefined, {}, '', 0, 123, true]) {
        assert.deepEqual(normalizeMessageReactions(bad), []);
        assert.deepEqual(groupMessageReactions(bad), {});
    }
});

test('toggleMessageReaction adds, removes, and rolls back in canonical array shape', () => {
    const initial = [{ reaction: '👍', user_id: 'u1' }];
    const added = toggleMessageReaction(initial, '🔥', 'u2');
    assert.ok(Array.isArray(added));
    assert.deepEqual(added, [
        { reaction: '👍', user_id: 'u1' },
        { reaction: '🔥', user_id: 'u2' },
    ]);
    assert.deepEqual(groupMessageReactions(added), { '👍': 1, '🔥': 1 });

    // Rollback / toggle off
    const reverted = toggleMessageReaction(added, '🔥', 'u2');
    assert.deepEqual(reverted, initial);
    assert.deepEqual(groupMessageReactions(reverted), { '👍': 1 });

    // Toggling on a legacy object shape still produces a canonical array
    const fromLegacy = toggleMessageReaction({ '👍': ['u1'] }, '👍', 'u1');
    assert.deepEqual(fromLegacy, []);
});

test('source contract: messenger.js produces canonical array reactions and MessageBubble never calls raw reactions.reduce', () => {
    const pageSrc = readFileSync(resolve(ROOT, 'pages/hub/messenger.js'), 'utf8');
    const bubbleSrc = readFileSync(resolve(ROOT, 'src/components/messenger/MessageBubble.js'), 'utf8');

    assert.match(pageSrc, /toggleMessageReaction\(/);
    assert.doesNotMatch(pageSrc, /reactions:\s*\{\s*\.\.\.existing,/);
    assert.match(bubbleSrc, /normalizeMessageReactions\(/);
    assert.match(bubbleSrc, /groupMessageReactions\(/);
    assert.doesNotMatch(bubbleSrc, /\breactions\.reduce\(/);
});
