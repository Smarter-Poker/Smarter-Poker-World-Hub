import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
    ALLOWED_REACTIONS,
    REACTION_EMOJIS,
    hasUserReacted,
    toggleMessageReaction,
} from '../src/lib/messengerReactions.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(REPO, rel), 'utf8');

test('every reaction emoji offered in MessageBubble picker is accepted by react-message API', () => {
    assert.ok(REACTION_EMOJIS.length >= 12);
    for (const emoji of REACTION_EMOJIS) {
        assert.equal(
            ALLOWED_REACTIONS.has(emoji),
            true,
            `picker emoji ${emoji} missing from ALLOWED_REACTIONS`
        );
    }
    for (const pokerEmoji of ['🎯', '💎', '♠️', '♥️']) {
        assert.equal(ALLOWED_REACTIONS.has(pokerEmoji), true);
    }
    const apiSource = read('pages/api/messenger/react-message.js');
    assert.match(apiSource, /import\s*\{\s*ALLOWED_REACTIONS\s*\}\s*from\s*['"].*messengerReactions\.mjs['"]/);
    assert.doesNotMatch(apiSource, /const\s+ALLOWED_REACTIONS\s*=/);

    const bubbleSource = read('src/components/messenger/MessageBubble.js');
    assert.match(bubbleSource, /import\s*\{[^}]*REACTION_EMOJIS[^}]*\}\s*from\s*['"].*messengerReactions\.mjs['"]/);
    assert.doesNotMatch(bubbleSource, /const\s+REACTION_EMOJIS\s*=/);
    assert.match(bubbleSource, /aria-pressed=\{reacted\}/);
    assert.match(bubbleSource, /handleReaction\(emoji\)/);
});

test('hasUserReacted tracks toggle state cleanly for interactive reaction pills', () => {
    const added = toggleMessageReaction([], '🎯', 'u-1');
    assert.equal(hasUserReacted(added, '🎯', 'u-1'), true);
    assert.equal(hasUserReacted(added, '🎯', 'u-2'), false);
    const removed = toggleMessageReaction(added, '🎯', 'u-1');
    assert.equal(hasUserReacted(removed, '🎯', 'u-1'), false);
});

test('/hub/messenger/blocked uses /api/messenger/block-user (messenger_blocked) with rollback and error states', () => {
    const blockedPage = read('pages/hub/messenger/blocked.js');
    assert.doesNotMatch(blockedPage, /privacy-service/);
    assert.match(blockedPage, /authedFetch\(['"]\/api\/messenger\/block-user['"]/);
    assert.match(blockedPage, /action:\s*['"]list['"]/);
    assert.match(blockedPage, /action:\s*['"]unblock['"]/);
    assert.match(blockedPage, /setBlockedUsers\(prevBlockedUsers\)/);
    assert.match(blockedPage, /loadError/);
    assert.match(blockedPage, /Try Again/);

    const blockApi = read('pages/api/messenger/block-user.js');
    assert.match(blockApi, /blockedUsers/);
    assert.match(blockApi, /MESSENGER_PROFILE_COLUMNS/);
});

test('/hub/messenger search sanitizes PostgREST delimiters, hydrates display names, and avoids React 18 batching race', () => {
    const messengerSource = read('pages/hub/messenger.js');
    assert.match(messengerSource, /\.replace\(\/\[,\(\)\]\/g,\s*['"] ['"]\)/);
    assert.match(messengerSource, /authedFetch\('\/api\/messenger\/global-search'/);
    const searchApi = read('pages/api/messenger/global-search.js');
    assert.match(searchApi, /\.from\('hub_listed_profiles'\)\s*\.select\(MESSENGER_PROFILE_COLUMNS\)/);
    assert.match(searchApi, /query\.replace\(\/\[,\(\)"\*\]\/g, ' '\)/);
    assert.match(messengerSource, /conversationsRef\.current\.find\(c\s*=>\s*c\.id\s*===\s*convId\)/);
    assert.match(messengerSource, /const\s+wasEdited\s*=\s*Boolean\(editingMessage\.is_edited\)/);
    assert.match(messengerSource, /content:\s*originalContent,\s*is_edited:\s*wasEdited/);
    assert.match(messengerSource, /Could Not Update Reaction\. Please Try Again\./);

    const searchBarSource = read('src/components/messenger/SearchBar.js');
    assert.match(searchBarSource, /Type A Name To Start Chatting\.\.\./);
    assert.match(searchBarSource, /user\.display_name\s*\|\|\s*user\.username/);
});

test('MessageInput never leaks internal env var instructions, cleans up GIF timer, and reports mic permission denial', () => {
    const inputSource = read('src/components/messenger/MessageInput.js');
    assert.doesNotMatch(inputSource, /GIPHY_API_KEY/);
    assert.match(inputSource, /if\s*\(gifSearchTimer\.current\)\s*clearTimeout\(gifSearchTimer\.current\)/);
    assert.match(inputSource, /Array\.isArray\(data\.gifs\)/);
    assert.match(inputSource, /Microphone Access Was Denied\. Check Browser Permissions\./);
    assert.match(inputSource, />\s*Retry\s*</);
});

test('/hub/messenger/requests uses authedFetch, inline Title Case errors, messengerPreviewText, and safe username links', () => {
    const requestsSource = read('pages/hub/messenger/requests.js');
    assert.doesNotMatch(requestsSource, /\balert\s*\(/);
    assert.match(requestsSource, /authedFetch\(['"]\/api\/messenger\/request-action['"]/);
    assert.match(requestsSource, /messengerPreviewText\(request\.last_message_preview,\s*100\)/);
    assert.match(requestsSource, /loadError/);
    assert.match(requestsSource, /actionError/);
    assert.match(requestsSource, /request\.sender\?\.username\s*\?/);
});

test('/hub/friends scopes cache per user, rolls back failed add/decline, and drops unauthenticated x-admin-secret call', () => {
    const friendsSource = read('pages/hub/friends.js');
    assert.doesNotMatch(friendsSource, /const\s+FRIENDS_CACHE_KEY\s*=\s*['"]sp-friends-cache['"]/);
    assert.match(friendsSource, /`sp-friends-cache:\$\{uid\}`/);
    assert.match(friendsSource, /cached\.userId\s*===\s*authUser\.id/);
    assert.doesNotMatch(friendsSource, /x-admin-secret/);
    assert.match(friendsSource, /rollbackDecline/);
    assert.match(friendsSource, /Could Not Decline Friend Request\. Please Try Again\./);
});
