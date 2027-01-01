/**
 * DECKS, THE COVER AND THE FEATURE SLOTS (Dan, 2026-12-25).
 *
 * The December 2026 automatic draft printed stock decks that described nothing
 * on their pages ("December 2026 Verified World Poker News Digest"), led with
 * a $1.75 million bracelet while Alex Foxen's $8 million Super Main sat in the
 * photo spread, and gave its second feature to a payment dispute between two
 * named players.
 *
 *   DC 1  a deck names only what the page's own headlines name, or there is none
 *   DC 2  no stock deck is left in the compiler; a compiled page's deck comes from its stories
 *   DC 3  among the top-rated stories the biggest money figure leads; a pin overrides
 *   DC 4  a personal dispute never fills a feature slot, and still prints as news
 *   DC 5  a feature lead has a story of its own, never only a deck
 *   DC 6  only money a player won sizes a story; operator money, pools, guarantees and series totals never lead
 *   DC 7  a count is never a deck subject, and confrontations count as disputes
 *   DC 8  a series total, a career total, a prize still to be won and a past winner never size a story
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
    COVER_TIER_POINTS,
    buildMagazineManifestFromVault,
    headlineSubject,
    isPersonalDisputeStory,
    featureBodyParagraphs,
    rankFeatureLeads,
    storiesDeck,
    storyPrizeSize,
} from '../src/lib/magazine/magazineCompiler.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('DC 1: a deck names only what the page\'s own headlines name, or there is none', () => {
    const cases = [
        ['Alex Foxen Captures $8M Super Main Event And POY Crown', 'Alex Foxen'],
        ['WPT World Championship Wraps Up In Las Vegas, Chenxiang Miao Wins The Title', 'WPT World Championship'],
        ['The WPT Brings Back The LA Poker Classic With $10M Guaranteed', 'WPT'],
        ['BetRivers Still Has No Date For New Jersey Online Poker', 'BetRivers'],
        ['Brazilians Take Four Of The Top Five', 'Brazilians'],
        ['Stake Named Official Partner For WSOP Paradise', 'Stake'],
        ["'Every Day Will Be An Adventure' - Jamie Gold On WSOP Super Circuit", 'Jamie Gold'],
        ['Top Stories Of 2026; #10: Big Beautiful Bill Gambling Tax Changes Come Into Force', ''],
        ['WSOP Overlay Controversy: Tournament Director Justin Hammer Delivers His Verdict', ''],
    ];
    for (const [headline, want] of cases) assert.equal(headlineSubject(headline), want, headline);

    const items = [
        { headline: 'Alex Foxen Captures $8M Super Main Event' },
        { headline: 'Chenxiang Miao Wins A Flip For The WPT World Championship' },
        { headline: 'KPC Poker Returns To Jeju With KRW 3.6 Billion Guaranteed' },
    ];
    const deck = storiesDeck(items);
    assert.equal(deck, 'Alex Foxen, Chenxiang Miao And KPC Poker');
    for (const subject of deck.replace(' And ', ', ').split(', ')) {
        assert.ok(items.some((it) => it.headline.includes(subject)), `"${subject}" is named by a headline on the page`);
    }
    assert.equal(storiesDeck([{ headline: 'Alex Foxen Captures $8M Super Main Event' }]), '', 'One subject is no deck');
    assert.equal(storiesDeck([]), '');
});

const web = (id) => `https://kuklfnapbkmacvwxktbh.supabase.co/storage/v1/object/public/magazine-assets/2026-12/dc-${id}.jpg`;
const long = (lead) => `${lead} The result changes the shape of the season, and the numbers from the final day tell the rest of the story in plain terms for every reader.`;
const item = (id, section, headline, body, score, extra = {}) => ({
    id,
    issue_period: '2026-12',
    section,
    source_type: 'poker_news',
    headline,
    body_text: body,
    summary: '',
    vaulted_image_url: web(id),
    vaulted_master_url: web(`${id}-m`),
    editorial_score: score,
    ...extra,
});

function decemberLikeVault(fillers = 20) {
    return [
        item('deng', 'cover_candidate', 'Clemen Deng Wins First WSOP Bracelet In Paradise', long('Clemen Deng took Event 3 at WSOP Paradise and a top prize of $1,751,050.'), 95),
        item('dispute', 'cover_candidate', 'Martin Kabrhel Says Mercier Still Owes Him $60,000', long('Martin Kabrhel told reporters a coaching fee of $75,000 was never paid in full.'), 95),
        item('foxen', 'photo_essay', 'Alex Foxen Captures $8M Super Main Event And POY Crown', long('Alex Foxen outlasted 2,033 entries and banked $8,000,000.'), 93),
        item('miao', 'cover_candidate', 'Chenxiang Miao Takes The WPT World Championship', long('Chenxiang Miao won the WPT World Championship and $2,018,000.'), 92),
        item('preview', 'news_brief', 'KPC Poker Returns To Jeju With A Record Guarantee', long('KPC Poker heads back to Jeju with a guarantee worth $50,000,000.'), 70),
        ...Array.from({ length: fillers }, (_, i) =>
            item(`u${i}`, 'news_brief', `Regional Series Number ${i + 1} Posts A Record Field`, long(`Series ${i + 1} drew a record field.`), 85 - i)
        ),
    ];
}

test('DC 2: no stock deck is left, and a compiled page\'s deck comes from its own stories', () => {
    const src = fs.readFileSync(path.join(ROOT, 'src/lib/magazine/magazineCompiler.mjs'), 'utf8');
    for (const stock of [
        'Verified World Poker News Digest',
        'Live Tournament Recap',
        'Photographic Highlights From Across',
        'High-Stakes Tension Where Every River',
        'Data-Driven Insights From',
        'Composure under final-table lights',
    ]) {
        assert.ok(!src.includes(stock), `The compiler no longer prints "${stock}"`);
    }
    const manifest = buildMagazineManifestFromVault({ issueNumber: 2, volumeNumber: 1, issuePeriod: '2026-12', vaultItems: decemberLikeVault() });
    for (const page of manifest.pages.filter((p) => p.kind === 'news_rail' || p.kind === 'final_table_live')) {
        const deck = String(page.subheadline || '');
        if (!deck) continue;
        for (const subject of deck.replace(/ And /, ', ').split(', ')) {
            assert.ok((page.items || []).some((it) => String(it.headline || '').includes(subject)), `Page ${page.pageNumber}: "${subject}" comes from its own stories`);
        }
    }
    for (const n of [10, 11]) assert.equal(manifest.pages.find((p) => p.pageNumber === n).subheadline, '', `Page ${n} prints no stock deck`);
    assert.equal(manifest.pages.find((p) => p.pageNumber === 10).pullQuote, '', 'Page 10 prints no invented pull quote');
});

test('DC 3: among the top-rated stories the biggest money figure leads, and a pin overrides', () => {
    assert.equal(storyPrizeSize({ headline: 'Alex Foxen Captures $8M Super Main' }), 8_000_000);
    // A pool is not a prize (DC 6): the top prize is the story's size.
    assert.equal(storyPrizeSize({ body_text: 'a $7.1 million prize pool and a top prize of $1,751,050' }), 1_751_050);
    assert.equal(storyPrizeSize({ body_text: 'no money here' }), 0);

    const vault = decemberLikeVault();
    const byId = (id) => vault.find((v) => v.id === id);
    const ranked = rankFeatureLeads(vault, { hasPhoto: () => true });
    assert.equal(ranked[0].id, 'foxen', 'The $8 million result leads the cover');
    assert.ok(ranked.indexOf(byId('preview')) > ranked.indexOf(byId('miao')), `A story more than ${COVER_TIER_POINTS} points down never jumps the tier on size`);
    const pinned = rankFeatureLeads(vault, { isPinned: (it) => it.id === 'miao', hasPhoto: () => true });
    assert.equal(pinned[0].id, 'miao', 'An editor\'s pin always leads');
    const noPhoto = rankFeatureLeads(vault, { hasPhoto: (it) => it.id !== 'foxen' });
    assert.notEqual(noPhoto[0].id, 'foxen', 'A story without a real photo never leads the cover');

    const manifest = buildMagazineManifestFromVault({ issueNumber: 2, volumeNumber: 1, issuePeriod: '2026-12', vaultItems: vault });
    assert.equal(manifest.pages.find((p) => p.pageNumber === 12).headline, 'Alex Foxen Captures $8M Super Main Event And POY Crown');
    const capture = [10, 11].map((n) => manifest.pages.find((p) => p.pageNumber === n).headline);
    assert.ok(!capture.includes('Alex Foxen Captures $8M Super Main Event And POY Crown'), 'The cover story is not also the photo spread');
});

test('DC 4: a personal dispute never fills a feature slot, and still prints as news', () => {
    assert.equal(isPersonalDisputeStory({ headline: 'Martin Kabrhel Says Mercier Still Owes Him $60,000' }), true);
    assert.equal(isPersonalDisputeStory({ headline: "Kabrhel Accuses Negreanu Of Trying To Get Him Banned" }), true);
    assert.equal(isPersonalDisputeStory({ headline: 'Clemen Deng Wins First WSOP Bracelet In Paradise' }), false);

    const vault = decemberLikeVault();
    assert.ok(!rankFeatureLeads(vault).some((it) => it.id === 'dispute'), 'A dispute is not a feature lead');
    assert.equal(rankFeatureLeads(vault, { isPinned: (it) => it.id === 'dispute' })[0].id, 'dispute', 'Unless an editor pins it');

    // A thin month, so The Rail has room: the dispute is a brief, not dropped.
    const manifest = buildMagazineManifestFromVault({ issueNumber: 2, volumeNumber: 1, issuePeriod: '2026-12', vaultItems: decemberLikeVault(6) });
    const featureHeads = manifest.pages.filter((p) => p.kind === 'cover_feature' || p.kind === 'secondary_feature').map((p) => p.headline);
    assert.ok(!featureHeads.some((h) => /Owes Him/.test(h)), 'No feature page carries the dispute');
    const railHeads = manifest.pages.filter((p) => p.kind === 'news_rail').flatMap((p) => p.items || []).map((it) => it.headline);
    assert.ok(railHeads.some((h) => /Owes Him/.test(h)), 'The dispute still prints as a news brief');

    const src = fs.readFileSync(path.join(ROOT, 'src/lib/magazine/magazineCompiler.mjs'), 'utf8');
    assert.match(src, /!item\.weakHeadline && !isPersonalDisputeStory\(item\)/, 'A dispute never fills a feature page either');
});

test('DC 5: a feature lead has a story of its own, never only a deck (December 2026 page 12)', () => {
    const deck = 'The 2026 WSOP Paradise opened today in Nassau with a mystery bounty tournament and a full schedule of bracelet events to follow over the next two weeks.';
    const brief = { id: 'brief', section: 'news_brief', headline: 'WSOP Paradise Series Begins With Mystery Bounty Event', deck, summary: deck, body_text: '', editorial_score: 95 };
    const story = { id: 'story', section: 'cover_candidate', headline: 'Super Main Event Begins At Baha Mar', deck: 'Flight A of the Super Main Event is underway.', body_text: 'Cards went in the air for Flight A of the $26,000 Super Main Event at Baha Mar Resort, the centerpiece of the series.\n\nThe event carries a $50 million guarantee and drew 2,891 entries last year.', editorial_score: 93 };
    assert.deepEqual(featureBodyParagraphs(brief), [], 'a deck is not a body');
    assert.equal(featureBodyParagraphs(story).length, 2);
    assert.equal(rankFeatureLeads([brief, story], { hasPhoto: () => true })[0].id, 'story', 'the story with a body leads, though the brief rates higher');
    const src = fs.readFileSync(path.join(ROOT, 'src/lib/magazine/magazineCompiler.mjs'), 'utf8');
    assert.match(src, /hasCopy = \(it\) => featureBodyParagraphs\(it\)/);
});

// Dec 25, 5:20 PM draft: the cover went to "WSOP Paradise Generated $9.3 Million
// Net Profit" over Alex Foxen's $8 million win, because every dollar figure
// counted as a story's size. A Final Table deck read "Clemen Deng And Six Advance",
// and three Negreanu and Kabrhel confrontation stories were not caught as disputes.
test('DC 6: only money a player won sizes a story; operator money never leads', () => {
    assert.equal(storyPrizeSize({ headline: 'WSOP Paradise Generated $9.3 Million Net Profit' }), 0);
    assert.equal(storyPrizeSize({ headline: 'WSOP Paradise GGMillion Event Misses $20 Million Guarantee' }), 0);
    assert.equal(storyPrizeSize({ headline: 'KPC Poker Returns With A $50 Million Guarantee' }), 0);
    // Dec 30, 5:21 PM draft: a whole series' payouts led the cover.
    assert.equal(storyPrizeSize({ headline: 'Triton Awards Over $473 Million Across 97 Events', summary: 'Triton distributed more than $473 million in 2026 through 97 tournaments.' }), 0);
    assert.equal(storyPrizeSize({ headline: 'Chenxiang Miao Wins The WPT World Championship', body_text: 'The event built a prize pool of $16.8 million, with Miao earning $2,018,000.' }), 2018000);
    assert.equal(storyPrizeSize({ headline: 'Alex Foxen Captures $8M Super Main Event' }), 8000000);
    assert.equal(storyPrizeSize({ headline: 'Foxen Wins The Super Main', body_text: 'He won the $26,000 buy-in event, banking $8,000,000.' }), 8000000);
    const long = (lead) => `${lead} The result changes the shape of the season, and the numbers from the final day tell the rest of the story in plain terms for every reader.`;
    const leads = rankFeatureLeads([
        { id: 'profit', headline: 'WSOP Paradise Generated $9.3 Million Net Profit', body_text: long('The festival made $9.3 million in net profit.'), editorial_score: 93 },
        { id: 'foxen', headline: 'Foxen Wins 2026 Super Main Event', body_text: long('Alex Foxen won the Super Main Event and banked $8,000,000.'), editorial_score: 93 },
    ]);
    assert.equal(leads[0].id, 'foxen');
});

test('DC 7: a count is never a deck subject, and confrontations are disputes', () => {
    assert.equal(headlineSubject('Six Advance In Wynn Las Vegas WPT Title Event'), '');
    assert.equal(headlineSubject('Two Bubbles Burst As Just 100 Remain'), '');
    assert.equal(storiesDeck([{ headline: 'Clemen Deng Wins First WSOP Bracelet' }, { headline: 'Six Advance In Wynn Las Vegas WPT Title Event' }]), '');
    for (const h of [
        'Daniel Negreanu erupts at Martin Kabrhel in extraordinary WSOP spot',
        "WSOP Paradise Revokes Kabrhel's Media Passes; Negreanu Blamed",
        'Did Negreanu deserve a penalty for his WSOP confrontation with Kabrhel',
    ]) assert.equal(isPersonalDisputeStory({ headline: h }), true, h);
    assert.equal(isPersonalDisputeStory({ headline: 'Martin Kabrhel and Stake Partner Up at WSOP Paradise' }), false);
});

// Dec 30, 5:21 PM draft: "Triton Awards Over $473 Million Across 97 Events" led
// the cover on a whole year's payouts. Refusing that alone handed the lead to a
// career total, a prize still to be won and a past winner deep in a body, so a
// story is sized only by the prize a player won in its own news.
test('DC 8: a series total, a career total, a prize still to be won and a past winner never size a story', () => {
    const triton = {
        id: 'triton',
        headline: 'Triton Awards Over $473 Million Across 97 Events',
        summary: 'Triton distributed more than $473 million in 2026 through 97 tournaments.',
        body_text: 'Triton handed out more than $473 million during 2026. The series ran 97 events with over $103.6 million going to first place finishers. Ben Tollerene earned the largest single payout. He won the $100,000 main event and collected $3,766,000.',
        editorial_score: 93,
    };
    const career = {
        id: 'career',
        headline: 'Foxen Advances In WSOP Paradise With Major Money List Implications',
        summary: 'Alex Foxen reached the final stages among seven players. A win would bring $8 million and fourth position on the all time money list.',
        body_text: 'Alex Foxen collected over $64 million throughout nearly fifteen years in the professional poker arena. The seventeenth of December represented a potentially historic moment for Foxen.',
        editorial_score: 93,
    };
    const preview = {
        id: 'preview',
        headline: 'Nine Left in WSOP Paradise Super Main Event',
        summary: 'Nine players remain from 2,033 entries, where the winner will receive an $8 million top prize.',
        body_text: 'Nine players reached the final table. The event drew 2,033 total entries.',
        editorial_score: 93,
    };
    const start = {
        id: 'start',
        headline: 'Super Main Event Begins at Baha Mar',
        summary: 'Flight A of the $26,000 Super Main Event with its $50 million guarantee started December 10.',
        body_text: 'Cards went in the air for Flight A. The tournament carries a $50 million guarantee. Last year the event drew 2,891 entries and produced a $72,275,000 prize pool. Bernhard Binder won $10 million after qualifying online.',
        editorial_score: 93,
    };
    const win = {
        id: 'win',
        headline: 'Foxen Wins 2026 Super Main Event And Player Of Year Title',
        summary: 'Alex Foxen defeated 2,033 entries to capture the 2026 WSOP Paradise $26,000 Super Main Event. The victory delivered $8,000,000 along with his first Player of the Year award.',
        body_text: 'Alex Foxen defeated a field of 2,033 entries. He collected a career best $8,000,000 and his fifth WSOP bracelet.',
        editorial_score: 93,
    };
    assert.equal(storyPrizeSize(triton), 0, 'a year of payouts is not a prize');
    assert.equal(storyPrizeSize(career), 0, 'a career total and a hoped-for prize are not a prize');
    assert.equal(storyPrizeSize(preview), 0, 'a prize still to be won is not a prize');
    assert.equal(storyPrizeSize(start), 0, 'a past winner deep in the body is not this story');
    assert.equal(storyPrizeSize(win), 8_000_000);
    assert.equal(storyPrizeSize({ headline: 'Miao Wins', body_text: 'The event built a prize pool of $16.8 million. Miao banked $2,018,000.' }), 2_018_000, 'a decimal figure does not end a sentence');
    const leads = rankFeatureLeads([triton, career, preview, start, win], { hasCopy: () => true });
    assert.equal(leads[0].id, 'win', "the month's biggest win leads the cover");
});
