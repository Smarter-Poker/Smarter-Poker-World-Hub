import test from 'node:test';
import assert from 'node:assert/strict';
import { messengerDisplayName, withMessengerDisplayName, MESSENGER_PROFILE_COLUMNS } from '../src/lib/messengerDisplayName.mjs';

test('owner rule: a player with no chosen name shows as Player #<number>, never Unknown', () => {
    assert.equal(messengerDisplayName({ id: 'a', display_name: null, username: '  ', player_number: '1117' }), 'Player #1117');
    assert.equal(messengerDisplayName({ id: 'a', player_number: 1250 }), 'Player #1250');
});

test('chosen names win in order: display name, username, alias', () => {
    assert.equal(messengerDisplayName({ display_name: 'Dan', username: 'kingfish', player_number: '1' }), 'Dan');
    assert.equal(messengerDisplayName({ username: 'kingfish', alias: 'KF', player_number: '1' }), 'kingfish');
    assert.equal(messengerDisplayName({ alias: 'KF', player_number: '1' }), 'KF');
});

test('the protected real name is never read or used', () => {
    assert.equal(MESSENGER_PROFILE_COLUMNS.includes('full_name'), false);
    assert.equal(messengerDisplayName({ full_name: 'Real Name', player_number: '7' }), 'Player #7');
});

test('a deleted account (no profile) has no name, so callers drop the row', () => {
    assert.equal(messengerDisplayName(null), null);
    assert.equal(withMessengerDisplayName(undefined), null);
});

test('display name is filled but the username used for profile links is untouched', () => {
    assert.deepEqual(withMessengerDisplayName({ id: 'x', username: null, player_number: '9' }), { id: 'x', username: null, player_number: '9', display_name: 'Player #9' });
});

import { arenaCard, arenaCandidate, isSupportThread, SUPPORT_ID } from '../src/lib/messenger/arenaRewards.mjs';
import { readFileSync } from 'node:fs';

const club = 'c48c639e-684d-41d6-91cb-aadb9fff0947';
const phone = { id: 'm', sender_id: 'owner', message_type: 'text', media_metadata: { kind: 'kings_phone_offer' },
    content: 'Verify for 500 Diamonds.\nhttps://smarter.poker/hub/verify-phone?choice=phone\nhttps://attacker.invalid' };
const welcome = { ...phone, sender_id: SUPPORT_ID, media_metadata: { kind: 'arena_support_welcome' },
    content: 'Welcome! Free spin.\nhttps://smarter.poker/hub/club-arena/clubs/' + club + '/wheel' };
const state = { user_id: 'me', message_ids: ['m'], phone_eligible: true, wheel_available: true, free_spin_available: true, club_id: club };

test('only a verified direct support identity gets the badge', () => {
    const direct = { otherUser: { id: SUPPORT_ID } };
    assert.ok(isSupportThread(direct));
    for (const thread of [null, { otherUser: { display_name: 'Smarter.Poker Support' } },
        { ...direct, is_group: true }, { ...direct, isAccounting: true }, { ...direct, context_entity_id: club },
        { otherUser: { id: SUPPORT_ID, is_club_identity: true } }]) assert.equal(isSupportThread(thread), false);
});

test('an inbox delivery receipt for this viewer is required even with matching metadata', () => {
    assert.equal(arenaCandidate({ ...phone, is_deleted: true }, 'me'), false);
    assert.equal(arenaCandidate(phone, 'owner'), false);
    assert.equal(arenaCard(phone, 'me', null), null);
    assert.equal(arenaCard(phone, 'different', state), null);
    assert.equal(arenaCard({ ...phone, id: 'copied' }, 'me', state), null);
    const card = arenaCard(phone, 'me', state);
    assert.equal(card.text, 'Verify for 500 Diamonds.');
    assert.deepEqual(card.actions.map(a => a.href), [
        '/hub/verify-phone?choice=phone&from=rewards', '/hub/club-arena/clubs/' + club + '/wheel', '/hub/new-player-rewards']);
});

test('historical offers lose stale calls to action when eligibility changes', () => {
    for (const flags of [{ phone_verified: true }, { phone_eligible: false }, { phone_reward_paid: true }]) {
        assert.ok(!arenaCard(phone, 'me', { ...state, ...flags }).actions.some(a => a.action === 'verify'));
    }
    assert.match(arenaCard(welcome, 'me', state).actions[0].label, /Free Spin/);
    const spent = arenaCard(welcome, 'me', { ...state, free_spin_available: false, free_spin_used: true });
    assert.match(spent.text, /used/);
    assert.doesNotMatch(spent.actions[0].label, /Free/);
    assert.equal(arenaCard(welcome, 'me', { ...state, club_id: '../fake' }).actions[0].action, 'rewards');
    const plain = { ...welcome, content: 'Welcome!' };
    assert.deepEqual(arenaCard(plain, 'me', state).actions.map(a => a.action), ['rewards']);
    for (const locale of ['es', 'pt-BR', 'fr']) {
        const localized = { ...phone, media_metadata: { kind: 'arena_phone_reminder', locale } };
        assert.doesNotMatch(arenaCard(localized, 'me', state).actions[0].label, /Verify/);
    }
});

test('full Messenger and the dock share the receipt reader and card', () => {
    const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8');
    for (const file of ['pages/hub/messenger.js', 'src/components/messenger/dock/MessengerChat.jsx']) {
        assert.match(read(file), /<ArenaRewardMessage /);
        assert.match(read(file), /arenaCard\((?:message|msg),/);
    }
    assert.match(read('src/components/messenger/MessageBubble.js'), /if \(!isOwn && rewardCard\) return rewardCard/);
    assert.match(read('pages/hub/messenger.js'), /useArenaRewards\(supabase, user\?\.id, messages\)/);
    assert.match(read('src/components/messenger/ArenaRewardMessage.jsx'), /fn_my_arena_rewards/);
    assert.match(read('src/components/messenger/ArenaSupport.jsx'), /\/api\/live-help\/create-ticket/);
});

test('a funded free spin is independent of paid spins and tied to the offered club', () => {
    const freeOnly = { ...state, wheel_available: false };
    const original = { ...welcome, media_metadata: { ...welcome.media_metadata, club_id: club, free_spin: true } };
    assert.equal(arenaCard(original, 'me', freeOnly).actions[0].action, 'spin');
    const moved = { ...freeOnly, club_id: 'cc3930cf-2cef-4831-88da-1194164f51d9' };
    assert.equal(arenaCard(original, 'me', moved).actions[0].action, 'rewards');
    assert.doesNotMatch(arenaCard(original, 'me', moved).text, /Free spin/);
});

test('overlapping reminders retire the free spin independently of the phone reward', () => {
    const combined = { ...phone, media_metadata: { kind: 'arena_phone_reminder', free_spin: true, club_id: club },
        content: 'Verify for 500 Diamonds.\nhttps://smarter.poker/hub/verify-phone?choice=phone\n\nOne free spin.\nhttps://smarter.poker/hub/club-arena/clubs/' + club + '/wheel' };
    assert.match(arenaCard(combined, 'me', state).text, /free spin/);
    const card = arenaCard(combined, 'me', { ...state, free_spin_available: false, free_spin_used: true });
    assert.match(card.text, /500 Diamonds/);
    assert.doesNotMatch(card.text, /free spin/);
    assert.equal(card.actions[0].action, 'verify');
    assert.equal(card.actions[1].label, 'Open Diamond Spins');
    assert.doesNotMatch(arenaCard(combined, 'me', { ...state, phone_verified: true }).text, /Verify for/);
});

test('welcome back keeps a safe route to the game in both inboxes', () => {
    for (const locale of ['en', 'es', 'fr', 'pt']) {
        const returned = { ...welcome, media_metadata: { kind: 'arena_welcome_back', locale },
            content: 'Welcome back!\nhttps://smarter.poker/hub/club-arena/\nhttps://untrusted.invalid' };
        const card = arenaCard(returned, 'me', state);
        assert.equal(card.actions[0].href, '/hub/club-arena/');
        assert.doesNotMatch(card.text, /https/);
        assert.ok(card.actions[0].label);
    }
});
