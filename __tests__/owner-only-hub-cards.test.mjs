// Dan, 2026-12-02: "UNHIDE ANY AND ALL WORLD HUB CARDS ... NOTHING SHOULD BE
// HIDDEN ANYMORE." No card is owner-only; Trivia is public for every account.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
    OWNER_ONLY_HUB_CARD_IDS,
    getOwnerOnlyHiddenCardIds,
    getRecentWorldHiddenCardIds,
} from '../src/config/ownerOnlyHubCards.js';

const DAN_IDS = ['47965354-0e56-43ef-931c-ddaab82af765', '3bb71bfe-f723-427c-aac7-a853ba04a014'];

test('no World Hub card is owner-only: every account sees every card', () => {
    assert.deepEqual([...OWNER_ONLY_HUB_CARD_IDS], []);
    for (const id of ['00000000-0000-0000-0000-000000000000', 'ordinary-user', null, undefined, '', ...DAN_IDS]) {
        assert.deepEqual(getOwnerOnlyHiddenCardIds(id), []);
        assert.deepEqual(getRecentWorldHiddenCardIds(id), []);
    }
});

test('Trivia, Personal Assistant and Club Commander can never be made owner-only again', () => {
    const source = readFileSync(new URL('../src/config/ownerOnlyHubCards.js', import.meta.url), 'utf8');
    const list = source.slice(source.indexOf('OWNER_ONLY_HUB_CARD_IDS = '), source.indexOf(');', source.indexOf('OWNER_ONLY_HUB_CARD_IDS = ')));
    assert.doesNotMatch(list, /'[a-z-]+'/, 'the owner-only list must stay empty');
    const registry = readFileSync(new URL('../src/orbs/manifest/registry.ts', import.meta.url), 'utf8');
    for (const id of ['trivia', 'personal-assistant', 'training', 'club-commander']) {
        assert.match(registry, new RegExp(`id: '${id}'`), `${id} card must exist on the hub`);
    }
});

test('carousel, recent row, customizer and search apply their card visibility rules', () => {
    const hub = readFileSync(new URL('../src/world/WorldHub.tsx', import.meta.url), 'utf8');
    assert.doesNotMatch(hub, /getFooterCards|<FooterCard/);
    assert.match(hub, /getRecentWorldHiddenCardIds\(avatarUser\?\.id\)/);
    assert.match(hub, /<RecentWorldCards cards=\{recentCards\} onOrbSelect=\{handleOrbSelect\}/);
    assert.match(hub, /orbs\.filter\(o => !effectiveHiddenIds\.includes\(o\.id\)/);
    const panel = readFileSync(new URL('../src/world/components/CardCustomizerPanel.tsx', import.meta.url), 'utf8');
    assert.match(panel, /ownerOnlyHidden\.includes\(orb\.id\)\) return false/);
    const search = readFileSync(new URL('../src/world/components/GlobalSearch.tsx', import.meta.url), 'utf8');
    assert.match(search, /getOwnerOnlyHiddenCardIds/);
    assert.match(search, /TRAINING_LIBRARY/);
    assert.doesNotMatch(search, /console\.log\('Selected:'/);
});

test('Club Commander is on the hub for every account, with or without a Commander login', () => {
    const hub = readFileSync(new URL('../src/world/WorldHub.tsx', import.meta.url), 'utf8');
    assert.match(hub, /\n\s+orbs\.splice\(1, 0, COMMANDER_ORB\);/);
    assert.doesNotMatch(hub, /hasCommanderAccount\)\s*orbs\.splice/);
    assert.doesNotMatch(hub, /hasCommanderAccount \? \[COMMANDER_ORB\]/);
    const panel = readFileSync(new URL('../src/world/components/CardCustomizerPanel.tsx', import.meta.url), 'utf8');
    assert.doesNotMatch(panel, /return unlockedSpecialIds\.includes\('club-commander'\)/);
});
