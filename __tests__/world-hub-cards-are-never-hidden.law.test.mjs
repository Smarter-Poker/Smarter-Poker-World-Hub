// NO WORLD HUB CARD IS HIDDEN (Dan, 2026-12-02, BINDING). CLAUDE.md section 10.45.
// The only thing that may remove a hub card is the player's own Customize My
// Hub choice. These checks fail if any identity, account, admin or rollout
// gate is put back in front of a card.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const GATE = /isHubCardOwner|hasCommanderAccount|isAdmin|is_admin|isOwner|godMode|isVip|is_vip|featureFlag|rollout|NEXT_PUBLIC_[A-Z_]*(HIDE|ENABLE)/;

function block(src, start, end) {
    const a = src.indexOf(start);
    assert.ok(a >= 0, `missing ${start}`);
    const b = src.indexOf(end, a);
    assert.ok(b > a, `missing end of ${start}`);
    return src.slice(a, b);
}

test('the carousel shows every registry card plus Toke Tracker and Club Commander, filtered only by player preference', () => {
    const hub = read('src/world/WorldHub.tsx');
    const carousel = block(hub, 'const carouselOrbs = useMemo', '}, [effectiveHiddenIds]);');
    assert.doesNotMatch(carousel, GATE, 'carousel must not gate cards on identity or account');
    assert.match(carousel, /\n\s+orbs\.splice\(1, 0, COMMANDER_ORB\);/);
    assert.match(carousel, /orbs\.filter\(o => !effectiveHiddenIds\.includes\(o\.id\) \|\| PINNED_ORB_IDS\.includes\(o\.id\)\)/);
});

test('the effective hidden list is the player preference plus the empty owner-only list, nothing else', () => {
    const owner = read('src/config/ownerOnlyHubCards.js');
    assert.match(owner, /OWNER_ONLY_HUB_CARD_IDS = Object\.freeze\(\[\]\);/);
});

test('Customize My Hub and search offer every card to every account', () => {
    const panel = read('src/world/components/CardCustomizerPanel.tsx');
    const filter = block(panel, 'const visibleCards = ALL_CUSTOMIZABLE.filter', '});');
    assert.doesNotMatch(filter, GATE);
    assert.doesNotMatch(filter, /unlockedSpecialIds/);
    const search = read('src/world/components/GlobalSearch.tsx');
    assert.match(search, /\[TOKE_TRACKER_ORB, COMMANDER_ORB, \.\.\.POKER_IQ_ORBS\]/);
    assert.doesNotMatch(search, /hasCommanderAccount/);
});

test('every expected card id still exists on the hub', () => {
    const registry = read('src/orbs/manifest/registry.ts');
    for (const id of ['club-arena', 'trivia', 'personal-assistant', 'training', 'poker-academy', 'club-commander', 'toke-tracker', 'marketplace', 'news', 'video-library', 'social-media', 'bankroll-manager', 'poker-tools', 'preflop-charts', 'poker-near-me']) {
        assert.match(registry, new RegExp(`id: '${id}'`), `${id} card missing`);
    }
});

test('the rule is written where agents read it', () => {
    assert.match(read('CLAUDE.md'), /## 10\.45 NO WORLD HUB CARD IS HIDDEN/);
});
