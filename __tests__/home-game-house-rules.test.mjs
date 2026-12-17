/**
 * HOUSE RULES ARE PINNED AT THE TOP OF A HOME GAME'S SCHEDULE TAB, from the
 * schedule the page has already loaded, shortened until the player expands it.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { pinnedHouseRules, RULES_PREVIEW_CHARS } from '../src/lib/home-games/houseRules.mjs';

test('the next game that has rules is pinned', () => {
    const games = [
        { id: 'a', title: 'Tuesday', special_rules: '   ' },
        { id: 'b', title: 'Friday', special_rules: 'No Phones At The Table.' },
        { id: 'c', title: 'Sunday', special_rules: 'Other Rules' },
    ];
    assert.deepEqual(pinnedHouseRules(games), {
        gameId: 'b', title: 'Friday', text: 'No Phones At The Table.', preview: 'No Phones At The Table.', long: false,
    });
    assert.equal(pinnedHouseRules([{ id: 'a' }, { id: 'b', special_rules: null }]), null);
    assert.equal(pinnedHouseRules(undefined), null);
    assert.equal(pinnedHouseRules([{ id: 'x', special_rules: 'Be Kind' }]).title, 'Poker Night');
});

test('long rules collapse to three lines, or to a character limit, and can be expanded', () => {
    const lines = ['One', 'Two', 'Three', 'Four', 'Five'].join('\n');
    const byLine = pinnedHouseRules([{ id: 'a', special_rules: lines }]);
    assert.equal(byLine.long, true);
    assert.equal(byLine.preview, 'One\nTwo\nThree...');
    assert.equal(byLine.text, lines);
    const wall = 'Rule '.repeat(100).trim();
    const byLength = pinnedHouseRules([{ id: 'a', special_rules: wall }]);
    assert.equal(byLength.long, true);
    assert.ok(byLength.preview.length <= RULES_PREVIEW_CHARS + 3);
    assert.ok(wall.startsWith(byLength.preview.slice(0, -3)));
    assert.equal(pinnedHouseRules([{ id: 'a', special_rules: 'One\nTwo\nThree' }]).long, false);
});

test('the community page pins the rules from loaded data and adds no request', () => {
    const src = fs.readFileSync(new URL('../src/components/home-games/HomeCommunity.jsx', import.meta.url), 'utf8');
    assert.match(src, /import \{ pinnedHouseRules \} from '\.\.\/\.\.\/lib\/home-games\/houseRules\.mjs'/);
    assert.match(src, /const rules=pinnedHouseRules\(games\);/);
    const schedule = src.slice(src.indexOf("{tab==='schedule' && <>"), src.indexOf("{tab==='people' && <>"));
    assert.ok(schedule.indexOf('data-pinned-rules') > -1 && schedule.indexOf('data-pinned-rules') < schedule.indexOf('games.map('), 'pinned above the games');
    assert.match(schedule, /<h3>House Rules<\/h3>/);
    assert.match(schedule, /aria-expanded=\{rulesOpen\} aria-controls="home-game-house-rules"/);
    assert.match(schedule, /rulesOpen\?rules\.text:rules\.preview/);
    assert.match(schedule, /g\.id!==rules\?\.gameId/, 'the pinned rules are not repeated on their own game');
    assert.match(src, /useState\(manage\?'people':'schedule'\)/, 'the schedule is the default tab');
    assert.equal(src.match(/supabase\.rpc\(/g).length, 2, 'still one read and one action call');
    assert.equal(src.match(/fetch\(/g).length, 1, 'only the existing photo upload');
    assert.match(src, /\{p\.liked\?'Liked':'Like'\}/, 'reactions stay a Like toggle');
    assert.doesNotMatch(src, /\p{Extended_Pictographic}/u);
    assert.doesNotMatch(src, /\.single\(\)/);
});

// 2026-12-17 (#4235): the arrival editor and the discussion shared a key, so a
// planner refresh mounted a second arrival form. Each sibling keeps its own
// prefixed key per game.
test('the planner keeps one arrival editor and one discussion per game', async () => {
  const { readFileSync } = await import('node:fs');
  const planner = readFileSync(new URL('../src/components/home-games/HomePlanner.jsx', import.meta.url), 'utf8');
  assert.equal(planner.split("<Arrival key={'arrival:'+game}").length - 1, 1);
  assert.equal(planner.split("<GameNotes key={'discussion:'+game}").length - 1, 1);
  const keys = [...planner.matchAll(/key=\{'(\w+):'\+game\}/g)].map((m) => m[1]);
  assert.equal(new Set(keys).size, keys.length, 'no two siblings share a key prefix');
});
