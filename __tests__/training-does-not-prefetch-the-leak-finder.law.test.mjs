// LAW: opening Training does not download the Leak Finder page in the background.
// 2026-12-21: /hub/training sat at 901 of its 900 KB phone budget because the two
// "Fix My Leaks" links visible on load prefetched the whole Leak Finder page
// (66.7 KB), on every phone, tapped or not. Any small change then tipped the page
// over. Both links now set prefetch={false}; the page still opens on a tap.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

for (const file of ['src/components/training/TrainingFinderHome.js', 'src/components/training/lobby/TrainingLobbyHeader.jsx']) {
    test(`${file}: every Leak Finder link sets prefetch={false}`, () => {
        const source = readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
        const links = [...source.matchAll(/<Link\b[^>]*?personal-assistant\/leaks[^>]*>/gs)].map((m) => m[0]);
        assert.ok(links.length > 0, 'the link is still there');
        for (const link of links) assert.match(link, /prefetch=\{false\}/, link);
    });
}
